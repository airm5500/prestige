/* ESSAI DE PIC : OUTILS COMMUNS DES POSTES (processus enfants) ET DE L'ORCHESTRATEUR.
 *
 * - connexion d'un navigateur avec SON compte (e2e-c01..), au clavier, par le formulaire de connexion ;
 * - chronometrage de chaque requete, rangee par type (chemin sans identifiants) : duree complete et attente du serveur ;
 * - erreurs relevees : reponse 5xx, requete echouee, erreur JavaScript ;
 * - quantiles et messages vers l'orchestrateur (process.send), sans jamais de requete SQL synchrone pendant l'essai
 *   (un appel synchrone figerait la boucle du processus et fausserait les mesures du poste).
 */
const ENV_E2E = require('../outils/poste');

const URL_BASE = process.env.BASE || 'http://localhost:9080/prestige';
const FIREFOX = process.env.FIREFOX || 'C:/Program Files/Mozilla Firefox/firefox.exe';

/* message vers l'orchestrateur (ou la console si le poste est lance seul) */
function envoyer(type, donnees) {
  /* le type du message passe en dernier : une vente porte son propre « type » (comptant, assurance...), garde dans typeVente */
  const m = Object.assign({ t: Date.now() }, donnees || {});
  if (donnees && donnees.type !== undefined) { m.typeVente = donnees.type; }
  m.type = type;
  if (process.send) { process.send(m); } else { console.log(JSON.stringify(m).slice(0, 400)); }
}

const quantile = (t, x) => { if (!t || !t.length) { return null; } const s = [...t].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(x * s.length))]; };
const resumer = (t) => (t && t.length ? { n: t.length, med: quantile(t, 0.5), d9: quantile(t, 0.9), p99: quantile(t, 0.99), max: t.reduce((m, x) => (x > m ? x : m), -Infinity) } : { n: 0 });

/* type d'une requete : methode + chemin apres /prestige, identifiants remplaces par {id} */
function typeRequete(methode, url) {
  let chemin = String(url).replace(/^.*?\/prestige/, '').split('?')[0];
  chemin = chemin.split('/').map((s) => (/^\d{4,}$/.test(s) || (/\d/.test(s) && s.length >= 12) || /^[0-9a-f-]{20,}$/i.test(s) ? '{id}' : s)).join('/');
  return methode + ' ' + chemin;
}

/* navigateur connecte avec le compte `login` ; nav = 'chromium' ou 'firefox' ; avant(page) : scripts poses avant le
   premier chargement */
async function connecter(login, nav, viewport, avant) {
  const pw = require('playwright-core');
  const b = nav === 'firefox'
    ? await ENV_E2E.lancer(pw.firefox, { channel: 'moz-firefox', executablePath: FIREFOX, firefoxUserPrefs: { 'ui.prefersReducedMotion': 0 } })
    : await ENV_E2E.lancer(pw.chromium);
  const ctx = await b.newContext({ viewport: viewport || { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  if (avant) { await avant(p, ctx); }
  await p.goto(URL_BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.click('#str_login'); await p.keyboard.type(login, { delay: 15 });
  await p.click('#str_password'); await p.keyboard.type('e2etest', { delay: 15 });
  await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 120000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 240000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  return { b, ctx, p };
}

/* suivi des requetes d'une page : durees par type, erreurs ; ignorer(url) : requetes volontairement interceptees */
function suivreRequetes(p, poste, ignorer) {
  const parType = {};
  const erreurs = [];
  const departs = new Map();
  const suivie = (r) => ['xhr', 'fetch', 'document'].indexOf(r.resourceType()) >= 0;
  p.on('request', (r) => { if (suivie(r)) { departs.set(r, Date.now()); } });
  p.on('requestfinished', (r) => {
    const d = departs.get(r); departs.delete(r);
    if (!d) { return; }
    const k = typeRequete(r.method(), r.url());
    let serveur = null;
    try { const tm = r.timing(); if (tm.responseStart >= 0 && tm.requestStart >= 0) { serveur = Math.round(tm.responseStart - tm.requestStart); } } catch (e) { /* */ }
    (parType[k] = parType[k] || []).push([Date.now() - d, serveur, d]);
  });
  p.on('requestfailed', (r) => {
    departs.delete(r);
    if (ignorer && ignorer(r.url())) { return; }
    if (suivie(r)) { erreurs.push({ t: Date.now(), poste, type: 'requete echouee', detail: typeRequete(r.method(), r.url()) + ' ' + ((r.failure() || {}).errorText || '') }); }
  });
  p.on('response', (r) => { if (r.status() >= 500) { erreurs.push({ t: Date.now(), poste, type: 'HTTP ' + r.status(), detail: typeRequete(r.request().method(), r.url()) }); } });
  p.on('pageerror', (e) => erreurs.push({ t: Date.now(), poste, type: 'erreur JavaScript', detail: String(e.message).slice(0, 300) }));
  /* vide et rend les mesures accumulees depuis le dernier releve : { type: [[ms, serveur, debut], ...] } */
  const vider = () => { const o = {}; Object.keys(parType).forEach((k) => { o[k] = parType[k].splice(0); }); return { requetes: o, erreurs: erreurs.splice(0) }; };
  return { vider };
}

/* LECTURE SURE (13/12) : sur ce poste, le client mariadb rend parfois une sortie vide avec le code 0 (environ 1 lecture
   sur 100, reproduit depuis bash comme depuis Node ; les ecritures, elles, ne se perdent pas : 300 sur 300). Chaque lecture
   finit donc par une ligne temoin ; sans elle, la lecture est rejouee. */
const TEMOIN = '#FIN-LECTURE#';
function lectureSure(q) {
  return (s) => {
    for (let essai = 1; ; essai++) {
      const brut = q(String(s).replace(/;\s*$/, '') + "; SELECT '" + TEMOIN + "'");
      const l = brut.split(/\r?\n/);
      if (l.length && l[l.length - 1].trim() === TEMOIN) { return l.slice(0, -1).join('\n').trim(); }
      if (essai >= 8) { throw new Error('lecture sans temoin apres 8 essais : ' + String(s).slice(0, 160)); }
    }
  };
}
/* la meme, asynchrone (n'arrete jamais un poste) : rend '' apres 8 essais sans temoin */
function lectureAsync(base) {
  const { execFile } = require('child_process');
  const une = (s) => new Promise((ok) => execFile('mariadb', [...ENV_E2E.MARIADB, base, '-sN', '-e', String(s).replace(/;\s*$/, '') + "; SELECT '" + TEMOIN + "'"],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }, (e, out) => ok(e ? null : String(out).replace(/\r/g, '').trim())));
  return async (s) => {
    for (let essai = 1; essai <= 8; essai++) {
      const brut = await une(s);
      if (brut === null) { return ''; }
      const l = brut.split('\n');
      if (l[l.length - 1].trim() === TEMOIN) { return l.slice(0, -1).join('\n').trim(); }
    }
    return '';
  };
}
module.exports = { TEMOIN, lectureSure, lectureAsync, ENV_E2E, URL_BASE, envoyer, quantile, resumer, typeRequete, connecter, suivreRequetes };
