/* SUGGESTION : LA SAISIE DANS « ARTICLE » N'EST PAS VOLEE PAR LA GRILLE (support du 09/12, retour de Codex point 12).
 *
 * A l'ouverture d'une suggestion, le curseur est mis dans la quantite de la premiere ligne (plan du 03/12, points 8 et
 * 17). Constat : en cliquant ensuite dans le champ « Article » pour ajouter un produit, la fin de cette edition rend le
 * curseur a la ligne de la grille ; la frappe qui suit est perdue.
 *
 * Jeu d'essai (retire a la fin) : une suggestion de deux lignes (quantites 2 et 5).
 * Parcours de l'utilisateur, 1280 x 600, sans precipitation : ouverture de la suggestion (« Nettoyer ? » : garder),
 * attente ; puis pour chaque cas, clic dans « Article », attente, frappe :
 *   A. juste apres l'ouverture (quantite de la 1re ligne en edition), frappe lente (120 ms par touche) ;
 *   B. idem, frappe rapide (30 ms par touche) ;
 *   C. apres une quantite saisie dans la grille (Entree : la ligne suivante passe en edition).
 * Attendu : le texte tape est entier dans « Article », le curseur y reste ; les quantites en base sont celles attendues.
 * Lancement seul : node src/test/e2e/reappro/test-suggestion-recherche-article-0912.js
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
const M = 'E2E-SRA-';
const S = M + 'S';

const G = q("SELECT g.lg_GROSSISTE_ID FROM t_grossiste g WHERE g.str_STATUT = 'enable' ORDER BY g.lg_GROSSISTE_ID LIMIT 1");
const [P1, P2] = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 2 OFFSET 60").split(/\r?\n/).filter(Boolean);

const lignesBase = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID), '') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'`);
function retirer() {
  q(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}';`);
}

(async () => {
  retirer();
  ok('Précondition : un grossiste et deux produits', !!G && !!P1 && !!P2, JSON.stringify({ G, P1, P2 }));
  q(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${S}', '${S}', '${G}', 'is_Process', NOW(), NOW());`
    + `INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)`
    + ` VALUES ('${M}L1', '${S}', '${G}', '${P1}', 2, 200, 150, 100, NOW(), NOW(), 'is_Process', 0),`
    + ` ('${M}L2', '${S}', '${G}', '${P2}', 5, 300, 250, 200, NOW(), NOW(), 'is_Process', 0);`);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    await require('../support/question-nettoyage-suggestion').garder(p);
    p.on('pageerror', (e) => err.push(e.message));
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
    await p.waitForTimeout(2000);
    const champ = '#' + await p.evaluate(() => Ext.getCmp('str_NAME').inputEl.id);
    const lire = () => p.evaluate(() => { const c = Ext.getCmp('str_NAME'); const a = document.activeElement;
      return { texte: c.getRawValue(), curseur: !!a && a.id === c.inputEl.id, ailleurs: a ? a.tagName + '#' + a.id : '' }; });
    const vider = async () => {
      /* comme l'utilisateur : tout selectionner, effacer, fermer la liste */
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Backspace');
      await p.keyboard.press('Escape').catch(() => {});
      await p.waitForTimeout(400);
      const reste = await p.evaluate(() => Ext.getCmp('str_NAME').getRawValue());
      if (reste) { throw new Error('champ « Article » non vidé : ' + reste); }
    };
    const essayer = async (nom, texte, delai) => {
      await p.click(champ);
      await p.waitForTimeout(1000);
      await p.keyboard.type(texte, { delay: delai });
      await p.waitForTimeout(500);
      const l = await lire();
      ok(`${nom} : « ${texte} » entier dans « Article », curseur resté dans le champ`, l.texte === texte && l.curseur, JSON.stringify(l));
      await vider();
    };
    const enEdition = () => p.evaluate(() => { const pl = Ext.getCmp('gridpanelSuggestionID').getPlugin('cellplugin'); return !!pl.activeEditor; });

    ok('Ouverture : la quantité de la 1re ligne est en édition (plan du 03/12)', await enEdition());
    await essayer('A. Juste après l\'ouverture, frappe lente', 'ZZQ', 120);

    /* B : on remet la situation de l'ouverture (quantite de la 1re ligne en edition) */
    await p.evaluate(() => Me_Window.saisirPremiereQuantite());
    await p.waitForTimeout(800);
    await essayer('B. Quantité en édition, frappe rapide', 'ZZQXW', 30);

    /* C : quantite saisie dans la grille (1re ligne : 4, Entree), la ligne suivante passe en edition */
    await p.evaluate(() => Me_Window.saisirPremiereQuantite());
    await p.waitForTimeout(800);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('4', { delay: 60 });
    const maj = p.waitForResponse((x) => /update-qte-cmde/.test(x.url()), { timeout: 15000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await maj;
    await p.waitForTimeout(1200);
    await essayer('C. Après une quantité saisie (Entrée), frappe lente', 'ZZQ', 120);

    /* D et E (retour de Codex, point 13) : les gestes internes a la grille ne doivent pas perdre le curseur */
    const dansEditeur = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelSuggestionID'); const pl = g.getPlugin('cellplugin');
      const a = document.activeElement; const ctx = pl.context || {};
      return { champ: !!a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && g.el.dom.contains(a), editeur: !!pl.activeEditor,
        ligne: ctx.rowIdx, colonne: ctx.field, actif: a ? a.tagName + '#' + a.id : '' }; });
    await p.evaluate(() => Me_Window.saisirPremiereQuantite());
    await p.waitForTimeout(800);
    await p.keyboard.press('Shift+Tab');
    await p.waitForTimeout(800);
    const d = await dansEditeur();
    ok('D. Maj+Tab depuis la quantité : le curseur est dans l’éditeur de la cellule précédente', d.champ && d.editeur, JSON.stringify(d));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);

    await p.evaluate(() => Me_Window.saisirPremiereQuantite());
    await p.waitForTimeout(800);
    const cellule = await p.evaluate(() => { const g = Ext.getCmp('gridpanelSuggestionID'); const col = g.down('gridcolumn[dataIndex=int_NUMBER]');
      const td = g.getView().getNode(1).querySelector('.x-grid-cell-' + col.id); const r = td.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await p.mouse.click(cellule.x, cellule.y);
    await p.waitForTimeout(800);
    const e2 = await dansEditeur();
    ok('E. Clic sur la quantité de la 2e ligne : curseur dans son éditeur', e2.champ && e2.editeur && e2.ligne === 1 && e2.colonne === 'int_NUMBER', JSON.stringify(e2));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);

    const base = lignesBase();
    ok('Bilan : quantités en base 4 et 5, aucune autre modification', base === [`${P1}:4`, `${P2}:5`].sort().join(','), base);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    retirer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}'`) === '0');
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' constat(s)' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
