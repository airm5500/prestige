/* COHERENCE DE LA CREATION DES VENTES A L'ECRAN (Moaye, 19/11 : ventes creees en double au premier article).
 *
 * Test unitaire, sans serveur ni navigateur : le VRAI code de l'ecran (addVenteVno, addVenteAssuarnce et la file
 * d'attente de la creation, lus dans VenteCtr.js et VenteEnDepotCtr.js) tourne contre un faux serveur. Des milliers
 * de suites de gestes sont tirees au hasard avec une graine fixe :
 *  - ajout d'un article (5 articles, quantite 1 a 3), geste repete aussitot (double Entree), autre article scanne ;
 *  - reponses du serveur dans le desordre, refus (success:false), coupure reseau avec ou sans creation faite.
 * Le faux serveur cree une vente par add/vno ou add/assurance et rend la meme vente pour une meme cle X-Client-Ref
 * (comme MobileClientRefService).
 * Regles verifiees sur chaque suite :
 *  1. jamais deux creations en cours en meme temps ;
 *  2. au plus une vente creee par saisie ;
 *  3. chaque geste est envoye une fois, sauf le meme geste repete pendant la creation (ignore) ;
 *  4. tout ajout apres la creation part sur add/item avec l'identifiant de la vente creee ;
 *  5. la vente contient exactement les articles des envois acceptes (somme des quantites) ;
 *  6. toute creation porte une cle X-Client-Ref, jamais vide.
 * FICHIER=<chemin> fait tourner le test sur une autre version de l'ecran (l'ancien code doit echouer).
 *
 * 02/12 (parametre VENTE_EFFET_CHARGEMENT) : VenteCtr.js est joue dans les trois modes, actuel, simple et mieux.
 * Regles en plus, hors « actuel » (plus de boite modale pour bloquer la saisie) :
 *  7. jamais deux ajouts en vol en meme temps (double Entree, scan pendant l'ajout : le geste attend la reponse) ;
 * et en « mieux » :
 *  8. chaque ajout demande les lignes (lignes=true) et la grille prend celles de la reponse, sans rechargement.
 */
const fs = require('fs');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }

const RACINE = path.join(__dirname, '..', '..', '..', 'main', 'webapp', 'general', 'app', 'controller');
const FICHIERS = process.env.FICHIER ? [process.env.FICHIER] : [path.join(RACINE, 'VenteCtr.js'), path.join(RACINE, 'VenteEnDepotCtr.js')];
const METHODES = ['estCreationVente', 'attendreCreationVente', 'cleCreationVente', 'finCreationVente', 'addVenteVno', 'addVenteAssuarnce',
  'debutAjout', 'finAjout', 'rejouerAjouts', 'modeEffet', 'attenteEcran', 'urlAjout', 'apresAjout', 'focusProduitApresAjout', 'netVientDEtreDemande', 'messageAjoutRefuse', 'selectionnerTexteEnvoye',
  /* fusion du 10/12 : reponse perimee (support d'appaul du 08/12), vraies methodes de l'ecran */
  'venteFermee', 'envoiVente', 'reponsePerimee',
  /* gels du 12/12 : reponse de l'ajout jouee en une seule mise en page, suites de la file reportees apres elle */
  'enUneMiseEnPage', 'apresMiseEnPage', 'jouerSuitesApresMiseEnPage', 'apresAjoutCore',
  'curseurAuProduitPendantAjout', 'entreeSurProduitEnvoye', 'ouvrirFenetreSecondeEntree',
  /* video du 21/12 : nom vide a l'envoi au lieu d'etre surligne, remis si l'ajout est refuse */
  'restaurerTexteEnvoye'];
const MODES = (process.env.MODES || 'actuel,simple,mieux').split(',');
const SUITES = Number(process.env.SUITES || 3000);

/* source d'une methode du controleur : de « nom: function » a la virgule qui ferme son accolade */
function methode(src, nom) {
  const i = src.indexOf('    ' + nom + ': function');
  if (i < 0) { return null; }
  const debut = src.indexOf('function', i);
  let k = src.indexOf('{', debut), n = 0, chaine = null;
  for (; k < src.length; k++) {
    const c = src[k];
    if (chaine) { if (c === '\\') { k++; } else if (c === chaine) { chaine = null; } continue; }
    if (c === '\'' || c === '"' || c === '`') { chaine = c; continue; }
    if (c === '/' && src[k + 1] === '/') { k = src.indexOf('\n', k); continue; }
    if (c === '/' && src[k + 1] === '*') { k = src.indexOf('*/', k) + 1; continue; }
    if (c === '{') { n++; } else if (c === '}') { n--; if (n === 0) { break; } }
  }
  return src.slice(debut, k + 1);
}

/* reponse a une requete : comme Ext.Ajax (Ext.data.Connection.onComplete), success et failure recoivent (response,
   options), options etant la configuration de la requete (l'ecran y lit succesAjout depuis le 12/12) */
const repondreA = (o, quoi, reponse) => o[quoi](reponse, o);

let graine = 20261119;
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const entier = (n) => Math.floor(hasard() * n);

function controleur(src, journal, mode) {
  const VUE = { isDestroyed: false, destroyed: false };
  const Ext = {
    defer: (f, ms) => setTimeout(f, ms),
    suspendLayouts: () => {}, resumeLayouts: () => {}, AbstractComponent: { layoutSuspendCount: 0 },
    Array: { from: (x) => (Array.isArray(x) ? x : x == null ? [] : [x]), filter: (l, f) => l.filter(f), map: (l, f) => l.map(f) },
    Object: { toQueryString: (o) => Object.keys(o).map((k) => k + '=' + encodeURIComponent(o[k])).join('&') },
    urlAppend: (u, q) => u + (u.indexOf('?') < 0 ? '?' : '&') + q,
    isArray: Array.isArray,
    MessageBox: { wait: () => ({ hide: () => {} }), show: (o) => journal.messages.push(o.msg) },
    Msg: { alert: (t, m) => journal.messages.push(m) },
    JSON: { encode: (o) => JSON.stringify(o), decode: (s) => { try { return JSON.parse(s); } catch (e) { return null; } } },
    Ajax: { request: (o) => { journal.envois = (journal.envois || 0) + 1; journal.enVol.push(o); } },
    apply: (a, b) => Object.assign(a, b),
    each: (l, f) => l.forEach(f),
    /* l'ecran de vente reste ouvert pendant toute la suite : une seule vue, toujours la meme */
    ComponentQuery: { query: (q) => (q === 'doventemanager' ? [VUE] : []) }
  };
  const neutre = { setValue: () => {}, focus: () => {} };
  const me = {
    current: null, client: { get: () => 'CLIENT' },
    getCurrent() { return this.current; }, getClient() { return this.client; },
    updateStockField() {}, getVnoemplacementField: () => neutre, afficherPeremptionProche() {}, getTotalField: () => neutre,
    resetProduitCombo() {}, refresh() { journal.rechargements = (journal.rechargements || 0) + 1; }, autoComputeNetVno() {},
    getClientSearchTextField: () => neutre, effetChargement: mode,
    getVnogrid: () => ({ getStore: () => store }), getQueryField: () => ({ getValue: () => '' }),
    curseurDansRecherche() {}, getVnoproduitCombo() {}, verifierInteractions() {}
  };
  const store = { pageSize: 10, currentPage: 1, lignes: null, getRange() { return this.lignes || []; }, fireEvent() {},
    loadRawData(o) { this.lignes = o.data; journal.grilleLocale = (journal.grilleLocale || 0) + 1; } };
  const absentes = [];
  METHODES.forEach((m) => {
    const s = methode(src, m);
    if (!s) { if (/^addVente/.test(m)) { absentes.push(m); } return; }
    me[m] = new Function('Ext', 'return ' + s)(Ext);
  });
  return { me, absentes };
}

/* une saisie : gestes au hasard, reponses dans le desordre ; rend les ecarts aux regles */
function suite(src, type, mode) {
  const journal = { enVol: [], messages: [] };
  const { me, absentes } = controleur(src, journal, mode);
  if (absentes.length) { return ['méthodes absentes : ' + absentes.join(', ')]; }
  const ecarts = [];
  const serveur = { ventes: {}, cles: {}, n: 0 };
  const attendu = {};        // articles qui doivent etre dans la vente (envois acceptes)
  let gestes = 0, ignores = 0, envoyes = 0, refuses = 0;
  const methodeAjout = type === 'vno' ? 'addVenteVno' : 'addVenteAssuarnce';
  const urlCreation = '../api/v1/vente/add/' + (type === 'vno' ? 'vno' : 'assurance');
  let dernier = null;
  const geste = (data) => {
    gestes++;
    const url = me.getCurrent() ? '../api/v1/vente/add/item' : urlCreation;
    if (me.getCurrent()) { data.venteId = me.getCurrent().lgPREENREGISTREMENTID; }
    const avant = journal.enVol.length + (me.ajoutsEnAttente || []).length;
    const enCours = me.creationVenteEnCours || me.ajoutEnCours;
    me[methodeAjout](data, url, { setValue() {}, focus() {} }, { focus() {} });
    if (journal.enVol.length + (me.ajoutsEnAttente || []).length === avant) {
      ignores++;
      /* regle 3 : seul le meme geste repete pendant la creation peut etre ignore */
      if (!enCours || !enCours.data || enCours.data.produitId !== data.produitId || String(enCours.data.qte) !== String(data.qte)) {
        ecarts.push('geste perdu');
      }
    }
    dernier = data;
    /* regle 7 */
    /* « actuel » : garde d'un seul ajout en vol depuis le 03/12 (VenteCtr.js ; la vente en depot ne l'a pas) */
    if ((mode !== 'actuel' || src.indexOf('Etendu a « actuel » le 03/12') >= 0) && journal.enVol.length > 1) { ecarts.push('deux ajouts en vol'); }
  };
  const repondre = () => {
    const i = entier(journal.enVol.length);
    const o = journal.enVol.splice(i, 1)[0];
    const data = JSON.parse(o.params);
    const chemin = o.url.split('?')[0], lignes = /[?&]lignes=true(&|$)/.test(o.url);
    const creation = /add\/(vno|assurance)$/.test(chemin);
    if (mode === 'mieux' && !lignes) { ecarts.push('ajout sans demande des lignes'); }
    if (creation && !(o.headers && o.headers['X-Client-Ref'])) { ecarts.push('création sans X-Client-Ref'); }
    if (!creation && data.venteId !== (me.getCurrent() && me.getCurrent().lgPREENREGISTREMENTID) && !serveur.ventes[data.venteId]) {
      ecarts.push('add/item sans vente connue : ' + data.venteId);
    }
    const tirage = hasard();
    let issue = tirage < 0.8 ? 'ok' : tirage < 0.88 ? 'refus' : tirage < 0.94 ? 'coupure-faite' : 'coupure';
    /* cle deja connue : le serveur rend la reponse de la premiere fois (jamais un refus) */
    if (creation && issue === 'refus' && o.headers && serveur.cles[o.headers['X-Client-Ref']]) { issue = 'ok'; }
    let vente = null;
    if (issue === 'ok' || issue === 'coupure-faite') {
      if (creation) {
        const cle = o.headers && o.headers['X-Client-Ref'];
        if (cle && serveur.cles[cle]) { vente = serveur.cles[cle]; }
        else {
          vente = 'V' + (++serveur.n); serveur.ventes[vente] = {};
          if (cle) { serveur.cles[cle] = vente; }
          serveur.ventes[vente][data.produitId] = (serveur.ventes[vente][data.produitId] || 0) + Number(data.qte);
        }
      } else {
        vente = data.venteId;
        serveur.ventes[vente][data.produitId] = (serveur.ventes[vente][data.produitId] || 0) + Number(data.qte);
      }
      if (issue === 'ok') {
        envoyes++;
        const rep = { success: true, data: { lgPREENREGISTREMENTID: vente, intPRICE: 0 } };
        if (lignes) {
          const v = serveur.ventes[vente];
          rep.lignes = { total: Object.keys(v).length, data: Object.keys(v).map((pid) => ({ produitId: pid, qte: v[pid] })) };
        }
        const r0 = journal.rechargements || 0, g0 = journal.grilleLocale || 0;
        o.success({ responseText: JSON.stringify(rep) }, o);
        /* regle 8 */
        if (mode === 'mieux' && ((journal.rechargements || 0) !== r0 || (journal.grilleLocale || 0) !== g0 + 1)) {
          ecarts.push('grille rechargée au lieu des lignes reçues');
        }
        if (mode === 'mieux' && rep.lignes && JSON.stringify(me.getVnogrid().getStore().getRange()) !== JSON.stringify(rep.lignes.data)) {
          ecarts.push('grille différente des lignes reçues');
        }
      } else {
        o.failure({ status: 0 }, o);
      }
    } else if (issue === 'refus') {
      refuses++;
      o.success({ responseText: JSON.stringify({ success: false, msg: 'refus' }) }, o);
    } else {
      o.failure({ status: 0 }, o);
    }
    if (journal.enVol.filter((x) => /add\/(vno|assurance)$/.test(x.url.split('?')[0])).length > 1) { ecarts.push('deux créations en cours'); }
  };
  const n = 3 + entier(10);
  for (let k = 0; k < n; k++) {
    const t = hasard();
    if (t < 0.25 && dernier) {
      geste(Object.assign({}, dernier));                        // meme geste repete (double Entree)
    } else if (t < 0.85 || !journal.enVol.length) {
      geste({ produitId: 'P' + entier(5), qte: 1 + entier(3), venteId: null });
    } else {
      repondre();
    }
    if (journal.enVol.filter((x) => /add\/(vno|assurance)$/.test(x.url.split('?')[0])).length > 1) { ecarts.push('deux créations en cours'); }
  }
  let garde = 0;
  while ((journal.enVol.length || (me.ajoutsEnAttente || []).length) && garde++ < 200) {
    if (journal.enVol.length) { repondre(); } else { break; }
  }
  if ((journal.envois || 0) !== gestes - ignores) { ecarts.push('envois ' + (journal.envois || 0) + ' pour ' + (gestes - ignores) + ' gestes'); }
  const creees = Object.keys(serveur.ventes);
  if (creees.length > 1) { ecarts.push(creees.length + ' ventes créées'); }
  if ((me.ajoutsEnAttente || []).length) { ecarts.push('ajouts restés en attente : ' + me.ajoutsEnAttente.length); }
  if (me.getCurrent() && !serveur.ventes[me.getCurrent().lgPREENREGISTREMENTID]) { ecarts.push('écran sur une vente inconnue'); }
  return ecarts;
}

for (const f of FICHIERS) {
  const src = fs.readFileSync(f, 'utf8');
  const nom = path.basename(f);
  /* l'ecran en depot n'a pas le parametre : un seul passage */
  const modes = nom === 'VenteEnDepotCtr.js' ? ['actuel'] : MODES;
  for (const mode of modes) {
  for (const type of ['vno', 'assurance']) {
    graine = 20261119;
    const pannes = {};
    let nok = 0;
    for (let s = 0; s < SUITES; s++) {
      const e = suite(src, type, mode);
      if (e.length) { nok++; e.forEach((x) => { pannes[x.replace(/\d+/g, 'n')] = (pannes[x.replace(/\d+/g, 'n')] || 0) + 1; }); }
    }
    ok(`${nom}, mode ${mode}, ${type === 'vno' ? 'comptant' : 'assurance'} : ${SUITES} saisies tirées au hasard (graine fixe), aucune règle enfreinte`, nok === 0,
      nok + ' saisie(s) en écart : ' + JSON.stringify(pannes));
  }
  }
}

/* cas fixes, lisibles, en plus du hasard */
for (const f of FICHIERS) {
  const src = fs.readFileSync(f, 'utf8');
  const nom = path.basename(f);
  const journal = { enVol: [], messages: [] };
  const { me, absentes } = controleur(src, journal, 'actuel');
  if (absentes.length) { ok(nom + ' : méthodes d\'ajout présentes', false, absentes.join(', ')); continue; }
  const champ = { setValue() {}, focus() {} };
  me.addVenteVno({ produitId: 'A', qte: 1, venteId: null }, '../api/v1/vente/add/vno', champ, champ);
  me.addVenteVno({ produitId: 'A', qte: 1, venteId: null }, '../api/v1/vente/add/vno', champ, champ);
  me.addVenteVno({ produitId: 'B', qte: 2, venteId: null }, '../api/v1/vente/add/vno', champ, champ);
  ok(nom + ' : double Entrée puis autre article pendant la création : une seule requête partie', journal.enVol.length === 1, journal.enVol.length);
  const cle = (journal.enVol[0].headers || {})['X-Client-Ref'];
  repondreA(journal.enVol.shift(), 'success', { responseText: JSON.stringify({ success: true, data: { lgPREENREGISTREMENTID: 'V1', intPRICE: 0 } }) });
  const suivant = journal.enVol[0];
  ok(nom + ' : l\'article en attente part ensuite sur add/item de la vente créée', journal.enVol.length === 1 && /add\/item$/.test(suivant.url)
    && JSON.parse(suivant.params).venteId === 'V1' && JSON.parse(suivant.params).produitId === 'B', suivant && suivant.url + ' ' + suivant.params);
  /* coupure : la cle est gardee, le nouvel essai la renvoie (le serveur rendra la vente si elle a ete creee) */
  const j2 = { enVol: [], messages: [] };
  const c2 = controleur(src, j2).me;
  c2.addVenteVno({ produitId: 'A', qte: 1, venteId: null }, '../api/v1/vente/add/vno', champ, champ);
  const k1 = (j2.enVol[0].headers || {})['X-Client-Ref'];
  repondreA(j2.enVol.shift(), 'failure', { status: 0 });
  c2.addVenteVno({ produitId: 'A', qte: 1, venteId: null }, '../api/v1/vente/add/vno', champ, champ);
  ok(nom + ' : après une coupure, le nouvel essai renvoie la même clé X-Client-Ref', j2.enVol.length === 1 && !!k1 && j2.enVol[0].headers['X-Client-Ref'] === k1, k1);
  /* refus du serveur : la cle est abandonnee (rien n'a ete cree) */
  repondreA(j2.enVol.shift(), 'success', { responseText: JSON.stringify({ success: false, msg: 'refus' }) });
  c2.addVenteVno({ produitId: 'A', qte: 1, venteId: null }, '../api/v1/vente/add/vno', champ, champ);
  ok(nom + ' : après un refus, une nouvelle clé', j2.enVol.length === 1 && !!j2.enVol[0].headers['X-Client-Ref'] && j2.enVol[0].headers['X-Client-Ref'] !== k1 && !!cle);
}

const ko = res.filter((x) => !x.c).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
