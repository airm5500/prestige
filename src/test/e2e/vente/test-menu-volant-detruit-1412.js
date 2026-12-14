/* RETOUR DU 14/12 : PLANTAGES DE FIREFOX PAR MANQUE DE MEMOIRE A FERKE (ecran de vente).
 *
 * Par l'ecran, comme un utilisateur : 8 ouvertures d'ecrans par le menu de navigation (sous-menu volant puis clic
 * sur l'ecran), alternativement la vente au comptant et une autre entree du meme menu.
 * Attendu : aucun menu volant ne reste en memoire apres le choix d'un ecran ; le nombre de composants ExtJS et de
 * noeuds du DOM ne grandit pas d'une ouverture a l'autre (au code du 14/12 : +25 composants et ~750 noeuds par
 * ouverture, jamais rendus). Temoin : le menu s'ouvre et l'ecran choisi s'affiche a chaque fois.
 * Tout est retire a la fin (audits/commun.js). Lancement seul : node src/test/e2e/vente/test-menu-volant-detruit-1412.js
 */
const C = require('../ligne-comptant/commun');
const { ok, A } = C;
(async () => {
  const s = await C.connecterEtOuvrirVente();
  const { p } = s;
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Performance.enable');
  const releve = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    return p.evaluate((noeuds) => ({ noeuds, composants: Ext.ComponentManager.getCount(),
      volants: Ext.ComponentQuery.query('menu').filter((x) => !x.isVisible() && x.el && x.el.hasCls('prestige-flyout-menu')).length }), m.Nodes);
  };
  /* autre ecran du meme menu que la vente, pour alterner */
  const autre = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()
    .cascadeBy((n) => { if (!r && n.get('id') === 'cloturerventemanager') { const f = n.parentNode.childNodes.find((x) => x.isLeaf() && x.get('id') !== 'cloturerventemanager'); r = f ? f.get('id') : null; } }); return r; });
  try {
    ok('Témoin : un autre écran existe dans le menu de la vente', !!autre, String(autre));
    const r = [];
    for (let i = 0; i < 8; i++) {
      const ecran = i % 2 ? autre : 'cloturerventemanager';
      await C.ouvrirEcran(p, ecran);
      await p.waitForTimeout(1500);
      const sortie = p.locator('#psv-choix-attente');
      if (await sortie.isVisible().catch(() => false)) { await sortie.click(); await p.waitForTimeout(800); }
      r.push(Object.assign({ ecran }, await releve()));
    }
    console.log(JSON.stringify(r));
    ok('Aucun menu volant ne reste après le choix d\'un écran (8 ouvertures)', r.every((x) => x.volants === 0), r.map((x) => x.volants).join(','));
    /* meme ecran, ouvertures 3 et 7 (apres la mise en route) : pas de croissance */
    const dComp = r[6].composants - r[2].composants, dNoeuds = r[6].noeuds - r[2].noeuds;
    ok('Composants ExtJS stables entre la 3e et la 7e ouverture (écart < 10)', dComp < 10, 'ecart ' + dComp);
    ok('Noeuds du DOM stables entre la 3e et la 7e ouverture (écart < 300)', dNoeuds < 300, 'ecart ' + dNoeuds);
    ok('Témoin : l\'écran choisi est affiché à la dernière ouverture', await p.evaluate((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), r[7].ecran), r[7].ecran);
  } catch (e) {
    ok('Test mené jusqu\'au bout', false, e.message);
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    await s.b.close().catch(() => {});
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
