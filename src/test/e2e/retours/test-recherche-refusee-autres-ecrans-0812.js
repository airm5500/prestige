/* Support d'appaul du 08/12, point 3, retour de Codex : la recherche refusee par le serveur (emoji, symbole hors du jeu
 * de caracteres) restait muette dans deux autres ecrans qui interrogent produit-search/fiche :
 *  - Details > onglet « Créateur massif », champ « Boîte » puis Entree : la liste gardait les lignes de la recherche
 *    precedente, sans motif ;
 *  - Analyse article > onglet « Achetés ensemble », champ « Autour du produit » : aucun motif.
 * Attendu, par le vrai chemin (clavier) : motif du serveur affiche dans l'ecran, sans fenetre, liste videe ; il
 * s'efface a la recherche suivante reussie ; aucune erreur JavaScript. Lecture seule : aucune donnee ecrite.
 * Lancement seul : node src/test/e2e/retours/test-recherche-refusee-autres-ecrans-0812.js
 */
const C = require('../prix-reference/commun');
const { ok, q, A } = C;

const MOTIF = /émojis et symboles spéciaux/;

(async () => {
  const nom = q("SELECT LEFT(f.str_NAME, 4) FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0"
    + " AND f.str_NAME REGEXP '^[A-Z]{4}' AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')"
    + ' ORDER BY f.lg_FAMILLE_ID LIMIT 1');
  let sess = null;
  try {
    sess = await A.connecter();
    const { p } = sess;
    await p.setViewportSize({ width: 1280, height: 600 });
    const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
    const fenetres = () => p.locator('.x-message-box').filter({ visible: true }).count();

    /* ---- 1. Créateur massif ---- */
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await C.ouvrirEcran(p, 'detailsmanager').catch(() => p.evaluate(() => testextjs.app.getController('App').onRedirectTo('detailsmanager', {})));
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('detailsmanager')[0]; return e && e.down('#ongletCreateur'); }, null, { timeout: 30000 });
    await p.locator('.x-tab').filter({ visible: true, hasText: 'Créateur massif' }).first().click();
    await p.waitForFunction(() => { const o = Ext.ComponentQuery.query('createurmassifdetail')[0]; return o && o.isVisible(true); }, null, { timeout: 15000 });
    const rechercher = async (texte) => {
      const id = await p.evaluate(() => Ext.ComponentQuery.query('createurmassifdetail')[0].down('#cmRech').inputEl.dom.id);
      await p.click('#' + id);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(texte, { delay: 15 });
      const rep = p.waitForResponse((r) => /produit-search\/fiche/.test(r.url()), { timeout: 30000 });
      await p.keyboard.press('Enter');
      const r = await rep;
      await p.waitForTimeout(800);
      return r.status();
    };
    const etatCm = () => p.evaluate(() => { const o = Ext.ComponentQuery.query('createurmassifdetail')[0];
      return { lignes: o.storeResultats.getCount(), message: o.down('#cmMessage').el.dom.textContent }; });
    const s1 = await rechercher(nom);
    const e1 = await etatCm();
    ok('Créateur massif, recherche « ' + nom + ' » : liste chargée', s1 === 200 && e1.lignes > 0, JSON.stringify([s1, e1]));
    const s2 = await rechercher(nom + '😀');
    const e2 = await etatCm();
    const vu2 = await p.locator('text=' + MOTIF.source).filter({ visible: true }).count().catch(() => 0);
    ok('Créateur massif, recherche avec emoji : refus HTTP 400, motif affiché et visible', s2 === 400 && MOTIF.test(e2.message) && vu2 >= 1, JSON.stringify([s2, e2, vu2]));
    ok('Créateur massif : la liste précédente est vidée, sans fenêtre', e2.lignes === 0 && (await fenetres()) === 0, JSON.stringify(e2));
    const s3 = await rechercher(nom);
    const e3 = await etatCm();
    ok('Créateur massif, recherche corrigée : liste revenue, motif retiré', s3 === 200 && e3.lignes > 0 && !MOTIF.test(e3.message), JSON.stringify([s3, e3]));

    /* ---- 2. Analyse article, « Autour du produit » ---- */
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('analysearticle', {}));
    await p.waitForFunction(() => Ext.ComponentQuery.query('analysearticle #grilleArticles').length > 0, null, { timeout: 30000 });
    const tab = await p.evaluate(() => Ext.ComponentQuery.query('analysearticle #ongletPaires')[0].tab.el.id);
    await p.click('#' + tab);
    await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('analysearticle #produitAutour')[0]; return c && c.isVisible(true); }, null, { timeout: 30000 });
    const taperAutour = async (texte) => {
      const id = await p.evaluate(() => Ext.ComponentQuery.query('analysearticle #produitAutour')[0].inputEl.dom.id);
      await p.click('#' + id);
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Delete');
      const rep = p.waitForResponse((r) => /produit-search\/fiche/.test(r.url()), { timeout: 30000 });
      await p.keyboard.type(texte, { delay: 60 });
      const r = await rep;
      await p.waitForTimeout(1500);
      return r.status();
    };
    const etatAutour = () => p.evaluate(() => { const c = Ext.ComponentQuery.query('analysearticle #produitAutour')[0];
      return { erreur: c.getActiveError ? c.getActiveError() : '', lignes: c.getStore().getCount(), invalide: c.el.hasCls('x-form-invalid') || c.hasActiveError() }; });
    const a1 = await taperAutour(nom + '😀');
    const ea1 = await etatAutour();
    ok('Analyse article, « Autour du produit » avec emoji : refus HTTP 400, motif sur le champ', a1 === 400 && MOTIF.test(ea1.erreur) && ea1.invalide, JSON.stringify([a1, ea1]));
    ok('Analyse article : liste vide, sans fenêtre', ea1.lignes === 0 && (await fenetres()) === 0, JSON.stringify(ea1));
    const a2 = await taperAutour(nom);
    const ea2 = await etatAutour();
    ok('Analyse article, saisie corrigée : liste revenue, motif retiré', a2 === 200 && ea2.lignes > 0 && !ea2.erreur, JSON.stringify([a2, ea2]));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
