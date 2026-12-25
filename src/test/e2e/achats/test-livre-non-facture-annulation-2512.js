/* LIVRE NON FACTURE (25/12) : ANNULATION D'UNE FACTURE, points N12 a N16 de la 4e contre-verification.
 *
 * Regle verifiee : apres chaque annulation, le prix moyen et la fiche sont ceux qu'auraient donnes les seules factures
 * encore actives, avec les memes entrees et les memes ventes. Un produit par cas, BL entres par leur route :
 *  N12. BL suivant entre apres rupture : sa boite, deja corrigee, ne l'est pas une 2e fois ;
 *  N13. facture corrigee en deux temps : un seul arrondi ;
 *  N14. facture restante a un autre prix : la fiche et le prix du grossiste prennent le sien, puis l'etat d'avant ;
 *  N15. boite vendue avant l'entree suivante : l'annulation ne touche pas le nouveau stock ;
 *  N16. deux factures du meme produit annulees en meme temps, 12 fois : les deux passent ;
 *  N17. facture arrivee apres une rupture : les boites du BL suivant ne sont pas corrigees ;
 *  N18. entree entre la facture et son annulation, stock restant : prix moyen comme sans la facture.
 *  S1. factures reçues dans l'ordre inverse des livraisons : chaque boîte présente est corrigée ;
 *  S2. nouveau BL au prix de la facture, puis annulations : la fiche garde le prix du dernier BL ;
 *  S3. facture et BL suivant à la même seconde : l'entrée n'est pas oubliée ;
 *  S4. prix tarif et marque changés à la main après la facture : l'annulation ne les écrase pas.
 *  S5. une boîte restante de deux BL, déjà corrigée, puis un 3e BL : elle ne l'est pas une 2e fois.
 *  S6. prix de vente changé entre la facture et son annulation : le taux de marque suit le nouveau prix.
 *
 *   node achats/test-livre-non-facture-annulation-2512.js */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n').trim();
const MARQUE = 'ZZE2W' + String(Date.now()).slice(-5);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const CAND = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' JOIN t_famille_grossiste fg ON fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fg.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND fg.int_PAF = f.int_PAF"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND f.int_PRICE > 500 AND f.int_PAF BETWEEN 200 AND f.int_PRICE - 200 AND s.int_NUMBER_AVAILABLE BETWEEN 1 AND 500"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (f.int_T IS NULL OR f.int_T = '') AND f.dbl_PRIX_MOYEN_PONDERE > 0"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1";
const G = q('SELECT f.lg_GROSSISTE_ID' + CAND + ' GROUP BY 1 HAVING COUNT(*) > 30 ORDER BY COUNT(*) DESC LIMIT 1');
const REGLAGE0 = q(`SELECT bool_FRAIS_EXPEDITION FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const PR = q(`SELECT DISTINCT f.lg_FAMILLE_ID, f.int_PAF, f.int_PRICE, f.lg_FAMILLEARTICLE_ID${CAND} AND f.lg_GROSSISTE_ID = '${G}' ORDER BY f.lg_FAMILLE_ID LIMIT 13 OFFSET 24`).split('\n').filter(Boolean).map((l) => l.split('\t'));
const LISTE = PR.map((x) => `'${x[0]}'`).join(',') || "''", P = PR.map((x) => Number(x[1]));
const [DBL, DFA] = q("SELECT DATE_FORMAT(CURDATE() - INTERVAL 1 DAY, '%Y-%m-%d'), CURDATE()").split('\t');
/* [cle, produit, boites, ecart de prix du BL, UG] */
const BL = [['A', 0, 1, 0], ['B', 0, 1, 0], ['C', 0, 1, 0], ['D', 1, 1, 0], ['E', 1, 2, 0], ['F', 2, 1, 0], ['G', 2, 1, 0], ['H', 3, 1, 0], ['I', 3, 1, 100],
  ['J', 4, 1, 0], ['K', 4, 1, 0], ['L', 5, 1, 0], ['M', 5, 1, 0], ['N', 6, 4, 0], ['O', 6, 6, 40],
  ['P', 7, 2, 0], ['Q', 7, 1, 0], ['R', 8, 1, 0], ['S', 8, 1, 20], ['T', 9, 1, 0], ['U', 9, 1, 100], ['V', 10, 1, 0], ['W', 11, 1, 0], ['X', 11, 1, 0], ['Y', 11, 1, 0], ['Z', 12, 1, 0]];
const CMDS = BL.map((x) => MARQUE + '-' + x[0]), LC = CMDS.map((c) => `'${c}'`).join(',');
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];
const STOCK = () => q(`SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY FIELD(lg_FAMILLE_ID, ${LISTE})) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE}) AND lg_EMPLACEMENT_ID = '1'`);
const FICHE = (i) => q(`SELECT CONCAT_WS('|', f.int_PAF, f.int_PAT, f.int_TAUX_MARQUE, f.dbl_PRIX_MOYEN_PONDERE, (SELECT GROUP_CONCAT(g.int_PAF ORDER BY g.lg_FAMILLE_GROSSISTE_ID) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID)) FROM t_famille f WHERE f.lg_FAMILLE_ID = '${PR[i][0]}'`);
const pmp = (i) => Number(q(`SELECT dbl_PRIX_MOYEN_PONDERE FROM t_famille WHERE lg_FAMILLE_ID = '${PR[i][0]}'`));
const mettre = (i, n) => q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${n}, int_NUMBER = ${n} WHERE lg_FAMILLE_ID = '${PR[i][0]}' AND lg_EMPLACEMENT_ID = '1'`);
const blId = (k) => q(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_ORDER_ID = '${MARQUE}-${k}' AND str_REF_LIVRAISON = '${MARQUE}${k}' LIMIT 1`);
const det = (k) => q(`SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${blId(k)}'`);
const ligne = (k) => q(`SELECT CONCAT_WS('|', n.id, n.quantite_entree - IFNULL((SELECT SUM(o.quantite) FROM t_bl_non_facture_operation o WHERE o.ligne_id = n.id AND o.annule_le IS NULL), 0)) FROM t_bl_non_facture n WHERE n.detail_id = '${det(k)}'`).split('|');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
/* vente : le stock baisse et le mouvement est ecrit, comme a la caisse */
const vendre = (i, n) => q(`INSERT INTO HMvtProduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)
  SELECT UUID(), 1, NOW(), CURDATE(), UUID(), f.int_PAF, f.int_PRICE, s.int_NUMBER_AVAILABLE, s.int_NUMBER_AVAILABLE - ${n}, ${n}, 0, '1', f.lg_FAMILLE_ID, (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'), '02', 0
  FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.lg_FAMILLE_ID = '${PR[i][0]}';
  UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = int_NUMBER_AVAILABLE - ${n}, int_NUMBER = int_NUMBER_AVAILABLE WHERE lg_FAMILLE_ID = '${PR[i][0]}' AND lg_EMPLACEMENT_ID = '1'`);

function creer() {
  SAUVE.forEach((t) => q(`DROP TABLE IF EXISTS zze2e_lnw_${t}; CREATE TABLE zze2e_lnw_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${LISTE})`));
  q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = 0 WHERE lg_GROSSISTE_ID = '${G}'`);
  PR.forEach((x, i) => { mettre(i, 0); q(`UPDATE t_famille SET int_PAT = int_PAF - 7, int_TAUX_MARQUE = 11, dbl_PRIX_MOYEN_PONDERE = int_PAF WHERE lg_FAMILLE_ID = '${x[0]}'`); });
  for (const [k, i, n, ecart] of BL) {
    const c = MARQUE + '-' + k, [f, , prix] = PR[i], a = P[i] + ecart;
    q("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
      + ` SELECT '${c}', '${c}', 1, '${G}', lg_USER_ID, 'is_Process', NOW(), NOW(), 1, 0, 0 FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
    q("INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)"
      + ` VALUES ('${c}-0', '${c}', '${f}', '${G}', ${n}, ${n * a}, ${a}, ${prix}, ${a}, ${prix}, 'is_Process', NOW(), NOW())`);
  }
}
function retirer() {
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID IN (${LC})`);
  const ret = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_RETOUR_FRS_ID, "'")), "''") FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN (${ids})`);
  for (const o of [`DELETE o FROM t_bl_non_facture_operation o JOIN t_bl_non_facture n ON n.id = o.ligne_id WHERE n.bl_id IN (${ids})`, `DELETE FROM t_bl_non_facture WHERE bl_id IN (${ids})`,
    `DELETE FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${LISTE}) AND createdAt >= '${DEBUT}'`, `DELETE FROM MvtTransaction WHERE pkey IN (${ids})`,
    `DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${ret})`, `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${ret})`, `DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${ret})`,
    `DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON LIKE '${MARQUE}%'`,
    `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`, `DELETE FROM t_lot WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`,
    `DELETE FROM notification WHERE entity_ref IN (${ids}) OR entity_ref IN (${ret}) OR entity_ref IN (${LC})`,
    `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND (str_DESCRIPTION LIKE '%${MARQUE}%' OR str_DETAIL LIKE '%${MARQUE}%' OR str_TYPE_LOG IN (${ids}) OR str_TYPE_LOG IN (${ret}))`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${ids})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${ids})`,
    `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${LC})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${LC})`,
    `DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${DEBUT}'`]) {
    try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  SAUVE.forEach((t) => {
    const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
    q(`INSERT INTO ${t} SELECT * FROM zze2e_lnw_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE zze2e_lnw_${t}`);
  });
  q(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${DEBUT}'; UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ${REGLAGE0} WHERE lg_GROSSISTE_ID = '${G}'`);
}

(async () => {
  ok('Précondition : 13 produits d\'un grossiste', PR.length === 13, G);
  if (PR.length !== 13) { process.exit(1); }
  const STOCK0 = STOCK();
  let b;
  try {
    creer();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await vues.connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    const api = (m, u, c) => p.evaluate(async ([m2, u2, c2]) => { const r = await fetch('../api/v1/' + u2, { method: m2, headers: { 'Content-Type': 'application/json' }, body: c2 ? JSON.stringify(c2) : undefined }); const t = await r.text(); try { return { ...JSON.parse(t), http: r.status }; } catch (e) { return { http: r.status, t: t.slice(0, 200) }; } }, [m, u, c]);
    let num = 0;
    /* une seconde entre deux etapes : les mouvements et les factures sont dates a la seconde */
    const entrer = async (k) => {
      const [, i, n, ecart] = BL.find((x) => x[0] === k);
      await api('POST', 'commande/creerbl', { refParent: MARQUE + '-' + k, ref: MARQUE + k, dtStart: DBL, value: n * (P[i] + ecart), valueTwo: 0 });
      await api('PUT', 'livre-non-facture/lignes-bl/' + det(k), { quantite: n });
      const v = await api('PUT', 'commande/validerbl/' + blId(k));
      if (!v.success) { throw new Error('entree ' + k + ' : ' + JSON.stringify(v)); }
      await dormir(1100);
    };
    const facturer = async (k, n, prix) => {
      const [id, reste] = ligne(k);
      const r = await api('POST', 'livre-non-facture/factures', { reference: MARQUE + 'F' + (++num), date: DFA, tva: 0, lignes: [{ id, reste: Number(reste), quantite: n, prix }] });
      if (!r.success) { throw new Error('facture ' + k + ' : ' + JSON.stringify(r)); }
      await dormir(1100);
      return r.factureId;
    };
    const annuler = async (id) => { const r = await api('POST', `livre-non-facture/factures/${id}/annuler`, {}); if (!r.success) { throw new Error('annulation : ' + JSON.stringify(r)); } };
    const vendu = async (i, n) => { vendre(i, n); await dormir(1100); };
    const cas = async (nom, f) => { try { await f(); } catch (e) { ok(nom + ' : parcours sans exception', false, e.message); } };

    await cas('N12', async () => {
      const x = P[0]; await entrer('A'); await entrer('B'); await vendu(0, 1);
      const a = await facturer('A', 1, x + 20), v1 = pmp(0), bb = await facturer('B', 1, x + 30), v2 = pmp(0);
      await vendu(0, 1); await entrer('C'); const v3 = pmp(0), c = await facturer('C', 1, x + 40), v4 = pmp(0);
      ok('N12. Avant annulation : une boîte, une correction', [v1, v2, v3, v4].join() === [x + 20, x + 20, x, x + 40].join(), [x, v1, v2, v3, v4].join());
      await annuler(a); const v5 = pmp(0); await annuler(bb); const v6 = pmp(0); await annuler(c);
      ok('N12. 1re facture annulée : la boîte du BL suivant garde son seul prix', v5 === x + 40 && v6 === x + 40, [x + 40, v5, v6].join());
      ok('N12. Tout annulé : prix d\'entrée du dernier BL', pmp(0) === x, [x, pmp(0)].join());
    });
    await cas('N13', async () => {
      const x = P[1]; await entrer('D'); await entrer('E'); await vendu(1, 1);
      const a = await facturer('D', 1, x + 20), e = await facturer('E', 2, x + 1);
      await annuler(a); const v = pmp(1); await annuler(e);
      ok('N13. Facture de 2 boîtes à +1 F restée seule : prix moyen +1, pas +2 ; puis état d\'avant', v === x + 1 && pmp(1) === x, [x, v, pmp(1)].join());
    });
    await cas('N14', async () => {
      const x = P[2], f0 = FICHE(2); await entrer('F'); await entrer('G'); const f1 = FICHE(2);
      const a = await facturer('F', 1, x + 20), g = await facturer('G', 1, x + 30);
      await annuler(a); const f = FICHE(2).split('|'); await annuler(g);
      ok('N14. Facture restante à un autre prix : PAF, PAT, prix du grossiste et prix moyen sont les siens', f[0] === String(x + 30) && f[1] === String(x + 30) && Number(f[3]) === x + 15 && f[4].split(',').includes(String(x + 30)), JSON.stringify([x, f0, f]));
      ok('N14. Puis tout annulé : fiche d\'avant', FICHE(2) === f1, JSON.stringify([f1, FICHE(2)]));
    });
    await cas('N15', async () => {
      const x = P[3]; await entrer('H'); const a = await facturer('H', 1, x + 20); await vendu(3, 1); await entrer('I');
      const v = pmp(3); await annuler(a);
      ok('N15. Boîte vendue avant l\'entrée suivante : l\'annulation ne change pas le nouveau stock', v === x + 100 && pmp(3) === v, [x, v, pmp(3)].join());
    });
    await cas('N16', async () => {
      const x = P[4]; await entrer('J'); await entrer('K'); const f0 = FICHE(4), rates = [];
      for (let t = 0; t < 12; t++) {
        const a = await facturer('J', 1, x + 20), k = await facturer('K', 1, x + 30);
        const r = await Promise.all([a, k].map((id) => api('POST', `livre-non-facture/factures/${id}/annuler`, {})));
        if (!r.every((y) => y.success)) { rates.push(JSON.stringify(r.map((y) => y.success || y.http || y.msg))); }
        for (const [i, y] of r.entries()) { if (!y.success) { await annuler([a, k][i]); } }
        if (FICHE(4) !== f0) { rates.push('fiche ' + FICHE(4)); break; }
      }
      ok('N16. Deux factures annulées en même temps, 12 fois : les deux passent, fiche d\'avant', rates.length === 0, JSON.stringify([f0, rates]));
    });
    await cas('N17', async () => {
      const x = P[5]; await entrer('L'); await vendu(5, 1); await entrer('M'); const v = pmp(5);
      const a = await facturer('L', 1, x + 20), v1 = pmp(5), c = await facturer('M', 1, x + 30), v2 = pmp(5);
      ok('N17. Facture d\'une boîte vendue avant l\'entrée suivante : le nouveau stock ne change pas ; la sienne le corrige', v1 === v && v2 === x + 30, [x, v, v1, v2].join());
      await annuler(a); const v3 = pmp(5); await annuler(c);
      ok('N17. Annulations : même règle', v3 === x + 30 && pmp(5) === v, [v3, pmp(5)].join());
    });
    await cas('N18', async () => {
      const x = P[6]; await entrer('N'); const a = await facturer('N', 4, x + 25); await vendu(6, 1);
      await entrer('O'); const v = pmp(6), att = Math.round((3 * (x + 25) + 6 * (x + 40)) / 9);
      await annuler(a);
      ok('N18. Entrée entre la facture et son annulation : prix moyen comme si la facture n\'avait pas existé', v === att && pmp(6) === Math.round((3 * x + 6 * (x + 40)) / 9), [x, v, att, pmp(6), Math.round((3 * x + 6 * (x + 40)) / 9)].join());
    });
    await cas('S1', async () => {
      const x = P[7]; await entrer('P'); await vendu(7, 1); await entrer('Q');
      const b1 = await facturer('Q', 1, x + 40), v1 = pmp(7), a = await facturer('P', 1, x + 20), v2 = pmp(7);
      ok('S1. Facture du 2e BL reçue avant celle du 1er : les deux boîtes sont corrigées', v1 === x + 20 && v2 === x + 30, [x, v1, v2].join());
      await annuler(b1); const v3 = pmp(7); await annuler(a);
      ok('S1. Annulations : même règle', v3 === x + 10 && pmp(7) === x, [v3, pmp(7)].join());
    });
    await cas('S2', async () => {
      const x = P[8]; await entrer('R'); const a = await facturer('R', 1, x + 20); await entrer('S'); const f0 = FICHE(8).split('|');
      const s = await facturer('S', 1, x + 40); await annuler(a); const f1 = FICHE(8).split('|'); await annuler(s); const f2 = FICHE(8).split('|');
      ok('S2. Nouveau BL au prix facturé : la fiche garde le prix de ce BL après les annulations', f0[0] === String(x + 20) && f1[0] === String(x + 40) && f2[0] === String(x + 20) && f2[1] === f0[1] && f2[2] === f0[2] && f2[4] === f0[4] && Number(f2[3]) === x + 10, JSON.stringify([x, f0, f1, f2]));
      const a2 = await facturer('R', 1, x + 20); await annuler(a2); const f3 = FICHE(8).split('|');
      ok('S2. Facture du 1er BL seule, après le nouveau BL : fiche inchangée', f3.join('|') === f2.join('|'), JSON.stringify([f2, f3]));
    });
    await cas('S3', async () => {
      const x = P[9]; await entrer('T'); const a = await facturer('T', 1, x + 20); await entrer('U');
      q(`UPDATE HMvtProduit h JOIN t_bl_non_facture_operation o ON o.bl_facture_id = '${a}' SET h.createdAt = o.created_at WHERE h.pkey = '${det('U')}'`);
      const v = pmp(9); await annuler(a);
      ok('S3. Facture et entrée suivante à la même seconde : prix moyen des deux entrées', v === x + 60 && pmp(9) === x + 50, [x, v, pmp(9)].join());
    });
    await cas('S4', async () => {
      const x = P[10]; await entrer('V'); const a = await facturer('V', 1, x + 20);
      q(`UPDATE t_famille SET int_PAT = ${x + 15}, int_TAUX_MARQUE = 77 WHERE lg_FAMILLE_ID = '${PR[10][0]}'`);
      await annuler(a); const f = FICHE(10).split('|');
      ok('S4. Prix tarif et marque changés à la main après la facture : gardés ; prix d\'achat rendu', f[0] === String(x) && f[1] === String(x + 15) && f[2] === '77', JSON.stringify([x, f]));
    });
    await cas('S5', async () => {
      const x = P[11]; await entrer('W'); await entrer('X'); await vendu(11, 1);
      const b1 = await facturer('X', 1, x + 40), v1 = pmp(11); await entrer('Y'); const v2 = pmp(11), a = await facturer('W', 1, x + 20), v3 = pmp(11);
      ok('S5. Boîte restante déjà corrigée, puis un 3e BL : pas corrigée une 2e fois', v1 === x + 40 && v2 === x + 20 && v3 === x + 20, [x, v1, v2, v3].join());
      await annuler(b1); const v4 = pmp(11); await annuler(a);
      ok('S5. Annulations : la boîte revient à la facture restante, puis prix d\'entrée', v4 === x + 10 && pmp(11) === x, [v4, pmp(11)].join());
    });
    await cas('S6', async () => {
      const x = P[12]; await entrer('Z'); const f0 = FICHE(12).split('|'), taux = (v, a) => Math.round((v - a) * 100 / v);
      const a = await facturer('Z', 1, x + 20), v = Number(q(`SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '${PR[12][0]}'`)) * 2;
      q(`UPDATE t_famille SET int_PRICE = ${v}, int_TAUX_MARQUE = ${taux(v, x + 20)} WHERE lg_FAMILLE_ID = '${PR[12][0]}'`);
      await annuler(a); const f = FICHE(12).split('|');
      ok('S6. Prix de vente changé après la facture : taux de marque au nouveau prix', f[0] === String(x) && f[2] === String(taux(v, x)) && f[2] !== f0[2], JSON.stringify([x, v, f0, f, taux(v, x)]));
    });
    ok('Aucune opération active ne corrige plus de boîtes qu\'elle n\'en facture', q(`SELECT COUNT(*) FROM t_bl_non_facture_operation o JOIN t_bl_non_facture n ON n.id = o.ligne_id JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = n.bl_id WHERE b.lg_ORDER_ID IN (${LC}) AND o.annule_le IS NULL AND (o.valorisees > o.quantite OR o.valorisees < 0)`) === '0');
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    retirer();
    ok('Jeu d\'essai retiré, stock remis', q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (${LC})) + (SELECT COUNT(*) FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${MARQUE}%')`) === '0' && STOCK() === STOCK0);
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
