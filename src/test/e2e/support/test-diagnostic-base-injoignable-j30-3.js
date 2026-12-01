/* J30-3 (journaux de la capitale du 30/11) : DIAGNOSTICS TROMPEURS quand la base ne repond plus.
 *
 * A la capitale, chaque echec de connexion (« Unable to acquire JDBC Connection ») etait lu comme une saturation :
 * l'arret du serveur etait classe « Connexions a la base saturees » avec le conseil « Agrandir le pool », et la mesure du
 * pool conseillait max-pool-size alors que le pool etait vide. Pendant la panne, la mesure du pool du Centre de support
 * rendait 500 (les parametres se lisent par le pool en panne).
 *
 * Vrai chemin, sur le domaine d'essai (jamais domain1) : le pool laborex_pool est pointe sur un port ferme (asadmin),
 * Prestige est sollicite pendant la panne, le pool est remis, puis le processus Java est arrete de force (taskkill) et
 * le domaine redemarre (asadmin start-domain).
 *  1. pendant la panne : la mesure du pool (Centre de support) repond, donne l'echec et sa cause, sans parler de pool
 *     plein. Changer le port d'un pool en marche fait perdre son mot de passe a Payara (« No password credential
 *     found ») : c'est le cas de CAISSE3 le 30/11, reproduit ; si Payara garde le mot de passe, la cause est la
 *     connexion refusee sur le port ferme ;
 *  2. au redemarrage : la session tuee est close « BRUTAL » avec la cause lue dans le journal (POOL_SANS_MOT_DE_PASSE
 *     ou BASE_INJOIGNABLE), jamais BASE_SATUREE ; une seule alerte, au meme libelle ;
 *  3. ecran CENTRE DE SUPPORT > Stabilite du serveur (clics du menu) : « Dernier arret brutal » et la ligne de l'onglet
 *     « Arrets » donnent le meme libelle et le meme conseil que la base ; aucun « satur » ni « Agrandir » ;
 *  4. bilan : exactement une session close, une nouvelle session en marche, une alerte ; le test les retire ensuite.
 * Lancement seul (modifie le pool et redemarre le domaine d'essai) :
 *   node src/test/e2e/support/test-diagnostic-base-injoignable-j30-3.js
 * Le parametre SUPPORT_SERVER_LOG_PATH (commun a la base) designe le dossier des journaux de domain1 : il est pointe sur
 * celui du domaine d'essai le temps du test, puis remis.
 * Variables : PAYARA_DOMAINE (dossier du domaine d'essai), ASADMIN_PORT (defaut 10048), DB_TEST, BASE.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('./privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-e', s], { encoding: 'utf8' });

const DOMAINE = process.env.PAYARA_DOMAINE || '';
const NOM = path.basename(DOMAINE);
if (!DOMAINE || NOM === 'domain1') {
  console.log('FAIL  Domaine d\'essai requis (PAYARA_DOMAINE), jamais domain1 : ' + DOMAINE);
  process.exit(1);
}
const ASADMIN = path.join(DOMAINE, '..', '..', '..', 'bin', 'asadmin.bat');
const PORT_ADMIN = process.env.ASADMIN_PORT || '10048';
const asadmin = (...args) => execFileSync('cmd', ['/c', ASADMIN, ...args], { encoding: 'utf8', timeout: 600000 });
const CLE_PORT = 'resources.jdbc-connection-pool.laborex_pool.property.portNumber';
const portActuel = () => (asadmin('--port', PORT_ADMIN, 'get', CLE_PORT).match(/portNumber=(\d+)/) || [])[1];
const pointerPool = (port) => { asadmin('--port', PORT_ADMIN, 'set', CLE_PORT + '=' + port); asadmin('--port', PORT_ADMIN, 'flush-connection-pool', 'laborex_pool'); };
const TEMOIN_DIR = process.env.WATCHDOG_DIR || 'D:/prestige/support/watchdog';
const TEMOIN = path.join(TEMOIN_DIR, 'heartbeat-' + NOM.replace(/[^A-Za-z0-9_-]/g, '_') + '.flag');
const URL_BASE = (process.env.BASE || '').replace(/\/$/, '');
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN_SUPPORT, 'P_SM_SUPPORT_SERVEUR');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const attendreApplication = async () => {
  const fin = Date.now() + 600000;
  while (Date.now() < fin) {
    try { if ((await fetch(URL_BASE + '/security/index.html')).ok) { return true; } } catch (e) { /* pas encore demarre */ }
    await pause(3000);
  }
  return false;
};
const attendreTemoin = async (avant) => {
  const fin = Date.now() + 120000;
  while (Date.now() < fin) {
    if (fs.existsSync(TEMOIN) && fs.statSync(TEMOIN).mtimeMs > avant) { return true; }
    await pause(2000);
  }
  return false;
};
const idsAlertes = () => q("SELECT id FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:crash-%'").split(/\r?\n/).filter(Boolean);
const pidDomaine = () => {
  const sortie = execFileSync('powershell', ['-NoProfile', '-Command',
    "Get-CimInstance Win32_Process -Filter \"Name='java.exe'\" | ForEach-Object { if ($_.CommandLine -match 'domains[\\/]" + NOM + "[\\/ \"]') { $_.ProcessId } }"],
  { encoding: 'utf8' }).trim().split(/\s+/).filter(Boolean);
  if (sortie.length !== 1) { throw new Error('Processus du domaine ' + NOM + ' introuvable ou ambigu : ' + sortie.join(',')); }
  return sortie[0];
};
const sessionDe = (pid) => q('SELECT IFNULL(MAX(id), 0) FROM t_serveur_vie WHERE pid = ' + pid + " AND arret = 'EN_COURS'");

async function connecter(b) {
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
  const erreurs = [];
  p.on('dialog', (d) => d.dismiss().catch(() => {}));
  p.on('pageerror', (e) => erreurs.push(String(e.message)));
  await p.goto(URL_BASE + '/security/index.html', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 60000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  return { p, erreurs };
}

(async () => {
  droit.remettre();
  droit.accorder();
  const portOrigine = portActuel();
  const cheminLogs = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SUPPORT_SERVER_LOG_PATH'");
  /* le client mariadb double les antislashs en sortie -sN : on relit la valeur telle qu'elle est en base */
  const valeurSql = (v) => "'" + v.replace(/'/g, "''") + "'";
  const creees = new Set();
  let session = 0;
  let b = null;
  try {
    ok('Précondition : port du pool lu', !!portOrigine, portOrigine);
    b = await ENV_E2E.lancer(chromium);
    const s1 = await connecter(b);
    const mesure = () => s1.p.evaluate(async () => { const r = await fetch('../api/v1/support/diagnostic/pool'); const t = await r.text();
      let j = null; try { j = JSON.parse(t); } catch (e) { /* texte brut */ } return { http: r.status, data: j && j.data, brut: j ? '' : t.slice(0, 200) }; });
    const temoin = await mesure();
    ok('1. Témoin : mesure du pool, connexion obtenue sans échec', temoin.http === 200 && temoin.data && temoin.data.tempsObtentionMs >= 0 && !temoin.data.echecObtention,
      temoin.http + ' ' + JSON.stringify(temoin.data || temoin.brut).slice(0, 200));

    const pid = pidDomaine();
    session = Number(sessionDe(pid));
    const deja = new Set(idsAlertes());
    const maxAvant = Number(q('SELECT MAX(id) FROM t_serveur_vie'));
    ok('Précondition : session en marche du domaine d\'essai', session > 0, session);

    /* ---- 1. panne : pool pointe sur un port ferme ---- */
    pointerPool(3399);
    const panne = await mesure();
    const echec = String((panne.data && panne.data.echecObtention) || '');
    ok('1. Panne : la mesure du pool répond (et non 500)', panne.http === 200, panne.http + ' ' + panne.brut);
    const motDePassePerdu = /No password credential found/.test(echec);
    ok('1. Panne : l\'échec et sa cause sont donnés (mot de passe perdu par le pool, ou connexion refusée)',
      motDePassePerdu || /Connection refused|Socket fail to connect|Could not connect|Communications link failure/.test(echec), echec.slice(0, 300));
    console.log('      cause de la panne : ' + (motDePassePerdu ? 'mot de passe perdu par le pool (cas de CAISSE3)' : 'connexion refusée'));
    ok('1. Panne : rien ne parle de pool plein', !/max-pool-size/.test(JSON.stringify(panne.data || {})), echec.slice(0, 120));
    /* un ecran de l'application pendant la panne : Hibernate journalise « Unable to acquire JDBC Connection » */
    const compte = await s1.p.evaluate(async () => (await fetch('../api/v1/user/account')).status);
    ok('1. Panne : le compte répond « base injoignable » (503)', compte === 503, compte);
    await pause(65000); /* un battement du temoin pendant la panne : l'extrait du journal la contient */
    pointerPool(portOrigine);
    await s1.p.context().close();
    /* le watchdog du domaine d'essai lit ses propres journaux au redemarrage (le parametre est lu au demarrage) */
    exec("UPDATE t_parameters SET str_VALUE = " + valeurSql(path.join(DOMAINE, 'logs').replace(/\//g, '\\').replace(/\\/g, '\\\\')) + " WHERE str_KEY = 'SUPPORT_SERVER_LOG_PATH'");

    /* ---- 2. arret force puis redemarrage ---- */
    execFileSync('taskkill', ['/F', '/PID', pid], { encoding: 'utf8' });
    await pause(3000);
    const t0 = Date.now();
    asadmin('start-domain', NOM);
    const pret = await attendreApplication();
    const temoinReecrit = await attendreTemoin(t0);
    await pause(3000);
    ok('2. Prestige redémarré après l\'arrêt forcé', pret && temoinReecrit, pret + ' ' + temoinReecrit);
    const close = q("SELECT CONCAT_WS('|', arret, IFNULL(cause_code, ''), IFNULL(cause_libelle, ''), IFNULL(cause_explication, ''), IFNULL(cause_conseil, '')) FROM t_serveur_vie WHERE id = " + session).split('|');
    const attendue = motDePassePerdu ? 'POOL_SANS_MOT_DE_PASSE' : 'BASE_INJOIGNABLE';
    ok('2. Session close « BRUTAL », cause ' + attendue + ' (celle du journal, et non BASE_SATUREE)', close[0] === 'BRUTAL' && close[1] === attendue, close.slice(0, 3).join(' | '));
    ok('2. Explication et conseil conformes à la cause, ni « satur » ni « Agrandir »', (motDePassePerdu
      ? /No password credential found/.test(close[3]) && /Redémarrer le serveur/.test(close[4])
      : /Unable to acquire JDBC Connection/.test(close[3]) && /MariaDB/.test(close[4])) && !/satur|Agrandir/i.test(close[3] + close[4]), close.slice(3).join(' | '));
    const nouvelles = idsAlertes().filter((id) => !deja.has(id));
    nouvelles.forEach((id) => creees.add(id));
    const alerte = nouvelles.length ? q("SELECT CONCAT_WS('|', niveau, message_court) FROM t_application_event WHERE id = '" + nouvelles[0] + "'").split('|') : [];
    ok('2. Une seule alerte, au niveau de la cause et au même libellé que la session', nouvelles.length === 1 && alerte[0] === (motDePassePerdu ? 'WARN' : 'ERROR')
      && alerte[1].includes(close[2]) && !/satur/i.test(alerte[1]),
      nouvelles.length + ' ' + alerte.join(' | '));

    /* ---- 3. ecran Stabilite du serveur, par le menu ---- */
    const s2 = await connecter(b);
    const p = s2.p;
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Stabilité du serveur');
    await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('supportserveur #cause')[0]; return c && /Dernier arrêt brutal/.test(c.getEl().dom.textContent); }, null, { timeout: 60000 });
    const cause = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #cause')[0].getEl().dom.textContent);
    ok('3. Écran : « Dernier arrêt brutal » = base (libellé, conseil)', cause.includes(close[2]) && cause.includes(close[4]) && !/satur|Agrandir/i.test(cause), cause.slice(0, 300));
    await p.click('.supportserveur .x-tab:has-text("Arrêts")');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur #arrets')[0].getStore().getCount() > 1, null, { timeout: 30000 });
    const ligne = await p.evaluate((id) => { const r = Ext.ComponentQuery.query('supportserveur #arrets')[0].getStore().findRecord('id', id, 0, false, false, true);
      return r ? [r.get('arret'), r.get('cause'), r.get('conseil')].join('|') : ''; }, session);
    ok('3. Onglet « Arrêts » : la session tuée, même cause et même conseil qu\'en base', ligne === ['BRUTAL', close[2], close[4]].join('|'), ligne);
    ok('3. Aucune erreur JavaScript', s2.erreurs.length === 0, s2.erreurs.join(' | '));

    /* ---- 4. bilan ---- */
    const sessionsCreees = Number(q('SELECT COUNT(*) FROM t_serveur_vie WHERE id > ' + maxAvant));
    const enMarche = q("SELECT COUNT(*) FROM t_serveur_vie WHERE id > " + maxAvant + " AND arret = 'EN_COURS' AND pid = " + pidDomaine());
    ok('4. Bilan : une nouvelle session (en marche), une session close, une alerte', sessionsCreees === 1 && enMarche === '1' && close[0] === 'BRUTAL' && creees.size === 1,
      `sessions +${sessionsCreees}, en marche ${enMarche}, alertes +${creees.size}`);
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    try { if (portOrigine && portActuel() !== portOrigine) { pointerPool(portOrigine); } } catch (e) { console.log('remise du port : ' + e.message); }
    exec("UPDATE t_parameters SET str_VALUE = " + valeurSql(cheminLogs) + " WHERE str_KEY = 'SUPPORT_SERVER_LOG_PATH'");
    if (b) { await b.close().catch(() => {}); }
    if (session) { q('DELETE FROM t_serveur_vie WHERE id = ' + session + " AND arret <> 'EN_COURS'"); }
    for (const id of creees) {
      const ref = q("SELECT IFNULL(log_ref, '') FROM t_application_event WHERE id = '" + id + "'").replace(/\\\\/g, '\\');
      q("DELETE FROM t_application_event_occurrence WHERE event_id = '" + id + "'; DELETE FROM t_application_event WHERE id = '" + id + "'");
      if (ref && fs.existsSync(ref)) { fs.unlinkSync(ref); }
    }
    droit.reprendre();
    ok('Nettoyage : session close et alerte du test retirées, pool remis', idsAlertes().every((id) => !creees.has(id))
      && (!session || q('SELECT COUNT(*) FROM t_serveur_vie WHERE id = ' + session) === '0') && portActuel() === portOrigine
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SUPPORT_SERVER_LOG_PATH'") === cheminLogs, [...creees].join(', ') + ' / ' + cheminLogs);
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
