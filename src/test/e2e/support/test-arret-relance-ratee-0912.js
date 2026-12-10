/* Support du 08/12 : une relance de domain3 ratee faute de memoire de la machine a laisse un hs_err_pid (« There is
 * insufficient memory for the Java Runtime Environment to continue »), ecrit APRES la fin de la session precedente. Le
 * chien de garde le rattachait a cette session : cause PLANTAGE_JVM (« Java s'est arrete sur une erreur interne ») au
 * lieu de la vraie cause. Le rapport donne la duree de vie de sa JVM (« elapsed time ») : une JVM demarree apres le
 * dernier signe de vie de la session n'est pas celle de la session.
 *
 * Par le vrai chemin, sur un domaine d'essai (jamais domain1), deux arrets :
 *  0. arret propre et relance du domaine (pas de redeploiement recent, qui ferait classer l'arret MISE_A_JOUR) ;
 *  A. un battement passe, la JVM est arretee de force ; un hs_err de relance ratee (JVM vieille de 2 s, ecrit apres
 *     l'arret) est pose dans config/ (dossier de travail de la JVM) ; relance : la session tombee n'est PAS classee PLANTAGE_JVM ;
 *  B. idem, mais le hs_err est celui de la session (JVM vieille de son age reel) : la session est classee PLANTAGE_JVM
 *     (le vrai plantage reste reconnu).
 * Bilan : une session close BRUTAL par arret, une session en cours a la fin. Les rapports poses et les alertes creees
 * par l'essai sont retires ; les sessions du serveur sont l'historique normal du domaine d'essai.
 * Variables : DOMAINE (defaut domain3), BASE, DB_TEST.
 * Lancement seul, sous le verrou du domaine : node src/test/e2e/support/test-arret-relance-ratee-0912.js
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const A = require('../audits/commun');
const { ok, q, exec } = A;
let t0 = null;

const DOMAINE = process.env.DOMAINE || 'domain3';
const BASE = process.env.BASE || 'http://localhost:10090/prestige';
const ASADMIN = 'D:/payara5/payara5/bin/asadmin.bat';
const RACINE = 'D:/payara5/payara5/glassfish/domains/' + DOMAINE;
if (DOMAINE === 'domain1') { console.log('Refus : domain1 est a l\'utilisateur.'); process.exit(2); }

const asadmin = (args) => execFileSync('cmd.exe', ['/c', ASADMIN].concat(args), { encoding: 'utf8', timeout: 900000,
  env: Object.assign({}, process.env, { AS_JAVA: 'C:\\Program Files\\Eclipse Adoptium\\jdk-17.0.20.101-hotspot' }) });
const ps = (cmd) => execFileSync('powershell.exe', ['-NoProfile', '-Command', cmd], { encoding: 'utf8', timeout: 60000 }).trim();
const pidDomaine = () => ps("(Get-CimInstance Win32_Process -Filter \"name='java.exe'\" | Where-Object { $_.CommandLine -match 'domains[\\\\/]"
  + DOMAINE + "([\\\\/]|\\s|$)' } | Select-Object -First 1).ProcessId");
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const repond = async (limiteMs) => {
  const fin = Date.now() + limiteMs;
  while (Date.now() < fin) {
    try { const r = await fetch(BASE + '/security/index.html'); if (r.status === 200) { return true; } } catch (e) { /* pas encore */ }
    await attendre(5000);
  }
  return false;
};
const poses = [];
const rapport = (vieS) => '#\n# A fatal error has been detected by the Java Runtime Environment:\n#\n'
  + '# There is insufficient memory for the Java Runtime Environment to continue.\n'
  + '# Native memory allocation (malloc) failed to allocate 1048576 bytes. Error detail: essai e2e\n#\n'
  + '---------------  S U M M A R Y ------------\n\nTime: ' + new Date().toString() + ' elapsed time: ' + vieS + ' seconds (essai)\n';

async function arret(nom, vieS, attendu, refus) {
  const pid = pidDomaine();
  const ageS = Number(ps('[int]((Get-Date) - (Get-Process -Id ' + pid + ').StartTime).TotalSeconds'));
  /* un battement (toutes les 2 min) apres le demarrage, puis arret force */
  if (ageS < 200) { await attendre((200 - ageS) * 1000); }
  await attendre(130000);
  const signeAvant = q('SELECT MAX(id) FROM t_serveur_vie');
  const vie = vieS === 'age' ? ageS + 135 : vieS;
  ps('Stop-Process -Id ' + pid + ' -Force');
  await attendre(5000);
  ok(`${nom} : JVM du domaine arrêtée de force`, !pidDomaine());
  /* rapport ecrit apres l'arret (date du fichier = maintenant) */
  /* dossier de travail de la JVM (config du domaine), ou Java ecrit son hs_err par defaut et ou le chien de garde
     le cherche (le dossier des journaux peut etre regle sur un autre domaine : SUPPORT_SERVER_LOG_PATH) */
  const f = RACINE + '/config/hs_err_pid' + (990000 + poses.length) + '.log';
  fs.writeFileSync(f, rapport(vie), 'latin1');
  poses.push(f);
  fs.rmSync(RACINE + '/generated/policy/prestige', { recursive: true, force: true });
  asadmin(['start-domain', DOMAINE]);
  ok(`${nom} : domaine relancé, Prestige répond`, await repond(900000));
  await attendre(30000);
  const session = q("SELECT CONCAT_WS('|', arret, IFNULL(cause_code, ''), IFNULL(cause_explication, '')) FROM t_serveur_vie WHERE id = " + signeAvant);
  const code = session.split('|')[1];
  ok(`${nom} : cause de l'arrêt ${refus ? 'autre que PLANTAGE_JVM' : attendu}`, session.startsWith('BRUTAL|') && (refus ? code !== attendu : code === attendu), session);
  const brutales = q("SELECT COUNT(*) FROM t_serveur_vie WHERE id >= " + signeAvant + " AND arret = 'BRUTAL'");
  const enCours = q("SELECT COUNT(*) FROM t_serveur_vie WHERE id > " + signeAvant + " AND arret = 'EN_COURS'");
  ok(`${nom} : bilan, une session close BRUTAL par cet arrêt, une session en cours`, brutales === '1' && enCours === '1', brutales + ' / ' + enCours);
}

(async () => {
  try {
    t0 = q('SELECT NOW()');
    ok('Préalable : le domaine ' + DOMAINE + ' tourne', !!pidDomaine() && await repond(60000));
    /* arret propre puis relance : sans redeploiement recent, l'arret force n'est pas pris pour une mise a jour */
    asadmin(['stop-domain', DOMAINE]);
    fs.rmSync(RACINE + '/generated/policy/prestige', { recursive: true, force: true });
    asadmin(['start-domain', DOMAINE]);
    ok('Préalable : domaine arrêté proprement puis relancé, Prestige répond', await repond(900000));
    await arret('A. relance ratée après la session', 2, 'PLANTAGE_JVM', true);
    await arret('B. plantage de la session elle-même', 'age', 'PLANTAGE_JVM', false);
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    for (const f of poses) { fs.rmSync(f, { force: true }); }
    ok('Rapports posés par l\'essai retirés', poses.every((f) => !fs.existsSync(f)));
    if (t0) { exec("DELETE FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:crash-%' AND created_at >= '" + t0 + "'"); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
