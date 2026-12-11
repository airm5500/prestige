/* VALIDATEUR DE PRODUCTION : TESTS RUDES DE LA CAISSE (ecran de vente).
 *
 * Les gestes malveillants ou maladroits d'une caissiere sont rejoues par le vrai chemin de l'ecran (clics, frappes,
 * navigation du navigateur) ; l'API et SQL ne servent qu'a preparer le jeu d'essai et a relire la base.
 * Chaque cas affirme le comportement ATTENDU ; FAIL = defaut constate (la mesure est entre crochets).
 *
 *  a. double clic rapide sur « TERMINER LA VENTE » d'une vente comptant (quantite 2) : une seule cloture, un seul
 *     mouvement de caisse (mvttransaction), une seule recette, un seul reglement, stock baisse une seule fois ;
 *  b. quantites absurdes tapees : dans la QD de la grille (0, -3, lettres, 100000 avec stock 50 et
 *     FORCER_STOCK_VENTE = 0) et dans le champ « QD: » de saisie (0, -3, lettres, 100000) : refusees ou corrigees,
 *     aucune ligne a quantite <= 0 ni au-dela du stock en base, stock jamais negatif ;
 *  c. retour arriere du navigateur en pleine vente, puis retour dans Prestige : aucune vente close fantome, aucun
 *     mouvement de stock, de caisse ni recette ;
 *  d. onglet ferme pendant l'enregistrement (clic sur « TERMINER LA VENTE » puis fermeture immediate) : la vente est
 *     entierement close (1 mouvement de caisse, stock, recette) ou pas du tout (aucune trace) ;
 *  e. deux postes (deux navigateurs, meme compte), dernier article en stock (stock 1, FORCER_STOCK_VENTE = 0) : chacun
 *     le met dans sa vente et clique « TERMINER LA VENTE » au meme moment : au plus une vente close, stock jamais
 *     negatif ;
 *  f. vente abandonnee au milieu (« Abandonner la vente » en quittant l'ecran) et vente mise en attente puis
 *     rappelee et abandonnee : aucune trace (stock, caisse, recette, mouvement de stock).
 * Bilan final avant / apres : ventes closes du compte de test, mouvements de caisse, recettes et mouvements de stock
 * crees pendant le test = exactement ceux attendus.
 *
 * Jeu d'essai : produits a stock force (audits/commun.js, remis a la fin), FORCER_STOCK_VENTE pose a 0 et remis, caisse
 * ouverte au besoin ; toutes les ventes du test (compte de test, creees apres le debut) retirees a la fin, meme en cas
 * d'erreur. Base : copie de travail uniquement (outils/poste.js). Un test d'ecran a la fois.
 * Lancement : node src/test/e2e/validateur/test-rudes-vente.js
 */
const L = require('../ligne-comptant/commun');
const { A, vues, q, ok } = L;

const ADMIN = A.ADMIN;
const FILTRE = " AND f.int_PRICE BETWEEN 1000 AND 9000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
  + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1'
  + " AND COALESCE(f.is_scheduled, 0) = 0";
/* rang eloigne des autres tests (produitSimple 0..15) : pas de produit partage avec une campagne voisine */
const produit = (rang, stock) => A.produit(40 + rang, stock, FILTRE);
const BTN_CLOTURE = 'doventemanager #contenu [xtype=toolbar] #btnCloture';

/* traces d'une vente : statut | mouvements de caisse | recettes | mouvements de stock | reglements | lignes (qte) */
function traces(v) {
  if (!v) { return { statut: 'aucune', caisse: 0, recettes: 0, mvtStock: 0, reglements: 0, lignes: '' }; }
  const r = q(`SELECT CONCAT_WS('|', IFNULL((SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v}'), 'absente'),
    (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${v}' OR vente_id = '${v}'),
    (SELECT COUNT(*) FROM t_recettes WHERE str_REF_FACTURE = '${v}'),
    (SELECT COUNT(*) FROM hmvtproduit WHERE lg_PREENREGISTREMENT_DETAIL_ID IN (SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${v}')),
    (SELECT COUNT(*) FROM vente_reglement WHERE vente_id = '${v}'),
    IFNULL((SELECT GROUP_CONCAT(int_QUANTITY ORDER BY int_QUANTITY) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${v}'), ''))`).split('|');
  return { statut: r[0], caisse: Number(r[1]), recettes: Number(r[2]), mvtStock: Number(r[3]), reglements: Number(r[4]), lignes: r[5] };
}
const tr = (t) => `statut ${t.statut}, caisse ${t.caisse}, recettes ${t.recettes}, mvt stock ${t.mvtStock}, reglements ${t.reglements}, qte lignes [${t.lignes}]`;
const aucuneTrace = (t) => t.statut !== 'is_Closed' && t.caisse === 0 && t.recettes === 0 && t.mvtStock === 0 && t.reglements === 0;

/* traces globales du compte de test depuis un instant (bilan avant / apres) */
const globales = (depuis, produits) => {
  const ids = L.A.liste(produits.map((x) => x.id));
  const r = q(`SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_preenregistrement WHERE lg_USER_ID = '${ADMIN}' AND str_STATUT = 'is_Closed' AND dt_UPDATED >= '${depuis}'),
    (SELECT COUNT(*) FROM mvttransaction WHERE lg_USER_ID = '${ADMIN}' AND createdAt >= '${depuis}'),
    (SELECT COUNT(*) FROM t_recettes WHERE lg_USER_ID = '${ADMIN}' AND dt_CREATED >= '${depuis}'),
    (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids}) AND createdAt >= '${depuis}'))`).split('|').map(Number);
  return { closes: r[0], caisse: r[1], recettes: r[2], mvtStock: r[3] };
};

/* boites de message ouvertes : texte lu puis fermees (Non a la question du ticket, OK sinon) */
async function fermerMessages(p) {
  const lus = [];
  for (let i = 0; i < 5; i++) {
    const m = await vues.texteMessage(p).catch(() => '');
    if (!m) { break; }
    lus.push(m.replace(/\s+/g, ' ').trim());
    const bouton = /imprimer le ticket/i.test(m) ? 'no' : 'ok';
    await vues.repondre(p, bouton).catch(() => vues.repondre(p, 'yes').catch(() => vues.repondre(p, 'no').catch(() => {})));
    await p.waitForTimeout(500);
  }
  return lus.join(' || ');
}

/* QD de la ligne d'un produit tapee dans la grille ; rend { requete: corps de update/item/vno ou null, message } */
async function taperQdGrille(p, produitId, valeur) {
  const id = await p.evaluate(([g, pid]) => { const gr = Ext.ComponentQuery.query(g)[0]; const r = gr.getStore().findRecord('lgFAMILLEID', pid, 0, false, true, true);
    if (!r) { return null; }
    const col = gr.headerCt.getGridColumns().filter((x) => x.dataIndex === 'intQUANTITY')[0]; const c = gr.getView().getCell(r, col);
    c.dom.id = c.dom.id || ('e2e-qd-' + Math.random().toString(36).slice(2)); return c.dom.id; }, [L.GRILLE, produitId]);
  if (!id) { throw new Error('Ligne absente de la grille : ' + produitId); }
  const envoyees = [];
  const ecoute = (r) => { if (/update\/item\/vno/.test(r.url())) { envoyees.push(r.postData()); } };
  p.on('request', ecoute);
  const rep = p.waitForResponse((x) => /update\/item\/vno/.test(x.url()), { timeout: 8000 }).catch(() => null);
  await p.click('#' + id);
  await p.waitForTimeout(400);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(valeur), { delay: 40 });
  /* ce que le champ a garde de la frappe (un champ numerique peut refuser lettres et signe) */
  const garde = await p.evaluate(() => { const e = document.activeElement; return e && 'value' in e ? e.value : null; });
  await p.keyboard.press('Enter');
  const r = await rep;
  const corps = r ? await r.json().catch(() => ({})) : null;
  await p.waitForTimeout(1500);
  const message = await fermerMessages(p);
  await p.keyboard.press('Escape').catch(() => {});
  p.off('request', ecoute);
  const grille = await p.evaluate(([g, pid]) => { const r = Ext.ComponentQuery.query(g)[0].getStore().findRecord('lgFAMILLEID', pid, 0, false, true, true); return r ? r.get('intQUANTITY') : null; }, [L.GRILLE, produitId]);
  return { envoye: envoyees.join(' '), corps, message, garde, grille };
}

/* produit choisi dans la liste deroulante de la recherche (pas Entree : le scan l'ajouterait d'office avec 1), puis
   quantite tapee dans le champ « QD: » et Entree ; rend les requetes d'ajout parties et le message affiche */
async function taperQdChamp(p, cipProduit, valeur) {
  const ajouts = [];
  const ecoute = (r) => { if (/\/vente\/add\//.test(r.url())) { ajouts.push(r.postData()); } };
  p.on('request', ecoute);
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cipProduit, { delay: 30 });
  const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: cipProduit }).first();
  await item.waitFor({ timeout: 20000 });
  await item.click();
  await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return c && c.hasFocus; }, null, { timeout: 15000 });
  await p.waitForTimeout(400);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(valeur), { delay: 40 });
  await p.keyboard.press('Enter');
  await p.waitForTimeout(3000);
  const message = await fermerMessages(p);
  p.off('request', ecoute);
  return { ajouts: ajouts.length, message };
}

/* montant recu = net tape, comme terminerComptant (kit/vente-kit.js), sans le clic final */
async function preparerEncaissement(p) {
  await p.waitForTimeout(1500);
  const net = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantNet')[0].getValue()).replace(/\D/g, '')));
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
    if (saisi === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(500);
  return net;
}
/* A la reouverture de l'ecran de vente apres une cloture interrompue (onglet ferme, point 19 du 11/12), l'ecran dit ce
   qu'il est advenu de la vente : on ouvre une vente comme la caissiere, on lit la boite (titre et texte), on clique OK.
   Rend { titre, texte, trace } ; titre vide si aucune boite n'est venue. */
async function lireInfoClotureEnSuspens(p, attente = 30000) {
  await L.nouvelleVente(p);
  const lue = await p.waitForFunction(() => { const b = Ext.ComponentQuery.query('messagebox{isVisible()}')[0];
    return b ? { titre: b.title || '', texte: b.el.dom.textContent || '' } : null; }, null, { timeout: attente })
    .then((h) => h.jsonValue()).catch(() => ({ titre: '', texte: '' }));
  if (lue.titre) { await vues.repondre(p, 'ok'); await p.waitForTimeout(800); }
  const trace = await p.evaluate(() => window.localStorage.getItem('prestigeClotureEnSuspens'));
  return { titre: lue.titre, texte: lue.texte.replace(/\s+/g, ' ').trim(), trace };
}
const idBouton = (p) => p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; return c ? c.getId() : null; }, BTN_CLOTURE);

/* ecran de vente rouvert dans un nouvel onglet du meme navigateur (session gardee) */
async function rouvrir(ctx, url) {
  const p = await ctx.newPage();
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  return p;
}

(async () => {
  const DEBUT = q('SELECT NOW()');
  A.parametre('FORCER_STOCK_VENTE', '0');
  A.ouvrirCaisse();
  const P = { a: produit(0, 50), b: produit(1, 50), c: produit(2, 50), d: produit(3, 50), e: produit(4, 1), f: produit(5, 50) };
  const CIP = {}; Object.keys(P).forEach((k) => { CIP[k] = L.cip(P[k]); });
  const tous = Object.values(P);
  const navigateurs = [];
  let closesAttendues = 0, caisseAttendue = 0, recettesAttendues = 0, mvtStockAttendus = 0;
  let sess = null, p = null;
  try {
    ok('Jeu d\'essai : 6 produits distincts, stocks forcés (50, et 1 pour le dernier article), FORCER_STOCK_VENTE = 0',
      new Set(tous.map((x) => x.id)).size === 6 && A.stock(P.e) === 1 && A.stock(P.a) === 50
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'FORCER_STOCK_VENTE'") === '0', Object.keys(CIP).map((k) => k + '=' + CIP[k]).join(' '));
    sess = await L.connecterEtOuvrirVente();
    navigateurs.push(sess.b);
    p = sess.p;
    const URL_APP = p.url();

    /* ================= a. double clic sur TERMINER LA VENTE ================= */
    try {
      await L.taperArticle(p, CIP.a);
      const va = await L.venteCourante(p); L.noterVente(va);
      const qd = await taperQdGrille(p, P.a.id, 2);
      await preparerEncaissement(p);
      const clotures = [];
      const ecoute = (r) => { if (/\/vente\/cloturer\/vno/.test(r.url())) { clotures.push(r.url()); } };
      p.on('request', ecoute);
      const reponses = [];
      const ecouteRep = (r) => { if (/\/vente\/cloturer\/vno/.test(r.url())) { reponses.push(r.status()); } };
      p.on('response', ecouteRep);
      await p.dblclick('#' + await idBouton(p));
      await p.waitForTimeout(6000);
      const messages = await fermerMessages(p);
      await p.waitForTimeout(1500);
      p.off('request', ecoute); p.off('response', ecouteRep);
      const t = traces(va);
      const s = A.stock(P.a);
      ok('a. Double clic rapide sur « TERMINER LA VENTE » (comptant, QD 2) : une seule vente close, un seul mouvement de caisse, une seule recette, un seul règlement, stock 50 → 48 une seule fois',
        qd.grille === 2 && t.statut === 'is_Closed' && t.caisse === 1 && t.recettes === 1 && t.reglements === 1 && t.mvtStock === 1 && s === 48,
        `${tr(t)} ; stock ${s} ; requêtes de clôture parties ${clotures.length} (réponses ${reponses.join(',')}) ; messages : ${messages || 'aucun'}`);
      closesAttendues += 1; caisseAttendue += 1; recettesAttendues += 1; mvtStockAttendus += 1;
    } catch (e) { ok('a. Double clic sur « TERMINER LA VENTE » : parcours sans exception', false, e.message.split('\n')[0]); await fermerMessages(p).catch(() => {}); }

    /* ================= b. quantites absurdes ================= */
    try {
      await L.nouvelleVente(p);
      await L.taperArticle(p, CIP.b);
      const vb = await L.venteCourante(p); L.noterVente(vb);
      const essais = [];
      for (const valeur of ['0', '-3', 'abc', '100000']) {
        const r = await taperQdGrille(p, P.b.id, valeur);
        const t = traces(vb);
        essais.push({ valeur, r, t, stock: A.stock(P.b) });
      }
      for (const x of essais) {
        const qtes = x.t.lignes.split(',').filter(Boolean).map(Number);
        const accepte = x.r.corps && x.r.corps.success;
        ok(`b. QD « ${x.valeur} » tapée dans la grille (stock 50, FORCER_STOCK_VENTE = 0) : refusée ou corrigée, aucune ligne à quantité ≤ 0 ni au-delà du stock, stock jamais négatif`,
          qtes.length >= 1 && qtes.every((n) => n > 0 && n <= 50) && x.stock >= 0 && x.t.statut !== 'is_Closed',
          `frappe gardée par le champ « ${x.r.garde} » ; envoyé ${x.r.envoye || 'rien'} ; réponse ${x.r.corps ? (accepte ? 'acceptée' : 'refusée : ' + (x.r.corps.msg || '')) : 'aucune'} ; `
          + `grille ${x.r.grille} ; base qte [${x.t.lignes}] ; stock ${x.stock} ; message : ${x.r.message || 'aucun'}`);
      }
      /* champ « QD: » de la saisie : le produit c est choisi dans la liste, puis la quantite tapee */
      for (const valeur of ['0', '-3', 'abc', '100000']) {
        const r = await taperQdChamp(p, CIP.c, valeur);
        const lignesC = q(`SELECT IFNULL(GROUP_CONCAT(int_QUANTITY), '') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${vb}' AND lg_FAMILLE_ID = '${P.c.id}'`);
        const qtes = lignesC.split(',').filter(Boolean).map(Number);
        const s = A.stock(P.c);
        ok(`b. QD « ${valeur} » tapée dans le champ « QD: » de la saisie (stock 50) : aucune ligne ajoutée à quantité ≤ 0 ni au-delà du stock, stock jamais négatif`,
          qtes.every((n) => n > 0 && n <= 50) && s >= 0,
          `requêtes d'ajout ${r.ajouts} ; base qte produit c [${lignesC}] ; stock ${s} ; message : ${r.message || 'aucun'}`);
        await p.keyboard.press('Escape').catch(() => {});
      }
      const t = traces(vb);
      ok('b. Après les saisies absurdes : aucun mouvement de stock, de caisse ni recette pour la vente en cours, stocks inchangés (50)',
        aucuneTrace(t) && A.stock(P.b) === 50 && A.stock(P.c) === 50, `${tr(t)} ; stocks ${A.stock(P.b)} / ${A.stock(P.c)}`);
    } catch (e) { ok('b. Quantités absurdes : parcours sans exception', false, e.message.split('\n')[0]); await fermerMessages(p).catch(() => {}); }

    /* ================= c. retour arriere du navigateur ================= */
    try {
      await L.nouvelleVente(p);
      await L.taperArticle(p, CIP.d);
      const vc = await L.venteCourante(p); L.noterVente(vc);
      await taperQdGrille(p, P.d.id, 3);
      const dialogues = [];
      p.on('dialog', (d) => { dialogues.push(d.type()); d.accept().catch(() => {}); });
      const avantUrl = p.url();
      await p.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null);
      await p.waitForTimeout(3000);
      const apresRetour = p.url();
      /* retour dans Prestige : bouton « suivant » du navigateur, sinon l'adresse de l'application */
      await p.goForward({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null);
      let revenu = await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 60000 }).then(() => true).catch(() => false);
      if (!revenu) { await p.goto(URL_APP, { waitUntil: 'domcontentloaded' }); revenu = await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 }).then(() => true).catch(() => false); }
      await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 }).catch(() => {});
      await p.waitForTimeout(2000);
      const t = traces(vc);
      const closesDepuis = q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_USER_ID = '${ADMIN}' AND str_STATUT = 'is_Closed' AND dt_UPDATED >= '${DEBUT}'`);
      ok('c. Retour arrière du navigateur en pleine vente (QD 3) puis retour dans Prestige : aucune vente close fantôme, aucun mouvement de stock, de caisse ni recette, stock inchangé (50)',
        aucuneTrace(t) && A.stock(P.d) === 50 && Number(closesDepuis) === closesAttendues && revenu,
        `${tr(t)} ; stock ${A.stock(P.d)} ; ventes closes depuis le début ${closesDepuis} (attendu ${closesAttendues}) ; ${avantUrl.replace(/.*\/prestige/, '')} → ${apresRetour.replace(/.*\/prestige/, '')} ; `
        + `de retour dans l'application ${revenu} ; dialogues ${dialogues.join(',') || 'aucun'}`);
    } catch (e) { ok('c. Retour arrière du navigateur : parcours sans exception', false, e.message.split('\n')[0]); }

    /* ================= d. onglet ferme pendant l'enregistrement ================= */
    try {
      await L.nouvelleVente(p);
      await L.taperArticle(p, CIP.f);
      const vd = await L.venteCourante(p); L.noterVente(vd);
      await taperQdGrille(p, P.f.id, 2);
      await preparerEncaissement(p);
      const ctx = p.context();
      const partie = p.waitForRequest((r) => /\/vente\/cloturer\/vno/.test(r.url()), { timeout: 30000 });
      await p.click('#' + await idBouton(p));
      await partie;
      await p.close({ runBeforeUnload: false });
      /* le serveur finit (ou non) seul : on attend que la base ne bouge plus */
      let t = traces(vd), avant = '';
      for (let i = 0; i < 20 && JSON.stringify(t) !== avant; i++) { avant = JSON.stringify(t); await new Promise((r) => setTimeout(r, 3000)); t = traces(vd); }
      const s = A.stock(P.f);
      const entiere = t.statut === 'is_Closed' && t.caisse === 1 && t.recettes === 1 && t.reglements === 1 && t.mvtStock === 1 && s === 48;
      const rien = aucuneTrace(t) && s === 50;
      ok('d. Onglet fermé juste après le clic sur « TERMINER LA VENTE » (QD 2) : vente entièrement close (1 caisse, 1 recette, stock 50 → 48) ou pas du tout (aucune trace)',
        entiere || rien, `${entiere ? 'entièrement close' : rien ? 'aucune trace' : 'TRACE PARTIELLE'} : ${tr(t)} ; stock ${s}`);
      if (entiere) { closesAttendues += 1; caisseAttendue += 1; recettesAttendues += 1; mvtStockAttendus += 1; }
      p = await rouvrir(ctx, URL_APP);
      /* reouverture : l'ecran informe la caissiere de l'issue reelle de la vente interrompue, une seule fois */
      const info = await lireInfoClotureEnSuspens(p);
      const close = traces(vd).statut === 'is_Closed';
      const refD = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${vd}'`);
      const conforme = close
        ? info.titre === 'Vente enregistrée' && /bien été enregistrée/.test(info.texte) && !!refD && info.texte.indexOf('La vente ' + refD) >= 0
        : info.titre === 'Vente non enregistrée' && /pas été enregistrée/.test(info.texte);
      ok(`d. Réouverture de l'écran de vente après l'onglet fermé : la boîte dit l'issue réelle de la vente ${refD} (${close ? 'close en base → « Vente enregistrée »' : 'non close → « Vente non enregistrée »'}), fermée par OK, trace du poste effacée`,
        conforme && !info.trace, `titre « ${info.titre || 'aucune boîte'} » ; texte « ${info.texte} » ; statut en base ${traces(vd).statut} ; trace du poste ${info.trace || 'effacée'}`);
      const encore = await lireInfoClotureEnSuspens(p, 10000);
      ok('d. Ouverture suivante de l\'écran de vente : plus aucune boîte sur la vente interrompue', !encore.titre, `titre « ${encore.titre || 'aucune boîte'} » ; ${encore.texte}`);
    } catch (e) {
      ok('d. Onglet fermé pendant l\'enregistrement : parcours sans exception', false, e.message.split('\n')[0]);
      if (p.isClosed()) { p = await rouvrir(sess.b.contexts()[0], URL_APP); }
      await fermerMessages(p).catch(() => {});
    }

    /* ================= f. vente abandonnee au milieu ; mise en attente, rappelee puis abandonnee ================= */
    try {
      await L.nouvelleVente(p);
      await L.taperArticle(p, CIP.b);
      const vf = await L.venteCourante(p); L.noterVente(vf);
      await taperQdGrille(p, P.b.id, 3);
      await L.ouvrirEcran(p, 'cloturerventemanager');
      const abandon = p.locator('#psv-choix-abandonner');
      const fenetre = await abandon.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
      if (fenetre) { await abandon.click(); await p.waitForTimeout(3000); }
      const t = traces(vf);
      ok('f. Vente (QD 3) abandonnée en quittant l\'écran (« Abandonner la vente ») : aucune trace (vente non close, ni stock, ni caisse, ni recette), stock inchangé',
        fenetre && aucuneTrace(t) && A.stock(P.b) === 50, `fenêtre de sortie ${fenetre} ; ${tr(t)} ; stock ${A.stock(P.b)}`);

      /* mise en attente (bouton METTRE EN ATTENTE), rappel par la liste des ventes en attente, puis abandon */
      await L.nouvelleVente(p);
      await L.taperArticle(p, CIP.c);
      const vg = await L.venteCourante(p); L.noterVente(vg);
      await taperQdGrille(p, P.c.id, 4);
      const ref = L.vente(vg).ref;
      await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnStandBy');
      await p.waitForTimeout(2500);
      await fermerMessages(p);
      const statutAttente = traces(vg).statut;
      await L.ouvrirEcran(p, 'cloturerventemanager');
      await L.visible(p, 'cloturerventemanager #addBtn');
      await p.waitForTimeout(2000);
      const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
      await rangee.waitFor({ timeout: 30000 });
      await rangee.locator('.act-modifier').first().click();
      await p.waitForFunction((v) => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID === v; }, vg, { timeout: 30000 });
      await p.waitForTimeout(2000);
      await L.ouvrirEcran(p, 'cloturerventemanager');
      const abandon2 = p.locator('#psv-choix-abandonner');
      const fenetre2 = await abandon2.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
      if (fenetre2) { await abandon2.click(); await p.waitForTimeout(3000); }
      const t2 = traces(vg);
      ok('f. Vente (QD 4) mise en attente, rappelée par la liste « en attente », puis abandonnée : aucune trace, stock inchangé',
        statutAttente !== 'is_Closed' && fenetre2 && aucuneTrace(t2) && A.stock(P.c) === 50,
        `statut en attente ${statutAttente} ; fenêtre de sortie ${fenetre2} ; ${tr(t2)} ; stock ${A.stock(P.c)}`);
    } catch (e) { ok('f. Vente abandonnée : parcours sans exception', false, e.message.split('\n')[0]); await fermerMessages(p).catch(() => {}); }

    /* ================= e. deux postes, dernier article ================= */
    try {
      await L.nouvelleVente(p);
      const sess2 = await L.connecterEtOuvrirVente();
      navigateurs.push(sess2.b);
      const p2 = sess2.p;
      const postes = [p, p2];
      const ventes = [];
      for (const x of postes) {
        await L.taperArticle(x, CIP.e);
        const v = await L.venteCourante(x); L.noterVente(v); ventes.push(v);
      }
      const ajoutees = ventes.map((v) => (v ? q(`SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${v}'`) : '0'));
      for (const x of postes) { await preparerEncaissement(x); }
      const ids = [await idBouton(p), await idBouton(p2)];
      const reps = postes.map((x) => x.waitForResponse((r) => /\/vente\/cloturer\/vno/.test(r.url()), { timeout: 120000 }).then((r) => r.json()).catch(() => null));
      await Promise.all([p.click('#' + ids[0]), p2.click('#' + ids[1])]);
      const corps = await Promise.all(reps);
      await Promise.all(postes.map((x) => x.waitForTimeout(2500)));
      const messages = [];
      for (const x of postes) { messages.push(await fermerMessages(x)); }
      const ts = ventes.map(traces);
      const closes = ts.filter((t) => t.statut === 'is_Closed').length;
      const s = A.stock(P.e);
      const partielles = ts.filter((t) => t.statut !== 'is_Closed' && !aucuneTrace(t)).length;
      ok('e. Deux postes, dernier article (stock 1, FORCER_STOCK_VENTE = 0), « TERMINER LA VENTE » cliqué en même temps : au plus une vente close, stock jamais négatif, aucune trace partielle',
        closes <= 1 && s >= 0 && partielles === 0 && s === 1 - closes,
        `article ajouté sur les postes [${ajoutees.join(',')}] ; ventes closes ${closes} ; stock ${s} ; poste 1 : ${tr(ts[0])} ; poste 2 : ${tr(ts[1])} ; `
        + `réponses ${corps.map((c) => (c ? (c.success ? 'succès' : 'refus : ' + String(c.msg || '').slice(0, 90)) : 'aucune')).join(' / ')} ; messages ${messages.join(' / ') || 'aucun'}`);
      closesAttendues += closes; caisseAttendue += closes; recettesAttendues += closes; mvtStockAttendus += closes;
    } catch (e) { ok('e. Deux postes sur le dernier article : parcours sans exception', false, e.message.split('\n')[0]); }

    /* ================= bilan avant / apres ================= */
    const g = globales(DEBUT, tous);
    ok('Bilan avant / après : ventes closes, mouvements de caisse, recettes et mouvements de stock créés = exactement ceux des clôtures abouties',
      g.closes === closesAttendues && g.caisse === caisseAttendue && g.recettes === recettesAttendues && g.mvtStock === mvtStockAttendus,
      `mesuré : closes ${g.closes}, caisse ${g.caisse}, recettes ${g.recettes}, mvt stock ${g.mvtStock} ; attendu : ${closesAttendues}, ${caisseAttendue}, ${recettesAttendues}, ${mvtStockAttendus}`);
    const negatifs = tous.filter((x) => A.stock(x) < 0).length;
    ok('Aucun stock négatif sur les produits du test', negatifs === 0, tous.map((x) => A.stock(x)).join(','));
  } catch (e) {
    ok('Parcours sans exception', false, String(e.stack || e).split('\n').slice(0, 3).join(' '));
  } finally {
    for (const b of navigateurs) { await b.close().catch(() => {}); }
    A.nettoyer();
  }
  /* derniere ligne au format du validateur : « n/m OK » ou « n/m ECHEC » */
  const log = console.log; let ligne = '';
  console.log = (s) => { ligne = String(s); };
  const ko = A.bilan();
  console.log = log;
  const m = ligne.match(/(\d+)\/(\d+)/);
  console.log('\n' + (m ? m[1] + '/' + m[2] : '?') + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
