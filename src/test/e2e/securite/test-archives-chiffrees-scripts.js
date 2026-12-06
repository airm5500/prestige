/* ARCHIVES DE SAUVEGARDE CHIFFREES (cas 4, lot 4.C) : les vrais scripts de l'officine, sur deux instances MariaDB
 * JETABLES creees par le test (ports 3327 origine avec journal binaire, 3328 cible de restauration), jamais sur la base
 * de travail ni sur un serveur Payara. Windows seulement (DPAPI, PowerShell 5).
 *  - script 2 -CreerCompte : compte de sauvegarde, fichier d'options chiffre, droit d'insertion au journal de securite ;
 *  - a 0 : scripts 3 et 4 inchanges (archive .sql.zst en clair, journal copie tel quel, code 0) ;
 *  - a 1 sans cle : archive en clair, code 2, ligne ARCHIVE_NON_CHIFFREE au journal (scripts 3 et 4) ;
 *  - script 7 : installation (cle ecrite une fois sur un support, jamais affichee ensuite), -Lire, -Verifier bonne et
 *    mauvaise cle, refus de remplacer sans -Remplacer ;
 *  - a 1 avec cle : archive .sql.zst.aes (et .sql.rar.aes), rien en clair, dossier prive vide, longueur en clair notee,
 *    rappel d'essai de restauration ; journal binaire chiffre .aes, copie reconnue au second passage ;
 *  - script 6 : dechiffre avec la cle saisie, restaure sur la cible, rejoue le journal (vente faite apres la sauvegarde
 *    retrouvee), compare, consigne ESSAI_RESTAURATION OK ; mauvaise cle : ECHEC consigne, rien ne reste ;
 *  - rotation : archives .aes et claires d'une meme base traitees ensemble ;
 *  - la cle n'apparait dans aucun journal, aucune sortie, aucune table ; tout est retire a la fin.
 * Reglages : MARIADB_BIN (dossier bin de MariaDB), WINRAR (dossier de WinRAR) ; ports 3327/3328 libres.
 */
const ENV_E2E = require('../outils/poste');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 1500) + ']' : '')); }
if (!ENV_E2E.WINDOWS) { console.log('Test Windows seulement (DPAPI, PowerShell) : rien a faire ici.'); process.exit(0); }
const RACINE = path.resolve(__dirname, '..', '..', '..', '..');
const OFFICINE = path.join(RACINE, 'outils', 'officine');
const BIN = process.env.MARIADB_BIN || 'D:\\Program Files\\MariaDB 10.6\\bin';
const WINRAR = process.env.WINRAR || 'C:\\Program Files\\WinRAR';
const TMP = path.join(os.tmpdir(), 'e2e-archives-chiffrees');
const PORT_A = 3327, PORT_B = 3328;
const BASE = 'essai_archives';
const COMPTE = 'prestige_sauvegarde_e2e';
const SAUVEGARDES = path.join(TMP, 'sauvegardes'), COPIE = path.join(TMP, 'copie'), JOURNAL = path.join(TMP, 'journal-binaire');
const FICHIER_OPTIONS = path.join(TMP, 'sauvegarde.cnf'), FICHIER_CLE = path.join(TMP, 'archives.cle'), PAPIER = path.join(TMP, 'cle-papier.txt');
const PRIVE = path.join(process.env.ProgramData, 'Prestige', 'prive');
const MOI = process.env.USERDOMAIN + '\\' + process.env.USERNAME;
const sanitize = (s) => String(s || '').replace(/\s+/g, ' ');
const procs = [];
/* chemin sans zstd (Poppler de winget) : le script 3 passe alors par RAR */
const PATH_SANS_ZSTD = process.env.PATH.split(path.delimiter).filter((d) => !/poppler/i.test(d)).join(path.delimiter);

function ps(script, args, options) {
  const o = Object.assign({ encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000 }, options || {});
  try {
    const sortie = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(OFFICINE, script)].concat(args), o);
    return { code: 0, sortie };
  } catch (e) {
    return { code: e.status === null ? -1 : e.status, sortie: String(e.stdout || '') + String(e.stderr || '') };
  }
}
/* SecureString passee a un script : construite dans PowerShell depuis une variable d'environnement, jamais en ligne de commande */
function psAvecCle(script, args, cle, options) {
  const o = Object.assign({ encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 600000, env: Object.assign({}, process.env, { E2E_CLE: cle }) }, options || {});
  const ordre = "& '" + path.join(OFFICINE, script) + "' " + args.map((a) => /^-[A-Za-z]\w*$/.test(String(a)) ? a : "'" + String(a).replace(/'/g, "''") + "'").join(' ')
    + ' -Cle (ConvertTo-SecureString $env:E2E_CLE -AsPlainText -Force); exit $LASTEXITCODE';
  try { return { code: 0, sortie: execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ordre], o) }; } catch (e) { return { code: e.status === null ? -1 : e.status, sortie: String(e.stdout || '') + String(e.stderr || '') }; }
}
const client = (port, base, sql, options) => execFileSync(path.join(BIN, 'mariadb.exe'), ['--host=127.0.0.1', '--port=' + port, '-u', 'root', '--default-character-set=utf8mb4'].concat(base ? [base] : []).concat(['-sN', '-e', sql]), Object.assign({ encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }, options || {})).trim();
const qA = (sql) => client(PORT_A, BASE, sql), qB = (sql) => client(PORT_B, BASE, sql);
const portLibre = (port) => new Promise((r) => { const s = net.createServer(); s.once('error', () => r(false)); s.listen(port, '127.0.0.1', () => s.close(() => r(true))); });
const sommeil = (ms) => new Promise((r) => setTimeout(r, ms));
/* les archives du script 3 sont nommees a la minute : deux sauvegardes dans la meme minute se heurtent (comme sur le serveur) */
let minuteSauvegarde = '';
const nouvelleMinute = async () => { while (new Date().toISOString().slice(0, 16) === minuteSauvegarde || new Date().getSeconds() > 50) { await sommeil(1000); } minuteSauvegarde = new Date().toISOString().slice(0, 16); };

async function instance(nom, port, binlog) {
  const data = path.join(TMP, nom);
  execFileSync(path.join(BIN, 'mariadb-install-db.exe'), ['--datadir=' + data, '--port=' + port, '--skip-networking=0', '--silent'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const args = ['--defaults-file=' + path.join(data, 'my.ini'), '--port=' + port, '--bind-address=127.0.0.1', '--console', '--innodb-buffer-pool-size=64M', '--skip-name-resolve=0'];
  if (binlog) { args.push('--log-bin=' + path.join(data, 'prestige-bin').replace(/\\/g, '/'), '--server-id=' + port, '--binlog-format=ROW'); }
  const p = spawn(path.join(BIN, 'mariadbd.exe'), args, { stdio: 'ignore', windowsHide: true });
  procs.push(p);
  for (let i = 0; i < 60; i++) { await sommeil(1000); try { client(port, '', 'SELECT 1'); return data; } catch (e) { /* pas encore pret */ } }
  throw new Error('instance ' + nom + ' sur ' + port + ' ne repond pas');
}
function tuer() {
  for (const p of procs) { try { execFileSync('taskkill', ['/PID', String(p.pid), '/F', '/T'], { stdio: 'ignore' }); } catch (e) { /* deja mort */ } }
}
const journal = () => { try { return qA("SELECT CONCAT(str_ACTION, ' ', str_RESULTAT, ' ', COALESCE(str_DETAIL, '')) FROM t_securite_journal ORDER BY id"); } catch (e) { return ''; } };
const parametre = (v) => qA("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = 'KEY_SECURITE_BASE'");
const lire = (f) => fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
const fichiersPrives = () => fs.existsSync(PRIVE) ? fs.readdirSync(PRIVE).filter((f) => /^(options-|essai-)/.test(f) || /\.rar$/.test(f)) : [];
const archives = (dossier) => fs.existsSync(dossier) ? fs.readdirSync(dossier).filter((f) => /\.sql\./.test(f)).sort() : [];
const debutFichier = (f, n) => { const fd = fs.openSync(f, 'r'); const b = Buffer.alloc(n); const lu = fs.readSync(fd, b, 0, n, 0); fs.closeSync(fd); return b.slice(0, lu); };

(async () => {
  let cle = '', sorties = '';
  const garder = (r) => { sorties += '\n' + r.sortie; return r; };
  try {
    if (!(await portLibre(PORT_A)) || !(await portLibre(PORT_B))) { console.log('Ports ' + PORT_A + '/' + PORT_B + ' occupes : rien a faire ici.'); process.exit(0); }
    fs.rmSync(TMP, { recursive: true, force: true });
    fs.mkdirSync(TMP, { recursive: true });
    const dataA = await instance('origine', PORT_A, true);
    await instance('cible', PORT_B, false);
    /* base d'essai : parametres, journal de securite (comme V7.2.39), ventes et une table de donnees */
    client(PORT_A, '', 'CREATE DATABASE ' + BASE + ' CHARACTER SET utf8mb4');
    qA("CREATE TABLE t_parameters (str_KEY VARCHAR(100) PRIMARY KEY, str_VALUE VARCHAR(500), str_DESCRIPTION VARCHAR(500), str_TYPE VARCHAR(50), str_STATUT VARCHAR(20), dt_CREATED DATETIME, dt_UPDATED DATETIME);"
      + " INSERT INTO t_parameters VALUES ('KEY_SECURITE_BASE', '0', 'essai', 'SYSTEME', 'enable', NOW(), NOW());"
      + " CREATE TABLE t_securite_journal (id BIGINT NOT NULL AUTO_INCREMENT, dt_DATE DATETIME NOT NULL, str_LOGIN VARCHAR(100) NOT NULL, str_ACTION VARCHAR(40) NOT NULL, str_RESULTAT VARCHAR(20) NOT NULL, str_DETAIL VARCHAR(1000) NULL, PRIMARY KEY (id));"
      + " CREATE TABLE t_preenregistrement (id INT PRIMARY KEY AUTO_INCREMENT, str_STATUT VARCHAR(20), dt_UPDATED DATETIME, int_PRICE INT);"
      + " CREATE TABLE t_famille (id INT PRIMARY KEY AUTO_INCREMENT, str_NAME VARCHAR(200), int_PRICE INT);"
      + " INSERT INTO t_famille (str_NAME, int_PRICE) SELECT CONCAT('produit ', seq), seq * 7 FROM seq_1_to_3000;"
      + " INSERT INTO t_preenregistrement (str_STATUT, dt_UPDATED, int_PRICE) VALUES ('is_Closed', NOW(), 1500), ('is_Closed', NOW(), 2500), ('is_Pending', NOW(), 99);");
    const optionsRoot = path.join(TMP, 'root-A.cnf'), optionsCible = path.join(TMP, 'root-B.cnf');
    fs.writeFileSync(optionsRoot, '[client]\nuser=root\nhost=127.0.0.1\nport=' + PORT_A + '\n');
    fs.writeFileSync(optionsCible, '[client]\nuser=root\nhost=127.0.0.1\nport=' + PORT_B + '\n');
    fs.copyFileSync(path.join(dataA, 'my.ini'), path.join(TMP, 'my.ini'));

    /* 1. script 2 : compte de sauvegarde, fichier chiffre, droit d'insertion au journal */
    let r = garder(ps('2-configurer-mariadb.ps1', ['-Ini', path.join(TMP, 'my.ini'), '-DossierJournal', path.join(TMP, 'journal-ini'), '-SansMemoire', '-CreerCompte', '-Compte', COMPTE, '-Port', String(PORT_A), '-Base', BASE,
      '-OptionsRoot', optionsRoot, '-FichierOptions', FICHIER_OPTIONS, '-ComptePayara', MOI]));
    const grants = client(PORT_A, '', "SHOW GRANTS FOR '" + COMPTE + "'@'localhost'");
    const tableVue = qA("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = '" + BASE + "' AND TABLE_NAME = 't_securite_journal'");
    ok('Script 2 -CreerCompte : compte dédié, fichier d\'options chiffré, droit INSERT sur t_securite_journal seulement (jamais sur t_parameters)', r.code === 0 && /options chiffrees/.test(r.sortie) && lire(FICHIER_OPTIONS).startsWith('# Prestige : identifiants')
      && new RegExp('GRANT INSERT ON `' + BASE + '`.`t_securite_journal`').test(grants) && !/t_parameters/.test(grants) && !/GRANT ALL PRIVILEGES ON \*\.\*/.test(grants), 'droits : ' + sanitize(grants).replace(/PASSWORD '[^']*'/g, "PASSWORD '***'") + ' | table vue : ' + tableVue + ' | ' + sanitize(r.sortie).slice(-400));

    const commun3 = ['-Bases', BASE, '-Destination', SAUVEGARDES, '-CopieVers', COPIE, '-FichierOptions', FICHIER_OPTIONS, '-BinMariaDB', BIN, '-Rar', path.join(WINRAR, 'Rar.exe'), '-FichierCle', FICHIER_CLE];
    const commun4 = ['-Destination', JOURNAL, '-CopieVers', path.join(COPIE, 'journal-binaire'), '-FichierOptions', FICHIER_OPTIONS, '-Client', path.join(BIN, 'mariadb.exe'), '-Base', BASE, '-FichierCle', FICHIER_CLE];

    /* 2. a 0 : comme avant */
    await nouvelleMinute();
    r = garder(ps('3-sauvegarde-complete.ps1', commun3));
    let a = archives(SAUVEGARDES);
    const c0 = [r.code === 0, a.length === 1, /\.sql\.zst$/.test(a[0] || ''), a.length === 1 && debutFichier(path.join(SAUVEGARDES, a[0]), 4).readUInt32LE(0) === 0xFD2FB528,
      archives(COPIE).join() === a.join(), journal() === '', !/, chiffree \(|AVERTISSEMENT|RAPPEL/.test(lire(path.join(SAUVEGARDES, 'sauvegarde.log')))];
    ok('À 0 : script 3 inchangé, archive .sql.zst en clair (zstd en tête), copie faite, code 0, rien au journal de sécurité', c0.every((x) => x),
      'conditions ' + c0.map((x) => (x ? 1 : 0)).join('') + ' archives ' + a.join(',') + ' journal [' + sanitize(journal()) + '] log [' + sanitize(lire(path.join(SAUVEGARDES, 'sauvegarde.log'))) + '] ' + sanitize(r.sortie));
    r = garder(ps('4-copier-journal.ps1', commun4));
    let j = fs.readdirSync(JOURNAL).filter((f) => /\.\d{6}/.test(f));
    ok('À 0 : script 4 inchangé, journal copié tel quel (pas de .aes), code 0', r.code === 0 && j.length >= 1 && j.every((f) => /\.\d{6}$/.test(f)) && journal() === '', sanitize(r.sortie) + ' | ' + j.join(','));

    /* 3. a 1 sans cle */
    parametre('1');
    await nouvelleMinute();
    r = garder(ps('3-sauvegarde-complete.ps1', commun3));
    a = archives(SAUVEGARDES);
    ok('À 1 sans clé : script 3 fait l\'archive en clair, code 2, AVERTISSEMENT dans sauvegarde.log, ligne ARCHIVE_NON_CHIFFREE au journal de sécurité', r.code === 2 && a.length === 2 && a.every((f) => /\.sql\.zst$/.test(f))
      && /AVERTISSEMENT.*NON chiffree.*7-cle-archives/.test(lire(path.join(SAUVEGARDES, 'sauvegarde.log'))) && /ARCHIVE_NON_CHIFFREE ECHEC 3-sauvegarde-complete/.test(journal()), sanitize(r.sortie) + ' | ' + sanitize(journal()));
    r = garder(ps('4-copier-journal.ps1', commun4));
    ok('À 1 sans clé : script 4 copie en clair, code 2, ligne ARCHIVE_NON_CHIFFREE', r.code === 2 && /ARCHIVE_NON_CHIFFREE ECHEC 4-copier-journal/.test(journal()), sanitize(r.sortie));

    /* 4. script 7 : installation, lecture, verification */
    r = garder(ps('7-cle-archives.ps1', ['-Installer', '-FichierCle', FICHIER_CLE, '-ComptePayara', MOI, '-EcrireSur', PAPIER]));
    const papier = lire(PAPIER);
    cle = (papier.match(/^Cle : (\S+)/m) || [])[1] || '';
    const empreinte = (papier.match(/^Empreinte : (\w+)/m) || [])[1] || '';
    fs.rmSync(PAPIER, { force: true });
    const etatCle = lire(FICHIER_CLE);
    ok('Script 7 -Installer : clé de 6 groupes de 5 écrite une fois sur le support (-EcrireSur) avec son empreinte, jamais affichée ; fichier DPAPI avec en-tête, empreinte et date, sans la clé', r.code === 0 && /^[A-Z2-9]{5}(-[A-Z2-9]{5}){5}$/.test(cle)
      && /^[0-9A-F]{8}$/.test(empreinte) && r.sortie.indexOf(cle) < 0 && etatCle.startsWith('# Prestige : cle des archives chiffree (DPAPI)') && etatCle.indexOf('# empreinte: ' + empreinte) >= 0 && /# installee le: \d{4}-/.test(etatCle)
      && etatCle.indexOf(cle) < 0 && etatCle.indexOf(cle.slice(0, 5)) < 0, sanitize(r.sortie));
    r = garder(ps('7-cle-archives.ps1', ['-Lire', '-FichierCle', FICHIER_CLE]));
    ok('Script 7 -Lire : installée, empreinte et date, sans la clé', r.code === 0 && /installee/.test(r.sortie) && r.sortie.indexOf(empreinte) >= 0 && r.sortie.indexOf(cle) < 0, sanitize(r.sortie));
    r = garder(psAvecCle('7-cle-archives.ps1', ['-Verifier', '-FichierCle', FICHIER_CLE], cle));
    const r2 = garder(psAvecCle('7-cle-archives.ps1', ['-Verifier', '-FichierCle', FICHIER_CLE], cle.slice(0, -1) + (cle.endsWith('A') ? 'B' : 'A')));
    ok('Script 7 -Verifier : bonne clé « conforme » (code 0), mauvaise clé « DIFFERENTE » (code 1), rien d\'autre que l\'empreinte', r.code === 0 && /conforme/.test(r.sortie) && r2.code === 1 && /DIFFERENTE/.test(r2.sortie) && (r.sortie + r2.sortie).indexOf(cle) < 0, sanitize(r.sortie + ' | ' + r2.sortie));
    r = garder(ps('7-cle-archives.ps1', ['-Installer', '-FichierCle', FICHIER_CLE]));
    ok('Script 7 -Installer sans -Remplacer : refus, la clé reste', r.code !== 0 && /deja installee/.test(r.sortie) && lire(FICHIER_CLE) === etatCle, sanitize(r.sortie));

    /* 5. a 1 avec cle : RAR (sans zstd dans le PATH) puis zstd */
    r = garder(ps('3-sauvegarde-complete.ps1', commun3, { env: Object.assign({}, process.env, { PATH: PATH_SANS_ZSTD }) }));
    a = archives(SAUVEGARDES);
    const rar = a.find((f) => /\.sql\.rar\.aes$/.test(f));
    ok('À 1 avec clé, voie RAR : archive .sql.rar.aes chiffrée (en-tête PRSTAES1), aucun .rar en clair nulle part, dossier privé vide, code 0', r.code === 0 && !!rar && debutFichier(path.join(SAUVEGARDES, rar), 8).toString('ascii') === 'PRSTAES1'
      && !a.some((f) => /\.rar$/.test(f)) && !archives(COPIE).some((f) => /\.rar$/.test(f)) && fichiersPrives().length === 0, sanitize(r.sortie) + ' | ' + a.join(','));
    await nouvelleMinute(); /* nom horodate a la minute : la suivante doit etre la plus recente */
    r = garder(ps('3-sauvegarde-complete.ps1', commun3));
    a = archives(SAUVEGARDES);
    const zst = a.filter((f) => /\.sql\.zst\.aes$/.test(f)).sort().pop();
    const log3 = lire(path.join(SAUVEGARDES, 'sauvegarde.log'));
    ok('À 1 avec clé, voie zstd : archive .sql.zst.aes chiffrée à la volée, copie identique, longueur en clair notée, « chiffree (empreinte …) » et RAPPEL d\'essai dans sauvegarde.log, code 0', r.code === 0 && !!zst
      && debutFichier(path.join(SAUVEGARDES, zst), 8).toString('ascii') === 'PRSTAES1' && fs.statSync(path.join(COPIE, zst)).size === fs.statSync(path.join(SAUVEGARDES, zst)).size
      && new RegExp(zst.replace(/[.\\]/g, '\\$&') + ', [\\d.]+ Mo, \\d+ s, chiffree \\(empreinte de la cle ' + empreinte + '\\)').test(log3) && /RAPPEL, aucun essai de restauration reussi a ce jour/.test(log3) && fichiersPrives().length === 0, sanitize(r.sortie));
    const chiffre = fs.readFileSync(path.join(SAUVEGARDES, zst));
    ok('… l\'archive chiffrée ne contient ni en-tête zstd, ni texte SQL, ni la clé', chiffre.readUInt32LE(0) !== 0xFD2FB528 && chiffre.indexOf('INSERT INTO') < 0 && chiffre.indexOf('produit 1') < 0 && chiffre.indexOf(cle) < 0);

    /* 6. vente apres la sauvegarde, journal chiffre */
    qA("INSERT INTO t_preenregistrement (str_STATUT, dt_UPDATED, int_PRICE) VALUES ('is_Closed', NOW(), 4000)");
    r = garder(ps('4-copier-journal.ps1', commun4));
    j = fs.readdirSync(JOURNAL).filter((f) => /\.\d{6}(\.aes)?$/.test(f));
    const aes = j.filter((f) => /\.aes$/.test(f));
    const r4b = garder(ps('4-copier-journal.ps1', commun4));
    const j2 = fs.readdirSync(JOURNAL).filter((f) => /\.\d{6}\.aes$/.test(f));
    ok('Script 4 à 1 avec clé : fichiers de journal chiffrés .aes (en-tête PRSTAES1), « chiffre (empreinte …) », code 0 ; second passage : copies reconnues (1 seul nouveau fichier, celui fermé par le FLUSH)', r.code === 0 && aes.length >= 1
      && aes.every((f) => debutFichier(path.join(JOURNAL, f), 8).toString('ascii') === 'PRSTAES1') && new RegExp('chiffre \\(empreinte de la cle ' + empreinte + '\\)').test(lire(path.join(JOURNAL, 'journal.log')))
      && r4b.code === 0 && j2.length === aes.length + 1 && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d 1 fichier\(s\) copie\(s\)/m.test(r4b.sortie), sanitize(r.sortie + ' | ' + r4b.sortie) + ' | ' + j.join(','));

    /* 7. script 6 : restauration avec la cle saisie */
    const jusqua = qA("SELECT DATE_FORMAT(DATE_ADD(NOW(), INTERVAL 2 SECOND), '%Y-%m-%d %H:%i:%s')");
    await sommeil(2500);
    const commun6 = ['-Base', BASE, '-OptionsCible', optionsCible, '-OptionsOrigine', FICHIER_OPTIONS, '-Sauvegardes', SAUVEGARDES, '-Journal', JOURNAL, '-Jusqua', jusqua, '-BinMariaDB', BIN, '-UnRar', path.join(WINRAR, 'UnRAR.exe'), '-FichierCle', FICHIER_CLE];
    r = garder(psAvecCle('6-essai-restauration.ps1', commun6, cle));
    const ventesA = qA("SELECT CONCAT(COUNT(*), '/', SUM(int_PRICE)) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed'");
    let ventesB = ''; try { ventesB = qB("SELECT CONCAT(COUNT(*), '/', SUM(int_PRICE)) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed'"); } catch (e) { ventesB = 'absente'; }
    const log6 = lire(path.join(SAUVEGARDES, 'essai-restauration.log'));
    ok('Script 6 avec la clé saisie : archive déchiffrée, base restaurée sur la cible, journal rejoué (la vente faite après la sauvegarde est retrouvée : 3 ventes, 8000), « restauration conforme », code 0', r.code === 0 && /chiffree/.test(r.sortie) && /restauration conforme/.test(r.sortie)
      && ventesA === '3/8000' && ventesB === '3/8000' && qB('SELECT COUNT(*) FROM t_famille') === '3000', sanitize(r.sortie) + ' | A ' + ventesA + ' B ' + ventesB);
    ok('… essai consigné : ESSAI_RESTAURATION OK au journal de sécurité (par le compte de sauvegarde) et dans essai-restauration.log ; rien ne reste dans le dossier privé', /ESSAI_RESTAURATION OK 6-essai-restauration\.ps1, \d+ s : sauvegarde .*\(chiffree\)/.test(journal())
      && /consigne dans le journal/.test(r.sortie) && /^\d{4}-.* OK en \d+ s : sauvegarde /m.test(log6) && fichiersPrives().length === 0, sanitize(journal()) + ' | ' + sanitize(log6));
    r = garder(psAvecCle('6-essai-restauration.ps1', commun6.concat(['-Remplacer']), cle.slice(0, -1) + (cle.endsWith('A') ? 'B' : 'A')));
    ok('Script 6 avec une mauvaise clé : « incorrecte », ESSAI_RESTAURATION ECHEC consigné, code 1, rien ne reste dans le dossier privé', r.code === 1 && /incorrecte ou archive alteree/.test(r.sortie) && /ESSAI_RESTAURATION ECHEC 6-essai-restauration.*incorrecte/.test(journal())
      && fichiersPrives().length === 0, sanitize(r.sortie));

    /* 8. l'essai recent coupe le rappel ; rotation sur archives claires et chiffrees */
    for (const [nom, jours] of [[BASE + '-20250101-1200.sql.zst.aes', 400], [BASE + '-20250102-1200.sql.zst.aes', 399], [BASE + '-20250103-1200.sql.zst', 398]]) {
      fs.writeFileSync(path.join(SAUVEGARDES, nom), 'vieux');
      const d = new Date(Date.now() - jours * 86400000); fs.utimesSync(path.join(SAUVEGARDES, nom), d, d);
    }
    r = garder(ps('3-sauvegarde-complete.ps1', commun3.concat(['-Rotation'])));
    a = archives(SAUVEGARDES);
    ok('Rotation : règle inchangée (une par semaine, une par mois) appliquée aux archives chiffrées comme aux claires : de la semaine de janvier 2025, seule la plus récente reste, les deux .aes plus anciennes sont retirées, les récentes restent',
      r.code === 0 && !a.some((f) => /2025010[12]/.test(f)) && a.some((f) => /20250103-1200\.sql\.zst$/.test(f)) && a.filter((f) => /2026/.test(f)).length >= 3, a.join(','));
    await nouvelleMinute();
    r = garder(ps('3-sauvegarde-complete.ps1', commun3));
    const log3b = lire(path.join(SAUVEGARDES, 'sauvegarde.log')).split(/\r?\n/).slice(-3).join('\n');
    ok('Après un essai de restauration réussi : plus de RAPPEL dans sauvegarde.log', r.code === 0 && !/RAPPEL/.test(log3b), sanitize(log3b));

    /* 9. aucun secret */
    const textes = [lire(path.join(SAUVEGARDES, 'sauvegarde.log')), lire(path.join(JOURNAL, 'journal.log')), log6, journal(), sorties, lire(FICHIER_CLE), lire(FICHIER_OPTIONS)].join('\n');
    ok('La clé des archives n\'apparaît ni dans les journaux des scripts, ni dans leurs sorties, ni dans t_securite_journal, ni dans les fichiers DPAPI', cle.length === 35 && textes.indexOf(cle) < 0 && textes.indexOf(cle.slice(6, 17)) < 0, textes.length + ' caractères examinés');
    ok('Le fichier de clé n\'est lisible que par SYSTEM, les administrateurs et le compte donné', /Syst|SYSTEM/.test(execFileSync('icacls', [FICHIER_CLE], { encoding: 'utf8' })) && !/Utilisateurs|Users:/.test(execFileSync('icacls', [FICHIER_CLE], { encoding: 'utf8' })), sanitize(execFileSync('icacls', [FICHIER_CLE], { encoding: 'utf8' })));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    tuer();
    await sommeil(1500);
    for (const f of [FICHIER_CLE, FICHIER_OPTIONS]) { if (fs.existsSync(f)) { try { execFileSync('icacls', [f, '/grant', MOI + ':F'], { stdio: 'ignore' }); } catch (e) { /* */ } } }
    for (let i = 0; i < 5 && fs.existsSync(TMP); i++) { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { await sommeil(1000); } }
    ok('Instances arrêtées, fichiers du test retirés (clé, options, archives, bases jetables), dossier privé sans reste', !fs.existsSync(TMP) && fichiersPrives().length === 0);
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
