/* GELS DE L'ECRAN DE VENTE (analyse du 12/12, docs/notices/ANALYSE_GELS_JOURNAUX_2026-12-12.md) : outils communs.
 *
 * - verrou du domaine (et, pour une mesure de temps, verrou global sans aucun verrou de domaine), pris avant toute
 *   ecriture du jeu d'essai et leve a la sortie, meme en cas d'echec ;
 * - navigateur au choix (NAV=firefox par defaut, comme aux caisses de moaye et de capitale ; NAV=chromium) ;
 * - instruments poses dans la page : nombre de mises en page d'ExtJS (Ext.layout.Context.run) et leur duree, appels
 *   de methodes du controleur de vente comptes et chronometres, temps bloque du fil principal (tache JavaScript la plus
 *   longue et somme des taches de 50 ms ou plus, mesurees par un battement de 10 ms, identique sous Firefox et Chromium) ;
 * - gestes de la caissiere au clavier et a la souris, jamais par l'API d'un bouton.
 *
 * Jeu d'essai : celui de audits/commun.js (marque ZZAUDIT, ventes du compte d'essai posterieures au debut du test),
 * retire par A.nettoyer() a la fin.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const DOMAINE = process.env.E2E_DOMAINE || 'domain1';
const RACINE = 'D:/projet/p3';
const pris = [];
const attendre = (ms) => execFileSync(process.execPath, ['-e', 'setTimeout(()=>{},' + ms + ')']);
function prendreDossier(dir, qui) {
  for (;;) {
    try {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'qui'), qui + ' (' + DOMAINE + '), pid ' + process.pid + ', ' + new Date().toISOString());
      pris.push(dir); return;
    } catch (e) {
      if (e.code !== 'EEXIST') { throw e; }
      console.log('   verrou occupe ' + dir + ', attente...');
      attendre(5000);
    }
  }
}
/* test ordinaire : verrou du domaine, pris quand le verrou global est absent ;
   mesure de temps (mesure = true) : verrou global, puis attente qu'aucun verrou de domaine n'existe, puis le sien */
function verrouiller(qui, mesure) {
  /* lance par le validateur : il a deja pris le verrou qui convient (global pour une mesure de temps) */
  if (process.env.VALIDATEUR_DEBUT) { return; }
  const global = path.join(RACINE, 'verrou-tests-ecran');
  const domaine = path.join(RACINE, 'verrou-tests-ecran-' + DOMAINE);
  if (mesure) {
    prendreDossier(global, qui + ' [mesure de temps]');
    for (;;) {
      const autres = fs.readdirSync(RACINE).filter((d) => /^verrou-tests-ecran-/.test(d));
      if (!autres.length) { break; }
      console.log('   verrous de domaine en cours (' + autres.join(', ') + '), attente...');
      attendre(5000);
    }
    prendreDossier(domaine, qui);
    return;
  }
  for (;;) {
    while (fs.existsSync(global)) { console.log('   verrou global pris, attente...'); attendre(5000); }
    prendreDossier(domaine, qui);
    if (!fs.existsSync(global)) { return; }
    leverVerrous(); // le global a ete pris entre-temps : on lui laisse la place
  }
}
function leverVerrous() { while (pris.length) { const d = pris.pop(); try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* */ } } }
process.on('exit', leverVerrous);

const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const ENV_E2E = require('../outils/poste');
const vues = L.vues;

const NAV = (process.env.NAV || 'firefox').toLowerCase();
const FIREFOX = process.env.FIREFOX || 'C:/Program Files/Mozilla Firefox/firefox.exe';

/* navigateur connecte avec le compte d'essai, comme A.connecter, au choix Firefox ou Chromium */
async function connecter(viewport, nav, avant) {
  const pw = require('playwright-core');
  const b = (nav || NAV) === 'chromium' ? await ENV_E2E.lancer(pw.chromium) : await ENV_E2E.lancer(pw.firefox, { channel: 'moz-firefox', executablePath: FIREFOX,
    /* Firefox sans fenetre se dit regle pour limiter les animations (et emulateMedia n'y change rien) : poste ordinaire */
    firefoxUserPrefs: { 'ui.prefersReducedMotion': 0 } });
  const p = await b.newPage({ viewport: viewport || { width: 1500, height: 900 } });
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  if (avant) { await avant(p); } // routes posees avant le premier chargement (ex. : sonde des gels retiree)
  await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await p.click('#str_login'); await p.keyboard.type(ENV_E2E.LOGIN, { delay: 15 });
  await p.click('#str_password'); await p.keyboard.type('e2etest', { delay: 15 });
  await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 60000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  const api = (methode, url, corps) => p.evaluate(async ([m, u, c]) => {
    const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c === undefined || c === null ? undefined : JSON.stringify(c) });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { brut: t.slice(0, 300) }; }
    if (Array.isArray(j)) { j = { liste: j }; }
    j.http = r.status; return j;
  }, [methode, url, corps]);
  return { b, p, api, erreurs };
}

/* instruments dans la page ; methodes = noms des methodes du controleur de vente a compter et chronometrer */
async function instrumenter(p, methodes) {
  await p.evaluate((noms) => {
    if (!window.__g) {
      const g = window.__g = { runs: 0, runsMs: 0, appels: {}, taches: [], dernier: performance.now() };
      const C = Ext.layout.Context.prototype, run = C.run;
      C.run = function () { const t = performance.now(); try { return run.apply(this, arguments); } finally { g.runs++; g.runsMs += performance.now() - t; } };
      /* battement de 10 ms : un ecart de plus de 50 ms est une tache qui a tenu le fil principal (page visible) */
      const battre = () => { const t = performance.now(), e = t - g.dernier; if (e > 60) { g.taches.push({ t: g.dernier, ms: e - 10 }); } g.dernier = t; };
      g.minuteur = setInterval(battre, 10);
    }
    const v = testextjs.app.getController('VenteCtr');
    noms.forEach((n) => {
      if (!v[n] || v[n].__g) { return; }
      const f = v[n];
      v[n] = function () {
        const a = __g.appels[n] = __g.appels[n] || { n: 0, ms: 0, runs: 0, pire: 0 };
        const t = performance.now(), r0 = __g.runs;
        /* pire : le plus de mises en page en un seul appel (un appel a deux ne se compense pas par un appel a zero) */
        try { return f.apply(this, arguments); } finally { a.n++; a.ms += performance.now() - t; a.runs += __g.runs - r0; a.pire = Math.max(a.pire || 0, __g.runs - r0); }
      };
      v[n].__g = true;
    });
  }, methodes || []);
}
/* remise a zero des compteurs ; releve = compteurs depuis la remise a zero */
const zero = (p) => p.evaluate(() => { const g = window.__g; g.runs = 0; g.runsMs = 0; g.appels = {}; g.taches = []; g.t0 = performance.now(); });
const releve = (p) => p.evaluate(() => {
  const g = window.__g, taches = g.taches.filter((x) => x.t >= g.t0);
  const appels = {};
  Object.keys(g.appels).forEach((k) => { const a = g.appels[k]; appels[k] = { n: a.n, ms: Math.round(a.ms), runs: a.runs, pire: a.pire || 0 }; });
  return { runs: g.runs, runsMs: Math.round(g.runsMs), appels, pire: Math.round(Math.max(0, ...taches.map((x) => x.ms))),
    bloque: Math.round(taches.reduce((s, x) => s + x.ms, 0)), taches: taches.length };
});

/* identifiant d'un champ ExtJS pour un clic de souris */
const selecteur = (p, requete) => p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0] || Ext.ComponentQuery.query(r)[0];
  return c && c.inputEl ? '#' + c.inputEl.id : (c && c.el ? '#' + c.el.dom.id : null); }, requete);
const CHAMP_QTE = 'doventemanager #contenu [xtype=fieldcontainer] #qtyField';
const empreinte = (p) => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getRange()
  .map((r) => r.get('intCIP') + ':' + r.get('intQUANTITY')).join(',') : ''; }, L.GRILLE);
/* nom du champ qui a le curseur : 'produit', 'qtyField', 'montantRecu'... (compare au champ de saisie de chaque composant) */
const actif = (p) => p.evaluate(() => { const a = document.activeElement;
  const c = Ext.ComponentQuery.query('field').filter((x) => x.inputEl && x.inputEl.dom === a)[0];
  return c ? (c.itemId || c.name || c.id) : (a ? a.id || a.tagName : null); });
/* CIP tape dans « Produit », liste a un resultat, Entree : le curseur passe dans la quantite (chemin de moaye) */
async function choisirProduit(p, cip) {
  await p.click(await selecteur(p, L.CHAMP_PRODUIT));
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 60 });
  await p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x && x.isExpanded && x.getStore().getCount() === 1
    && !x.getStore().isLoading(); }, L.CHAMP_PRODUIT, { timeout: 20000, polling: 30 });
  await p.waitForTimeout(250);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => { const a = document.activeElement; const c = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0];
    return c && c.inputEl && a === c.inputEl.dom; }, null, { timeout: 10000, polling: 20 });
  await p.waitForTimeout(150);
}

/* journal des Entree recues par le champ quantite (ecouteur prioritaire, avant onQtySpecialKey) : quantite, produit
   choisi ou vide ; sert a prouver que la seconde Entree tombe bien dans la fenetre de moaye */
async function journalQte(p) {
  await p.evaluate(() => {
    window.__qte = [];
    const v = testextjs.app.getController('VenteCtr'), qf = v.getVnoqtyField();
    if (!qf || qf.__journal) { return; }
    qf.__journal = true;
    qf.on('specialkey', (f, e) => { if (e.getKey() !== e.ENTER) { return; } const c = v.getVnoproduitCombo();
      __qte.push({ t: Math.round(performance.now()), qte: f.getValue(), produitVide: !(c && c.getValue()) }); }, null, { priority: 999 });
    /* Entree recues par « Produit » (retour de Codex, 5e passe) : depuis que le curseur passe au produit des l'envoi de
       l'ajout, la seconde Entree y tombe ; texte du champ vide ou non (jamais le texte lui-meme) */
    window.__produit = [];
    const pc = v.getVnoproduitCombo();
    if (pc && !pc.__journal) {
      pc.__journal = true;
      pc.on('specialkey', (f, e) => { if (e.getKey() !== e.ENTER) { return; }
        __produit.push({ t: Math.round(performance.now()), texteVide: !f.getRawValue() }); }, null, { priority: 999 });
    }
  });
}
const lireJournalQte = (p) => p.evaluate(() => (window.__qte || []).splice(0));
const lireJournalProduit = (p) => p.evaluate(() => (window.__produit || []).splice(0));

module.exports = { journalQte, lireJournalQte, lireJournalProduit, A, L, vues, ENV_E2E, NAV, DOMAINE, verrouiller, leverVerrous, connecter, instrumenter, zero, releve, selecteur,
  CHAMP_QTE, empreinte, actif, choisirProduit };
