/* ONGLET « SECURITE » DU CENTRE DE SUPPORT (cas 4, lot 4.B), parametre KEY_SECURITE_BASE. Windows et serveur Payara
 * du poste seulement (asadmin). Par le vrai chemin de l'ecran (Centre de support > Stabilite du serveur > Securite),
 * sur un compte MariaDB d'application CREE PAR LE TEST, jamais sur le compte applicatif reel : le pool de Payara est
 * bascule sur ce compte (et sur la base DB_TEST s'il visait une autre base) le temps du test, puis remis tel qu'il etait.
 *  - a 0 : pas d'onglet « Securite », l'API repond {actif: false} ;
 *  - a 1 : onglet present, etat (pool en clair, copies de domain.xml en clair, aucune rotation) ;
 *  - rotation refusee sans le bon mot de passe de session (journal « Refusé », rien ne change) ;
 *  - rotation « Générer » : nouveau mot de passe de 24 caracteres dans domain.xml, l'ancien ne se connecte plus, champs
 *    vides, journal OK, date de derniere rotation posee ;
 *  - rotation « Saisir » : saisie faible refusee, saisie forte acceptee ;
 *  - echec simule (compte verrouille par le test avant la rotation : le pool ne se reconnecte pas) : retour arriere,
 *    MariaDB et Payara reviennent a l'ancien mot de passe ;
 *  - alias Payara pose sur le pool (domain.xml ne porte plus le mot de passe), puis rotation en mode alias ;
 *  - purge des copies de domain.xml dans un dossier de test ;
 *  - aucun mot de passe (anciens, nouveaux, compte de rotation) dans server.log ni dans les reponses ; aucune fenetre.
 * Lot 4.C (archives de sauvegarde chiffrees, cle des archives, essai de restauration), sur les memes comptes d'essai :
 *  - sans cle : « Archives chiffrees NON », marche a suivre, essai JAMAIS ; « Sauvegarder maintenant » a 1 fait une
 *    archive en clair et le dit ;
 *  - cle installee par le vrai script 7 (fichier du test) : OUI, empreinte et date (jamais la cle), rappel d'essai ;
 *  - verification de la copie de la cle : refusee sans le bon mot de passe de session, « differente » sur une mauvaise
 *    copie, « conforme » sur la bonne (espaces toleres) ; journal CLE_ARCHIVES, jamais la valeur ;
 *  - essai de restauration vieux de 40 jours : rappel « depuis le … » ; essai recent : plus de rappel, prochain a 31 j ;
 *  - « Sauvegarder maintenant » avec la cle : fichier .sql.gz.aes (en-tete PRSTAES1), cadenas, « 1 bis » dans la marche
 *    a suivre, archive dechiffree par le script de l'officine complete, valorisation du stock sur l'archive chiffree ;
 *  - la cle n'apparait ni dans server.log, ni dans les reponses, ni dans le journal, ni dans le fichier DPAPI.
 * Reglages : BASE, DB_TEST + E2E_BASE_LIBRE=1, PAYARA_DOMAINE (domain.xml, server.log, port d'administration).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { connexion: connexionVue, ouvrirMenu, cliquer } = require('../outils/vues');
/* la premiere connexion apres un deploiement, ou pendant le rattachement de l'application au pool recree, peut depasser le delai : trois essais */
const connexion = async (p, login, mdp) => {
  let e = null;
  for (let i = 0; i < 3; i++) {
    /* session encore ouverte dans ce navigateur (page recreee sans redemarrage) : la page de connexion renvoie a l'application */
    await p.goto(BASE_HTTP + '/security/index.html', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await p.waitForTimeout(1500);
    if (/\/general\//.test(p.url()) || await p.locator('#str_login').count() === 0 && /general/.test(p.url())) {
      await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 240000 });
      await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
      return;
    }
    try { await connexionVue(p, login, mdp); return; } catch (x) { e = x; }
  }
  throw e;
};
const privilegeEssai = require('../support/privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
if (!ENV_E2E.WINDOWS) { console.log('Test Windows seulement (asadmin du poste) : rien a faire ici.'); process.exit(0); }
const BASE = ENV_E2E.BASE;
const BASE_HTTP = require('../outils/vues').BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN_SUPPORT, 'P_SM_SUPPORT_SERVEUR');
const TMP = path.join(os.tmpdir(), 'e2e-securite-ecran');
const COPIES = path.join(TMP, 'copies');
const DOMAINE = ENV_E2E.PAYARA_DOMAINE;
const XML = DOMAINE + '/config/domain.xml';
const LOG = ENV_E2E.JOURNAL_SERVEUR;
const APP = 'prestige_app_e2e', ADMIN = 'prestige_rot_e2e', ALIAS = 'prestige-db';
const CLES = ['KEY_SECURITE_BASE', 'KEY_SECURITE_DERNIERE_ROTATION', 'KEY_SECURITE_DOSSIER_COPIES', 'KEY_SECURITE_FICHIER_IDENTIFIANTS', 'KEY_SAUVEGARDE_ACTIVE',
  'KEY_SECURITE_FICHIER_CLE_ARCHIVES', 'KEY_SAUVEGARDE_DOSSIER', 'KEY_SAUVEGARDE_COPIE'];
/* lot 4.C : cle des archives (fichier du test, jamais C:\ProgramData\Prestige), sauvegardes integrees dans un dossier du test */
const RACINE = path.resolve(__dirname, '..', '..', '..', '..');
const OFFICINE = path.join(RACINE, 'outils', 'officine');
const FICHIER_CLE = path.join(TMP, 'archives.cle'), PAPIER = path.join(TMP, 'cle-papier.txt'), SAUVEGARDES = path.join(TMP, 'sauvegardes'), IDENTIFIANTS = path.join(TMP, 'identifiants-sauvegarde.cnf');
const zlib = require('zlib');
const powershell = (args) => { try { return execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass'].concat(args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
/* mots de passe d'essai (comptes crees par le test) : jamais affiches, cherches dans le journal du serveur */
const P0 = 'E2eDepart-2026#app', PA = 'E2eRotation-2026#adm', P2 = 'E2eSaisi-2026#deux', P3 = 'E2eAlias-2026#trois', P4 = 'E2eEchec-2026#quatre';
const sanitize = (s) => String(s || '').replace(/\s+/g, ' ');
const journalDepuis = (depuis) => { const n = fs.statSync(LOG).size - depuis; if (n <= 0) { return ''; } const fd = fs.openSync(LOG, 'r'); const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, depuis); fs.closeSync(fd); return b.toString('utf8'); };
const parametre = (cle, valeur) => exec(valeur === null ? "DELETE FROM t_parameters WHERE str_KEY = '" + cle + "'"
  : "INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED) VALUES ('" + cle + "', '" + valeur.replace(/\\/g, '\\\\').replace(/'/g, "''") + "', 'essai e2e', 'SYSTEME', 'enable', NOW()) ON DUPLICATE KEY UPDATE str_VALUE = VALUES(str_VALUE)");

/* pool de Prestige dans domain.xml : noms de proprietes et valeurs lus pour les comparer, jamais affiches */
function pool() {
  const xml = fs.readFileSync(XML, 'utf8');
  const bloc = (xml.match(/<jdbc-connection-pool[^>]*name="laborex_pool"[^>]*>[\s\S]*?<\/jdbc-connection-pool>/) || [''])[0];
  const prop = (n) => { const m = bloc.match(new RegExp('<property name="' + n + '" value="([^"]*)"', 'i')); return m ? m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&') : null; };
  const admin = (xml.match(/<network-listener[^>]*name="admin-listener"[^>]*>/) || [''])[0].match(/port="(\d+)"/);
  return { user: prop('user'), password: prop('password'), serverName: prop('serverName'), portNumber: prop('portNumber'), databaseName: prop('databaseName'), portAdmin: admin ? admin[1] : '4848' };
}
const pool0 = pool();
if (!pool0.user || pool0.password === null) { console.log('Pool laborex_pool illisible dans ' + XML + ' : rien a faire ici.'); process.exit(0); }
if (/^\$\{ALIAS=/.test(pool0.password)) { console.log('Le pool de ce domaine porte deja un alias : le test ne sait pas le remettre ; rien a faire ici.'); process.exit(0); }
/* asadmin par le client Java (pas de cmd.exe : la valeur d'origine du mot de passe est remise telle quelle) */
const ASADMIN_JAR = path.resolve(DOMAINE, '..', '..', 'modules', 'admin-cli.jar');
const JAVA = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', 'java.exe') : 'java';
const asadmin = (...args) => execFileSync(JAVA, ['-jar', ASADMIN_JAR, '--interactive=false', '--port', pool0.portAdmin, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const setPool = (prop, valeur) => asadmin('set', 'resources.jdbc-connection-pool.laborex_pool.property.' + prop + '=' + valeur);
/* apres un set : ping par asadmin (Payara ouvre une connexion neuve avec la configuration du moment) */
const flush = () => { asadmin('ping-connection-pool', 'laborex_pool'); };
/* processus qui ecoute le port d'administration : change au redemarrage du domaine */
const pidPayara = () => { const l = execFileSync('netstat', ['-ano'], { encoding: 'utf8' }).split(/\r?\n/).find((x) => new RegExp(':' + pool0.portAdmin + '\\s.*LISTENING').test(x)); return l ? l.trim().split(/\s+/).pop() : ''; };
const sommeil = (ms) => new Promise((r) => setTimeout(r, ms));
const repond = async () => { try { const r = await fetch(BASE_HTTP + '/security/index.html'); return r.status === 200; } catch (e) { return false; } };
/* attend le redemarrage du domaine (nouveau processus, puis Prestige qui repond, puis un temps de chauffe) ; false si rien n'a redemarre */
async function attendreRedemarrage(pidAvant, delaiArret) {
  let fin = Date.now() + (delaiArret || 120000);
  while (Date.now() < fin && pidPayara() === pidAvant) { await sommeil(2000); }
  if (pidPayara() === pidAvant) { return false; }
  fin = Date.now() + 600000;
  while (Date.now() < fin && !(pidPayara() && await repond())) { await sommeil(5000); }
  await sommeil(20000);
  return true;
}
/* redemarrage du domaine par le test lui-meme (bascule du pool sur le compte d'essai, puis remise), comme le fait le service */
async function redemarrerDomaine() {
  const pid = pidPayara();
  const nom = path.basename(DOMAINE), dossier = path.dirname(DOMAINE);
  try { execFileSync('cmd', ['/c', path.resolve(DOMAINE, '..', '..', '..', 'bin', 'asadmin.bat'), '--interactive=false', 'restart-domain', '--domaindir', dossier, nom], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000 }); } catch (e) { console.log('  restart-domain : ' + String(e.stderr || e.message).trim().slice(0, 200)); }
  return attendreRedemarrage(pid, 60000);
}
/* domain.xml est reecrit par Payara un peu apres chaque « set » */
const attendrePool = async (p, test) => { const fin = Date.now() + 20000; while (Date.now() < fin) { if (test(pool())) { return true; } await p.waitForTimeout(500); } return test(pool()); };
/* connexion directe d'un compte d'essai avec un mot de passe donne (fichier d'options du test, jamais la ligne de commande) */
function connecte(user, mdp) {
  const f = path.join(TMP, 'essai-' + user + '.cnf');
  fs.writeFileSync(f, '[client]\nuser="' + user + '"\npassword="' + mdp + '"\nhost=' + (pool0.serverName || '127.0.0.1') + '\nport=' + (pool0.portNumber || 3306) + '\n');
  try { return execFileSync('mariadb', ['--defaults-extra-file=' + f, '-sN', '-e', 'SELECT CURRENT_USER()'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().startsWith(user + '@'); } catch (e) { return false; } finally { fs.rmSync(f, { force: true }); }
}
const fauxDomainXml = (mdp) => '<domain><resources><jdbc-connection-pool name="laborex_pool" datasource-classname="x">\n<property name="user" value="ancien"/>\n<property name="password" value="' + mdp + '"/>\n</jdbc-connection-pool><jdbc-resource jndi-name="jdbc/__laborex_pool" pool-name="laborex_pool"/></resources></domain>\n';

(async () => {
  droit.remettre();
  const idJournal = Number(q("SELECT COALESCE(MAX(id), 0) FROM t_securite_journal"));
  const idSauvegarde = Number(q("SELECT COALESCE(MAX(id), 0) FROM t_sauvegarde"));
  const reglagesAvant = q("SELECT GROUP_CONCAT(CONCAT(str_KEY, '=', str_VALUE) ORDER BY str_KEY SEPARATOR '|') FROM t_parameters WHERE str_KEY IN ('" + CLES.join("','") + "')");
  fs.rmSync(TMP, { recursive: true, force: true });
  fs.mkdirSync(COPIES, { recursive: true });
  for (let i = 1; i <= 3; i++) { fs.writeFileSync(path.join(COPIES, 'domain.xml.avant-prestige-2026110' + i + '-120000'), fauxDomainXml('FauxAncien' + i + '#2026')); }
  fs.writeFileSync(path.join(COPIES, 'autre-fichier.txt'), 'ne doit pas etre supprime');
  /* comptes d'essai : application (cible de la rotation) et rotation (CREATE USER seulement) */
  exec("DROP USER IF EXISTS '" + APP + "'@'localhost'; DROP USER IF EXISTS '" + ADMIN + "'@'localhost';"
    + " CREATE USER '" + APP + "'@'localhost' IDENTIFIED BY '" + P0 + "'; GRANT ALL PRIVILEGES ON `" + BASE + "`.* TO '" + APP + "'@'localhost'; GRANT ALL PRIVILEGES ON `prestige_valo_tmp`.* TO '" + APP + "'@'localhost';"
    /* lot 4.C : ce compte sert aussi de compte de sauvegarde du test : memes droits globaux de lecture que le compte dedie (routines, journal binaire) */
    + " GRANT SELECT, SHOW VIEW, TRIGGER, EVENT, LOCK TABLES, RELOAD, REPLICATION CLIENT, BINLOG MONITOR ON *.* TO '" + APP + "'@'localhost';"
    + " CREATE USER '" + ADMIN + "'@'localhost' IDENTIFIED BY '" + PA + "'; GRANT CREATE USER ON *.* TO '" + ADMIN + "'@'localhost'; GRANT SELECT ON mysql.user TO '" + ADMIN + "'@'localhost';");
  parametre('KEY_SECURITE_BASE', '0'); parametre('KEY_SECURITE_DOSSIER_COPIES', COPIES); parametre('KEY_SAUVEGARDE_ACTIVE', '0');
  parametre('KEY_SECURITE_FICHIER_IDENTIFIANTS', path.join(TMP, 'absent.cnf')); parametre('KEY_SECURITE_DERNIERE_ROTATION', '');
  parametre('KEY_SECURITE_FICHIER_CLE_ARCHIVES', FICHIER_CLE); parametre('KEY_SAUVEGARDE_DOSSIER', SAUVEGARDES); parametre('KEY_SAUVEGARDE_COPIE', '');
  fs.mkdirSync(SAUVEGARDES, { recursive: true });
  const b = await ENV_E2E.lancer(chromium);
  const dialogues = [], err = [], reponses = [];
  const contexte = await b.newContext({ viewport: { width: 1600, height: 1000 } });
  contexte.on('page', (pg) => { pg.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); }); pg.on('pageerror', (e) => err.push(String(e.message))); });
  contexte.on('response', async (r) => { if (/api\/v1\/support\/serveur\/securite/.test(r.url())) { try { reponses.push(await r.text()); } catch (e) { /* */ } } });
  const S = (sel) => 'supportserveur #ongletSecurite ' + sel;
  const inputId = (p, sel) => p.evaluate((s) => Ext.ComponentQuery.query(s)[0].inputId, S(sel));
  const remplir = async (p, sel, v) => { await p.fill('#' + await inputId(p, sel), v); };
  const valeur = (p, sel) => p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getValue(), S(sel));
  const texte = (p, sel) => p.evaluate((s) => { const c = Ext.ComponentQuery.query(s)[0]; return c && c.getEl() ? c.getEl().dom.textContent : ''; }, S(sel));
  const attendreTexte = async (p, sel, motif, delai) => { const fin = Date.now() + (delai || 120000); let t = ''; while (Date.now() < fin) { t = await texte(p, sel); if (motif.test(t)) { return t; } await p.waitForTimeout(500); } return t; };
  const boutonTexte = (p, sel) => p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getText(), S(sel));
  /* confirmation dans le bouton : premier clic arme, second clic execute */
  const confirmer = async (p, sel) => {
    const etat = await p.evaluate((s) => { const c = Ext.ComponentQuery.query(s)[0]; return c ? (c.isDisabled() ? 'désactivé' : 'actif') + ' ' + c.getText() : 'absent'; }, S(sel));
    await cliquer(p, S(sel));
    let t = await boutonTexte(p, sel);
    if (!/Confirmer/.test(t)) { await p.waitForTimeout(800); await cliquer(p, S(sel)); t = await boutonTexte(p, sel); }
    await p.waitForTimeout(300);
    await cliquer(p, S(sel));
    return t + (/Confirmer/.test(t) ? '' : ' [bouton avant clic : ' + etat + ']');
  };
  const etatApi = (p) => p.evaluate(() => fetch('../api/v1/support/serveur/securite/etat').then((r) => r.json()));
  const journal = () => q("SELECT CONCAT(str_ACTION, ' ', str_RESULTAT, ' ', COALESCE(str_DETAIL, '')) FROM t_securite_journal WHERE id > " + idJournal + " ORDER BY id");
  const ouvrir = async (p) => { await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Stabilité du serveur');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur').length > 0, null, { timeout: 30000 }); await p.waitForTimeout(2500); };
  const rotation = async (p, { session, compte, mdp, mode, nouveau, confirmation }) => {
    const pid = pidPayara();
    await remplir(p, '#secMdpSession', session);
    if (!await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].isVisible(), S('#secFormulaire'))) { await cliquer(p, S('#btnSecRotation')); await p.waitForTimeout(300); }
    await remplir(p, '#secCompteRotation', compte); await remplir(p, '#secMdpRotation', mdp);
    await cliquer(p, S(mode === 'SAISIR' ? '#secModeSaisir' : '#secModeGenerer')); await p.waitForTimeout(200);
    if (mode === 'SAISIR') { await remplir(p, '#secNouveau', nouveau); await p.keyboard.press('Tab'); await remplir(p, '#secConfirmation', confirmation); await p.keyboard.press('Tab'); }
    if (mode === 'SAISIR') { await p.waitForTimeout(400); }
    const force = mode === 'SAISIR' ? await texte(p, '#secForce') : '';
    const arme = await confirmer(p, '#btnSecLancer');
    const message = await attendreTexte(p, '#secRotationMessage', /./, 240000);
    await p.waitForFunction((s) => !/en cours/.test(Ext.ComponentQuery.query(s)[0].getEl().dom.textContent), S('#secRotationMessage'), { timeout: 240000 });
    await p.waitForTimeout(1500);
    return { pid, arme, force, message: await texte(p, '#secRotationMessage'), etapes: await texte(p, '#secEtapes'), alerte: await texte(p, '#secAlerte'), champs: [await valeur(p, '#secMdpRotation'), await valeur(p, '#secNouveau'), await valeur(p, '#secConfirmation')].join('') };
  };
  let depuis = fs.statSync(LOG).size;
  const debutTest = Date.now() - 1000;
  let generes = [];
  let cleArchives = '';
  let p = null;
  /* nouvelle page connectee, ecran ouvert sur l'onglet Securite */
  const reouvrir = async (avecOnglet) => {
    if (p) { await p.close().catch(() => {}); }
    p = await contexte.newPage();
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await ouvrir(p);
    if (avecOnglet) {
      await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur #ongletSecurite').length > 0, null, { timeout: 30000 }).catch(() => {});
      await p.click('.supportserveur .x-tab:has-text("Sécurité")');
      await attendreTexte(p, '#secStockage', /Pool Payara/);
    }
  };
  /* apres une rotation ou un alias reussis, le service redemarre Payara : on attend, puis on se reconnecte */
  const apresRedemarrage = async (r, pid) => { const ok = await attendreRedemarrage(pid); await reouvrir(true); return ok; };
  try {
    /* 0. le pool de Payara passe sur le compte d'application du test : Payara doit redemarrer pour le prendre */
    setPool('user', APP); setPool('password', P0);
    /* le pool doit viser la base du test (DB_TEST) : un domaine reglé sur une autre base est bascule le temps du test, puis remis */
    if (pool0.databaseName !== BASE) { setPool('databaseName', BASE); console.log('      pool bascule de ' + pool0.databaseName + ' vers ' + BASE + ' le temps du test'); }
    flush();
    const redemarre0 = await redemarrerDomaine();
    await reouvrir(false);
    const api0 = await etatApi(p);
    ok('À 0 : pas d\'onglet « Sécurité » (le pool tourne sur le compte d\'essai après redémarrage), l\'API répond actif = false', redemarre0 && api0.success && api0.actif === false
      && await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #ongletSecurite').length === 0) && !(await p.locator('.supportserveur .x-tab:has-text("Sécurité")').count()), JSON.stringify(api0));

    /* 1. a 1 : onglet et etat */
    parametre('KEY_SECURITE_BASE', '1');
    await reouvrir(true);
    const stockage = await attendreTexte(p, '#secStockage', /Pool Payara/);
    const alerte = await texte(p, '#secAlerte');
    ok('À 1 : onglet « Sécurité » présent ; état : pool EN CLAIR sur le compte d\'essai, 3 copies de domain.xml en clair, rotation jamais faite', /EN CLAIR/.test(stockage) && stockage.indexOf(APP) >= 0
      && /3 FICHIER\(S\), 3 EN CLAIR/.test(stockage) && /JAMAIS/.test(await texte(p, '#secRotationEtat')) && /4 endroit/.test(alerte) && /jamais/.test(alerte), sanitize(alerte + ' | ' + stockage));
    ok('Boutons : purge « 3 copie(s) », alias actif, aucun mot de passe affiché', /3 copie/.test(await boutonTexte(p, '#btnSecPurger'))
      && !(await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].isDisabled(), S('#btnSecAlias'))) && stockage.indexOf(P0) < 0);

    /* 2. refus : mauvais mot de passe de session */
    let r = await rotation(p, { session: 'faux-mot-de-passe', compte: ADMIN, mdp: PA, mode: 'GENERER' });
    ok('Rotation refusée sans le bon mot de passe de session : message, journal « Refusé », l\'ancien mot de passe se connecte toujours, champs vidés', /Confirmer/.test(r.arme) && /incorrect/.test(r.message)
      && /ROTATION REFUSE/.test(journal()) && connecte(APP, P0) && pool().password === P0 && r.champs === '', sanitize(r.arme + ' | ' + r.message + ' | ' + journal()));

    /* 3. rotation « Generer » */
    r = await rotation(p, { session: 'e2etest', compte: ADMIN, mdp: PA, mode: 'GENERER' });
    const pool1 = pool();
    if (pool1.password && pool1.password !== P0) { generes.push(pool1.password); }
    ok('Rotation « Générer » : changé et vérifié ; domain.xml porte un mot de passe de 24 caractères de l\'alphabet admis ; l\'ancien ne se connecte plus, le nouveau si ; l\'écran annonce le redémarrage', /changé et vérifié/.test(r.message) && pool1.user === APP
      && pool1.password !== P0 && /^[A-Za-z0-9#*+\-./:;=@\[\]_~]{24}$/.test(pool1.password) && !connecte(APP, P0) && connecte(APP, pool1.password) && /redémarre/.test(r.message) && /redémarre/.test(r.alerte), sanitize(r.message + ' | ' + r.etapes));
    const redemarre1 = await apresRedemarrage(r, r.pid);
    ok('… Payara a redémarré de lui-même (nouveau processus), Prestige répond et l\'onglet se rouvre', redemarre1 && /Pool Payara/.test(await texte(p, '#secStockage')));
    ok('… journal : ROTATION OK « mot de passe généré », date de dernière rotation posée, champs vidés, état rafraîchi', /ROTATION OK mot de passe généré/.test(journal()) && r.champs === ''
      && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_SECURITE_DERNIERE_ROTATION'"))
      && !/JAMAIS/.test(await attendreTexte(p, '#secRotationEtat', /par e2e|prochaine recommandée/)), sanitize(journal()));

    /* 4. rotation « Saisir » : faible refusee, forte acceptee */
    r = await rotation(p, { session: 'e2etest', compte: ADMIN, mdp: PA, mode: 'SAISIR', nouveau: 'court1#', confirmation: 'court1#' });
    ok('Rotation « Saisir » trop courte : contrôle de force à l\'écran, refus du serveur (12 caractères), rien ne change', /TROP COURT/.test(r.force) && /12 caractères/.test(r.message) && pool().password === pool1.password && connecte(APP, pool1.password), sanitize(r.force + ' | ' + r.message));
    r = await rotation(p, { session: 'e2etest', compte: ADMIN, mdp: PA, mode: 'SAISIR', nouveau: P2, confirmation: P2 });
    ok('Rotation « Saisir » forte : changé et vérifié ; domain.xml porte la valeur saisie, l\'ancienne ne se connecte plus', /FORT/.test(r.force) && /changé et vérifié/.test(r.message) && pool().password === P2 && connecte(APP, P2) && !connecte(APP, pool1.password)
      && /ROTATION OK mot de passe saisi/.test(journal()) && r.champs === '', sanitize(r.force + ' | ' + r.message));
    ok('… Payara a redémarré, Prestige répond', await apresRedemarrage(r, r.pid));

    /* 5. echec simule : compte verrouille avant la rotation (les connexions ouvertes du pool survivent, les nouvelles non) */
    exec("ALTER USER '" + APP + "'@'localhost' ACCOUNT LOCK");
    const depuisEchec = fs.statSync(LOG).size;
    r = await rotation(p, { session: 'e2etest', compte: ADMIN, mdp: PA, mode: 'SAISIR', nouveau: P4, confirmation: P4 });
    exec("ALTER USER '" + APP + "'@'localhost' ACCOUNT UNLOCK");
    flush();
    const jEchec = journalDepuis(depuisEchec);
    ok('Échec simulé : connexion par le pool en échec, retour arrière (Payara rétabli, ancien mot de passe remis), MariaDB et domain.xml à l\'ancienne valeur, ligne RETOUR_ARRIERE dans server.log',
      /revenu à l'ancien/.test(r.message) && /Payara rétabli/.test(r.etapes) && /ancien mot de passe remis/.test(r.etapes) && pool().password === P2 && connecte(APP, P2) && !connecte(APP, P4)
      && /ROTATION par .* : RETOUR_ARRIERE/.test(jEchec), sanitize(r.message + ' | ' + r.etapes));
    await p.waitForTimeout(2000);
    const apiApres = await etatApi(p);
    ok('… après déverrouillage, l\'écran et l\'API répondent sans redémarrage (pool revenu aux valeurs du démarrage)', apiApres.success && apiApres.pool && apiApres.pool.forme === 'CLAIR' && pidPayara() === r.pid && !/redémarre/.test(r.message), JSON.stringify(apiApres).slice(0, 300));

    /* 6. alias Payara (etat rafraichi comme le ferait l'utilisateur : autre onglet puis retour) */
    await p.click('.supportserveur .x-tab:has-text("État")');
    await p.waitForTimeout(800);
    await p.click('.supportserveur .x-tab:has-text("Sécurité")');
    await attendreTexte(p, '#secStockage', /EN CLAIR/);
    await remplir(p, '#secMdpSession', 'e2etest');
    const pidAlias = pidPayara();
    const armeAlias = await confirmer(p, '#btnSecAlias');
    const mAlias = await attendreTexte(p, '#secMessage', /alias|Alias|Échec|échec/i, 240000);
    await p.waitForFunction((s) => !/en cours|Pose de/.test(Ext.ComponentQuery.query(s)[0].getEl().dom.textContent), S('#secMessage'), { timeout: 240000 });
    const okAlias = await attendrePool(p, (x) => x.password === '${ALIAS=' + ALIAS + '}');
    const aliases = asadmin('list-password-aliases');
    ok('Alias Payara : confirmation dans le bouton, domain.xml porte ${ALIAS=prestige-db}, alias listé, pool en service, journal ALIAS OK', /Confirmer/.test(armeAlias) && okAlias
      && new RegExp('^\\s*' + ALIAS + '\\s*$', 'm').test(aliases) && /plus en clair/.test(await texte(p, '#secMessage')) && /ALIAS OK/.test(journal()) && connecte(APP, P2), sanitize(armeAlias + ' | ' + mAlias + ' | ' + await texte(p, '#secMessage') + ' | alias listés : ' + aliases + ' | dernière réponse : ' + (reponses[reponses.length - 1] || '').slice(0, 200)));
    ok('… Payara a redémarré, Prestige répond avec le pool sous alias', await apresRedemarrage(null, pidAlias));
    const stockage2 = await attendreTexte(p, '#secStockage', /ALIAS PAYARA/);
    ok('… état : pool ALIAS PAYARA, bouton d\'alias désactivé', /ALIAS PAYARA/.test(stockage2) && await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].isDisabled(), S('#btnSecAlias')), sanitize(stockage2));

    /* 7. rotation en mode alias */
    r = await rotation(p, { session: 'e2etest', compte: ADMIN, mdp: PA, mode: 'SAISIR', nouveau: P3, confirmation: P3 });
    ok('Rotation en mode alias : changé et vérifié ; domain.xml garde l\'alias (aucune valeur), l\'ancien ne se connecte plus, le nouveau si', /changé et vérifié/.test(r.message) && pool().password === '${ALIAS=' + ALIAS + '}'
      && connecte(APP, P3) && !connecte(APP, P2) && /alias prestige-db/.test(r.etapes), sanitize(r.message + ' | ' + r.etapes));
    ok('… Payara a redémarré, Prestige répond avec le nouveau mot de passe sous alias', await apresRedemarrage(r, r.pid));

    /* 8. purge des copies */
    await remplir(p, '#secMdpSession', 'e2etest');
    const armePurge = await confirmer(p, '#btnSecPurger');
    const mPurge = await attendreTexte(p, '#secMessage', /supprimée/, 60000);
    await p.waitForTimeout(1500);
    ok('Purge des copies : confirmation dans le bouton, 3 copies supprimées, l\'autre fichier du dossier reste, état « AUCUNE », journal PURGE_COPIES OK', /Confirmer/.test(armePurge) && /3 copie\(s\) supprimée/.test(mPurge)
      && fs.readdirSync(COPIES).join(',') === 'autre-fichier.txt' && /Copies.*AUCUNE/.test(await attendreTexte(p, '#secStockage', /AUCUNE/)) && /PURGE_COPIES OK 3 copie/.test(journal()), sanitize(mPurge + ' | ' + journal()));


    /* 10. lot 4.C : archives de sauvegarde (etat rafraichi par la purge), sans cle */
    const rafraichir = async () => { await p.click('.supportserveur .x-tab:has-text("État")'); await p.waitForTimeout(800); await p.click('.supportserveur .x-tab:has-text("Sécurité")'); await attendreTexte(p, '#secStockage', /Pool Payara/); await p.waitForTimeout(500); };
    const texteBrut = (sel) => p.evaluate((s) => { const c = Ext.ComponentQuery.query(s)[0]; return c && c.getEl() ? c.getEl().dom.textContent : ''; }, sel);
    const SV = (sel) => 'supportserveur #ongletSauvegardes ' + sel;
    const visible = (sel) => p.evaluate((s) => { const c = Ext.ComponentQuery.query(s)[0]; return !!c && c.isVisible(true); }, S(sel));
    let archivesTexte = await attendreTexte(p, '#secArchives', /Archives chiffrées/);
    ok('Archives sans clé installée : « Archives chiffrées NON », marche à suivre (7-cle-archives.ps1 -Installer), essai de restauration JAMAIS, pas de champ de clé, pas de rappel d\'essai',
      /Archives chiffrées\s*NON/.test(archivesTexte) && /7-cle-archives\.ps1 -Installer/.test(archivesTexte) && /Dernier essai de restauration réussi\s*JAMAIS/.test(archivesTexte) && /HORS DU SERVEUR/.test(archivesTexte)
      && !(await visible('#secCleLigne')) && !/essai de restauration/.test(await texte(p, '#secAlerte')), sanitize(archivesTexte));

    /* sauvegarde integree a 1 sans cle : en clair, et le dit (compte d'essai comme compte de sauvegarde, fichier d'options en clair accepte) */
    /* la sauvegarde integree n'accepte qu'un fichier d'identifiants chiffre (lot 4.A) : ecrit par la fonction du script de l'officine, texte passe par l'environnement, jamais en ligne de commande */
    const sortieId = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ". '" + path.join(OFFICINE, 'identifiants-sauvegarde.ps1') + "'; [System.IO.File]::WriteAllText('" + IDENTIFIANTS + "', (Chiffrer-Options $env:E2E_OPTIONS), (New-Object System.Text.UTF8Encoding($false)))"],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { E2E_OPTIONS: '[client]\nuser="' + APP + '"\npassword="' + P3 + '"\nhost=' + (pool0.serverName || '127.0.0.1') + '\nport=' + (pool0.portNumber || 3306) + '\n' }) });
    ok('Fichier d\'identifiants de sauvegarde du test écrit chiffré (DPAPI) par identifiants-sauvegarde.ps1, sans le compte en clair', fs.existsSync(IDENTIFIANTS) && /^# Prestige : identifiants de sauvegarde chiffres/.test(fs.readFileSync(IDENTIFIANTS, 'utf8')) && fs.readFileSync(IDENTIFIANTS, 'utf8').indexOf(P3) < 0, sanitize(sortieId).slice(0, 200));
    parametre('KEY_SECURITE_FICHIER_IDENTIFIANTS', IDENTIFIANTS);
    const sauvegarder = async () => {
      const avant = Number(q('SELECT COALESCE(MAX(id), 0) FROM t_sauvegarde'));
      await p.click('.supportserveur .x-tab:has-text("Sauvegardes")');
      await p.waitForFunction((s) => { const e = Ext.ComponentQuery.query(s)[0]; return e && /Outil de sauvegarde/.test(e.getEl().dom.textContent); }, SV('#sauvEtat'), { timeout: 60000 });
      await cliquer(p, SV('#btnSauvMaintenant'));
      await p.waitForFunction(([s, id]) => { const g = Ext.ComponentQuery.query(s)[0]; const r = g && g.getStore().getAt(0); return r && r.get('id') > id && r.get('statut') !== 'EN_COURS'; }, [SV('#sauvListe'), avant], { timeout: 900000, polling: 3000 });
      await p.waitForTimeout(1500);
      const l = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getStore().getAt(0).getData(), SV('#sauvListe'));
      l.chemin = l.fichier ? path.join(SAUVEGARDES, l.fichier) : '';
      l.enTete = l.chemin && fs.existsSync(l.chemin) ? fs.readFileSync(l.chemin).slice(0, 8) : Buffer.alloc(0);
      l.restaurer = await texteBrut(SV('#sauvRestaurer'));
      l.cadenas = await p.locator('.supportserveur [title*="archive chiffrée"]').count();
      return l;
    };
    const t0 = Date.now();
    let ls = await sauvegarder();
    console.log('      sauvegarde en clair : ' + Math.round((Date.now() - t0) / 1000) + ' s, ' + ls.tailleMo + ' Mo');
    ok('À 1 sans clé, « Sauvegarder maintenant » : sauvegarde réussie EN CLAIR (.sql.gz, en-tête gzip), message « Archive non chiffrée : clé des archives absente », pas de cadenas, pas de « 1 bis »',
      ls.statut === 'REUSSIE' && /\.sql\.gz$/.test(ls.fichier) && ls.enTete[0] === 0x1f && ls.enTete[1] === 0x8b && /Archive non chiffrée/.test(ls.message) && /7-cle-archives\.ps1 -Installer/.test(ls.message) && !ls.chiffree && ls.cadenas === 0 && !/1 bis/.test(ls.restaurer), JSON.stringify(ls.message) + ' ' + ls.fichier);
    await p.click('.supportserveur .x-tab:has-text("Sécurité")');
    await rafraichir();
    archivesTexte = await attendreTexte(p, '#secArchives', /Dernière sauvegarde intégrée\s*EN CLAIR/);
    ok('… onglet Sécurité : « Dernière sauvegarde intégrée EN CLAIR » avec le nom du fichier', /Dernière sauvegarde intégrée\s*EN CLAIR/.test(archivesTexte) && archivesTexte.indexOf(ls.fichier) >= 0, sanitize(archivesTexte));

    /* 11. cle installee par le vrai script 7 (fichier du test), ecrite une fois sur le « papier » du test */
    const sortie7 = powershell(['-File', path.join(OFFICINE, '7-cle-archives.ps1'), '-Installer', '-FichierCle', FICHIER_CLE, '-EcrireSur', PAPIER, '-ComptePayara', process.env.USERDOMAIN + '\\' + process.env.USERNAME]);
    cleArchives = ((fs.existsSync(PAPIER) ? fs.readFileSync(PAPIER, 'utf8') : '').match(/^Cle : (\S+)/m) || [])[1] || '';
    const empreinte = (sortie7.match(/empreinte ([0-9A-F]{8})/) || [])[1] || '';
    const fichierCleTexte = fs.existsSync(FICHIER_CLE) ? fs.readFileSync(FICHIER_CLE, 'utf8') : '';
    await rafraichir();
    archivesTexte = await attendreTexte(p, '#secArchives', /Archives chiffrées\s*OUI/);
    let alerteC = await texte(p, '#secAlerte');
    ok('Clé installée par 7-cle-archives.ps1 : « Archives chiffrées OUI », empreinte et date affichées (jamais la clé), fichier DPAPI sans la clé, rappel « aucun essai de restauration réussi à ce jour », champ de vérification visible',
      cleArchives.length === 35 && empreinte.length === 8 && /Archives chiffrées\s*OUI/.test(archivesTexte) && archivesTexte.indexOf(empreinte) >= 0 && archivesTexte.indexOf(cleArchives) < 0 && /clé installée le/.test(archivesTexte)
      && fichierCleTexte.startsWith('# Prestige : cle des archives chiffree (DPAPI)') && fichierCleTexte.indexOf(cleArchives) < 0 && /aucun essai de restauration réussi à ce jour/.test(alerteC) && await visible('#secCleLigne'),
      sanitize(sortie7).replace(cleArchives, '***').slice(-300) + ' | ' + sanitize(archivesTexte).slice(0, 300));

    /* 12. verification de la copie de la cle : confirmation dans le bouton, second facteur, jamais la valeur */
    await remplir(p, '#secMdpSession', 'faux-mot-de-passe'); await remplir(p, '#secCleArchives', cleArchives);
    let armeCle = await confirmer(p, '#btnSecVerifierCle');
    let mCle = await attendreTexte(p, '#secMessage', /incorrect|conforme|différente/i, 60000);
    ok('Vérification de la clé refusée sans le bon mot de passe de session : journal CLE_ARCHIVES REFUSE, champ de clé vidé', /Confirmer/.test(armeCle) && /incorrect/.test(mCle) && /CLE_ARCHIVES REFUSE mot de passe de session/.test(journal())
      && await valeur(p, '#secCleArchives') === '', sanitize(armeCle + ' | ' + mCle));
    await remplir(p, '#secMdpSession', 'e2etest'); await remplir(p, '#secCleArchives', cleArchives.slice(0, -1) + (cleArchives.endsWith('A') ? 'B' : 'A'));
    armeCle = await confirmer(p, '#btnSecVerifierCle');
    mCle = await attendreTexte(p, '#secMessage', /conforme|différente/i, 60000);
    ok('Mauvaise copie de la clé : « différente », empreinte attendue seule dans le message, journal CLE_ARCHIVES REFUSE', /Confirmer/.test(armeCle) && /différente/.test(mCle) && mCle.indexOf(empreinte) >= 0 && mCle.indexOf(cleArchives) < 0
      && /CLE_ARCHIVES REFUSE clé saisie différente/.test(journal()), sanitize(mCle));
    await remplir(p, '#secMdpSession', 'e2etest'); await remplir(p, '#secCleArchives', ' ' + cleArchives.replace(/-/g, '- ') + ' ');
    armeCle = await confirmer(p, '#btnSecVerifierCle');
    mCle = await attendreTexte(p, '#secMessage', /conforme|différente/i, 60000);
    ok('Bonne copie de la clé (espaces tolérés, tirets et casse comptent) : « conforme », journal CLE_ARCHIVES OK, aucune valeur de clé dans le journal ni le message, champs vidés', /Confirmer/.test(armeCle) && /conforme/.test(mCle) && mCle.indexOf(empreinte) >= 0
      && /CLE_ARCHIVES OK copie de la clé vérifiée, conforme/.test(journal()) && journal().indexOf(cleArchives) < 0 && mCle.indexOf(cleArchives) < 0 && await valeur(p, '#secCleArchives') === '' && await valeur(p, '#secMdpSession') === '', sanitize(mCle + ' | ' + journal().split('\n').pop()));

    /* 13. essai de restauration (consigne par le script 6 dans t_securite_journal) : vieux, puis recent */
    exec("INSERT INTO t_securite_journal (dt_DATE, str_LOGIN, str_ACTION, str_RESULTAT, str_DETAIL) VALUES (DATE_SUB(NOW(), INTERVAL 40 DAY), 'e2e@poste', 'ESSAI_RESTAURATION', 'OK', '6-essai-restauration.ps1, 30 s : essai e2e (chiffree)')");
    const vieux = q("SELECT DATE_FORMAT(DATE_SUB(NOW(), INTERVAL 40 DAY), '%Y-%m-%d')");
    await rafraichir();
    archivesTexte = await attendreTexte(p, '#secArchives', new RegExp(vieux));
    alerteC = await texte(p, '#secAlerte');
    ok('Essai de restauration vieux de 40 jours : date et auteur affichés, rappel « aucun essai réussi depuis le … » (obligatoire chaque mois), prochain dépassé', archivesTexte.indexOf(vieux) >= 0 && /e2e@poste/.test(archivesTexte)
      && new RegExp('aucun essai de restauration réussi depuis le ' + vieux).test(alerteC) && /obligatoire chaque mois/.test(archivesTexte), sanitize(alerteC + ' | ' + archivesTexte).slice(0, 600));
    exec("INSERT INTO t_securite_journal (dt_DATE, str_LOGIN, str_ACTION, str_RESULTAT, str_DETAIL) VALUES (DATE_SUB(NOW(), INTERVAL 1 HOUR), 'e2e@poste', 'ESSAI_RESTAURATION', 'OK', '6-essai-restauration.ps1, 28 s : essai e2e (chiffree)')");
    const recent = q("SELECT DATE_FORMAT(DATE_SUB(NOW(), INTERVAL 1 HOUR), '%Y-%m-%d')"), prochain = q("SELECT DATE_FORMAT(DATE_ADD(DATE_SUB(NOW(), INTERVAL 1 HOUR), INTERVAL 31 DAY), '%Y-%m-%d')");
    await rafraichir();
    archivesTexte = await attendreTexte(p, '#secArchives', new RegExp('prochain au plus tard le ' + prochain));
    alerteC = await texte(p, '#secAlerte');
    ok('Essai récent : date affichée, plus de rappel, « prochain au plus tard le » à 31 jours', archivesTexte.indexOf(recent) >= 0 && !/essai de restauration réussi/.test(alerteC) && new RegExp('prochain au plus tard le ' + prochain).test(archivesTexte), sanitize(alerteC + ' | ' + archivesTexte).slice(0, 600));

    /* 14. sauvegarde integree chiffree avec la cle du serveur ; relue par le script de l'officine ; valorisation */
    const t1 = Date.now();
    ls = await sauvegarder();
    console.log('      sauvegarde chiffrée : ' + Math.round((Date.now() - t1) / 1000) + ' s, ' + ls.tailleMo + ' Mo');
    ok('À 1 avec la clé, « Sauvegarder maintenant » : sauvegarde réussie, fichier .sql.gz.aes (en-tête PRSTAES1), cadenas dans l\'historique, « 1 bis » (déchiffrer d\'abord) dans la marche à suivre, pas de .partiel',
      ls.statut === 'REUSSIE' && /\.sql\.gz\.aes$/.test(ls.fichier) && ls.enTete.toString('ascii') === 'PRSTAES1' && ls.chiffree === true && ls.cadenas >= 1 && /1 bis\. Archive chiffrée/.test(ls.restaurer) && !/Archive non chiffrée/.test(ls.message)
      && !fs.readdirSync(SAUVEGARDES).some((f) => /partiel/.test(f)), JSON.stringify(ls.message) + ' ' + ls.fichier + ' ' + fs.readdirSync(SAUVEGARDES).join(','));
    const clair = path.join(TMP, 'archive-dechiffree.sql.gz');
    const sortieD = ls.chemin ? powershell(['-Command', ". '" + path.join(OFFICINE, 'chiffrement-archives.ps1') + "'; Dechiffrer-Fichier '" + ls.chemin + "' '" + clair + "' (Lire-CleArchives '" + FICHIER_CLE + "') | Out-Null"]) : 'pas de fichier';
    const lu = !fs.existsSync(clair) ? { tables: 0, fin: '' } : await new Promise((fini, echec) => {
      const r = { tables: 0, fin: '' };
      const rl = require('readline').createInterface({ input: fs.createReadStream(clair).pipe(zlib.createGunzip()).on('error', echec), crlfDelay: Infinity });
      rl.on('line', (l) => { if (l.startsWith('CREATE TABLE `')) { r.tables++; } if (l.trim()) { r.fin = l.slice(0, 120); } });
      rl.on('close', () => fini(r));
    }).catch((e) => ({ tables: 0, fin: String(e.message) }));
    const tables = Number(q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'"));
    ok('… archive déchiffrée par le script de l\'officine (clé du serveur) : sauvegarde complète (toutes les tables, « Dump completed »)', lu.tables === tables && /Dump completed/.test(lu.fin), lu.tables + '/' + tables + ' tables, fin : ' + lu.fin + ' ' + sanitize(sortieD).slice(0, 200));
    fs.rmSync(clair, { force: true });
    await p.click('.supportserveur .sauv-valoriser >> nth=0');
    await p.waitForFunction((s) => { const g = Ext.ComponentQuery.query(s)[0]; return g && g.isVisible(true) && g.getStore().getCount() > 0; }, SV('#sauvValoListe'), { timeout: 900000, polling: 2000 }).catch(() => {});
    const valoEntete = await texteBrut(SV('#sauvValoEntete'));
    ok('Valorisation du stock sur l\'archive chiffrée : déchiffrée par la clé du serveur, lignes affichées, aucun message d\'archive altérée',
      (await p.evaluate((s) => { const g = Ext.ComponentQuery.query(s)[0]; return g ? g.getStore().getCount() : 0; }, SV('#sauvValoListe'))) > 0 && !/interrompu|altérée|incorrecte|Sauvegarde chiffrée :/.test(valoEntete), sanitize(valoEntete).slice(0, 300));
    await p.click('.supportserveur .x-tab:has-text("Sécurité")');
    await rafraichir();
    archivesTexte = await attendreTexte(p, '#secArchives', /Dernière sauvegarde intégrée\s*CHIFFRÉE/);
    ok('… onglet Sécurité : « Dernière sauvegarde intégrée CHIFFRÉE » avec le nom du fichier .aes', /Dernière sauvegarde intégrée\s*CHIFFRÉE/.test(archivesTexte) && archivesTexte.indexOf(ls.fichier) >= 0, sanitize(archivesTexte).slice(0, 400));

    /* 9. aucun secret nulle part (le journal a tourne a chaque redemarrage : tous les fichiers ecrits depuis le debut) */
    const j = fs.readdirSync(path.dirname(LOG)).filter((f) => /^server\.log/.test(f) && fs.statSync(path.join(path.dirname(LOG), f)).mtimeMs >= debutTest)
      .map((f) => fs.readFileSync(path.join(path.dirname(LOG), f), 'utf8')).join('\n');
    const secrets = [P0, PA, P2, P3, P4].concat(generes, cleArchives ? [cleArchives] : []);
    const fuite = (t) => secrets.find((s) => t.indexOf(s) >= 0);
    ok('Aucun mot de passe (comptes d\'essai, générés, saisis, compte de rotation) ni clé des archives dans server.log, ni ordre ALTER USER avec sa valeur, ni fichier d\'alias',
      !fuite(j) && !/IDENTIFIED BY '[^*]/.test(j) && !/AS_ADMIN_ALIASPASSWORD=/.test(j) && j.indexOf(ADMIN + "'@") < 0 && !/password=(?!\*\*\*)[^\s"&*${]+/i.test(j), (fuite(j) ? 'fuite' : 'ok') + ' ' + j.length + ' octets');
    ok('… journal du serveur bien lu malgré ses rotations', j.length > 10000, j.length + ' octets');
    ok('Aucun mot de passe ni clé des archives dans les réponses de l\'API de sécurité, ni dans la table t_securite_journal', !reponses.some((t) => fuite(t)) && !fuite(journal()) && reponses.length > 5 && cleArchives.length === 35, reponses.length + ' réponses');
    ok('Aucune fenêtre, aucune erreur JavaScript', dialogues.length === 0 && err.length === 0, dialogues.concat(err).join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    droit.remettre();
    await b.close().catch(() => {});
    /* pool remis sur le compte d'origine, alias retire, parametres et journal remis, comptes et fichiers du test retires */
    let remise = '';
    /* lot 4.C : fichier de cle (droits SYSTEM / administrateurs / compte de Payara) rendu supprimable, sauvegardes du test retirees */
    try { if (fs.existsSync(FICHIER_CLE)) { execFileSync('icacls', [FICHIER_CLE, '/grant', process.env.USERNAME + ':F'], { stdio: 'ignore' }); } } catch (e) { remise += ' cle:' + e.message; }
    try { setPool('password', pool0.password); setPool('user', pool0.user); if (pool0.databaseName !== BASE) { setPool('databaseName', pool0.databaseName); } } catch (e) { remise += ' pool:' + e.message; }
    try { asadmin('delete-password-alias', ALIAS); } catch (e) { remise += ' alias:' + (e.stderr || e.message); }
    try { flush(); } catch (e) { remise += ' flush:' + e.message; }
    const redemarreFin = await redemarrerDomaine();
    exec("DELETE FROM t_parameters WHERE str_KEY IN ('" + CLES.join("','") + "');"
      + (reglagesAvant && reglagesAvant !== 'NULL' ? reglagesAvant.split('|').map((kv) => { const i = kv.indexOf('=');
        return "INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED) VALUES ('" + kv.slice(0, i) + "', '" + kv.slice(i + 1).replace(/\\/g, '\\\\').replace(/'/g, "''") + "', 'Sécurité de la base', 'SYSTEME', 'enable', NOW());"; }).join('') : '')
      + 'DELETE FROM t_securite_journal WHERE id > ' + idJournal + ';' + 'DELETE FROM t_sauvegarde WHERE id > ' + idSauvegarde + ';'
      + "DROP USER IF EXISTS '" + APP + "'@'localhost'; DROP USER IF EXISTS '" + ADMIN + "'@'localhost';");
    fs.rmSync(TMP, { recursive: true, force: true });
    const poolFin = pool();
    const fin = Date.now() + 20000;
    while ((poolFin.user !== pool0.user || poolFin.password !== pool0.password || poolFin.databaseName !== pool0.databaseName) && Date.now() < fin) { execFileSync('cmd', ['/c', 'timeout', '/t', '1', '/nobreak'], { stdio: 'ignore' }); Object.assign(poolFin, pool()); }
    ok('Pool remis sur son compte d\'origine (domain.xml identique), Payara redémarré et Prestige répond, alias retiré, paramètres, journal, comptes et fichiers du test retirés', poolFin.user === pool0.user && poolFin.password === pool0.password && poolFin.databaseName === pool0.databaseName && redemarreFin && await repond() && !/prestige-db/.test(asadmin('list-password-aliases'))
      && !fs.existsSync(TMP) && q("SELECT COUNT(*) FROM mysql.user WHERE User IN ('" + APP + "', '" + ADMIN + "')") === '0'
      && q("SELECT COALESCE(GROUP_CONCAT(CONCAT(str_KEY, '=', str_VALUE) ORDER BY str_KEY SEPARATOR '|'), 'NULL') FROM t_parameters WHERE str_KEY IN ('" + CLES.join("','") + "')") === (reglagesAvant || 'NULL')
      && q('SELECT COALESCE(MAX(id), 0) FROM t_securite_journal') === String(idJournal) && q('SELECT COALESCE(MAX(id), 0) FROM t_sauvegarde') === String(idSauvegarde), remise || 'ok');
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
