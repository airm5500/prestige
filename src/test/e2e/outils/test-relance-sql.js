/* Relance des requetes SQL des tests (audits/commun.js), Codex 06/12 : seule une connexion refusee AVANT tout envoi
 * (stderr qui commence par « ERROR 2002 (HY000): Can't connect ») est relancee ; une erreur survenue apres le debut
 * du lot, meme si son texte contient « ERROR 2002 », remonte sans relance (un lot deja en partie execute ne doit
 * jamais etre rejoue). Le client mariadb est simule : aucune base n'est touchee.
 * Lancement seul : node src/test/e2e/outils/test-relance-sql.js
 */
const cp = require('child_process');
let appels = 0, scenario = null;
cp.execFileSync = function (fichier, args, options) {
  if (!/mariadb/.test(String(fichier))) { throw new Error('appel inattendu : ' + fichier); }
  /* lecture du chargement du module (outils/lecture-sure.js) : le faux client rend le temoin de fin demande */
  const sql = (args || []).includes('-e') ? String(args[args.indexOf('-e') + 1]) : String((options || {}).input || '');
  const temoin = /SELECT '(#FIN-LECTURE[^']*#)'$/.exec(sql);
  if (temoin) { return temoin[1] + '\r\n'; }
  appels++;
  const e = new Error('Command failed');
  if (scenario === 'connexion' && appels === 1) {
    e.stderr = "ERROR 2002 (HY000): Can't connect to server on '127.0.0.1' (10048)\r\n";
    throw e;
  }
  if (scenario === 'apres-ecriture') {
    e.stderr = 'ERROR 1213 (40001) at line 2: Deadlock found ; cause precedente : ERROR 2002 (HY000) lue dans un message\r\n';
    throw e;
  }
  if (scenario === 'connexion-perdue') {
    e.stderr = 'ERROR 2013 (HY000) at line 2: Lost connection to server during query\r\n';
    throw e;
  }
  return '';
};
process.env.DB_TEST = process.env.DB_TEST || 'laborex_v1_db';
const C = require('../audits/commun');
const res = [];
const verifier = (nom, s, attendus, doitEchouer) => {
  scenario = s; appels = 0;
  let echec = null;
  try { C.exec('UPDATE t_essai SET n = n + 1; UPDATE t_essai SET m = 1;'); } catch (e) { echec = e; }
  const bon = appels === attendus && !!echec === doitEchouer;
  res.push(bon);
  console.log((bon ? 'PASS  ' : 'FAIL  ') + nom + '  [' + appels + ' appel(s), ' + (echec ? 'erreur remontée' : 'réussi') + ']');
};
verifier('Connexion refusée avant tout envoi : relancée, puis réussie', 'connexion', 2, false);
verifier('Erreur après le début du lot, texte contenant « ERROR 2002 » : aucune relance', 'apres-ecriture', 1, true);
verifier('Connexion perdue pendant le lot (2013) : aucune relance', 'connexion-perdue', 1, true);
console.log('\n' + res.filter(Boolean).length + '/' + res.length + (res.every(Boolean) ? ' OK' : ' — échec'));
process.exitCode = res.every(Boolean) ? 0 : 1;
