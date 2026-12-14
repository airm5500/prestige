/* VALIDATEUR DE PRODUCTION : LES TROIS CAMPAGNES EN UNE COMMANDE (demande testRM_Prestige3 du 06/12).
 *
 *   node src/test/e2e/validateur/lancer-validateur.js
 *   (ou outils/validateur/lancer-validateur.ps1, qui pose les variables du poste)
 *
 * Deroule :
 *   1. verrous des tests d'ecran, pris et rendus test par test (dossier + fichier « qui ») : verrou du domaine
 *      (VERROU-<domaine>) pour un test ordinaire, verrou global (VERROU, defaut D:/projet/p3/verrou-tests-ecran) pour
 *      une mesure de temps ; un echec obtenu pendant que d'autres domaines testaient se rejoue seul ;
 *   2. controle de l'environnement : Prestige repond a BASE, la base DB_TEST est celle du pool de Payara
 *      (PAYARA_DOMAINE), toutes les migrations Flyway du depot passees sur la base (meme appliquees hors ordre) ;
 *   3. tests unitaires Java du catalogue (un seul appel Maven, JDK 11), resultats lus dans les rapports surefire ;
 *   4. tests node du catalogue, UN PAR UN (jamais deux en meme temps), le module « sens des mouvements » en dernier :
 *      il juge toute l'activite creee depuis le debut de la campagne (VALIDATEUR_DEBUT) ;
 *   5. cahier de recette et tableau de bord (rapports.js) dans SORTIE (defaut docs/validateur/<date>).
 *
 * Deux niveaux (retours du 14/12) :
 *   MODE=complet (defaut, la nuit, environ 3 h 30) : tout le catalogue ;
 *   MODE=rapide (livraison urgente, environ 45 min) : tests unitaires Java, tests d'ecran critiques et balayage
 *     d'ergonomie (liste RAPIDE de catalogue.js, chaque choix justifie) ; sortie par defaut docs/validateur/<date>-rapide,
 *     et le mode est ecrit dans resultats.json et en tete du tableau de bord.
 * Variables : MODE, BASE, DB_TEST, E2E_BASE_LIBRE, E2E_LOGIN, NODE_PATH, PLAYWRIGHT_BROWSERS_PATH, PAYARA_DOMAINE,
 *   JAVA_HOME_BUILD (JDK 11 du build), SEULEMENT=module1,module2 (modules a jouer), SAUTER_JAVA=1, SAUTER_E2E=1,
 *   REPRISE=1 (ne rejoue pas un test deja passe dans resultats.json de SORTIE), JOURNAUX (dossier des sorties
 *   completes des tests, hors depot : elles peuvent montrer des donnees de la base).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');
const { MODULES, estRapide } = require('./catalogue');
const { etatE2e, etatJava } = require('./jugement');

const RACINE = path.resolve(__dirname, '../../../..');
const E2E = path.join(RACINE, 'src/test/e2e');
const AUJ = new Date().toISOString().slice(0, 10);
const MODE = (process.env.MODE || 'complet').toLowerCase();
if (!['complet', 'rapide'].includes(MODE)) { console.error('MODE inconnu : ' + MODE + ' (complet ou rapide)'); process.exit(2); }
const SORTIE = process.env.SORTIE || path.join(RACINE, 'docs/validateur', AUJ + (MODE === 'rapide' ? '-rapide' : ''));
const JOURNAUX = process.env.JOURNAUX || path.join('D:/projet/p3/validateur-journaux', AUJ + (MODE === 'rapide' ? '-rapide' : ''));
const VERROU = process.env.VERROU || 'D:/projet/p3/verrou-tests-ecran';
const SEULEMENT = (process.env.SEULEMENT || '').split(',').filter(Boolean);
fs.mkdirSync(SORTIE, { recursive: true });
fs.mkdirSync(JOURNAUX, { recursive: true });
const FICHIER = path.join(SORTIE, 'resultats.json');
const R = process.env.REPRISE === '1' && fs.existsSync(FICHIER) ? JSON.parse(fs.readFileSync(FICHIER, 'utf8'))
  : { debut: null, environnement: {}, java: {}, e2e: {} };
const sauver = () => fs.writeFileSync(FICHIER, JSON.stringify(R, null, 1));
const log = (m) => console.log(new Date().toTimeString().slice(0, 8) + '  ' + m);

/* ---------- 1. verrous (regle du 06/12) ----------
 * - test ordinaire : verrou du domaine (VERROU-<domaine>, ex. verrou-tests-ecran-domain11), un seul test a la fois par
 *   domaine ; il n'en prend pas tant que le verrou global existe ;
 * - mesure de temps (delais, charge, lenteur) : verrou global VERROU, puis attente qu'aucun verrou de domaine n'existe ;
 * - un test ordinaire en echec alors que d'autres domaines testaient se rejoue seul, sous le verrou global, avant
 *   d'etre compte : seul ce second resultat est retenu. */
const DOMAINE = path.basename(process.env.PAYARA_DOMAINE || 'domaine');
const VERROU_DOMAINE = VERROU + '-' + DOMAINE;
const estMesure = (t) => t.mesure === true || /delais|activite-officine|charge|lenteur|perf\//.test(t.fichier);
let tenus = [];
const pause = (ms) => spawnSync(process.execPath, ['-e', 'setTimeout(()=>{},' + ms + ')']);
const quiTient = (v) => { try { return fs.readFileSync(path.join(v, 'qui'), 'utf8').trim(); } catch (x) { return '?'; } };
/* verrous de domaine poses par d'autres que nous */
const autresDomaines = () => { const dir = path.dirname(VERROU), base = path.basename(VERROU) + '-';
  try { return fs.readdirSync(dir).filter((n) => n.startsWith(base)).map((n) => path.join(dir, n)).filter((v) => !tenus.includes(v.replace(/\\/g, '/')) && !tenus.includes(v)); } catch (e) { return []; } };
function poser(v) {
  try {
    fs.mkdirSync(v);
    fs.writeFileSync(path.join(v, 'qui'), 'validateur de production (' + DOMAINE + '), ' + os.hostname() + ', pid ' + process.pid + ', ' + new Date().toISOString() + '\n');
    tenus.push(v);
    return true;
  } catch (e) { if (e.code !== 'EEXIST') { throw e; } return false; }
}
function rendreVerrou() {
  tenus.forEach((v) => { try { fs.rmSync(v, { recursive: true, force: true }); } catch (e) { /* deja rendu */ } });
  tenus = [];
}
process.on('exit', rendreVerrou);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) { process.on(s, () => { rendreVerrou(); process.exit(130); }); }
function prendreVerrou(mesure) {
  for (let i = 0; ; i++) {
    if (mesure) {
      if (poser(VERROU)) {
        for (let j = 0; autresDomaines().length; j++) {
          if (j % 10 === 0) { log('verrou global pris, attente de la fin des tests de domaine : ' + autresDomaines().map(quiTient).join(' ; ')); }
          pause(15000);
        }
        return;
      }
    } else if (!fs.existsSync(VERROU) && poser(VERROU_DOMAINE)) {
      if (!fs.existsSync(VERROU)) { return; }
      rendreVerrou(); /* une mesure de temps vient de prendre le verrou global : on lui laisse le poste */
    }
    if (i % 10 === 0) { log('verrou occupe (' + quiTient(fs.existsSync(VERROU) ? VERROU : VERROU_DOMAINE) + '), attente...'); }
    pause(15000);
  }
}

/* ---------- 2. environnement ---------- */
const ENV_E2E = require('../outils/poste');
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
function controlerEnvironnement() {
  const env = { base: ENV_E2E.BASE, url: process.env.BASE || 'http://localhost:8080/prestige', poste: os.hostname() };
  const code = spawnSync('curl', ['-s', '-o', os.devNull, '-w', '%{http_code}', env.url + '/security/index.jsp?content=panelInfos.jsp&lng=fr'], { encoding: 'utf8' }).stdout;
  env.httpConnexion = code;
  const migrations = fs.readdirSync(path.join(RACINE, 'src/main/resources/db/migration')).map((f) => (f.match(/^V([\d.]+)__/) || [])[1]).filter(Boolean)
    .sort((a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) { return (x[i] || 0) - (y[i] || 0); } } return 0; });
  env.flywayDepot = migrations[migrations.length - 1];
  /* migrations hors ordre (Flyway outOfOrder) : une branche fusionnee apres d'autres peut appliquer V8.2.5 apres V8.3.2 ;
     la derniere appliquee n'est donc pas la plus haute. On exige que CHAQUE migration du depot soit passee avec succes
     et on rend la plus haute version appliquee (rang Flyway ignore). */
  const appliquees = q('SELECT version FROM flyway_schema_history WHERE success = 1 AND version IS NOT NULL').split(String.fromCharCode(10)).map((v) => v.trim()).filter(Boolean);
  env.flywayManquantes = migrations.filter((v) => !appliquees.includes(v));
  env.flywayBase = appliquees.filter((v) => migrations.includes(v)).sort((a, b) => migrations.indexOf(a) - migrations.indexOf(b)).pop() || '';
  if (process.env.PAYARA_DOMAINE) {
    const xml = fs.readFileSync(path.join(process.env.PAYARA_DOMAINE, 'config/domain.xml'), 'utf8');
    env.basePayara = (xml.match(/name="databaseName" value="([^"]+)"/) || [])[1];
  }
  try { env.commit = execFileSync('git', ['-C', RACINE, 'log', '-1', '--format=%h %s'], { encoding: 'utf8' }).trim(); } catch (e) { env.commit = '?'; }
  try { env.branche = execFileSync('git', ['-C', RACINE, 'rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (e) { env.branche = '?'; }
  env.ok = code !== '000' && code !== '404' && env.flywayBase === env.flywayDepot && env.flywayManquantes.length === 0 && (!env.basePayara || env.basePayara === env.base);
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
    R.java[c] = etatJava(x);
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
  const mesure = estMesure(t);
  prendreVerrou(mesure);
  let concurrence = [];
  try {
    if (!mesure) { concurrence = autresDomaines().map(quiTient); }
    jouer(t, k);
    if (!mesure) { concurrence = concurrence.concat(autresDomaines().map(quiTient)); }
  } finally { rendreVerrou(); }
  if (!mesure && !R.e2e[k].ok && concurrence.length) {
    log('echec obtenu pendant d\'autres tests (' + [...new Set(concurrence)].join(' ; ') + ') : rejoue seul');
    prendreVerrou(true);
    try { jouer(t, k); } finally { rendreVerrou(); }
    R.e2e[k].rejoueSeul = true;
    sauver();
  }
}
function jouer(t, k) {
  const env = Object.assign({}, process.env, t.env, { VALIDATEUR_DEBUT: R.debut, E2E_CAPTURES: process.env.E2E_CAPTURES || '0' });
  /* balayage d'ergonomie : rapport dans le dossier de la campagne, captures avec les journaux (hors depot) */
  env.SORTIE_ERGO = env.SORTIE_ERGO || path.join(SORTIE, 'ergonomie');
  env.CAPTURES_ERGO = env.CAPTURES_ERGO || path.join(JOURNAUX, 'ergonomie');
  delete env.SORTIE;
  const t0 = Date.now();
  log('lance ' + k);
  const r = spawnSync(process.execPath, [path.join(E2E, t.fichier)], { cwd: RACINE, env, encoding: 'utf8', timeout: 2700000, maxBuffer: 128 * 1024 * 1024 });
  const sortie = (r.stdout || '') + (r.stderr || '');
  const journal = path.join(JOURNAUX, k.replace(/[\\/ =]/g, '_') + '.log');
  fs.writeFileSync(journal, sortie);
  /* regles de jugement communes, verifiees par test-jugement.js */
  const e = etatE2e(r, sortie);
  const echecs = e.echecs;
  R.e2e[k] = { fichier: t.fichier, env: t.env, ok: e.ok, interrompu: e.interrompu, bilan: e.bilan,
    code: r.status, cas: e.cas, erreur: e.erreur, secondes: Math.round((Date.now() - t0) / 1000), date: new Date().toISOString(), journal };
  sauver();
  log((R.e2e[k].ok ? 'PASS ' : 'FAIL ') + k + '  [' + R.e2e[k].bilan + ', ' + R.e2e[k].secondes + ' s]' + (echecs.length ? '  ' + echecs.slice(0, 2).map((c) => c.texte.slice(0, 160)).join(' | ') : ''));
}

/* ---------- deroule ---------- */
(async () => {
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
    if (R.mode && R.mode !== MODE) { log('ARRET : reprise d\'une campagne ' + R.mode + ' en mode ' + MODE); process.exitCode = 2; return; }
    R.mode = MODE;
    R.debutMs = R.debutMs || Date.now();
    log('mode de campagne : ' + MODE);
    R.version = R.environnement.commit;
    sauver();
    if (process.env.SAUTER_JAVA !== '1') { lancerJava(); }
    if (process.env.SAUTER_E2E !== '1') {
      const choisis = MODULES.filter((m) => !SEULEMENT.length || SEULEMENT.includes(m.id));
      const ordre = choisis.filter((m) => m.id !== 'sens-mouvements').concat(choisis.filter((m) => m.id === 'sens-mouvements'));
      for (const m of ordre) { for (const t of m.e2e) { if (MODE === 'complet' || estRapide(t)) { lancerTest(t); } } }
    }
    R.fin = new Date().toISOString();
    R.dureeSecondes = Math.round((Date.now() - R.debutMs) / 1000);
    log('campagne ' + MODE + ' terminee en ' + Math.floor(R.dureeSecondes / 60) + ' min');
    sauver();
  } finally {
    rendreVerrou();
  }
  const r = spawnSync(process.execPath, [path.join(__dirname, 'rapports.js'), SORTIE], { encoding: 'utf8', stdio: 'inherit' });
  process.exit(r.status || 0);
})();
