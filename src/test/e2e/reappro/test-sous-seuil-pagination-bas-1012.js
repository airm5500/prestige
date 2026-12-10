/* SUGGESTIONS, FENETRE « SOUS SEUIL, A DECIDER » : PAGINATION AUSSI EN BAS (retours du 10/12, point 4).
 *
 * Constat de l'utilisateur : la pagination (« Précédent », « Page x / y · n produit(s) », « Suivant ») n'est qu'en
 * haut ; une fois la liste defilee jusqu'en bas, on ne peut pas passer a la page suivante sans remonter.
 *
 * Par les vues (menu des suggestions, bouton « Sous seuil, à décider », molette, clics), a 1280 x 600 et 1366 x 768 :
 *  1. liste defilee jusqu'en bas a la molette : un « Suivant » et le recapitulatif sont visibles en bas, dans la
 *     fenetre et non recouverts, sans remonter ; le recapitulatif du bas = celui du haut ;
 *  2. clic sur le « Suivant » du bas : page 2 (d'autres produits), les deux recapitulatifs disent « Page 2 » ;
 *  3. clic sur le « Précédent » du bas : retour en page 1, memes produits qu'au depart ;
 *  4. en page 1, « Précédent » du bas inactif comme celui du haut ; en derniere page, « Suivant » du bas inactif ;
 *  5. « Tous » puis recherche : le recapitulatif du bas suit celui du haut (total de la base) ;
 *  6. bilan : rien n'est ecrit (suggestions, reports, fiches) ; aucune erreur JavaScript, aucune autre fenetre.
 * Lecture seule : aucun jeu d'essai.
 *   BASE=http://localhost:12080/prestige DB_TEST=moaye E2E_BASE_LIBRE=1 node src/test/e2e/reappro/test-sous-seuil-pagination-bas-1012.js
 */
const L = require('../ligne-comptant/commun');
const { A, ok, q } = L;
const F = '.ss-fenetre';

const empreinte = () => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_suggestion_order), (SELECT COUNT(*) FROM t_suggestion_order_details),"
  + " (SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_suggestion_order_details), (SELECT COUNT(*) FROM t_famille WHERE COALESCE(bool_SUGGERABLE, 1) = 0),"
  + " (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sous_seuil_report'))");

(async () => {
  let sess = null;
  try {
    const avant = empreinte();
    sess = await A.connecter();
    const p = sess.p;
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await L.ouvrirEcran(p, 'i_sugg_manager');
    const b = p.locator('.x-btn').filter({ visible: true, hasText: 'Sous seuil, à décider' }).first();
    await b.waitFor({ timeout: 30000 });
    await p.evaluate(() => { window.e2eFenetres = []; Ext.util.Observable.observe(Ext.window.Window, { show: (w) => { if (!/ss-fenetre/.test(w.cls || '')) { window.e2eFenetres.push(String(w.title || w.cls || w.xtype)); } } }); });
    const lu = () => p.evaluate(() => { const d = document.querySelector('.ss-fenetre'); if (!d) { return null; }
      const t = (e) => (e ? e.textContent.trim() : null);
      const bas = d.querySelector('.ss-pages-bas');
      return { haut: t(d.querySelector('.eq-filtres [data-page]')), bas: t(bas && bas.querySelector('[data-page]')),
        hautPrec: !!d.querySelector('.eq-filtres [data-action="precedent"][disabled]'), hautSuiv: !!d.querySelector('.eq-filtres [data-action="suivant"][disabled]'),
        basPrec: bas ? !!bas.querySelector('[data-action="precedent"][disabled]') : null, basSuiv: bas ? !!bas.querySelector('[data-action="suivant"][disabled]') : null,
        lignes: Array.from(d.querySelectorAll('tr[data-ligne]')).map((tr) => tr.getAttribute('data-ligne')) }; });
    const apres = async (geste) => { const rep = p.waitForResponse((r) => /sous-seuil\/liste/.test(r.url()), { timeout: 120000 }); rep.catch(() => {}); await geste(); await rep; await p.waitForTimeout(500); return lu(); };
    /* element du bas : dans la fenetre, dans l'ecran, non recouvert (il recoit le clic) */
    const accessible = (sel) => p.evaluate((s) => { const d = document.querySelector('.ss-fenetre'); const e = d && d.querySelector(s); if (!e) { return { present: false }; }
      const r = e.getBoundingClientRect(), f = d.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { present: true, dansFenetre: r.top >= f.top && r.bottom <= f.bottom && r.left >= f.left && r.right <= f.right, dansEcran: r.bottom <= innerHeight && r.right <= innerWidth && r.top >= 0,
        recoit: !!x && (x === e || e.contains(x)), haut: Math.round(r.top), bas: Math.round(r.bottom) }; }, sel);
    const molette = async () => { const box = await p.locator(F + ' .vc-tableau').boundingBox(); await p.mouse.move(box.x + box.width / 2, Math.min(box.y + 80, 400));
      for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 600); await p.waitForTimeout(30); } await p.waitForTimeout(400);
      return p.evaluate(() => { const c = document.querySelector('.ss-fenetre .vc-corps'); return { enBas: c.scrollTop + c.clientHeight >= c.scrollHeight - 2, defile: c.scrollHeight > c.clientHeight }; }); };

    for (const [w, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(800);
      let r = await apres(() => b.click());
      const total = Number(((r.haut || '').match(/· (\d+) produit/) || [])[1] || 0);
      ok(`[${w}x${h}] Précondition : plus d'une page de produits (sinon rien à paginer)`, total > 50, r.haut);
      const m = await molette();
      ok(`[${w}x${h}] 1. Liste défilée jusqu'en bas à la molette`, m.enBas && m.defile, JSON.stringify(m));
      const suiv = await accessible('.ss-pages-bas [data-action="suivant"]');
      const recap = await accessible('.ss-pages-bas [data-page]');
      ok(`[${w}x${h}] 1. En bas, sans remonter : « Suivant » visible, dans la fenêtre, non recouvert`, suiv.present && suiv.dansFenetre && suiv.dansEcran && suiv.recoit, JSON.stringify(suiv));
      ok(`[${w}x${h}] 1. En bas : récapitulatif visible, identique à celui du haut`, recap.present && recap.dansFenetre && recap.dansEcran && r.bas === r.haut, JSON.stringify({ recap, haut: r.haut, bas: r.bas }));
      ok(`[${w}x${h}] 4. Page 1 : « Précédent » du bas inactif comme celui du haut, « Suivant » actif`, r.basPrec === true && r.hautPrec === true && r.basSuiv === false && r.hautSuiv === false, JSON.stringify(r));
      const page1 = r.lignes;
      if (!suiv.present) { await p.keyboard.press('Escape'); await p.waitForTimeout(600); continue; }
      r = await apres(() => p.click(F + ' .ss-pages-bas [data-action="suivant"]'));
      ok(`[${w}x${h}] 2. « Suivant » du bas : page 2, d'autres produits, les deux récapitulatifs disent « Page 2 »`, /^Page 2 \//.test(r.haut) && r.bas === r.haut && r.lignes.length > 0 && r.lignes[0] !== page1[0] && !r.lignes.some((x) => page1.includes(x)),
        JSON.stringify({ haut: r.haut, bas: r.bas, n: r.lignes.length }));
      await molette();
      const prec = await accessible('.ss-pages-bas [data-action="precedent"]');
      ok(`[${w}x${h}] 3. En bas de la page 2 : « Précédent » visible et non recouvert`, prec.present && prec.dansFenetre && prec.dansEcran && prec.recoit, JSON.stringify(prec));
      r = await apres(() => p.click(F + ' .ss-pages-bas [data-action="precedent"]'));
      ok(`[${w}x${h}] 3. « Précédent » du bas : retour en page 1, mêmes produits qu'au départ`, /^Page 1 \//.test(r.haut) && r.bas === r.haut && r.lignes.join() === page1.join(), r.haut + ' / ' + r.bas);
      await p.click(F + ' [data-action="fermer"]');
      await p.waitForTimeout(800);
    }

    /* 4 : derniere page (vendus depuis 30 jours) atteinte par le « Suivant » du bas ; 5 : « Tous » */
    let r = await apres(() => b.click());
    const pages = Number(((r.haut || '').match(/\/ (\d+)/) || [])[1] || 1);
    for (let i = 1; i < pages && i < 30; i++) { r = await apres(() => p.click(F + ' .ss-pages-bas [data-action="suivant"]')); }
    ok('4. Dernière page atteinte par le « Suivant » du bas : « Suivant » inactif en haut et en bas, récapitulatifs égaux', r.basSuiv === true && r.hautSuiv === true && r.bas === r.haut && new RegExp('^Page ' + pages + ' /').test(r.haut), JSON.stringify({ haut: r.haut, bas: r.bas, basSuiv: r.basSuiv }));
    r = await apres(() => p.click(F + ' [data-action="tous"]'));
    const nTous = Number(((r.haut || '').match(/· (\d+) produit/) || [])[1] || 0);
    ok('5. « Tous » : récapitulatif du bas = haut, retour en page 1', r.bas === r.haut && nTous > 0 && /^Page 1 \//.test(r.haut), r.haut + ' / ' + r.bas);
    r = await apres(async () => { await p.click(F + ' input[data-recherche]'); await p.keyboard.press('Control+A'); await p.keyboard.type('ZZ-AUCUN-PRODUIT-1012', { delay: 10 }); await p.keyboard.press('Enter'); });
    ok('5. Recherche sans résultat : ni pagination du bas ni tableau (message « Aucun produit »)', r.bas === null && r.lignes.length === 0, JSON.stringify(r));
    await p.click(F + ' [data-action="fermer"]');

    ok('6. Bilan : rien d\'écrit (suggestions, quantités, fiches « suggérables »)', empreinte() === avant, avant + ' -> ' + empreinte());
    const autres = await p.evaluate(() => window.e2eFenetres);
    ok('6. Aucune autre fenêtre ouverte, aucune erreur JavaScript', autres.length === 0 && sess.erreurs.length === 0, JSON.stringify({ autres, erreurs: sess.erreurs }));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await Promise.race([sess.b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]); }
    process.exitCode = A.bilan() ? 1 : 0;
  }
})();
