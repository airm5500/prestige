/* CONTRE-VERIFICATION CODEX DU 12/12 : DEUX RISQUES DU COCHAGE « C » (COMPTANT) EN VENTE ASSURANCE, A L'ECRAN.
 *
 * Par l'ecran (compte de test, parametre KEY_LIGNE_COMPTANT_VO a 1), vente assurance d'un client d'essai (70 %) :
 *  A. coches rapprochees : 3 lignes, la 1re cochee ; puis les cases des lignes 2 et 3 cliquees coup sur coup, les deux
 *     PUT retenus puis relaches ensemble (ils arrivent au serveur en meme temps). Attendu : au plus un accepte, au moins
 *     une ligne reste a l'assurance en base, ecran = base ;
 *  B. total perime : vente d'un seul produit, un 2e produit tape ; la relecture des lignes (GET deatails) est retardee de
 *     6 s, et la case de la 1re ligne est cliquee pendant ce temps. Attendu : pas de refus « un seul produit » (la vente
 *     en compte deux en base), coche acceptee par le serveur ;
 *  bilan : aucun mouvement de caisse ni de stock pour les ventes ouvertes.
 * Tout est retire a la fin (audits/commun.js). Lancement seul : node src/test/e2e/vente/test-cochage-concurrent-1212.js
 */
const C = require('../ligne-comptant/commun');
const { ok, q, A } = C;

const PUT = /\/vente\/item\/[^/]+\/comptant/;
async function cellule(p, cip) {
  const id = await p.evaluate(([g, c]) => {
    const grille = Ext.ComponentQuery.query(g)[0];
    const r = grille.getStore().findRecord('intCIP', c, 0, false, true, true);
    const col = grille.headerCt.getGridColumns().filter((x) => x.itemId === 'colComptant')[0];
    if (!r || !col) { return null; }
    const cel = grille.getView().getCell(r, col);
    cel.dom.id = cel.dom.id || ('e2e-cpt-' + Math.random().toString(36).slice(2));
    return cel.dom.id;
  }, [C.GRILLE, cip]);
  if (!id) { throw new Error('Case « C » introuvable : ' + cip); }
  return p.locator('#' + id + ' .x-grid-checkcolumn');
}
async function notes(p) {
  await p.evaluate(() => {
    Array.from(document.querySelectorAll('.vente-toast')).forEach((t) => t.remove());
    window.e2eToasts = [];
    if (!window.e2eToastObs) {
      window.e2eToastObs = new MutationObserver((m) => m.forEach((x) => x.addedNodes.forEach((n) => {
        if (n.classList && n.classList.contains('vente-toast')) { window.e2eToasts.push(n.textContent); } })));
      window.e2eToastObs.observe(document.body, { childList: true });
    }
  });
}
const toasts = (p) => p.evaluate(() => (window.e2eToasts || []).join(' | '));
const ecran = (p) => p.evaluate((g) => { const m = {}; Ext.ComponentQuery.query(g)[0].getStore().each((r) => { m[String(r.get('intCIP'))] = !!r.get('comptant'); }); return m; }, C.GRILLE);

(async () => {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre('KEY_PRIX_REF_CAISSE', '0');
  const TP = A.tiersPayant('CC', '1');
  const P = [];
  for (let i = 0; i < 5; i++) { const x = C.produitSimple(i + 30); x.cip = C.cip(x); P.push(x); }
  A.ouvrirCaisse();
  const s = await A.connecter();
  const { p, api } = s;
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  const ventes = [];
  const base = (id) => { const m = {}; q("SELECT CONCAT(f.int_CIP, ':', d.comptant + 0) FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '" + id + "'")
    .split(/\r?\n/).filter(Boolean).forEach((l) => { const [c, v] = l.split(':'); m[c] = v === '1'; }); return m; };
  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    await A.clientAssure(api, 'CONC', [{ tp: TP, taux: 70 }]);

    /* A. coches rapprochees */
    await C.nouvelleVente(p);
    await C.passerEnAssurance(p);
    await C.choisirClient(p, C.MARQUE + ' CONC');
    await C.saisirBon(p, 1, C.MARQUE + '-BON-CCA');
    for (let i = 0; i < 3; i++) { await C.taperArticle(p, P[i].cip); }
    const vA = await C.venteCourante(p);
    C.noterVente(vA); ventes.push(vA);
    await C.cocher(p, P[0].cip, true);
    await p.waitForTimeout(1500);
    ok('A. Préparation : 3 lignes, la 1re cochée', base(vA)[P[0].cip] === true && Object.values(base(vA)).filter((v) => v).length === 1, JSON.stringify(base(vA)));
    /* les deux PUT sont retenus jusqu'a l'arrivee du second, puis relaches ensemble */
    const retenus = [];
    let relacher;
    const tous = new Promise((r) => { relacher = r; });
    await p.route(PUT, async (route) => { retenus.push(route); if (retenus.length >= 2) { relacher(); } await Promise.race([tous, new Promise((r) => setTimeout(r, 5000))]); await route.continue(); });
    const reponses = [];
    p.on('response', (r) => { if (r.request().method() === 'PUT' && PUT.test(r.url())) { reponses.push(r.json().then((j) => j.success === true, () => null)); } });
    await notes(p);
    const c2 = await cellule(p, P[1].cip), c3 = await cellule(p, P[2].cip);
    await c2.click();
    await c3.click();
    await p.waitForTimeout(7000);
    await p.unroute(PUT);
    const succes = await Promise.all(reponses);
    const bA = base(vA);
    ok('A. Clics coup sur coup sur les lignes 2 et 3 : ' + retenus.length + ' requête(s) envoyée(s) ; au plus une acceptée, au moins une ligne reste à l\'assurance en base',
      succes.filter((x) => x === true).length <= 1 && Object.values(bA).some((v) => !v),
      JSON.stringify({ requetes: retenus.length, succes, base: bA, toasts: await toasts(p) }));
    await p.waitForTimeout(1500);
    const eA = await ecran(p);
    ok('A. Écran = base après les deux clics', Object.keys(bA).every((c) => eA[c] === bA[c]), JSON.stringify({ ecran: eA, base: bA }));

    /* B. total perime pendant la relecture des lignes */
    await C.nouvelleVente(p);
    await C.passerEnAssurance(p);
    await C.choisirClient(p, C.MARQUE + ' CONC');
    await C.saisirBon(p, 1, C.MARQUE + '-BON-CCB');
    await C.taperArticle(p, P[3].cip);
    const vB = await C.venteCourante(p);
    C.noterVente(vB); ventes.push(vB);
    await p.route(/\/vente\/deatails/, async (route) => { await new Promise((r) => setTimeout(r, 6000)); await route.continue().catch(() => {}); });
    const ajout = C.taperArticle(p, P[4].cip).catch((e) => e);
    /* attendre que la 2e ligne soit en base, la grille n'etant pas encore relue */
    for (let i = 0; i < 40 && q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + vB + "'") !== '2'; i++) { await p.waitForTimeout(200); }
    const avant = await p.evaluate((g) => { const st = Ext.ComponentQuery.query(g)[0].getStore(); return { total: st.getTotalCount(), chargees: st.getCount() }; }, C.GRILLE);
    await notes(p);
    const rep = p.waitForResponse((r) => r.request().method() === 'PUT' && PUT.test(r.url()), { timeout: 8000 }).then((r) => r.json(), () => null);
    await (await cellule(p, P[3].cip)).click();
    const put = await rep;
    await p.waitForTimeout(1500);
    const tB = await toasts(p);
    await ajout;
    await p.unroute(/\/vente\/deatails/);
    ok('B. 2e produit en base, grille pas encore relue (' + avant.chargees + ' ligne(s) affichée(s), total ' + avant.total + ') : la case de la 1re ligne n\'est pas refusée « un seul produit »',
      !/seul produit/i.test(tB) && !!put, JSON.stringify({ avant, put, toasts: tB, base: base(vB) }));

    ok('Bilan : aucun mouvement de caisse ni de stock pour les ventes ouvertes', ventes.every((v) => C.mouvements(v) === 'aucun' && C.mouvementsStock(v) === 'aucun'),
      ventes.map((v) => C.mouvements(v) + '/' + C.mouvementsStock(v)).join(' ; '));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', s.erreurs.length === 0 && dialogues.length === 0, s.erreurs.concat(dialogues).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + s.erreurs.join(' | '));
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    await s.b.close();
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
