/* PREMIERE CONNEXION apres un deploiement ou un redemarrage (14/12) : aussi rapide que les suivantes.
 *
 * Constat (session principale, domain6 / copie d'appaul, 14/12), temps depuis le clic « Connexion » :
 *   - juste apres le demarrage : identifiants 1,3 a 2,4 s, menu rempli 2,7 a 3,8 s, reseau calme 5,6 a 13 s ;
 *   - 60 s apres le demarrage : identifiants 0,5 s, menu 2,0 s, reseau calme 4,8 a 11 s ;
 *   - connexions suivantes : identifiants 0,1 s, menu 0,65 s, reseau calme 1,6 s.
 * Causes : le serveur s'ouvrait aux utilisateurs avant la fin du prechauffage de la factory JPA (fil en arriere-plan),
 * la page d'accueil (general/index.jsp) et la page d'entree (index.jsp) etaient compilees a la premiere demande, et
 * le menu et les tuiles du tableau de bord lisaient une base et un code froids.
 *
 * Vrai chemin : l'application est redeployee puis le domaine redemarre (demarrage du matin) ; des que le serveur
 * repond (page de connexion disponible, sondee toutes les 100 ms), l'utilisateur ouvre l'adresse de Prestige, saisit
 * ses identifiants et clique aussitot. Controles, a chaque tour :
 *   1. identifiants acceptes (api/v1/user/auth) en PLAFOND_AUTH_MS au plus ;
 *   2. menu rempli en PLAFOND_MENU_MS au plus apres le clic ;
 *   3. toutes les tuiles du tableau de bord recues (api/v1/tableau-bord/*, activite-equipes) en PLAFOND_TUILES_MS au
 *      plus apres le clic, aucune en erreur ;
 *   4. aucune erreur JavaScript ;
 *   5. rapprochement : la deuxieme connexion (a chaud) remplit le meme menu (memes entrees) et appelle les memes
 *      tuiles que la premiere.
 * Plafonds justifies par les mesures du poste (connexions suivantes : menu 0,65 s, tuiles 1,1 s ; premiere connexion
 * avant correction : menu 2,7 a 3,8 s, tuiles 3,7 a 12 s).
 * Les durees de demarrage (relance du domaine -> premiere reponse, et « deployed in » du journal) sont affichees.
 * Lecture seule (hors la session de connexion) : pas de bilan.
 *
 * Lancement seul, sous le verrou global des mesures puis celui du domaine (mesure de temps) :
 *   node src/test/e2e/perf/test-premiere-connexion-1412.js
 * Variables : BASE (http://localhost:15090/prestige), E2E_WAR (war a deployer, obligatoire), DOMAINE (domain8),
 *   ASADMIN_PORT (15048), ASADMIN (D:/payara5/payara5/bin/asadmin.bat), AS_JAVA (JDK du domaine), TOURS (2),
 *   PLAFOND_AUTH_MS (1000), PLAFOND_MENU_MS (1500), PLAFOND_TUILES_MS (3000), E2E_LOGIN (mot de passe e2etest).
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');

const BASE = process.env.BASE || 'http://localhost:15090/prestige';
const WAR = process.env.E2E_WAR;
const DOMAINE = process.env.DOMAINE || 'domain8';
const PORT_ADMIN = process.env.ASADMIN_PORT || '15048';
const ASADMIN = process.env.ASADMIN || 'D:/payara5/payara5/bin/asadmin.bat';
const DOSSIER_DOMAINE = path.join(path.dirname(path.dirname(ASADMIN)), 'glassfish', 'domains', DOMAINE);
const TOURS = Number(process.env.TOURS || 2);
const PLAFOND_AUTH_MS = Number(process.env.PLAFOND_AUTH_MS || 1000);
const PLAFOND_MENU_MS = Number(process.env.PLAFOND_MENU_MS || 1500);
const PLAFOND_TUILES_MS = Number(process.env.PLAFOND_TUILES_MS || 3000);
const LOGIN = ENV_E2E.LOGIN;
const MDP = 'e2etest';

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const heure = () => new Date().toISOString().slice(11, 23);

function statut(url) {
  return new Promise((r) => {
    const q = http.get(url, (s) => { s.resume(); r(s.statusCode); });
    q.on('error', () => r(0)); q.setTimeout(3000, () => { q.destroy(); r(0); });
  });
}

function asadmin(args) {
  return new Promise((resolve) => {
    const env = Object.assign({}, process.env);
    delete env.JAVA_HOME;
    env.AS_JAVA = process.env.AS_JAVA || 'C:/Program Files/Eclipse Adoptium/jdk-17.0.20.101-hotspot';
    const c = spawn(ASADMIN, args, { shell: true, env });
    let sortie = '';
    c.stdout.on('data', (d) => { sortie += d; });
    c.stderr.on('data', (d) => { sortie += d; });
    c.on('close', (code) => resolve({ code, sortie: sortie.trim().split(/\r?\n/).pop() }));
  });
}

/* processus du domaine (config/pid, reecrit a chaque demarrage) */
function pid() {
  try { return fs.readFileSync(path.join(DOSSIER_DOMAINE, 'config', 'pid'), 'latin1').trim(); } catch (e) { return ''; }
}

/* relance le domaine et rend la main a la premiere reponse de la NOUVELLE instance (sondee toutes les 100 ms) */
async function redemarrer() {
  const ancien = pid();
  const t0 = Date.now();
  const relance = asadmin(['restart-domain', DOMAINE]);
  /* l'ancienne instance doit d'abord etre remplacee : nouveau numero de processus, puis plus de reponse de l'ancienne */
  while (pid() === ancien || pid() === '') {
    if (Date.now() - t0 > 600000) { throw new Error('le domaine ne redemarre pas apres 10 min'); }
    await pause(100);
  }
  while (await statut(BASE + '/security/index.html') !== 200) {
    if (Date.now() - t0 > 600000) { throw new Error('le serveur ne repond pas apres 10 min'); }
    await pause(100);
  }
  const demarrage = Date.now() - t0;
  console.log(heure() + ' serveur disponible, ' + demarrage + ' ms apres la relance (processus ' + ancien + ' -> ' + pid() + ')');
  return { demarrage, relance };
}

/* dernier « prestige was successfully deployed in N milliseconds » du journal du domaine */
function deploieEn() {
  try {
    const t = fs.readFileSync(path.join(DOSSIER_DOMAINE, 'logs', 'server.log'), 'latin1');
    const m = t.match(/prestige was successfully deployed in [^m]{1,20}milli/g);
    return m ? Number(m[m.length - 1].replace(/[^0-9]/g, '')) : -1;
  } catch (e) {
    return -1;
  }
}

const TUILE = /\/api\/v1\/(tableau-bord\/|activite-equipes\/)/;

/* une connexion par le vrai chemin, mesuree depuis le clic */
async function seConnecter(b) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  let t0 = 0;
  const fins = {}; const tuiles = []; const echecs = [];
  p.on('requestfinished', async (r) => {
    if (!t0) { return; }
    const u = r.url().replace(BASE, '').split('?')[0]; const t = Date.now() - t0;
    if (fins[u] === undefined) { fins[u] = t; }
    if (TUILE.test(u)) {
      const rep = await r.response().catch(() => null);
      tuiles.push({ u, t, s: rep ? rep.status() : 0 });
      if (!rep || rep.status() >= 400) { echecs.push(u + ' ' + (rep ? rep.status() : 'sans reponse')); return; }
      /* contre-verification de Codex : une carte rendue 200 mais en echec metier (success:false) est un echec */
      const corps = await rep.text().catch(() => '');
      let o = null; try { o = JSON.parse(corps); } catch (e) { o = null; }
      if (!o || o.success === false) { echecs.push(u + ' reponse en echec ' + corps.slice(0, 80)); }
    }
  });
  p.on('requestfailed', (r) => { if (t0 && TUILE.test(r.url())) { echecs.push(r.url().replace(BASE, '') + ' ' + r.failure().errorText); } });
  const tPage = Date.now();
  await p.goto(BASE + '/', { waitUntil: 'load', timeout: 300000 });
  await p.waitForSelector('#str_login', { timeout: 300000 });
  const pageConnexion = Date.now() - tPage;
  await p.fill('#str_login', LOGIN); await p.fill('#str_password', MDP);
  const reponseAuth = p.waitForResponse((r) => /\/api\/v1\/user\/auth$/.test(r.url()), { timeout: 300000 }).catch(() => null);
  t0 = Date.now();
  await p.click('#login');
  const authRep = await reponseAuth;
  /* corps lu tout de suite (la page part ensuite vers l'accueil) ; illisible : l'arrivee a l'accueil en tient lieu */
  const authCorps = authRep ? await authRep.text().catch(() => null) : null;
  await p.waitForURL('**/general/**', { timeout: 300000, waitUntil: 'commit' });
  const accueil = Date.now() - t0;
  await p.waitForFunction(() => { const n = window.Ext && Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 300000, polling: 20 });
  const menu = Date.now() - t0;
  const entrees = await p.evaluate(() => Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().childNodes
    .map((n) => n.get('text') + ':' + n.childNodes.length));
  await p.waitForLoadState('networkidle', { timeout: 300000 }).catch(() => {});
  const calme = Date.now() - t0;
  const finTuiles = tuiles.length ? Math.max(...tuiles.map((x) => x.t)) : -1;
  const lentes = tuiles.slice().sort((a, b2) => b2.t - a.t).slice(0, 4).map((x) => x.u.replace('/api/v1/', '') + ' ' + x.t);
  let authOk = false;
  try { authOk = JSON.parse(authCorps).success === true; } catch (e) { authOk = authCorps === null && !!authRep && authRep.status() === 200; }
  const m = { pageConnexion, authOk, auth: fins['/api/v1/user/auth'], accueil, scripts: fins['/api/v1/ecrans/scripts.js'],
    menu, menuRequete: fins['/api/v1/menu-navigation'], tuiles: finTuiles, nbTuiles: tuiles.length, calme, lentes };
  await ctx.close();
  return { m, erreurs, echecs, entrees, appels: [...new Set(tuiles.map((x) => x.u))].sort() };
}

(async () => {
  if (!WAR || !fs.existsSync(WAR)) { ok('War a deployer (E2E_WAR)', false, WAR); process.exit(1); }
  console.log('Serveur : ' + BASE + ', domaine ' + DOMAINE + ', war ' + WAR);
  console.log(heure() + ' undeploy : ' + (await asadmin(['--port', PORT_ADMIN, 'undeploy', 'prestige'])).sortie);
  /* politique JACC figee au redeploiement : retiree entre undeploy et deploy */
  fs.rmSync(path.join(DOSSIER_DOMAINE, 'generated', 'policy', 'prestige'), { recursive: true, force: true });
  const d = await asadmin(['--port', PORT_ADMIN, 'deploy', '--name', 'prestige', '--contextroot', 'prestige', WAR]);
  console.log(heure() + ' deploy : ' + d.sortie);
  if (d.code !== 0) { ok('Deploiement', false, d.sortie); process.exit(1); }
  const b = await chromium.launch({ headless: true });
  const mesures = [];
  try {
    for (let tour = 1; tour <= TOURS; tour++) {
      const { demarrage, relance } = await redemarrer();
      const premiere = await seConnecter(b);
      const seconde = await seConnecter(b);
      await relance;
      const deploiement = deploieEn();
      const ligne = { tour, demarrageMs: demarrage, deploieEnMs: deploiement, premiere: premiere.m, seconde: seconde.m, cartes: premiere.appels };
      mesures.push(ligne);
      console.log(JSON.stringify(ligne));
      const p = premiere.m;
      ok('Tour ' + tour + ' : identifiants acceptes dans leur plafond', p.authOk && p.auth >= 0 && p.auth <= PLAFOND_AUTH_MS,
        p.auth + ' ms, plafond ' + PLAFOND_AUTH_MS + ' ms');
      ok('Tour ' + tour + ' : menu rempli dans son plafond', p.menu <= PLAFOND_MENU_MS,
        p.menu + ' ms apres le clic, plafond ' + PLAFOND_MENU_MS + ' ms (a chaud : ' + seconde.m.menu + ' ms)');
      ok('Tour ' + tour + ' : tuiles du tableau de bord recues dans leur plafond', p.nbTuiles > 0 && p.tuiles <= PLAFOND_TUILES_MS,
        p.tuiles + ' ms apres le clic, ' + p.nbTuiles + ' lectures, plafond ' + PLAFOND_TUILES_MS + ' ms (a chaud : '
        + seconde.m.tuiles + ' ms) ; plus lentes : ' + p.lentes.join(', '));
      ok('Tour ' + tour + ' : aucune tuile en erreur', premiere.echecs.length === 0 && seconde.echecs.length === 0,
        JSON.stringify(premiere.echecs.concat(seconde.echecs).slice(0, 5)));
      ok('Tour ' + tour + ' : aucune erreur JavaScript', premiere.erreurs.length === 0 && seconde.erreurs.length === 0,
        JSON.stringify(premiere.erreurs.concat(seconde.erreurs).slice(0, 3)));
      ok('Tour ' + tour + ' : meme menu a froid et a chaud', premiere.entrees.length > 0
        && JSON.stringify(premiere.entrees) === JSON.stringify(seconde.entrees),
        premiere.entrees.length + ' menus a froid, ' + seconde.entrees.length + ' a chaud');
      ok('Tour ' + tour + ' : memes tuiles lues a froid et a chaud', JSON.stringify(premiere.appels) === JSON.stringify(seconde.appels),
        premiere.appels.length + ' / ' + seconde.appels.length + ' ' + JSON.stringify(premiere.appels.filter((x) => !seconde.appels.includes(x))
          .concat(seconde.appels.filter((x) => !premiere.appels.includes(x)))));
    }
  } catch (e) {
    ok('Le test va jusqu au bout', false, String(e && e.message).slice(0, 300));
  } finally {
    await b.close();
  }
  const echecs = res.filter((x) => !x.c).length;
  console.log((res.length - echecs) + '/' + res.length + ' controles respectes');
  process.exit(echecs ? 1 : 0);
})();
