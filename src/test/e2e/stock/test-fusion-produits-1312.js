/* FUSION DE PRODUITS (13/12/2026, notice docs/notices/NOTICE_FUSION_PRODUITS.md). Compte e2e, par l'ecran, en cliquant.
 *
 * Avant la fonctionnalite, ce test echoue a la premiere etape (menu « Fusion de produits » et action « Fusionner
 * avec… » absents, route v1/fusion-produit inconnue).
 *
 * Preparation : deux fiches d'essai (marque ZZE2E), copiees d'une fiche reelle, sur le modele du cas de ferke :
 *  - cible  : code C, stock 2 (officine) + 1 (depot d'essai), lot LOTA 2, code grossiste G1 [C], prix 1020 / 689 ;
 *  - source : code « espace + C », stock 3 (officine) + 4 (depot d'essai), reserve 1, lots LOTA 1 et LOTB 2,
 *    codes G1 [ C] et G2 [D], prix 865 / 623.
 *  1. Fiche article : action « Fusionner avec… » sur la cible, ouvre l'ecran avec la cible choisie ; source cherchee
 *     au clavier dans l'ecran ; fiches cote a cote (code avec espaces signale, stocks, lots, codes).
 *  2. Refus : meme fiche des deux cotes ; valeurs a choisir non choisies (bouton grise) ; inventaire en cours ; stock
 *     negatif ; commande ouverte sur la source. Rien n'est ecrit.
 *  3. Apercu chiffre, puis « Fusionner » : premier clic = « Confirmer la fusion », second clic = fusion. Aucune fenetre.
 *  4. Bilan : exactement 2 mouvements par emplacement (16 sur la source, 17 sur la cible), meme quantite, date,
 *     utilisateur ; stocks, reserve, lots, codes, prix, statut et mention ; une trace t_fusion_produit et ses 8 lignes ;
 *     2 lignes de journal. Rien d'autre.
 *  5. Rapprochement : ecran de fusion (fiches relues) = suivi des mouvements (monitoringproduct, colonnes Fusion) =
 *     base ; stock initial + entrees - sorties = stock final sur chaque fiche ; historique de la fiche (cible et
 *     source) ; historique des fusions de l'ecran ; deuxieme fusion de la source refusee.
 *  6. Annulation par l'ecran (bouton en deux clics) : mouvements 18 et 19, tout revient a l'etat de depart.
 *  7. Annulation refusee quand la cible a bouge depuis la fusion (bouton grise, motif affiche).
 *  8. Sans le droit P_FUSION_PRODUIT : ni menu ni action, le serveur refuse (403).
 *  9. Ergonomie a 1280 x 600, 1366 x 768 et 1920 x 1080 : deux fiches cote a cote, boutons atteignables, pas de
 *     defilement horizontal.
 * Tout ce que le test a cree est retire (fiches et lignes de la marque, depot d'essai).
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const { ENV_E2E, ok, q, exec } = A;
const privilegeEssai = require('../support/privilege-essai');

const MARQUE = 'ZZE2E-FUS';
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_FUSION_PRODUIT');
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const ids = (l) => l.map((x) => "'" + x + "'").join(',');

const CIBLE = MARQUE + '-C', SOURCE = MARQUE + '-S', DEPOT = MARQUE + '-DEP';
const FICHES = [CIBLE, SOURCE];
/* code libre de 7 chiffres */
let CODE = '';
for (let i = 0; i < 50 && !CODE; i++) {
  const c = String(9100000 + Math.floor(Math.random() * 800000));
  if (q(`SELECT COUNT(*) FROM t_famille WHERE TRIM(int_CIP) = '${c}' OR TRIM(int_CIP) = '${Number(c) + 1}'`) === '0'
    && q(`SELECT COUNT(*) FROM t_famille_grossiste WHERE TRIM(str_CODE_ARTICLE) IN ('${c}', '${Number(c) + 1}')`) === '0') { CODE = c; }
}
const CODE_D = String(Number(CODE) + 1);
const G = lignes(q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 2`));
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
  WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const TVA = lignes(q(`SELECT lg_CODE_TVA_ID FROM t_code_tva ORDER BY lg_CODE_TVA_ID LIMIT 2`));

function retirer() {
  exec(`DELETE l FROM t_fusion_produit_ligne l JOIN t_fusion_produit f ON f.id = l.fusion_id WHERE f.source_id IN (${ids(FICHES)}) OR f.cible_id IN (${ids(FICHES)});`
    + `DELETE FROM t_fusion_produit WHERE source_id IN (${ids(FICHES)}) OR cible_id IN (${ids(FICHES)});`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${ids(FICHES)});`
    + `DELETE FROM t_inventaire_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${MARQUE}-INV';`
    + `DELETE FROM t_order_detail WHERE lg_ORDERDETAIL_ID = '${MARQUE}-OD';`
    + `DELETE FROM t_order WHERE lg_ORDER_ID = '${MARQUE}-ORD';`
    + `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}';`);
}

function preparer() {
  exec(`CREATE TEMPORARY TABLE zf AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `UPDATE zf SET lg_FAMILLE_ID = '${CIBLE}', int_CIP = '${CODE}', str_NAME = 'ZZE2E FUSION GARDEE', str_DESCRIPTION = 'ZZE2E FUSION GARDEE',`
    + ` int_PRICE = 1020, int_PAF = 689, lg_CODE_TVA_ID = '${TVA[0]}', int_CIP2 = NULL, int_EAN13 = NULL, str_STATUT = 'enable', dt_CREATED = NOW() - INTERVAL 30 DAY;`
    + `INSERT INTO t_famille SELECT * FROM zf;`
    + `UPDATE zf SET lg_FAMILLE_ID = '${SOURCE}', int_CIP = ' ${CODE}', str_NAME = 'ZZE2E FUSION ABSORBEE', str_DESCRIPTION = 'ZZE2E FUSION ABSORBEE',`
    + ` int_PRICE = 865, int_PAF = 623, int_EAN13 = '3400930001234', dt_CREATED = NOW() - INTERVAL 200 DAY;`
    + `INSERT INTO t_famille SELECT * FROM zf; DROP TEMPORARY TABLE zf;`
    + `CREATE TEMPORARY TABLE ze AS SELECT * FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '1';`
    + `UPDATE ze SET lg_EMPLACEMENT_ID = '${DEPOT}', str_DESCRIPTION = 'ZZE2E DEPOT FUSION'; INSERT INTO t_emplacement SELECT * FROM ze; DROP TEMPORARY TABLE ze;`
    + `INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION) VALUES`
    + ` ('${MARQUE}-SC1', '${CIBLE}', 2, 2, NOW(), NOW(), '1', 'enable', 0, 0), ('${MARQUE}-SC2', '${CIBLE}', 1, 1, NOW(), NOW(), '${DEPOT}', 'enable', 0, 0),`
    + ` ('${MARQUE}-SS1', '${SOURCE}', 3, 3, NOW(), NOW(), '1', 'enable', 0, 0), ('${MARQUE}-SS2', '${SOURCE}', 4, 4, NOW(), NOW(), '${DEPOT}', 'enable', 0, 0);`
    + `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER) VALUES`
    + ` ('${MARQUE}-RC', '${CIBLE}', '2', '1', 'ZZE2E reserve', 'ZZE2E reserve', NOW(), NOW(), 'enable', 0),`
    + ` ('${MARQUE}-RS', '${SOURCE}', '2', '1', 'ZZE2E reserve', 'ZZE2E reserve', NOW(), NOW(), 'enable', 1);`
    + `INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, dt_CREATED, dt_UPDATED, dt_PEREMPTION, str_STATUT, current_stock) VALUES`
    + ` ('${MARQUE}-LC', '${USER}', '${CIBLE}', 'LOTA', 2, NOW(), NOW(), NOW() + INTERVAL 300 DAY, 'enable', 2),`
    + ` ('${MARQUE}-LSA', '${USER}', '${SOURCE}', ' LOTA', 1, NOW(), NOW(), NOW() + INTERVAL 300 DAY, 'enable', 1),`
    + ` ('${MARQUE}-LSB', '${USER}', '${SOURCE}', 'LOTB', 2, NOW(), NOW(), NOW() + INTERVAL 200 DAY, 'enable', 2);`
    + `INSERT INTO t_famille_grossiste (lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, str_CODE_ARTICLE, int_PAF, int_PRICE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES`
    + ` ('${MARQUE}-GC1', '${CIBLE}', '${G[0]}', '${CODE}', 689, 1020, 'enable', NOW(), NOW()),`
    + ` ('${MARQUE}-GS1', '${SOURCE}', '${G[0]}', ' ${CODE}', 623, 865, 'enable', NOW() + INTERVAL 1 SECOND, NOW()),`
    + ` ('${MARQUE}-GS2', '${SOURCE}', '${G[1]}', '${CODE_D} ', 623, 865, 'enable', NOW() + INTERVAL 2 SECOND, NOW());`);
}

/* photographie de tout ce que la fusion peut toucher, pour le bilan avant / apres */
const photo = () => ({
  fiches: q(`SELECT GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_ID, CONCAT('[', int_CIP, ']'), str_STATUT, str_DESCRIPTION, int_PRICE, int_PAF, lg_CODE_TVA_ID, IFNULL(int_CIP2, '-'), IFNULL(int_EAN13, '-')) ORDER BY lg_FAMILLE_ID SEPARATOR '#') FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`),
  stocks: q(`SELECT GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_ID, lg_EMPLACEMENT_ID, int_NUMBER_AVAILABLE, int_NUMBER) ORDER BY lg_FAMILLE_ID, lg_EMPLACEMENT_ID SEPARATOR '#') FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`),
  reserve: q(`SELECT GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_ID, int_NUMBER) ORDER BY lg_FAMILLE_ID SEPARATOR '#') FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`),
  lots: q(`SELECT GROUP_CONCAT(CONCAT_WS('|', lg_LOT_ID, lg_FAMILLE_ID, current_stock) ORDER BY lg_LOT_ID SEPARATOR '#') FROM t_lot WHERE lg_LOT_ID LIKE '${MARQUE}%'`),
  codes: q(`SELECT GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, CONCAT('[', str_CODE_ARTICLE, ']'), str_STATUT) ORDER BY lg_FAMILLE_GROSSISTE_ID SEPARATOR '#') FROM t_famille_grossiste WHERE lg_FAMILLE_GROSSISTE_ID LIKE '${MARQUE}%'`)
});
const compteMvts = () => q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`);
const toutesEcritures = () => Number(q(`SELECT (SELECT COUNT(*) FROM hmvtproduit WHERE createdAt >= '${DEBUT}')`
  + ` + (SELECT COUNT(*) FROM t_fusion_produit WHERE date_fusion >= '${DEBUT}') + (SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${USER}')`));

(async () => {
  droit.remettre();
  droit.reprendre();
  retirer();
  ok('Préparation : code libre, deux grossistes, une fiche modèle, deux codes TVA', CODE && G.length === 2 && MODELE && TVA.length === 2, CODE + ' ' + MODELE);
  preparer();
  /* le role du compte e2e recoit le droit par la migration (role d'admin ou de « Désactiver l'article ») */
  const DEPART = photo();
  const s = await A.connecter();
  const { p, api, erreurs } = s;
  const dialogues = [];
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  const ecran = (r) => p.evaluate((x) => { const c = Ext.ComponentQuery.query('fusionproduits')[0]; return c ? x.split('.').reduce((o, k) => (o ? o[k] : undefined), c) : undefined; }, r);
  const texte = (sel) => p.evaluate((x) => { const c = Ext.ComponentQuery.query('fusionproduits ' + x)[0]; return c && c.getEl() ? c.getEl().dom.innerText : ''; }, sel);
  const attendreFiche = (cote, cip) => p.waitForFunction(([c, k]) => { const f = Ext.ComponentQuery.query('fusionproduits #fpFiche_' + c)[0];
    return f && f.getEl() && f.getEl().dom.innerText.indexOf(k) >= 0; }, [cote, cip], { timeout: 30000 });
  const choisirSource = async (recherche, ligne) => {
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fpRecherche_source')[0].inputEl.dom.id));
    await p.keyboard.press('Control+A');
    await p.keyboard.type(recherche, { delay: 30 });
    const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: ligne }).first();
    await item.waitFor({ timeout: 20000 });
    await item.click();
  };
  const apercu = async () => {
    const rep = p.waitForResponse((r) => /fusion-produit\/apercu/.test(r.url()), { timeout: 30000 });
    await vues.cliquer(p, 'fusionproduits #fpApercu');
    await rep;
    await p.waitForTimeout(400);
    return texte('#fpApercuZone');
  };
  const bouton = (sel) => p.evaluate((x) => { const b = Ext.ComponentQuery.query('fusionproduits ' + x)[0]; return b ? { actif: !b.isDisabled(), texte: b.getText(), visible: b.isVisible(true) } : null; }, sel);

  /* ---- 1. fiche article : action « Fusionner avec… » sur la cible */
  await vues.ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article').catch(() => p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('famillemanager', 'Fiche Article', '')));
  await p.waitForFunction(() => window.FA_DROIT_FUSION === true, null, { timeout: 30000 }).catch(() => {});
  await vues.cliquer(p, '#rechecher');
  await p.keyboard.press('Control+A');
  await p.keyboard.type('ZZE2E FUSION GARDEE', { delay: 20 });
  await p.keyboard.press('Enter');
  const ligneCible = p.locator('.x-grid-row').filter({ visible: true, hasText: 'ZZE2E FUSION GARDEE' }).first();
  await ligneCible.waitFor({ timeout: 30000 });
  await ligneCible.locator('[data-qtip="Autres actions"]').first().click({ timeout: 10000 });
  const menuFusion = p.locator('.x-menu-item').filter({ visible: true, hasText: 'Fusionner avec' }).first();
  ok('1. Fiche article : action « Fusionner avec… » proposée sur la ligne', await menuFusion.count() > 0);
  await menuFusion.click({ timeout: 10000 });
  await attendreFiche('cible', 'ZZE2E FUSION GARDEE');
  ok('1. L\'écran s\'ouvre avec la fiche gardée choisie', (await texte('#fpFiche_cible')).indexOf('[' + CODE + ']') >= 0);
  await choisirSource(CODE, 'ZZE2E FUSION ABSORBEE');
  await attendreFiche('source', 'ZZE2E FUSION ABSORBEE');
  const tS = await texte('#fpFiche_source'), tC = await texte('#fpFiche_cible');
  ok('1. Fiche absorbée : code avec espace signalé', /espaces dans le code/.test(tS), tS.slice(0, 200));
  ok('1. Côte à côte : stocks par emplacement lus', /OFFICINE : 3/.test(tS) && /ZZE2E DEPOT FUSION : 4/.test(tS) && /OFFICINE : 2/.test(tC) && /ZZE2E DEPOT FUSION : 1/.test(tC), tS.replace(/\s+/g, ' ').slice(0, 300));
  ok('1. Côte à côte : lots, réserve et codes grossistes lus', /LOTB : 2/.test(tS) && /Réserve\s*1/.test(tS) && tS.indexOf('[' + CODE_D + ' ]') >= 0 && /LOTA : 2/.test(tC));
  ok('1. Prix différents : choix proposé', await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fpChoixPrix')[0].isVisible(true)
    && Ext.ComponentQuery.query('fusionproduits #fpChoixPaf')[0].isVisible(true) && !Ext.ComponentQuery.query('fusionproduits #fpChoixTva')[0].isVisible(true)));

  /* ---- 2. refus (rien n'est ecrit) */
  const ecrituresAvant = toutesEcritures();
  let t = await apercu();
  ok('2. Valeurs non choisies : aperçu le dit, « Fusionner » grisé', /Choisir les valeurs gardées/.test(t) && !(await bouton('#fpFusionner')).actif, t.slice(0, 200));
  exec(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)`
    + ` VALUES ('${MARQUE}-INV', 'ZZE2E', 'ZZE2E', 'unique', 'enable', NOW(), NOW(), '${USER}', '1');`
    + `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, lg_FAMILLE_STOCK_ID)`
    + ` VALUES ('${MARQUE}-INV', '${CIBLE}', 2, 2, 'enable', NOW(), NOW(), 0, '${MARQUE}-SC1');`);
  t = await apercu();
  ok('2. Inventaire en cours sur la fiche gardée : refus', /inventaire en cours/i.test(t) && !(await bouton('#fpFusionner')).actif, t.slice(0, 200));
  exec(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${MARQUE}-INV'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${MARQUE}-INV';`
    + `UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = -1, int_NUMBER = -1 WHERE lg_FAMILLE_STOCK_ID = '${MARQUE}-SS2';`);
  t = await apercu();
  ok('2. Stock négatif : refus', /Stock négatif/.test(t) && !(await bouton('#fpFusionner')).actif, t.slice(0, 200));
  exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 4, int_NUMBER = 4 WHERE lg_FAMILLE_STOCK_ID = '${MARQUE}-SS2';`
    + `CREATE TEMPORARY TABLE zo AS SELECT * FROM t_order LIMIT 1; UPDATE zo SET lg_ORDER_ID = '${MARQUE}-ORD', str_STATUT = 'is_Process', str_REF_ORDER = 'ZZE2E';`
    + ` INSERT INTO t_order SELECT * FROM zo; DROP TEMPORARY TABLE zo;`
    + `CREATE TEMPORARY TABLE zd AS SELECT * FROM t_order_detail LIMIT 1; UPDATE zd SET lg_ORDERDETAIL_ID = '${MARQUE}-OD', lg_ORDER_ID = '${MARQUE}-ORD', lg_FAMILLE_ID = '${SOURCE}';`
    + ` INSERT INTO t_order_detail SELECT * FROM zd; DROP TEMPORARY TABLE zd;`);
  t = await apercu();
  ok('2. Commande ouverte sur la fiche absorbée : refus', /commande ouverte/i.test(t), t.slice(0, 200));
  exec(`DELETE FROM t_order_detail WHERE lg_ORDERDETAIL_ID = '${MARQUE}-OD'; DELETE FROM t_order WHERE lg_ORDER_ID = '${MARQUE}-ORD';`);
  /* meme fiche des deux cotes */
  await choisirSource(CODE, 'ZZE2E FUSION GARDEE');
  await attendreFiche('source', 'ZZE2E FUSION GARDEE');
  t = await apercu();
  ok('2. Même fiche des deux côtés : refus', /même fiche/.test(t) && !(await bouton('#fpFusionner')).actif, t.slice(0, 200));
  ok('2. Refus : rien n\'est écrit (base inchangée)', toutesEcritures() === ecrituresAvant && JSON.stringify(photo()) === JSON.stringify(DEPART));

  /* ---- 3. apercu chiffre puis fusion en deux clics */
  await choisirSource(CODE, 'ZZE2E FUSION ABSORBEE');
  await attendreFiche('source', 'ZZE2E FUSION ABSORBEE');
  await p.locator('#' + await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fp_prix_source')[0].inputEl.dom.id)).click();
  await p.locator('#' + await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fp_paf_cible')[0].inputEl.dom.id)).click();
  t = await apercu();
  ok('3. Aperçu : quantités par emplacement (3 et 4), avant → après', /OFFICINE\s+3\s+3 → 0\s+2 → 5/.test(t) && /ZZE2E DEPOT FUSION\s+4\s+4 → 0\s+1 → 5/.test(t), t.replace(/\s+/g, ' ').slice(0, 400));
  ok('3. Aperçu : lots additionné / rattaché, réserve, codes', /Lot\s+LOTA \(1\) : additionné/.test(t) && /LOTB \(2\) : rattaché/.test(t) && /Réserve : 1/.test(t)
    && t.indexOf('[' + CODE_D + '] : ajouté') >= 0 && t.indexOf('la fiche gardée garde [' + CODE + ']') >= 0, t.replace(/\s+/g, ' ').slice(0, 600));
  ok('3. « Fusionner » actif après l\'aperçu', (await bouton('#fpFusionner')).actif);
  const mvtsAvant = compteMvts();
  await vues.cliquer(p, 'fusionproduits #fpFusionner');
  await p.waitForTimeout(500);
  ok('3. Premier clic : le bouton demande confirmation, rien n\'est écrit', (await bouton('#fpFusionner')).texte === 'Confirmer la fusion' && compteMvts() === mvtsAvant);
  const repF = p.waitForResponse((r) => /fusion-produit\/executer/.test(r.url()), { timeout: 30000 });
  await vues.cliquer(p, 'fusionproduits #fpFusionner');
  const corpsF = await (await repF).json();
  await p.waitForTimeout(1500);
  ok('3. Second clic : fusion faite, message affiché, aucune fenêtre', corpsF.success === true && /Fusion de la fiche/.test(await texte('#fpEtat')) && dialogues.length === 0, JSON.stringify(corpsF).slice(0, 200));
  const FID = corpsF.fusionId;

  /* ---- 4. bilan */
  const mv = lignes(q(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, lg_EMPLACEMENT_ID, typeMvt, qteMvt, qteDebut, qteFinale, lg_USER_ID, createdAt, mvtdate, pkey) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)}) ORDER BY typeMvt, lg_EMPLACEMENT_ID`));
  const attendus = [`${SOURCE}|1|16|3|3|0`, `${SOURCE}|${DEPOT}|16|4|4|0`, `${CIBLE}|1|17|3|2|5`, `${CIBLE}|${DEPOT}|17|4|1|5`];
  ok('4. Bilan : exactement 4 mouvements (16 sur la source, 17 sur la cible), quantités et stocks justes',
    mv.length === 4 && attendus.every((a) => mv.some((m) => m.startsWith(a.replace(`${SOURCE}|1|15`, `${SOURCE}|1|15`)) && m.split('|').slice(0, 6).join('|') === a)), mv.join(' ; '));
  /* Codex 5, point 18 : une reference par mouvement, prefixee par l'identifiant de la fusion */
  ok('4. Bilan : même utilisateur, même date, même heure ; références distinctes, préfixées par la fusion', new Set(mv.map((m) => m.split('|').slice(6, 9).join('|'))).size === 1 && mv[0].split('|')[6] === USER
    && new Set(mv.map((m) => m.split('|')[9])).size === mv.length && mv.every((m) => m.split('|')[9].startsWith(FID + '-')), mv.map((m) => m.split('|')[9]).join(' '));
  const ph = photo();
  ok('4. Stocks : source à 0, cible 5 et 5', ph.stocks === `${CIBLE}|1|5|5#${CIBLE}|${DEPOT}|5|5#${SOURCE}|1|0|0#${SOURCE}|${DEPOT}|0|0`, ph.stocks);
  ok('4. Réserve transférée', ph.reserve === `${CIBLE}|1#${SOURCE}|0`, ph.reserve);
  ok('4. Lots : LOTA additionné (3), LOTA de la source à 0, LOTB rattaché', ph.lots === `${MARQUE}-LC|${CIBLE}|3#${MARQUE}-LSA|${SOURCE}|0#${MARQUE}-LSB|${CIBLE}|2`, ph.lots);
  ok('4. Codes : même grossiste remplacé (ligne source désactivée), autre grossiste déplacé sans espace',
    ph.codes === `${MARQUE}-GC1|${CIBLE}|[${CODE}]|enable#${MARQUE}-GS1|${SOURCE}|[ ${CODE}]|disable#${MARQUE}-GS2|${CIBLE}|[${CODE_D}]|enable`, ph.codes);
  const fc = q(`SELECT CONCAT_WS('|', int_PRICE, int_PAF, str_STATUT, IFNULL(int_CIP2, '-'), IFNULL(int_EAN13, '-')) FROM t_famille WHERE lg_FAMILLE_ID = '${CIBLE}'`);
  ok('4. Fiche gardée : prix choisi (865), prix d\'achat gardé (689), EAN repris, pas de code secondaire (même code)', fc === '865|689|enable|-|3400930001234', fc);
  const fs = q(`SELECT CONCAT_WS('|', CONCAT('[', int_CIP, ']'), str_STATUT, str_DESCRIPTION) FROM t_famille WHERE lg_FAMILLE_ID = '${SOURCE}'`);
  ok('4. Fiche absorbée : désactivée, code sans espace, mention « Fusionnée dans … le … par … »', new RegExp(`^\\[${CODE}\\]\\|disable\\|Fusionnée dans ${CODE} le \\d\\d/\\d\\d/\\d{4} par `).test(fs), fs);
  const tr = q(`SELECT CONCAT_WS('|', source_id, cible_id, user_id, etat, prix_choisi, paf_choisi) FROM t_fusion_produit WHERE id = '${FID}'`);
  ok('4. Trace t_fusion_produit : source, cible, utilisateur, état, valeurs choisies', tr === `${SOURCE}|${CIBLE}|${USER}|FAITE|865|689`, tr);
  const tl = q(`SELECT GROUP_CONCAT(CONCAT(nature, ':', IFNULL(quantite, '-')) ORDER BY nature, reference_id SEPARATOR ',') FROM t_fusion_produit_ligne WHERE fusion_id = '${FID}'`);
  ok('4. Lignes de trace : 2 stocks, réserve, 2 lots, code déplacé, code remplacé, EAN (8 lignes)', tl === 'CODE_GROSSISTE:-,CODE_REMPLACE:-,EAN:-,LOT:1,LOT:2,RESERVE:1,STOCK:3,STOCK:4', tl);
  ok('4. Journal : une ligne par fiche', q(`SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG IN (${ids(FICHES)}) AND dt_CREATED >= '${DEBUT}'`) === '2');
  ok('4. Rien d\'autre : écritures du test = 4 mouvements + 1 fusion + 2 journaux', toutesEcritures() - ecrituresAvant === 7, toutesEcritures() - ecrituresAvant);

  /* ---- 5. rapprochement */
  await attendreFiche('cible', 'OFFICINE : 5');
  const tC2 = await texte('#fpFiche_cible'), tS2 = await texte('#fpFiche_source');
  ok('5. Écran relu : cible 5 et 5, source 0 et bandeau « Fusionnée dans »', /OFFICINE : 5/.test(tC2) && /ZZE2E DEPOT FUSION : 5/.test(tC2) && /OFFICINE : 0/.test(tS2) && /Fusionnée dans \[/.test(tS2), tS2.slice(0, 200));
  const jour = q('SELECT CURDATE()');
  for (const [f, init, ent, sor, fin] of [[CIBLE, 2, 3, 0, 5], [SOURCE, 3, 0, 3, 0]]) {
    const r = await api('GET', `../api/v1/produit/monitoringproduct?dtStart=${jour}&dtEnd=${jour}&produitId=${f}&start=0&limit=50`);
    const d = (r.data || [])[0] || {};
    const base = q(`SELECT CONCAT_WS('|', MIN(qteDebut), SUM(CASE WHEN typeMvt IN ('17','19') THEN qteMvt ELSE 0 END), SUM(CASE WHEN typeMvt IN ('16','18') THEN qteMvt ELSE 0 END)) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1'`);
    ok(`5. Suivi des mouvements (${f === CIBLE ? 'cible' : 'source'}) = base : initial ${init}, Fusion + ${ent}, Fusion − ${sor}, final ${fin}`,
      d.stockInit === init && d.qtyFusionEntree === ent && d.qtyFusionSortie === sor && d.stockFinal === fin && base === `${init}|${ent}|${sor}`
      && d.stockInit + d.qtyFusionEntree - d.qtyFusionSortie === d.stockFinal, JSON.stringify(d).slice(0, 300) + ' base ' + base);
  }
  for (const f of FICHES) {
    const h = await api('GET', `../api/v1/fichearticle/historique/${f}`);
    ok(`5. Historique de la fiche ${f === CIBLE ? 'gardée' : 'absorbée'} : ligne « Fusion de produits »`, (h.data || []).some((x) => x.action === 'Fusion de produits'), JSON.stringify(h.data || []).slice(0, 200));
  }
  await p.waitForFunction(() => Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getStore().getCount() > 0, null, { timeout: 20000 });
  const hist = await texte('#fpHistorique');
  ok('5. Historique des fusions de l\'écran : fusion faite, détail', /ZZE2E FUSION ABSORBEE/.test(hist) && /Stock OFFICINE : 3/.test(hist) && /Faite/.test(hist), hist.replace(/\s+/g, ' ').slice(0, 300));
  t = await apercu();
  ok('5. Deuxième fusion de la fiche absorbée : refusée', /n'est plus active|déjà été fusionnée/.test(t) && !(await bouton('#fpFusionner')).actif, t.slice(0, 200));

  /* ---- 6. annulation par l'ecran */
  await p.locator('.fp-historique .x-grid-row').filter({ visible: true, hasText: 'ZZE2E FUSION ABSORBEE' }).first().click();
  ok('6. Ligne choisie : « Annuler la fusion sélectionnée » actif', (await bouton('#fpAnnuler')).actif);
  await vues.cliquer(p, 'fusionproduits #fpAnnuler');
  await p.waitForTimeout(500);
  ok('6. Premier clic : confirmation demandée dans le bouton', (await bouton('#fpAnnuler')).texte === 'Confirmer l\'annulation');
  const repA = p.waitForResponse((r) => /fusion-produit\/annuler/.test(r.url()), { timeout: 30000 });
  await vues.cliquer(p, 'fusionproduits #fpAnnuler');
  const corpsA = await (await repA).json();
  ok('6. Annulation faite', corpsA.success === true, JSON.stringify(corpsA));
  const apres = photo();
  ok('6. Tout revient à l\'état de départ (fiches, stocks, réserve, lots, codes)', JSON.stringify(apres) === JSON.stringify(DEPART),
    Object.keys(DEPART).filter((k) => DEPART[k] !== apres[k]).map((k) => k + ' : ' + apres[k]).join(' / '));
  const inv = lignes(q(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, lg_EMPLACEMENT_ID, typeMvt, qteMvt, qteDebut, qteFinale) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)}) AND typeMvt IN ('18','19') ORDER BY typeMvt, lg_EMPLACEMENT_ID`));
  ok('6. Mouvements inverses : 18 sur la cible (5 → 2 et 5 → 1), 19 sur la source (0 → 3 et 0 → 4)',
    inv.join(';') === [`${CIBLE}|1|18|3|5|2`, `${CIBLE}|${DEPOT}|18|4|5|1`, `${SOURCE}|1|19|3|0|3`, `${SOURCE}|${DEPOT}|19|4|0|4`].join(';'), inv.join(' ; '));
  ok('6. Trace passée à ANNULEE, avec date et utilisateur', q(`SELECT CONCAT_WS('|', etat, user_annulation_id, date_annulation IS NOT NULL) FROM t_fusion_produit WHERE id = '${FID}'`) === `ANNULEE|${USER}|1`);
  for (const [f, init, fin] of [[CIBLE, 2, 2], [SOURCE, 3, 3]]) {
    const r = await api('GET', `../api/v1/produit/monitoringproduct?dtStart=${jour}&dtEnd=${jour}&produitId=${f}&start=0&limit=50`);
    const d = (r.data || [])[0] || {};
    ok(`6. Suivi après annulation (${f === CIBLE ? 'cible' : 'source'}) : initial + entrées − sorties = final`, d.stockInit === init && d.stockFinal === fin
      && d.stockInit + d.qtyFusionEntree - d.qtyFusionSortie === d.stockFinal && d.qtyFusionEntree === 3 && d.qtyFusionSortie === 3, JSON.stringify(d).slice(0, 300));
  }

  /* ---- 7. annulation refusee quand la cible a bouge */
  await attendreFiche('source', 'OFFICINE : 3');
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('fusionproduits #fp_prix_source')[0]; return g && g.isVisible(true); }, null, { timeout: 20000 });
  await p.waitForTimeout(1500);
  await p.locator('#' + await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fp_prix_source')[0].inputEl.dom.id)).click();
  await p.locator('#' + await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fp_paf_cible')[0].inputEl.dom.id)).click();
  await apercu();
  await vues.cliquer(p, 'fusionproduits #fpFusionner');
  await p.waitForTimeout(600);
  const repF2 = p.waitForResponse((r) => /fusion-produit\/executer/.test(r.url()), { timeout: 30000 });
  await vues.cliquer(p, 'fusionproduits #fpFusionner');
  const FID2 = (await (await repF2).json()).fusionId;
  /* une vente simulee sur la cible apres la fusion (mouvement et stock) */
  exec(`INSERT INTO hmvtproduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)`
    + ` VALUES ('${MARQUE}-V', 1, NOW() + INTERVAL 2 SECOND, CURDATE(), '${MARQUE}-V', 689, 865, 5, 4, 1, 0, '1', '${CIBLE}', '${USER}', '02', 0);`
    + `UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 4, int_NUMBER = 4 WHERE lg_FAMILLE_ID = '${CIBLE}' AND lg_EMPLACEMENT_ID = '1';`);
  await p.evaluate(() => { const c = Ext.ComponentQuery.query('fusionproduits')[0]; c.chargerHistorique(c.ids.cible); });
  await p.waitForTimeout(1500);
  await p.locator('.fp-historique .x-grid-row').filter({ visible: true, hasText: 'Faite' }).first().click();
  await p.waitForTimeout(300);
  ok('7. Cible vendue depuis la fusion : annulation grisée, motif affiché', !(await bouton('#fpAnnuler')).actif && /a bougé depuis la fusion/.test(await texte('#fpHistorique')), (await texte('#fpHistorique')).slice(0, 200));
  const r7 = await api('POST', `../api/v1/fusion-produit/annuler/${FID2}`, {});
  ok('7. Le serveur refuse aussi l\'annulation, rien ne change', r7.success === false && q(`SELECT etat FROM t_fusion_produit WHERE id = '${FID2}'`) === 'FAITE', JSON.stringify(r7));

  /* ---- 9. ergonomie */
  for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(800);
    const e = await p.evaluate(() => {
      const c = Ext.ComponentQuery.query('fusionproduits')[0], r = (x) => Ext.ComponentQuery.query('fusionproduits ' + x)[0].getEl().dom.getBoundingClientRect();
      const a = r('#fp_cible'), b = r('#fp_source');
      return { coteACote: Math.abs(a.top - b.top) < 2 && a.right <= b.left, horizontal: c.body.dom.scrollWidth > c.body.dom.clientWidth + 1,
        largeur: a.width, droite: b.right <= window.innerWidth };
    });
    /* boutons atteignables : amenes a l'ecran par le defilement de l'ecran, puis visibles dans la fenetre */
    await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fpFusionner')[0].getEl().dom.scrollIntoView({ block: 'nearest' }));
    const vu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('fusionproduits #fpFusionner')[0].getEl().dom.getBoundingClientRect(); return r.bottom <= window.innerHeight && r.top >= 0; });
    ok(`9. Ergonomie ${w} x ${h} : fiches côte à côte, pas de défilement horizontal, boutons atteignables`, e.coteACote && !e.horizontal && e.droite && e.largeur > 300 && vu, JSON.stringify(e) + ' bouton ' + vu);
  }
  await p.setViewportSize({ width: 1500, height: 900 });

  /* ---- 8. sans le droit */
  droit.reprendre();
  droit.retirer();
  const s2 = await A.connecter();
  const sansMenu = await s2.p.evaluate(() => { let t = false; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'fusionproduits') { t = true; } }); return !t; });
  const r8 = await s2.api('POST', '../api/v1/fusion-produit/executer', { sourceId: SOURCE, cibleId: CIBLE });
  const d8 = await s2.api('GET', '../api/v1/fusion-produit/droits');
  ok('8. Sans le droit : pas de menu, action masquée (droit faux), le serveur refuse (403)', sansMenu && r8.http === 403 && d8.fusion === false, JSON.stringify(r8) + ' ' + JSON.stringify(d8));
  await s2.b.close();
  droit.remettre();

  ok('Aucune erreur JavaScript, aucune fenêtre surgissante', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
  await s.b.close();
  retirer();
  ok('Nettoyage : plus aucune donnée de la marque', q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})) + (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)})) + (SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}')`) === '0');
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { droit.reprendre(); droit.remettre(); retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
