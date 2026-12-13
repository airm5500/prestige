/*
 * SONDE DES GELS INTEGREE AUSSI FIABLE QUE LA TAMPERMONKEY (analyse du 12/12, § 5 points 4 et 5) : vrai navigateur,
 * vraies touches et vrais clics, vraie page cachee.
 *
 * Pourquoi Chromium pilote directement par le protocole de debogage (sans Playwright) : Playwright garde toutes ses
 * pages « visibles » (document.hidden reste faux, meme fenetre reduite ou onglet passe derriere) ; le navigateur seul,
 * avec un deuxieme onglet mis au premier plan, cache vraiment la page et ralentit ses minuteurs a une fois par seconde,
 * exactement comme un Firefox reduit a la caisse (ecarts de 990 a 1 012 ms, mesures le 12/12).
 *
 *   A. Demarrage : un vrai blocage de 1,3 s dans les 30 premieres secondes est marque « demarrage », compte a part, et
 *      la pastille l'affiche a part ; il ne compte pas comme gel de travail.
 *   B. Travail : un vrai blocage de 1,5 s apres 30 s est compte (moment « travail », duree >= 1 500 ms).
 *   C. Poste : nom saisi dans Fichier journal > « Ce poste » ; la ligne ecrite par le serveur porte ce nom (avant :
 *      l'identifiant du serveur, le meme pour toutes les caisses) et l'identifiant du serveur a part.
 *      Rapprochement : resume envoye par la caisse = ligne du serveur (onglet, gels un a un : duree, moment).
 *   D. Chronometrage : la ligne du serveur porte le temps par fonction (mises en page au moins) et, pour chaque gel,
 *      « ou est passe le temps ».
 *   E. Page cachee 2 minutes (onglet en arriere-plan), avec en plus un vrai blocage de 1,5 s pendant qu'elle est
 *      cachee : 0 gel enregistre, aucun envoi depuis la page cachee (hors le resume du moment ou elle se cache),
 *      aucune ligne de gel ecrite au serveur pour cette periode.
 *   F. Onglet duplique (meme identifiant d'onglet recopie, comme le fait le navigateur) : il prend un identifiant
 *      neuf ; deux releves distincts sur le poste ; le fichier du bouton de la pastille reprend les deux ; a la
 *      fermeture de l'onglet duplique, son dernier resume arrive au serveur avec son onglet et le nom du poste.
 *   G. Mot de passe : aucun caractere garde, meme dans le releve local.
 *   H. Meme scenario mesure par la sonde integree et par la Tampermonkey 1.5 (outils/diagnostic/sonde-gels.user.js)
 *      : touches, touches lentes, gels de travail un a un (duree a 150 ms pres), avec un passage cache de 20 s et un
 *      blocage pendant ce passage : memes chiffres.
 * Bilan : parametre SONDE_GELS_ACTIF remis, lignes du test retirees du fichier du serveur (et elles seules), profil du
 *         navigateur supprime. Le test n'ouvre pas l'ecran de vente : il n'ecrit rien d'autre en base (la base est
 *         partagee avec d'autres domaines : un compte des ventes du compte d'essai n'y serait pas fiable).
 *
 * Verrou du domaine, pris puis leve.
 * Usage : BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 node gels-vente/test-sonde-integree-1212.js
 *         E2E_SOURCES=<webapp> : sonde-gels.js servi depuis la branche (le reste vient du WAR deploye).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { verrouiller, leverVerrous, ENV_E2E, DOMAINE } = require('./commun-gels');

const BASE = (process.env.BASE || 'http://localhost:8080/prestige').replace(/\/$/, '');
const CHROME = process.env.CHROME_CDP || path.join(process.env.PLAYWRIGHT_BROWSERS_PATH || 'D:/pw-browsers', 'chromium-1248/chrome-win64/chrome.exe');
const LOGS = path.join(process.env.PAYARA_DOMAINE || ('D:/payara5/payara5/glassfish/domains/' + DOMAINE), 'logs');
const SOURCES = process.env.E2E_SOURCES || '';
const PORT = 9300 + Math.floor(Math.random() * 600);
/* nom de poste propre a chaque execution : deux executions concurrentes ne s'effacent pas leurs lignes */
const POSTE = 'ZZAUDIT CAISSE ' + String(Date.now()).slice(-6);
const PARAM = 'SONDE_GELS_ACTIF';

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- fichier du serveur ---------- */
const jour = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const FICHIER = () => path.join(LOGS, 'sonde-gels-' + jour() + '.log');
const lignes = () => { try { return fs.readFileSync(FICHIER(), 'utf8').split('\n').filter(Boolean); } catch (e) { return []; } };
let LIGNES_AVANT = null;
/* lignes du test seulement (retour de Codex) : compte d'essai ET (onglet ouvert par le test OU nom de poste du test) ;
   une autre session sous le meme compte garde ses lignes */
const ONGLETS_DU_TEST = new Set();
const estDuTest = (o) => o && o.utilisateur === ENV_E2E.LOGIN && (ONGLETS_DU_TEST.has(o.onglet) || o.poste === POSTE);
const lignesDuTest = () => LIGNES_AVANT === null ? [] : lignes().slice(LIGNES_AVANT).map((l) => { try { return JSON.parse(l); } catch (e) { return {}; } }).filter(estDuTest);
function retirerLignes() {
  if (LIGNES_AVANT === null) { return 0; }
  /* lecture et reecriture immediates : la fenetre ou une ligne du serveur pourrait arriver est la plus courte possible */
  const t = lignes(); if (t.length <= LIGNES_AVANT) { return 0; }
  const garde = t.filter((l, i) => { if (i < LIGNES_AVANT) { return true; } try { return !estDuTest(JSON.parse(l)); } catch (e) { return true; } });
  if (garde.length !== t.length) { fs.writeFileSync(FICHIER(), garde.length ? garde.join('\n') + '\n' : ''); }
  return t.length - garde.length;
}

/* ---------- protocole de debogage du navigateur ---------- */
function connexion(url) {
  const ws = new WebSocket(url); let id = 0; const attente = {}; const ecoute = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && attente[d.id]) { const a = attente[d.id]; delete attente[d.id]; if (d.error) { a.ko(new Error(d.error.message)); } else { a.ok(d.result); } return; }
    if (d.method) { ecoute.forEach((f) => f(d)); }
  };
  return new Promise((r, ko) => {
    ws.onerror = () => ko(new Error('connexion au navigateur impossible'));
    ws.onopen = () => r({
      send: (method, params, sessionId) => new Promise((ok2, ko2) => { const i = ++id; attente[i] = { ok: ok2, ko: ko2 }; ws.send(JSON.stringify({ id: i, method, params: params || {}, sessionId })); }),
      on: (f) => ecoute.push(f),
      close: () => ws.close(),
    });
  });
}

/* script pose dans chaque page avant celui de Prestige : envois de la sonde notes (heure, page cachee ou non, corps) */
const ESPION = `(() => {
  window.__envois = []; window.__visibilite = []; window.__exceptions = [];
  window.addEventListener('error', (e) => __exceptions.push(String(e.message)));
  document.addEventListener('visibilitychange', () => __visibilite.push({ t: performance.now(), cachee: document.hidden }));
  const o = XMLHttpRequest.prototype.open, s = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__u = String(u || ''); return o.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (b) { if (/support\\/sonde-gels$/.test(this.__u.split('?')[0])) { __envois.push({ t: performance.now(), cachee: document.hidden, voie: 'xhr', corps: String(b || '') }); } return s.apply(this, arguments); };
  const f = window.fetch; window.fetch = function (u, i) { if (/support\\/sonde-gels$/.test(String(u).split('?')[0])) { __envois.push({ t: performance.now(), cachee: document.hidden, voie: 'fetch', corps: i && typeof i.body === 'string' ? i.body : '' }); } return f.apply(this, arguments); };
  const sb = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = function (u, b) { if (/sonde-gels/.test(String(u))) { __envois.push({ t: performance.now(), cachee: document.hidden, voie: 'beacon', corps: '' }); } return sb(u, b); };
})();`;

async function onglet(cdp, targetId, initSup) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: (initSup || '') + ESPION }, sessionId);
  if (SOURCES) {
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*resources/js/sonde-gels.js*', requestStage: 'Request' }] }, sessionId);
  }
  const ev = async (expr) => {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) { throw new Error('evaluation : ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text)); }
    return r.result.value;
  };
  const attendre = async (expr, ms, quoi) => {
    const fin = Date.now() + (ms || 30000);
    for (;;) {
      let v = null; try { v = await ev(expr); } catch (e) { /* page en chargement */ }
      if (v) { return v; }
      if (Date.now() > fin) { throw new Error('attente trop longue : ' + (quoi || expr)); }
      await pause(250);
    }
  };
  const centre = async (sel) => {
    const c = await attendre('(() => { const e = document.querySelector(' + JSON.stringify(sel) + '); if (!e) return null; e.scrollIntoView({block: "center"}); const r = e.getBoundingClientRect(); return r.width ? {x: r.left + r.width / 2, y: r.top + r.height / 2} : null; })()', 30000, sel);
    return c;
  };
  const cliquer = async (sel) => {
    const c = await centre(sel);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y }, sessionId);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 }, sessionId);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 }, sessionId);
  };
  const SPECIALES = { Enter: { code: 'Enter', vk: 13, text: '\r' }, Tab: { code: 'Tab', vk: 9 }, Backspace: { code: 'Backspace', vk: 8 } };
  const touche = async (k, modifiers) => {
    const s = SPECIALES[k];
    if (s) {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: s.code, windowsVirtualKeyCode: s.vk, text: s.text, modifiers: modifiers || 0 }, sessionId);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: s.code, windowsVirtualKeyCode: s.vk, modifiers: modifiers || 0 }, sessionId);
      return;
    }
    const maj = k.toUpperCase(), vk = /[a-z0-9]/i.test(k) ? maj.charCodeAt(0) : 0;
    const code = /[a-z]/i.test(k) ? 'Key' + maj : /[0-9]/.test(k) ? 'Digit' + k : k === ' ' ? 'Space' : '';
    if (modifiers) {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, commands: k === 'a' && modifiers === 2 ? ['selectAll'] : [] }, sessionId);
    } else {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text: k, unmodifiedText: k }, sessionId);
    }
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers: modifiers || 0 }, sessionId);
  };
  const taper = async (texte, delai) => { for (const c of texte) { await touche(c); await pause(delai || 40); } };
  const aller = async (url) => { await cdp.send('Page.navigate', { url }, sessionId); };
  return { sessionId, ev, attendre, cliquer, touche, taper, aller, targetId };
}

/* ---------- donnees ---------- */
let PARAM_AVANT = null, DEBUT = '', navigateur = null, profil = '', cdp = null;

async function nettoyer() {
  const err = [];
  try { if (cdp) { cdp.close(); } } catch (e) { /* */ }
  try { if (navigateur) { navigateur.kill(); } } catch (e) { /* */ }
  await pause(1500);
  try { if (profil) { fs.rmSync(profil, { recursive: true, force: true }); } } catch (e) { err.push('profil : ' + e.message); }
  try { if (PARAM_AVANT !== null) { q("UPDATE t_parameters SET str_VALUE = '" + PARAM_AVANT + "' WHERE str_KEY = '" + PARAM + "'"); } } catch (e) { err.push('parametre : ' + e.message); }
  try { retirerLignes(); } catch (e) { err.push('fichier : ' + e.message); }
  return err;
}

const SONDE_TM = (() => {
  const local = path.join(__dirname, '../../../../outils/diagnostic/sonde-gels.user.js');
  if (fs.existsSync(local)) { return fs.readFileSync(local, 'utf8'); }
  /* avant la fusion avec la branche principale, la Tampermonkey 1.5 n'est que sur celle-ci */
  return execFileSync('git', ['-C', process.env.DEPOT_PRINCIPAL || 'D:/projet/p3/prestige', 'show', 'a2de7e8d9:outils/diagnostic/sonde-gels.user.js'], { encoding: 'utf8' });
})();

(async () => {
  verrouiller('sonde integree fiable (gels-vente-1212)', false);
  DEBUT = q('SELECT NOW()');
  PARAM_AVANT = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
  q("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = '" + PARAM + "'");
  LIGNES_AVANT = lignes().length;
  profil = fs.mkdtempSync(path.join(os.tmpdir(), 'sonde-1212-'));
  const telechargements = path.join(profil, 'telechargements'); fs.mkdirSync(telechargements);
  navigateur = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profil, '--no-first-run',
    '--no-default-browser-check', '--window-size=1500,900', '--lang=fr-FR', 'about:blank'], { stdio: 'ignore' });
  let version = null;
  for (let i = 0; i < 60 && !version; i++) { await pause(500); try { version = await (await fetch('http://127.0.0.1:' + PORT + '/json/version')).json(); } catch (e) { /* demarrage */ } }
  cdp = await connexion(version.webSocketDebuggerUrl);
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: telechargements });
  if (SOURCES) {
    const corps = Buffer.from(fs.readFileSync(path.join(SOURCES, 'general/resources/js/sonde-gels.js'))).toString('base64');
    cdp.on((d) => { if (d.method === 'Fetch.requestPaused') { cdp.send('Fetch.fulfillRequest', { requestId: d.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: corps }, d.sessionId).catch(() => {}); } });
  }
  const cibles = (await cdp.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'page');
  const P = await onglet(cdp, cibles[0].targetId);

  /* ---------- connexion, au clavier ---------- */
  await P.aller(BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr');
  await P.cliquer('#str_login'); await P.taper(ENV_E2E.LOGIN, 20);
  await P.cliquer('#str_password'); await P.taper('e2etest', 20);
  await P.cliquer('#login');
  await P.attendre('/\\/general\\//.test(location.href) && window.Ext && window.testextjs && testextjs.app ? 1 : 0', 120000, 'connexion');
  await P.attendre('window.PrestigeSondeGels && PrestigeSondeGels.actif === true', 60000, 'sonde installee');
  const tInstall = Date.now();
  const ongletP = await P.ev('PrestigeSondeGels.onglet || ""'); if (ongletP) { ONGLETS_DU_TEST.add(ongletP); }

  /* ---------- A. demarrage ---------- */
  await P.ev('(() => { const t = performance.now(); while (performance.now() - t < 1300) { /* vrai blocage du fil principal */ } return 1; })()');
  await pause(600);
  const cA = await P.ev('PrestigeSondeGels.cumul()');
  const pastA = await P.ev('(document.getElementById("sondeGelsPastille") || {}).textContent || ""');
  ok('A. blocage des 30 premieres secondes compte a part (demarrage), pas en gel de travail', cA.gelsDemarrage >= 1 && cA.gels === 0, JSON.stringify(cA));
  ok('A. pastille : gels de travail 0, demarrage affiche a part', /^gels 0 \(\+\d+ au démarrage\)/.test(pastA), pastA);

  /* ---------- C. poste, saisi dans Fichier journal > « Ce poste » ---------- */
  await P.attendre('Ext.ComponentQuery.query("navigation")[0] && !Ext.ComponentQuery.query("navigation")[0].getStore().isLoading() ? 1 : 0', 120000, 'menu');
  await P.ev('testextjs.app.getController("App").onLoadNewComponent("logfile", "Fichier Journal", ""), 1');
  await P.attendre('Ext.getCmp("logfileGrid") && Ext.getCmp("logfileGrid").down("#nomCePoste") && Ext.getCmp("logfileGrid").down("#nomCePoste").inputEl ? 1 : 0', 60000, 'journal');
  await P.ev('Ext.getCmp("logfileGrid").down("#nomCePoste").inputEl.dom.setAttribute("data-e2e", "poste"), Ext.getCmp("logfileGrid").down("#btnNomPoste").btnEl.dom.setAttribute("data-e2e", "enr"), 1');
  await P.cliquer('[data-e2e=poste]'); await P.touche('a', 2); await P.taper(POSTE, 30);
  await P.cliquer('[data-e2e=enr]');
  ok('C. « Ce poste » memorise sur le poste', await P.ev('localStorage.getItem("prestige.poste")') === POSTE);

  /* ---------- B. travail ---------- */
  const reste = 31000 - (Date.now() - tInstall); if (reste > 0) { await pause(reste); }
  await P.ev('(() => { const t = performance.now(); while (performance.now() - t < 1500) { /* vrai blocage */ } return 1; })()');
  await pause(600);
  const cB = await P.ev('PrestigeSondeGels.cumul()');
  ok('B. blocage de 1,5 s apres 30 s compte en gel de travail', cB.gels === cA.gels + 1, JSON.stringify(cB));

  /* G. mot de passe (champ pose pour l'essai) : aucun caractere garde, meme sur le poste */
  await P.ev('(() => { const i = document.createElement("input"); i.type = "password"; i.id = "mdpEssai1212"; i.style.cssText = "position:fixed;top:2px;left:300px;z-index:99999"; document.body.appendChild(i); return 1; })()');
  await P.cliquer('#mdpEssai1212'); await P.taper('Zq9w', 30);
  await pause(400);
  await P.ev('document.getElementById("mdpEssai1212").remove(), 1');

  const envoyeC = await P.ev('PrestigeSondeGels.envoyer()');
  await pause(1500);
  const lC = lignesDuTest(); const derC = lC[lC.length - 1] || {};
  ok('C. ligne du serveur : poste = nom saisi sur la caisse', derC.poste === POSTE, 'poste=' + derC.poste + ' serveur=' + derC.serveur);
  ok('C. ligne du serveur : identifiant du serveur garde a part', typeof derC.serveur === 'string' && /\/(serveur|caisse)$/.test(derC.serveur), derC.serveur);
  ok('C. rapprochement : onglet du resume = onglet de la ligne = onglet de la page', envoyeC && envoyeC.onglet && derC.onglet === envoyeC.onglet
    && derC.onglet === await P.ev('PrestigeSondeGels.onglet'), (envoyeC && envoyeC.onglet) + ' / ' + derC.onglet);
  const gelsEnv = (envoyeC && envoyeC.gels || []).map((g) => [g.heure, g.dureeMs, g.moment]);
  ok('C. rapprochement : gels un a un (heure, duree, moment) caisse = serveur', gelsEnv.length >= 2 && JSON.stringify(gelsEnv) === JSON.stringify((derC.gels || []).map((g) => [g.heure, g.dureeMs, g.moment]))
    && gelsEnv.some((g) => g[2] === 'demarrage') && gelsEnv.some((g) => g[2] === 'travail' && g[1] >= 1500), JSON.stringify(derC.gels || []).slice(0, 300));

  /* ---------- D. chronometrage ---------- */
  const fonctions = Object.keys(derC.parFonction || {});
  ok('D. temps par fonction ecrit au serveur (mises en page au moins)', fonctions.includes('mise en page') && derC.parFonction['mise en page'].appels >= 1, fonctions.join(', '));
  const gelTravail = (derC.gels || []).find((g) => g.moment === 'travail') || {};
  ok('D. chaque gel dit ou est passe le temps', gelTravail.ouLeTemps && typeof gelTravail.ouLeTemps.misesEnPageMs === 'number' && Array.isArray(gelTravail.ouLeTemps.plusLongues), JSON.stringify(gelTravail.ouLeTemps));
  const enrobes = await P.ev(`(() => {
    let n = 0; const d = Ext.app.EventDomain.instances;
    Object.keys(d).forEach((k) => { const bus = d[k].bus || {};
      Object.keys(bus).forEach((e) => { Object.keys(bus[e]).forEach((s) => { Object.keys(bus[e][s]).forEach((c) => {
        (bus[e][s][c] || []).forEach((ev) => { (ev.listeners || []).forEach((l) => { if (l.fireFn && l.fireFn.__sondeGels && l.fn && !l.fn.__sondeGels) { n++; } }); });
      }); }); }); });
    return n; })()`);
  ok('D. gestionnaires de control() chronometres sans toucher a la fonction d origine (retrait possible)', enrobes > 50, enrobes + ' gestionnaires');

  /* G. releve local : touches du champ mot de passe sans caractere */
  const cle = await P.ev('Object.keys(localStorage).filter((k) => k.indexOf("prestige.sondeGels.touches") === 0).join("|")');
  const releves = await P.ev('JSON.stringify(Object.keys(localStorage).filter((k) => k.indexOf("prestige.sondeGels.touches") === 0).map((k) => localStorage.getItem(k)))');
  const mdp = JSON.parse(releves).map((s) => { const o = JSON.parse(s); return Array.isArray(o) ? o : o.touches || []; }).flat().filter((t) => t.champ === 'mdpEssai1212');
  ok('G. mot de passe : touches gardees sans aucun caractere', mdp.length === 4 && mdp.every((t) => t.touche === '*'), cle + ' ' + JSON.stringify(mdp.map((t) => t.touche)));

  /* ---------- E. page cachee 2 minutes ---------- */
  const cE0 = await P.ev('PrestigeSondeGels.cumul()');
  const nLignesE0 = lignesDuTest().length;
  const { targetId: t2 } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  await cdp.send('Target.activateTarget', { targetId: t2 });
  await pause(1500);
  ok('E. la page de Prestige est vraiment cachee (onglet en arriere-plan)', await P.ev('document.visibilityState') === 'hidden');
  const tCache = await P.ev('(__visibilite.filter((v) => v.cachee).pop() || {}).t || 0');
  await pause(20000);
  /* vrai blocage pendant que la page est cachee : personne devant, ce n'est pas un gel de la caisse */
  await P.ev('(() => { const t = performance.now(); while (performance.now() - t < 1500) { } return 1; })()');
  await pause(100000);
  await cdp.send('Target.activateTarget', { targetId: P.targetId });
  await pause(3000);
  ok('E. la page est de nouveau visible', await P.ev('document.visibilityState') === 'visible');
  const cE = await P.ev('PrestigeSondeGels.cumul()');
  ok('E. 2 minutes cachee (minuteurs ralentis + un blocage) : 0 gel enregistre', cE.gels === cE0.gels && cE.gelsDemarrage === cE0.gelsDemarrage, JSON.stringify(cE));
  const envoisCache = await P.ev('JSON.stringify(__envois.filter((e) => e.t > ' + (tCache + 1000) + ' && e.cachee).map((e) => ({ t: Math.round(e.t), voie: e.voie, gels: (() => { try { return JSON.parse(e.corps).gels.length; } catch (x) { return null; } })() })))');
  ok('E. rien n envoye depuis la page cachee (hors le resume du moment ou elle se cache)', envoisCache === '[]', envoisCache);
  const envoyeE = await P.ev('PrestigeSondeGels.envoyer()');
  await pause(1500);
  const lE = lignesDuTest().slice(nLignesE0);
  const gelsServeurE = lE.reduce((s, l) => s + (l.gels || []).length, 0);
  ok('E. aucune ligne de gel ecrite au serveur pour la periode cachee', gelsServeurE === 0 && (!envoyeE || !(envoyeE.gels || []).length), lE.length + ' lignes, ' + gelsServeurE + ' gels');

  /* E2. vrai blocage des le retour au premier plan, avant le premier battement visible de la sonde : c'est un vrai gel
     de la caisse, il doit etre compte (retours de Codex : la marge de 100 ms, puis le dernier battement cache, le
     masquaient) */
  const cE2 = await P.ev('PrestigeSondeGels.cumul()');
  await cdp.send('Target.activateTarget', { targetId: t2 });
  await pause(5000);
  await P.ev('(() => { document.addEventListener("visibilitychange", function f() { if (!document.hidden) { document.removeEventListener("visibilitychange", f); setTimeout(() => { const t = performance.now(); while (performance.now() - t < 1500) { } }, 0); } }); return 1; })()');
  await cdp.send('Target.activateTarget', { targetId: P.targetId });
  await pause(3500);
  const cE3 = await P.ev('PrestigeSondeGels.cumul()');
  ok('E2. blocage de 1,5 s juste apres le retour au premier plan : compte comme gel', cE3.gels === cE2.gels + 1, JSON.stringify({ avant: cE2.gels, apres: cE3.gels, caches: cE3.ecartsCaches }));
  await cdp.send('Target.closeTarget', { targetId: t2 });

  /* ---------- F. onglet duplique ---------- */
  const id1 = await P.ev('PrestigeSondeGels.onglet');
  const urlApp = await P.ev('location.href');
  const { targetId: t3 } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const D = await onglet(cdp, t3, 'try { if (!sessionStorage.getItem("e2e.duplique")) { sessionStorage.setItem("e2e.duplique", "1"); sessionStorage.setItem("prestige.sondeGels.onglet", ' + JSON.stringify(id1 || 'x') + '); } } catch (e) {}\n');
  await cdp.send('Target.activateTarget', { targetId: t3 });
  await D.aller(urlApp);
  let id3 = null;
  try {
    await D.attendre('window.PrestigeSondeGels && PrestigeSondeGels.actif === true', 120000, 'sonde de l onglet duplique');
    await pause(2500);
    id3 = await D.ev('PrestigeSondeGels.onglet');
    if (id3) { ONGLETS_DU_TEST.add(id3); }
  } catch (e) { ok('F. onglet duplique ouvert', false, e.message); }
  ok('F. onglet duplique : identifiant neuf, l onglet d origine garde le sien', !!id1 && !!id3 && id3 !== id1 && await P.ev('PrestigeSondeGels.onglet') === id1, id1 + ' / ' + id3);
  await D.taper('123', 60);
  await pause(800);
  await cdp.send('Target.activateTarget', { targetId: P.targetId });
  await pause(800);
  await P.taper('45', 60);
  await pause(11000); /* sauvegarde locale toutes les 10 s */
  const cles = await P.ev('Object.keys(localStorage).filter((k) => k.indexOf("prestige.sondeGels.touches") === 0).sort().join("|")');
  ok('F. deux releves distincts sur le poste, un par onglet', cles.split('|').includes('prestige.sondeGels.touches.' + id1) && cles.split('|').includes('prestige.sondeGels.touches.' + id3), cles);
  fs.readdirSync(telechargements).forEach((f) => fs.rmSync(path.join(telechargements, f)));
  await P.cliquer('#sondeGelsTelecharger');
  let fichier = null;
  for (let i = 0; i < 40 && !fichier; i++) { await pause(250); fichier = fs.readdirSync(telechargements).find((f) => /^sonde-gels-.*\.json$/.test(f)); }
  let rel = null; try { rel = JSON.parse(fs.readFileSync(path.join(telechargements, fichier), 'utf8')); } catch (e) { /* */ }
  const ongletsFichier = rel && Array.isArray(rel.onglets) ? rel.onglets.map((o) => o.onglet) : [];
  ok('F. fichier du bouton de la pastille : les deux onglets repris', ongletsFichier.includes(id1) && ongletsFichier.includes(id3), fichier + ' ' + JSON.stringify(ongletsFichier));
  /* fermeture de l'onglet duplique au premier plan, avec des touches pas encore envoyees */
  await cdp.send('Target.activateTarget', { targetId: t3 });
  await pause(800);
  await D.taper('678', 60);
  await pause(600);
  const nLignesF = lignesDuTest().length;
  await cdp.send('Target.closeTarget', { targetId: t3 });
  await pause(3000);
  const lF = lignesDuTest().slice(nLignesF).filter((l) => l.onglet === id3);
  ok('F. fermeture de l onglet duplique : dernier resume recu une fois, avec son onglet, le nom du poste et ses 3 touches', lF.length >= 1 && lF.every((l) => l.poste === POSTE)
    && lF.reduce((n, l) => n + ((l.touches && l.touches.total) || 0), 0) === 3
    && new Set(lF.map((l) => l.sequence)).size === lF.length, JSON.stringify(lF.map((l) => [l.onglet, l.poste, l.touches && l.touches.total])));

  /* ---------- H. meme scenario, sonde integree et Tampermonkey ---------- */
  await P.ev(SONDE_TM + '\n;1');
  await P.attendre('window.sondeGels ? 1 : 0', 5000, 'Tampermonkey');
  await pause(31000); /* demarrage de la Tampermonkey passe */
  await P.ev('PrestigeSondeGels.envoyer(), 1');
  const tm0 = await P.ev('(() => { const r = JSON.parse(sondeGels.releve()).onglets[0]; return { touches: r.touches.total, lentes: r.touchesLentes.length, gels: r.gels.length }; })()');
  const in0 = await P.ev('PrestigeSondeGels.cumul()');
  const tH0 = await P.ev('performance.now()');
  await P.ev('(() => { document.addEventListener("keydown", function f(e) { if (e.key === "7") { const t = performance.now(); while (performance.now() - t < 450) { } document.removeEventListener("keydown", f, true); } }, true); return 1; })()');
  await P.cliquer('[data-e2e=poste]'); await P.touche('a', 2);
  await P.taper('1234567890123456', 80);
  await P.touche('a', 2); await P.taper(POSTE, 30);
  await pause(500);
  await P.ev('(() => { const t = performance.now(); while (performance.now() - t < 1200) { } return 1; })()');
  await pause(1000);
  await P.ev('(() => { const t = performance.now(); while (performance.now() - t < 1700) { } return 1; })()');
  await pause(1000);
  const { targetId: t4 } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  await cdp.send('Target.activateTarget', { targetId: t4 });
  await pause(8000);
  await P.ev('(() => { const t = performance.now(); while (performance.now() - t < 1500) { } return 1; })()');
  await pause(12000);
  await cdp.send('Target.activateTarget', { targetId: P.targetId });
  await pause(3000);
  await cdp.send('Target.closeTarget', { targetId: t4 });
  const tm1 = await P.ev('(() => { const r = JSON.parse(sondeGels.releve()).onglets[0]; return { touches: r.touches.total, lentes: r.touchesLentes.length, gels: r.gels.length, travail: r.gels.slice(' + tm0.gels + ').filter((g) => g.moment !== "demarrage").map((g) => g.dureeMs) }; })()');
  const in1 = await P.ev('PrestigeSondeGels.cumul()');
  const resH = await P.ev('PrestigeSondeGels.envoyer()');
  /* gels du scenario : ceux des resumes partis pendant le scenario (dont celui du moment ou la page se cache) et du dernier */
  const corpsH = JSON.parse(await P.ev('JSON.stringify(__envois.filter((e) => e.t > ' + tH0 + ' && e.corps).map((e) => e.corps))'));
  const gelsH = corpsH.map((c) => { try { return JSON.parse(c).gels || []; } catch (e) { return []; } }).flat();
  const inTravail = gelsH.filter((g) => g.moment !== 'demarrage').map((g) => g.dureeMs);
  const dTouchesTm = tm1.touches - tm0.touches, dTouchesIn = in1.total - in0.total;
  ok('H. touches : integree = Tampermonkey', dTouchesIn === dTouchesTm && dTouchesIn >= 30, dTouchesIn + ' / ' + dTouchesTm);
  ok('H. touches lentes : integree = Tampermonkey', (in1.lentes - in0.lentes) === (tm1.lentes - tm0.lentes) && (in1.lentes - in0.lentes) >= 1, (in1.lentes - in0.lentes) + ' / ' + (tm1.lentes - tm0.lentes));
  ok('H. gels de travail : integree = Tampermonkey (2, le blocage de la page cachee ignore)', (in1.gels - in0.gels) === tm1.travail.length && tm1.travail.length === 2, (in1.gels - in0.gels) + ' / ' + JSON.stringify(tm1.travail));
  ok('H. durees des gels a 150 ms pres', inTravail.length === tm1.travail.length && inTravail.every((d, i) => Math.abs(d - tm1.travail[i]) <= 150), JSON.stringify(inTravail) + ' / ' + JSON.stringify(tm1.travail));

  const exc = await P.ev('JSON.stringify(__exceptions)');
  ok('aucune erreur JavaScript dans la page', exc === '[]', exc);

  /* ---------- I. endurance (13/12) : compteurs du navigateur et relance de la page ---------- */
  /* releve automatique : pris 1 min apres le chargement, parti avec un resume (le test dure plus de 3 min) */
  const auto = lignesDuTest().map((l) => l.compteurs || []).flat();
  ok('I. releve automatique des compteurs (1 min apres le chargement) ecrit au serveur', auto.some((c) => c.depuisChargementMin >= 1 && c.composants > 0 && c.noeuds > 0),
    JSON.stringify(auto.slice(0, 2)));
  const relI = await P.ev('PrestigeSondeGels.relever()');
  const direct = await P.ev('({ composants: Ext.ComponentManager.all.getCount(), magasins: Ext.data.StoreManager.getCount(), noeuds: document.getElementsByTagName("*").length })');
  ok('I. compteurs releves = valeurs de la page (composants, magasins, noeuds)', relI && relI.composants === direct.composants && relI.magasins === direct.magasins
    && Math.abs(relI.noeuds - direct.noeuds) <= 5 && relI.memoireKo > 0, JSON.stringify(relI) + ' / ' + JSON.stringify(direct));
  /* heure du chargement renseignee (retour de Codex du 13/12 : elle restait vide), au plus tard celle du premier releve */
  const chI = await P.ev('PrestigeSondeGels.chargement');
  ok('I. premier chargement de la session : type navigate, numero 1, session neuve, heure HH:mm:ss', chI && chI.type === 'navigate' && chI.numero === 1
    && chI.sessionNeuve === true && /^\d{2}:\d{2}:\d{2}$/.test(chI.heure) && chI.heure <= relI.heure, JSON.stringify(chI));
  const envI = await P.ev('PrestigeSondeGels.envoyer()');
  await pause(1500);
  const lI = lignesDuTest(); const derI = lI[lI.length - 1] || {};
  const clesC = ['heure', 'ecran', 'composants', 'magasins', 'cache', 'noeuds', 'memoireKo', 'ventes', 'depuisChargementMin'];
  const garde = (c) => clesC.map((k) => c[k]);
  ok('I. rapprochement : compteurs du resume = compteurs de la ligne du serveur, un a un', envI && (envI.compteurs || []).length >= 1
    && JSON.stringify((envI.compteurs || []).map(garde)) === JSON.stringify((derI.compteurs || []).map(garde)), JSON.stringify(derI.compteurs || []).slice(0, 300));
  ok('I. rapprochement : chargement du resume = chargement de la ligne du serveur', derI.chargement && derI.chargement.type === 'navigate'
    && derI.chargement.numero === 1 && derI.chargement.sessionNeuve === true && derI.chargement.heure === chI.heure, JSON.stringify(derI.chargement));
  /* relance de la page (F5) dans le meme onglet : type reload, numero 2, session non neuve ; compteurs repartis de zero */
  await P.ev('location.reload(), 1');
  await pause(1500);
  await P.attendre('window.Ext && window.testextjs && testextjs.app && window.PrestigeSondeGels && PrestigeSondeGels.actif === true ? 1 : 0', 120000, 'relance');
  const chR = await P.ev('PrestigeSondeGels.chargement');
  ok('I. relance de la page : type reload, numero 2, session non neuve', chR && chR.type === 'reload' && chR.numero === 2 && chR.sessionNeuve === false
    && /^\d{2}:\d{2}:\d{2}$/.test(chR.heure) && chR.heure >= chI.heure, JSON.stringify(chR));
  const relR = await P.ev('PrestigeSondeGels.relever()');
  ok('I. apres la relance : 0 vente, 0 min depuis le chargement', relR && relR.ventes === 0 && relR.depuisChargementMin === 0, JSON.stringify(relR));
  const envR = await P.ev('PrestigeSondeGels.envoyer()');
  await pause(1500);
  const lR = lignesDuTest(); const derR = lR[lR.length - 1] || {};
  ok('I. ligne du serveur apres la relance : chargement reload numero 2', envR && derR.chargement && derR.chargement.type === 'reload' && derR.chargement.numero === 2
    && derR.chargement.sessionNeuve === false, JSON.stringify(derR.chargement));
})().catch((e) => { ok('deroulement', false, e.stack || e.message); }).finally(async () => {
  const err = await nettoyer();
  ok('bilan : nettoyage sans erreur', err.length === 0, err.join(' ; '));
  ok('bilan : parametre remis a ' + PARAM_AVANT, q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'") === PARAM_AVANT);
  ok('bilan : lignes du test retirees du fichier du serveur', lignesDuTest().length === 0);
  leverVerrous();
  const n = res.filter((r) => r.c).length;
  console.log('\n' + n + '/' + res.length + ' controles reussis');
  process.exit(n === res.length ? 0 : 1);
});
