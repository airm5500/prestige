/* MESURE DE LA MEMOIRE DE L'ECRAN DE VENTE SUR 300 SCANS (14/12, plantages de Firefox par manque de memoire a Ferke).
 *
 * Par l'ecran (compte de test, vente au comptant), comme une douchette : CIP tape vite puis Entree, 10 produits du jeu
 * d'essai tour a tour ; toutes les 10 lectures la vente est terminee comme a la caisse (AFFICHER NET A PAYER, montant
 * recu, TERMINER LA VENTE, ticket non imprime), donc 30 ventes de 10 lectures, sans repasser par le menu.
 * La fuite trouvee le 14/12 (menu volant de la navigation jamais detruit) est couverte par test-menu-volant-detruit-1412.
 * Toutes les 25 lectures, apres un ramasse-miettes force : tas JavaScript utilise, noeuds du DOM, ecouteurs, composants
 * ExtJS, magasins ExtJS, elements caches d'ExtJS. Attendu : pas de croissance reguliere (fuite) d'une vente a l'autre.
 * Tout est retire a la fin (audits/commun.js). Lancement : BASE=... DB_TEST=... node src/test/e2e/vente/mesure-memoire-scans-1412.js
 */
const C = require('../ligne-comptant/commun');
const { ok, A } = C;
const fs = require('fs');

const LECTURES = Number(process.env.LECTURES || 300);
const PAR_VENTE = 10;

async function terminer(p) {
  const net = p.waitForResponse((x) => /\/vente\/net\//.test(x.url()), { timeout: 30000 });
  await C.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn'); await net; await p.waitForTimeout(1000);
  if (await C.vues.texteMessage(p)) { await C.vues.repondre(p, 'ok').catch(() => {}); }
  const r = await C.rail(p);
  await C.vues.cliquer(p, 'doventemanager #contenu #montantRecu'); await p.keyboard.press('Control+A');
  await p.keyboard.type(String(r.net.valeur), { delay: 40 }); await p.keyboard.press('Tab'); await p.waitForTimeout(500);
  const clo = p.waitForResponse((x) => /\/vente\/cloturer\//.test(x.url()), { timeout: 120000 });
  await C.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const rc = await clo; if (!rc.ok() || (await rc.json().catch(() => ({}))).success === false) { throw new Error('Clôture refusée : HTTP ' + rc.status()); } await p.waitForTimeout(1500);
  const m = await C.vues.texteMessage(p); if (/imprimer le ticket/i.test(m)) { await C.vues.repondre(p, 'no'); }
  await p.waitForTimeout(1500);
  if (!(await C.venteCourante(p))) { await C.vues.cliquer(p, 'cloturerventemanager #addBtn').catch(() => {}); await p.waitForTimeout(1500); }
}
async function scanner(p, cipProduit) {
  await C.vues.cliquer(p, C.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cipProduit, { delay: 8 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(assurance|item|vno)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  const ra = await rep; if (!ra.ok() || (await ra.json().catch(() => ({}))).success === false) { throw new Error('Lecture refusée : HTTP ' + ra.status()); }
  await p.waitForTimeout(700);
}

(async () => {
  const produits = [];
  for (let i = 0; i < 10; i++) { const P = C.produitSimple(60 + i); P.cip = C.cip(P); produits.push(P); }
  A.ouvrirCaisse();
  const s = await C.connecterEtOuvrirVente();
  const { p } = s;
  p.on('dialog', (d) => { d.dismiss().catch(() => {}); });
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Performance.enable');
  const releves = [];
  const relever = async (n) => {
    await cdp.send('HeapProfiler.collectGarbage');
    await p.waitForTimeout(500);
    await cdp.send('HeapProfiler.collectGarbage');
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
    const ext = await p.evaluate(() => ({ composants: Ext.ComponentManager.getCount(),
      magasins: Ext.data.StoreManager.getCount(), cache: Object.keys(Ext.cache || {}).length }));
    const r = { lectures: n, tasMo: Math.round(m.JSHeapUsedSize / 1048576 * 10) / 10, noeuds: m.Nodes,
      ecouteurs: m.JSEventListeners, documents: m.Documents, ...ext };
    releves.push(r); console.log(JSON.stringify(r));
  };
  try {
    await relever(0);
    for (let n = 1; n <= LECTURES; n++) {
      await scanner(p, produits[(n - 1) % produits.length].cip);
      if (n % PAR_VENTE === 0) { C.noterVente(await C.venteCourante(p)); await terminer(p); }
      if (n % 25 === 0) { await relever(n); }
    }
    /* croissance par 100 lectures : pente des moindres carres sur les releves apres les 50 premieres lectures */
    const pente = (cle) => { const pts = releves.filter((r) => r.lectures >= 50); const nb = pts.length;
      const mx = pts.reduce((a, r) => a + r.lectures, 0) / nb, my = pts.reduce((a, r) => a + r[cle], 0) / nb;
      return 100 * pts.reduce((a, r) => a + (r.lectures - mx) * (r[cle] - my), 0) / pts.reduce((a, r) => a + (r.lectures - mx) ** 2, 0); };
    const bilan = { tasMoPar100: +pente('tasMo').toFixed(2), noeudsPar100: Math.round(pente('noeuds')),
      ecouteursPar100: Math.round(pente('ecouteurs')), composantsPar100: Math.round(pente('composants')),
      magasinsPar100: +pente('magasins').toFixed(1), cachePar100: Math.round(pente('cache')) };
    console.log('BILAN ' + JSON.stringify(bilan));
    fs.writeFileSync(process.env.SORTIE || 'mesure-memoire-scans.json', JSON.stringify({ releves, bilan }, null, 1));
    ok('Tas JavaScript : moins de 2 Mo de plus par 100 lectures', bilan.tasMoPar100 < 2, JSON.stringify(bilan));
    ok('Noeuds du DOM : moins de 500 de plus par 100 lectures', bilan.noeudsPar100 < 500, JSON.stringify(bilan));
    ok('Composants ExtJS : moins de 20 de plus par 100 lectures', bilan.composantsPar100 < 20, JSON.stringify(bilan));
  } catch (e) {
    ok('Mesure menee jusqu au bout', false, e.message);
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    await s.b.close().catch(() => {});
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
