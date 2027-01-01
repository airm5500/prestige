/* CLOTURE D'INVENTAIRE : ordre des verrous face a une reprise « livre non facture » et a une vente (soupcon de Codex, 01/01).
 * La cloture ecrivait tous les stocks, puis toutes les fiches ; la reprise et la vente prennent la fiche, puis le stock.
 * Cloture, reprise et vente au comptant sont les vraies requetes de Prestige. Une session externe ne fait que retenir la
 * cloture entre ses deux etapes (elle garde le stock par type d'un autre produit de l'inventaire), le temps que l'autre
 * operation arrive : sur un gros inventaire cet intervalle existe tout seul.
 *  1. cloture et reprise ; 2. cloture et vente au comptant ; 3. cloture et vente d'un detail (stock de la boite, puis fiche
 *     du produit suivant) : aucune n'est interrompue (erreur 1213), stock, mouvements et inventaire justes.
 * Marque ZZE2E-CIV, base d'essai seulement.
 */
const A = require('../audits/commun');
const { ENV_E2E, ok, q, exec } = A;

const M = 'ZZE2E-CIV';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = '' AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const BLD = q('SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail ORDER BY dt_CREATED DESC LIMIT 1');
const BASE = Number(q(`SELECT COALESCE(MAX(CAST(int_CIP AS UNSIGNED)), 99874000) FROM t_famille WHERE int_CIP LIKE '99874%'`)) + 10;
const F = {};
['0', 'A', 'C'].forEach((k, i) => { F[k] = { id: `${M}-${k}`, cip: String(BASE + i) }; });
const FICHES = Object.values(F).map((f) => f.id);
const DROITS = ['P_SM_LIVRE_NON_FACTURE', 'P_VALIDER_RETOUR_FRS', 'P_CLOTURER_INVENTAIRE'];

function retirer() {
  const bls = `(SELECT b.lg_BON_LIVRAISON_ID FROM t_bon_livraison b LEFT JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE b.str_REF_LIVRAISON LIKE '${M}%')`;
  const rets = lignes(q(`SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN ${bls}`));
  const cmds = lignes(q(`SELECT lg_ORDER_ID FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${M}%' AND lg_ORDER_ID IS NOT NULL`));
  const pieces = lignes(q(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${M}%'`));
  const liste = ids([...rets, ...cmds, ...pieces, 'aucun']);
  exec(`DELETE FROM t_event_log WHERE str_MODULE_CONCERN LIKE '${M}%'; `
    + `DELETE FROM t_mouvement WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_mouvement_snapshot WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_snapshot_famillesell WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE l FROM maj_rapide_reserve_ligne l WHERE l.lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM maj_rapide_reserve WHERE lg_INVENTAIRE_ID LIKE '${M}%'; DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID LIKE '${M}%'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID LIKE '${M}%';`
    + `DELETE p FROM t_bl_non_facture_operation p JOIN t_bl_non_facture n ON n.id = p.ligne_id WHERE n.id LIKE '${M}%'; DELETE FROM t_bl_non_facture WHERE id LIKE '${M}%';`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${liste}) OR str_TYPE_LOG IN (${ids(FICHES)}) OR (dt_CREATED >= CURDATE() - INTERVAL 1 DAY AND str_DESCRIPTION LIKE '%${M}%');`
    + `DELETE FROM notification WHERE entity_ref IN (${liste});`
    + `DELETE FROM mvttransaction WHERE pkey IN (${liste});`
    + `DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${liste});`
    + `DELETE FROM t_retour_fournisseur_detail WHERE lg_FAMILLE_ID IN (${ids(FICHES)}) OR lg_RETOUR_FRS_ID IN (${liste});`
    + `DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${liste});`
    + `DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${M}%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}%' OR lg_ORDER_ID IN (${liste});`
    + `DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${M}-%';`
    + `DELETE FROM mvttransaction WHERE uuid = '${M}-MVT' OR pkey LIKE '${M}%';`
    + `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`);
}

function fiche(k, stock) {
  const f = F[k];
  exec(`CREATE TEMPORARY TABLE zf AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `UPDATE zf SET lg_FAMILLE_ID = '${f.id}', int_CIP = '${f.cip}', str_NAME = 'ZZE2E CIV ${k}', str_DESCRIPTION = 'ZZE2E CIV ${k}', int_PRICE = 1000, int_PAF = 700,`
    + ` dt_CREATED = '2026-06-01 10:00:00', int_CIP2 = NULL, int_EAN13 = NULL, str_STATUT = 'enable', bool_CALCUL_SEUIL = 1;`
    + `INSERT INTO t_famille SELECT * FROM zf; DROP TEMPORARY TABLE zf;`
    + `UPDATE t_famille SET dbl_PRIX_MOYEN_PONDERE = 700 WHERE lg_FAMILLE_ID = '${f.id}';`
    + `INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION)`
    + ` VALUES ('${f.id}-S', '${f.id}', ${stock}, ${stock}, NOW(), NOW(), '1', 'enable', 0, 0);`
    + `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${f.id}-R', '${f.id}', '2', '1', 'ZZE2E', 'ZZE2E', NOW(), NOW(), 'enable', 0), ('${f.id}-T', '${f.id}', '1', '1', 'ZZE2E', 'ZZE2E', NOW(), NOW(), 'enable', ${stock});`);
}
const stock = (k) => q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${F[k].id}' AND lg_EMPLACEMENT_ID = '1'`);

const { spawn } = require('child_process');
/* la vente : stock de X (boite, sans sa fiche), un temps, puis fiche de Y ; code 0 = pas interrompue */
const vente = (x, y) => new Promise((r) => {
  const c = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-e',
    `SET autocommit=0; SELECT lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_ID = '${F[x].id}' FOR UPDATE; SELECT SLEEP(4);`
    + ` SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${F[y].id}' FOR UPDATE; COMMIT;`]);
  let err = '';
  c.stderr.on('data', (d) => { err += d; });
  c.on('exit', (code) => r({ code, err: err.trim().slice(0, 160) }));
});

(async () => {
  retirer();
  ok('Préparation', MODELE && BLD && USER, [MODELE, BLD, USER].join(' '));
  fiche('A', 10); fiche('C', 8); fiche('0', 20);
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${M}-O', '${M}-BLA', 2, lg_GROSSISTE_ID, '${USER}', 'is_Closed', NOW(), NOW(), 0, 1, 0 FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${M}-BLA', '${M}-BLA', CURDATE() - INTERVAL 1 DAY, 9800, 0, 9800, '${M}-O', 'is_Closed', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY, '${USER}');`
    + ['C', 'A'].map((k, i) => `CREATE TEMPORARY TABLE zb AS SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${BLD}';`
      + `UPDATE zb SET lg_BON_LIVRAISON_DETAIL = '${M}-BLD${i}${k}', lg_BON_LIVRAISON_ID = '${M}-BLA', lg_FAMILLE_ID = '${F[k].id}', int_QTE_CMDE = 8, int_QTE_RECUE = 8,`
      + ` int_QTE_UG = 0, int_PAF = 700, int_PRIX_VENTE = 1000, int_QTE_MANQUANT = 0, str_STATUT = 'is_Closed', dt_CREATED = NOW() - INTERVAL ${10 - i} MINUTE;`
      + `INSERT INTO t_bon_livraison_detail SELECT * FROM zb; DROP TEMPORARY TABLE zb;`).join('')
    + `CREATE TEMPORARY TABLE zm AS SELECT m.* FROM mvttransaction m JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = m.pkey LIMIT 1;`
    + `UPDATE zm SET uuid = '${M}-MVT', pkey = '${M}-BLA', reference = '${M}-BLA', createdAt = NOW() - INTERVAL 1 DAY, mvtdate = CURDATE() - INTERVAL 1 DAY, lg_USER_ID = '${USER}';`
    + `INSERT INTO mvttransaction SELECT * FROM zm; DROP TEMPORARY TABLE zm;`
    + `INSERT INTO t_bl_non_facture (id, detail_id, bl_id, quantite, quantite_entree, prix_prevu, user_id, created_at, updated_at)`
    + ` VALUES ('${M}-LC', '${M}-BLD0C', '${M}-BLA', 6, 6, 700, '${USER}', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY), ('${M}-LA', '${M}-BLD1A', '${M}-BLA', 6, 6, 700, '${USER}', NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY);`);
  exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, str_CREATED_BY)
     SELECT CONCAT('${M}-', LEFT(MD5(CONCAT(ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID)), 20)), ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), 'e2e'
     FROM (SELECT DISTINCT x.lg_ROLE_ID FROM t_role_user x WHERE x.lg_USER_ID = '${USER}') ru
     JOIN t_privilege p ON p.str_NAME IN (${ids(DROITS)})
     WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege d WHERE d.lg_ROLE_ID = ru.lg_ROLE_ID AND d.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID)`);
  const s = await A.connecter();
  const p = s.p;
  const appel = (methode, url, corps) => p.evaluate(async ([m, u, c]) => {
    const r = await fetch(u, { method: m, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: c });
    const t = await r.text();
    try { return JSON.parse(t); } catch (e) { return { http: r.status, texte: t.slice(0, 200) }; }
  }, [methode, url, corps === undefined ? undefined : JSON.stringify(corps)]);

  const inventaire = (n, comptes) => exec(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)`
    + ` VALUES ('${M}-I${n}', '${M}-I${n}', '${M}', 'emplacement', 'enable', NOW(), NOW(), '${USER}', '1');`
    /* C avant A : l'ordre des lignes n'est pas celui des produits */
    + ['C', 'A', '0'].map((x) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)`
      + ` VALUES ('${M}-I${n}', '${F[x].id}', ${comptes[x] === undefined ? stock(x) : comptes[x]}, ${stock(x)}, 'enable', NOW(), NOW(), 1, '', '${F[x].id}-S');`).join(''));
  const cloture = (n) => appel('PUT', `../api/v1/commande/clotureinventaire/${M}-I${n}`);
  const statut = (n) => q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${M}-I${n}'`);
  const attentes = () => Number(q("SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE trx_state = 'LOCK WAIT'"));
  const jusqua = async (n) => { for (let i = 0; i < 60; i++) { if (attentes() >= n) { return true; } await p.waitForTimeout(150); } return false; };
  const dernier = () => { const t = q('SHOW ENGINE INNODB STATUS').replace(/\\n/g, '\n'), i = t.indexOf('LATEST DETECTED DEADLOCK'); return i < 0 ? '' : t.slice(i).split('\n')[2] || ''; };
  /* retient la cloture sur le stock par type de C, apres son ecriture des stocks du rayon */
  const retenir = (verrou) => { const c = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-n']);
    const pret = new Promise((f) => c.stdout.once('data', f));
    c.stdin.write(`SET autocommit=0; ${verrou || `SELECT lg_TYPE_STOCK_FAMILLE_ID FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID = '${F.C.id}-T' FOR UPDATE`};\n`);
    return { pret, lacher: () => c.stdin.end('COMMIT;\n') }; };
  const essai = async (nom, n, action, verrou) => {
    const avant = dernier(), r = retenir(verrou);
    await r.pret;
    const ci = cloture(n), un = await jusqua(1);
    const a = action(), deux = await jusqua(2);
    r.lacher();
    const rc = await ci, ra = await a, apres = dernier();
    ok(`${nom} : les deux opérations se croisent vraiment`, un && deux, `${un} ${deux}`);
    ok(`${nom} : aucun interblocage dans la base`, apres === avant, apres);
    ok(`${nom} : la clôture aboutit`, rc.success === true && statut(n) === 'is_Closed', JSON.stringify(rc).slice(0, 200));
    ok(`${nom} : l'autre opération aboutit`, ra.success === true, JSON.stringify(ra).slice(0, 220));
  };
  const mvts = () => q(`SELECT IFNULL(GROUP_CONCAT(x ORDER BY x SEPARATOR ' '), '') FROM (SELECT CONCAT(RIGHT(lg_FAMILLE_ID, 1), ':', typeMvt, ':', qteDebut, '>', qteFinale) x FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)})) y`);
  const reste = (k) => Number(q(`SELECT n.quantite_entree - IFNULL((SELECT SUM(p.quantite) FROM t_bl_non_facture_operation p WHERE p.ligne_id = n.id AND p.annule_le IS NULL), 0) FROM t_bl_non_facture n WHERE n.id = '${M}-L${k}'`));
  const lot = (n, prix) => ['C', 'A'].map((k) => ({ id: `${M}-L${k}`, reste: reste(k), quantite: n, ...(prix ? { prix } : {}) }));

  /* 1. reprise de 2 boites de A pendant la cloture (A compte 9 pour 10, C compte 7 pour 8) */
  inventaire(1, { A: 9, C: 7 });
  let libre = '';
  await essai('1. Clôture et reprise', 1, () => {
    try { libre = q(`SELECT lg_FAMILLE_STOCK_ID FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID = '${F['0'].id}-S' FOR UPDATE NOWAIT`); } catch (e) { libre = 'verrouillé'; }
    return appel('POST', '../api/v1/livre-non-facture/reprises', { lignes: lot(2).filter((x) => x.id.endsWith('A')) });
  });
  ok('1. Pendant la clôture, le stock d\'un produit sans écart reste libre', libre === `${F['0'].id}-S`, libre);
  ok('1. Bilan : compté 9 puis 2 reprises, A = 7 ; C = 7 ; reste 4', stock('A') === '7' && stock('C') === '7' && reste('A') === 4, `A=${stock('A')} C=${stock('C')} reste ${reste('A')}`);
  const m1 = mvts();
  ok('1. Bilan : un mouvement d\'inventaire par produit, un mouvement de retour enchaîné', /A:04:10>9/.test(m1) && /C:04:8>7/.test(m1) && /A:\d+:9>7/.test(m1) && /0:04:20>20/.test(m1) && m1.split(' ').length === 4, m1);

  /* 2. vente au comptant de 1 boite de A et 2 du produit 0, sans ecart et premier dans l'ordre des produits : la cloture
     relit aussi la fiche des lignes sans ecart (historique) */
  exec(`UPDATE t_famille_stock SET int_NUMBER = 7, int_NUMBER_AVAILABLE = 7 WHERE lg_FAMILLE_ID IN ('${F.A.id}', '${F.C.id}'); DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`);
  inventaire(2, { A: 6, C: 5 });
  A.ouvrirCaisse();
  const vc = A.venteComptant(s.api), v = await vc.ajouter({ id: F.A.id, pu: 1000 }, 1);
  await vc.ajouter({ id: F['0'].id, pu: 1000 }, 2, v);
  ok('2. Vente au comptant de deux produits préparée', !!v && q(`SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${v}'`) === '2', v);
  await essai('2. Clôture et vente au comptant', 2, () => vc.cloturer(v));
  ok('2. Bilan : compté 6 puis 1 vendue, A = 5 ; C = 5 ; vente close', stock('A') === '5' && stock('C') === '5' && stock('0') === '18' && q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v}'`) === 'is_Closed', `A=${stock('A')} C=${stock('C')}`);
  const m2 = mvts();
  ok('2. Bilan : mouvements enchaînés, un par opération', /A:04:7>6/.test(m2) && /C:04:7>5/.test(m2) && /A:\d+:6>5/.test(m2) && /0:04:20>20/.test(m2) && /0:\d+:20>18/.test(m2) && m2.split(' ').length === 5, m2);

  /* 3. vente d'un detail : stock de la boite A, puis fiche de C ; la cloture doit prendre les produits dans cet ordre */
  inventaire(3, { A: 4, C: 4 });
  const av = dernier(), vd = vente('A', 'C');
  await p.waitForTimeout(1000);
  const c3 = cloture(3), att = await jusqua(1), r3 = await vd, rc3 = await c3;
  ok('3. Clôture et vente d\'un détail : croisées, aucune interrompue', att && r3.code === 0 && rc3.success === true && dernier() === av, JSON.stringify([att, r3, rc3]).slice(0, 300));
  ok('3. Bilan : stocks comptés (A 4, C 4)', stock('A') === '4' && stock('C') === '4', `A=${stock('A')} C=${stock('C')}`);
  /* 4. cloture du rayon (MAJ rapide de 2 boites sur C) et cloture d'une reserve, en meme temps (Codex, 01/01) : la premiere
     est retenue sur la fiche de C, apres le stock de A ; la seconde tient les reserves et lit le stock de A */
  exec(`UPDATE t_type_stock_famille SET int_NUMBER = 5 WHERE lg_TYPE_STOCK_FAMILLE_ID IN ('${F.A.id}-R', '${F.C.id}-R');`);
  inventaire(4, { A: 3, C: 6 });
  exec(`UPDATE t_inventaire_famille SET int_NUMBER_INIT = 6, int_MAJ_QTE = 2, int_MAJ_RAYON_VU = 4, int_MAJ_RESERVE_VU = 5, lg_USER_MAJ = '${USER}', dt_MAJ = NOW() WHERE lg_INVENTAIRE_ID = '${M}-I4' AND lg_FAMILLE_ID = '${F.C.id}';`);
  inventaire(5, { A: 6, C: 4 });
  exec(`UPDATE t_inventaire SET str_TYPE = 'reserve' WHERE lg_INVENTAIRE_ID = '${M}-I5'; UPDATE t_inventaire_famille SET int_NUMBER_INIT = 5 WHERE lg_INVENTAIRE_ID = '${M}-I5' AND lg_FAMILLE_ID <> '${F['0'].id}'; UPDATE t_inventaire_famille SET int_NUMBER = 0, int_NUMBER_INIT = 0 WHERE lg_INVENTAIRE_ID = '${M}-I5' AND lg_FAMILLE_ID = '${F['0'].id}';`);
  await essai('4. Clôture du rayon et clôture de la réserve', 4, () => cloture(5), `SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${F.C.id}' FOR UPDATE`);
  const reserve = (k) => q(`SELECT int_NUMBER FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID = '${F[k].id}-R'`);
  ok('4. Bilan : rayon A 3, C 6 (4 + MAJ 2) ; réserve comptée A 6, C 4', stock('A') === '3' && stock('C') === '6' && reserve('A') === '6' && reserve('C') === '4', `rayon ${stock('A')} ${stock('C')} ; réserve ${reserve('A')} ${reserve('C')}`);
  const mr = q(`SELECT GROUP_CONCAT(CONCAT(RIGHT(lg_FAMILLE_ID, 1), ':', str_TYPE, ':', int_STOCK_RESERVE_AVANT, '>', int_STOCK_RESERVE_APRES) ORDER BY 1 SEPARATOR ' ') FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`);
  ok('4. Bilan : trois mouvements de réserve, enchaînés', /A:AJUSTEMENT:5>6/.test(mr) && /C:REASSORT:5>3/.test(mr) && /C:AJUSTEMENT:3>4/.test(mr) && mr.split(' ').length === 3, mr);

  await s.b.close();
  A.nettoyer();
  retirer();
  const restes = q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}%') + (SELECT COUNT(*) FROM t_famille_stock WHERE lg_FAMILLE_ID LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${M}%') + (SELECT COUNT(*) FROM t_bon_livraison_detail WHERE lg_FAMILLE_ID LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID LIKE '${M}%' OR str_REF_ORDER LIKE '${M}%') + (SELECT COUNT(*) FROM t_bl_non_facture WHERE id LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_bl_non_facture_operation WHERE ligne_id LIKE '${M}%') + (SELECT COUNT(*) FROM t_retour_fournisseur_detail WHERE lg_FAMILLE_ID LIKE '${M}%')
    + (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID LIKE '${M}%') + (SELECT COUNT(*) FROM mvttransaction WHERE reference LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID LIKE '${M}%') + (SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_FAMILLE_ID LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_mouvement WHERE lg_FAMILLE_ID LIKE '${M}%') + (SELECT COUNT(*) FROM t_mouvement_snapshot WHERE lg_FAMILLE_ID LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID LIKE '${M}%') + (SELECT COUNT(*) FROM maj_rapide_reserve WHERE lg_INVENTAIRE_ID LIKE '${M}%')
    + (SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_FAMILLE_ID LIKE '${M}%') + (SELECT COUNT(*) FROM t_event_log WHERE str_MODULE_CONCERN LIKE '${M}%')`);
  ok('Nettoyage : aucune donnée d\'essai ne reste', restes === '0', restes);
  process.exitCode = A.bilan() ? 1 : 0;
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { A.nettoyer(); retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
