/* DEFAUT DU 12/12 (POINT 1, 2E CONSTAT) : VENTE MISE EN ATTENTE, RAPPELEE, REMISE EN ATTENTE -> DISPARAIT.
 *
 * Precision de l'officine : « elle a l'habitude de le faire [...] c'est comme si on met en attente, qu'on rappelle,
 * qu'on remet en attente, elle disparait ». Vente ordinaire de la caisse (pas une prevente), geste repete.
 *
 * Par l'ecran (compte de test, 1280 x 600), le geste de la caissiere : bouton « Ventes en attente » de l'ecran de
 * vente, carte de la vente, « Rappeler cette prévente », puis « Mettre en attente » :
 *  A. vente au comptant (article A x 2) : mise en attente, puis trois fois rappel + remise en attente (au 2e rappel,
 *     article B x 1 ajoute) ; enfin, 130 s d'attente (veille des saisies sans signal : 120 s) ;
 *  B. vente assurance (client d'essai a un tiers-payant 70 %, bon, articles A x 1 et C x 2) : memes rappels ;
 *  C. rappel pendant qu'une autre vente est ouverte avec un produit : « Mettre la vente actuelle en attente et rappeler
 *     l'autre », puis remise en attente de la vente rappelee : les deux ventes sont dans la liste.
 * Apres chaque remise en attente, en base : meme vente (identifiant, reference unique du jour), is_Process, etat
 * « EN_ATTENTE », non annulee, lignes, quantites et montant attendus ; dans la fenetre « Ventes en attente » : la vente y
 * est, une fois ; dans SERVICE CLIENT > Ventes, onglet en attente (recherche par reference) : une fois.
 * Bilan : aucun mouvement de caisse ni de stock, stock inchange ; aucune erreur JavaScript, aucune fenetre du
 * navigateur. Tout est retire a la fin (audits/commun.js).
 * Lancement seul : node src/test/e2e/vente/test-vente-attente-rappels-1212.js
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q } = L;
const { ouvrirMenu, cliquer, texteMessage, repondre } = vues;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const STOCK = 60;
const courante = (p) => p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').current; return c ? c.lgPREENREGISTREMENTID : null; });

async function fermerMessages(p) {
  const vus = [];
  for (let i = 0; i < 4; i++) {
    const t = await texteMessage(p);
    if (!t) { break; }
    vus.push(t);
    await repondre(p, /imprimer le ticket/i.test(t) ? 'no' : 'ok').catch(() => {});
    await p.waitForTimeout(500);
  }
  return vus;
}
/* article par son CIP dans la liste, quantite, Entree */
async function ajouter(p, produit, qte) {
  await cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(produit.cip, { delay: 40 });
  await p.waitForSelector('.x-boundlist-item:visible', { timeout: 20000 });
  await p.locator('.x-boundlist-item:visible').filter({ hasText: produit.cip }).first().click();
  await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 15000 }).catch(() => {});
  await cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #qtyField');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
  const rep = p.waitForResponse((r) => /\/vente\/add\//.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
  await fermerMessages(p);
}
/* « Mettre en attente » (barre de l'ecran de vente) */
async function mettreEnAttente(p) {
  const rep = p.waitForResponse((r) => /vente-saisie\/[^/]+\/attente/.test(r.url()), { timeout: 30000 });
  rep.catch(() => {});
  await cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnStandBy');
  await rep;
  await p.waitForTimeout(2500);
}
/* fenetre « Ventes en attente » (bouton de l'ecran de vente, recherche vide) ; rend le nombre de cartes de la reference */
async function ouvrirFenetre(p) {
  await p.evaluate(() => { const f = Ext.ComponentQuery.query('doventemanager #preventeSearchField')[0]; if (f) { f.setValue(''); } });
  const rep = p.waitForResponse((r) => /ventestats\/preventes\?/.test(r.url()), { timeout: 30000 });
  rep.catch(() => {});
  await cliquer(p, 'doventemanager #preventeSearchBtn');
  await rep;
  await p.waitForSelector('.va .va-liste', { state: 'visible', timeout: 15000 });
  await p.waitForTimeout(800);
}
const cartes = (p, ref) => p.evaluate((r) => Array.from(document.querySelectorAll('.va .va-carte .va-ticket')).filter((x) => x.textContent.trim() === r).length, ref);
async function fermerFenetre(p) {
  const croix = p.locator('.va .vc-croix').first();
  if (await croix.isVisible().catch(() => false)) { await croix.click(); await p.waitForTimeout(500); }
}
async function rappelerParFenetre(p, ref, choix) {
  await ouvrirFenetre(p);
  const n = await cartes(p, ref);
  if (!n) { await fermerFenetre(p); return { n, msg: 'absente de la fenêtre' }; }
  await p.locator('.va .va-carte').filter({ has: p.locator('.va-ticket', { hasText: ref }) }).first().click();
  await p.waitForTimeout(400);
  const rappel = p.waitForResponse((r) => /\/rappel/.test(r.url()) || /vente-saisie\/[^/]+\/(reprendre|rappel)/.test(r.url()), { timeout: 30000 });
  rappel.catch(() => {});
  await p.locator('.va .va-rappeler').first().click();
  if (choix) {
    const b = p.locator('#psv-choix-' + choix);
    await b.waitFor({ state: 'visible', timeout: 10000 });
    await b.click();
  }
  await rappel;
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
    return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(2500);
  return { n, msg: (await fermerMessages(p)).join(' | ') };
}
/* SERVICE CLIENT > Ventes, onglet en attente, recherche par reference : lignes qui portent la reference */
async function listeVentes(p, ref) {
  await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
  const sortie = p.locator('#psv-choix-attente');
  if (await sortie.waitFor({ state: 'visible', timeout: 2000 }).then(() => true).catch(() => false)) { await sortie.click(); }
  await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
  await p.waitForTimeout(800);
  const onglet = p.locator('.x-tab').filter({ hasText: /en attente/i }).filter({ visible: true }).first();
  if (await onglet.count()) { await onglet.click().catch(() => {}); await p.waitForTimeout(500); }
  await cliquer(p, 'cloturerventemanager #query');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(ref, { delay: 15 });
  const rep = p.waitForResponse((r) => /ventestats\/preventes\?/.test(r.url()), { timeout: 30000 });
  rep.catch(() => {});
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1200);
  return p.evaluate((r) => {
    const g = Ext.ComponentQuery.query('cloturerventemanager gridpanel').filter((x) => x.isVisible(true))[0];
    if (!g) { return -1; }
    return Array.from(g.getView().getEl().dom.querySelectorAll('.x-grid-row')).filter((n) => n.innerText.indexOf(r) >= 0).length;
  }, ref);
}
/* retour a un ecran de vente vide (bouton « Ventes en attente » disponible) */
const ecranVente = (p) => L.nouvelleVente(p);

(async () => {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '0');
  const HORS = " AND f.int_PRICE BETWEEN 1000 AND 9000 AND IFNULL(f.is_scheduled, 0) = 0 AND f.int_CIP REGEXP '^[0-9]{6,8}$'"
    + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)';
  const [PA, PB, PC] = [40, 41, 42].map((r) => { const x = A.produit(r, STOCK, HORS); x.cip = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + x.id + "'"); return x; });
  const TP = A.tiersPayant('RP', '1');
  A.ouvrirCaisse();
  const s = await A.connecter();
  const { p, api } = s;
  await p.setViewportSize({ width: 1280, height: 600 });
  await p.context().route(/\/api\/v1\/vente\/ticket\//, (r) => r.abort());
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  /* requetes de l'ecran depuis le dernier rappel (diagnostic d'un echec) */
  let requetes = [];
  p.on('request', (r) => { if (/\/api\//.test(r.url()) && !/ticket|signal/.test(r.url())) { requetes.push(r.method() + ' ' + r.url().replace(/^.*\/api\/v1\//, '') + (r.postData() ? ' ' + String(r.postData()).slice(0, 120) : '')); } });
  const ventes = [];
  const etatBase = (id) => q("SELECT CONCAT_WS('|', str_STATUT, IFNULL(etat_saisie, '-'), b_IS_CANCEL + 0, int_PRICE) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
  const lignes = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_QUANTITY) ORDER BY lg_FAMILLE_ID), '-') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
  const refDe = (id) => q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
  const memeRef = (ref) => q("SELECT COUNT(*) FROM t_preenregistrement WHERE str_REF = '" + ref + "' AND DATE(dt_CREATED) = CURDATE()");
  const attendu = (arts) => arts.map(([x, n]) => x.id + ':' + n).sort().join(',');
  /* controle complet d'une vente remise en attente : base, fenetre, liste des ventes ; laisse un ecran de vente vide */
  const controler = async (etape, v) => {
    const e = etatBase(v.id).split('|');
    ok(etape + ' : en base, même vente en attente (is_Process, EN_ATTENTE, non annulée), référence unique',
      e[0] === 'is_Process' && e[1] === 'EN_ATTENTE' && e[2] === '0' && memeRef(v.ref) === '1', etatBase(v.id) + ' ; ' + memeRef(v.ref) + ' vente(s) ' + v.ref);
    ok(etape + ' : lignes et quantités intactes', lignes(v.id) === attendu(v.arts), lignes(v.id) + ' / ' + attendu(v.arts));
    await ouvrirFenetre(p);
    const n = await cartes(p, v.ref);
    await fermerFenetre(p);
    ok(etape + ' : fenêtre « Ventes en attente » : la vente y est, une fois', n === 1, n + ' carte(s) ' + v.ref);
    const l = await listeVentes(p, v.ref);
    ok(etape + ' : SERVICE CLIENT > Ventes, en attente : la vente y est, une fois', l === 1, l + ' ligne(s) ' + v.ref);
    await ecranVente(p);
  };
  /* trois rappels par la fenetre + remises en attente ; au 2e, un article de plus */
  const cycles = async (nom, v, ajout) => {
    for (let i = 1; i <= 3; i++) {
      requetes = [];
      const r = await rappelerParFenetre(p, v.ref);
      ok(nom + ' rappel ' + i + ' : lignes intactes en base juste après le rappel', lignes(v.id) === attendu(v.arts), lignes(v.id) + ' / ' + attendu(v.arts) + ' ; requêtes : ' + requetes.join(' || '));
      ok(nom + ' rappel ' + i + ' : vente rappelée par la fenêtre, en cours', r.n === 1 && (await courante(p)) === v.id && etatBase(v.id).split('|')[1] === 'EN_COURS',
        r.n + ' carte(s) ; ' + r.msg + ' ; ' + (await courante(p)) + ' ; ' + etatBase(v.id));
      if (i === 2 && ajout) { await ajouter(p, ajout[0], ajout[1]); v.arts.push(ajout); }
      requetes = [];
      await mettreEnAttente(p);
      ok(nom + ' remise en attente ' + i + ' : écran remis à zéro, lignes en base', (await courante(p)) !== v.id && lignes(v.id) === attendu(v.arts),
        String(await courante(p)) + ' ; ' + lignes(v.id) + ' ; requêtes : ' + requetes.join(' || '));
      await controler(nom + ' remise en attente ' + i, v);
    }
  };
  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    await A.clientAssure(api, 'RAPP', [{ tp: TP, taux: 70 }]);

    /* A. comptant */
    await L.nouvelleVente(p);
    await ajouter(p, PA, 2);
    const vA = { id: await courante(p), arts: [[PA, 2]] };
    L.noterVente(vA.id); ventes.push(vA);
    vA.ref = refDe(vA.id);
    await mettreEnAttente(p);
    await controler('A. comptant, 1re mise en attente', vA);
    await cycles('A. comptant,', vA, [PB, 1]);
    await pause(130000);
    await controler('A. comptant, 130 s plus tard', vA);

    /* B. assurance */
    await L.nouvelleVente(p);
    await L.passerEnAssurance(p);
    await L.choisirClient(p, L.MARQUE + ' RAPP');
    await L.saisirBon(p, 1, L.MARQUE + '-BON-RAPP');
    await ajouter(p, PA, 1);
    await ajouter(p, PC, 2);
    const vB = { id: await courante(p), arts: [[PA, 1], [PC, 2]] };
    L.noterVente(vB.id); ventes.push(vB);
    vB.ref = refDe(vB.id);
    ok('B. assurance : vente assurance créée', q("SELECT lg_TYPE_VENTE_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + vB.id + "'") === '2', vB.id);
    await mettreEnAttente(p);
    await controler('B. assurance, 1re mise en attente', vB);
    await cycles('B. assurance,', vB, [PB, 1]);

    /* C. rappel pendant qu'une autre vente est ouverte avec un produit */
    await L.nouvelleVente(p);
    await ajouter(p, PC, 1);
    const vC = { id: await courante(p), arts: [[PC, 1]] };
    L.noterVente(vC.id); ventes.push(vC);
    vC.ref = refDe(vC.id);
    let r = await rappelerParFenetre(p, vA.ref, 'attente');
    ok('C. vente ouverte, rappel de la vente A : « Mettre la vente actuelle en attente et rappeler l\'autre » -> A rappelée', (await courante(p)) === vA.id
      && etatBase(vA.id).split('|')[1] === 'EN_COURS', r.msg + ' ; ' + (await courante(p)) + ' ; ' + etatBase(vA.id));
    await mettreEnAttente(p);
    await controler('C. vente ouverte mise en attente', vC);
    await controler('C. vente A remise en attente', vA);
    r = await rappelerParFenetre(p, vC.ref);
    ok('C. vente ouverte rappelée à son tour', (await courante(p)) === vC.id, r.msg + ' ; ' + (await courante(p)));
    r = await rappelerParFenetre(p, vB.ref, 'attente');
    ok('C. rappel de B depuis la vente ouverte -> B rappelée', (await courante(p)) === vB.id, r.msg + ' ; ' + (await courante(p)));
    await mettreEnAttente(p);
    for (const v of [vA, vB, vC]) { await controler('C. fin, vente ' + v.ref, v); }

    ok('Bilan : aucun mouvement de caisse ni de stock', ventes.every((v) => q("SELECT COUNT(*) FROM mvttransaction WHERE pkey = '" + v.id + "'") === '0'
      && q("SELECT COUNT(*) FROM hmvtproduit h JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID WHERE d.lg_PREENREGISTREMENT_ID = '" + v.id + "'") === '0'));
    ok('Bilan : stock inchangé', [PA, PB, PC].every((x) => A.stock(x) === STOCK), [PA, PB, PC].map((x) => A.stock(x)).join(' '));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', s.erreurs.length === 0 && dialogues.length === 0, s.erreurs.concat(dialogues).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    A.etat.ventes.push(...[await courante(p).catch(() => null)].filter(Boolean));
    await s.b.close().catch(() => {});
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
