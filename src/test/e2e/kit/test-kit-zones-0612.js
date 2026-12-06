/* RETOUR DU 06/12/2026, KIT, POINT 1 : la zone « Versions » de la fiche du kit, sous la grille des produits, etait
 * ecrasee en bas (titre et en-tetes seulement, la ligne coupee) ; « VERSION » et « DISPONIBLE » coupes dans la liste.
 *
 * Parcours de l'ecran : menu Kits ouvert par le volet, kit d'essai (deux versions, trois produits) cherche par son
 * code puis clique dans la liste ; fiche ouverte. Controle reutilisable outils/zones-visibles.js a 1280 x 600,
 * 1280 x 720, 1366 x 768 et 1920 x 1080 : aucune zone ecrasee, coupee ou recouverte, aucun titre de colonne coupe ;
 * les deux lignes de « Versions » entierement visibles ; boutons du bas visibles et non recouverts.
 * Jeu d'essai : kits ZZK... retires a la fin.
 *   BASE=http://localhost:17090/prestige node src/test/e2e/kit/test-kit-zones-0612.js
 */
const K = require('./commun-kit');
const Z = require('../outils/zones-visibles');
const { L, A, q, exec, ok, vues } = K;

const ECRAN = 'kitsmanager';

/* lignes de la grille de la fiche entierement visibles (dans la vue et dans la fenetre) ; [] si la grille est masquee */
const lignesVisibles = (p, grille) => p.evaluate((s) => {
  const g = Ext.ComponentQuery.query('kitsmanager ' + s)[0];
  if (!g || !g.isVisible(true)) { return []; }
  const v = g.getView().el.dom.getBoundingClientRect();
  return Array.from(g.getView().el.dom.querySelectorAll('.x-grid-row')).map((r) => { const b = r.getBoundingClientRect();
    return b.height > 0 && b.top >= v.top - 1 && b.bottom <= v.bottom + 1 && b.bottom <= innerHeight; });
}, grille);
/* clic sur l'onglet « Versions » de la fiche s'il existe (avant le 06/12, la grille etait sous celle des produits) */
async function montrerVersions(p) {
  const onglet = p.locator('.x-tab:visible').filter({ hasText: /^\s*Versions/ }).first();
  if (await onglet.count()) { await onglet.click(); await p.waitForTimeout(500); }
}

(async () => {
  let sess = null;
  try {
    K.nettoyerKits();
    K.accorderDroits();
    const P = [L.produitSimple(61), L.produitSimple(62), L.produitSimple(63)];
    const code = K.PREFIXE + 'Z' + Date.now().toString().slice(-6);
    exec(`INSERT INTO kit (version, code, code_actif, libelle, statut, origine, cree_le) VALUES (1, '${code}', NULL, 'Kit zones essai', 'ARCHIVE', 'MAIN', NOW() - INTERVAL 1 DAY)`);
    const v1 = q(`SELECT id FROM kit WHERE code = '${code}' AND version = 1`);
    exec(`INSERT INTO kit (kit_racine_id, version, code, code_actif, libelle, statut, origine, cree_le) VALUES (${v1}, 2, '${code}', '${code}', 'Kit zones essai', 'ACTIF', 'MAIN', NOW())`);
    const v2 = q(`SELECT id FROM kit WHERE code = '${code}' AND version = 2`);
    [v1, v2].forEach((k) => P.forEach((x, i) => exec(`INSERT INTO kit_composant (kit_id, lg_FAMILLE_ID, quantite, rang) VALUES (${k}, '${x.id}', ${i + 1}, ${i})`)));

    sess = await A.connecter();
    const p = sess.p;
    /* l'ecran prend sa taille a l'ouverture : a chaque taille, la page est rechargee et l'ecran rouvert par le menu,
       comme sur un poste a cette resolution */
    const ouvrirFiche = async (w, h) => {
      await p.setViewportSize({ width: w, height: h });
      await p.reload({ waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
      await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
        return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
      await L.ouvrirEcran(p, ECRAN);
      await L.visible(p, ECRAN + ' #kitGrille');
      await vues.cliquer(p, ECRAN + ' #kitRecherche');
      await p.keyboard.type(code, { delay: 20 });
      await p.keyboard.press('Enter');
      const ligne = p.locator('.x-grid-row:visible').filter({ hasText: code }).first();
      await ligne.waitFor({ timeout: 20000 });
      await ligne.click();
      await p.waitForFunction((c) => { const f = Ext.ComponentQuery.query('kitsmanager')[0]; return f.kit && f.kit.code === c && f.versions.getCount() === 2; }, code, { timeout: 20000 });
      await p.waitForTimeout(600);
    };
    await ouvrirFiche(1280, 600);
    ok('Fiche ouverte par un clic dans la liste : trois produits, deux versions', await p.evaluate(() => {
      const f = Ext.ComponentQuery.query('kitsmanager')[0]; return f.composants.getCount() === 3 && f.versions.getCount() === 2; }));

    for (const [w, h] of Z.TAILLES) {
      if (w !== 1280 || h !== 600) { await ouvrirFiche(w, h); }
      const d = await Z.controler(p, ECRAN);
      ok(`[${w}x${h}] Kits, fiche (produits) : aucune zone écrasée, coupée ou recouverte, aucun titre de colonne coupé`, d.length === 0, Z.resume(d));
      ok(`[${w}x${h}] Produits du kit : les 3 lignes entièrement visibles`, (await lignesVisibles(p, '#kitComposants')).filter(Boolean).length === 3,
        JSON.stringify(await lignesVisibles(p, '#kitComposants')));
      await montrerVersions(p);
      const d2 = await Z.controler(p, ECRAN);
      ok(`[${w}x${h}] Kits, fiche (versions) : aucune zone écrasée, coupée ou recouverte, aucun titre de colonne coupé`, d2.length === 0, Z.resume(d2));
      /* les deux lignes de « Versions », entieres dans la partie visible de la grille */
      const ver = await lignesVisibles(p, '#kitVersions');
      ok(`[${w}x${h}] « Versions » : les 2 lignes entièrement visibles`, ver.length === 2 && ver.every(Boolean), JSON.stringify(ver));
      for (const [nom, s] of [['Enregistrer', '#kitEnregistrer'], ['Désactiver', '#kitActiver'], ['Fermer la fiche', '#kitFermer']]) {
        const c = await K.cliquable(p, ECRAN + ' #kitFiche ' + s);
        ok(`[${w}x${h}] « ${nom} » visible, dans l'écran, non recouvert`, c.present && c.dedans && c.recoit, JSON.stringify(c));
      }
    }
    /* clic sur la version 1 dans « Versions » : la fiche passe a la version archivee (la zone recoit le clic) */
    await ouvrirFiche(1280, 600);
    await montrerVersions(p);
    await p.locator('#' + await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager #kitVersions')[0].getId()) + ' .x-grid-row').filter({ hasText: /Archiv/ }).first().click();
    await p.waitForFunction((id) => { const f = Ext.ComponentQuery.query('kitsmanager')[0]; return f.kit && String(f.kit.id) === String(id); }, v1, { timeout: 15000 }).catch(() => {});
    ok('[1280x600] Clic sur la version 1 dans « Versions » : fiche de la version archivée', await p.evaluate((id) => String(Ext.ComponentQuery.query('kitsmanager')[0].kit.id) === String(id), v1));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e && e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { K.nettoyerKits(); A.nettoyer(); } catch (e) { console.log('nettoyage : ' + e.message); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
