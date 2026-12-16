/*
 * SONDE DES GELS 2.0 FIABLE ET COMPARABLE (etape B du plan des sondes, analyse des officines du 16/12) : vrai
 * navigateur, vraies touches, vrais clics, vrai fichier du Payara, vrai script de ramassage.
 *
 *   A. Gel provoque par une boucle JavaScript (un ecouteur de touche hors ExtJS bloque 1,4 s a la frappe) : un gel de
 *      travail de 1,4 s au moins, cause « hors ExtJS », et la touche lente.
 *   B. Retour Ajax lent : clic reel sur « Actualiser » du tableau de bord ; le traitement de la reponse d'un appel de
 *      l'API bloque 1,6 s : gel de cause « retour Ajax » avec le chemin de l'appel ; les appels finis juste avant
 *      portent leur identifiant (X-Sonde-Id) et leur duree dans Payara (Server-Timing), au plus l'appel entier.
 *   C. Veille simulee : toute l'execution de la page est suspendue 35 s (debogueur), page restee visible, comme un
 *      poste en veille ou verrouille : une veille de plus de 30 s, aucun gel.
 *   D. Touche bloquee : la meme touche repetee 40 fois toutes les 25 ms : un episode « touche bloquee », ses
 *      repetitions comptees a part, sans la touche.
 *   E. Rapprochement : releve envoye par la page = ligne du fichier du Payara (gels un a un : heure, duree, cause,
 *      chemin ; veilles ; ecarts ; cumul ; version ; chargement ; sequence ; poste) = tableau du script de ramassage
 *      (outils/diagnostic/ramasser-sonde-gels.py) sur un dossier d'officine fait d'un dossier par poste.
 *   F. Donnees propres : version 2.0, poste stable (jamais une adresse), Payara qui recoit (serveur, domaine),
 *      sequence 1..n du chargement, compteur cumule, aucune touche reelle dans le releve local ni dans les releves.
 *   G. Double installation : l'ancien script Tampermonkey (outils/diagnostic/sonde-gels.user.js 1.5) deja present dans
 *      un second onglet : la sonde integree ne s'installe pas, le signale une seule fois, n'enrobe rien ; arrive apres
 *      dans le premier onglet : elle s'arrete, le signale une fois, plus aucune ligne ; aucune « too much recursion ».
 * Bilan : parametre SONDE_GELS_ACTIF remis, lignes du test retirees du fichier du serveur (et elles seules), dossier
 *         de ramassage et profil du navigateur supprimes. Rien n'est ecrit en base hors le parametre.
 *
 * Verrou du domaine, pris puis leve.
 * Usage : BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 DB_TEST=providence E2E_BASE_LIBRE=1 \
 *         node gels-vente/test-sonde-fiable-1612.js
 *         E2E_SOURCES=<dossier webapp> : sonde-gels.js servi depuis ce dossier (pour rejouer sur l'ancienne sonde).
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
const RACINE = path.join(__dirname, '../../../..');
const PORT = 9300 + Math.floor(Math.random() * 600);
const PARAM = 'SONDE_GELS_ACTIF';
/* dossiers temporaires sur D: (le disque C: est trop plein pour un profil de navigateur) */
const TEMP = process.env.E2E_TEMP || path.join(RACINE, 'target');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const brule = (ms) => '(() => { const t = performance.now(); while (performance.now() - t < ' + ms + ') { } return 1; })()';

/* ---------- fichier du Payara ---------- */
const jour = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const JOUR = jour();
const FICHIER = () => path.join(LOGS, 'sonde-gels-' + JOUR + '.log');
const lignes = () => { try { return fs.readFileSync(FICHIER(), 'utf8').split('\n').filter(Boolean); } catch (e) { return []; } };
let LIGNES_AVANT = null;
/* lignes du test : compte d'essai ET onglet ouvert par le test */
const ONGLETS_DU_TEST = new Set();
const estDuTest = (o) => o && o.utilisateur === ENV_E2E.LOGIN && ONGLETS_DU_TEST.has(o.onglet);
const lignesBrutesDuTest = () => LIGNES_AVANT === null ? [] : lignes().slice(LIGNES_AVANT).filter((l) => { try { return estDuTest(JSON.parse(l)); } catch (e) { return false; } });
const lignesDuTest = () => lignesBrutesDuTest().map((l) => JSON.parse(l));
function retirerLignes() {
  if (LIGNES_AVANT === null) { return 0; }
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

/* script pose dans chaque page avant celui de Prestige : envois de la sonde notes (corps compris), erreurs */
const ESPION = `(() => {
  window.__envois = []; window.__exceptions = [];
  window.addEventListener('error', (e) => __exceptions.push(String(e.message)));
  const o = XMLHttpRequest.prototype.open, s = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__u = String(u || ''); return o.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function (b) { if (/support\\/sonde-gels$/.test(this.__u.split('?')[0])) { __envois.push({ t: performance.now(), voie: 'xhr', corps: String(b || '') }); } return s.apply(this, arguments); };
  const f = window.fetch; window.fetch = function (u, i) { if (/support\\/sonde-gels$/.test(String(u).split('?')[0])) { __envois.push({ t: performance.now(), voie: 'fetch', corps: i && typeof i.body === 'string' ? i.body : '' }); } return f.apply(this, arguments); };
})();`;

async function onglet(cdp, targetId, initSup, retarderEtat) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: ESPION + (initSup || '') }, sessionId);
  const motifs = SOURCES ? [{ urlPattern: '*resources/js/sonde-gels.js*', requestStage: 'Request' }] : [];
  if (retarderEtat) { motifs.push({ urlPattern: '*sonde-gels/etat*', requestStage: 'Request' }); }
  if (motifs.length) {
    await cdp.send('Fetch.enable', { patterns: motifs }, sessionId);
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
  const cliquer = async (sel) => {
    const c = await attendre('(() => { const e = document.querySelector(' + JSON.stringify(sel) + '); if (!e) return null; e.scrollIntoView({block: "center"}); const r = e.getBoundingClientRect(); return r.width ? {x: r.left + r.width / 2, y: r.top + r.height / 2} : null; })()', 30000, sel);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y }, sessionId);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 }, sessionId);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 }, sessionId);
  };
  const touche = async (k, repete) => {
    const maj = k.toUpperCase(), vk = maj.charCodeAt(0);
    const code = /[a-z]/i.test(k) ? 'Key' + maj : /[0-9]/.test(k) ? 'Digit' + k : '';
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text: k, unmodifiedText: k, autoRepeat: !!repete }, sessionId);
    if (!repete) { await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }, sessionId); }
  };
  const taper = async (texte, delai) => { for (const c of texte) { await touche(c); await pause(delai || 40); } };
  const aller = async (url) => { await cdp.send('Page.navigate', { url }, sessionId); };
  return { sessionId, ev, attendre, cliquer, touche, taper, aller, targetId };
}

let PARAM_AVANT = null, navigateur = null, profil = '', cdp = null, dossierRamassage = '';

async function nettoyer() {
  const err = [];
  try { if (cdp) { cdp.close(); } } catch (e) { /* */ }
  try { if (navigateur) { navigateur.kill(); } } catch (e) { /* */ }
  await pause(1500);
  try { if (profil) { fs.rmSync(profil, { recursive: true, force: true }); } } catch (e) { err.push('profil : ' + e.message); }
  try { if (dossierRamassage) { fs.rmSync(dossierRamassage, { recursive: true, force: true }); } } catch (e) { err.push('ramassage : ' + e.message); }
  try { if (PARAM_AVANT !== null) { q("UPDATE t_parameters SET str_VALUE = '" + PARAM_AVANT + "' WHERE str_KEY = '" + PARAM + "'"); } } catch (e) { err.push('parametre : ' + e.message); }
  try { retirerLignes(); } catch (e) { err.push('fichier : ' + e.message); }
  return err;
}

const SONDE_TM = (() => {
  const local = path.join(RACINE, 'outils/diagnostic/sonde-gels.user.js');
  if (fs.existsSync(local)) { return fs.readFileSync(local, 'utf8'); }
  /* la Tampermonkey 1.5 n'est que dans l'historique : version telle qu'installee sur les postes */
  return execFileSync('git', ['-C', RACINE, 'show', 'a2de7e8d9:outils/diagnostic/sonde-gels.user.js'], { encoding: 'utf8' });
})();
const corpsEnvoyes = async (P, depuis) => JSON.parse(await P.ev('JSON.stringify(__envois.filter((e) => e.t > ' + (depuis || 0) + ' && e.corps).map((e) => e.corps))')).map((c) => { try { return JSON.parse(c); } catch (e) { return null; } }).filter(Boolean);

(async () => {
  verrouiller('sonde des gels 2.0 (gels-vente-1612)', false);
  PARAM_AVANT = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
  q("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = '" + PARAM + "'");
  LIGNES_AVANT = lignes().length;
  fs.mkdirSync(TEMP, { recursive: true });
  profil = fs.mkdtempSync(path.join(TEMP, 'sonde-1612-profil-'));
  navigateur = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profil, '--no-first-run',
    '--no-default-browser-check', '--window-size=1500,900', '--lang=fr-FR', 'about:blank'], { stdio: 'ignore' });
  let version = null;
  for (let i = 0; i < 60 && !version; i++) { await pause(500); try { version = await (await fetch('http://127.0.0.1:' + PORT + '/json/version')).json(); } catch (e) { /* demarrage */ } }
  cdp = await connexion(version.webSocketDebuggerUrl);
  if (SOURCES) {
    const corps = Buffer.from(fs.readFileSync(path.join(SOURCES, 'general/resources/js/sonde-gels.js'))).toString('base64');
    cdp.on((d) => { if (d.method === 'Fetch.requestPaused' && /sonde-gels\.js/.test(d.params.request.url)) { cdp.send('Fetch.fulfillRequest', { requestId: d.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: corps }, d.sessionId).catch(() => {}); } });
  }
  /* reponse « etat » de la sonde retardee de 4 s (onglet G seulement) : l'ancien script, lance quand le document est
     pret comme le fait Tampermonkey, est alors deja la quand la sonde regarde */
  cdp.on((d) => { if (d.method === 'Fetch.requestPaused' && /sonde-gels\/etat/.test(d.params.request.url)) { setTimeout(() => cdp.send('Fetch.continueRequest', { requestId: d.params.requestId }, d.sessionId).catch(() => {}), 4000); } });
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
  /* SEUL_G=1 : seulement la double installation (mise au point) */
  if (!process.env.SEUL_G) {
  ok('F. sonde 2.0 installee', await P.ev('PrestigeSondeGels.version') === '2.0', await P.ev('PrestigeSondeGels.version'));
  await P.attendre('document.querySelector("[data-tb=actualiser]") ? 1 : 0', 60000, 'tableau de bord');
  const reste = 32000 - (Date.now() - tInstall); if (reste > 0) { await pause(reste); }
  const tDebut = await P.ev('performance.now()');
  const c0 = await P.ev('PrestigeSondeGels.cumul()');

  /* ---------- A. boucle JavaScript a la frappe ---------- */
  await P.ev('(() => { document.addEventListener("keydown", function f(e) { if (e.key === "q") { document.removeEventListener("keydown", f, true); ' + brule(1400).replace(/^\(\(\) => \{|return 1; \}\)\(\)$/g, '') + ' } }, true); return 1; })()');
  await P.taper('wq', 120);
  await pause(1500);
  const cA = await P.ev('PrestigeSondeGels.cumul()');
  ok('A. boucle JavaScript de 1,4 s a la frappe : un gel de travail', cA.gels === c0.gels + 1 && cA.plus1000 === c0.plus1000 + 1, JSON.stringify({ avant: c0.gels, apres: cA.gels, plus1000: cA.plus1000 }));

  /* ---------- B. retour Ajax lent, clic reel sur « Actualiser » ---------- */
  await P.ev('(() => { window.__ralenti = ""; Ext.Ajax.on("requestcomplete", function f(c, r, o) { const u = String(o && o.url || ""); if (/api\\/v1\\/tableau-bord\\//.test(u) && !__ralenti) { __ralenti = u; Ext.Ajax.un("requestcomplete", f); ' + brule(1600).replace(/^\(\(\) => \{|return 1; \}\)\(\)$/g, '') + ' } }); return 1; })()');
  await P.cliquer('[data-tb=actualiser]');
  await P.attendre('window.__ralenti ? 1 : 0', 30000, 'appel du tableau de bord');
  await pause(1500);
  const cB = await P.ev('PrestigeSondeGels.cumul()');
  ok('B. retour Ajax lent apres le clic sur Actualiser : un gel de travail', cB.gels === cA.gels + 1, JSON.stringify({ avant: cA.gels, apres: cB.gels, appel: await P.ev('__ralenti') }));

  /* ---------- C. veille simulee : page figee 35 s ---------- */
  /* toute l'execution de la page suspendue 35 s (debogueur), page restee visible : comme un poste en veille ou
     verrouille dont le navigateur reprend ensuite (l'etat « frozen » de Chromium cache la page, ce n'est pas le cas) */
  const fige = false;
  await cdp.send('Debugger.enable', {}, P.sessionId);
  await cdp.send('Debugger.pause', {}, P.sessionId);
  await pause(35000);
  await cdp.send('Debugger.resume', {}, P.sessionId);
  await cdp.send('Debugger.disable', {}, P.sessionId);
  await pause(1500);
  const cC = await P.ev('PrestigeSondeGels.cumul()');
  ok('C. veille de 35 s (page restee visible) : une veille, aucun gel', cC.veilles === cB.veilles + 1 && cC.gels === cB.gels && await P.ev('document.visibilityState') === 'visible',
    JSON.stringify({ veilles: cC.veilles, gels: cC.gels, visible: await P.ev('document.visibilityState'), fige }));

  /* ---------- D. touche bloquee ---------- */
  await P.touche('z');
  for (let i = 0; i < 40; i++) { await P.touche('z', true); await pause(25); }
  await P.touche('x'); /* autre touche : fin de l'episode */
  await pause(800);
  const cD = await P.ev('PrestigeSondeGels.cumul()');
  ok('D. touche bloquee : un episode, repetitions comptees a part (au moins 25 sur 41)', cD.touchesBloquees === cC.touchesBloquees + 1 && cD.repetitionsBloquees - cC.repetitionsBloquees >= 25,
    JSON.stringify({ episodes: cD.touchesBloquees, repetitions: cD.repetitionsBloquees - cC.repetitionsBloquees }));

  /* ---------- E. rapprochement : releve envoye, ligne du fichier, tableau du ramassage ---------- */
  const envoye = await P.ev('PrestigeSondeGels.envoyer()');
  await pause(2000);
  const corps = await corpsEnvoyes(P, tDebut);
  const ld = lignesDuTest();
  const ligne = ld.find((l) => envoye && l.chargement && l.chargement.id === envoye.chargement.id && l.sequence === envoye.sequence) || {};
  ok('E. releve envoye ecrit une fois au fichier du Payara (meme chargement, meme sequence)', envoye && ld.filter((l) => l.chargement && l.chargement.id === envoye.chargement.id && l.sequence === envoye.sequence).length === 1,
    envoye && (envoye.chargement.id + ' #' + envoye.sequence));
  const gelsEnv = corps.map((c) => c.gels || []).flat().filter((g) => g.moment === 'travail');
  const seqMin = Math.min(...corps.map((c) => c.sequence || 1e9));
  const gelsLig = ld.filter((l) => l.chargement.id === (envoye && envoye.chargement.id) && l.sequence >= seqMin).map((l) => l.gels).flat().filter((g) => g.moment === 'travail');
  const cle = (g) => [g.heure, g.dureeMs, g.cause, g.causeChemin].join('|');
  ok('E. gels un a un (heure, duree, cause, chemin) : envoyes = fichier', gelsEnv.length >= 2 && JSON.stringify(gelsEnv.map(cle)) === JSON.stringify(gelsLig.map(cle)), JSON.stringify(gelsLig.map(cle)));
  const gA = gelsLig.find((g) => g.cause === 'hors ExtJS' && g.dureeMs >= 1400), gB = gelsLig.find((g) => g.cause === 'retour Ajax');
  ok('A. le gel de la boucle porte sa cause : hors ExtJS, 1,4 s au moins', !!gA, JSON.stringify(gelsLig.map((g) => [g.dureeMs, g.cause])));
  const lenteA = ld.map((l) => l.lentes).flat().find((t) => t.delaiMs >= 1400);
  ok('A. la touche lente est notee (1,4 s au moins)', !!lenteA, JSON.stringify(lenteA || {}));
  ok('B. le gel du retour Ajax porte sa cause et le chemin de l appel', gB && gB.dureeMs >= 1600 && /^api\/v1\/tableau-bord\/[a-z-]+$/.test(gB.causeChemin), JSON.stringify(gB || {}));
  const avB = gB ? gB.appelsAvant.filter((a) => /^api\/v1\//.test(a.u)) : [];
  ok('B. appels de l API finis juste avant : identifiant de requete et duree dans Payara (au plus l appel entier)', avB.length >= 1 && avB.every((a) => /^[a-z0-9]{4,20}-\d+$/.test(a.id || '') && a.id.indexOf(envoye.chargement.id + '-') === 0)
    && avB.some((a) => a.dureeServeurMs >= 0 && a.dureeServeurMs <= a.ms), JSON.stringify(avB.slice(0, 3)));
  ok('B. la mise en page n est pas comptee deux fois (parFonction, mise en page au plus le temps du releve)', !envoye.parFonction['mise en page'] || envoye.parFonction['mise en page'].ms <= envoye.periodeMs, JSON.stringify(envoye.parFonction['mise en page'] || {}));
  const veillesLig = ld.map((l) => l.veilles || []).flat();
  ok('C. veille au fichier : plus de 30 s, et aucun gel de plus de 30 s', veillesLig.some((v) => v.dureeMs > 30000) && ld.every((l) => l.gels.every((g) => g.dureeMs <= 30000)), JSON.stringify(veillesLig));
  const blLig = ld.map((l) => l.bloquees || []).flat();
  ok('D. episode de touche bloquee au fichier, sans la touche ; repetitions = celles comptees a part', blLig.length === 1 && blLig[0].frappes >= blLig[0].repetitions + 15
    && blLig[0].repetitions === cD.repetitionsBloquees - cC.repetitionsBloquees && !('touche' in blLig[0]), JSON.stringify(blLig));
  ok('E. ligne = releve : version, ecarts, cumul, compteur de repetitions', ligne.version === '2.0' && ligne.ecartes && ligne.ecartes.veilles === envoye.ecartes.veilles
    && ligne.ecartes.caches === envoye.ecartes.caches && Object.keys(envoye.cumul).every((k) => ligne.cumul[k] === envoye.cumul[k]) && ligne.touches.bloquees === envoye.touches.bloquees,
    JSON.stringify(ligne.cumul) + ' / ' + JSON.stringify(envoye.cumul));
  /* F. donnees propres */
  const seqs = ld.filter((l) => l.chargement.id === envoye.chargement.id).map((l) => l.sequence);
  ok('F. sequence 1..n sans trou dans le chargement, cumul.envois = sequence', seqs.every((s, i) => s === i + 1) && ld.every((l) => l.cumul.envois === l.sequence), seqs.join(','));
  ok('F. poste obligatoire, stable, jamais une adresse ; source donnee', ld.every((l) => l.poste === ld[0].poste && l.poste && !/^[0-9.]+$|:/.test(l.poste) && ['saisi', 'machine', 'auto'].includes(l.posteSource)),
    ld[0] && (ld[0].posteSource + ' ' + (ld[0].posteSource === 'auto' ? ld[0].poste : '(nom de machine)')));
  ok('F. le Payara qui a recu est nomme (serveur et domaine)', ld.every((l) => /\/(serveur|caisse)$/.test(l.serveur) && l.domaine === DOMAINE), ld[0] && ld[0].domaine);
  ok('F. date du serveur avec ses secondes', ld.every((l) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(l.date)));
  const releves = JSON.parse(await P.ev('JSON.stringify(Object.keys(localStorage).filter((k) => k.indexOf("prestige.sondeGels.touches") === 0).map((k) => localStorage.getItem(k)))'));
  const locales = releves.map((s) => { const o = JSON.parse(s); return Array.isArray(o) ? o : o.touches || []; }).flat();
  ok('F. releve local : aucune touche reelle (w, q, z, x et le login tapes)', locales.length >= 5 && locales.every((t) => /^(caractere|autre|Enter|Tab|Escape|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Arrow(Up|Down|Left|Right)|Shift|Control|Alt|AltGraph|Meta|CapsLock|NumLock|ContextMenu|Unidentified|Dead|F([1-9]|1[0-2]))$/.test(t.touche)), JSON.stringify(locales.slice(-5).map((t) => t.touche)));
  ok('F. aucune touche dans les releves envoyes', corps.every((c) => JSON.stringify(c).indexOf('"touche"') < 0));
  /* ramassage : un dossier par poste, comme l'officine les rapporte */
  dossierRamassage = fs.mkdtempSync(path.join(TEMP, 'sonde-1612-officine-'));
  const posteDossier = path.join(dossierRamassage, 'caisse-essai', 'logs');
  fs.mkdirSync(posteDossier, { recursive: true });
  fs.writeFileSync(path.join(posteDossier, 'sonde-gels-' + JOUR + '.log'), lignesBrutesDuTest().join('\n') + '\n');
  fs.mkdirSync(path.join(dossierRamassage, 'caisse-sans-fichier'));
  const sortieJson = path.join(dossierRamassage, 'tableau.json');
  const texte = execFileSync(process.env.PYTHON || 'python', [path.join(RACINE, 'outils/diagnostic/ramasser-sonde-gels.py'), dossierRamassage, JOUR, '--json', sortieJson], { encoding: 'utf8' });
  const tab = JSON.parse(fs.readFileSync(sortieJson, 'utf8'));
  const tp = tab.postes.find((p) => p.poste === ld[0].poste) || {};
  const somme = (f) => ld.reduce((s, l) => s + f(l), 0);
  ok('E. ramassage : un poste, ses releves, gels, causes, veilles, touches bloquees = fichier', tab.postes.length === 1 && tp.releves === ld.length
    && tp.gels === somme((l) => l.gels.filter((g) => g.moment !== 'demarrage').length) && tp.gelsDemarrage === somme((l) => l.gels.filter((g) => g.moment === 'demarrage').length)
    && tp.causeRetourAjax === somme((l) => l.gels.filter((g) => g.moment !== 'demarrage' && g.cause === 'retour Ajax').length)
    && tp.causeHorsExtJS === somme((l) => l.gels.filter((g) => g.moment !== 'demarrage' && g.cause === 'hors ExtJS').length)
    && tp.veilles === somme((l) => l.ecartes.veilles) && tp.ecartsCaches === somme((l) => l.ecartes.caches)
    && tp.touchesBloquees === blLig.length && tp.repetitionsBloquees === somme((l) => l.touches.bloquees)
    && tp.touches === somme((l) => l.touches.total) && tp.relevesPerdus === 0 && tp.versions === '2.0' && tp.recuPar.indexOf(DOMAINE) >= 0, JSON.stringify(tp));
  ok('E. ramassage : gels de travail du tableau = cumul envoye par la page', tp.gels === envoye.cumul.gels && tp.veilles === envoye.cumul.veilles, tp.gels + ' / ' + envoye.cumul.gels);
  ok('E. ramassage : le dossier d un poste sans fichier est signale', tab.dossiersSansFichier.includes('caisse-sans-fichier') && /caisse-sans-fichier/.test(texte), JSON.stringify(tab.dossiersSansFichier));

  }

  /* ---------- G. double installation ---------- */
  const urlApp = await P.ev('location.href');
  const { targetId: t2 } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const T = await onglet(cdp, t2, '\ndocument.addEventListener("DOMContentLoaded", function () { setTimeout(function () {\n' + SONDE_TM + '\n}, 0); });', true);
  await cdp.send('Target.activateTarget', { targetId: t2 });
  await T.aller(urlApp);
  try {
    await T.attendre('window.PrestigeSondeGels && PrestigeSondeGels.refus ? 1 : 0', 60000, 'second onglet');
  } catch (e) {
    console.log('   etat du second onglet : ' + await T.ev('JSON.stringify({ url: location.href, ext: !!window.Ext, app: !!(window.testextjs && testextjs.app), sonde: window.PrestigeSondeGels, tm: !!window.sondeGels, exc: window.__exceptions })').catch((x) => x.message));
    throw e;
  }
  const etatT = await T.ev('({ refus: PrestigeSondeGels.refus, actif: PrestigeSondeGels.actif, onglet: PrestigeSondeGels.onglet, tm: !!window.sondeGels })');
  if (etatT.onglet) { ONGLETS_DU_TEST.add(etatT.onglet); }
  await pause(15000);
  const lT = lignesDuTest().filter((l) => l.onglet === etatT.onglet);
  ok('G. Tampermonkey deja la : la sonde integree refuse de s installer', etatT.refus === 'autre-sonde' && etatT.actif === false && etatT.tm, JSON.stringify(etatT));
  ok('G. signale une seule fois (une ligne « autreSonde », version 2.0)', lT.length === 1 && lT[0].autreSonde === true && lT[0].version === '2.0', lT.length + ' ligne(s)');
  const enrobeT = await T.ev('({ run: !!(Ext.layout.Context.prototype.run.__sondeGels || (Ext.layout.Context.prototype.run.__orig || {}).__sondeGels), refresh: !!Ext.view.Table.prototype.refresh.__sondeGels, ajax: !!Ext.data.Connection.prototype.onComplete.__sondeGels, pastille: !!document.getElementById("sondeGelsPastille") })');
  ok('G. rien d enrobe par la sonde integree, pas de pastille', !enrobeT.run && !enrobeT.refresh && !enrobeT.ajax && !enrobeT.pastille, JSON.stringify(enrobeT));
  const excT = await T.ev('JSON.stringify(__exceptions)');
  ok('G. aucune erreur (pas de « too much recursion ») dans l onglet a deux scripts', excT === '[]', excT);
  await cdp.send('Target.closeTarget', { targetId: t2 });
  await cdp.send('Target.activateTarget', { targetId: P.targetId });
  await pause(2000);
  /* arrivee apres, dans le premier onglet */
  const nG = lignesDuTest().filter((l) => l.onglet === ongletP).length;
  const runAvant = await P.ev('(window.__runAvant = Ext.layout.Context.prototype.run, 1)');
  await P.ev(SONDE_TM + '\n;1');
  await P.attendre('PrestigeSondeGels.refus === "autre-sonde" ? 1 : 0', 8000, 'arret pour autre sonde');
  await pause(20000);
  await P.taper('ab', 60);
  await P.ev(brule(1300));
  await pause(70000); /* un envoi periodique serait passe */
  const lG = lignesDuTest().filter((l) => l.onglet === ongletP).slice(nG);
  ok('G. Tampermonkey arrivee apres : un releve « autreSonde », puis plus aucune ligne', lG.length === 1 && lG[0].autreSonde === true && await P.ev('PrestigeSondeGels.actif') === false, lG.length + ' ligne(s)');
  const runStable = await P.ev('(() => { let f = Ext.layout.Context.prototype.run, n = 0; while (f && (f.__orig || null) && n < 50) { f = f.__orig; n++; } return { n, ok: Ext.layout.Context.prototype.run.__orig === window.__runAvant }; })()');
  ok('G. enveloppes stables apres 90 s : la Tampermonkey enrobe une fois, la sonde integree ne re-enrobe jamais', runStable.ok && runStable.n <= 2, JSON.stringify(runStable) + ' ' + runAvant);
  const exc = await P.ev('JSON.stringify(__exceptions)');
  ok('aucune erreur JavaScript dans la page', exc === '[]', exc);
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
