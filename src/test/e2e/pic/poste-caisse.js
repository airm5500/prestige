/* ESSAI DE PIC : UN POSTE DE CAISSE (processus enfant de pic-officine.js).
 *
 * Un navigateur, un compte (e2e-cNN), l'ecran de vente ouvert une fois par le menu et garde toute la session, comme a la
 * caisse. L'orchestrateur envoie les clients un par un (file au comptoir) ; chaque vente est jouee au clavier par le vrai
 * chemin de l'ecran :
 *  - comptant : CIP tape dans « Produit », liste a un resultat, Entree ; quantite tapee, Entree ; Entree sur « Produit »
 *    vide (net a payer) ; montant recu tape (net exact ou arrondi au millier : monnaie rendue), Entree ;
 *  - retrait : avant d'encaisser, clic sur l'icone de suppression de la derniere ligne ;
 *  - ticket monnaie : montant recu arrondi au millier superieur, F7, Entree dans « Remis au client » ;
 *  - avoir : quantite superieure au stock, « Stock insuffisant, voulez-vous forcer le stock ? » : Oui ;
 *  - assurance a deux organismes : segment « Assurance », nom du client tape + Entree, numero de bon de chaque organisme,
 *    lignes comme au comptant, « Net a payer », montant recu, « Terminer la vente » ;
 *  - annulation : la vente encaissee est annulee par l'ecran des ventes terminees (motif, confirmation), puis retour a
 *    l'ecran de vente par le menu.
 * « Imprimer le ticket ? » : Oui, toujours. La demande de ticket de l'ecran (POST vente/ticket/vno ou vo) est captee dans
 * le navigateur : le serveur construit le meme ticket par son chemin d'apercu (ticket/vno/{id}/apercu,
 * ticket/vo/apercu-cloture avec le meme corps), sans rien envoyer au spouleur ; la reponse est rendue a l'ecran apres
 * SPOULEUR_MS (duree d'un spouleur de ticket). Aucune imprimante du poste n'est touchee. La vente suivante commence sans
 * attendre le ticket (saisie pendant l'impression).
 *
 * Mesures envoyees a l'orchestrateur : delai de chaque touche (touche -> image dessinee, avec le champ et l'heure),
 * taches qui tiennent le fil principal (battement de 10 ms), liste produit, ajout de ligne, cloture, validation -> ticket
 * pret, requetes par type, compteurs du navigateur (composants ExtJS, magasins, noeuds, ecouteurs, memoire, minuteurs)
 * toutes les PAS ventes, erreurs. Aucune requete SQL synchrone pendant l'essai.
 */
const { execFile } = require('child_process');
const path = require('path');
const C = require('./commun-pic');
const L = require('../ligne-comptant/commun');
const vues = L.vues;

let cfg = null;
let p = null, b = null, cdp = null, suivi = null;
const tickets = new Map(); // venteId -> nombre de demandes de ticket recues
let ventesFaites = 0;
const RYTHME = Number(process.env.RYTHME || 60);
const CHAMP_QTE = 'doventemanager #contenu [xtype=fieldcontainer] #qtyField';

const attendre = (ms) => p.waitForTimeout(ms);
let venteEnCours = null; // vente ouverte a l'ecran (repli du ticket sous Firefox)
const messagesFermes = []; // messages d'echec fermes par fermerMessages (rendus avec la vente)
let saisiesPerdues = 0; // CIP effaces apres la frappe, sur toute la vente (rendu dans res)
const sqlAsync = C.lectureAsync(C.ENV_E2E.BASE);

/* ---- instruments poses avant le premier chargement ---- */
const INSTRUMENTS = () => {
  /* minuteurs actifs */
  const actifs = new Set(), attentes = new Set();
  const si = window.setInterval, ci = window.clearInterval, st = window.setTimeout, ct = window.clearTimeout;
  window.setInterval = function () { const id = si.apply(this, arguments); actifs.add(id); return id; };
  window.clearInterval = function (id) { actifs.delete(id); return ci.apply(this, arguments); };
  window.setTimeout = function (f) {
    const args = Array.prototype.slice.call(arguments);
    if (typeof f === 'function') { args[0] = function () { attentes.delete(id); return f.apply(this, arguments); }; }
    const id = st.apply(this, args); attentes.add(id); return id;
  };
  window.clearTimeout = function (id) { attentes.delete(id); return ct.apply(this, arguments); };
  window.__minuteurs = () => ({ intervalles: actifs.size, attentes: attentes.size });
  /* delai de chaque touche : keydown -> image dessinee apres l'evenement input (heure absolue, champ) */
  const f = window.__frappe = { delais: [], derniere: null, champ: null };
  const nomChamp = (el) => { try { const c = window.Ext && Ext.ComponentQuery.query('field').filter((x) => x.inputEl && x.inputEl.dom === el)[0];
    return c ? (c.itemId || c.name || c.id) : (el && (el.id || el.tagName)); } catch (e) { return '?'; } };
  /* mises en page de tout l'ecran (Ext.layout.Context.run) par touche : independant de la vitesse du poste (le defaut
     du 10/12 coutait 6 mises en page par touche du montant recu : 1,3 s a moaye, quelques ms sur un poste rapide) */
  window.__mep = { runs: 0, pose: false };
  const poserMep = () => { if (window.__mep.pose || !(window.Ext && Ext.layout && Ext.layout.Context)) { return; }
    const Cx = Ext.layout.Context.prototype, o = Cx.run; Cx.run = function () { window.__mep.runs++; return o.apply(this, arguments); }; window.__mep.pose = true; };
  f.parTouche = []; f.encours = null;
  const clore = () => { const e = f.encours; if (e) { f.parTouche.push([e.t, window.__mep.runs - e.runs, e.champ]); f.encours = null; } };
  document.addEventListener('keydown', (e) => { if (e.key.length === 1) { poserMep(); clore(); f.derniere = e.timeStamp; f.champ = e.target;
    const k = f.encours = { t: Math.round(performance.timeOrigin + e.timeStamp), runs: window.__mep.runs, champ: nomChamp(e.target) };
    setTimeout(() => { if (f.encours === k) { clore(); } }, 400); } }, true);
  document.addEventListener('input', () => {
    const t = f.derniere; const el = f.champ;
    if (t === null) { return; }
    f.derniere = null;
    requestAnimationFrame((img) => { f.delais.push([Math.round(performance.timeOrigin + t), Math.round(Math.max(img, performance.now()) - t), nomChamp(el)]); });
  }, true);
  /* taches de plus de 50 ms sur le fil principal : battement de 10 ms */
  const g = window.__gels = { taches: [], dernier: performance.now() };
  si(() => { const t = performance.now(), e = t - g.dernier; if (e > 60) { g.taches.push([Math.round(performance.timeOrigin + g.dernier), Math.round(e - 10)]); } g.dernier = t; }, 10);
};
const lireMesures = () => p.evaluate(() => ({ frappe: window.__frappe.delais.splice(0), taches: window.__gels.taches.splice(0), misesEnPage: window.__frappe.parTouche.splice(0) }));

/* ---- compteurs du navigateur (pente au fil des ventes) ---- */
async function compteurs() {
  let dom = {}, tas = null;
  if (cdp) {
    await cdp.send('HeapProfiler.collectGarbage'); await attendre(300); await cdp.send('HeapProfiler.collectGarbage');
    dom = await cdp.send('Memory.getDOMCounters');
    tas = await cdp.send('Runtime.getHeapUsage');
  }
  const ext = await p.evaluate(() => Object.assign({
    composants: Ext.ComponentManager.all.getCount(), magasins: Ext.data.StoreManager.getCount(), cache: Object.keys(Ext.cache || {}).length,
    fenetres: Ext.ComponentQuery.query('window').length, noeudsPage: document.getElementsByTagName('*').length,
    memoireKoPage: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1024) : null,
  }, window.__minuteurs ? window.__minuteurs() : {}));
  return Object.assign(ext, cdp ? { noeuds: dom.nodes, ecouteurs: dom.jsEventListeners, memoireKo: Math.round(tas.usedSize / 1024) } : {});
}

/* ---- capture du ticket : meme construction par le serveur, sans spouleur ---- */
async function capterTicket(route) {
  const req = route.request();
  const demande = Date.now();
  let corps = {}; try { corps = JSON.parse(req.postData() || '{}'); } catch (e) { /* */ }
  const vo = /\/ticket\/vo$/.test(new URL(req.url()).pathname);
  /* Firefox : le corps du POST n'est pas toujours lisible depuis la route ; la vente imprimee est alors la vente en cours
     de cette caisse (une seule a la fois) */
  const duCorps = corps.venteId || corps.lgPREENREGISTREMENTID || null;
  const venteId = duCorps || venteEnCours;
  tickets.set(venteId, (tickets.get(venteId) || 0) + 1);
  let http = 0, documents = null, texte = '';
  try {
    /* requete propre par le contexte du navigateur (memes cookies) : route.fetch garderait les en-tetes du POST d'origine
       (corps JSON sur un GET : 400 sans corps) */
    const api = p.context().request;
    const r = vo && !duCorps
      ? await api.get(C.URL_BASE + '/api/v1/vente/ticket/vo/' + venteId + '/apercu', { timeout: 60000 })
      : vo
      ? await api.post(C.URL_BASE + '/api/v1/vente/ticket/vo/apercu-cloture', { headers: { 'Content-Type': 'application/json' }, data: req.postData() || '{}', timeout: 60000 })
      : await api.get(C.URL_BASE + '/api/v1/vente/ticket/vno/' + venteId + '/apercu', { timeout: 60000 });
    http = r.status();
    texte = await r.text();
    const j = JSON.parse(texte);
    documents = Array.isArray(j) ? j : (j.data || j.tickets || j.documents || null);
  } catch (e) { texte = String(e.message).slice(0, 200); }
  const construit = Date.now();
  await new Promise((ok) => setTimeout(ok, cfg.spouleurMs));
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) }).catch(() => {});
  C.envoyer('ticket', { poste: cfg.poste, venteId, venteParRepli: !duCorps, corpsLu: !!req.postData(), clesCorps: duCorps ? undefined : Object.keys(corps).slice(0, 12), vo, demande, construit, pret: Date.now(), http, nDocuments: documents ? documents.length : 0,
    documents: documents && cfg.garderTickets ? documents : undefined, erreur: documents ? undefined : texte.slice(0, 300), numero: tickets.get(venteId) });
}

/* ---- gestes ---- */
const champProduit = () => p.evaluate((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x ? x.getRawValue() : null; }, L.CHAMP_PRODUIT);
const curseurDans = (requete, ms) => p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0];
  return x && x.inputEl && document.activeElement === x.inputEl.dom; }, requete, { timeout: ms || 15000, polling: 30 });
const nbLignes = () => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getCount() : -1; }, L.GRILLE);
const typeVente = () => p.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager #typeVente')[0]; return c ? c.getValue() : null; });
const selecteur = (r) => p.evaluate((q) => { const c = Ext.ComponentQuery.query(q).filter((x) => x.isVisible(true))[0] || Ext.ComponentQuery.query(q)[0];
  return c && c.inputEl ? '#' + c.inputEl.id : (c && c.el ? '#' + c.el.dom.id : null); }, r);
const message = () => vues.texteMessage(p).catch(() => '');

/* une ligne : CIP, liste a un resultat, Entree, quantite, Entree ; rend les delais liste et ajout */
async function ajouterLigne(cip, qte, forcer) {
  /* saisie perdue : le CIP tape n'est plus dans le champ (remise a zero de l'ecran apres la vente precedente qui l'efface).
     Mesuree (compteur), puis retapee comme le ferait la caissiere. */
  let perdues = 0, t1;
  for (let essai = 1; ; essai++) {
    if (await champProduit()) { await p.keyboard.press('Control+A'); }
    await p.keyboard.type(cip, { delay: RYTHME });
    t1 = Date.now();
    const vu = await p.waitForFunction((a) => { const x = Ext.ComponentQuery.query(a.c)[0]; if (!x) { return false; }
      if (!x.getRawValue()) { return 'perdue'; }
      if (x.getStore().isLoading() || x.getStore().getCount() !== 1) { return false; }
      /* liste ouverte a un resultat, ou deja refermee sur le produit choisi (nom affiche a la place du CIP) */
      return x.isExpanded || x.getRawValue() !== a.cip ? 'ok' : false; },
    { c: L.CHAMP_PRODUIT, cip }, { timeout: 20000, polling: 30 }).then((h) => h.jsonValue()).catch(async () => {
      const etat = await p.evaluate((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x ? { valeur: x.getRawValue(), ouverte: !!x.isExpanded, n: x.getStore().getCount() } : null; }, L.CHAMP_PRODUIT).catch(() => null);
      throw new Error('liste du produit ' + cip + ' : ' + JSON.stringify(etat));
    });
    if (vu === 'ok') { break; }
    perdues++;
    if (essai >= 3) { throw new Error('saisie du CIP ' + cip + ' perdue 3 fois'); }
    await curseurDans(L.CHAMP_PRODUIT, 15000).catch(() => {});
    await attendre(300);
  }
  saisiesPerdues += perdues;
  const liste = Date.now() - t1;
  await attendre(120);
  await p.keyboard.press('Enter');
  await curseurDans(CHAMP_QTE, 15000);
  await attendre(150);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: RYTHME });
  await attendre(150);
  const rep = p.waitForResponse((x) => /\/vente\/(add\/(vno|item|assurance)|update\/item)/.test(x.url()), { timeout: 30000 });
  rep.catch(() => {});
  const t2 = Date.now();
  await p.keyboard.press('Enter');
  if (forcer) {
    /* avoir : « Stock insuffisant, voulez-vous forcer le stock ? » : Oui (clic, comme la caissiere) */
    await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /forcer/i.test(m.el.dom.textContent)), null, { timeout: 15000 });
    await vues.repondre(p, 'yes');
  }
  const r = await rep;
  const ajout = Date.now() - t2;
  if (r.status() !== 200) { throw new Error('ajout de ligne : HTTP ' + r.status()); }
  await attendre(250);
  return { liste, ajout };
}

async function retirerDerniereLigne() {
  const avant = await nbLignes();
  const rep = p.waitForResponse((x) => /remove\/vno\/item\//.test(x.url()), { timeout: 20000 }).catch(() => null);
  const id = await p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; const st = x.getStore(); const r = st.getAt(st.getCount() - 1);
    const col = x.columns.filter((k) => k.xtype === 'actioncolumn')[0];
    if (!r || !col) { return null; } const cell = x.getView().getCell(r, col); const el = cell.down('img', true) || cell.dom;
    el.id = el.id || ('pic-suppr-' + Math.random().toString(36).slice(2)); return el.id; }, L.GRILLE);
  if (!id) { throw new Error('icone de suppression introuvable'); }
  await p.click('#' + id, { timeout: 5000 });
  await rep;
  await attendre(600);
  if (await nbLignes() !== avant - 1) { throw new Error('retrait de ligne : ' + avant + ' -> ' + await nbLignes()); }
  await p.click(await selecteur(L.CHAMP_PRODUIT));
}

/* « Imprimer le ticket ? » : Oui ; autre message : releve et ferme */
async function repondreTicket() {
  for (let i = 0; i < 40; i++) {
    const m = await message();
    if (m && /imprimer le ticket/i.test(m)) { await vues.repondre(p, 'yes'); return null; }
    if (m && !/patienter/i.test(m)) { await vues.repondre(p, 'ok').catch(() => vues.repondre(p, 'no')).catch(() => {}); return m.slice(0, 200); }
    await attendre(100);
  }
  return 'question du ticket absente';
}

/* encaissement au comptant au clavier ; mode : 'exact' | 'arrondi' | 'ticketMonnaie' */
async function encaisserComptant(mode) {
  await curseurDans(L.CHAMP_PRODUIT, 15000).catch(async () => { await p.click(await selecteur(L.CHAMP_PRODUIT)); });
  await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
  const dansMontant = () => p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr').getMontantRecu();
    return c && c.inputEl && document.activeElement === c.inputEl.dom; }, null, { timeout: 10000, polling: 30 }).then(() => true, () => false);
  await p.keyboard.press('Enter');
  let secondeEntree = false;
  if (!await dansMontant()) {
    secondeEntree = true;
    await p.click(await selecteur(L.CHAMP_PRODUIT));
    await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
    await p.keyboard.press('Enter');
    if (!await dansMontant()) { throw new Error('curseur jamais dans le montant recu'); }
  }
  await attendre(300);
  const net = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); const d = c.getNetAmountToPay ? c.getNetAmountToPay() : null;
    return d ? Number(d.net !== undefined ? d.net : d.montantNet) : null; });
  let tendu = net;
  if (mode === 'arrondi' || mode === 'ticketMonnaie') { tendu = Math.ceil((net + 1) / 1000) * 1000; }
  const ticketMonnaie = mode === 'ticketMonnaie' && (tendu - net) % 1000 !== 0;
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(tendu), { delay: RYTHME });
  await attendre(250);
  const clot = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 60000 });
  clot.catch(() => {});
  let tValidation;
  if (ticketMonnaie) {
    await p.keyboard.press('F7');
    await p.waitForFunction(() => { const v = testextjs.app.getController('VenteCtr'); const x = v.tmCmp('tmRemis');
      return x && x.inputEl && document.activeElement === x.inputEl.dom; }, null, { timeout: 10000, polling: 30 });
    await attendre(200);
    tValidation = Date.now();
    await p.keyboard.press('Enter');
  } else {
    tValidation = Date.now();
    await p.keyboard.press('Enter');
  }
  const rc = await clot;
  const corps = await rc.json().catch(() => ({}));
  return { tValidation, cloture: Date.now() - tValidation, http: rc.status(), succes: corps.success === true, net, tendu, ticketMonnaie,
    ticketMonnaieMontant: corps.ticketMonnaie ? corps.ticketMonnaie.montant : null, secondeEntree, msg: corps.success ? undefined : String(corps.msg || '').slice(0, 200) };
}

/* assurance : segment, client, bons, puis lignes ; encaissement par « Net a payer » et « Terminer la vente » */
const rangsBons = () => p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu textfield').filter((c) => /^refBon\d+$/.test(c.itemId || '') && c.isVisible(true))
  .map((c) => Number(c.itemId.slice(6))).sort((a, b) => a - b));
/* « Ajouter une Assurance complementaire » : fenetre TIERS-PAYANTS ASSOCIES, organisme tape et choisi, Valider
   (meme geste que prix-reference/commun.js) */
async function ajouterComplementaire(tpId) {
  await p.locator('text=/Ajouter une Assurance compl/').filter({ visible: true }).first().click();
  const COMBO = 'window[title="TIERS-PAYANTS ASSOCIES"] combobox[name=compteTp]';
  await p.waitForFunction((c) => Ext.ComponentQuery.query(c).some((x) => x.isVisible(true)), COMBO, { timeout: 15000 });
  await vues.cliquer(p, COMBO);
  await p.keyboard.type(tpId, { delay: RYTHME });
  const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: tpId }).first();
  await item.waitFor({ timeout: 20000 });
  await item.click();
  const rep = p.waitForResponse((r) => /vente\/addtp\//.test(r.url()), { timeout: 30000 });
  const lignes = p.waitForResponse((r) => /vente\/deatails/.test(r.url()), { timeout: 30000 });
  await p.locator('.x-window').filter({ visible: true, hasText: 'TIERS-PAYANTS ASSOCIES' }).getByText('Valider', { exact: true }).click();
  await rep; await lignes;
  await p.waitForFunction(() => !Ext.ComponentQuery.query('window[title="TIERS-PAYANTS ASSOCIES"]').some((x) => x.isVisible(true)), null, { timeout: 15000 }).catch(() => {});
}
async function preparerAssurance(client, numero) {
  if (await typeVente() !== '2') { await L.passerEnAssurance(p); }
  await L.choisirClient(p, client.nom);
  const rangs = await rangsBons();
  for (const r of rangs) { await L.saisirBon(p, r, 'PIC' + cfg.poste + '-' + numero + '-' + r); }
  await p.click(await selecteur(L.CHAMP_PRODUIT));
  return rangs.length;
}
async function encaisserAssurance() {
  const net = p.waitForResponse((x) => /\/vente\/net\/assurance/.test(x.url()), { timeout: 30000 });
  net.catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
  await net;
  await attendre(600);
  const m = await message();
  if (m) { await vues.repondre(p, 'ok').catch(() => {}); }
  const aPayer = (await L.rail(p)).net.valeur;
  await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(aPayer), { delay: RYTHME });
  await p.keyboard.press('Tab');
  await attendre(300);
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/assurance/.test(x.url()), { timeout: 60000 });
  rep.catch(() => {});
  const tValidation = Date.now();
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const rc = await rep;
  const corps = await rc.json().catch(() => ({}));
  return { tValidation, cloture: Date.now() - tValidation, http: rc.status(), succes: corps.success === true, net: aPayer, tendu: aPayer,
    msgNet: m ? m.slice(0, 120) : undefined, msg: corps.success ? undefined : String(corps.msg || '').slice(0, 200) };
}

/* fenetres de message restees ouvertes apres un echec (« Produit non ajoute », erreur serveur) : la caissiere clique OK,
   sinon la caisse reste bloquee dessous et toutes les ventes suivantes echouent (13/12 : 1 echec reel, 4 en cascade) */
async function fermerMessages() {
  /* seulement les messages d'echec (erreur, operation echouee, produit non ajoute) ; une question (impression,
     annulation) n'est jamais repondue a la place de la caissiere. Chaque message ferme est consigne. */
  for (let i = 0; i < 4; i++) {
    const texte = await p.evaluate(() => { const m = (window.Ext ? Ext.ComponentQuery.query('messagebox') : []).filter((x) => x.isVisible())[0];
      return m ? (m.el.dom.innerText || '').slice(0, 200) : null; }).catch(() => null);
    if (!texte || !/erreur|echou|échou|non ajout|impossible/i.test(texte)) { return; }
    messagesFermes.push(texte.replace(/\s+/g, ' '));
    const ok = p.locator('.x-message-box:visible a.x-btn:visible').filter({ hasText: /^\s*OK\s*$/ }).first();
    if (await ok.count()) { await ok.click({ timeout: 3000 }).catch(() => {}); } else { break; }
    await p.waitForTimeout(300);
  }
}
async function retourVente() {
  await fermerMessages();
  await L.nouvelleVente(p);
  await p.click(await selecteur(L.CHAMP_PRODUIT));
}

/* ---- une vente ---- */
async function vendre(client) {
  const debut = Date.now();
  const res = { poste: cfg.poste, numero: client.numero, type: client.type, debut, lignes: [], arrivee: client.arrivee };
  const type = client.type === 'assurance' ? '2' : '1';
  if (type === '1' && await typeVente() !== '1') { await L.choisirType(p, 'Au comptant', '1'); }
  if (type === '2') { res.organismes = await preparerAssurance(cfg.clientsAssures[client.numero % cfg.clientsAssures.length], client.numero); }
  await curseurDans(L.CHAMP_PRODUIT, 20000).catch(async () => { await p.click(await selecteur(L.CHAMP_PRODUIT)); });
  const vus = new Set();
  for (const l of client.lignes) {
    let pr;
    if (client.type === 'avoir') { pr = cfg.produitAvoir; } else {
      let k = l.rang % cfg.produits.length;
      while (vus.has(k)) { k = (k + 1) % cfg.produits.length; }
      vus.add(k); pr = cfg.produits[k];
    }
    const qte = client.type === 'avoir' ? cfg.qteAvoir : l.qte;
    const d = await ajouterLigne(pr.cip, qte, client.type === 'avoir' && (await stockAffiche(pr)) < qte);
    res.lignes.push({ cip: pr.cip, qte, liste: d.liste, ajout: d.ajout });
    /* assurance : la caissiere ajoute l'assurance complementaire une fois la vente ouverte, puis tape son bon */
    if (type === '2' && res.lignes.length === 1 && res.organismes < 2) {
      const cl = cfg.clientsAssures[client.numero % cfg.clientsAssures.length];
      const t = Date.now();
      await ajouterComplementaire(cl.complementaire);
      res.ajoutComplementaire = Date.now() - t;
      const rangs = await rangsBons();
      for (const r of rangs.filter((x) => x > res.organismes)) { await L.saisirBon(p, r, 'PIC' + cfg.poste + '-' + client.numero + '-' + r); }
      res.organismes = rangs.length;
      await p.click(await selecteur(L.CHAMP_PRODUIT));
    }
  }
  res.venteId = await L.venteCourante(p);
  venteEnCours = res.venteId;
  C.envoyer('vente-ouverte', { poste: cfg.poste, numero: client.numero, venteId: res.venteId });
  if (client.retrait) { await retirerDerniereLigne(); res.lignes.pop(); res.retrait = true; }
  res.nLignesEcran = await nbLignes();
  const enc = type === '2' ? await encaisserAssurance()
    : await encaisserComptant(client.type === 'ticketMonnaie' ? 'ticketMonnaie' : (client.numero % 2 ? 'arrondi' : 'exact'));
  Object.assign(res, enc);
  res.messageApres = await repondreTicket();
  res.fin = Date.now();
  await p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getCount() === 0; }, L.GRILLE, { timeout: 15000 })
    .catch(() => { res.grilleNonVidee = true; });
  if (client.annuler && res.succes) {
    const ref = await sqlAsync("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + res.venteId + "'");
    const t = Date.now();
    res.annulationHttp = await L.annulerVente(p, ref).catch((e) => 'echec : ' + String(e.message).split(/\r?\n/)[0]);
    res.annulation = Date.now() - t;
    await retourVente();
  }
  return res;
}
const stockAffiche = (pr) => sqlAsync("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + pr.id + "' AND lg_EMPLACEMENT_ID = '1'")
  .then((v) => { if (!/^-?\d+$/.test(String(v).trim())) { throw new Error('stock du produit illisible (' + JSON.stringify(v) + ')'); } return Number(v); });

/* ---- boucle ---- */
async function demarrer(c) {
  cfg = c;
  const s = await C.connecter(cfg.login, cfg.nav, { width: 1366, height: 768 }, async (pg, ctx) => {
    await pg.addInitScript(INSTRUMENTS);
    await ctx.route(/\/api\/v1\/vente\/ticket\/(vno|vo)(\?.*)?$/, (route) => (route.request().method() === 'POST' ? capterTicket(route) : route.continue()));
  });
  b = s.b; p = s.p;
  suivi = C.suivreRequetes(p, cfg.poste);
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  if (cfg.nav !== 'firefox') { cdp = await p.context().newCDPSession(p); await cdp.send('HeapProfiler.enable'); }
  await L.nouvelleVente(p);
  await p.click(await selecteur(L.CHAMP_PRODUIT));
  C.envoyer('compteurs', { poste: cfg.poste, vente: 0, compteurs: await compteurs() });
  C.envoyer('pret', { poste: cfg.poste });
}

let file = Promise.resolve();
async function servir(client) {
  let res;
  try {
    res = await vendre(client);
  } catch (e) {
    res = { poste: cfg.poste, numero: client.numero, type: client.type, echec: String(e.message).split(/\r?\n/)[0].slice(0, 300), ecran: (await message()).slice(0, 200) };
    const capture = path.join(cfg.dossier, 'echec-caisse' + cfg.poste + '-client' + client.numero + '.png');
    await p.screenshot({ path: capture }).catch(() => {});
    res.capture = capture;
    res.venteId = await L.venteCourante(p).catch(() => null);
    /* reprise : boite fermee, ecran de vente rouvert par le menu */
    await p.keyboard.press('Escape').catch(() => {});
    if (await message()) { await vues.repondre(p, 'no').catch(() => vues.repondre(p, 'ok')).catch(() => {}); }
    await retourVente().catch((x) => { res.repriseImpossible = String(x.message).split(/\r?\n/)[0]; });
    if (messagesFermes.length) { res.messagesFermes = messagesFermes.splice(0); }
  }
  ventesFaites++;
  Object.assign(res, await lireMesures().catch(() => ({ frappe: [], taches: [], misesEnPage: [] })));
  res.saisiesPerdues = saisiesPerdues; saisiesPerdues = 0;
  C.envoyer('vente', res);
  if (ventesFaites % cfg.pas === 0) {
    C.envoyer('compteurs', { poste: cfg.poste, vente: ventesFaites, compteurs: await compteurs().catch((e) => ({ erreur: e.message })) });
    C.envoyer('requetes', Object.assign({ poste: cfg.poste }, suivi.vider()));
  }
  C.envoyer('libre', { poste: cfg.poste });
}

process.on('message', (m) => {
  if (m.cmd === 'init') { demarrer(m.cfg).catch((e) => { C.envoyer('panne', { poste: m.cfg.poste, detail: String(e.stack || e).slice(0, 800) }); process.exit(2); }); }
  if (m.cmd === 'client') { file = file.then(() => servir(m.client)); }
  if (m.cmd === 'fin') {
    file = file.then(async () => {
      await attendre(cfg.spouleurMs + 3000).catch(() => {});
      C.envoyer('compteurs', { poste: cfg.poste, vente: ventesFaites, compteurs: await compteurs().catch((e) => ({ erreur: e.message })) });
      C.envoyer('requetes', Object.assign({ poste: cfg.poste }, suivi.vider()));
      C.envoyer('fini', { poste: cfg.poste, ventes: ventesFaites });
      await b.close().catch(() => {});
      process.exit(0);
    });
  }
});
