/* Support d'appaul du 08/12, point 3 : 20 « Echec Ajax HTTP 400 » sur produit-search/fiche en vingt minutes, au meme
 * poste. Le serveur refuse une recherche qui contient un emoji ou un symbole hors du jeu de caracteres de la base, avec
 * un message clair ; la liste des articles ne l'affichait pas : la grille restait comme avant, sans explication, et
 * chaque nouvel essai (recherche a la frappe, Entree, page suivante) repartait au refus.
 * Parcours de l'utilisateur : GESTION DU STOCK > « Fiche Article », recherche tapee au clavier puis Entree.
 * Attendu :
 *  - recherche refusee : le motif du serveur est affiche dans l'ecran, sans fenetre, et la grille est videe (elle ne
 *    montre plus le resultat d'une recherche precedente comme si c'etait la reponse) ;
 *  - aucune erreur JavaScript ;
 *  - recherche corrigee : la liste revient et le message disparait.
 * Lecture seule : aucune donnee ecrite.
 * Lancement seul : node src/test/e2e/retours/test-fiche-recherche-refusee-0812.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const C = require('../audits/commun');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const { ok, q } = C;

(async () => {
  const cip = q("SELECT f.int_CIP FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.bool_DECONDITIONNE = 0 AND f.str_STATUT = 'enable' AND LENGTH(f.int_CIP) >= 6 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  const refus = []; p.on('response', (r) => { if (/produit-search\/fiche/.test(r.url()) && r.status() >= 400) { refus.push(r.status()); } });
  const chercher = async (texte) => {
    await cliquer(p, 'famillemanager #rechecher');
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Delete');
    await p.keyboard.type(texte, { delay: 20 });
    const rep = p.waitForResponse((r) => /produit-search\/fiche/.test(r.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    const r = await rep;
    await p.waitForTimeout(1500);
    return r.status();
  };
  const lignes = () => p.evaluate(() => {
    const g = Ext.ComponentQuery.query('famillemanager').filter((x) => x.isVisible(true))[0];
    return g ? g.getStore().getCount() : -1;
  });
  const messageVisible = () => p.locator('text=/émojis et symboles spéciaux/').filter({ visible: true }).count();
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager').some((c) => c.isVisible(true)), null, { timeout: 60000 });

    /* 1. recherche valable : la liste montre l'article */
    const s1 = await chercher(cip);
    const n1 = await lignes();
    ok('Recherche du CIP : liste chargée (HTTP 200, au moins une ligne)', s1 === 200 && n1 >= 1, s1 + ' / ' + n1);

    /* 2. recherche avec un emoji : refus du serveur */
    const s2 = await chercher(cip.slice(0, 4) + '😀');
    ok('Recherche avec un emoji : refusée par le serveur (HTTP 400)', s2 === 400, String(s2));
    const vu = await messageVisible();
    ok('Le motif du refus est affiché dans l\'écran (« émojis et symboles spéciaux »)', vu >= 1, String(vu));
    const fenetres = await p.locator('.x-message-box').filter({ visible: true }).count();
    ok('Sans fenêtre surgissante', fenetres === 0, String(fenetres));
    const n2 = await lignes();
    ok('La grille ne montre plus le résultat de la recherche précédente', n2 === 0, String(n2));

    /* 3. recherche corrigee : la liste revient, le message s'en va */
    const s3 = await chercher(cip);
    const n3 = await lignes();
    const vu3 = await messageVisible();
    ok('Recherche corrigée : liste revenue (HTTP 200, au moins une ligne) et message retiré', s3 === 200 && n3 >= 1 && vu3 === 0, s3 + ' / ' + n3 + ' / ' + vu3);
    ok('Un seul refus pour une seule recherche refusée', refus.length === 1, refus.join(','));

    /* 4. ergonomie : message et barre de pages visibles, non recouverts, aux trois tailles d'ecran */
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(800);
      await chercher(cip.slice(0, 4) + '😀');
      const geo = await p.evaluate(() => {
        const dedans = (el) => { if (!el) { return false; } const r = el.getBoundingClientRect();
          if (r.width === 0 || r.bottom > window.innerHeight || r.top < 0) { return false; }
          const haut = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2); return !!haut && el.contains(haut); };
        const m = Ext.getCmp('refus_recherche_article');
        const pager = Ext.ComponentQuery.query('famillemanager pagingtoolbar')[0];
        return { message: dedans(m && m.isVisible() ? m.getEl().dom : null), pages: dedans(pager ? pager.getEl().dom : null) };
      });
      ok('Ergonomie ' + l + ' × ' + h + ' : motif du refus et barre de pages visibles, non recouverts', geo.message && geo.pages, JSON.stringify(geo));
      await chercher(cip);
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + erreurs.join(' | '));
  } finally {
    await b.close().catch(() => {});
    process.exit(C.bilan() ? 1 : 0);
  }
})();
