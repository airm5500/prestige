/* DEFAUT DU 12/12 (POINT 2) : VENTE ASSURANCE SUR PLUSIEURS PAGES, COCHAGE « C » (COMPTANT) JUGE SUR LA SEULE PAGE AFFICHEE.
 *
 * Constat de l'officine : vente assurance de 14 lignes (10 sur la page 1, 4 sur la page 2). Quelques lignes cochees
 * « comptant » sur la page 1, puis les 4 lignes de la page 2 : le systeme annonce « Toutes les lignes seraient au
 * comptant : passez la vente au comptant » alors que seule la page 2 est entierement cochee.
 *
 * Par l'ecran (compte de test, 1280 x 600, parametre KEY_LIGNE_COMPTANT_VO a 1), vente assurance d'un client d'essai a
 * un tiers-payant (70 %), articles tapes par leur CIP, pages changees par la barre de pages de la grille, case « C »
 * cliquee :
 *  A. 11 lignes (page 2 = 1 ligne) : la ligne seule de la page 2 se coche (ce n'est pas une « vente d'un seul
 *     produit »), puis se decoche ;
 *  B. 14 lignes (10 + 4), pages de prix differents :
 *     B1. 3 lignes cochees sur la page 1 ;
 *     B2. les 4 lignes de la page 2 cochees (scenario de l'officine) : acceptees, il reste 7 lignes a l'assurance ;
 *     B3. page 2 decochee, puis les 7 autres lignes de la page 1 cochees (une page entiere, 10 lignes) : acceptees ;
 *     B4. 3 lignes de la page 2 cochees, puis la derniere ligne assurance de toute la vente : refusee, message
 *         « Toutes les lignes seraient au comptant », la ligne reste a l'assurance en base ;
 *  a chaque etape : chaque PUT accepte ou refuse comme attendu, cases a l'ecran (sur chaque page) = colonne comptant en
 *  base (toutes les lignes), rail DONT COMPTANT = somme des lignes cochees en base (arrondie a 5), net = part client +
 *  comptant ; bilan : aucun mouvement de caisse ni de stock pour la vente ouverte, aucune ligne en double ;
 *  ergonomie : barre de pages visible dans la fenetre de 600 px ; aucune erreur JavaScript, aucune fenetre du navigateur.
 * Tout est retire a la fin (audits/commun.js). Lancement seul : node src/test/e2e/vente/test-comptant-pages-1212.js
 */
const C = require('../ligne-comptant/commun');
const { ok, q, A, vues } = C;

const arrondi5 = (v) => (v <= 0 ? 0 : (v % 5 === 0 ? v : v + (5 - (v % 5))));
const BARRE = 'doventemanager #contenu #pagingtoolbar pagingtoolbar';

/* lignes de la page affichee : CIP et case « C » ; page courante et nombre total de lignes */
const page = (p) => p.evaluate((g) => {
  const grille = Ext.ComponentQuery.query(g)[0], st = grille.getStore();
  return { page: st.currentPage, total: st.getTotalCount(), lignes: st.getRange().map((r) => ({ cip: String(r.get('intCIP')), comptant: !!r.get('comptant') })) };
}, C.GRILLE);

/* barre de pages : bouton (first, prev, next, last) clique, puis fin du chargement */
async function allerPage(p, numero) {
  for (let essai = 0; essai < 4; essai++) {
    const courant = (await page(p)).page;
    if (courant === numero) { return; }
    const rep = p.waitForResponse((r) => /\/vente\/deatails/.test(r.url()), { timeout: 30000 });
    rep.catch(() => {});
    await vues.cliquer(p, BARRE + (numero === 1 ? ' #first' : ' #next'));
    await rep;
    await p.waitForFunction((g) => !Ext.ComponentQuery.query(g)[0].getStore().isLoading(), C.GRILLE, { timeout: 30000 });
    await p.waitForTimeout(800);
  }
  throw new Error('Page ' + numero + ' non atteinte');
}

/* clic sur la case « C » ; renvoie { put: corps du PUT ou null si aucune requete, toast } */
async function cliquerC(p, cip) {
  const id = await p.evaluate(([g, c]) => {
    const grille = Ext.ComponentQuery.query(g)[0];
    const r = grille.getStore().findRecord('intCIP', c, 0, false, true, true);
    const col = grille.headerCt.getGridColumns().filter((x) => x.itemId === 'colComptant')[0];
    if (!r || !col) { return null; }
    const cellule = grille.getView().getCell(r, col);
    cellule.dom.id = cellule.dom.id || ('e2e-cpt-' + Math.random().toString(36).slice(2));
    return cellule.dom.id;
  }, [C.GRILLE, cip]);
  if (!id) { throw new Error('Case « C » introuvable sur la page affichée : ' + cip); }
  /* bandeaux affiches pendant le clic : notes des leur apparition (ils disparaissent seuls apres 4 s) */
  await p.evaluate(() => {
    Array.from(document.querySelectorAll('.vente-toast')).forEach((t) => t.remove());
    window.e2eToasts = [];
    if (!window.e2eToastObs) {
      window.e2eToastObs = new MutationObserver((m) => m.forEach((x) => x.addedNodes.forEach((n) => {
        if (n.classList && n.classList.contains('vente-toast')) { window.e2eToasts.push(n.textContent); } })));
      window.e2eToastObs.observe(document.body, { childList: true });
    }
  });
  const rep = p.waitForResponse((r) => r.request().method() === 'PUT' && /\/vente\/item\/[^/]+\/comptant/.test(r.url()), { timeout: 8000 })
    .then(async (r) => Object.assign(await r.json().catch(() => ({})), { http: r.status() })).catch(() => null);
  await p.locator('#' + id + ' .x-grid-checkcolumn').click();
  const put = await rep;
  if (put && put.success) {
    await p.waitForResponse((x) => /\/vente\/net\/assurance/.test(x.url()), { timeout: 30000 }).catch(() => {});
  }
  await p.waitForTimeout(1200);
  return { put, toast: await p.evaluate(() => (window.e2eToasts || []).join(' | ')) };
}

(async () => {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre('KEY_PRIX_REF_CAISSE', '0');
  const TP = A.tiersPayant('PG', '1');
  const P = [];
  for (let i = 0; i < 14; i++) { const x = C.produitSimple(i); x.cip = C.cip(x); P.push(x); }
  A.ouvrirCaisse();
  const s = await A.connecter();
  const { p, api } = s;
  await p.setViewportSize({ width: 1280, height: 600 });
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  let venteId = null;
  /* comptant en base, par CIP */
  const base = () => {
    const m = {};
    q("SELECT CONCAT(f.int_CIP, ':', d.comptant + 0) FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
      + " WHERE d.lg_PREENREGISTREMENT_ID = '" + venteId + "'").split(/\r?\n/).filter(Boolean).forEach((l) => { const [c, v] = l.split(':'); m[c] = v === '1'; });
    return m;
  };
  /* page qui porte la ligne `cip` (la grille trie par derniere mise a jour : une ligne change de page) */
  const pageDe = async (cip) => {
    for (let n = 1; n <= 2; n++) { await allerPage(p, n); if ((await page(p)).lignes.some((l) => l.cip === cip)) { return n; } }
    throw new Error('Ligne absente des pages : ' + cip);
  };
  /* cases a l'ecran, toutes pages parcourues, puis retour a la page `fin` ; comparees a la base ligne par ligne */
  const rapprocher = async (etape, fin) => {
    const ecran = {};
    const total = (await page(p)).total;
    for (let n = 1; n <= Math.ceil(total / 10); n++) {
      await allerPage(p, n);
      (await page(p)).lignes.forEach((l) => { ecran[l.cip] = l.comptant; });
    }
    const b = base();
    const ecarts = Object.keys(b).filter((c) => ecran[c] !== b[c]);
    ok(etape + ' : cases « C » à l\'écran (' + Object.keys(ecran).length + ' lignes, toutes pages) = base (' + Object.keys(b).length + ' lignes)',
      Object.keys(ecran).length === Object.keys(b).length && ecarts.length === 0, 'écarts : ' + ecarts.join(',') + ' ; cochées ' + Object.keys(b).filter((c) => b[c]).length);
    const r = await C.rail(p);
    const somme = Number(q("SELECT IFNULL(SUM(int_PRICE), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "' AND comptant = 1"));
    ok(etape + ' : rail DONT COMPTANT = somme des lignes cochées en base (' + somme + ', arrondi à 5) ; net = part client + comptant',
      r.montantComptant === arrondi5(somme) && r.net.valeur === r.partClient.valeur + r.comptant.valeur, JSON.stringify(r));
    if (fin) { await allerPage(p, fin); }
    return b;
  };
  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    await C.nouvelleVente(p);
    await A.clientAssure(api, 'PAGES', [{ tp: TP, taux: 70 }]);
    await C.passerEnAssurance(p);
    await C.choisirClient(p, C.MARQUE + ' PAGES');
    await C.saisirBon(p, 1, C.MARQUE + '-BON-PG');
    for (let i = 0; i < 11; i++) { await C.taperArticle(p, P[i].cip); }
    venteId = await C.venteCourante(p);
    C.noterVente(venteId);
    const nb = () => q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "'");
    ok('Préparation : vente assurance de 11 lignes, prix différents', !!venteId && nb() === '11'
      && new Set(P.slice(0, 11).map((x) => x.pu)).size > 5, venteId + ' ' + nb() + ' lignes ; prix ' + P.map((x) => x.pu).join(','));

    /* A. page 2 d'une seule ligne */
    await allerPage(p, 2);
    const pA = await page(p);
    ok('A. Page 2 : une seule ligne affichée, 11 au total', pA.lignes.length === 1 && pA.total === 11, JSON.stringify(pA));
    const seule = pA.lignes[0].cip;
    let r = await cliquerC(p, seule);
    ok('A. La ligne seule de la page 2 se coche (vente de 11 produits, pas « un seul produit »)', r.put && r.put.success === true
      && !/seul produit/.test(r.toast), JSON.stringify(r));
    await rapprocher('A. coche', 2);
    if (r.put && r.put.success) {
      await pageDe(seule);
      r = await cliquerC(p, seule);
      ok('A. Puis se décoche', r.put && r.put.success === true && base()[seule] === false, JSON.stringify(r));
    }

    /* B. 14 lignes */
    for (let i = 11; i < 14; i++) { await C.taperArticle(p, P[i].cip); }
    ok('B. Préparation : 14 lignes, aucune cochée', nb() === '14' && Object.values(base()).every((v) => !v), nb() + ' ' + JSON.stringify(base()));
    await allerPage(p, 1);
    const page1 = (await page(p)).lignes.map((l) => l.cip);
    await allerPage(p, 2);
    const page2 = (await page(p)).lignes.map((l) => l.cip);
    ok('B. Pages : 10 lignes sur la page 1, 4 sur la page 2, sans recouvrement', page1.length === 10 && page2.length === 4
      && page1.every((c) => !page2.includes(c)), page1.length + ' + ' + page2.length);
    const barre = await p.evaluate((b) => { const t = Ext.ComponentQuery.query(b)[0]; const r = t.getEl().dom.getBoundingClientRect(); return { haut: r.top, bas: r.bottom }; }, BARRE);
    ok('B. Ergonomie : barre de pages visible dans la fenêtre de 600 px', barre.haut >= 0 && barre.bas <= 600, JSON.stringify(barre));

    /* B1. 3 lignes de la page 1 */
    await allerPage(p, 1);
    const res1 = [];
    for (const c of page1.slice(0, 3)) { res1.push(await cliquerC(p, c)); }
    ok('B1. 3 lignes de la page 1 cochées : acceptées', res1.every((x) => x.put && x.put.success === true), JSON.stringify(res1.map((x) => [x.put && x.put.success, x.toast])));
    await rapprocher('B1', 2);

    /* B2. les 4 lignes de la page 2 (scenario de l'officine) */
    const res2 = [];
    for (const c of page2) { res2.push(await cliquerC(p, c)); }
    ok('B2. Les 4 lignes de la page 2 cochées : acceptées (7 lignes restent à l\'assurance sur la page 1)', res2.every((x) => x.put && x.put.success === true),
      JSON.stringify(res2.map((x) => [x.put && x.put.success, x.toast])));
    ok('B2. Aucun message « Toutes les lignes seraient au comptant »', res2.every((x) => !/Toutes les lignes/.test(x.toast)), res2.map((x) => x.toast).join(' | '));
    let b = await rapprocher('B2', 2);
    ok('B2. En base : 7 lignes cochées, 7 à l\'assurance', Object.values(b).filter((v) => v).length === 7, JSON.stringify(b));

    /* B3. tout decoche (chaque ligne retrouvee sur sa page : la grille trie par derniere mise a jour), puis les 10 lignes
       de la page 1 cochees sans changer de page (une page entiere) */
    const res3a = [];
    for (const c of Object.keys(base()).filter((x) => base()[x])) { await pageDe(c); res3a.push(await cliquerC(p, c)); }
    ok('B3. Toutes les lignes décochées', res3a.every((x) => x.put && x.put.success === true) && Object.values(base()).every((v) => !v), JSON.stringify(res3a.map((x) => x.put && x.put.success)));
    await allerPage(p, 2);
    await allerPage(p, 1);
    const pleine = (await page(p)).lignes.map((l) => l.cip);
    const res3 = [];
    for (const c of pleine) { res3.push(await cliquerC(p, c)); }
    ok('B3. Les 10 lignes de la page 1 cochées (page entière) : acceptées, 4 lignes restent à l\'assurance sur la page 2',
      pleine.length === 10 && res3.every((x) => x.put && x.put.success === true), JSON.stringify(res3.map((x) => [x.put && x.put.success, x.toast])));
    b = await rapprocher('B3', 2);
    ok('B3. En base : les 10 lignes de la page 1 cochées, les 4 autres non', pleine.every((c) => b[c]) && Object.values(b).filter((v) => v).length === 10, JSON.stringify(b));

    /* B4. page 2 (les 4 lignes restees a l'assurance) : 3 cochees, puis la derniere ligne assurance de la vente */
    const reste = (await page(p)).lignes.map((l) => l.cip);
    ok('B4. Page 2 : les 4 lignes restées à l\'assurance', reste.length === 4 && reste.every((c) => b[c] === false), JSON.stringify(reste));
    const res4 = [];
    for (const c of reste.slice(0, 3)) { res4.push(await cliquerC(p, c)); }
    ok('B4. 3 lignes de la page 2 cochées : acceptées (1 ligne reste à l\'assurance)', res4.every((x) => x.put && x.put.success === true),
      JSON.stringify(res4.map((x) => [x.put && x.put.success, x.toast])));
    const derniere = await cliquerC(p, reste[3]);
    /* contre-verification Codex : la page affiche 4 lignes sur 14, c'est donc le serveur qui juge (PUT refuse exige) */
    ok('B4. Dernière ligne assurance de toute la vente : refusée par le serveur, message « Toutes les lignes seraient au comptant »',
      !!derniere.put && derniere.put.success === false && /Toutes les lignes seraient au comptant/.test(derniere.toast), JSON.stringify(derniere));
    const caseEcran = (await page(p)).lignes.find((l) => l.cip === reste[3]);
    ok('B4. La ligne refusée reste à l\'assurance (écran et base)', caseEcran && caseEcran.comptant === false && base()[reste[3]] === false, JSON.stringify(caseEcran));
    b = await rapprocher('B4', null);
    ok('B4. En base : 13 lignes cochées, 1 à l\'assurance', Object.values(b).filter((v) => v).length === 13, JSON.stringify(b));

    /* bilan de la vente ouverte */
    ok('Bilan : aucun mouvement de caisse ni de stock pour la vente ouverte, aucune ligne en double, stock inchangé',
      C.mouvements(venteId) === 'aucun' && C.mouvementsStock(venteId) === 'aucun'
      && q("SELECT COUNT(DISTINCT lg_FAMILLE_ID) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "'") === '14'
      && P.every((x) => A.stock(x) === 50), C.mouvements(venteId) + ' ' + C.mouvementsStock(venteId));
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
