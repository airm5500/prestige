/* SUGGESTION : RETRAIT DU RESTE DE CODE « AJOUTER UN NOUVEL ARTICLE » (demande du 02/12).
 * « depuis quand on cree un produit a la suggestion ? » ; « retire aussi ce reste de code dans la suggestion, attention a
 * ne pas creer de regression ». La recherche d'article de la suggestion (referentiel-article/recherche-produits) ne
 * propose jamais « Ajouter un nouvel article » ; l'ecran gardait pourtant une branche qui ouvrait la creation rapide
 * (add2) sur cette entree, et la methode onbtnaddArticle.
 *
 * Jeu d'essai (retire a la fin) : une suggestion d'une ligne (produit P1, quantite 2).
 * Parcours (clavier et souris, 1280×600) : Suggestions > ouverture de la suggestion (« Nettoyer ? » : garder) ;
 *  1. recherche d'un texte introuvable : liste « Pas de produit trouvé. », aucune entree « Ajouter un nouvel article »,
 *     aucune fenetre de creation ;
 *  2. recherche du CIP de P2, choix dans la liste : identifiant de P2 retenu, curseur dans « Quantité », bouton « Voir
 *     infos produit » actif, aucune fenetre de creation ;
 *  3. quantite 3, Entree : P2 ajoute a la suggestion avec 3 ; rapprochement ecran = base (lignes, quantites) ;
 *  4. le reste de code est retire (onbtnaddArticle absent) ; ancien code : present.
 * Bilan : seules les lignes attendues en base ; aucune erreur JavaScript ; jeu d'essai retire.
 * Lancement seul : node src/test/e2e/reappro/test-suggestion-code-mort-0212.js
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
const M = 'E2E-SCM-';
const S = M + 'S';

const G = q("SELECT g.lg_GROSSISTE_ID FROM t_grossiste g WHERE g.str_STATUT = 'enable' ORDER BY g.lg_GROSSISTE_ID LIMIT 1");
const [P1, P2] = q("SELECT CONCAT(f.lg_FAMILLE_ID, '|', f.int_CIP) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 2 OFFSET 40").split(/\r?\n/).filter(Boolean).map((l) => { const [id, cip] = l.split('|'); return { id, cip }; });

const lignesBase = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID), '') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'`);
function retirer() {
  q(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}';`);
}
const fenetreCreation = (p) => p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && /nouvel article/i.test(w.title || '')).length);

(async () => {
  retirer();
  ok('Précondition : un grossiste et deux produits à CIP unique', !!G && P1 && P2, JSON.stringify({ G, P1, P2 }));
  q(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${S}', '${S}', '${G}', 'is_Process', NOW(), NOW());`
    + `INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)`
    + ` VALUES ('${M}L1', '${S}', '${G}', '${P1.id}', 2, 200, 150, 100, NOW(), NOW(), 'is_Process', 0);`);
  const base0 = lignesBase();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  let etape = '';
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    await require('../support/question-nettoyage-suggestion').garder(p);
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    etape = 'ouverture';
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2000);
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; if (g.down('#filtreStatut')) { g.down('#filtreStatut').setValue(''); }
      Ext.getCmp('rechecher').setValue(r); g.onRechClick(); }, S);
    await p.waitForFunction((r) => { const st = Ext.ComponentQuery.query('i_sugg_manager')[0].getStore(); return !st.isLoading() && st.findExact('str_REF', r) >= 0; }, S, { timeout: 30000 });
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; g.onManageDetailsClick(g, g.getStore().findExact('str_REF', r)); }, S);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.getStore().isLoading() === false && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);

    /* support du 09/12 : comme l'utilisateur, repondre d'abord a « Nettoyer la suggestion ? » (si elle s'affiche), puis
       laisser le curseur se poser dans la quantite (plan du 03/12) avant de cliquer dans la recherche : sinon l'aide
       repondait au moment du clic et la quantite reprenait le curseur apres la premiere lettre */
    await p.locator('.sugg-fenetre-nettoyage').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    await require('../support/question-nettoyage-suggestion').repondre(p);
    await p.waitForTimeout(800);

    /* 1. texte introuvable */
    etape = 'recherche introuvable';
    const champ = '#' + await p.evaluate(() => Ext.getCmp('str_NAME').inputEl.id);
    await p.click(champ);
    await p.keyboard.type('ZZQXWJ INTROUVABLE', { delay: 20 });
    await p.waitForFunction(() => { const c = Ext.getCmp('str_NAME'); return c.getStore() && !c.getStore().isLoading() && c.isExpanded; }, null, { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(800);
    const vide = await p.evaluate(() => { const c = Ext.getCmp('str_NAME'); return { n: c.getStore().getCount(), libelles: c.getStore().getRange().map((r) => r.get('str_DESCRIPTION')), texte: c.getPicker().getEl().dom.textContent }; });
    ok('1. Texte introuvable : « Pas de produit trouvé. », aucune entrée « Ajouter un nouvel article »', vide.n === 0 && /Pas de produit trouv/.test(vide.texte) && vide.libelles.indexOf('Ajouter un nouvel article') < 0, JSON.stringify(vide));
    ok('1. Aucune fenêtre de création d\'article', await fenetreCreation(p) === 0);
    await p.keyboard.press('Escape');

    /* 2. CIP de P2 choisi dans la liste */
    etape = 'choix de P2';
    await p.click(champ);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(P2.cip, { delay: 30 });
    const item = p.locator('#' + await p.evaluate(() => Ext.getCmp('str_NAME').getPicker().getId()) + ' .x-boundlist-item').filter({ hasText: P2.cip }).first();
    await item.waitFor({ timeout: 20000 });
    await item.click();
    await p.waitForTimeout(600);
    const choix = await p.evaluate(() => ({ id: Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue(), focus: document.activeElement && document.activeElement.id === Ext.getCmp('int_QUANTITE').inputEl.id,
      detail: !Ext.getCmp('btn_detail').isDisabled() }));
    ok('2. Choix de P2 : son identifiant retenu, curseur dans « Quantité », « Voir infos produit » actif', choix.id === P2.id && choix.focus && choix.detail, JSON.stringify(choix));
    ok('2. Aucune fenêtre de création d\'article', await fenetreCreation(p) === 0);

    /* 3. quantite 3, Entree */
    etape = 'ajout';
    await p.keyboard.press('Control+A');
    await p.keyboard.type('3');
    const rep = p.waitForResponse((x) => x.url().indexOf('/suggestion/list/items') >= 0, { timeout: 60000 });
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(1500);
    const attendu = [P1.id + ':2', P2.id + ':3'].sort().join(',');
    const ecran = await p.evaluate(() => Ext.getCmp('gridpanelSuggestionID').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') + ':' + Number(r.get('int_NUMBER'))).sort().join(','));
    ok('3. P2 ajouté avec la quantité 3 : rapprochement écran = base, ligne par ligne', ecran === attendu && lignesBase() === attendu, ecran + ' / ' + lignesBase());

    /* 4. le reste de code est retire */
    const reste = await p.evaluate(() => { const m = Ext.ComponentQuery.query('suggerercdemanager')[0]; return { methode: typeof (m && m.onbtnaddArticle), ecouteur: String(Ext.getCmp('str_NAME').events.select.listeners[0].fn).indexOf('onbtnaddArticle') >= 0 }; });
    ok('4. Reste de code retiré : plus de onbtnaddArticle ni d\'appel au choix d\'un article', reste.methode === 'undefined' && !reste.ecouteur, JSON.stringify(reste));

    ok('Bilan : avant ' + base0 + ', après exactement P1 et P2', base0 === P1.id + ':2' && lignesBase() === attendu, lignesBase());
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
    await ctx.close();
  } catch (e) {
    ok('Parcours sans exception', false, etape + ' : ' + e.message);
  } finally {
    retirer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}'`) === '0' && lignesBase() === '');
    await b.close();
    const n = res.filter((r) => r.c).length;
    console.log(n + '/' + res.length + ' OK');
    process.exit(n === res.length ? 0 : 1);
  }
})();
