/*
 * SONDE DES GELS 2.0 : TEST DE COHERENCE (etape B du plan des sondes, 16/12).
 *
 * Le vrai fichier sonde-gels.js est charge dans un bac a sable node avec une horloge simulee (minuteurs, page cachee,
 * veille, touches), sur 240 journees tirees au hasard avec une graine fixe (plusieurs milliers d'ecarts du minuteur et
 * de touches). Le scenario sait ce qu'il a provoque ; les releves envoyes doivent le dire exactement :
 *   - classement exclusif des ecarts : blocage de 1,1 a 29,8 s page visible = un gel (de demarrage dans les 30
 *     premieres secondes, de travail ensuite), au-dela de 30 s = une veille et jamais un gel, page cachee = ecart ecarte
 *     (ecartes.caches), jamais un gel ; aucun gel de plus de 30 s ;
 *   - sequences : 1, 2, 3... sans trou ni doublon dans chaque chargement de page ; identifiant de chargement neuf a
 *     chaque chargement ; numero de chargement qui suit ;
 *   - compteurs : cumul envoye = somme des releves (gels, veilles, ecarts caches, touches bloquees et leurs repetitions,
 *     touches) ; touches comptees = touches tapees hors repetitions bloquees ; tranches = total ;
 *   - touche bloquee : une rafale de plus de 15 appuis en moins d'une seconde = un episode, ses repetitions comptees a
 *     part ; une touche maintenue lentement n'en est pas une ;
 *   - onglet inactif : un releve toutes les 10 min au plus ;
 *   - aucune touche reelle dans le releve local, version 2.0 sur chaque releve ;
 *   - une autre sonde deja la : rien d'installe, un seul releve « autreSonde » ; arrivee apres : un releve « autreSonde »
 *     puis plus rien.
 * Aucun serveur, aucune base : node seul. Echoue sur la sonde d'avant la 2.0 (veilles comptees en gels, ni version ni
 * compteurs d'ecarts).
 *
 * Usage : node support/test-sonde-gels-coherence-1612.js [chemin de sonde-gels.js]
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SOURCE = fs.readFileSync(process.argv[2] || path.join(__dirname, '../../../main/webapp/general/resources/js/sonde-gels.js'), 'utf8');
const RealDate = Date;
const res = [];
let echecsDetail = 0;
function ok(n, c, d) {
  res.push({ n, c: !!c });
  if (!c && echecsDetail++ > 40 && !/^codex/.test(n)) { return; }
  if (!c || process.env.BAVARD) { console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 400) + ']' : '')); }
}
/* releve local : la classe « caractere », « autre », ou le nom d'une touche de commande ; jamais un mot */
const TOUCHES_PERMISES = /^(caractere|autre|Enter|Tab|Escape|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Arrow(Up|Down|Left|Right)|Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|ContextMenu|Unidentified|Dead|F([1-9]|1[0-2]))$/;
function alea(graine) { let s = graine >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function stockage() {
  const m = new Map();
  return { get length() { return m.size; }, key: (i) => Array.from(m.keys())[i] || null, getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), _m: m };
}

/* un chargement de page : horloge, minuteurs, document, XMLHttpRequest ; stockages partages entre chargements */
function page(H, partage, avant) {
  const timers = []; let nid = 0;
  const env = { envois: [], etatServi: false };
  const planifier = (fn, ms, every) => { const t = { id: ++nid, at: H.now + Math.max(0, ms || 0), fn, every, der: H.now }; timers.push(t); return t.id; };
  const ecouteurs = {}, ecWin = {};
  const doc = {
    hidden: false, get visibilityState() { return this.hidden ? 'hidden' : 'visible'; },
    activeElement: { id: 'produit-inputEl', type: 'text' },
    addEventListener: (t, f) => { (ecouteurs[t] = ecouteurs[t] || []).push(f); },
    getElementsByTagName: () => ({ length: 1234 }),
    createElement: () => ({ style: {}, appendChild() {}, addEventListener() {}, parentNode: null, click() {} }),
    body: { appendChild(e) { e.parentNode = { removeChild() { e.parentNode = null; } }; } },
  };
  function XHR() { this._h = {}; this._l = []; this.status = 0; this.responseText = ''; }
  XHR.prototype.open = function (m, u) { this._m = m; this._u = String(u); };
  XHR.prototype.setRequestHeader = function (k, v) { this._h[k] = v; };
  XHR.prototype.addEventListener = function (t, f) { if (t === 'loadend') { this._l.push(f); } };
  XHR.prototype.getResponseHeader = function () { return null; };
  XHR.prototype.send = function (corps) {
    const x = this;
    if (/sonde-gels\/etat$/.test(x._u)) { env.etatServi = true; }
    if (/support\/sonde-gels$/.test(x._u)) { env.envois.push({ t: H.now, voie: 'xhr', corps: JSON.parse(corps) }); }
    planifier(() => { x.status = 200; x.responseText = JSON.stringify({ actif: true, ecrit: true }); if (x.onload) { x.onload(); } x._l.forEach((f) => f()); }, 5);
  };
  const DateF = function (...a) { return a.length ? new RealDate(...a) : new RealDate(H.mur()); };
  DateF.now = () => H.mur(); DateF.UTC = RealDate.UTC; DateF.parse = RealDate.parse; DateF.prototype = RealDate.prototype;
  const MathF = Object.create(Math); MathF.random = H.rnd;
  const bac = {
    document: doc, XMLHttpRequest: XHR, Date: DateF, Math: MathF, URL, Blob, JSON, Object, Array, String, Number, RegExp, Infinity, isNaN, parseFloat,
    encodeURIComponent, console,
    localStorage: partage.local, sessionStorage: partage.session,
    location: { href: 'http://poste:8080/prestige/general/index.jsp', origin: 'http://poste:8080' },
    navigator: { userAgent: 'Mozilla/5.0 Firefox/128.0', sendBeacon: (u, b) => { env.envois.push({ t: H.now, voie: 'beacon', corps: null }); return true; } },
    fetch: (u, i) => { env.envois.push({ t: H.now, voie: 'fetch', corps: JSON.parse(i.body) }); return Promise.resolve({}); },
    performance: { now: () => H.now, getEntriesByType: () => [{ type: partage.chargements ? 'reload' : 'navigate' }] },
    setTimeout: (f, ms) => planifier(f, ms, 0), setInterval: (f, ms) => planifier(f, ms, ms), clearTimeout() {}, clearInterval() {},
    requestAnimationFrame: (f) => planifier(f, 16, 0),
    addEventListener: (t, f) => { (ecWin[t] = ecWin[t] || []).push(f); },
  };
  bac.window = bac;
  if (avant) { avant(bac); }
  vm.createContext(bac);
  vm.runInContext(SOURCE, bac);
  partage.chargements = (partage.chargements || 0) + 1;
  /* deroulement : chaque minuteur echu s'execute a son heure ; page cachee : minuteurs ralentis a ~1 s */
  env.avancer = (ms) => {
    const fin = H.now + ms;
    for (;;) {
      let p = null;
      for (const t of timers) { if (!t.mort && t.at <= fin && (!p || t.at < p.at || (t.at === p.at && t.id < p.id))) { p = t; } }
      if (!p) { break; }
      H.now = Math.max(H.now, p.at);
      if (p.every) {
        const pas = doc.hidden ? Math.max(p.every, 1000 + Math.floor(H.rnd() * 25) - 10) : p.every;
        p.at = (p.at + pas < H.now) ? H.now + pas : p.at + pas;
      } else { p.mort = true; }
      p.fn();
    }
    H.now = fin;
  };
  env.bloquer = (ms) => { H.now += ms; }; /* fil principal pris : aucun minuteur ne passe */
  env.touche = (code, key) => { (ecouteurs.keydown || []).forEach((f) => f({ key, code, timeStamp: H.now })); };
  env.clic = () => { (ecouteurs.mousedown || []).forEach((f) => f({ timeStamp: H.now })); };
  env.cacher = (c) => { doc.hidden = c; (ecouteurs.visibilitychange || []).forEach((f) => f()); };
  env.fermer = () => { (ecWin.pagehide || []).forEach((f) => f()); timers.forEach((t) => { t.mort = true; }); };
  env.bac = bac;
  return env;
}

/* ---------- une journee tiree au hasard ---------- */
function journee(graine) {
  const rnd = alea(graine);
  const H = { now: 0, base: RealDate.UTC(2026, 11, 16, 7, 0, 0), rnd, mur() { return this.base + this.now; } };
  const partage = { local: stockage(), session: stockage() };
  /* releve local d'une version d'avant la 2.0, avec la touche tapee : doit etre nettoye */
  partage.local.setItem('prestige.sondeGels.touches.ancien1', JSON.stringify({ onglet: 'ancien1', sauveMs: H.mur(), touches: [{ heure: '06:59:00', delaiMs: 20, touche: 'K' }, { heure: '06:59:01', delaiMs: 20, touche: 'Enter' }, { heure: '06:59:02', delaiMs: 20, touche: 'Dupont' }, { heure: '06:59:03', delaiMs: 20, touche: 'Secret123' }] }));
  const attendu = { gels: 0, demarrage: 0, veilles: 0, cachesMin: 0, touches: 0, repetitions: 0, episodes: 0, charges: 0, inactifs: [] };
  const pages = [];
  let lettres = 0;
  const nbChargements = 1 + Math.floor(rnd() * 3);
  for (let c = 0; c < nbChargements; c++) {
    const P = page(H, partage);
    pages.push(P);
    attendu.charges++;
    P.avancer(50); /* reponse de l'etat : la sonde s'installe */
    const debut = H.now;
    /* demarrage : blocages dans les 25 premieres secondes */
    for (let i = Math.floor(rnd() * 3); i > 0; i--) {
      P.avancer(500 + Math.floor(rnd() * 3000));
      if (H.now - debut < 25000) { P.bloquer(1100 + Math.floor(rnd() * 2500)); attendu.demarrage++; P.avancer(200); }
    }
    P.avancer(Math.max(0, debut + 31000 - H.now));
    const n = 15 + Math.floor(rnd() * 30);
    for (let e = 0; e < n; e++) {
      const k = rnd();
      if (k < 0.25) { /* frappes ordinaires, delais ordinaires ou bloquants */
        for (let i = 1 + Math.floor(rnd() * 8); i > 0; i--) {
          const code = 'Key' + String.fromCharCode(65 + (lettres++ % 26));
          P.touche(code, code.slice(3).toLowerCase());
          const z = rnd();
          if (z < 0.1) { P.bloquer(1200 + Math.floor(rnd() * 3000)); attendu.gels++; } else if (z < 0.2) { P.bloquer(150 + Math.floor(rnd() * 100)); }
          attendu.touches++;
          P.avancer(250 + Math.floor(rnd() * 400));
        }
      } else if (k < 0.45) { /* gel de travail */
        P.bloquer(1100 + Math.floor(rnd() * 28700)); attendu.gels++; P.avancer(300 + Math.floor(rnd() * 5000));
      } else if (k < 0.55) { /* veille ou verrouillage, page restee visible */
        P.bloquer(30200 + Math.floor(rnd() * (rnd() < 0.5 ? 60000 : 3600000))); attendu.veilles++; P.avancer(300);
      } else if (k < 0.65) { /* page cachee, avec ou sans blocage pendant */
        P.cacher(true);
        P.avancer(2000 + Math.floor(rnd() * 120000));
        if (rnd() < 0.5) { P.bloquer(1500 + Math.floor(rnd() * 40000)); attendu.cachesMin++; P.avancer(1500); }
        P.cacher(false);
        P.avancer(500);
      } else if (k < 0.72) { /* touche bloquee : rafale rapide */
        const r = 20 + Math.floor(rnd() * 60), code = 'Digit' + Math.floor(rnd() * 10);
        for (let i = 0; i < r; i++) { P.touche(code, code.slice(5)); P.avancer(20 + Math.floor(rnd() * 30)); }
        attendu.touches += 15; attendu.repetitions += r - 15; attendu.episodes++;
        P.avancer(1500);
        P.touche('Tab', 'Tab'); attendu.touches++; P.avancer(300); /* fin de l'episode */
      } else if (k < 0.77) { /* touche maintenue lentement : pas bloquee */
        const code = 'ArrowDown';
        for (let i = 0; i < 20; i++) { P.touche(code, code); attendu.touches++; P.avancer(120); }
        P.avancer(300);
      } else if (k < 0.85) { /* onglet inactif 20 a 40 min */
        const d = 1200000 + Math.floor(rnd() * 1200000), t0 = H.now, avantN = P.envois.length;
        P.avancer(d);
        attendu.inactifs.push({ t0, d, envois: () => P.envois.filter((x) => x.t > t0 + 600000 && x.t <= t0 + d).length });
        void avantN;
      } else { /* temps ordinaire */
        P.clic(); P.avancer(1000 + Math.floor(rnd() * 90000));
      }
    }
    P.avancer(70000);
    P.fermer();
  }
  return { attendu, pages, partage };
}

function verifier(j, graine) {
  const { attendu, pages, partage } = j;
  const corps = [];
  pages.forEach((P, i) => P.envois.forEach((e) => { if (e.corps) { corps.push(Object.assign({ page: i }, e.corps)); } }));
  const somme = (f) => corps.reduce((s, c) => s + f(c), 0);
  const g = '[graine ' + graine + '] ';
  ok(g + 'version 2.0 sur chaque releve', corps.length > 0 && corps.every((c) => c.version === '2.0'), corps.length);
  const travail = somme((c) => (c.gels || []).filter((x) => x.moment === 'travail').length);
  const dem = somme((c) => (c.gels || []).filter((x) => x.moment === 'demarrage').length);
  ok(g + 'gels de travail = blocages provoques page visible', travail === attendu.gels, travail + ' / ' + attendu.gels);
  ok(g + 'gels de demarrage = blocages des 30 premieres secondes', dem === attendu.demarrage, dem + ' / ' + attendu.demarrage);
  const veilles = somme((c) => (c.ecartes ? c.ecartes.veilles : 0));
  ok(g + 'veilles = blocages de plus de 30 s, jamais des gels', veilles === attendu.veilles, veilles + ' / ' + attendu.veilles);
  ok(g + 'aucun gel de plus de 30 s ni de moins de 1 s', corps.every((c) => (c.gels || []).every((x) => x.dureeMs > 1000 && x.dureeMs <= 30000)));
  ok(g + 'veilles listees de plus de 30 s', corps.every((c) => (c.veilles || []).every((x) => x.dureeMs > 30000)));
  const caches = somme((c) => (c.ecartes ? c.ecartes.caches : 0));
  ok(g + 'blocages page cachee ecartes et comptes', caches >= attendu.cachesMin, caches + ' >= ' + attendu.cachesMin);
  ok(g + 'cause donnee a chaque gel', corps.every((c) => (c.gels || []).every((x) => x.cause === 'hors ExtJS')));
  /* sequences et chargements */
  const parCh = {};
  corps.forEach((c) => { const k = c.chargement && c.chargement.id; (parCh[k] = parCh[k] || []).push(c); });
  const ids = Object.keys(parCh);
  ok(g + 'un identifiant de chargement par page chargee', ids.length === attendu.charges && ids.every((k) => /^[a-z0-9]{4,20}$/.test(k)), ids.join(','));
  const numeros = ids.map((k) => parCh[k][0].chargement.numero).sort((a, b) => a - b);
  ok(g + 'numeros de chargement 1..n', numeros.every((n, i) => n === i + 1), numeros.join(','));
  ids.forEach((k) => {
    const s = parCh[k].map((c) => c.sequence);
    ok(g + 'sequence sans trou ni doublon (' + k + ')', s.every((x, i) => x === i + 1), s.join(','));
    ok(g + 'cumul.envois = sequence (' + k + ')', parCh[k].every((c) => c.cumul && c.cumul.envois === c.sequence));
    const der = parCh[k][parCh[k].length - 1].cumul, L = parCh[k];
    if (!der || !L.every((c) => c.ecartes && c.bloquees && c.cumul)) { ok(g + 'cumul = somme des releves (' + k + ')', false, 'cumul, ecartes ou bloquees absents'); return; }
    const sl = (f) => L.reduce((a, c) => a + f(c), 0);
    ok(g + 'cumul = somme des releves (' + k + ')',
      der.gels === sl((c) => c.gels.filter((x) => x.moment === 'travail').length)
      && der.gelsDemarrage === sl((c) => c.gels.filter((x) => x.moment === 'demarrage').length)
      && der.veilles === sl((c) => c.ecartes.veilles) && der.ecartsCaches === sl((c) => c.ecartes.caches)
      && der.touchesBloquees === sl((c) => c.bloquees.length) && der.repetitionsBloquees === sl((c) => c.touches.bloquees)
      && der.touches === sl((c) => c.touches.total), JSON.stringify(der));
  });
  /* touches */
  const tot = somme((c) => c.touches.total), rep = somme((c) => c.touches.bloquees || 0), ep = somme((c) => (c.bloquees || []).length);
  ok(g + 'touches comptees = touches tapees hors repetitions bloquees', tot === attendu.touches, tot + ' / ' + attendu.touches);
  ok(g + 'repetitions bloquees comptees a part', rep === attendu.repetitions, rep + ' / ' + attendu.repetitions);
  ok(g + 'un episode par touche bloquee', ep === attendu.episodes, ep + ' / ' + attendu.episodes);
  ok(g + 'tranches = total', corps.every((c) => c.touches.moins100 + c.touches.de100a300 + c.touches.de300a1000 + c.touches.plus1000 === c.touches.total));
  ok(g + 'aucune touche dans les episodes ; repetitions = frappes ecartees', corps.every((c) => (c.bloquees || []).every((b) => !('touche' in b) && b.frappes > 15 && b.repetitions === b.frappes - 15)));
  /* onglet inactif : un releve par 10 min au plus (une periode de 10 min apres la derniere frappe, puis 1 par 10 min) */
  attendu.inactifs.forEach((x, i) => { const n = x.envois(); ok(g + 'onglet inactif : un releve par 10 min au plus (' + i + ')', n <= Math.ceil((x.d - 600000) / 600000) + 1, n + ' en ' + Math.round(x.d / 60000) + ' min'); });
  /* releve local : jamais la touche */
  let touchesLocales = 0, reelles = [];
  partage.local._m.forEach((v, k) => { if (k.indexOf('prestige.sondeGels.touches') === 0) { const o = JSON.parse(v); (o.touches || []).forEach((t) => { touchesLocales++; if (!TOUCHES_PERMISES.test(t.touche)) { reelles.push(t.touche); } }); } });
  ok(g + 'releve local sans touche reelle (ancien releve nettoye compris)', touchesLocales > 0 && !reelles.length, reelles.slice(0, 5).join(','));
  ok(g + 'aucun releve envoye ne porte de touche', corps.every((c) => JSON.stringify(c).indexOf('"touche"') < 0));
  ok(g + 'poste sans nom saisi : identifiant stable du navigateur', corps.every((c) => c.posteAuto === corps[0].posteAuto && /^auto-[a-z0-9]{8}$/.test(c.posteAuto)), corps[0] && corps[0].posteAuto);
}

/* ---------- autre sonde ---------- */
function autreSonde() {
  const H = { now: 0, base: RealDate.UTC(2026, 11, 16, 9, 0, 0), rnd: alea(7), mur() { return this.base + this.now; } };
  /* 1. deja la (ancien script Tampermonkey) : rien d'installe, un seul releve « autreSonde » */
  let origine = null;
  const P = page(H, { local: stockage(), session: stockage() }, (bac) => { bac.sondeGels = { telecharger() {} }; origine = bac.XMLHttpRequest.prototype.open; });
  P.avancer(200);
  P.touche('KeyA', 'a'); P.bloquer(2000); P.avancer(130000);
  const c1 = P.envois.filter((e) => e.corps);
  ok('autre sonde deja la : un seul releve, « autreSonde »', c1.length === 1 && c1[0].corps.autreSonde === true && c1[0].corps.version === '2.0', JSON.stringify(c1.map((e) => e.corps)).slice(0, 300));
  ok('autre sonde deja la : rien d\'installe (XMLHttpRequest intact, sonde inactive)', P.bac.XMLHttpRequest.prototype.open === origine && P.bac.PrestigeSondeGels.actif === false && P.bac.PrestigeSondeGels.refus === 'autre-sonde');
  /* 2. arrivee apres : un releve « autreSonde », puis plus rien */
  const H2 = { now: 0, base: RealDate.UTC(2026, 11, 16, 10, 0, 0), rnd: alea(8), mur() { return this.base + this.now; } };
  const Q = page(H2, { local: stockage(), session: stockage() });
  Q.avancer(40000);
  Q.touche('KeyB', 'b'); Q.avancer(1000);
  Q.bac.sondeGels = { telecharger() {} };
  Q.avancer(6000);
  const n1 = Q.envois.filter((e) => e.corps && e.corps.autreSonde).length;
  Q.touche('KeyC', 'c'); Q.bloquer(2500); Q.avancer(300000);
  const apres = Q.envois.filter((e) => e.corps);
  ok('autre sonde arrivee apres : un releve « autreSonde » en 5 s', n1 === 1, n1);
  ok('autre sonde arrivee apres : plus aucun releve ensuite, sonde arretee', apres.length === 1 && Q.bac.PrestigeSondeGels.actif === false && Q.bac.PrestigeSondeGels.refus === 'autre-sonde', apres.length);
}

/* ---------- retours de Codex du 16/12 : chaque scenario echoue sur la sonde d'avant ces corrections ---------- */
function horloge(h, graine) { return { now: 0, base: RealDate.UTC(2026, 11, 16, h, 0, 0), rnd: alea(graine), mur() { return this.base + this.now; } }; }
function corpsDe(P) { return P.envois.filter((e) => e.corps).map((e) => e.corps); }
function sommeDe(L, f) { return L.reduce((a, c) => a + (f(c) || 0), 0); }
/* Ext simule : une methode onComplete (retour Ajax), un ecran ouvert */
function extSimule(bac, ecran) {
  function Connection() {}
  Connection.prototype.onComplete = function () {};
  bac.Ext = { data: { Connection }, ComponentQuery: { query: () => [{ items: { first: () => ({ xtype: ecran || 'doventemanager' }) } }] } };
  return bac.Ext;
}
function codex() {
  /* point 2 : veille, horloge de la page suspendue (seule l'horloge murale avance) */
  { const H = horloge(11, 21); const P = page(H, { local: stockage(), session: stockage() });
    P.avancer(40000); P.touche('KeyA', 'a'); P.avancer(500);
    H.base += 35000; /* veille : performance.now() ne bouge pas */
    P.avancer(300); P.bac.PrestigeSondeGels.envoyer(); const L = corpsDe(P);
    ok('codex 2 : veille vue par l\'horloge murale seule', sommeDe(L, (c) => c.ecartes && c.ecartes.veilles) === 1 && sommeDe(L, (c) => (c.gels || []).length) === 0,
      JSON.stringify(L.map((c) => c.ecartes))); }
  /* point 5 : fermeture en pleine rafale bloquee */
  { const H = horloge(11, 22); const P = page(H, { local: stockage(), session: stockage() });
    P.avancer(40000); for (let i = 0; i < 41; i++) { P.touche('Digit1', '1'); P.avancer(25); } P.fermer(); const L = corpsDe(P), d = L[L.length - 1];
    ok('codex 5 : episode garde a la fermeture', d && d.bloquees.length === 1 && d.cumul.touchesBloquees === 1 && d.cumul.repetitionsBloquees === 26,
      d && JSON.stringify({ b: d.bloquees, c: d.cumul })); }
  /* point 6 : trois compteurs de la meme quantite */
  { const H = horloge(11, 23); const P = page(H, { local: stockage(), session: stockage() });
    P.avancer(40000); for (let i = 0; i < 41; i++) { P.touche('Digit2', '2'); P.avancer(25); } P.avancer(1500); P.touche('Tab', 'Tab'); P.avancer(300);
    P.bac.PrestigeSondeGels.envoyer(); const L = corpsDe(P), b = [].concat(...L.map((c) => c.bloquees)), der = L[L.length - 1].cumul;
    ok('codex 6 : repetitions de l\'episode = touches.bloquees = cumul.repetitionsBloquees, frappes = rafale',
      b.length === 1 && b[0].repetitions === 26 && b[0].frappes === 41 && sommeDe(L, (c) => c.touches.bloquees) === 26 && der.repetitionsBloquees === 26,
      JSON.stringify({ b, der })); }
  /* point 7 : fleche maintenue expres (500 ms puis repetition a 30 ms) ; rafale d'abord lente puis rapide */
  { const H = horloge(11, 24); const P = page(H, { local: stockage(), session: stockage() });
    P.avancer(40000); P.touche('ArrowDown', 'ArrowDown'); P.avancer(500); for (let i = 0; i < 40; i++) { P.touche('ArrowDown', 'ArrowDown'); P.avancer(30); }
    P.avancer(1500); P.touche('Backspace', 'Backspace'); P.avancer(500); for (let i = 0; i < 40; i++) { P.touche('Backspace', 'Backspace'); P.avancer(30); }
    P.avancer(1500); for (let i = 0; i < 10; i++) { P.touche('Digit5', '5'); P.avancer(140); } for (let i = 0; i < 40; i++) { P.touche('Digit5', '5'); P.avancer(25); }
    P.avancer(1500); P.touche('Tab', 'Tab'); P.avancer(300); P.bac.PrestigeSondeGels.envoyer();
    const L = corpsDe(P), b = [].concat(...L.map((c) => c.bloquees));
    ok('codex 7 : fleche et effacement maintenus jamais bloques ; rafale lente puis rapide vue (seconde glissante)',
      b.length === 1 && b[0].frappes === 50 && b[0].repetitions === 30 && sommeDe(L, (c) => c.touches.total) === 82 + 20 + 1, JSON.stringify({ b, t: sommeDe(L, (c) => c.touches.total) })); }
  /* point 8 : traitement JavaScript de 1,6 s dans onComplete, reponse locale de 20 ms cote serveur */
  { const H = horloge(11, 25); let rid = '';
    const P = page(H, { local: stockage(), session: stockage() }, (bac) => {
      const E = extSimule(bac);
      E.data.Connection.prototype.onComplete = function () { H.now += 1600; }; /* rappels d'ExtJS : 1,6 s de JavaScript */
      const X = bac.XMLHttpRequest, envoi = X.prototype.send, entete = X.prototype.setRequestHeader;
      X.prototype.setRequestHeader = function (k, v) { if (k === 'X-Sonde-Id') { rid = v; } return entete.call(this, k, v); };
      X.prototype.getResponseHeader = function (k) { return k === 'X-Sonde-Id' ? this._rid : k === 'Server-Timing' ? 'app;dur=20' : null; };
      X.prototype.send = function (c) {
        if (!/\/vente\//.test(this._u)) { return envoi.call(this, c); }
        const x = this; x._rid = rid; x.readyState = 1;
        bac.setTimeout(() => { x.status = 200; x.readyState = 4; E.data.Connection.prototype.onComplete.call({}, { xhr: x, options: { url: x._u } }); x._l.forEach((f) => f()); }, 300);
        return undefined;
      };
      const ajout = X.prototype.addEventListener;
      X.prototype.addEventListener = function (t, f) { if (t === 'readystatechange') { return; } return ajout.call(this, t, f); };
    });
    P.avancer(40000);
    P.touche('Enter', 'Enter'); const x = new P.bac.XMLHttpRequest(); x.open('POST', '../api/v1/vente/add/vno/12'); x.send('{}'); P.avancer(3000);
    P.bac.PrestigeSondeGels.envoyer(); const ol = [].concat(...corpsDe(P).map((c) => c.operationsLentes || []));
    ok('codex 8 : le traitement JavaScript apres la reponse n\'est pas compte en reseau', ol.length === 1 && ol[0].dureeServeurMs === 20 && ol[0].reseauMs < 400 && ol[0].totalMs >= 1600,
      JSON.stringify(ol)); }
  /* point 9 : l'ancien script marque seulement onComplete (avant l'installation, puis apres) */
  { const H = horloge(12, 26);
    const P = page(H, { local: stockage(), session: stockage() }, (bac) => { extSimule(bac).data.Connection.prototype.onComplete.__sg = true; });
    P.avancer(130000); const L = corpsDe(P);
    ok('codex 9 : marque sur onComplete seule, deja la : un releve « autreSonde », sonde arretee', L.length === 1 && L[0].autreSonde === true && P.bac.PrestigeSondeGels.actif === false, L.length);
    const H2 = horloge(13, 27); const Q = page(H2, { local: stockage(), session: stockage() }, (bac) => { extSimule(bac); });
    Q.avancer(40000); Q.touche('KeyB', 'b'); Q.avancer(1000);
    const autreOnComplete = function () {}; autreOnComplete.__sg = true; Q.bac.Ext.data.Connection.prototype.onComplete = autreOnComplete;
    Q.avancer(6000); Q.touche('KeyC', 'c'); Q.avancer(300000); const M = corpsDe(Q);
    ok('codex 9 : marque sur onComplete arrivee apres : un releve « autreSonde » puis plus rien', M.length === 1 && M[0].autreSonde === true && Q.bac.PrestigeSondeGels.actif === false
      && Q.bac.Ext.data.Connection.prototype.onComplete === autreOnComplete, M.length); }
  /* point 10 : apres l'arret, plus aucune analyse des appels ni lecture d'horloge par les enveloppes */
  { const H = horloge(14, 28); let urls = 0, horloges = 0, compter = false;
    const P = page(H, { local: stockage(), session: stockage() }, (bac) => {
      extSimule(bac); const U = bac.URL; bac.URL = function (a, b) { if (compter) { urls++; } return new U(a, b); };
      const pn = bac.performance.now; bac.performance.now = () => { if (compter) { horloges++; } return pn(); };
    });
    P.avancer(40000); P.bac.sondeGels = { telecharger() {} }; P.avancer(6000);
    const arretee = P.bac.PrestigeSondeGels.actif === false; compter = true;
    for (let i = 0; i < 10000; i++) { const x = new P.bac.XMLHttpRequest(); x.open('GET', '../api/v1/produit/' + i); P.bac.Ext.data.Connection.prototype.onComplete.call({}, { xhr: x }); }
    ok('codex 10 : sonde arretee, 10 000 appels sans analyse ni horloge', arretee && urls === 0 && horloges === 0, urls + ' URL, ' + horloges + ' lectures d\'horloge'); }
}

const t0 = RealDate.now();
let ecarts = 0;
for (let i = 0; i < 240; i++) {
  const j = journee(16122026 + i);
  ecarts += j.attendu.gels + j.attendu.veilles + j.attendu.demarrage + j.attendu.cachesMin;
  verifier(j, 16122026 + i);
}
autreSonde();
codex();
const echecs = res.filter((r) => !r.c).length;
console.log('\n' + res.length + ' verifications, ' + echecs + ' echec(s) ; ' + ecarts + ' ecarts provoques sur 240 journees ; ' + Math.round((RealDate.now() - t0) / 1000) + ' s');
process.exit(echecs ? 1 : 0);
