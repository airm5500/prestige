/* LIVRE NON FACTURE (25/12) : VALEUR DU STOCK, RETOURS ET VERROUS, par les routes des ecrans (points de la contre-verification).
 *
 * Un BL ouvert de 3 produits entierement non factures (10, 5 et 4 boites), entre en stock par sa route :
 *  A. 9 boites sur 10 vendues, deux factures de 5 au prix + 20 : la boite restante n'est revalorisee qu'une fois ; ligne
 *     du BL au prix facture ; annulations dans l'ordre puis dans le desordre : prix moyen, PAF, PAT, marque et prix du
 *     grossiste rendus a l'identique ;
 *  B. retour fournisseur ordinaire d'une boite pas encore facturee : refuse ; apres facture : admis ;
 *  C. deux factures simultanees de la meme ligne, et deux au meme numero : une seule passe ;
 *  D. pilotage des achats par famille : la boite compte au mois de la facture ;
 *  E. BL ouvert supprime : ses declarations partent avec lui ; reception partielle : seules les boites
 *     recues au-dela des facturees ; annulation de tout le BL : montant sans elles.
 *
 *   node achats/test-livre-non-facture-valeur-2512.js */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n').trim();
const MARQUE = 'ZZE2V' + String(Date.now()).slice(-5);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const CAND = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' JOIN t_famille_grossiste fg ON fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fg.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND fg.int_PAF = f.int_PAF"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND f.int_PRICE > 500 AND f.int_PAF BETWEEN 200 AND f.int_PRICE - 200 AND s.int_NUMBER_AVAILABLE BETWEEN 1 AND 500"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (f.int_T IS NULL OR f.int_T = '') AND f.dbl_PRIX_MOYEN_PONDERE > 0"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1";
const G = q('SELECT f.lg_GROSSISTE_ID' + CAND + ' GROUP BY 1 HAVING COUNT(*) > 30 ORDER BY COUNT(*) DESC LIMIT 1');
const REGLAGE0 = q(`SELECT bool_FRAIS_EXPEDITION FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const PR = q(`SELECT DISTINCT f.lg_FAMILLE_ID, f.int_PAF, f.int_PRICE, f.lg_FAMILLEARTICLE_ID${CAND} AND f.lg_GROSSISTE_ID = '${G}' ORDER BY f.lg_FAMILLE_ID LIMIT 3 OFFSET 21`).split('\n').filter(Boolean).map((l) => l.split('\t'));
const LISTE = PR.map((x) => `'${x[0]}'`).join(',') || "''", P = PR.map((x) => Number(x[1])), QTE = [10, 5, 4];
const [DBL, DFA, MBL, MFA] = q("SELECT DATE_FORMAT(CURDATE() - INTERVAL 1 DAY, '%Y-%m-%d'), CURDATE(), DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m'), DATE_FORMAT(CURDATE(), '%Y-%m')").split('\t');
const CMDS = ['A', 'S', 'R', 'Q'].map((k) => MARQUE + '-' + k), LC = CMDS.map((c) => `'${c}'`).join(',');
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];
const STOCK = () => q(`SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY FIELD(lg_FAMILLE_ID, ${LISTE})) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE}) AND lg_EMPLACEMENT_ID = '1'`);
const FICHE = (i) => q(`SELECT CONCAT_WS('|', f.int_PAF, f.int_PAT, f.int_TAUX_MARQUE, f.dbl_PRIX_MOYEN_PONDERE, (SELECT GROUP_CONCAT(g.int_PAF ORDER BY g.lg_FAMILLE_GROSSISTE_ID) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID)) FROM t_famille f WHERE f.lg_FAMILLE_ID = '${PR[i][0]}'`);
const pmp = (i) => Number(q(`SELECT dbl_PRIX_MOYEN_PONDERE FROM t_famille WHERE lg_FAMILLE_ID = '${PR[i][0]}'`));
const mettre = (i, n) => q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${n}, int_NUMBER = ${n} WHERE lg_FAMILLE_ID = '${PR[i][0]}' AND lg_EMPLACEMENT_ID = '1'`);
const blId = (k) => q(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_ORDER_ID = '${MARQUE}-${k}' AND str_REF_LIVRAISON = '${MARQUE}${k}' LIMIT 1`);
const det = (k, i) => q(`SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${blId(k)}' AND lg_FAMILLE_ID = '${PR[i][0]}'`);
const paf = (i) => Number(q(`SELECT int_PAF FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${det('A', i)}'`));
const ligne = (k, i) => q(`SELECT CONCAT_WS('|', n.id, IFNULL(n.quantite_entree, 'null'), IFNULL(n.quantite_entree - IFNULL((SELECT SUM(o.quantite) FROM t_bl_non_facture_operation o WHERE o.ligne_id = n.id AND o.annule_le IS NULL), 0), 'null')) FROM t_bl_non_facture n WHERE n.detail_id = '${det(k, i)}'`).split('|');

function creer() {
  SAUVE.forEach((t) => q(`DROP TABLE IF EXISTS zze2e_lnv_${t}; CREATE TABLE zze2e_lnv_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${LISTE})`));
  q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = 0 WHERE lg_GROSSISTE_ID = '${G}'`);
  /* PAT et marque differents du calcul : l'annulation doit rendre la valeur d'origine, pas la recalculer */
  q(`UPDATE t_famille SET int_PAT = int_PAF - 7, int_TAUX_MARQUE = 11 WHERE lg_FAMILLE_ID = '${PR[0][0]}'`);
  for (const c of CMDS) {
    q("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
      + ` SELECT '${c}', '${c}', 3, '${G}', lg_USER_ID, 'is_Process', NOW(), NOW(), 1, 0, 0 FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
    PR.forEach(([f, a, prix], i) => q("INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)"
      + ` VALUES ('${c}-${i}', '${c}', '${f}', '${G}', ${QTE[i]}, ${QTE[i] * a}, ${a}, ${prix}, ${a}, ${prix}, 'is_Process', NOW(), NOW())`));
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
    q(`INSERT INTO ${t} SELECT * FROM zze2e_lnv_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE zze2e_lnv_${t}`);
  });
  q(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${DEBUT}'; UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ${REGLAGE0} WHERE lg_GROSSISTE_ID = '${G}'`);
}

(async () => {
  ok('Précondition : 3 produits d\'un grossiste, au même prix sur la fiche et chez lui', PR.length === 3, G + ' ' + JSON.stringify(PR));
  if (PR.length !== 3) { process.exit(1); }
  const STOCK0 = STOCK();
  let b;
  try {
    creer();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await vues.connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    const api = (m, u, c) => p.evaluate(async ([m2, u2, c2]) => { const r = await fetch('../api/v1/' + u2, { method: m2, headers: { 'Content-Type': 'application/json' }, body: c2 ? JSON.stringify(c2) : undefined }); const t = await r.text(); try { return { ...JSON.parse(t), http: r.status }; } catch (e) { return { http: r.status, t: t.slice(0, 200) }; } }, [m, u, c]);
    const ht = QTE.reduce((s, n, i) => s + n * P[i], 0);
    const creerBl = (k) => api('POST', 'commande/creerbl', { refParent: MARQUE + '-' + k, ref: MARQUE + k, dtStart: DBL, value: ht, valueTwo: 0 });
    const declarer = (k, i, n) => api('PUT', 'livre-non-facture/lignes-bl/' + det(k, i), { quantite: n });
    const facturer = (ref, i, n, prix, r, k = 'A', date = DFA) => api('POST', 'livre-non-facture/factures', { reference: MARQUE + ref, date, tva: 0, lignes: [{ id: ligne(k, i)[0], reste: r === undefined ? Number(ligne(k, i)[2]) : r, quantite: n, prix }] });
    const annuler = (id) => api('POST', `livre-non-facture/factures/${id}/annuler`, {});

    const c = await creerBl('A');
    for (let i = 0; i < 3; i++) { await declarer('A', i, QTE[i]); }
    const v = await api('PUT', 'commande/validerbl/' + blId('A'));
    ok('BL entièrement non facturé : HT 0, entré, tout à régulariser', c.success && v.success && q(`SELECT CONCAT(int_MHT, '|', str_STATUT) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${blId('A')}'`) === '0|is_Closed' && [0, 1, 2].map((i) => ligne('A', i)[2]).join() === '10,5,4', JSON.stringify([c.msg, v.msg, [0, 1, 2].map((i) => ligne('A', i))]));

    /* ---------- A ---------- */
    mettre(0, 1);
    q(`UPDATE t_famille SET dbl_PRIX_MOYEN_PONDERE = ${P[0]} WHERE lg_FAMILLE_ID = '${PR[0][0]}'`);
    const f0 = FICHE(0), N = P[0] + 20;
    const a1 = await facturer('F1', 0, 5, N), p1 = pmp(0), l1 = paf(0), a2 = await facturer('F2', 0, 5, N), p2 = pmp(0), l2 = paf(0);
    ok('A. Deux factures de 5 à +20, une boîte en stock : prix moyen au prix facturé, une seule fois', a1.success && a2.success && p1 === N && p2 === N, JSON.stringify([P[0], p1, p2, a1.msg, a2.msg]));
    ok('A. Ligne du BL au prix facturé quand elle est entièrement facturée', l1 === P[0] && l2 === N, [l1, l2].join());
    await annuler(a2.factureId); const l3 = paf(0); await annuler(a1.factureId);
    ok('A. Annulées (dernière d\'abord) : fiche, PAT, marque, prix moyen et prix du grossiste d\'avant ; ligne au prix prévu', FICHE(0) === f0 && l3 === P[0] && paf(0) === P[0] && ligne('A', 0)[2] === '10', JSON.stringify([f0, FICHE(0), l3]));
    const a3 = await facturer('F3', 0, 5, N), a4 = await facturer('F4', 0, 5, N);
    await annuler(a3.factureId); await annuler(a4.factureId);
    ok('A. Annulées (première d\'abord) : même retour à l\'état d\'avant', FICHE(0) === f0, JSON.stringify([f0, FICHE(0)]));
    /* arrondi : 2 boites, une facturee a +1 */
    mettre(0, 2);
    const a5 = await facturer('F5', 0, 1, P[0] + 1), p5 = pmp(0); await annuler(a5.factureId);
    ok('A. Écart de 1 F sur une boîte de deux (arrondi) : rendu exactement', FICHE(0) === f0, JSON.stringify([p5, f0, FICHE(0)]));

    /* deux boites, deux factures d'une boite a +1, annulees la premiere d'abord : l'arrondi ne s'accumule pas */
    const a6 = await facturer('F7', 0, 1, P[0] + 1), a7 = await facturer('F8', 0, 1, P[0] + 1), p7 = pmp(0);
    await annuler(a6.factureId); const f7 = FICHE(0); await annuler(a7.factureId);
    ok('A. Deux factures à +1 F, première annulée d\'abord : fiche gardée au prix encore facturé, puis état d\'avant', p7 === P[0] + 2 && f7.startsWith((P[0] + 1) + '|') && FICHE(0) === f0, JSON.stringify([p7, f7, f0, FICHE(0)]));
    /* second BL du meme produit : la seule boite en stock n'est corrigee qu'une fois */
    await creerBl('Q'); await declarer('Q', 0, 10); await api('PUT', 'commande/validerbl/' + blId('Q')); mettre(0, 1);
    q(`UPDATE t_famille SET dbl_PRIX_MOYEN_PONDERE = ${P[0]}, int_PAT = int_PAF - 7, int_TAUX_MARQUE = 11 WHERE lg_FAMILLE_ID = '${PR[0][0]}'`);
    const f1 = FICHE(0), a8 = await facturer('F9', 0, 5, N), a9 = await facturer('FA', 0, 5, N, undefined, 'Q'), p9 = pmp(0);
    await annuler(a8.factureId); const p10 = pmp(0); await annuler(a9.factureId);
    ok('A. Deux BL du même produit, une boîte en stock : corrigée une seule fois ; PAT et marque d\'origine rendus', a8.success && a9.success && p9 === N && FICHE(0) === f1, JSON.stringify([p9, N, f1, FICHE(0), a9.msg]));
    ok('A. Première annulée seule : la seconde facture, toujours valable, garde son effet sur la valeur', p10 === N, [p10, N].join());
    /* trois factures de prix differents sur 4 boites en stock, annulees dans les 6 ordres possibles */
    mettre(0, 4); const mauvais = [];
    for (const [n, ordre] of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].entries()) {
      const fs = [await facturer('M' + n + 'a', 0, 3, P[0] + 21), await facturer('M' + n + 'b', 0, 3, P[0] - 8, undefined, 'Q'), await facturer('M' + n + 'c', 0, 2, P[0] + 33)];
      for (const i of ordre) { await annuler(fs[i].factureId); }
      if (!fs.every((x) => x.success) || FICHE(0) !== f1) { mauvais.push(ordre.join('') + ' ' + FICHE(0) + ' ' + fs.map((x) => x.msg || '').join()); }
    }
    ok('A. Trois factures annulées dans les 6 ordres : toujours l\'état d\'avant', mauvais.length === 0, JSON.stringify([f1, mauvais]));
    /* suppression par la route des BL ouverts */
    const aX = await facturer('FX', 0, 1, P[0]); const dx = await api('DELETE', 'commande/bon/' + aX.factureId), dy = await api('DELETE', 'commande/bon/' + blId('Q'));
    ok('A. Facture ou BL entré : la suppression est refusée', dx.success === false && dy.success === false && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN ('${aX.factureId}', '${blId('Q')}')`) === '2', JSON.stringify([dx, dy]));
    await annuler(aX.factureId);
    /* facture datee du mois du BL, saisie ce mois-ci : comptee a sa date */
    const DV = q(`SELECT DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m-%d')`); q(`UPDATE t_bon_livraison SET dt_DATE_LIVRAISON = '${DV}' WHERE lg_BON_LIVRAISON_ID = '${blId('Q')}'`);
    const aV = await facturer('FV', 0, 1, P[0], undefined, 'Q', DV);
    ok('A. Facture du mois dernier saisie aujourd\'hui : comptée au mois de la facture', aV.success && q(`SELECT DATE_FORMAT(dt_UPDATED, '%Y-%m') FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${aV.factureId}'`) === MBL, JSON.stringify(aV));
    await annuler(aV.factureId);

    /* ---------- B ---------- */
    const retour = (n) => api('POST', 'retourfournisseur/new', { blId: blId('A'), lgBONLIVRAISONID: MARQUE + 'A', strCOMMENTAIRE: MARQUE, items: [{ produitId: PR[2][0], intNUMBERRETURN: n, lgMOTIFRETOUR: '01' }] });
    const b1 = await retour(1);
    ok('B. Retour ordinaire d\'une boîte pas encore facturée : refusé, menu indiqué', b1.success === false && /pas encore facturées/.test(b1.msg || ''), JSON.stringify(b1));
    const b2 = await facturer('F6', 2, 3, P[2]), b3 = await retour(4), b4 = await retour(3);
    ok('B. 3 boîtes sur 4 facturées : 4 refusées, 3 admises', b2.success && b3.success === false && b4.success === true, JSON.stringify([b2.msg, b3.msg, b4]).slice(0, 600));

    const rid = b4.data && b4.data.lgRETOURFRSID, attenteRetour = await api('POST', 'retourfournisseur/mettre-en-attente', { ref: rid, description: MARQUE, refTwo: '' });
    const b5 = await annuler(b2.factureId);
    ok('B. Facture dont les boîtes sont sur un retour en attente : annulation refusée', b5.success === false && /retour fournisseur/.test(b5.msg || '') && ligne('A', 2)[2] === '1', JSON.stringify([attenteRetour, b5]));

    /* ---------- C ---------- */
    const r1 = Number(ligne('A', 1)[2]);
    const c1 = await Promise.all(['G1', 'G2', 'G3', 'G4'].map((k) => facturer(k, 1, 4, P[1], r1)));
    ok('C. Quatre factures simultanées de 4 boîtes sur 5 : une seule passe', c1.filter((x) => x.success).length === 1 && ligne('A', 1)[2] === '1', JSON.stringify(c1.map((x) => x.success + ' ' + (x.msg || '').slice(0, 60))));
    const c2 = await Promise.all([facturer('H1', 0, 1, P[0]), facturer('H1', 1, 1, P[1]), facturer('H1', 2, 1, P[2])]);
    ok('C. Trois factures simultanées au même numéro : une seule pièce', c2.filter((x) => x.success).length === 1 && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE str_REF_LIVRAISON = '${MARQUE}H1'`) === '1', JSON.stringify(c2.map((x) => x.success + ' ' + (x.msg || '').slice(0, 60))));

    /* ---------- D ---------- : la requete du pilotage, BL mis au mois precedent, facture ce mois-ci */
    q(`UPDATE t_bon_livraison SET dt_UPDATED = NOW() - INTERVAL 1 MONTH WHERE lg_BON_LIVRAISON_ID = '${blId('A')}'`);
    const fam = PR[1][3], achats = async () => { const o = await api('GET', `pilotage/onglet/achats?axe=PERSO&dtStart=${MBL}-01&dtEnd=${DFA}&familleId=${fam}&grossisteId=${G}`); return o; };
    const attendu = q(`SELECT SUM(o.prix * o.quantite) FROM t_bl_non_facture_operation o JOIN t_bl_non_facture n ON n.id = o.ligne_id JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = n.detail_id JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE n.bl_id = '${blId('A')}' AND o.type = 'FACTURE' AND o.annule_le IS NULL AND f.lg_FAMILLEARTICLE_ID = '${fam}'`);
    await api('GET', `pilotage/recalculer?axe=PERSO&dtStart=${MBL}-01&dtEnd=${DFA}`);
    const avec = await achats();
    q(`UPDATE t_bon_livraison SET str_STATUT = 'zze2e' WHERE lg_ORDER_ID = '${CMDS[0]}' AND str_STATUT = 'is_Closed'`);
    await api('GET', `pilotage/recalculer?axe=PERSO&dtStart=${MBL}-01&dtEnd=${DFA}`); // vide le cache de 5 min de l'ecran
    const sans = await achats();
    q(`UPDATE t_bon_livraison SET str_STATUT = 'is_Closed' WHERE lg_ORDER_ID = '${CMDS[0]}' AND str_STATUT = 'zze2e'`);
    const parMois = (o) => { const m = {}; (function voir(x) { if (Array.isArray(x)) { x.forEach(voir); } else if (x && typeof x === 'object') { if (x.mois && x.achatTTC !== undefined) { m[x.mois] = (m[x.mois] || 0) + Number(x.achatTTC); } Object.values(x).forEach(voir); } })(o); return m; };
    const ma = parMois(avec), ms = parMois(sans);
    ok('D. Pilotage des achats par famille : rien au mois du BL, le facturé au mois de la facture', Object.keys(ma).length > 0 && (ma[MBL] || 0) === (ms[MBL] || 0) && (ma[MFA] || 0) - (ms[MFA] || 0) === Number(attendu), JSON.stringify([avec.http, ma, ms, attendu, Object.keys(avec)]));

    /* ---------- E ---------- */
    await creerBl('S'); await declarer('S', 0, 3);
    const s = blId('S'), n0 = q(`SELECT COUNT(*) FROM t_bl_non_facture WHERE bl_id = '${s}'`);
    await api('DELETE', 'commande/bon/' + s);
    ok('E. BL ouvert supprimé : aucune déclaration orpheline', n0 === '1' && q(`SELECT COUNT(*) FROM t_bl_non_facture WHERE bl_id = '${s}'`) === '0', n0);
    /* reception partielle (mode « recu ») : 6 recues sur 10 dont 4 non facturees, 4 sur 5 dont 3 non facturees, rien du 3e */
    await creerBl('R'); await declarer('R', 0, 4); await declarer('R', 1, 3); await declarer('R', 2, 2);
    [[0, 6], [1, 4]].forEach(([i, n]) => q("INSERT INTO t_lot (lg_LOT_ID, lg_FAMILLE_ID, lg_USER_ID, lg_GROSSISTE_ID, int_NUMBER, int_NUMBER_GRATUIT, str_REF_LIVRAISON, str_REF_ORDER, int_NUM_LOT, str_STATUT, dt_CREATED, dt_UPDATED, dt_PEREMPTION)"
      + ` SELECT UUID(), '${PR[i][0]}', lg_USER_ID, '${G}', ${n}, 0, '${MARQUE}R', '${CMDS[2]}', '${MARQUE}', 'enable', NOW(), NOW(), CURDATE() + INTERVAL 400 DAY FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`));
    const sr0 = STOCK(), vr = await api('PUT', `commande/validerbl/${blId('R')}?mode=RECU`), sr1 = STOCK();
    const ent = [0, 1, 2].map((i) => ligne('R', i)[1]).join();
    ok('E. Réception partielle : seules les boîtes reçues au-delà des facturées sont à régulariser', vr.success === true && ent === '0,2,0' && sr1.split(',').map((x, i) => x - sr0.split(',')[i]).join() === '6,4,0', JSON.stringify([vr.msg, ent, sr0, sr1]));
    const rf = await api('PUT', 'retourfournisseur/full-bl/' + blId('R'), { lgMOTIFRETOUR: '01' });
    const mr = q(`SELECT GROUP_CONCAT(r.dl_AMOUNT) FROM t_retour_fournisseur r JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = r.lg_BON_LIVRAISON_ID WHERE b.str_REF_LIVRAISON = '${MARQUE}R'`);
    ok('E. Annulation de tout le BL : stock rendu, avoir demandé sur les seules boîtes facturées', rf.success === true && STOCK() === sr0 && Number(mr) === 6 * P[0] + 2 * P[1], JSON.stringify([rf.msg, mr, 6 * P[0] + 2 * P[1], sr0, STOCK()]));
    const lr = q(`SELECT rd.lg_RETOUR_FRS_DETAIL FROM t_retour_fournisseur_detail rd JOIN t_bl_non_facture n ON n.detail_id = rd.bonLivraisonDetail_id JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = n.bl_id WHERE b.str_REF_LIVRAISON = '${MARQUE}R' AND rd.lg_FAMILLE_ID = '${PR[1][0]}'`);
    const rep = (n) => api('POST', 'retourfournisseur/update-item-response', { retourtItemId: lr, quantity: n }), t4 = await rep(4), t2 = await rep(2);
    ok('E. Réponse du grossiste sur ce retour : 4 boîtes refusées, 2 admises', !!lr && t4.success === false && /jamais été facturées/.test(t4.msg || '') && t2.success === true, JSON.stringify([lr, t4, t2]));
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
