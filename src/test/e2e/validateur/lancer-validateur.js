/* VALIDATEUR DE PRODUCTION : LES TROIS CAMPAGNES EN UNE COMMANDE (demande testRM_Prestige3 du 06/12).
 *
 *   node src/test/e2e/validateur/lancer-validateur.js
 *   (ou outils/validateur/lancer-validateur.ps1, qui pose les variables du poste)
 *
 * Deroule :
 *   1. verrou des tests d'ecran (VERROU, defaut D:/projet/p3/verrou-tests-ecran) : attend qu'il soit libre, le prend
 *      (dossier + fichier « qui »), le rend a la fin, meme en cas d'erreur ou d'interruption ;
 *   2. controle de l'environnement : Prestige repond a BASE, la base DB_TEST est celle du pool de Payara
 *      (PAYARA_DOMAINE), version Flyway de la base = derniere migration du depot ;
 *   3. tests unitaires Java du catalogue (un seul appel Maven, JDK 11), resultats lus dans les rapports surefire ;
 *   4. tests node du catalogue, UN PAR UN (jamais deux en meme temps), le module « sens des mouvements » en dernier :
 *      il juge toute l'activite creee depuis le debut de la campagne (VALIDATEUR_DEBUT) ;
 *   5. cahier de recette et tableau de bord (rapports.js) dans SORTIE (defaut docs/validateur/<date>).
 *
 * Variables : BASE, DB_TEST, E2E_BASE_LIBRE, E2E_LOGIN, NODE_PATH, PLAYWRIGHT_BROWSERS_PATH, PAYARA_DOMAINE,
 *   JAVA_HOME_BUILD (JDK 11 du build), SEULEMENT=module1,module2 (modules a jouer), SAUTER_JAVA=1, SAUTER_E2E=1,
 *   REPRISE=1 (ne rejoue pas un test deja passe dans resultats.json de SORTIE), JOURNAUX (dossier des sorties
 *   completes des tests, hors depot : elles peuvent montrer des donnees de la base).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const { MODULES } = require('./catalogue');

const RACINE = path.resolve(__dirname, '../../../..');
const E2E = path.join(RACINE, 'src/test/e2e');
const AUJ = new Date().toISOString().slice(0, 10);
const SORTIE = process.env.SORTIE || path.join(RACINE, 'docs/validateur', AUJ);
const JOURNAUX = process.env.JOURNAUX || path.join('D:/projet/p3/validateur-journaux', AUJ);
const VERROU = process.env.VERROU || 'D:/projet/p3/verrou-tests-ecran';
const SEULEMENT = (process.env.SEULEMENT || '').split(',').filter(Boolean);
fs.mkdirSync(SORTIE, { recursive: true });
fs.mkdirSync(JOURNAUX, { recursive: true });
const FICHIER = path.join(SORTIE, 'resultats.json');
const R = process.env.REPRISE === '1' && fs.existsSync(FICHIER) ? JSON.parse(fs.readFileSync(FICHIER, 'utf8'))
  : { debut: null, environnement: {}, java: {}, e2e: {} };
const sauver = () => fs.writeFileSync(FICHIER, JSON.stringify(R, null, 1));
const log = (m) => console.log(new Date().toTimeString().slice(0, 8) + '  ' + m);

/* ---------- 1. verrou ---------- */
let verrouPris = false;
function rendreVerrou() {
  if (!verrouPris) { return; }
  try { fs.rmSync(VERROU, { recursive: true, force: true }); } catch (e) { /* deja rendu */ }
  verrouPris = false;
  log('verrou rendu');
}
process.on('exit', rendreVerrou);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) { process.on(s, () => { rendreVerrou(); process.exit(130); }); }
function prendreVerrou() {
  for (let i = 0; ; i++) {
    try {
      fs.mkdirSync(VERROU);
      fs.writeFileSync(path.join(VERROU, 'qui'), 'validateur de production, ' + os.hostname() + ', pid ' + process.pid + ', ' + new Date().toISOString() + '\n');
      verrouPris = true;
      log('verrou pris : ' + VERROU);
      return;
    } catch (e) {
      if (e.code !== 'EEXIST') { throw e; }
      if (i % 10 === 0) {
        let qui = '?';
        try { qui = fs.readFileSync(path.join(VERROU, 'qui'), 'utf8').trim(); } catch (x) { /* illisible */ }
        log('verrou occupe (' + qui + '), attente...');
      }
      spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},30000)']);
    }
  }
}

/* ---------- 2. environnement ---------- */
const ENV_E2E = require('../outils/poste');
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
function controlerEnvironnement() {
  const env = { base: ENV_E2E.BASE, url: process.env.BASE || 'http://localhost:8080/prestige', poste: os.hostname() };
  const code = spawnSync('curl', ['-s', '-o', os.devNull, '-w', '%{http_code}', env.url + '/security/index.jsp?content=panelInfos.jsp&lng=fr'], { encoding: 'utf8' }).stdout;
  env.httpConnexion = code;
  env.flywayBase = q('SELECT version FROM flyway_schema_history WHERE success = 1 ORDER BY installed_rank DESC LIMIT 1');
  const migrations = fs.readdirSync(path.join(RACINE, 'src/main/resources/db/migration')).map((f) => (f.match(/^V([\d.]+)__/) || [])[1]).filter(Boolean)
    .sort((a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) { return (x[i] || 0) - (y[i] || 0); } } return 0; });
  env.flywayDepot = migrations[migrations.length - 1];
  if (process.env.PAYARA_DOMAINE) {
    const xml = fs.readFileSync(path.join(process.env.PAYARA_DOMAINE, 'config/domain.xml'), 'utf8');
    env.basePayara = (xml.match(/name="databaseName" value="([^"]+)"/) || [])[1];
  }
  try { env.commit = execFileSync('git', ['-C', RACINE, 'log', '-1', '--format=%h %s'], { encoding: 'utf8' }).trim(); } catch (e) { env.commit = '?'; }
  try { env.branche = execFileSync('git', ['-C', RACINE, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (e) { env.branche = '?'; }
  env.ok = code !== '000' && code !== '404' && env.flywayBase === env.flywayDepot && (!env.basePayara || env.basePayara === env.base);
  return env;
}

/* ---------- 3. tests Java ---------- */
function lancerJava() {
  const classes = [...new Set(MODULES.filter((m) => !SEULEMENT.length || SEULEMENT.includes(m.id)).flatMap((m) => m.java))];
  if (!classes.length) { return; }
  log('tests unitaires Java : ' + classes.length + ' classes');
  const env = Object.assign({}, process.env);
  if (process.env.JAVA_HOME_BUILD) { env.JAVA_HOME = process.env.JAVA_HOME_BUILD; }
  const rapports = path.join(RACINE, 'target/surefire-reports');
  fs.rmSync(rapports, { recursive: true, force: true });
  const t0 = Date.now();
  const r = spawnSync(process.platform === 'win32' ? 'mvn.cmd' : 'mvn', ['-o', '-q', 'test', '-Dtest=' + classes.join(','), '-DfailIfNoTests=false',
    '-Dsurefire.failIfNoSpecifiedTests=false'], { cwd: RACINE, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 3600000, shell: process.platform === 'win32' });
  fs.writeFileSync(path.join(JOURNAUX, 'java.log'), (r.stdout || '') + (r.stderr || ''));
  /* le build reformate quelques fichiers : on les remet tels qu'au depot (aucun changement de code par le validateur) */
  try { execFileSync('git', ['-C', RACINE, 'restore', 'src/main/java/rest/ProduitRessource.java', 'src/main/java/rest/service/dto/EtatControlBon.java',
    'src/main/java/rest/service/impl/RetourEtats.java', 'src/test/java/rest/service/impl/RetourEtatsCoherenceTest.java']); } catch (e) { /* rien a remettre */ }
  for (const c of classes) {
    const f = fs.existsSync(rapports) ? fs.readdirSync(rapports).find((x) => new RegExp('^TEST-(.+\\.)?' + c + '\\.xml$').test(x)) : null;
    if (!f) { R.java[c] = { ok: false, bilan: 'non joue (classe introuvable ou compilation en echec, code Maven ' + r.status + ')', echecs: [] }; continue; }
    const x = fs.readFileSync(path.join(rapports, f), 'utf8');
    const a = (n) => Number((x.match(new RegExp('<testsuite[^>]*\\s' + n + '="(\\d+)"')) || [])[1] || 0);
    const tests = a('tests'), echecs = a('failures') + a('errors'), sautes = a('skipped');
    const details = [...x.matchAll(/<testcase[^>]*name="([^"]+)"[^>]*>\s*<(failure|error)[^>]*message="([^"]*)"/g)].map((m) => m[1] + ' : ' + m[3].slice(0, 300));
    R.java[c] = { ok: echecs === 0 && tests > 0, bilan: (tests - echecs - sautes) + '/' + tests + (sautes ? ' (' + sautes + ' sautes)' : ''), echecs: details };
  }
  R.javaSecondes = Math.round((Date.now() - t0) / 1000);
  sauver();
  const ko = Object.values(R.java).filter((x) => !x.ok).length;
  log('tests unitaires Java : ' + (classes.length - ko) + '/' + classes.length + ' classes vertes en ' + R.javaSecondes + ' s');
}

/* ---------- 4. tests node, un par un ---------- */
const cle = (t) => t.fichier + (Object.keys(t.env).length ? ' ' + Object.entries(t.env).map(([k, v]) => k + '=' + v).join(' ') : '');
function lancerTest(t) {
  const k = cle(t);
  if (process.env.REPRISE === '1' && R.e2e[k] && R.e2e[k].ok) { log('deja passe : ' + k); return; }
  const env = Object.assign({}, process.env, t.env, { VALIDATEUR_DEBUT: R.debut, E2E_CAPTURES: process.env.E2E_CAPTURES || '0' });
  delete env.SORTIE;
  const t0 = Date.now();
  log('lance ' + k);
  const r = spawnSync(process.execPath, [path.join(E2E, t.fichier)], { cwd: RACINE, env, encoding: 'utf8', timeout: 2700000, maxBuffer: 128 * 1024 * 1024 });
  const sortie = (r.stdout || '') + (r.stderr || '');
  const journal = path.join(JOURNAUX, k.replace(/[\\/ =]/g, '_') + '.log');
  fs.writeFileSync(journal, sortie);
  const lignes = sortie.split(/\r?\n/);
  const bilans = sortie.match(/^[\s=]*\d+\/\d+\b.*$/gm) || [];
  const bilan = bilans.length ? bilans[bilans.length - 1].replace(/=+/g, '').trim() : null;
  const n = bilan ? bilan.match(/(\d+)\/(\d+)/) : null;
  const cas = lignes.filter((l) => /^(PASS|FAIL|OK|KO|ECHEC)\b/.test(l)).map((l) => ({ ok: /^(PASS|OK)\b/.test(l), texte: l.replace(/^(PASS|FAIL|OK|KO|ECHEC)\s*[:-]?\s*/, '').slice(0, 1500) }));
  const echecs = cas.filter((c) => !c.ok);
  const erreur = r.error ? 'interrompu : ' + r.error.code : (!bilan && r.status !== 0 ? (lignes.filter((l) => /Error|erreur/i.test(l)).slice(0, 3).join(' | ').slice(0, 600) || 'code ' + r.status) : null);
  R.e2e[k] = { fichier: t.fichier, env: t.env, ok: r.status === 0 && echecs.length === 0 && (!n || n[1] === n[2]) && !r.error,
    interrompu: !bilan && !cas.length, bilan: bilan || (r.error ? 'interrompu : ' + r.error.code : 'pas de bilan (code ' + r.status + ')'),
    code: r.status, cas, erreur, secondes: Math.round((Date.now() - t0) / 1000), date: new Date().toISOString(), journal };
  sauver();
  log((R.e2e[k].ok ? 'PASS ' : 'FAIL ') + k + '  [' + R.e2e[k].bilan + ', ' + R.e2e[k].secondes + ' s]' + (echecs.length ? '  ' + echecs.slice(0, 2).map((c) => c.texte.slice(0, 160)).join(' | ') : ''));
}

/* ---------- deroule ---------- */
(async () => {
  prendreVerrou();
  try {
    R.environnement = controlerEnvironnement();
    log('environnement : ' + JSON.stringify(R.environnement));
    if (!R.environnement.ok && process.env.FORCER !== '1') {
      R.arret = 'environnement non conforme (Prestige ne repond pas, base differente de celle de Payara, ou version Flyway differente du depot)';
      sauver();
      log('ARRET : ' + R.arret);
      return;
    }
    if (!R.debut) { R.debut = q('SELECT NOW() - INTERVAL 1 SECOND'); }
    R.version = R.environnement.commit;
    sauver();
    if (process.env.SAUTER_JAVA !== '1') { lancerJava(); }
    if (process.env.SAUTER_E2E !== '1') {
      const choisis = MODULES.filter((m) => !SEULEMENT.length || SEULEMENT.includes(m.id));
      const ordre = choisis.filter((m) => m.id !== 'sens-mouvements').concat(choisis.filter((m) => m.id === 'sens-mouvements'));
      for (const m of ordre) { for (const t of m.e2e) { lancerTest(t); } }
    }
    R.fin = new Date().toISOString();
    sauver();
  } finally {
    rendreVerrou();
  }
  const r = spawnSync(process.execPath, [path.join(__dirname, 'rapports.js'), SORTIE], { encoding: 'utf8', stdio: 'inherit' });
  process.exit(r.status || 0);
})();
