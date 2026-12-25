/* PLAN DU 23/12, POINT 4 : COUPURE PENDANT UNE VENTE, PENDANT UNE ENTREE EN STOCK.
 *
 * La coupure arrive au MILIEU de l'enregistrement : le stock du second produit est verrouille par une autre connexion,
 * l'operation s'arrete donc apres avoir deja ecrit, et sa connexion a la base est alors coupee net (KILL).
 *  A. vente au comptant de deux produits ; B. entree en stock d'un bon de livraison de deux produits.
 * Pour chacune : apres la coupure, rien n'est enregistre (stock, mouvements, caisse, recettes, statut) ; l'operation
 * est relancee : elle passe une fois et une seule, avec les traces attendues.
 */
const C = require('../audits/commun');
const { spawn } = require('child_process');
const { ok, q, exec, ENV_E2E, MARQUE } = C;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/* verrou d'une ligne de stock tenu par une autre connexion */
function verrou(produitId, table) {
  const e = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '--unbuffered', '-sN'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let sortie = ''; e.stdout.on('data', (d) => { sortie += d; });
  e.stdin.write(`SET SESSION innodb_lock_wait_timeout = 5; START TRANSACTION; SELECT 'PRIS' FROM ${table} WHERE lg_FAMILLE_ID = '${produitId}' FOR UPDATE;\n`);
  return { pris: async () => { for (let i = 0; i < 40; i++) { if (/PRIS/.test(sortie)) { return true; } await attendre(250); } return false; },
    lacher: () => new Promise((r) => { e.on('exit', r); e.stdin.end('ROLLBACK;\n'); setTimeout(() => { e.kill(); r(); }, 8000); }) };
}
/* transaction de l'application arretee sur ce verrou ; ecritures deja faites (trx_rows_modified) */
async function bloquee() {
  {
    const t = q("SELECT CONCAT_WS('|', t.trx_mysql_thread_id, t.trx_rows_modified) FROM information_schema.INNODB_TRX t JOIN information_schema.PROCESSLIST p ON p.ID = t.trx_mysql_thread_id"
      + " WHERE t.trx_state = 'LOCK WAIT' AND p.DB = '" + ENV_E2E.BASE + "' ORDER BY t.trx_started LIMIT 1");
    if (t) { const [id, n] = t.split('|'); return { id, ecrites: Number(n) }; }
  }
  return null;
}
const refus = [];
async function couperPendant([, produit, table], operation) {
  let t = null, r = null;
  /* une connexion coupee juste avant peut faire echouer l'essai avant le verrou : il est alors refait */
  for (let i = 0; i < 4 && !t; i++) {
    const v = verrou(produit.id, table);
    if (!await v.pris()) { await v.lacher(); throw new Error('verrou non pris'); }
    let fini = false;
    const rep = operation().then((x) => { fini = true; return x; });
    for (let k = 0; k < 40 && !t && !fini; k++) { t = await bloquee(); if (!t) { await attendre(250); } }
    if (t) { exec('KILL ' + t.id); }
    await attendre(400);
    await v.lacher();
    r = await rep;
    refus.push(r.msg || '');
  }
  return { t, r };
}

(async () => {
  const HORS = "AND f.bool_RESERVE = 0 AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND f.int_PAF > 0 AND IFNULL(f.is_scheduled, 0) = 0 AND IFNULL(f.is_sensible, 0) = 0 AND f.lg_GROSSISTE_ID IS NOT NULL"
    + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) = 1";
  const P1 = C.produit(30, 40, HORS), P2 = C.produit(31, 60, HORS);
  /* la fiche des produits (PMP, dates) est rendue telle quelle */
  exec(`DROP TABLE IF EXISTS e2e_2312_f; CREATE TABLE e2e_2312_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID IN ('${P1.id}', '${P2.id}')`);
  /* l'ordre d'enregistrement n'est pas suppose : la coupure est faite a plusieurs endroits */
  const CAS = [['le stock du premier produit', P1, 't_famille_stock'], ['le stock du second', P2, 't_famille_stock'], ['la fiche du second', P2, 't_famille']];
  C.ouvrirCaisse();
  const { b, p, api, erreurs } = await C.connecter();
  const vno = C.venteComptant(api);
  const stocks = () => C.stock(P1) + '/' + C.stock(P2);
  const mvts = () => Number(q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN ('${P1.id}', '${P2.id}')`));
  const M = 'E2E-2312-' + String(Date.now()).slice(-6);
  try {
    /* ---------------- A. vente ---------------- */
    const v = await vno.ajouter(P1, 2);
    await vno.ajouter(P2, 3, v);
    const traces = () => q(`SELECT CONCAT_WS('/', (SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v}'), (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${v}'),
      (SELECT COUNT(*) FROM t_recettes WHERE str_REF_FACTURE = '${v}'), (SELECT COUNT(*) FROM vente_reglement WHERE vente_id = '${v}'))`) + ' stock ' + stocks() + ' mouvements ' + mvts();
    const a0 = traces();
    let ecrites = 0, c;
    /* coupure sur l'un puis sur l'autre produit : l'ordre de traitement n'est pas suppose */
    for (const cas of CAS.concat([['la ligne de vente du second', P2, 't_preenregistrement_detail']])) {
      const nom = cas[0];
      c = await couperPendant(cas, () => vno.cloturer(v));
      ecrites = Math.max(ecrites, c.t ? c.t.ecrites : 0);
      ok('A. Vente, coupure sur ' + nom + ' : clôture coupée, pas annoncée réussie', !!c.t && !c.r.success, JSON.stringify(c.t) + ' ' + JSON.stringify(c.r).slice(0, 120));
      ok('A. Vente, coupure sur ' + nom + ' : RIEN n\'est enregistré (statut, caisse, recette, règlement, stock, mouvements)', traces() === a0, a0 + '  ->  ' + traces());
    }
    ok('A. Vente : au moins une coupure est arrivée après des écritures', ecrites > 0, ecrites + ' ligne(s) déjà écrites');
    let r = {}; for (let i = 0; i < 4 && !r.success; i++) { r = await vno.cloturer(v); }
    ok('A. Vente relancée : enregistrée', r.success === true, JSON.stringify(r).slice(0, 200));
    ok('A. Vente relancée : une fois et une seule (stock 38/57, 2 mouvements, 1 caisse)', C.stock(P1) === 38 && C.stock(P2) === 57 && q(`SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${v}'`) === '1'
      && Number(a0.split(' ').pop()) + 2 === mvts(), traces());

    /* ---------------- B. entree en stock ---------------- */
    const g = q(`SELECT lg_GROSSISTE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${P1.id}'`);
    exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${M}O', '${M}O', 2, '${g}', '${C.ADMIN}', 'is_Closed', NOW(), NOW(), 0, 0, 0);
      INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)
        SELECT '${M}B', '${M}', NOW(), SUM(IF(lg_FAMILLE_ID = '${P1.id}', 5, 7) * int_PAF), 0, SUM(IF(lg_FAMILLE_ID = '${P1.id}', 5, 7) * int_PAF), '${M}O', 'enable', NOW(), NOW(), '${C.ADMIN}' FROM t_famille WHERE lg_FAMILLE_ID IN ('${P1.id}', '${P2.id}');
      INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)
        SELECT CONCAT('${M}D', IF(lg_FAMILLE_ID = '${P1.id}', 1, 2)), '${g}', lg_FAMILLE_ID, '${M}B', IF(lg_FAMILLE_ID = '${P1.id}', 5, 7), 0, IF(lg_FAMILLE_ID = '${P1.id}', 5, 7), int_PRICE, int_PRICE, int_PAF, int_PAF, lg_ZONE_GEO_ID, 'enable', NOW(), NOW(), 0, 0, 0 FROM t_famille WHERE lg_FAMILLE_ID IN ('${P1.id}', '${P2.id}')`);
    const bl = () => q(`SELECT CONCAT_WS('/', (SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${M}B'), (SELECT COUNT(*) FROM t_warehouse WHERE str_REF_LIVRAISON = '${M}'), (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${M}B'),
      (SELECT GROUP_CONCAT(CONCAT(int_PAF, '-', IFNULL(dbl_PRIX_MOYEN_PONDERE, 0)) ORDER BY lg_FAMILLE_ID) FROM t_famille WHERE lg_FAMILLE_ID IN ('${P1.id}', '${P2.id}')))`) + ' stock ' + stocks() + ' mouvements ' + mvts();
    const entrer = () => api('PUT', '../api/v1/commande/validerbl/' + M + 'B?avoirs=differe');
    const b0 = bl();
    ecrites = 0;
    for (const cas of CAS) {
      const nom = cas[0];
      c = await couperPendant(cas, entrer);
      ecrites = Math.max(ecrites, c.t ? c.t.ecrites : 0);
      ok('B. Entrée en stock, coupure sur ' + nom + ' : coupée, pas annoncée réussie', !!c.t && !c.r.success, JSON.stringify(c.t) + ' ' + JSON.stringify(c.r).slice(0, 160));
      ok('B. Entrée en stock, coupure sur ' + nom + ' : RIEN n\'est enregistré (statut du BL, stock, prix, mouvements)', bl() === b0, b0 + '  ->  ' + bl());
    }
    ok('B. Entrée en stock : au moins une coupure est arrivée après des écritures', ecrites > 0, ecrites + ' ligne(s) déjà écrites');
    r = {}; for (let i = 0; i < 4 && !r.success; i++) { r = await entrer(); refus.push(r.msg || ''); }
    ok('B. Entrée relancée : enregistrée une fois et une seule (+5, +7, 2 mouvements)', r.success === true && C.stock(P1) === 43 && C.stock(P2) === 64 && mvts() === Number(b0.split(' ').pop()) + 2
      && q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${M}B'`) === 'is_Closed', JSON.stringify(r).slice(0, 150) + ' ' + bl());
    ok('B. Après une coupure, jamais « pas le privilège » pour un compte qui l\'a', !refus.some((x) => /privilège/.test(x)), refus.filter((x) => /privil/.test(x)).length + ' fois');
    const s2 = bl(); const r2 = await entrer();
    ok('B. Seconde demande : refusée ou sans effet, stock inchangé', bl() === s2, JSON.stringify(r2).slice(0, 200));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally {
    await b.close().catch(() => {});
    const cols = q("SELECT GROUP_CONCAT(CONCAT('`', COLUMN_NAME, '` = VALUES(`', COLUMN_NAME, '`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_famille'");
    exec(`DELETE FROM hmvtproduit WHERE pkey LIKE '${M}D%'; DELETE FROM mvttransaction WHERE pkey = '${M}B'; DELETE FROM notification WHERE entity_ref = '${M}B'; DELETE FROM t_warehouse WHERE str_REF_LIVRAISON = '${M}'; DELETE FROM t_lot WHERE str_REF_LIVRAISON = '${M}';
      DELETE FROM t_etiquette WHERE lg_FAMILLE_ID IN ('${P1.id}', '${P2.id}') AND dt_CREATED >= '${C.DEBUT}'; DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${M}B'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${M}B'; DELETE FROM t_order WHERE lg_ORDER_ID = '${M}O';
      INSERT INTO t_famille SELECT * FROM e2e_2312_f ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE e2e_2312_f`);
    C.nettoyer();
    ok('Bon de livraison d\'essai retiré', q(`SELECT (SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${M}B') + (SELECT COUNT(*) FROM hmvtproduit WHERE pkey LIKE '${M}D%')`) === '0');
  }
  process.exit(C.bilan() ? 1 : 0);
})();
