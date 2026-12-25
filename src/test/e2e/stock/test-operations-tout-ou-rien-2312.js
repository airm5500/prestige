/* PLAN DU 23/12, POINT 4 : UNE OPERATION ANNONCEE EN ECHEC NE LAISSE RIEN ; UNE OPERATION REPETEE NE COMPTE QU'UNE FOIS.
 *
 * Trois operations pouvaient rester a moitie enregistrees :
 *  A. ajustement de deux produits dont le second n'a plus de ligne de stock : le premier etait corrige, puis corrige
 *     une seconde fois a la reprise ;
 *  B. reglement d'une facture de groupe avec un mode de reglement inconnu : l'ecran annoncait « effectue », avec un
 *     dossier de reglement sans reglement ni mouvement de caisse ;
 *  C. retour d'un depot : chaque nouvelle confirmation (double clic, clic sur la case vide d'un retour confirme)
 *     deplacait encore le stock.
 * Chaque cas verifie aussi que l'operation normale marche toujours (non-regression) et ses traces exactes.
 */
const C = require('../audits/commun');
const { ok, q, exec, MARQUE } = C;
const M = 'E2E-2312-' + String(Date.now()).slice(-6);

(async () => {
  const UN = "AND f.bool_RESERVE = 0 AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) = 1 AND EXISTS (SELECT 1 FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.str_STATUT = 'enable' AND x.lg_EMPLACEMENT_ID = '1') AND NOT EXISTS (SELECT 1 FROM t_lot l WHERE l.lg_FAMILLE_ID = f.lg_FAMILLE_ID)";
  const P1 = C.produit(0, 50, UN), P2 = C.produit(1, 70, UN);
  if (!P1.id || !P2.id) { C.etat.produits = C.etat.produits.filter((x) => x.id); ok('Jeu d\'essai : deux produits sans lot', false); C.nettoyer(); process.exit(1); }
  const deux = `'${P1.id}', '${P2.id}'`;
  C.ouvrirCaisse();
  const { b, p, api, erreurs } = await C.connecter();
  const mvts = () => Number(q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${deux})`));
  const ajusts = [];
  let factures = [];
  const depot = M + 'DEP';
  try {
    /* ---------------- A. ajustement ---------------- */
    const creer = async (n1, n2) => {
      const id = M + 'A' + ajusts.length; ajusts.push(id);
      exec(`INSERT INTO t_ajustement (lg_AJUSTEMENT_ID, lg_USER_ID, str_NAME, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${id}', '${C.ADMIN}', '${id}', 'is_Process', NOW(), NOW());
        INSERT INTO t_ajustement_detail (lg_AJUSTEMENTDETAIL_ID, int_NUMBER, int_NUMBER_CURRENT_STOCK, int_NUMBER_AFTER_STOCK, lg_FAMILLE_ID, lg_AJUSTEMENT_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES
        ('${id}-1', ${n1}, 50, ${50 + n1}, '${P1.id}', '${id}', 'is_Process', NOW(), NOW()), ('${id}-2', ${n2}, 70, ${70 + n2}, '${P2.id}', '${id}', 'is_Process', NOW() + INTERVAL 1 SECOND, NOW())`);
      return id;
    };
    /* v1 = la route de l'ecran « Ajustement » ; v2 = l'autre realisation, encore servie */
    for (const voie of ['v1', 'v2']) {
      const clore = (id) => api('PUT', '../api/' + voie + '/ajustement/' + id, { description: MARQUE });
      exec(`UPDATE t_famille_stock SET int_NUMBER = 50, int_NUMBER_AVAILABLE = 50 WHERE lg_FAMILLE_ID = '${P1.id}' AND lg_EMPLACEMENT_ID = '1';
        UPDATE t_famille_stock SET int_NUMBER = 70, int_NUMBER_AVAILABLE = 70 WHERE lg_FAMILLE_ID = '${P2.id}' AND lg_EMPLACEMENT_ID = '1'`);
      const a1 = await creer(4, 6);
      const m0 = mvts();
      exec(`UPDATE t_famille_stock SET lg_EMPLACEMENT_ID = NULL WHERE lg_FAMILLE_ID = '${P2.id}' AND lg_EMPLACEMENT_ID = '1'`);
      let r = await clore(a1);
      const s1 = C.stock(P1), m1 = mvts();
      exec(`UPDATE t_famille_stock SET lg_EMPLACEMENT_ID = '1' WHERE lg_FAMILLE_ID = '${P2.id}' AND lg_EMPLACEMENT_ID IS NULL`);
      ok('A. (' + voie + ') Ajustement interrompu : annoncé en échec', r.success === false && !/déjà/.test(r.msg || ''), JSON.stringify(r).slice(0, 200));
      ok('A. (' + voie + ') Ajustement interrompu : le premier produit n\'a pas bougé (50), aucun mouvement', s1 === 50 && m1 === m0, 'stock ' + s1 + ', mouvements +' + (m1 - m0));
      r = await clore(a1);
      ok('A. (' + voie + ') Ajustement repris : chaque produit corrigé UNE fois (54 / 76), 2 mouvements', r.success === true && C.stock(P1) === 54 && C.stock(P2) === 76 && mvts() === m0 + 2, C.stock(P1) + ' / ' + C.stock(P2) + ', mouvements +' + (mvts() - m0) + ' ' + JSON.stringify(r).slice(0, 200));
    }
    let r;

    /* ---------------- B. reglement de groupe ---------------- */
    const code = q(`SELECT g.str_CODE_FACTURE FROM t_groupe_factures g JOIN t_facture f ON f.lg_FACTURE_ID = g.lg_FACTURES_ID GROUP BY g.str_CODE_FACTURE
      HAVING MIN(f.dbl_MONTANT_RESTANT) > 0 AND COUNT(*) BETWEEN 2 AND 6 AND SUM(IFNULL(g.int_PAYE, 0)) = 0 AND MIN(f.str_STATUT) = 'enable' AND MAX(f.str_STATUT) = 'enable'
      AND NOT EXISTS (SELECT 1 FROM t_dossier_reglement d JOIN t_groupe_factures g2 ON g2.lg_FACTURES_ID = d.lg_FACTURE_ID WHERE g2.str_CODE_FACTURE = g.str_CODE_FACTURE) ORDER BY MAX(f.dt_CREATED) DESC LIMIT 1`);
    factures = q(`SELECT lg_FACTURES_ID FROM t_groupe_factures WHERE str_CODE_FACTURE = '${code}'`).split('\n').map((x) => x.trim());
    const F = C.liste(factures);
    const du = Number(q(`SELECT SUM(dbl_MONTANT_RESTANT) FROM t_facture WHERE lg_FACTURE_ID IN (${F})`));
    const etatF = () => q(`SELECT GROUP_CONCAT(CONCAT_WS(':', dbl_MONTANT_RESTANT, dbl_MONTANT_PAYE, str_STATUT) ORDER BY lg_FACTURE_ID) FROM t_facture WHERE lg_FACTURE_ID IN (${F})`)
      + ' dossiers ' + q(`SELECT COUNT(*) FROM t_dossier_reglement WHERE lg_FACTURE_ID IN (${F})`) + ' caisse ' + q(`SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_USER_ID = '${C.ADMIN}' AND dt_CREATED >= '${C.DEBUT}'`);
    const f0 = etatF();
    const payer = (mode) => api('POST', '../api/v1/reglement-facture/groupe', { CODEFACTURE: code, MODE_REGLEMENT: mode, NET_A_PAYER: String(du), int_AMOUNT_RECU: String(du), int_TAUX_CHANGE: '0', LISTDOSSIERS: '[]', checkedList: '[]', mode: '0', str_NOM: '', dt_reglement: q('SELECT CURDATE()') },
      { 'Content-Type': 'application/x-www-form-urlencoded' });
    const g1 = await payer('ZZINCONNU');
    ok('B. Règlement de groupe incomplet : annoncé en échec, jamais « effectué »', String(g1.status) === '0' || g1.success === '0', JSON.stringify(g1).slice(0, 200));
    ok('B. Règlement de groupe incomplet : aucune facture touchée, aucun dossier, aucun mouvement de caisse', etatF() === f0, f0 + '  ->  ' + etatF());

    /* ---------------- C. retour depot ---------------- */
    const copie = (table, cle, valeur, id, plus) => exec(`CREATE TEMPORARY TABLE tc SELECT * FROM ${table} WHERE ${cle} = '${valeur}' LIMIT 1; UPDATE tc SET ${cle} = '${id}'${plus}; INSERT INTO ${table} SELECT * FROM tc`);
    copie('t_emplacement', 'lg_EMPLACEMENT_ID', '1', depot, ", str_NAME = 'ZZE2E DEPOT', str_DESCRIPTION = 'ZZE2E DEPOT', bool_SAME_LOCATION = 1");
    exec(`INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION) VALUES ('${M}S1', '${P1.id}', 20, 20, NOW(), NOW(), '${depot}', 'enable', 0, 0);
      INSERT INTO t_retourdepot (lg_RETOURDEPOT_ID, dbl_AMOUNT, lg_EMPLACEMENT_ID, lg_USER_ID, str_NAME, str_DESCRIPTION, str_STATUT, dt_CREATED, dt_UPDATED, bool_FLAG, bool_pending, PKEY) VALUES ('${M}R', 0, '${depot}', '${C.ADMIN}', '${M}', 'ZZE2E', 'is_Closed', NOW(), NOW(), 0, 1, '${depot}');
      INSERT INTO t_retourdepotdetail (lg_RETOURDEPOTDETAIL_ID, lg_RETOURDEPOT_ID, lg_FAMILLE_ID, int_STOCK, int_PRICE_DETAIL, int_PRICE, int_NUMBER_RETURN, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${M}RD', '${M}R', '${P1.id}', 20, 100, 300, 3, 'is_Closed', NOW(), NOW()),
      ('${M}RE', '${M}R', '${P2.id}', 0, 100, 200, 2, 'is_Closed', NOW() + INTERVAL 1 SECOND, NOW())`);
    const auDepot = (P) => q(`SELECT IFNULL(MAX(int_NUMBER_AVAILABLE), 'aucun') FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P.id}' AND lg_EMPLACEMENT_ID = '${depot}'`);
    const etatC = () => [C.stock(P1), auDepot(P1), C.stock(P2), auDepot(P2), 'mouvements ' + mvts(), 'retours ' + q(`SELECT COUNT(*) FROM t_retourdepot WHERE dt_CREATED >= '${C.DEBUT}' AND str_NAME = '${M}'`)].join(' ');
    const confirmer = () => api('PUT', '../api/v1/depot/validerretourdepot/' + M + 'R');
    const c0 = etatC();
    const r1 = await confirmer();
    ok('C. Retour dont un produit n\'a pas de stock au dépôt : échec, rien n\'a bougé', r1.success === false && etatC() === c0, c0 + '  ->  ' + etatC());
    exec(`INSERT IGNORE INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION) VALUES ('${M}S2', '${P2.id}', 9, 9, NOW(), NOW(), '${depot}', 'enable', 0, 0)`);
    const [x1, x2, mm] = [C.stock(P1), C.stock(P2), mvts()];
    const [d1, d2] = [Number(auDepot(P1)), Number(auDepot(P2))];
    /* deux postes confirment en meme temps : un seul passe, le stock bouge une fois */
    const deuxPostes = await Promise.all([confirmer(), confirmer()]);
    const r2 = deuxPostes.find((x) => x.success) || deuxPostes[0];
    ok('C. Deux premières confirmations en même temps : une seule acceptée', deuxPostes.filter((x) => x.success === true).length === 1, JSON.stringify(deuxPostes));
    ok('C. Retour confirmé : officine +3 / +2, dépôt −3 / −2, 4 mouvements', r2.success === true && C.stock(P1) === x1 + 3 && C.stock(P2) === x2 + 2 && Number(auDepot(P1)) === d1 - 3 && Number(auDepot(P2)) === d2 - 2 && mvts() === mm + 4, etatC() + ' ' + JSON.stringify(r2));
    const c1 = etatC();
    const paire = await Promise.all([confirmer(), confirmer()]);
    ok('C. Deux nouvelles confirmations en même temps : refusées, stock inchangé', paire.every((x) => x.success === false && /déjà confirmé/.test(x.msg || '')) && etatC() === c1, c1 + '  ->  ' + etatC() + ' ' + JSON.stringify(paire));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally {
    await b.close().catch(() => {});
    const A = C.liste(ajusts), F = C.liste(factures);
    exec(`UPDATE t_famille_stock SET lg_EMPLACEMENT_ID = '1' WHERE lg_FAMILLE_ID = '${P2.id}' AND lg_EMPLACEMENT_ID IS NULL;
      DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${deux}) AND createdAt >= '${C.DEBUT}';
      DELETE FROM t_retourdepotdetail WHERE lg_RETOURDEPOT_ID IN (SELECT lg_RETOURDEPOT_ID FROM t_retourdepot WHERE str_NAME = '${M}'); DELETE FROM t_retourdepot WHERE str_NAME = '${M}';
      DELETE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '${depot}'; DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${depot}';
      DELETE FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID IN (${A}); DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (${A}); DELETE FROM notification WHERE entity_ref IN (${A});`);
    if (factures.length) { exec(`DELETE FROM t_dossier_reglement_detail WHERE lg_DOSSIER_REGLEMENT_ID IN (SELECT lg_DOSSIER_REGLEMENT_ID FROM t_dossier_reglement WHERE lg_FACTURE_ID IN (${F}) AND dt_CREATED >= '${C.DEBUT}'); DELETE FROM t_dossier_reglement WHERE lg_FACTURE_ID IN (${F}) AND dt_CREATED >= '${C.DEBUT}'`); }
    C.nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT (SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${depot}') + (SELECT COUNT(*) FROM t_retourdepot WHERE str_NAME = '${M}') + (SELECT COUNT(*) FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (${A}))`) === '0');
  }
  process.exit(C.bilan() ? 1 : 0);
})();
