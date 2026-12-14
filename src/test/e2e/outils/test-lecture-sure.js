/* LECTURES SQL SURES (13/12) : sur le poste local, le client mariadb (10.6.18, Windows) rend parfois une sortie VIDE avec
 * le code 0 et rien sur l'erreur standard, environ une lecture sur 100 a 200. Ce test martele les lectures des modules
 * communs et compte celles dont le resultat n'est pas celui attendu :
 *   1. A.q (audits/commun.js), le chemin de presque tous les tests d'ecran ;
 *   2. un appel direct a execFileSync('mariadb', [..., '-sN', '-e', ...]) apres outils/poste.js, comme le font les
 *      autres modules communs (ordonnancier, reappro...) et les tests eux-memes ;
 *   3. une lecture longue passee par l'entree standard (au-dela de 8 000 caracteres, audits/commun.js).
 * Attendu : 0 ecart. Lecture seule : aucune ecriture en base.
 * Lancement : node src/test/e2e/outils/test-lecture-sure.js   (LECTURES=2000 par defaut pour A.q, le quart pour 2 et 3)
 */
process.env.DB_TEST = process.env.DB_TEST || 'laborex_v1_db';
const A = require('../audits/commun');
const ENV_E2E = require('./poste');
const cp = require('child_process');

const N = Number(process.env.LECTURES || 2000);
const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); };

function marteler(nom, n, lire) {
  const t0 = Date.now();
  const ecarts = [];
  for (let i = 1; i <= n; i++) {
    const attendu = 'x' + i;
    let lu;
    try { lu = lire(i); } catch (e) { lu = 'ERREUR ' + String(e.message).split('\n')[0]; }
    if (lu !== attendu) { ecarts.push(i + ':' + JSON.stringify(lu).slice(0, 60)); }
  }
  ok(nom + ' : ' + n + ' lectures, aucune vide ni fausse', ecarts.length === 0,
    ecarts.length + ' ecart(s) en ' + Math.round((Date.now() - t0) / 1000) + ' s' + (ecarts.length ? ' — ' + ecarts.slice(0, 8).join(' ; ') : ''));
}

marteler('A.q', N, (i) => A.q("SELECT CONCAT('x', " + i + ')'));
marteler('execFileSync direct (-sN -e)', Math.ceil(N / 4), (i) => cp.execFileSync('mariadb',
  [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', "SELECT CONCAT('x', " + i + ')'], { encoding: 'utf8' }).trim());
/* requete de plus de 8 000 caracteres : audits/commun.js la passe par l'entree standard */
const remplissage = ' AND 1 = 1'.repeat(900);
marteler('A.q longue (entree standard)', Math.ceil(N / 4), (i) => A.q("SELECT CONCAT('x', " + i + ') FROM DUAL WHERE 1 = 1' + remplissage));

/* Codex 13/12 : une donnee egale au texte du temoin n'est ni retiree ni prise pour lui */
const donnee = A.q("SELECT '#FIN-LECTURE#'");
ok('Donnee egale au texte « #FIN-LECTURE# » : rendue telle quelle', donnee === '#FIN-LECTURE#', JSON.stringify(donnee));

/* 14/12 : le client lui-meme, sans l'enveloppe (spawnSync n'est pas enveloppe), avec et sans --unbuffered. Avec : aucune
   sortie perdue (exigence) ; sans : nombre de sorties perdues affiche pour memoire (mesure de la session inventaire :
   11 sur 400 sans, 0 sur 1 200 avec). */
function brut(n, options) {
  let perdues = 0;
  for (let i = 1; i <= n; i++) {
    const r = cp.spawnSync('mariadb', [...ENV_E2E.MARIADB, ...options, ENV_E2E.BASE, '-sN', '-e', "SELECT CONCAT('x', " + i + ')'], { encoding: 'utf8' });
    if (String(r.stdout).trim() !== 'x' + i) { perdues++; }
  }
  return perdues;
}
const nBrut = Math.ceil(N / 2);
const sansOpt = brut(nBrut, []);
const avecOpt = brut(nBrut, ['--unbuffered']);
console.log('Client brut sans --unbuffered : ' + sansOpt + ' sortie(s) perdue(s) sur ' + nBrut);
ok('Client brut avec --unbuffered : aucune sortie perdue sur ' + nBrut, avecOpt === 0, avecOpt + ' perdue(s)');

/* lectures rattrapees par la parade (sortie sans temoin, rejouee) : mesure du defaut du client, pas un echec */
console.log('Lectures rejouees (sortie revenue sans temoin) : ' + require('./lecture-sure').rejeux());
console.log('\n' + res.filter(Boolean).length + '/' + res.length + (res.every(Boolean) ? ' OK' : ' — échec'));
process.exitCode = res.every(Boolean) ? 0 : 1;
