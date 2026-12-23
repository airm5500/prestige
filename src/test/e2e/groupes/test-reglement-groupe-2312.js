/* PLAN DU 23/12, POINT 4 : LE REGLEMENT D'UNE FACTURE DE GROUPE EST TOUT OU RIEN.
 *
 *  A. une facture du groupe ne peut pas etre reglee (son compte est introuvable) : chaque facture du groupe est essayee a
 *     son tour, donc aussi APRES le passage d'une autre. Le reglement est annonce en echec et RIEN n'est enregistre
 *     (defaut : la procedure proc_populatestatreglementsociete validait la transaction apres chaque facture) ;
 *  B. reglement complet : tout est solde, un dossier, un reglement et un mouvement de caisse par facture, sommes egales ;
 *  C. reglement partiel puis solde : jamais negatif, sommes exactes a chaque etape.
 * Les lignes touchees sont gardees dans des tables e2e_2312_g_* et remises telles quelles.
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const lignes = (s) => q(s).split('\n').map((x) => x.trim()).filter(Boolean);

(async () => {
  C.ouvrirCaisse();
  const { b, api } = await C.connecter();
  const choisir = (min, max) => lignes(`SELECT g.str_CODE_FACTURE FROM t_groupe_factures g JOIN t_facture f ON f.lg_FACTURE_ID = g.lg_FACTURES_ID GROUP BY g.str_CODE_FACTURE
    HAVING COUNT(*) BETWEEN ${min} AND ${max} AND MIN(f.dbl_MONTANT_RESTANT) > 0 AND SUM(IFNULL(g.int_PAYE, 0)) = 0 AND MIN(f.str_STATUT) = 'enable' AND MAX(f.str_STATUT) = 'enable'
    AND NOT EXISTS (SELECT 1 FROM t_dossier_reglement d JOIN t_groupe_factures g2 ON g2.lg_FACTURES_ID = d.lg_FACTURE_ID WHERE g2.str_CODE_FACTURE = g.str_CODE_FACTURE) ORDER BY MAX(f.dt_CREATED) DESC LIMIT 1`)[0];
  const petit = choisir(2, 3), grand = choisir(4, 8) || petit;
  if (!petit) { ok('Jeu d\'essai : une facture de groupe impayée', false); await b.close(); C.nettoyer(); process.exit(1); }
  const groupe = (code) => {
    const f = lignes(`SELECT lg_FACTURES_ID FROM t_groupe_factures WHERE str_CODE_FACTURE = '${code}' ORDER BY 1`), F = C.liste(f);
    const debut = q('SELECT NOW()');
    const T = { t_facture: `lg_FACTURE_ID IN (${F})`, t_facture_detail: `lg_FACTURE_ID IN (${F})`, t_groupe_factures: `lg_FACTURES_ID IN (${F})`,
      t_preenregistrement_compte_client_tiers_payent: `lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN (SELECT str_REF FROM t_facture_detail WHERE lg_FACTURE_ID IN (${F}))`,
      t_tiers_payant: `lg_TIERS_PAYANT_ID IN (SELECT str_CUSTOMER FROM t_facture WHERE lg_FACTURE_ID IN (${F}))`, t_snap_shop_vente_societe: "dt_DAY >= DATE_FORMAT(CURDATE(), '%Y-%m-01')" };
    for (const t of Object.keys(T)) { exec(`DROP TABLE IF EXISTS e2e_2312_g_${t.length > 40 ? 'part' : t}; CREATE TABLE e2e_2312_g_${t.length > 40 ? 'part' : t} AS SELECT * FROM ${t} WHERE ${T[t]}`); }
    const dossiers = `SELECT lg_DOSSIER_REGLEMENT_ID FROM t_dossier_reglement WHERE lg_FACTURE_ID IN (${F}) AND dt_CREATED >= '${debut}' - INTERVAL 1 DAY`;
    const n = (s) => Number(q(s)) || 0;
    return { code, f, F,
      du: n(`SELECT SUM(dbl_MONTANT_RESTANT) FROM t_facture WHERE lg_FACTURE_ID IN (${F})`),
      etat: () => ({ restant: n(`SELECT SUM(dbl_MONTANT_RESTANT) FROM t_facture WHERE lg_FACTURE_ID IN (${F})`), mini: n(`SELECT MIN(dbl_MONTANT_RESTANT) FROM t_facture WHERE lg_FACTURE_ID IN (${F})`),
        paye: n(`SELECT SUM(dbl_MONTANT_PAYE) FROM t_facture WHERE lg_FACTURE_ID IN (${F})`), soldees: n(`SELECT COUNT(*) FROM t_facture WHERE str_STATUT = 'paid' AND lg_FACTURE_ID IN (${F})`),
        details: n(`SELECT SUM(dbl_MONTANT_RESTANT) FROM t_facture_detail WHERE lg_FACTURE_ID IN (${F})`),
        /* reste des dossiers (vente) : egal a celui des lignes de facture des qu'il est renseigne */
        resteFaux: n(`SELECT COUNT(*) FROM t_facture_detail d JOIN t_preenregistrement_compte_client_tiers_payent c ON c.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = d.str_REF WHERE d.lg_FACTURE_ID IN (${F}) AND NOT (c.int_PRICE_RESTE <=> CAST(d.dbl_MONTANT_RESTANT AS SIGNED))`),
        dossiers: n(`SELECT COUNT(*) FROM (${dossiers}) x`), montant: n(`SELECT SUM(dbl_AMOUNT) FROM t_dossier_reglement WHERE lg_DOSSIER_REGLEMENT_ID IN (${dossiers})`),
        reglements: n(`SELECT COUNT(*) FROM t_reglement WHERE str_REF_RESSOURCE IN (${dossiers})`), caisse: n(`SELECT COUNT(*) FROM t_mvt_caisse WHERE str_NUM_PIECE_COMPTABLE IN (${dossiers})`),
        transactions: n(`SELECT COUNT(*) FROM mvttransaction WHERE pkey IN (${dossiers})`), sommeTransactions: n(`SELECT SUM(montant) FROM mvttransaction WHERE pkey IN (${dossiers})`),
        encaisseMois: n("SELECT SUM(int_AMOUNT_ENCAIS) FROM t_snap_shop_vente_societe WHERE dt_DAY >= DATE_FORMAT(CURDATE(), '%Y-%m-01')") }),
      payer: (recu) => api('POST', '../api/v1/reglement-facture/groupe', { CODEFACTURE: code, MODE_REGLEMENT: '1', NET_A_PAYER: String(recu), int_AMOUNT_RECU: String(recu), int_TAUX_CHANGE: '0', LISTDOSSIERS: '[]', checkedList: '[]', mode: '0', str_NOM: '', dt_reglement: q('SELECT CURDATE()') },
        { 'Content-Type': 'application/x-www-form-urlencoded' }),
      remettre: () => {
        const suppr = lignes(dossiers), D = C.liste(suppr);
        exec(`SET FOREIGN_KEY_CHECKS = 0; DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_TYPE_LOG IN (SELECT lg_MVT_CAISSE_ID FROM t_mvt_caisse WHERE str_NUM_PIECE_COMPTABLE IN (${D}));
          DELETE FROM mvttransaction WHERE pkey IN (${D}); DELETE FROM t_mvt_caisse WHERE str_NUM_PIECE_COMPTABLE IN (${D}); DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (${D});
          DELETE FROM t_dossier_reglement_detail WHERE lg_DOSSIER_REGLEMENT_ID IN (${D}); DELETE FROM t_dossier_reglement WHERE lg_DOSSIER_REGLEMENT_ID IN (${D});
          DELETE FROM t_snap_shop_vente_societe WHERE ${T.t_snap_shop_vente_societe} AND dt_CREATED >= '${debut}' AND lg_ID NOT IN (SELECT lg_ID FROM e2e_2312_g_t_snap_shop_vente_societe);
          ${Object.keys(T).map((t) => `REPLACE INTO ${t} SELECT * FROM e2e_2312_g_${t.length > 40 ? 'part' : t};`).join(' ')}`);
      },
      oublier: () => Object.keys(T).forEach((t) => exec(`DROP TABLE IF EXISTS e2e_2312_g_${t.length > 40 ? 'part' : t}`)) };
  };
  const vu = (e) => JSON.stringify(e);
  let g = null;
  try {
    /* ---------------- A. une facture en erreur, a chaque place ---------------- */
    g = groupe(petit);
    const e0 = vu(g.etat());
    for (const [i, f] of g.f.entries()) {
      const client = q(`SELECT str_CUSTOMER FROM t_facture WHERE lg_FACTURE_ID = '${f}'`);
      exec(`SET FOREIGN_KEY_CHECKS = 0; UPDATE t_facture SET str_CUSTOMER = 'ZZE2E-INCONNU' WHERE lg_FACTURE_ID = '${f}'`);
      const r = await g.payer(g.du);
      exec(`SET FOREIGN_KEY_CHECKS = 0; UPDATE t_facture SET str_CUSTOMER = '${client}' WHERE lg_FACTURE_ID = '${f}'`);
      const e1 = vu(g.etat());
      ok('A. Facture ' + (i + 1) + '/' + g.f.length + ' en erreur : règlement annoncé en échec', String(r.status) === '0', JSON.stringify(r).slice(0, 150));
      ok('A. Facture ' + (i + 1) + '/' + g.f.length + ' en erreur : RIEN n\'est enregistré, pour aucune facture', e1 === e0, e0 + '  ->  ' + e1);
      g.remettre();
    }
    g.oublier();
    /* ---------------- B et C. reglements normaux ---------------- */
    for (const code of [...new Set([petit, grand])]) {
      g = groupe(code);
      const origine = vu(g.etat());
      /* un dossier au reste jamais renseigne (1 a 2 % des vraies bases) : le reglement partiel echouait dessus */
      exec(`UPDATE t_preenregistrement_compte_client_tiers_payent SET int_PRICE_RESTE = NULL WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN (SELECT MIN(str_REF) FROM t_facture_detail WHERE lg_FACTURE_ID IN (${g.F}) GROUP BY lg_FACTURE_ID)`);
      const vides = () => exec(`UPDATE t_preenregistrement_compte_client_tiers_payent SET int_PRICE_RESTE = NULL WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN (SELECT MIN(str_REF) FROM t_facture_detail WHERE lg_FACTURE_ID IN (${g.F}) GROUP BY lg_FACTURE_ID)`);
      const a = g.etat(), N = g.f.length;
      const r = await g.payer(g.du), t = g.etat();
      ok('B. Groupe de ' + N + ' factures : règlement complet accepté', String(r.status) === '1', JSON.stringify(r).slice(0, 150));
      ok('B. Groupe de ' + N + ' : tout est soldé, ' + N + ' dossiers, règlements et mouvements, sommes = dû', t.restant === 0 && t.details === 0 && t.paye === a.paye + g.du && t.soldees === N && t.montant === g.du && t.sommeTransactions === g.du
        && [t.dossiers, t.reglements, t.caisse, t.transactions].every((x) => x === N), g.du + ' ' + vu(t));
      ok('B. Groupe de ' + N + ' : encaissement du mois par organisme augmenté du même montant', t.encaisseMois === a.encaisseMois + g.du, a.encaisseMois + ' -> ' + t.encaisseMois);
      g.remettre(); vides();
      const moitie = Math.round(g.du / 2);
      const r1 = await g.payer(moitie), p1 = g.etat();
      ok('C. Groupe de ' + N + ' : règlement partiel, reste exact et jamais négatif', String(r1.status) === '1' && p1.restant === g.du - moitie && p1.details === g.du - moitie && p1.mini >= 0 && p1.montant === moitie && p1.sommeTransactions === moitie && p1.resteFaux <= a.resteFaux, moitie + ' / ' + g.du + ' ' + vu(p1));
      const r2 = await g.payer(g.du - moitie), p2 = g.etat();
      ok('C. Groupe de ' + N + ' : le reste réglé ensuite, tout est soldé', String(r2.status) === '1' && p2.restant === 0 && p2.montant === g.du && p2.soldees === N && p2.resteFaux === 0, JSON.stringify(r2).slice(0, 120) + ' ' + vu(p2));
      g.remettre();
      ok('Bilan : groupe de ' + N + ' remis comme avant', vu(g.etat()) === origine, vu(g.etat()));
      g.oublier();
    }
    g = null;
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally {
    await b.close().catch(() => {});
    if (g) { g.remettre(); g.oublier(); }
    C.nettoyer();
  }
  process.exit(C.bilan() ? 1 : 0);
})();
