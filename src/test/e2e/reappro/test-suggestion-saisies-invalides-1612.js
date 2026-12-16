/* SUGGESTION DE COMMANDE : SAISIES INVALIDES HORS DE LA QUANTITE DE LA GRILLE (suite du 16/12, points relevés par Codex).
 *
 * Jeu d'essai (retiré à la fin, marque E2E-SQI-) : une suggestion de deux lignes,
 *   L1 : quantité 2, prix d'achat 100, prix de vente 150 ;
 *   L2 : quantité 5, prix d'achat 60 000, prix de vente 70 000 (produit cher : débordement du montant) ;
 * et un troisième produit, absent de la suggestion, que l'on ajoute par le champ « Quantité » du haut.
 * Parcours de l'utilisateur, 1280 x 600, suggestion ouverte depuis la liste (« Nettoyer ? » : garder) :
 *   A1. ajout du 3e produit, quantité effacée, Entrée : rien n'est créé, aucune fenêtre « Erreur » ;
 *   A2. ajout, quantité -3, Entrée : aucune ligne négative ;
 *   A3. ajout, quantité « 1,5 », Entrée : refusée (une boîte ne se coupe pas) ;
 *   A4. ajout, quantité 3, Entrée : ligne créée, 3 x prix d'achat (témoin) ;
 *   A5. ajout du même produit, quantité -2, Entrée : la ligne garde 3 ;
 *   B.  PRIX A. FACT de L1 : « 1,5 » puis Tab : rien n'est enregistré, aucune fenêtre ;
 *   C.  PRIX.VENTE de L1 : « 1,5 » puis Tab : idem ;
 *   D.  SEUIL de L1 : « 1,5 » puis Tab : le seuil du produit ne change pas ;
 *   E.  quantité de L2 : 40 000, Entrée : 40 000 x 60 000 dépasse la capacité du montant ; refus avec message dans le
 *       champ, jamais un montant négatif ou faux en base ni à l'écran.
 * Rapprochement : montant de chaque ligne = quantité x prix d'achat ; montants affichés = sommes en base.
 * Bilan : à la fin, la suggestion compte exactement L1 (2), L2 (5) et la ligne ajoutée (3) ; le seuil du produit de
 * L1 est celui d'avant le test (remis en place en fin de test dans tous les cas).
 * Lancement seul : node src/test/e2e/reappro/test-suggestion-saisies-invalides-1612.js
 */
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN'], { input: s, encoding: 'utf8' }).trim();
const M = 'E2E-SQI-';
const S = M + 'S';

const G = q("SELECT g.lg_GROSSISTE_ID FROM t_grossiste g WHERE g.str_STATUT = 'enable' ORDER BY g.lg_GROSSISTE_ID LIMIT 1");
const choisis = q("SELECT CONCAT(f.lg_FAMILLE_ID, '|', f.int_CIP, '|', IFNULL(f.int_SEUIL_MIN, 0)) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0"
  + " AND (SELECT COUNT(*) FROM t_famille f2 WHERE f2.int_CIP = f.int_CIP) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " AND f.str_NAME REGEXP '^[A-Z]' ORDER BY f.str_NAME, f.lg_FAMILLE_ID LIMIT 3 OFFSET 90").split(/\r?\n/).filter(Boolean)
  .map((l) => { const [id, cip, seuil] = l.split('|'); return { id, cip, seuil: Number(seuil) }; });
const [P1, P2, P3] = choisis;

const lignes = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER, ':', int_PRICE, ':', int_PAF_DETAIL, ':', int_PRICE_DETAIL) ORDER BY lg_FAMILLE_ID SEPARATOR ';'), '') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'`);
const ligneDe = (famille) => {
  const r = q(`SELECT CONCAT(int_NUMBER, '|', int_PRICE, '|', int_PAF_DETAIL, '|', int_PRICE_DETAIL, '|', IFNULL(DATE_FORMAT(dt_UPDATED, '%Y-%m-%d %H:%i:%s.%f'), '')) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}' AND lg_FAMILLE_ID = '${famille}'`);
  if (!r) { return null; }
  const [n, prix, paf, pv, dt] = r.split('|');
  return { n: Number(n), prix: Number(prix), paf: Number(paf), pv: Number(pv), dt };
};
const seuilDe = (famille) => Number(q(`SELECT IFNULL(int_SEUIL_MIN, 0) FROM t_famille WHERE lg_FAMILLE_ID = '${famille}'`));
const sommes = () => q(`SELECT CONCAT(IFNULL(SUM(int_PRICE), 0), '|', IFNULL(SUM(CAST(int_PRICE_DETAIL AS SIGNED) * int_NUMBER), 0)) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'`).split('|').map(Number);
let idsAvantG = null;
let debutG = '';
function retirerCreesG() {
  if (idsAvantG === null) { return; }
  const crees = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", o.lg_SUGGESTION_ORDER_ID, "'")), '') FROM t_suggestion_order o WHERE o.lg_GROSSISTE_ID = '${G}' AND o.dt_CREATED >= '${debutG}'`
    + ` AND FIND_IN_SET(o.lg_SUGGESTION_ORDER_ID, '${idsAvantG}') = 0 AND (SELECT COUNT(*) FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = o.lg_SUGGESTION_ORDER_ID) = 1`
    + ` AND EXISTS (SELECT 1 FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = o.lg_SUGGESTION_ORDER_ID AND d.lg_FAMILLE_ID = '${P3.id}' AND d.int_NUMBER IN (0, -1, 2000000000))`);
  if (crees) { q(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${crees}); DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${crees});`); }
}
function retirer() {
  q(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}';`);
}

(async () => {
  retirer();
  ok('Précondition : un grossiste et trois produits à CIP unique', !!G && choisis.length === 3, JSON.stringify({ G, choisis }));
  q(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${S}', '${S}', '${G}', 'is_Process', NOW(), NOW());`
    + `INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)`
    + ` VALUES ('${M}L1', '${S}', '${G}', '${P1.id}', 2, 200, 150, 100, NOW(), NOW(), 'is_Process', 0),`
    + ` ('${M}L2', '${S}', '${G}', '${P2.id}', 5, 300000, 70000, 60000, NOW(), NOW(), 'is_Process', 0);`);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  const appels = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    await require('../support/question-nettoyage-suggestion').garder(p);
    p.on('pageerror', (e) => err.push(e.message));
    p.on('response', (r) => { if (/suggestion\/item\//.test(r.url()) && r.request().method() !== 'GET') { appels.push({ url: r.url().replace(/^.*suggestion\/item\//, ''), statut: r.status(), corps: r.request().postData() }); } });
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2000);
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; if (g.down('#filtreStatut')) { g.down('#filtreStatut').setValue(''); }
      Ext.getCmp('rechecher').setValue(r); g.onRechClick(); }, S);
    await p.waitForFunction((r) => { const st = Ext.ComponentQuery.query('i_sugg_manager')[0].getStore(); return !st.isLoading() && st.findExact('str_REF', r) >= 0; }, S, { timeout: 30000 });
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; g.onManageDetailsClick(g, g.getStore().findExact('str_REF', r)); }, S);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.getStore().isLoading() === false && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    await p.locator('.sugg-fenetre-nettoyage').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    await require('../support/question-nettoyage-suggestion').repondre(p);
    await p.waitForTimeout(2500);

    const fenetres = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((m) => m.isVisible()).map((m) => (m.title || '') + ' ' + (m.msg && m.msg.getEl ? m.msg.getEl().dom.textContent : '')));
    const fermerFenetres = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((m) => m.isVisible()).forEach((m) => m.close()));
    const montant = (t) => Number(String(t || '').replace(/[^0-9-]/g, ''));
    const affiches = () => p.evaluate(() => [Ext.getCmp('int_ACHAT').getValue(), Ext.getCmp('int_VENTE').getValue()]);

    /* ajout par le haut : recherche du produit par son CIP, choix, quantite, Entree (geste de l'utilisateur) */
    const ajouter = async (produit, texteQte) => {
      const bt = await p.evaluate(() => { const c = Ext.ComponentQuery.query('#str_NAME').filter((x) => x.isVisible(true)).pop();
        const r = c.inputEl.dom.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      await p.mouse.click(bt[0], bt[1]);
      await p.waitForTimeout(400);
      if (!(await p.evaluate(() => document.activeElement && /str_NAME/.test(document.activeElement.id)))) {
        await p.mouse.click(bt[0], bt[1]);
        await p.waitForTimeout(300);
      }
      await p.keyboard.press('Control+A');
      await p.keyboard.type(produit.cip, { delay: 20 });
      await p.locator('.x-boundlist-item:visible').first().waitFor({ timeout: 20000 });
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => document.activeElement && /int_QUANTITE/.test(document.activeElement.id), null, { timeout: 15000 }).catch(() => {});
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Backspace');
      if (texteQte) { await p.keyboard.type(texteQte, { delay: 60 }); }
      const n = appels.length;
      await p.keyboard.press('Enter');
      await p.waitForTimeout(2500);
      const f = await fenetres();
      await fermerFenetres();
      const champ = await p.evaluate(() => { const c = Ext.getCmp('int_QUANTITE'); return { brut: c.getRawValue(), erreurs: c.getActiveErrors() }; });
      return { envois: appels.slice(n), fenetres: f, champ };
    };
    /* cellule de la grille : ouverture de l'edition, texte tape, Tab */
    const cellule = async (idLigne, champ, texte) => {
      await p.evaluate(([id, c]) => { const g = Ext.getCmp('gridpanelSuggestionID'); const st = g.getStore();
        const r = st.getAt(st.findExact('lg_SUGGESTION_ORDER_DETAILS_ID', id)); const col = g.down('gridcolumn[dataIndex=' + c + ']');
        g.getPlugin('cellplugin').startEdit(r, col); }, [idLigne, champ]);
      await p.waitForTimeout(700);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(texte, { delay: 60 });
      const n = appels.length;
      await p.keyboard.press('Tab');
      await p.waitForTimeout(2500);
      const f = await fenetres();
      await fermerFenetres();
      await p.keyboard.press('Escape');
      await p.waitForTimeout(400);
      return { envois: appels.slice(n), fenetres: f };
    };

    /* A1 a A5 : ajout par le champ « Quantite » du haut */
    let r = await ajouter(P3, '');
    ok('A1. Ajout, quantité effacée, Entrée : aucune ligne créée', ligneDe(P3.id) === null, JSON.stringify(ligneDe(P3.id)));
    ok('A1. Aucune erreur serveur, aucune fenêtre « Erreur »', r.envois.every((x) => x.statut < 500) && r.fenetres.length === 0, JSON.stringify(r));
    r = await ajouter(P3, '-3');
    ok('A2. Ajout, quantité -3, Entrée : aucune ligne négative', !(ligneDe(P3.id) && ligneDe(P3.id).n < 0) && ligneDe(P3.id) === null, JSON.stringify({ ligne: ligneDe(P3.id), r }));
    ok('A2. Aucune erreur serveur, aucune fenêtre « Erreur »', r.envois.every((x) => x.statut < 500) && r.fenetres.length === 0, JSON.stringify(r));
    r = await ajouter(P3, '1,5');
    ok('A3. Ajout, quantité « 1,5 », Entrée : refusée, aucune ligne créée', ligneDe(P3.id) === null, JSON.stringify({ ligne: ligneDe(P3.id), r }));
    r = await ajouter(P3, '3');
    let l3 = ligneDe(P3.id);
    ok('A4. Ajout, quantité 3, Entrée : ligne créée, montant = 3 x prix d\'achat', !!l3 && l3.n === 3 && l3.prix === 3 * l3.paf, JSON.stringify({ ligne: l3, r }));
    r = await ajouter(P3, '-2');
    l3 = ligneDe(P3.id);
    ok('A5. Même produit, quantité -2, Entrée : la ligne garde 3', !!l3 && l3.n === 3 && l3.prix === 3 * l3.paf, JSON.stringify({ ligne: l3, r }));

    /* B, C, D : prix et seuil decimaux, sortie par Tab */
    const l1Avant = ligneDe(P1.id);
    r = await cellule(M + 'L1', 'int_PAF_SUGG', '1,5');
    let l1 = ligneDe(P1.id);
    ok('B. PRIX A. FACT « 1,5 » puis Tab : prix d\'achat et montant inchangés en base', l1.paf === 100 && l1.prix === 200, JSON.stringify({ avant: l1Avant, apres: l1, r }));
    ok('B. Aucune fenêtre d\'erreur', r.fenetres.length === 0, JSON.stringify(r));
    r = await cellule(M + 'L1', 'lg_FAMILLE_PRIX_VENTE', '1,5');
    l1 = ligneDe(P1.id);
    ok('C. PRIX.VENTE « 1,5 » puis Tab : prix de vente inchangé en base', l1.pv === 150, JSON.stringify({ apres: l1, r }));
    ok('C. Aucune fenêtre d\'erreur', r.fenetres.length === 0, JSON.stringify(r));
    r = await cellule(M + 'L1', 'int_SEUIL', '1,5');
    ok('D. SEUIL « 1,5 » puis Tab : seuil du produit inchangé', seuilDe(P1.id) === P1.seuil, JSON.stringify({ avant: P1.seuil, apres: seuilDe(P1.id), r }));
    ok('D. Aucune fenêtre d\'erreur', r.fenetres.length === 0, JSON.stringify(r));

    /* E : quantite qui fait deborder le montant */
    await p.evaluate((id) => { const g = Ext.getCmp('gridpanelSuggestionID'); const st = g.getStore();
      g.getPlugin('cellplugin').startEdit(st.getAt(st.findExact('lg_SUGGESTION_ORDER_DETAILS_ID', id)), g.down('gridcolumn[dataIndex=int_NUMBER]')); }, M + 'L2');
    await p.waitForTimeout(700);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('40000', { delay: 60 });
    let n = appels.length;
    await p.keyboard.press('Enter');
    await p.waitForTimeout(2500);
    const fE = await fenetres();
    await fermerFenetres();
    const l2 = ligneDe(P2.id);
    ok('E. Quantité 40 000 sur un produit à 60 000 : jamais de montant négatif ou faux en base',
      l2.prix >= 0 && l2.prix === l2.n * l2.paf, JSON.stringify({ ligne: l2, envois: appels.slice(n) }));
    ok('E. Refus avec message, la ligne garde 5 (5 x 60 000)', l2.n === 5 && l2.prix === 300000, JSON.stringify({ ligne: l2, fenetres: fE }));
    ok('E. Aucune fenêtre « Erreur »', fE.length === 0, JSON.stringify(fE));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);

    /* F : garde du serveur pour tout autre appelant (valeur vide, negative, montant trop grand) : 400, rien d'ecrit */
    const appel = (route, corps) => p.evaluate(async ([r, c]) => { const x = await fetch('../api/v1/suggestion/item/' + r, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { statut: x.status, texte: (await x.text()).slice(0, 200) }; }, [route, corps]);
    const avantF = lignes(); const seuilAvantF = seuilDe(P1.id);
    const cas = [
      ['update-seuil', { itemId: M + 'L1', seuil: null }], ['update-seuil', { itemId: M + 'L1', seuil: -4 }],
      ['update-prixachat', { itemId: M + 'L1', prixPaf: null }], ['update-prixachat', { itemId: M + 'L1', prixPaf: -100 }],
      ['update-prixachat', { itemId: M + 'L2', prixPaf: 900000000 }],
      ['update-prixvente', { itemId: M + 'L1', prixVente: null }], ['update-prixvente', { itemId: M + 'L1', prixVente: -150 }],
      ['add', { qte: null, familleId: P1.id, suggestionId: S }], ['add', { qte: 0, familleId: P1.id, suggestionId: S }],
      ['add', { qte: -1, familleId: P1.id, suggestionId: S }], ['add', { qte: 2000000000, familleId: P1.id, suggestionId: S }],
      ['update-qte-cmde', { itemId: M + 'L2', qte: 40000 }],
    ];
    for (const [route, corps] of cas) {
      const rF = await appel(route, corps);
      ok(`F. ${route} ${JSON.stringify(corps).replace(/"itemId":"[^"]*",?|"familleId":"[^"]*",?|"suggestionId":"[^"]*",?/g, '')} : refus 400 avec message`, rF.statut === 400 && /msg/.test(rF.texte), JSON.stringify(rF));
    }
    ok('F. Rien n\'a été écrit (lignes et seuil identiques)', lignes() === avantF && seuilDe(P1.id) === seuilAvantF, JSON.stringify({ avant: avantF, apres: lignes() }));
    const rT = await appel('update-prixvente', { itemId: M + 'L1', prixVente: 150 });
    ok('F. Témoin : une valeur correcte est acceptée', rT.statut === 200 && ligneDe(P1.id).pv === 150, JSON.stringify(rT));

    /* G (4e contre-verification) : creation directe sans garde ; totaux de la liste tronques en entier */
    const nbSugg = () => q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_GROSSISTE_ID = '${G}'`);
    debutG = q('SELECT DATE_FORMAT(NOW(), \'%Y-%m-%d %H:%i:%s\')');
    idsAvantG = q(`SELECT IFNULL(GROUP_CONCAT(lg_SUGGESTION_ORDER_ID), '') FROM t_suggestion_order WHERE lg_GROSSISTE_ID = '${G}'`);
    const avantG = nbSugg();
    for (const qte of [null, 0, -1, 2000000000]) {
      const rG = await p.evaluate(async (c) => { const x = await fetch('../api/v1/suggestion/add', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return { statut: x.status, texte: (await x.text()).slice(0, 200) }; },
        { grossisteId: G, item: { qte, familleId: P3.id } });
      ok(`G. Création directe (suggestion/add) quantité ${qte} : refus 400 avec message, aucune suggestion créée`,
        rG.statut === 400 && /msg/.test(rG.texte) && nbSugg() === avantG, JSON.stringify({ rG, avant: avantG, apres: nbSugg() }));
    }
    const fixe = (route, corps) => appel(route, corps).then((r) => r.statut);
    const etapes = [await fixe('update-prixachat', { itemId: M + 'L2', prixPaf: 10000 }), await fixe('update-qte-cmde', { itemId: M + 'L2', qte: 40000 })];
    const liste = await p.evaluate(async (ref) => (await (await fetch('../api/v1/suggestion/list?start=0&limit=10&statut=&query=' + encodeURIComponent(ref))).json()), S);
    const ma = (liste.data || []).find((x) => x.lg_SUGGESTION_ORDER_ID === S) || {};
    const [aG, vG] = sommes();
    ok('G. Liste des suggestions : montants d\'achat et de vente = base (40 000 x 10 000, vendu 70 000)',
      etapes.every((x) => x === 200) && ma.int_TOTAL_ACHAT === aG && ma.int_TOTAL_VENTE === vG && vG === 2800000000 + 2 * 150 + 3 * ligneDe(P3.id).pv,
      JSON.stringify({ etapes, liste: { a: ma.int_TOTAL_ACHAT, v: ma.int_TOTAL_VENTE }, base: [aG, vG], brut: JSON.stringify(liste).slice(0, 300) }));
    const retour = [await fixe('update-qte-cmde', { itemId: M + 'L2', qte: 5 }), await fixe('update-prixachat', { itemId: M + 'L2', prixPaf: 60000 })];
    ok('G. Ligne L2 remise (5 x 60 000)', retour.every((x) => x === 200) && ligneDe(P2.id).n === 5 && ligneDe(P2.id).prix === 300000, JSON.stringify({ retour, l2: ligneDe(P2.id) }));

    /* rapprochement et bilan */
    await p.evaluate(() => Me_Window.getSuggestionAmount && Me_Window.getSuggestionAmount(orderIdRef));
    await p.waitForTimeout(1500);
    const [aB, vB] = sommes();
    const [aE, vE] = await affiches();
    ok('Rapprochement : montants affichés = sommes en base', montant(aE) === aB && montant(vE) === vB, JSON.stringify({ ecran: [aE, vE], base: [aB, vB] }));
    const toutes = lignes().split(';').filter(Boolean).map((x) => x.split(':'));
    ok('Rapprochement : montant = quantité x prix d\'achat, ligne par ligne', toutes.every((c) => Number(c[2]) === Number(c[1]) * Number(c[3])), JSON.stringify(toutes));
    ok('Bilan : exactement L1 (2), L2 (5) et la ligne ajoutée (3)', toutes.length === 3
      && toutes.some((c) => c[0] === P1.id && c[1] === '2') && toutes.some((c) => c[0] === P2.id && c[1] === '5') && toutes.some((c) => c[0] === P3.id && c[1] === '3'), JSON.stringify(toutes));
    ok('Aucune erreur JavaScript', err.length === 0, JSON.stringify(err));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || e.message);
  } finally {
    await b.close().catch(() => {});
    q(`UPDATE t_famille SET int_SEUIL_MIN = ${P1.seuil} WHERE lg_FAMILLE_ID = '${P1.id}' AND IFNULL(int_SEUIL_MIN, 0) <> ${P1.seuil}`);
    retirerCreesG();
    retirer();
    ok('Nettoyage : aucune ligne d\'essai ne reste, seuil remis', q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'`) === '0' && seuilDe(P1.id) === P1.seuil);
    const nOk = res.filter((x) => x.c).length;
    console.log(nOk === res.length ? `${nOk}/${res.length} OK` : `${nOk}/${res.length} — ${res.length - nOk} constat(s) reproduit(s) ou precondition(s) en echec`);
    process.exit(nOk === res.length ? 0 : 1);
  }
})();
