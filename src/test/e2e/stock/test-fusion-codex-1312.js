/* FUSION DE PRODUITS : POINTS DE LA CONTRE-VERIFICATION DE CODEX (13/12/2026), prouves par l'ecran.
 *  2. unites gratuites (int_UG) transferees avec le stock, rendues a l'annulation ;
 *  3. deux lots de meme numero mais de peremption differente ne sont pas additionnes (chaque quantite garde sa date) ;
 *  4. une fiche gardee modifiee apres la fusion (EAN) : annulation refusee, rien n'est ecrase ;
 *  5. deux lignes de la source chez le grossiste ou la cible a un code vide : l'annulation rend le code vide ;
 *  8. fiche composant d'un kit actif : fusion refusee ;
 * 13. A fusionnee dans B, puis B dans C : les ventes de A et de B remontent sur C, une fois chacune.
 * Marque ZZE2E-FXC, base d'essai seulement.
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const { ENV_E2E, ok, q, exec } = A;

const M = 'ZZE2E-FXC';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const G = q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 1`);
const VENTE = q(`SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
  WHERE p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID <> '5' ORDER BY p.dt_UPDATED DESC LIMIT 1`);
/* codes libres : 8 chiffres commencant par 99871 */
const BASE = Number(q(`SELECT COALESCE(MAX(CAST(int_CIP AS UNSIGNED)), 99871000) FROM t_famille WHERE int_CIP LIKE '99871%'`)) + 10;
const F = {};
['C1', 'S1', 'K', 'KC', 'A', 'B', 'C'].forEach((k, i) => { F[k] = { id: `${M}-${k}`, cip: String(BASE + i) }; });
const FICHES = Object.values(F).map((f) => f.id);

function retirer() {
  exec(`DELETE l FROM t_fusion_produit_ligne l JOIN t_fusion_produit f ON f.id = l.fusion_id WHERE f.source_id IN (${ids(FICHES)}) OR f.cible_id IN (${ids(FICHES)});`
    + `DELETE FROM t_fusion_produit WHERE source_id IN (${ids(FICHES)}) OR cible_id IN (${ids(FICHES)});`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${ids(FICHES)});`
    + `DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM kit_composant WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM kit WHERE code = '${M}';`
    + `DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID LIKE '${M}%';`
    + `DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}%';`
    + `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)}) OR lg_LOT_ID LIKE '${M}%'; DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)}) OR lg_FAMILLE_GROSSISTE_ID LIKE '${M}%';`
    + `DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`);
}

/* fiche d'essai : stock et UG sur l'officine, prix identiques partout (pas de choix a faire) */
function fiche(k, nom, stock, ug, cree) {
  const f = F[k];
  exec(`CREATE TEMPORARY TABLE zf AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `UPDATE zf SET lg_FAMILLE_ID = '${f.id}', int_CIP = '${f.cip}', str_NAME = '${nom}', str_DESCRIPTION = '${nom}', int_PRICE = 1000, int_PAF = 700,`
    + ` dt_CREATED = '${cree}', int_CIP2 = NULL, int_EAN13 = NULL, str_STATUT = 'enable';`
    + `INSERT INTO t_famille SELECT * FROM zf; DROP TEMPORARY TABLE zf;`
    + `UPDATE t_famille SET lg_CODE_TVA_ID = (SELECT lg_CODE_TVA_ID FROM t_famille WHERE lg_FAMILLE_ID = '${F.C1.id}') WHERE lg_FAMILLE_ID = '${f.id}' AND '${k}' <> 'C1';`
    + `INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION)`
    + ` VALUES ('${f.id}-S', '${f.id}', ${stock}, ${stock}, NOW(), NOW(), '1', 'enable', ${ug}, 0);`
    + `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${f.id}-R', '${f.id}', '2', '1', 'ZZE2E', 'ZZE2E', NOW(), NOW(), 'enable', 0);`);
}
const lot = (k, id, num, n, per) => exec(`INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, dt_CREATED, dt_UPDATED, dt_PEREMPTION, str_STATUT, current_stock)`
  + ` VALUES ('${M}-${id}', '${USER}', '${F[k].id}', '${num}', ${n}, NOW(), NOW(), '${per}', 'enable', ${n});`);
const code = (k, id, c, sec) => exec(`INSERT INTO t_famille_grossiste (lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, str_CODE_ARTICLE, int_PAF, int_PRICE, str_STATUT, dt_CREATED, dt_UPDATED)`
  + ` VALUES ('${M}-${id}', '${F[k].id}', '${G}', '${c}', 700, 1000, 'enable', NOW() + INTERVAL ${sec} SECOND, NOW());`);
/* vente close copiee d'une vente reelle de la base d'essai, rattachee a la fiche */
const vendre = (k, n) => exec(`CREATE TEMPORARY TABLE zp AS SELECT * FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${VENTE}';`
  + `UPDATE zp SET lg_PREENREGISTREMENT_ID = '${M}-V${k}', str_REF = '${M}-V${k}', dt_UPDATED = NOW();`
  + `INSERT INTO t_preenregistrement SELECT * FROM zp; DROP TEMPORARY TABLE zp;`
  + `CREATE TEMPORARY TABLE zd AS SELECT * FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${VENTE}' LIMIT 1;`
  + `UPDATE zd SET lg_PREENREGISTREMENT_DETAIL_ID = '${M}-D${k}', lg_PREENREGISTREMENT_ID = '${M}-V${k}', lg_FAMILLE_ID = '${F[k].id}', int_QUANTITY = ${n};`
  + `INSERT INTO t_preenregistrement_detail SELECT * FROM zd; DROP TEMPORARY TABLE zd;`);

(async () => {
  retirer();
  ok('Préparation : modèle, grossiste, vente close de référence', MODELE && G && VENTE, [MODELE, G, VENTE].join(' '));
  fiche('C1', 'ZZE2E FXC GARDEE', 5, 1, '2026-11-16 10:00:00');
  fiche('S1', 'ZZE2E FXC ABSORBEE', 10, 3, '2026-05-29 10:00:00');
  lot('C1', 'LC', 'L42', 5, '2027-06-01');
  lot('S1', 'LS', 'L42', 10, '2028-01-01');
  code('C1', 'GC', '', 0);
  code('S1', 'GS1', 'X1', 1);
  code('S1', 'GS2', 'Y2', 2);
  fiche('K', 'ZZE2E FXC KIT CIBLE', 1, 0, '2026-11-01 10:00:00');
  fiche('KC', 'ZZE2E FXC KIT COMPOSANT', 2, 0, '2026-04-01 10:00:00');
  exec(`INSERT INTO kit (code, code_actif, libelle, statut, cree_le) VALUES ('${M}', '${M}', 'ZZE2E KIT', 'ACTIF', NOW());`
    + `INSERT INTO kit_composant (kit_id, lg_FAMILLE_ID, quantite) SELECT id, '${F.KC.id}', 1 FROM kit WHERE code = '${M}';`);
  fiche('A', 'ZZE2E FXC A', 1, 0, '2026-01-01 10:00:00');
  fiche('B', 'ZZE2E FXC B', 1, 0, '2026-02-01 10:00:00');
  fiche('C', 'ZZE2E FXC C', 1, 0, '2026-03-01 10:00:00');
  vendre('A', 2); vendre('B', 3); vendre('C', 4);

  const s = await A.connecter();
  const { p, erreurs } = s;
  const texte = (sel) => p.evaluate((x) => { const c = Ext.ComponentQuery.query('fusionproduits ' + x)[0]; return c && c.getEl() ? c.getEl().dom.innerText : ''; }, sel);
  const actif = (sel) => p.evaluate((x) => { const b = Ext.ComponentQuery.query('fusionproduits ' + x)[0]; return !!b && !b.isDisabled(); }, sel);
  await vues.ouvrirMenu(p, 'GESTION DU STOCK', 'Fusion de produits');
  await p.waitForFunction(() => Ext.ComponentQuery.query('fusionproduits').length > 0, null, { timeout: 30000 });
  const choisir = async (cote, k) => {
    await p.click('#' + await p.evaluate((c) => Ext.ComponentQuery.query('fusionproduits #fpRecherche_' + c)[0].inputEl.dom.id, cote));
    await p.keyboard.press('Control+A');
    await p.keyboard.type(F[k].cip, { delay: 30 });
    const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: '[' + F[k].cip + ']' }).first();
    await item.waitFor({ timeout: 20000 });
    await item.click();
    await p.waitForFunction(([c, l]) => { const f = Ext.ComponentQuery.query('fusionproduits #fpFiche_' + c)[0]; return f && f.getEl() && f.getEl().dom.innerText.indexOf(l) >= 0; }, [cote, '[' + F[k].cip + ']'], { timeout: 20000 });
  };
  const apercu = async (cible, source) => {
    await choisir('cible', cible);
    await choisir('source', source);
    await p.waitForTimeout(600);
    const rep = p.waitForResponse((r) => /fusion-produit\/apercu/.test(r.url()));
    await vues.cliquer(p, 'fusionproduits #fpApercu');
    await rep;
    await p.waitForTimeout(400);
    return texte('#fpApercuZone');
  };
  const fusionner = async (cible, source) => {
    await apercu(cible, source);
    if (!(await actif('#fpFusionner'))) { return { success: false, msg: 'Fusionner grisé : ' + (await texte('#fpApercuZone')).slice(0, 200) }; }
    await vues.cliquer(p, 'fusionproduits #fpFusionner');
    await p.waitForTimeout(500);
    const rep = p.waitForResponse((r) => /fusion-produit\/executer/.test(r.url()));
    await vues.cliquer(p, 'fusionproduits #fpFusionner');
    return (await rep).json();
  };
  /* annulation de la derniere fusion de la grille d'historique (fiche gardee affichee) */
  const annuler = async () => {
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0]; return g.getStore().getCount() > 0 && !g.getStore().isLoading(); }, null, { timeout: 20000 });
    await p.waitForTimeout(800);
    const rang = await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getStore().findBy((x) => x.get('etat') === 'FAITE'));
    const noeud = await p.evaluate((i) => Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getView().getNode(Math.max(0, i)).id, rang);
    await p.click('#' + noeud);
    await p.waitForTimeout(300);
    if (!(await actif('#fpAnnuler'))) { return { success: false, grise: true, store: await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getStore().getRange().map((x) => [x.get('etat'), x.get('annulable'), x.get('refusAnnulation'), x.get('date'), x.get('role')]).concat([Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getSelectionModel().getSelection().map((x) => x.get('etat'))])), msg: await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getStore().getAt(Math.max(0, Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getStore().findBy((x) => x.get('etat') === 'FAITE'))).get('refusAnnulation')) }; }
    await vues.cliquer(p, 'fusionproduits #fpAnnuler');
    await p.waitForTimeout(500);
    const rep = p.waitForResponse((r) => /fusion-produit\/annuler/.test(r.url()));
    await vues.cliquer(p, 'fusionproduits #fpAnnuler');
    return (await rep).json();
  };
  const ug = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE, '/', int_UG) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN ('${F.C1.id}', '${F.S1.id}')`);
  const lots = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_LOT_ID, ':', lg_FAMILLE_ID, ':', current_stock, ':', DATE(dt_PEREMPTION)) ORDER BY lg_LOT_ID) FROM t_lot WHERE lg_LOT_ID LIKE '${M}%'`);
  const codes = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_GROSSISTE_ID, ':', lg_FAMILLE_ID, ':[', str_CODE_ARTICLE, ']:', str_STATUT) ORDER BY lg_FAMILLE_GROSSISTE_ID) FROM t_famille_grossiste WHERE lg_FAMILLE_GROSSISTE_ID LIKE '${M}%'`);
  const UG0 = ug(), LOTS0 = lots(), CODES0 = codes();

  /* points 2, 3 et 5 */
  let r = await fusionner('C1', 'S1');
  ok('Fusion C1 ← S1 faite par l\'écran', r.success === true, JSON.stringify(r));
  ok('2. UG transférées avec le stock : gardée 15 dont 4 UG, absorbée 0 dont 0 UG', ug() === `${F.C1.id}:15/4,${F.S1.id}:0/0`, ug());
  ok('3. Lot L42 de péremption différente : rattaché avec sa date, pas additionné', lots() === `${M}-LC:${F.C1.id}:5:2027-06-01,${M}-LS:${F.C1.id}:10:2028-01-01`, lots());
  r = await annuler();
  ok('Annulation C1 ← S1 par l\'écran', r.success === true, JSON.stringify(r));
  ok('2. Annulation : UG rendues (1 et 3)', ug() === UG0, ug() + ' attendu ' + UG0);
  ok('3. Annulation : lots revenus', lots() === LOTS0, lots());
  ok('5. Annulation : code vide de la gardée rendu, deux codes de l\'absorbée rendus et réactivés', codes() === CODES0, codes() + ' attendu ' + CODES0);

  /* point 4 */
  r = await fusionner('C1', 'S1');
  ok('4. Seconde fusion C1 ← S1', r.success === true, JSON.stringify(r));
  exec(`UPDATE t_famille SET int_EAN13 = '3400000000017' WHERE lg_FAMILLE_ID = '${F.C1.id}'`);
  await choisir('cible', 'C1');
  r = await annuler();
  ok('4. EAN de la gardée modifié après la fusion : annulation refusée', r.success === false, JSON.stringify(r));
  ok('4. L\'EAN saisi après la fusion n\'est pas écrasé', q(`SELECT int_EAN13 FROM t_famille WHERE lg_FAMILLE_ID = '${F.C1.id}'`) === '3400000000017');
  exec(`UPDATE t_famille SET int_EAN13 = NULL WHERE lg_FAMILLE_ID = '${F.C1.id}'`);
  await choisir('cible', 'C1');
  r = await annuler();
  ok('4. EAN remis : annulation acceptée', r.success === true, JSON.stringify(r));

  /* point 8 */
  const t8 = await apercu('K', 'KC');
  ok('8. Fiche composant d\'un kit actif : refus, « Fusionner » grisé', /kit/i.test(t8) && !(await actif('#fpFusionner')), t8.replace(/\s+/g, ' ').slice(0, 300));

  /* point 13 */
  r = await fusionner('B', 'A');
  ok('13. A fusionnée dans B', r.success === true, JSON.stringify(r));
  r = await fusionner('C', 'B');
  ok('13. B fusionnée dans C', r.success === true, JSON.stringify(r));
  const stat = await p.evaluate(async (id) => (await fetch('../api/v1/suivi-stock-vente/stat-vente-famille?inclureFusionnees=true&lg_FAMILLE_ID=' + id, { credentials: 'include' })).json(), F.C.id);
  const total = (stat.results || []).reduce((a, x) => a + Object.keys(x).filter((c) => !/annee|year|total/i.test(c)).reduce((b, c) => b + (Number(x[c]) || 0), 0), 0);
  ok('13. Ventes de C avec les fiches fusionnées : 2 + 3 + 4 = 9, une fois chacune', total === 9, JSON.stringify(stat).slice(0, 300));

  ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  await s.b.close();
  retirer();
  ok('Nettoyage', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '0');
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
