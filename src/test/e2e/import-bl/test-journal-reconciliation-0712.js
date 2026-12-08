/* SUPPORT D'APPAUL DU 07/12, POINT 4 : a la reconciliation d'un BL, un produit du BL absent de la commande (cas normal :
 * la ligne est creee) laissait une erreur GRAVE au journal du serveur (NoResultException dans findByProductAndOrder).
 *
 * Vrai chemin : le parcours de reconciliation du 03/12 (test-reconciliation-similarites-0312.js : import de BL de
 * quatre grossistes, « Créer » d'une ligne et creation en masse de trois produits, chacun ajoute a la commande ou il
 * n'etait pas) est rejoue tel quel ; le journal du domaine est lu avant et apres.
 * Controles :
 *  - le parcours passe (il fait ses propres rapprochements, bilan et nettoyage) ;
 *  - des lignes ont bien ete ajoutees a la commande pendant le parcours (le cas est joue) ;
 *  - aucune entree GRAVE / SEVERE nee de findByProductAndOrder dans le journal ecrit pendant le parcours.
 * Variables : PAYARA_DOMAINE (dossier du domaine, comme le parcours), BASE, DB_TEST.
 * Lancement seul : node src/test/e2e/import-bl/test-journal-reconciliation-0712.js
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const JOURNAL = path.join(DOMAINE, 'logs', 'server.log');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }

/* texte ecrit dans le journal depuis la position donnee ; si le journal a tourne, ses archives recentes comptent aussi */
function ecritDepuis(taille, depuis) {
  const dossier = path.dirname(JOURNAL);
  const archives = fs.readdirSync(dossier).filter((n) => /^server\.log_/.test(n))
    .map((n) => path.join(dossier, n)).filter((f) => fs.statSync(f).mtimeMs >= depuis);
  const actuel = fs.statSync(JOURNAL).size;
  const debut = actuel >= taille ? taille : 0;
  const fd = fs.openSync(JOURNAL, 'r');
  const tampon = Buffer.alloc(actuel - debut);
  fs.readSync(fd, tampon, 0, tampon.length, debut);
  fs.closeSync(fd);
  return archives.map((f) => fs.readFileSync(f, 'latin1')).join('\n') + tampon.toString('latin1');
}

const taille = fs.statSync(JOURNAL).size;
const debut = Date.now();
const parcours = spawnSync(process.execPath, [path.join(__dirname, 'test-reconciliation-similarites-0312.js')],
  { env: process.env, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 1500000 });
const sortie = (parcours.stdout || '') + (parcours.stderr || '');
const bilan = (sortie.match(/(\d+)\/(\d+)( OK| ECHEC)?\s*$/m) || [])[0] || sortie.slice(-300);
ok('Parcours de réconciliation (création de produits et lignes de commande) : réussi', parcours.status === 0, bilan.trim());
const ecrit = ecritDepuis(taille, debut);
/* entrees du journal (format ODL de Payara : « [2026-12-08T01:18:28.934+0000] [Payara 5…] [GRAVE] … [levelValue: 1000] ») */
const entrees = ecrit.split(/\r?\n(?=\[\d{4}-\d{2}-\d{2}T)/).filter((e) => /^\s*\[\d{4}-\d{2}-\d{2}T/.test(e));
const graves = entrees.filter((e) => /\[levelValue: 1000\]/.test(e) && /findByProductAndOrder|NoResultException/.test(e));
const ajouts = (sortie.match(/ligne de commande|reconcilier-ligne|Créer les produits cochés/gi) || []).length;
ok('Le cas est joué : produits créés et ajoutés à la commande pendant le parcours', ajouts > 0, ajouts + ' mentions dans la sortie du parcours');
ok('Journal : aucune entrée GRAVE née de findByProductAndOrder pendant le parcours', graves.length === 0,
  graves.length + ' entrée(s)' + (graves[0] ? ' ; première : ' + graves[0].replace(/\s+/g, ' ').slice(0, 200) : ''));
ok('Journal lu : des entrées ont bien été écrites pendant le parcours', entrees.length > 0, entrees.length + ' entrées');
const echecs = res.filter((x) => !x).length;
console.log('\n' + (res.length - echecs) + '/' + res.length + (echecs ? ' ECHEC' : ' OK'));
if (parcours.status !== 0) { console.log(sortie.split('\n').filter((l) => /^FAIL/.test(l)).slice(0, 10).join('\n')); }
process.exit(echecs ? 1 : 0);
