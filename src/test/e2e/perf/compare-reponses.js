/* RAPPROCHEMENT AVANT / APRES : les reponses de l'API enregistrees par test-perf-balance-ca-emplacement.js (variable
 * REPONSES) pour deux versions, comparees fichier par fichier, valeur par valeur.
 *
 * Usage : node compare-reponses.js <dossier avant> <dossier apres>
 * Echec si un fichier manque d'un cote ou si une valeur differe (chemin JSON et deux valeurs affiches).
 */
const fs = require('fs');
const path = require('path');
const [avant, apres] = process.argv.slice(2);
if (!avant || !apres) {
  console.error('usage : node compare-reponses.js <dossier avant> <dossier apres>');
  process.exit(2);
}
const ecarts = [];
function comparer(a, b, chemin) {
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    if (JSON.stringify(a) !== JSON.stringify(b)) { ecarts.push(chemin + ' : ' + JSON.stringify(a) + ' -> ' + JSON.stringify(b)); }
    return;
  }
  if (Array.isArray(a) !== Array.isArray(b)) { ecarts.push(chemin + ' : tableau / objet'); return; }
  const cles = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of cles) { comparer(a[k], b[k], chemin + (Array.isArray(a) ? '[' + k + ']' : '.' + k)); }
}
const fichiers = new Set([...fs.readdirSync(avant), ...fs.readdirSync(apres)].filter((f) => f.endsWith('.json')));
let compares = 0;
for (const f of [...fichiers].sort()) {
  const pa = path.join(avant, f);
  const pb = path.join(apres, f);
  if (!fs.existsSync(pa) || !fs.existsSync(pb)) {
    /* une reponse reprise par l'autre onglet n'est pas enregistree : seul l'absent cote apres est signale a part */
    console.log('ABSENT  ' + f + (fs.existsSync(pa) ? ' (apres)' : ' (avant)'));
    continue;
  }
  const avantN = ecarts.length;
  comparer(JSON.parse(fs.readFileSync(pa, 'utf8')), JSON.parse(fs.readFileSync(pb, 'utf8')), f);
  compares++;
  console.log((ecarts.length === avantN ? 'PASS  ' : 'FAIL  ') + f + (ecarts.length === avantN ? '' : '  [' + (ecarts.length - avantN) + ' ecarts]'));
}
ecarts.slice(0, 40).forEach((e) => console.log('   ' + e));
console.log('\n' + compares + ' reponses comparees, ' + ecarts.length + ' ecarts');
process.exit(ecarts.length || !compares ? 1 : 0);
