/* VALIDATEUR DE PRODUCTION : MALICES ET ERREURS DE SAISIE SUR LE STOCK, par les vrais ecrans (clics et frappes).
 *
 * A. « Ajustement » (liste des ajustements, bouton d'ajustement du rayon) : trois produits au stock fixe a 10, sans
 *    lot ; une ligne valable (PC −3), puis sur la meme ligne 0 et des lettres, puis PA −999999 (absurde) et PB −15
 *    (sortie plus grande que le stock), puis double clic sur « Clôturer ».
 *    Attendu : 0 et lettres sans effet et refus annonce ; −999999 et −15 refuses (a l'ajout ou a la cloture, avec un
 *    message), stock jamais negatif ; une seule application de la cloture ; BILAN exact : PC 10 → 7, un seul
 *    mouvement 07 (−3, 10 → 7) ; PA et PB : stock et mouvements inchanges.
 * B. « Retours fournisseurs » : BL d'essai entre en stock (deux lignes de 6 recues) ; PR au stock 3, PS au stock 20.
 *    PR ×5 (plus que le stock, moins que le BL) et PS ×8 (plus que le BL) : refus annonces, aucun retour ecrit,
 *    stock et mouvements inchanges.
 * C. « Saisie des périmés » : PP au stock 10, 12 perimes saisis : refus annonce, aucune ligne de saisie, stock et
 *    mouvements inchanges.
 * Base de travail seulement (copie). Tout ce que le test pose ou provoque est retire a la fin, meme en cas d'erreur :
 * ajustements marques par leur commentaire ZZRUDE-AJ, BL et commandes ZZRUDE-, stocks remis, mouvements, journal,
 * notifications et suggestions des produits du test ecrits depuis le debut.
 * Lancement seul : node src/test/e2e/validateur/test-rudes-stock.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const M = 'ZZRUDE-';
const COMMENTAIRE = 'ZZRUDE-AJ';
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const liste = (a) => (a.length ? a.map((x) => `'${x}'`).join(',') : "'-'");

/* produits du test : une seule ligne de stock (officine), CIP unique, aucun lot en stock, aucune saisie de perimes
   en attente, aucun deconditionnement ; deja choisis exclus */
const choisis = [];
function produit(rang, filtre) {
  const l = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME) FROM t_famille f"
    + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
    + " WHERE f.str_STATUT = 'enable' AND f.int_PRICE > 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0"
    + " AND LENGTH(f.str_NAME) >= 6 AND f.int_CIP REGEXP '^[0-9]{7,13}$'"
    + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) = 1"
    + " AND (SELECT COUNT(*) FROM t_famille y WHERE y.int_CIP = f.int_CIP) = 1"
    + " AND (SELECT COUNT(*) FROM t_famille z WHERE z.str_NAME = f.str_NAME) = 1"
    + " AND NOT EXISTS (SELECT 1 FROM t_lot l WHERE l.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND l.current_stock > 0)"
    + " AND NOT EXISTS (SELECT 1 FROM t_warehouse w WHERE w.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND w.str_STATUT = 'pending')"
    + ` AND f.lg_FAMILLE_ID NOT IN (${liste(choisis)}) ${filtre || ''} ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET ${rang}`).split('|');
  const p = { id: l[0], cip: l[1], nom: l[2] };
  choisis.push(p.id);
  p.origine = q(`SELECT CONCAT_WS('|', int_NUMBER_AVAILABLE, int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${p.id}' AND lg_EMPLACEMENT_ID = '1'`).split('|');
  return p;
}
const PA = produit(41), PB = produit(42), PC = produit(43);
const PR = produit(17, 'AND f.int_PAF > 0 AND f.lg_GROSSISTE_ID IS NOT NULL'), PS = produit(18, 'AND f.int_PAF > 0 AND f.lg_GROSSISTE_ID IS NOT NULL');
const PP = produit(47);
/* PD : retrait accepte a la saisie, puis le stock baisse avant la cloture (vente d'un autre poste) ; retour Codex du 06/12 */
const PD = produit(44);
/* PE : quantite saisie avec son signe, « +2 » (retour Codex du 06/12 : refusee a tort par le controle de l'ecran) */
const PE = produit(45);
const TOUS = [PA, PB, PC, PR, PS, PP, PD, PE];
const G1 = q(`SELECT lg_GROSSISTE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${PR.id}'`);
const REF_BL = 'ZZRUDE' + String(Date.now()).slice(-5);
const BL = M + 'BL', CMD = M + 'CMD';

const stock = (p) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${p.id}' AND lg_EMPLACEMENT_ID = '1'`));
const poserStock = (p, n) => exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${n}, int_NUMBER = ${n} WHERE lg_FAMILLE_ID = '${p.id}' AND lg_EMPLACEMENT_ID = '1'`);
/* mouvements d'un produit depuis le debut : type/quantite/avant/apres */
const mvts = (p) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', typeMvt, qteMvt, qteDebut, qteFinale) ORDER BY createdAt SEPARATOR ' ; '), 'aucun')`
  + ` FROM hmvtproduit WHERE lg_FAMILLE_ID = '${p.id}' AND createdAt >= '${DEBUT}'`);
const ajustements = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_AJUSTEMENT_ID, "'")), "'-'") FROM t_ajustement WHERE str_COMMENTAIRE = '${COMMENTAIRE}'`
  + ` OR lg_AJUSTEMENT_ID IN (SELECT lg_AJUSTEMENT_ID FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${liste(TOUS.map((x) => x.id))}) AND dt_CREATED >= '${DEBUT}')`
  + ` OR (lg_USER_ID = '${ADMIN}' AND dt_CREATED >= '${DEBUT}')`);
const lignesAj = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', lg_FAMILLE_ID, IFNULL(int_NUMBER, 'NULL'), str_STATUT) ORDER BY lg_FAMILLE_ID SEPARATOR ' ; '), 'aucune')`
  + ` FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID IN (${ajustements()})`);
const retours = () => q(`SELECT COUNT(*) FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID = '${BL}'`
  + ` OR lg_RETOUR_FRS_ID IN (SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur_detail WHERE lg_FAMILLE_ID IN ('${PR.id}', '${PS.id}') AND dt_CREATED >= '${DEBUT}')`);
const saisiesPerimes = () => q(`SELECT COUNT(*) FROM t_warehouse WHERE lg_FAMILLE_ID = '${PP.id}' AND dt_CREATED >= '${DEBUT}'`);

function retirer() {
  const aj = ajustements();
  const det = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_AJUSTEMENTDETAIL_ID, "'")), "'-'") FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID IN (${aj})`);
  const rets = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_RETOUR_FRS_ID, "'")), "'-'") FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID = '${BL}'`
    + ` OR lg_RETOUR_FRS_ID IN (SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur_detail WHERE lg_FAMILLE_ID IN ('${PR.id}', '${PS.id}') AND dt_CREATED >= '${DEBUT}')`);
  const wh = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_WAREHOUSE_ID, "'")), "'-'") FROM t_warehouse WHERE lg_FAMILLE_ID = '${PP.id}' AND dt_CREATED >= '${DEBUT}'`);
  const ids = liste(TOUS.map((x) => x.id));
  const cips = liste(TOUS.map((x) => x.cip));
  exec(`DELETE FROM hmvtproduit WHERE pkey IN (${det}) OR pkey IN (${wh}) OR (lg_FAMILLE_ID IN (${ids}) AND createdAt >= '${DEBUT}');`
    + `DELETE FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID IN (${aj}); DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (${aj});`
    + `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${rets}); DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${rets});`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}';`
    + `DELETE FROM t_order WHERE lg_ORDER_ID = '${CMD}';`
    + `DELETE FROM t_warehouse WHERE lg_WAREHOUSE_ID IN (${wh});`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ADMIN}' AND (str_TYPE_LOG IN (${cips}) OR str_DESCRIPTION LIKE '%${COMMENTAIRE}%');`
    + `DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE created_at >= '${DEBUT}' AND (entity_ref IN (${aj}) OR entity_ref IN (${ids}) OR entity_ref IN (${rets})));`
    + `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND (entity_ref IN (${aj}) OR entity_ref IN (${ids}) OR entity_ref IN (${rets}));`
    + `DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (${ids}) AND dt_CREATED >= '${DEBUT}';`
    + `DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${ids}) AND dt_CREATED >= '${DEBUT}';`);
  for (const p of TOUS) { exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${p.origine[0]}, int_NUMBER = ${p.origine[1]} WHERE lg_FAMILLE_ID = '${p.id}' AND lg_EMPLACEMENT_ID = '1'`); }
}
let nettoye = false;
process.on('exit', () => { if (!nettoye) { try { retirer(); } catch (e) { /* rien */ } } });

/* BL entre en stock, deux lignes de 6 recues (PR, PS) */
function poserBl() {
  const ligne = (p, i) => {
    const [paf, prix, zone] = q(`SELECT CONCAT_WS('|', int_PAF, int_PRICE, IFNULL(lg_ZONE_GEO_ID, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${p.id}'`).split('|');
    return `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT)`
      + ` VALUES ('${BL}-D${i}', '${G1}', '${p.id}', '${BL}', 6, 0, 6, ${prix}, ${prix}, ${paf}, ${paf}, ${zone ? `'${zone}'` : 'NULL'}, 'is_Closed', NOW() - INTERVAL 2 HOUR, NOW() - INTERVAL 2 HOUR, 0);`;
  };
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` VALUES ('${CMD}', '${CMD}', 2, '${G1}', '${ADMIN}', 'is_Closed', NOW() - INTERVAL 2 HOUR, NOW() - INTERVAL 2 HOUR, 0, 0, 0);`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${BL}', '${REF_BL}', NOW() - INTERVAL 2 HOUR, 0, 0, 0, '${CMD}', 'is_Closed', NOW() - INTERVAL 2 HOUR, NOW() - INTERVAL 2 HOUR, '${ADMIN}');`
    + ligne(PR, 1) + ligne(PS, 2));
}

(async () => {
  retirer();
  ok('Précondition : huit produits distincts sans lot ni saisie en cours, un grossiste', TOUS.every((p) => p.id && p.cip) && new Set(TOUS.map((p) => p.id)).size === TOUS.length && !!G1,
    TOUS.map((p) => p.cip).join(' '));
  [PA, PB, PC, PP, PD, PE].forEach((p) => poserStock(p, 10));
  poserStock(PR, 3);
  poserStock(PS, 20);
  poserBl();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
    const p = await ctx.newPage();
    ctx.on('page', (pop) => { if (pop !== p) { pop.close().catch(() => {}); } });
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }
    const id = (sel) => p.evaluate((s) => { const c = Ext.ComponentQuery.query(s).filter((x) => x.isVisible(true))[0]; return c ? c.id : null; }, sel);
    /* texte des messages et bandeaux affiches (hors « patienter ») */
    const messages = () => p.evaluate(() => {
      const m = Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible()).map((x) => x.el.dom.innerText).filter((t) => !/patienter/i.test(t));
      const t = Array.from(document.querySelectorAll('.prestige-toast, .vente-toast, [class*=toast]')).filter((x) => x.offsetParent !== null).map((x) => x.innerText);
      return m.concat(t).join(' | ').replace(/\s+/g, ' ').trim();
    });
    const fermerMessages = async () => {
      for (let i = 0; i < 3; i++) {
        const fait = await p.evaluate(() => { const box = Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible())[0]; if (!box) { return false; }
          const bt = ['ok', 'no', 'cancel'].map((k) => box.down('button[itemId=' + k + ']')).find((x) => x && x.isVisible()); if (bt) { bt.btnEl.dom.click(); } return !!bt; });
        if (!fait) { break; }
        await p.waitForTimeout(400);
      }
    };
    const sansAttente = () => p.waitForFunction(() => !Ext.ComponentQuery.query('messagebox').some((x) => x.isVisible() && /patienter/i.test(x.el.dom.innerText)), null, { timeout: 60000 });

    /* ======================= A. AJUSTEMENT ======================= */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('ajustementmanager', '', '', ''));
    await p.waitForFunction(() => Ext.ComponentQuery.query('ajustementgestion #addBtnRayon').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.locator('#' + await id('ajustementgestion #addBtnRayon')).click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('doajustementmanager #produit').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const motif = await id('doajustementmanager #typeAjustement');
    if (motif) {
      await p.locator('#' + motif + ' .x-form-trigger').first().click();
      await p.locator('.x-boundlist:visible .x-boundlist-item').first().click();
      await p.waitForTimeout(300);
    }
    const commentaire = await id('doajustementmanager #commentaire');
    if (commentaire) { await p.locator('#' + commentaire + '-inputEl').fill(COMMENTAIRE); }
    const produitCmp = await id('doajustementmanager #produit');
    const qty = await id('doajustementmanager #qtyField');
    /* produit par son code choisi dans la liste, quantite tapee, Entree ; rend la reponse (null : rien n'est parti) */
    const ligne = async (P, texte) => {
      await p.locator('#' + produitCmp + '-inputEl').click();
      await p.keyboard.press('Control+A');
      await p.locator('#' + produitCmp + '-inputEl').pressSequentially(P.cip, { delay: 30 });
      await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: P.cip }).first().click({ timeout: 30000 });
      await p.waitForTimeout(900);
      await p.locator('#' + qty + '-inputEl').click();
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(texte), { delay: 40 });
      const rep = p.waitForResponse((r) => /ajustement\/(creeation|add\/item)/.test(r.url()), { timeout: 6000 }).catch(() => null);
      await p.locator('#' + qty + '-inputEl').press('Enter');
      const r = await rep;
      const corps = r ? await r.json().catch(() => ({ http: r.status() })) : null;
      await sansAttente();
      await p.waitForTimeout(900);
      const msg = await messages();
      await fermerMessages();
      return { corps, msg };
    };
    const stocks0 = { a: stock(PA), b: stock(PB), c: stock(PC) };
    const l1 = await ligne(PC, -3);
    ok('A1. Ligne valable PC −3 (stock 10) ajoutée', l1.corps && l1.corps.success === true && lignesAj() === `${PC.id}/-3/is_Process`, JSON.stringify(l1.corps) + ' ; ' + lignesAj());

    const avant0 = lignesAj();
    const l0 = await ligne(PC, 0);
    ok('A2. Quantité 0 sur PC : aucun effet en base (ligne PC −3 inchangée, aucune autre ligne)', lignesAj() === avant0,
      'requête ' + (l0.corps ? JSON.stringify(l0.corps).slice(0, 120) : 'aucune') + ' ; ' + lignesAj());
    ok('A3. Quantité 0 : refus annoncé à l\'écran (message)', !!l0.msg, 'message « ' + l0.msg + ' » ; requête ' + (l0.corps ? JSON.stringify(l0.corps).slice(0, 120) : 'aucune'));

    const lx = await ligne(PC, 'abc');
    ok('A4. Lettres « abc » sur PC : aucun effet en base', lignesAj() === avant0,
      'requête ' + (lx.corps ? JSON.stringify(lx.corps).slice(0, 120) : 'aucune') + ' ; ' + lignesAj());
    ok('A5. Lettres « abc » : refus annoncé à l\'écran (message)', !!lx.msg, 'message « ' + lx.msg + ' » ; requête ' + (lx.corps ? JSON.stringify(lx.corps).slice(0, 120) : 'aucune'));

    const la = await ligne(PA, -999999);
    const lb = await ligne(PB, -15);
    const refuseAjout = (l, P) => !(lignesAj().includes(P.id + '/'));
    const ajoutA = refuseAjout(la, PA), ajoutB = refuseAjout(lb, PB);
    console.log('       (ajout PA −999999 : ' + (ajoutA ? 'refusé' : 'accepté') + ' ' + JSON.stringify(la.corps).slice(0, 100) + ' « ' + la.msg + ' » ;'
      + ' ajout PB −15 : ' + (ajoutB ? 'refusé' : 'accepté') + ' ' + JSON.stringify(lb.corps).slice(0, 100) + ' « ' + lb.msg + ' »)');
    const le = await ligne(PE, '+2');
    ok('A5b. « +2 » sur PE : quantité acceptée (ligne PE +2)', lignesAj().includes(PE.id + '/2/'), 'message « ' + le.msg + ' » ; ' + lignesAj());
    const ld = await ligne(PD, -8);
    ok('A6b. PD −8 (stock 10) : ligne acceptée à la saisie', lignesAj().includes(PD.id + '/-8/'), JSON.stringify(ld.corps).slice(0, 120) + ' ; ' + lignesAj());
    ok('A6. Stock inchangé avant la clôture', stock(PA) === 10 && stock(PB) === 10 && stock(PC) === 10, [stock(PA), stock(PB), stock(PC)].join('/'));

    /* entre la saisie et la cloture, un autre poste vend 5 boites de PD : le stock passe de 10 a 5 */
    poserStock(PD, 5);
    /* cloture : DOUBLE CLIC sur « Clôturer » ; on compte les PUT envoyes */
    let puts = 0;
    const compteur = (r) => { if (r.method() === 'PUT' && /api\/v1\/ajustement\/[^/]+$/.test(r.url())) { puts++; } };
    p.on('request', compteur);
    const rep2 = p.waitForResponse((r) => r.request().method() === 'PUT' && /api\/v1\/ajustement\/[^/]+$/.test(r.url()), { timeout: 60000 });
    await p.locator('#' + await id('doajustementmanager #btnCloture')).dblclick();
    const r2 = await (await rep2).json().catch(() => ({}));
    await sansAttente();
    await p.waitForTimeout(2500);
    const msgCloture = await messages();
    await fermerMessages();
    await p.waitForTimeout(1500);
    p.off('request', compteur);
    ok('A7. Double clic sur « Clôturer » : une seule clôture envoyée (ou la seconde refusée), clôture acceptée',
      r2.success === true && (puts === 1 || puts === 2), 'PUT envoyés ' + puts + ' ; ' + JSON.stringify(r2).slice(0, 200));
    const sA = stock(PA), sB = stock(PB), sC = stock(PC);
    ok('A8. PA −999999 (stock 10) : stock jamais négatif', sA >= 0, 'stock PA ' + stocks0.a + ' → ' + sA);
    ok('A9. PB −15 (stock 10) : stock jamais négatif', sB >= 0, 'stock PB ' + stocks0.b + ' → ' + sB);
    ok('A10. PA et PB refusés clairement (message à l\'ajout ou à la clôture)', (ajoutA && !!la.msg || /ligne|stock|insuffisant/i.test(msgCloture))
      && (ajoutB && !!lb.msg || /ligne|stock|insuffisant/i.test(msgCloture)), 'ajout PA « ' + la.msg + ' » ; ajout PB « ' + lb.msg + ' » ; clôture « ' + msgCloture + ' »');
    const sD = stock(PD);
    ok('A10b. PD −8 saisi sur un stock de 10 tombé à 5 avant la clôture : stock jamais négatif, ligne refusée et nommée, aucun mouvement',
      sD === 5 && mvts(PD) === 'aucun' && msgCloture.includes(PD.cip), 'stock PD 10 → 5 → ' + sD + ' ; ' + mvts(PD) + ' ; clôture « ' + msgCloture + ' »');
    ok('A10c. BILAN PE : stock 10 → 12, un seul mouvement de +2', stock(PE) === 12 && mvts(PE).endsWith('/2/10/12') && !mvts(PE).includes(';'), 'stock PE ' + stock(PE) + ' ; ' + mvts(PE));
    ok('A11. BILAN PC : stock 10 → 7 (une seule application)', sC === 7, 'stock PC ' + stocks0.c + ' → ' + sC);
    ok('A12. BILAN PC : un seul mouvement 07, −3, 10 → 7', mvts(PC) === '07/-3/10/7', mvts(PC));
    ok('A13. BILAN PA / PB : aucun mouvement de stock', mvts(PA) === 'aucun' && mvts(PB) === 'aucun', 'PA ' + mvts(PA) + ' ; PB ' + mvts(PB));
    ok('A14. Un seul ajustement écrit pour l\'écran', q(`SELECT COUNT(*) FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (${ajustements()})`) === '1',
      q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', str_STATUT, IFNULL(str_COMMENTAIRE, '')) SEPARATOR ' ; '), '') FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (${ajustements()})`));

    /* ======================= B. RETOUR FOURNISSEUR ======================= */
    const fleche = async (cid) => { const t = await p.evaluate((x) => Ext.getCmp(x).getEl().down('.x-form-trigger').id, cid); await p.locator('#' + t).click(); };
    const nouveauRetour = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('retourfrsmanager', 'Retours fournisseurs', ''));
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      await p.waitForTimeout(800);
      await p.getByText('NOUVEAU RETOUR', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('lg_BON_LIVRAISON_ID') && Ext.getCmp('lg_BON_LIVRAISON_ID').isVisible(true), null, { timeout: 30000 });
      await p.waitForTimeout(800);
      await p.locator('#lg_BON_LIVRAISON_ID-inputEl').click();
      await p.keyboard.type(REF_BL, { delay: 40 });
      await p.waitForFunction(() => { const s = Ext.getCmp('lg_BON_LIVRAISON_ID').getStore(); return !s.isLoading() && s.getCount() >= 1; }, null, { timeout: 30000 });
      const i = await p.evaluate((x) => Ext.getCmp('lg_BON_LIVRAISON_ID').getStore().findExact('lg_BON_LIVRAISON_ID', x), BL);
      await p.locator('.x-boundlist-item').filter({ visible: true }).nth(Math.max(i, 0)).click();
    };
    const ajouterRetour = async (P, qte) => {
      await p.waitForFunction(() => !Ext.getCmp('str_NAME').isDisabled(), null, { timeout: 20000 });
      await p.waitForTimeout(800);
      await p.locator('#str_NAME-inputEl').click();
      await p.keyboard.type(P.cip, { delay: 40 });
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: P.cip }).first().click({ timeout: 15000 });
      await fleche('lg_MOTIF_RETOUR');
      await p.locator('.x-boundlist-item').filter({ visible: true }).first().click();
      await p.locator('#int_QUANTITE-inputEl').fill(String(qte));
      const rep = p.waitForResponse((r) => /retourfournisseur\/(new|add-item)/.test(r.url()), { timeout: 30000 });
      await p.locator('#int_QUANTITE-inputEl').press('Enter');
      const r = await (await rep).json().catch(() => ({}));
      await sansAttente();
      await p.waitForTimeout(800);
      const msg = await messages();
      await fermerMessages();
      return { r, msg };
    };
    const avR = { r: stock(PR), s: stock(PS) };
    await nouveauRetour();
    const rr = await ajouterRetour(PR, 5);
    ok('B1. Retour PR ×5 pour 3 en stock (6 reçues au BL) : refusé, message clair', rr.r.success === false && /stock/i.test(rr.msg) && /3/.test(rr.msg),
      JSON.stringify(rr.r).slice(0, 160) + ' ; « ' + rr.msg + ' »');
    await nouveauRetour();
    const rs = await ajouterRetour(PS, 8);
    ok('B2. Retour PS ×8 pour 6 reçues au BL (20 en stock) : refusé, message clair', rs.r.success === false && /quantit|reçu|recu|BL/i.test(rs.msg),
      JSON.stringify(rs.r).slice(0, 160) + ' ; « ' + rs.msg + ' »');
    ok('B3. BILAN retours : aucun retour écrit, stocks inchangés (PR 3, PS 20), aucun mouvement',
      retours() === '0' && stock(PR) === avR.r && stock(PS) === avR.s && mvts(PR) === 'aucun' && mvts(PS) === 'aucun',
      'retours ' + retours() + ' ; stocks ' + stock(PR) + '/' + stock(PS) + ' ; ' + mvts(PR) + ' ; ' + mvts(PS));

    /* ======================= C. SAISIE DES PERIMES ======================= */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('addPerimer', 'Saisie des périmés', ''));
    await p.waitForFunction(() => Ext.getCmp('gridpanelArticlePerimes') && Ext.getCmp('gridpanelArticlePerimes').isVisible(true) && !Ext.getCmp('gridpanelArticlePerimes').getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.locator('#cmb_Article-inputEl').click();
    await p.keyboard.type(PP.nom.slice(0, 6), { delay: 60 });
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: PP.nom.trim() }).first().click({ timeout: 20000 });
    await p.locator('#str_CODE_LOT-inputEl').fill('ZZRUDE1');
    await p.locator('#perimeQTY-inputEl').fill('12');
    const j = new Date(Date.now() - 10 * 86400000);
    await p.locator('#str_DATEPERMTION-inputEl').fill(String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear());
    const repP = p.waitForResponse((r) => r.url().includes('gestionperime/add'), { timeout: 30000 });
    await p.locator('#str_DATEPERMTION-inputEl').press('Enter');
    const rp = await (await repP).json().catch(() => ({}));
    await p.waitForTimeout(900);
    const msgP = await messages();
    await fermerMessages();
    ok('C1. 12 périmés saisis pour 10 en stock : refusé, message clair (supérieure au stock, stock 10)', rp.success === false && /sup[ée]rieure/i.test(msgP) && /stock/i.test(msgP) && /\b10\b/.test(msgP),
      JSON.stringify(rp).slice(0, 120) + ' ; « ' + msgP + ' »');
    ok('C2. BILAN périmés : aucune ligne de saisie, stock 10, aucun mouvement', saisiesPerimes() === '0' && stock(PP) === 10 && mvts(PP) === 'aucun',
      saisiesPerimes() + ' ligne(s) ; stock ' + stock(PP) + ' ; ' + mvts(PP));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack + ' ' + err.join(' | '));
  } finally {
    await b.close();
    retirer();
    nettoye = true;
    ok('Données d\'essai retirées, stocks remis', TOUS.every((p) => q(`SELECT CONCAT_WS('|', int_NUMBER_AVAILABLE, int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${p.id}' AND lg_EMPLACEMENT_ID = '1'`) === p.origine.join('|'))
      && ajustements() === "'-'" && retours() === '0' && saisiesPerimes() === '0' && TOUS.every((p) => mvts(p) === 'aucun'), TOUS.map((p) => stock(p) + '/' + p.origine[0]).join(' '));
  }
  const ko = res.filter((x) => !x).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
