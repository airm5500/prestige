/* MESURE DE LA MEMOIRE DE L'ECRAN DE VENTE SUR LE PARCOURS DE SANWI (14/12 : frappe degradee 2 a 3 h apres
 * l'ouverture de la page sur les trois caisses, retablie par un nouvel onglet ; ANALYSE_LENTEUR_SANWI_2026-12-14.md).
 *
 * Par l'ecran (compte de test, vente au comptant), comme les caissieres de sanwi :
 *  - premiere ligne cherchee par le nom (12 lettres tapees, sa ligne descendue au clavier, Entree), quantite 2 tapee puis Entree ;
 *  - lignes suivantes lues par leur CIP puis Entree ;
 *  - une vente sur 4 : mode de reglement WAVE choisi, fenetre du client annulee, puis Especes remis (Mobile Money) ;
 *  - une vente sur 5 : bouton « Assurance » puis « Au comptant » avant la premiere ligne (changement de type) ;
 *  - AFFICHER NET A PAYER, montant recu tape chiffre par chiffre, TERMINER LA VENTE, ticket non imprime ;
 *  - toutes les 15 ventes : l'ecran de vente est rouvert par le menu (une dizaine de fois par demi-journee a sanwi).
 * Toutes les 10 ventes, apres un ramasse-miettes force : tas JavaScript, noeuds, ecouteurs, composants, magasins, cache.
 * Attendu : pas de croissance reguliere d'une vente a l'autre. Tout est retire a la fin (audits/commun.js).
 * Lancement : BASE=... DB_TEST=... E2E_BASE_LIBRE=1 node src/test/e2e/vente/test-memoire-parcours-sanwi-1412.js
 * VENTES (150 par defaut), REOUVERTURE (15), SORTIE (fichier json des releves).
 */
const C = require('../ligne-comptant/commun');
const { ok, A, q, exec } = C;
const fs = require('fs');

const VENTES = Number(process.env.VENTES || 150);
const REOUVERTURE = Number(process.env.REOUVERTURE || 15);
const LIGNES = 3;

const verifier = async (rep, quoi) => { if (!rep.ok() || (await rep.json().catch(() => ({}))).success === false) { throw new Error(quoi + ' refusée : HTTP ' + rep.status()); } };

async function parNom(p, P) {
  await C.vues.cliquer(p, C.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(P.debutNom, { delay: 60 });
  /* liste du champ article ouverte avec au moins une ligne */
  await p.waitForFunction((r) => { const c = Ext.ComponentQuery.query(r)[0]; const pk = c && c.picker;
    return pk && pk.isVisible() && c.getStore().getCount() > 0 && !c.getStore().isLoading(); }, C.CHAMP_PRODUIT, { timeout: 30000 });
  await p.waitForTimeout(300);
  /* la ligne du produit du jeu d'essai, descendue au clavier comme a la caisse (d'autres articles ont le meme debut) */
  const rang = await p.evaluate(([r, id]) => Ext.ComponentQuery.query(r)[0].getStore()
    .findBy((x) => Object.values(x.data).indexOf(id) !== -1), [C.CHAMP_PRODUIT, P.id]);
  if (rang < 0) { throw new Error('Produit absent de la liste : ' + P.debutNom); }
  for (let i = 0; i < rang; i++) { await p.keyboard.press('ArrowDown'); await p.waitForTimeout(80); }
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => { const q = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0];
    return q && q.inputEl && document.activeElement === q.inputEl.dom; }, null, { timeout: 15000 });
  await p.keyboard.press('Control+A');
  await p.keyboard.type('2', { delay: 60 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(assurance|item|vno)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await verifier(await rep, 'Ajout par le nom');
  await p.waitForTimeout(700);
}
async function parCip(p, P) {
  await C.vues.cliquer(p, C.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(P.cip, { delay: 8 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(assurance|item|vno)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await verifier(await rep, 'Lecture');
  await p.waitForTimeout(700);
}
async function changerMode(p) {
  await C.vues.choisir(p, 'doventemanager #contenu #typeReglement', 'WAVE');
  /* fenetre « Ajouter un client a la vente » (client requis en Mobile Money) : Annuler, puis retour en especes */
  const fen = p.locator('.x-window').filter({ hasText: 'AJOUTER UN CLIENT A LA VENTE' }).filter({ visible: true }).first();
  await fen.waitFor({ state: 'visible', timeout: 15000 });
  await p.waitForTimeout(600);
  await fen.getByText('Annuler', { exact: true }).click();
  await fen.waitFor({ state: 'hidden', timeout: 15000 });
  await p.waitForTimeout(800);
  await C.vues.choisir(p, 'doventemanager #contenu #typeReglement', 'Especes');
  await p.waitForTimeout(800);
}
async function terminer(p) {
  const net = p.waitForResponse((x) => /\/vente\/net\//.test(x.url()), { timeout: 30000 });
  await C.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn'); await net; await p.waitForTimeout(1000);
  if (await C.vues.texteMessage(p)) { await C.vues.repondre(p, 'ok').catch(() => {}); }
  const r = await C.rail(p);
  await C.vues.cliquer(p, 'doventemanager #contenu #montantRecu'); await p.keyboard.press('Control+A');
  /* montant arrondi au millier superieur, tape chiffre par chiffre comme a la caisse (monnaie rendue) */
  await p.keyboard.type(String(Math.ceil(r.net.valeur / 1000) * 1000), { delay: 120 }); await p.keyboard.press('Tab'); await p.waitForTimeout(500);
  const clo = p.waitForResponse((x) => /\/vente\/cloturer\//.test(x.url()), { timeout: 120000 });
  await C.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  await verifier(await clo, 'Clôture'); await p.waitForTimeout(1500);
  const m = await C.vues.texteMessage(p); if (/imprimer le ticket/i.test(m)) { await C.vues.repondre(p, 'no'); }
  await p.waitForTimeout(1500);
  if (!(await C.venteCourante(p))) { await C.vues.cliquer(p, 'cloturerventemanager #addBtn').catch(() => {}); await p.waitForTimeout(1500); }
}

(async () => {
  const produits = [];
  for (let i = 0; i < 9; i++) {
    const P = C.produitSimple(70 + i); P.cip = C.cip(P);
    P.debutNom = q("SELECT LEFT(TRIM(str_NAME), 12) FROM t_famille WHERE lg_FAMILLE_ID = '" + P.id + "'");
    /* 150 ventes de 4 unites : stock large (remis a l'origine par le nettoyage, comme les 50 de produitSimple) */
    exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 2000, int_NUMBER = 2000 WHERE lg_FAMILLE_ID = '" + P.id + "' AND lg_EMPLACEMENT_ID = '1'");
    produits.push(P);
  }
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
    const ext = await p.evaluate(() => ({ composants: Ext.ComponentManager.getCount(), idExt: Ext.idSeed,
      attaches: document.getElementsByTagName('*').length,
      magasins: Ext.data.StoreManager.getCount(), cache: Object.keys(Ext.cache || {}).length }));
    const r = { ventes: n, tasMo: Math.round(m.JSHeapUsedSize / 1048576 * 10) / 10, noeuds: m.Nodes,
      ecouteurs: m.JSEventListeners, documents: m.Documents, ...ext };
    releves.push(r); console.log(JSON.stringify(r));
    /* DIAG=1 : elements attaches par classe et composants par type, pour trouver ce qui reste d'une vente a l'autre */
    if (process.env.DIAG) {
      r.parClasse = await p.evaluate(() => { const h = {}; for (const e of document.getElementsByTagName('*')) {
        const k = e.tagName + '.' + String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).split(/\s+/).filter((c) => !/\d/.test(c)).slice(0, 3).join('.');
        h[k] = (h[k] || 0) + 1; } return h; });
      r.parType = await p.evaluate(() => { const h = {}; Ext.ComponentManager.all.each((id, c) => { h[c.xtype || c.$className] = (h[c.xtype || c.$className] || 0) + 1; }); return h; });
    }
  };
  try {
    await relever(0);
    for (let n = 1; n <= VENTES; n++) {
      if (n % 5 === 0) { await C.choisirType(p, 'Assurance', '2'); await C.choisirType(p, 'Au comptant', '1'); }
      for (let l = 0; l < LIGNES; l++) {
        const P = produits[(n * LIGNES + l) % produits.length];
        if (l === 0) { await parNom(p, P); } else { await parCip(p, P); }
      }
      if (n % 4 === 0) { await changerMode(p); }
      C.noterVente(await C.venteCourante(p));
      await terminer(p);
      if (n % 10 === 0) { await relever(n); }
      if (n % REOUVERTURE === 0 && n < VENTES) { await C.nouvelleVente(p); }
    }
    /* croissance par 100 ventes : pente des moindres carres apres les 20 premieres ventes */
    const pente = (cle) => { const pts = releves.filter((r) => r.ventes >= 20); const nb = pts.length;
      const mx = pts.reduce((a, r) => a + r.ventes, 0) / nb, my = pts.reduce((a, r) => a + r[cle], 0) / nb;
      return 100 * pts.reduce((a, r) => a + (r.ventes - mx) * (r[cle] - my), 0) / pts.reduce((a, r) => a + (r.ventes - mx) ** 2, 0); };
    const bilan = { tasMoPar100: +pente('tasMo').toFixed(2), noeudsPar100: Math.round(pente('noeuds')),
      ecouteursPar100: Math.round(pente('ecouteurs')), composantsPar100: Math.round(pente('composants')),
      idExtPar100: Math.round(pente('idExt')), magasinsPar100: +pente('magasins').toFixed(1), cachePar100: Math.round(pente('cache')) };
    console.log('BILAN ' + JSON.stringify(bilan));
    if (process.env.DIAG) {
      const a = releves.find((r) => r.ventes >= 10), b = releves[releves.length - 1];
      for (const cle of ['parClasse', 'parType']) {
        const d = Object.keys({ ...a[cle], ...b[cle] }).map((k) => [k, (b[cle][k] || 0) - (a[cle][k] || 0)]).filter((x) => x[1]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
        console.log('DIAG ' + cle + ' de ' + a.ventes + ' a ' + b.ventes + ' ventes : ' + JSON.stringify(d.slice(0, 25)));
      }
    }
    fs.writeFileSync(process.env.SORTIE || 'mesure-memoire-parcours-sanwi.json', JSON.stringify({ releves, bilan }, null, 1));
    ok('Tas JavaScript : moins de 2 Mo de plus par 100 ventes', bilan.tasMoPar100 < 2, JSON.stringify(bilan));
    ok('Noeuds du DOM : moins de 500 de plus par 100 ventes', bilan.noeudsPar100 < 500, JSON.stringify(bilan));
    ok('Composants ExtJS : moins de 20 de plus par 100 ventes', bilan.composantsPar100 < 20, JSON.stringify(bilan));
  } catch (e) {
    ok('Mesure menee jusqu au bout', false, e.message);
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    await s.b.close().catch(() => {});
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
