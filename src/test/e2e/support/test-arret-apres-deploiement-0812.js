/* Support d'appaul du 08/12, point 4 : « Arret brutal du serveur : Arret force, sans erreur visible » sur chaque poste,
 * la nuit de la mise a jour. Prestige avait ete redeploye (« successfully deployed » a 00:13-00:17), puis le serveur a
 * ete arrete de force (aucune trace d'arret dans le journal) et relance quelques minutes plus tard.
 *
 * Bilan avant / apres, par le vrai chemin, sur un domaine d'essai (jamais domain1) :
 *  1. le serveur tourne depuis plus de 5 min ; Prestige y est redeploye (asadmin redeploy) ;
 *  2. un battement du temoin passe, puis la JVM du domaine est arretee de force (Stop-Process) ;
 *  3. le domaine est relance.
 * Attendu :
 *  - le temoin ecrit avant l'arret porte jvmDemarree et applicationDemarree (relus au redemarrage) ;
 *  - l'historique du serveur (t_serveur_vie) classe l'arret MISE_A_JOUR, avec l'heure du redeploiement ;
 *  - aucun « Arret brutal du serveur » au Centre de support (t_application_event) pour cet arret ;
 *  - exactement une session close BRUTAL par cet arret, la nouvelle session EN_COURS.
 * Les lignes creees (sessions du serveur) sont de l'historique normal du domaine d'essai ; aucune autre donnee.
 * Variables : DOMAINE (defaut domain3), PORT_ADMIN (10048), WAR (chemin du WAR a redeployer), BASE, DB_TEST.
 * Lancement seul, sous le verrou du domaine : node src/test/e2e/support/test-arret-apres-deploiement-0812.js
 */
const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const A = require('../audits/commun');
const { ok, q, exec } = A;
let t0 = null;

const DOMAINE = process.env.DOMAINE || 'domain3';
const PORT_ADMIN = process.env.PORT_ADMIN || '10048';
const WAR = process.env.WAR || 'D:/projet/p3/wars-0812-interactions/prestige.war';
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
const temoin = () => { try { return fs.readFileSync((process.env.TEMOINS || 'D:/prestige/support/watchdog') + '/heartbeat-' + DOMAINE + '.flag', 'utf8'); } catch (e) { return ''; } };

(async () => {
  try {
    t0 = q('SELECT NOW()');
    const pid0 = pidDomaine();
    const ageJvm = Number(ps('[int]((Get-Date) - (Get-Process -Id ' + pid0 + ').StartTime).TotalMinutes'));
    ok('Préalable : le domaine ' + DOMAINE + ' tourne depuis plus de 5 min (JVM ' + pid0 + ', ' + ageJvm + ' min)', !!pid0 && ageJvm > 5, ageJvm);
    if (!(pid0 && ageJvm > 5)) { throw new Error('Préalable non rempli : relancer quand la JVM aura plus de 5 min'); }

    /* 1. redeploiement a chaud */
    asadmin(['--port', PORT_ADMIN, 'redeploy', '--name', 'prestige', '--contextroot', 'prestige', WAR]);
    ok('Redéploiement de Prestige, la JVM reste la même', (await repond(600000)) && pidDomaine() === pid0);
    /* 2. un battement (toutes les 2 min) apres le redeploiement, puis arret force */
    await attendre(150000);
    const ecrit = temoin();
    ok('Le témoin écrit après le redéploiement porte jvmDemarree et applicationDemarree', /jvmDemarree=/.test(ecrit) && /applicationDemarree=/.test(ecrit),
      ecrit.replace(/\r?\n/g, ' | '));
    const signeAvant = q("SELECT MAX(id) FROM t_serveur_vie");
    ps('Stop-Process -Id ' + pid0 + ' -Force');
    await attendre(5000);
    ok('JVM du domaine arrêtée de force', !pidDomaine());
    /* 3. relance ; politique JACC regeneree au chargement (voir la memoire du poste : politique figee au redeploiement) */
    fs.rmSync(RACINE + '/generated/policy/prestige', { recursive: true, force: true });
    asadmin(['start-domain', DOMAINE]);
    ok('Domaine relancé, Prestige répond', await repond(900000));
    await attendre(30000);

    const session = q("SELECT CONCAT_WS('|', arret, IFNULL(cause_code, ''), IFNULL(cause_explication, '')) FROM t_serveur_vie WHERE id = " + signeAvant);
    ok('Historique du serveur : l\'arrêt après le redéploiement est classé MISE_A_JOUR, heure du redéploiement citée',
      /^BRUTAL\|MISE_A_JOUR\|Prestige avait été redéployé à \d\d:\d\d/.test(session), session);
    const brutales = q("SELECT COUNT(*) FROM t_serveur_vie WHERE id >= " + signeAvant + " AND arret = 'BRUTAL'");
    const enCours = q("SELECT COUNT(*) FROM t_serveur_vie WHERE id > " + signeAvant + " AND arret = 'EN_COURS'");
    ok('Bilan : une seule session close BRUTAL par cet arrêt, une session en cours après la relance', brutales === '1' && enCours === '1', brutales + ' / ' + enCours);
    const alertes = q("SELECT COUNT(*) FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:crash-%' AND message_court LIKE 'Arret brutal%'"
      + " AND (created_at >= '" + t0 + "' OR last_seen_at >= '" + t0 + "')");
    ok('Centre de support : aucune alerte « Arrêt brutal du serveur » pour cet arrêt de mise à jour', alertes === '0', alertes);
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    /* les alertes eventuelles creees par cet essai (ancien code) sont retirees */
    if (t0) { exec("DELETE FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:crash-%' AND created_at >= '" + t0 + "'"); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
