/* PLAN DU 15/12, POINT 7 : SUGGESTION AUTOMATIQUE RAYON → RÉSERVE APRÈS ENTRÉE EN STOCK, ICÔNE DU BL.
 * Demande : juste après la référence de la suggestion, une icône d'information qui, au survol ou au clic, affiche le
 * BL concerné : date d'entrée + heure, numéro de BL, grossiste, date du BL, montant HT, TVA, TTC et l'opérateur.
 *
 * Jeu d'essai (retiré à la fin, produits remis à l'identique) : deux produits d'un même grossiste passés « en réserve »
 * (seuil réserve 20, seuil mini rayon 5), rayon 15, réserve 10 et 7 ; un BL de ce grossiste (8 et 12 unités, HT 12 345,
 * TVA 2 222, TTC 14 567, date du BL 3 jours plus tôt) ; un BL LEURRE au même numéro chez un autre grossiste (autres
 * montants), déjà clos : l'icône doit montrer le bon BL, pas le premier qui porte ce numéro.
 * Parcours réel :
 *  1. Bon de livraison, « Détail livraison », ENTRÉE EN STOCK (réponses : oui, oui, non, non) : rayon 23 et 27 > 20 ;
 *     le serveur crée UNE suggestion automatique « Rayon → réserve » avec les 2 produits, rattachée à ce BL en base ;
 *  2. Gestion des réserves, onglet SUGGESTIONS : l'icône suit la référence de cette suggestion ; survol : la bulle donne
 *     les 8 informations ; rapprochement bulle = base (BL, grossiste, dates, montants, opérateur) ; le leurre n'apparaît pas ;
 *  3. clic sur l'icône : la bulle reste affichée sans la souris, avec les mêmes informations ; Échap la ferme ;
 *  4. une suggestion sans BL (manuelle) n'a pas d'icône ; ergonomie de la liste aux trois tailles ;
 *  5. bilan : une seule suggestion créée par l'entrée, deux lignes ; aucune erreur JavaScript ;
 *  6. reprise de V8.6.9 (anciennes suggestions sans BL), rejouée sur les seules suggestions du test : rattachée si un
 *     seul BL porte le numéro et qu'il est clos (aussi quand le BL a des espaces autour du numéro, comme 9 BL de
 *     laborex_v1_db), laissée sans BL si le numéro est ambigu (le BL et son leurre ; un BL annulé puis ressaisi au même
 *     numéro) ou si la suggestion est manuelle.
 * Contre-vérification de Codex : bulle fermée par sa croix, au changement d'onglet et au rechargement de la liste ;
 * double-clic sur l'icône sans ouvrir la suggestion ; chaque libellé suivi de sa propre valeur.
 * Lancement seul : node src/test/e2e/reserve/test-suggestion-bl-info-1512.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, cliquer, attendreMessage, repondre, ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });
const droits = [privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_TRAITER_RESERVE'), privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_RESERVE')];

const SUF = String(Date.now()).slice(-6);
const BL = 'ZZE2E-P7-BL-' + SUF, ORD = 'ZZE2E-P7-OR-' + SUF, REF = 'ZZE2EP7' + SUF;
const BL2 = 'ZZE2E-P7-LE-' + SUF, ORD2 = 'ZZE2E-P7-OL-' + SUF;
const MANU = 'ZZE2E-P7-SM-' + SUF;
const BL3 = 'ZZE2E-P7-UN-' + SUF, REF3 = 'ZZE2EP7U' + SUF;
const BL4 = 'ZZE2E-P7-AN-' + SUF, BL4B = 'ZZE2E-P7-RS-' + SUF, REF4 = 'ZZE2EP7A' + SUF;
const BL5 = 'ZZE2E-P7-ES-' + SUF, REF5 = 'ZZE2EP7E' + SUF;
const TOUS_BL = [BL, BL2, BL3, BL4, BL4B, BL5].map((x) => `'${x}'`).join(',');
const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
const CANDIDATS = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_RESERVE, 0) = 0 AND f.int_PRICE > 100 AND f.int_PAF > 0"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (f.int_T IS NULL OR f.int_T = '')"
  + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1";
const G = q('SELECT f.lg_GROSSISTE_ID' + CANDIDATS + ' AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY f.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1');
const G2 = q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' AND lg_GROSSISTE_ID <> '${G}' ORDER BY lg_GROSSISTE_ID LIMIT 1`);
const P = q(`SELECT f.lg_FAMILLE_ID${CANDIDATS} AND f.lg_GROSSISTE_ID = '${G}' ORDER BY f.lg_FAMILLE_ID LIMIT 2 OFFSET 3`).split('\n').filter(Boolean);
const LISTE = P.map((x) => `'${x}'`).join(',') || "''";
const QTE = [8, 12], RESERVE = [10, 7];
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];
const colonneBl = () => q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_suggestion_reserve' AND COLUMN_NAME = 'lg_BON_LIVRAISON_ID'") === '1';

function retirer() {
  exec(`DELETE FROM HMvtProduit WHERE pkey LIKE '${BL}-D%'; DELETE FROM MvtTransaction WHERE pkey IN ('${BL}', '${BL2}');`
    + `DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID`
    + ` AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON = '${REF}';`
    + `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON = '${REF}'; DELETE FROM t_lot WHERE str_REF_LIVRAISON = '${REF}';`
    + `DELETE FROM notification WHERE entity_ref IN ('${BL}', '${BL2}');`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${REF}%';`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN ('${BL}', '${BL2}'); DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${TOUS_BL});`
    + `DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID LIKE 'ZZE2E-P7-RP-${SUF}-%';`
    + `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN ('${ORD}', '${ORD2}'); DELETE FROM t_order WHERE lg_ORDER_ID IN ('${ORD}', '${ORD2}');`);
}
function remettre() {
  retirer();
  /* suggestions qui portent un produit du test, creees pendant le test, et la suggestion manuelle d'essai */
  const suggs = q(`SELECT IFNULL(GROUP_CONCAT(DISTINCT CONCAT("'", d.lg_SUGGESTION_RESERVE_ID, "'")), "''") FROM t_suggestion_reserve_detail d`
    + ` WHERE d.lg_FAMILLE_ID IN (${LISTE}) AND d.dt_CREATED >= '${debut}'`);
  exec(`DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}';`
    + ` DELETE s FROM t_suggestion_reserve s WHERE s.lg_SUGGESTION_RESERVE_ID IN (${suggs}) AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID);`
    + ` DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '${MANU}'; DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${MANU}';`
    + ` DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-P7-%';`);
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'zze2e_p7_t_famille'") === '1') {
    SAUVE.forEach((t) => {
      const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
      exec(`INSERT INTO ${t} SELECT * FROM zze2e_p7_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE zze2e_p7_${t};`);
    });
  }
  exec(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}';`);
}
function creer() {
  SAUVE.forEach((t) => exec(`DROP TABLE IF EXISTS zze2e_p7_${t}; CREATE TABLE zze2e_p7_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${LISTE});`));
  P.forEach((f, i) => exec(`UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_MINI_RAYON = 5, int_SEUIL_RESERVE = 20 WHERE lg_FAMILLE_ID = '${f}';`
    + ` UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 15, int_NUMBER = 15 WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1';`
    + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('ZZE2E-P7-${i}', '${f}', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', ${RESERVE[i]})`));
  const bon = (bl, ord, g, mht, tva, ttc, statut) => `INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${ord}', '${REF}', 2, '${g}', u.lg_USER_ID, 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` SELECT '${bl}', '${REF}', CURDATE() - INTERVAL ${statut === 'enable' ? 3 : 9} DAY, ${mht}, ${tva}, ${ttc}, '${ord}', '${statut}', NOW(), NOW(), u.lg_USER_ID FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`;
  /* leurre d'abord : meme numero, autre grossiste, deja clos */
  exec(bon(BL2, ORD2, G2, 99000, 1000, 100000, 'is_Closed') + bon(BL, ORD, G, 12345, 2222, 14567, 'enable')
    + P.map((f, i) => `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE,`
      + ` int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)`
      + ` SELECT '${BL}-D${i}', '${G}', f.lg_FAMILLE_ID, '${BL}', ${QTE[i]}, 0, 0, f.int_PRICE, f.int_PRICE, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable',`
      + ` NOW() + INTERVAL ${i} SECOND, NOW(), 0, 0, s.int_NUMBER_AVAILABLE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.lg_FAMILLE_ID = '${f}';`).join(''));
  /* suggestion manuelle d'essai (sans BL) : pas d'icone */
  exec(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, motif_id, lg_USER_CREATEUR_ID, lg_EMPLACEMENT_ID, dt_CREATED, dt_UPDATED)`
    + ` SELECT '${MANU}', 'SR-RES-ZZE2E${SUF}', 'RESERVE', 'MANUELLE', 'A_TRAITER', 'ZZE2E', (SELECT id FROM motif_suggestion_reserve ORDER BY id LIMIT 1), u.lg_USER_ID, '1', NOW(), NOW() FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + ` INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE, str_ETAT, dt_CREATED)`
    + ` VALUES ('${MANU}-D', '${MANU}', '${P[0]}', 1, 1, 0, 'PROPOSEE', NOW())`);
}
const montant = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

(async () => {
  ok('Précondition : 2 produits d\'un même grossiste et un second grossiste', P.length === 2 && !!G2, P.length + ' ' + G + ' ' + G2);
  if (P.length !== 2 || !G2) { process.exit(1); }
  let b = null;
  try {
    /* contre-verification de Codex : la preparation est dans le try, le nettoyage passe meme si elle echoue */
    droits.forEach((d) => d.accorder());
    creer();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* ---- 1. entree en stock par l'ecran ---- */
    const lib = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'bonlivraisonmanager', true); return [n.parentNode.get('text'), n.get('text')]; });
    await ouvrirMenu(p, lib[0], lib[1]);
    await p.waitForFunction((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', bl) >= 0; }, BL, { timeout: 120000 });
    const icone = await p.evaluate((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], v = g.getView();
      const n = v.getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', bl)); n.scrollIntoView();
      const img = n.querySelector('img.x-action-col-0'); img.id = img.id || 'e2e-detail-bl'; return img.id; }, BL);
    await p.click('#' + icone);
    await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true), null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    await cliquer(p, '#btn_enterstock');
    if (await attendreMessage(p, 'UNITÉS GRATUITES', 8000)) { await repondre(p, 'yes'); }
    if (!await attendreMessage(p, "Confirmer l'entrée en stock", 20000)) { throw new Error('confirmation absente'); }
    await repondre(p, 'yes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0
      || Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /impression des entrées/.test(m.el.dom.textContent)), null, { timeout: 120000 }).catch(() => {});
    if (await p.evaluate(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0)) {
      await p.waitForFunction(() => /vc-tableau|vc-vide/.test(Ext.ComponentQuery.query('avoirsbonfenetre')[0].getEl().dom.innerHTML), null, { timeout: 60000 });
      await p.click('.vc-pied [data-action=fermer]');
    }
    if (await attendreMessage(p, 'impression des entrées', 60000)) { await repondre(p, 'no'); }
    if (await attendreMessage(p, 'imprimer les étiquettes', 20000)) { await repondre(p, 'no'); }
    await p.waitForTimeout(2000);
    ok('1. BL clôturé par l\'entrée en stock', q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === 'is_Closed');
    const sugg = q(`SELECT CONCAT_WS('|', s.lg_SUGGESTION_RESERVE_ID, s.str_REF, s.str_CATEGORIE, s.str_ORIGINE, DATE_FORMAT(s.dt_CREATED, '%d/%m/%Y %H:%i'),`
      + ` (SELECT COUNT(*) FROM t_suggestion_reserve_detail d WHERE d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID),`
      /* plan du 20/12, point 1 : la suggestion est creee par le compte systeme ; l'operateur de la bulle est celui que
         l'entree en stock pose sur le BL */
      + ` (SELECT TRIM(CONCAT(IFNULL(u.str_FIRST_NAME, ''), ' ', IFNULL(u.str_LAST_NAME, ''))) FROM t_bon_livraison bl JOIN t_user u ON u.lg_USER_ID = bl.lg_USER_ID WHERE bl.lg_BON_LIVRAISON_ID = '${BL}'),`
      + ` IFNULL(s.lg_USER_CREATEUR_ID, '-'), s.lg_EMPLACEMENT_ID) FROM t_suggestion_reserve s`
      + ` WHERE s.dt_CREATED >= '${debut}' AND s.str_COMMENTAIRE LIKE '%du BL ${REF}'`).split('\n').filter(Boolean);
    const S = (sugg[0] || '').split('|');
    ok('1. Une seule suggestion automatique « Rayon → réserve » créée par l\'entrée, avec les 2 produits', sugg.length === 1 && S[2] === 'RESERVE' && S[3] === 'AUTOMATIQUE' && S[5] === '2', sugg.join(' / '));
    ok('1. Plan du 20/12, point 1 : la suggestion du BL est créée par le compte système (00), emplacement de l\'entrée (1) ; opérateur du BL = utilisateur de l\'entrée',
      S[7] === '00' && S[8] === '1' && S[6] === q(`SELECT TRIM(CONCAT(IFNULL(str_FIRST_NAME, ''), ' ', IFNULL(str_LAST_NAME, ''))) FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`), S.slice(6).join('|'));
    ok('1. En base : la suggestion est rattachée à ce BL (pas au leurre de même numéro)', colonneBl()
      && q(`SELECT IFNULL(lg_BON_LIVRAISON_ID, '') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${S[0]}'`) === BL, colonneBl() ? 'colonne présente' : 'colonne absente');

    /* ---- 2. liste des suggestions, survol de l'icone ---- */
    const restant = await p.evaluate(() => Ext.ComponentQuery.query('window{isVisible()}').map((w) => w.xtype + ':' + (w.title || '') + ':' + String(w.el.dom.textContent).slice(0, 80)));
    if (restant.length) { console.log('fenetres encore ouvertes : ' + JSON.stringify(restant)); }
    /* la fenetre « Detail livraison » se ferme par son bouton, comme l'utilisateur */
    await p.evaluate(() => Ext.ComponentQuery.query('window{isVisible()}').forEach((w) => w.close()));
    await p.waitForTimeout(500);
    const libR = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
      if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
    const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
    await ouvrirMenu(p, texte(libR[0]), texte(libR[1]));
    await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
    await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: S[1] }).first();
    const info = ligne.locator('.sugg-bl-info');
    ok('2. Une icône d\'information suit la référence de la suggestion', await info.count() === 1
      && await ligne.evaluate((tr, ref) => { const td = Array.from(tr.querySelectorAll('td')).find((c) => c.textContent.indexOf(ref) >= 0); const i = td && td.querySelector('.sugg-bl-info');
        return !!i && td.textContent.trim().indexOf(ref) === 0; }, S[1]), await info.count());
    const attendu = {
      entree: S[4], numero: REF, grossiste: q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`),
      dateBl: q(`SELECT DATE_FORMAT(dt_DATE_LIVRAISON, '%d/%m/%Y') FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`),
      ht: montant(12345), tva: montant(2222), ttc: montant(14567), operateur: S[6] };
    const bulle = async () => p.evaluate(() => Array.from(document.querySelectorAll('.x-tip')).filter((t) => t.offsetParent !== null && t.getBoundingClientRect().height > 0)
      .map((t) => t.innerText.replace(/\s+/g, ' ').trim()).join(' | '));
    const controlerBulle = (t, etape) => {
      const manque = Object.entries(attendu).filter(([, v]) => t.indexOf(v) < 0).map(([k, v]) => k + '=' + v);
      ok(`${etape} : date d'entrée et heure, n° de BL, grossiste, date du BL, HT, TVA, TTC, opérateur = base`, manque.length === 0 && /entr/i.test(t), manque.join(', ') + ' / ' + t);
      ok(`${etape} : les montants du leurre (même numéro, autre grossiste) n'apparaissent pas`, t.indexOf(montant(99000)) < 0 && t.indexOf(montant(100000)) < 0, t);
      /* chaque libelle suivi de SA valeur (une inversion HT / TVA serait vue) */
      const paires = [['Entrée en stock le', attendu.entree], ['N° de BL', attendu.numero], ['Grossiste', attendu.grossiste], ['Date du BL', attendu.dateBl],
        ['Montant HT', attendu.ht], ['TVA', attendu.tva], ['Montant TTC', attendu.ttc], ['Opérateur', attendu.operateur]]
        .filter(([l, v]) => t.indexOf(l + ' ' + v) < 0).map(([l, v]) => l + ' ' + v);
      ok(`${etape} : chaque libellé est suivi de sa propre valeur`, paires.length === 0, paires.join(', '));
    };
    if (await info.count()) {
      await info.hover();
      await p.waitForTimeout(1500);
      controlerBulle(await bulle(), '2. Survol');
      /* ---- 3. clic ---- */
      await info.click();
      await p.mouse.move(5, 5);
      await p.waitForTimeout(1500);
      controlerBulle(await bulle(), '3. Clic puis souris éloignée : la bulle reste');
      await p.keyboard.press('Escape');
      await p.waitForTimeout(600);
      ok('3. Échap ferme la bulle', !(await bulle()).includes(REF), await bulle());
      const grilleId = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getId());
      const rouvrir = async () => { await info.click(); await p.mouse.move(5, 5); await p.waitForTimeout(900); return (await bulle()).includes('BL de la suggestion'); };
      /* croix de la bulle */
      const ouverte1 = await rouvrir();
      await p.locator('.x-tip .x-tool-close').filter({ visible: true }).first().click();
      await p.waitForTimeout(600);
      ok('3. La croix ferme la bulle', ouverte1 && !(await bulle()).includes(REF), ouverte1 + ' / ' + await bulle());
      /* rechargement de la liste par « Rechercher » */
      const ouverte2 = await rouvrir();
      await p.locator('#' + grilleId + ' .x-btn').filter({ visible: true, hasText: /^\s*Rechercher\s*$/ }).first().click();
      await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading(), grilleId, { timeout: 60000 });
      await p.waitForTimeout(800);
      ok('3. Rechercher (liste rechargée) ferme la bulle', ouverte2 && !(await bulle()).includes(REF), ouverte2 + ' / ' + await bulle());
      /* changement d'onglet */
      const ouverte3 = await rouvrir();
      await p.locator('#reservemanagerID .x-tab').filter({ visible: true }).filter({ hasNotText: 'SUGGESTIONS' }).first().click();
      await p.waitForTimeout(800);
      ok('3. Changer d\'onglet ferme la bulle', ouverte3 && !(await bulle()).includes(REF), ouverte3 + ' / ' + await bulle());
      await p.locator('#reservemanagerID .x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
      await p.waitForFunction((g) => Ext.getCmp(g).isVisible(true) && !Ext.getCmp(g).getStore().isLoading(), grilleId, { timeout: 60000 });
      await p.waitForTimeout(800);
      /* double-clic sur l'icone : bulle, mais la suggestion ne s'ouvre pas */
      const fenetres = () => p.evaluate(() => Ext.ComponentQuery.query('window{isVisible()}').length);
      const avantF = await fenetres();
      await info.dblclick();
      await p.waitForTimeout(1500);
      ok('3. Double-clic sur l\'icône : la suggestion ne s\'ouvre pas', await fenetres() === avantF, avantF + ' -> ' + await fenetres());
      await p.keyboard.press('Escape');
      await p.waitForTimeout(400);
    } else {
      ok('2. Survol de l\'icône', false, 'icône absente');
      ok('3. Clic sur l\'icône', false, 'icône absente');
    }
    /* ---- 4. suggestion sans BL ; reference la plus longue (ancien format, 20 caracteres) avec l'icone ---- */
    if (colonneBl()) {
      exec(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, lg_EMPLACEMENT_ID, lg_BON_LIVRAISON_ID, lg_USER_CREATEUR_ID, dt_CREATED, dt_UPDATED)`
        + ` SELECT 'ZZE2E-P7-RP-${SUF}-L', 'SR-RES-261215-235959', 'RESERVE', 'AUTOMATIQUE', 'A_TRAITER', 'ZZE2E', '1', '${BL}', u.lg_USER_ID, NOW(), NOW() FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}'`);
      await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load());
      await p.waitForFunction(() => !Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(800);
      const longue = p.locator('.x-grid-row').filter({ visible: true, hasText: 'SR-RES-261215-235959' }).first();
      ok('4. Référence la plus longue : l\'icône suit la référence', await longue.locator('.sugg-bl-info').count() === 1);
      for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
        await p.setViewportSize({ width: w, height: h });
        await p.waitForTimeout(700);
        const m = await longue.evaluate((tr) => { const i = tr.querySelector('.sugg-bl-info'), inner = i && i.closest('.x-grid-cell-inner');
          if (!i) { return null; } const a = i.getBoundingClientRect(), c = inner.getBoundingClientRect();
          return { icone: [Math.round(a.left), Math.round(a.right), Math.round(a.top), Math.round(a.bottom)], cellule: [Math.round(c.left), Math.round(c.right), Math.round(c.top), Math.round(c.bottom)],
            coupe: inner.scrollWidth > inner.clientWidth + 1, lignes: Math.round(c.height) }; });
        ok(`[${w}x${h}] 4. Référence la plus longue et son icône : entières dans la cellule, rien de coupé`, !!m && !m.coupe && m.icone[1] <= m.cellule[1] + 1
          && m.icone[0] >= m.cellule[0] && m.icone[3] <= m.cellule[3] + 1, JSON.stringify(m));
      }
      await p.setViewportSize({ width: 1366, height: 768 });
    }
    const manu = p.locator('.x-grid-row').filter({ visible: true, hasText: 'SR-RES-ZZE2E' + SUF }).first();
    ok('4. Une suggestion manuelle (sans BL) n\'a pas d\'icône', await manu.count() === 1 && await manu.locator('.sugg-bl-info').count() === 0, await manu.count());
    const PRE = 'défaut préexistant, colonne non modifiée';
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: '#reservemanagerID', grille: '#reservemanagerID reservesuggestionsgrid', libelle: '4. Liste des suggestions réserve',
      zones: { corpsMin: 25 }, connus: [{ re: 'ongletSuggestions : titre de colonne coupe « Produits »', pourquoi: PRE + ' (« PRODUIT[S] » tronqué)' }] });
    /* ---- 5. bilan ---- */
    ok('5. Bilan : suggestions créées pendant le test = celle du BL et la manuelle d\'essai', q(`SELECT COUNT(*) FROM t_suggestion_reserve WHERE dt_CREATED >= '${debut}' AND lg_EMPLACEMENT_ID = '1'`
      + ` AND (str_COMMENTAIRE LIKE '%du BL ${REF}' OR lg_SUGGESTION_RESERVE_ID = '${MANU}' OR lg_SUGGESTION_RESERVE_ID IN (SELECT lg_SUGGESTION_RESERVE_ID FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE})))`) === '2');
    ok('5. Aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));
    /* ---- 6. reprise de la migration, rejouee sur trois anciennes suggestions sans BL ---- */
    const sql = require('fs').readFileSync(require('path').join(__dirname, '../../../main/resources/db/migration/V8.6.9__suggestion_reserve_bon_livraison.sql'), 'utf8')
      .split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
    const reprise = sql.slice(sql.indexOf('UPDATE t_suggestion_reserve s'));
    /* contre-verification de Codex : la reprise rejouee ne touche que les suggestions du test */
    const repriseTest = reprise.trim().replace(/;\s*$/, '') + ` AND s.lg_SUGGESTION_RESERVE_ID LIKE 'ZZE2E-P7-RP-${SUF}-%';`;
    const blEssai = (id, ref, statut) => `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
      + ` SELECT '${id}', '${ref}', CURDATE(), 1, 0, 1, '${ORD}', '${statut}', NOW(), NOW(), u.lg_USER_ID FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`;
    exec(blEssai(BL3, REF3, 'is_Closed') + blEssai(BL4, REF4, 'delete') + blEssai(BL4B, REF4, 'is_Closed') + blEssai(BL5, ' ' + REF5, 'is_Closed')
      + [['1', 'AUTOMATIQUE', REF3], ['2', 'AUTOMATIQUE', REF], ['3', 'MANUELLE', REF3], ['4', 'AUTOMATIQUE', REF4], ['5', 'AUTOMATIQUE', REF5]].map(([n, o, r]) => `INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE,`
        + ` str_ORIGINE, str_STATUT, str_COMMENTAIRE, lg_EMPLACEMENT_ID, dt_CREATED, dt_UPDATED) VALUES ('ZZE2E-P7-RP-${SUF}-${n}', 'SR-ZZ${n}${SUF}', 'RESERVE', '${o}', 'TRAITEE',`
        /* « é » ecrit par son code UTF-8 : la ligne de commande Windows du client mariadb ne le transmet pas tel quel */
        + ` CONCAT('Entr', CONVERT(0xC3A9 USING utf8mb4), 'e en stock du BL ${r}'), '1', NOW(), NOW());`).join('') + repriseTest);
    const lien = (n) => q(`SELECT IFNULL(lg_BON_LIVRAISON_ID, '') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = 'ZZE2E-P7-RP-${SUF}-${n}'`);
    ok('6. Reprise : un seul BL clos au numéro → rattachée à ce BL', lien('1') === BL3, lien('1'));
    ok('6. Reprise : numéro porté par deux BL clos (BL et leurre) → sans BL, pas d\'icône trompeuse', lien('2') === '', lien('2'));
    ok('6. Reprise : suggestion manuelle → sans BL', lien('3') === '', lien('3'));
    ok('6. Reprise : BL annulé puis ressaisi au même numéro → sans BL (pas le BL ressaisi)', lien('4') === '', lien('4'));
    ok('6. Reprise : numéro du BL précédé d\'un espace → rattachée à ce BL', lien('5') === BL5, lien('5'));
    ok('6. Reprise rejouée : la suggestion du test garde son BL', q(`SELECT lg_BON_LIVRAISON_ID FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${S[0]}'`) === BL);
  } catch (e) {
    ok('Le test va jusqu\'au bout', false, String(e && e.stack).slice(0, 600));
  } finally {
    if (b) { await b.close(); }
    remettre();
    droits.forEach((d) => d.reprendre());
    ok('Nettoyage : BL, suggestions et produits d\'essai retirés ou remis', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN ('${BL}', '${BL2}')`) === '0'
      && q(`SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}'`) === '0'
      && q(`SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-P7-%'`) === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
