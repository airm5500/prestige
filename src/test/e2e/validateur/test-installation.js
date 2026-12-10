/* VALIDATEUR DE PRODUCTION : INSTALLATION DU DOMAINE PAYARA VISE (constats de Moaye et Capitale, 07 et 08/12).
 *
 * Controle, EN LECTURE SEULE, le domaine PAYARA_DOMAINE (regles dans installation.js, verifiees par
 * test-installation-regles.js) :
 *   - fils HTTP de l'ecouteur de l'application (32 au plus attendus ; 5 = reglage d'origine, Moaye) ;
 *   - pool JDBC de l'application : taille, attente, verification des connexions, delais de connexion et de lecture,
 *     aucun essai pendant la requete ;
 *   - memoire Java dans domain.xml et dans le processus en marche ;
 *   - Java du processus en marche (17 exige si keystore.jks ou cacerts.jks est en PKCS12) ;
 *   - aucun reglage en attente de redemarrage (API d'administration du domaine, lecture) ;
 *   - toutes les migrations Flyway du depot passees sur la base du pool, aucune en echec.
 * Sources lues : domain.xml (jamais affiche ; les proprietes « password » / « user » du pool ne sont pas extraites),
 * les deux premiers octets des magasins de cles, la ligne de commande du processus Java (seul -Xmx en est garde),
 * « java -version », l'historique Flyway de la base. Rien n'est ecrit. D:\CONF\LABOREX\CONF n'est pas ouvert.
 *
 * NIVEAU=critique (defaut) : seuls les controles critiques comptent (le module devient rouge) ; les conseils sont
 * affiches en INFO. NIVEAU=conseils : seuls les conseils comptent (module orange).
 *
 * Variables : PAYARA_DOMAINE (dossier du domaine, obligatoire), MARIADB_OPTIONS (outils/poste.js), NIVEAU.
 *   node src/test/e2e/validateur/test-installation.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { execFileSync, spawnSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { lireDomaine, juger, versionJava, formatMagasin, compareVersions, instanceRoot, xmxDeLigne, lireRedemarrage } = require('./installation');

const RACINE = path.resolve(__dirname, '../../../..');
const NIVEAU = process.env.NIVEAU === 'conseils' ? 'conseils' : 'critique';
const DOMAINE = process.env.PAYARA_DOMAINE;
if (!DOMAINE) { console.log('PAYARA_DOMAINE absent : domaine a controler inconnu'); process.exit(2); }

/* processus Java dont -Dcom.sun.aas.instanceRoot est ce domaine (nom exact : domain1 n'est pas domain11) */
function processus() {
  const ps = 'Get-CimInstance Win32_Process -Filter "Name=\'java.exe\'" | ForEach-Object { $_.ProcessId.ToString() + [char]9 + $_.ExecutablePath + [char]9 + $_.CommandLine }';
  const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const cible = path.resolve(DOMAINE).toLowerCase().replace(/\\/g, '/');
  for (const l of (r.stdout || '').split(/\r?\n/).filter(Boolean)) {
    const [pid, exe, cmd] = l.split('\t');
    const racine = instanceRoot(cmd);
    if (!racine || path.resolve(racine).toLowerCase().replace(/\\/g, '/') !== cible) { continue; }
    /* seul -Xmx est garde de la ligne de commande (elle peut porter d'autres options du poste) */
    const v = spawnSync(exe, ['-version'], { encoding: 'utf8' });
    return { trouve: true, pid, executable: exe, xmxMo: xmxDeLigne(cmd), java: versionJava((v.stderr || '') + (v.stdout || '')) };
  }
  return { trouve: false };
}

function magasins() {
  const r = {};
  for (const f of ['keystore.jks', 'cacerts.jks']) {
    const p = path.join(DOMAINE, 'config', f);
    if (!fs.existsSync(p)) { r[f] = 'absent'; continue; }
    /* illisible : format inconnu, juge comme un PKCS12 possible (retour Codex du 10/12, point 5) */
    try { const fd = fs.openSync(p, 'r'); const b = Buffer.alloc(2); const n = fs.readSync(fd, b, 0, 2, 0); fs.closeSync(fd); r[f] = formatMagasin(b.subarray(0, n)); } catch (e) { r[f] = 'illisible'; }
  }
  return r;
}

/* API d'administration du domaine, en lecture : reglages poses mais non appliques */
function redemarrageRequis(port) {
  if (!port || !/^\d+$/.test(port)) { return Promise.resolve(null); }
  return new Promise((ok) => {
    const req = http.get({ host: 'localhost', port: Number(port), path: '/management/domain/_get-restart-required.json', headers: { Accept: 'application/json' }, timeout: 15000 }, (res) => {
      let s = ''; res.on('data', (d) => { s += d; });
      res.on('end', () => ok(lireRedemarrage(res.statusCode, s)));
    });
    req.on('timeout', () => { req.destroy(); ok(null); });
    req.on('error', () => ok(null));
  });
}

function flyway(pool) {
  if (!pool || !pool.base) { return null; }
  const depot = fs.readdirSync(path.join(RACINE, 'src/main/resources/db/migration')).map((f) => (f.match(/^V([\d.]+)__/) || [])[1]).filter(Boolean).sort(compareVersions);
  const hote = pool.serveur ? ['--protocol=TCP', '-h', pool.serveur] : [];
  const port = pool.port && /^\d+$/.test(pool.port) ? ['-P', pool.port] : [];
  try {
    const lignes = execFileSync('mariadb', [...ENV_E2E.MARIADB, ...hote, ...port, pool.base, '-sN', '-e',
      'SELECT version, success FROM flyway_schema_history WHERE version IS NOT NULL'], { encoding: 'utf8' }).replace(/\r/g, '').trim().split('\n').filter(Boolean).map((l) => l.split('\t'));
    const passees = lignes.filter((l) => l[1] === '1').map((l) => l[0]);
    return { base: pool.base, depot, appliquees: passees, echouees: lignes.filter((l) => l[1] !== '1' && !passees.includes(l[0])).map((l) => l[0]) };
  } catch (e) { return null; }
}

(async () => {
  let xml = '';
  try { xml = fs.readFileSync(path.join(DOMAINE, 'config/domain.xml'), 'utf8'); } catch (e) { /* juge plus bas */ }
  /* ecouteur de l'URL jouee (BASE) et ressource JNDI de l'application (persistence.xml) (retour Codex du 10/12, point 2) */
  const portUrl = (() => { try { const u = new URL(process.env.BASE || ''); return u.port || (u.protocol === 'https:' ? '443' : '80'); } catch (e) { return null; } })();
  let jndi = null;
  try { jndi = (fs.readFileSync(path.join(RACINE, 'src/main/resources/META-INF/persistence.xml'), 'utf8').match(/<jta-data-source>([^<]+)</) || [])[1]; } catch (e) { /* defaut */ }
  const domaine = lireDomaine(xml, { port: portUrl, jndi });
  const etat = { domaine, processus: processus(), magasins: magasins(), redemarrageRequis: await redemarrageRequis(domaine.portAdmin),
    memoirePosteMo: Math.round(os.totalmem() / 1048576), flyway: flyway(domaine.pool) };
  console.log('Domaine ' + path.basename(DOMAINE) + ' (config ' + domaine.config + ', ecouteur ' + domaine.ecouteur + ' port ' + domaine.portHttp
    + ', administration ' + domaine.portAdmin + ', ressource ' + domaine.jndi + '), niveau juge : ' + NIVEAU);
  const res = [];
  if (NIVEAU === 'critique' && portUrl) {
    res.push(domaine.portHttp === portUrl);
    console.log((domaine.portHttp === portUrl ? 'PASS' : 'FAIL') + '  L\'URL jouee (port ' + portUrl + ') est servie par ce domaine  [ecouteur ' + domaine.ecouteur + ', port ' + domaine.portHttp + ']');
  }
  for (const x of juger(etat)) {
    const compte = NIVEAU === 'critique' ? x.critique : !x.critique;
    const etiquette = compte ? (x.ok ? 'PASS' : 'FAIL') : 'INFO';
    if (compte) { res.push(x.ok); }
    console.log(etiquette + '  ' + (x.critique ? '' : '(conseil) ') + x.nom + (x.detail ? '  [' + x.detail + ']' : '') + (etiquette === 'INFO' ? (x.ok ? ' : bon' : ' : A REGLER') : ''));
  }
  const ko = res.filter((x) => !x).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
