/* Le nettoyage du test des carnets depot ne doit viser QUE ce que le test cree, et vite.
   Lecture seule (SELECT et EXPLAIN uniquement).
   1. Cas synthetiques, sans aucune table : la condition accepte les identifiants du test et
      refuse la casse differente, l'espace final, un suffixe, un UUID en « e2ecd ».
   2. En base : les identifiants que la condition retient sont compares, en hexadecimal, a une
      liste ATTENDUE ecrite ici independamment du module teste.
   3. Plan d'execution : chaque suppression passe par un index (jamais de parcours complet).
   --ancien rejoue l'ancienne condition « LIKE 'E2ECD%' » ; --mutant une condition sans BINARY.
   Les deux doivent echouer. */
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const N = require('./nettoyage-carnet-depot');

const BASE = process.env.DB_TEST || ENV_E2E.BASE;
const ancien = process.argv.includes('--ancien');
const mutant = process.argv.includes('--mutant');
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + d + ']' : '')); }

/* Liste attendue, ecrite a la main : ce que semer(), clonerBon() et rattacherArticles() creent. */
const ATTENDU = {
  t_facture_detail: ['E2ECD-FD'],
  t_preenregistrement_detail: ['E2ECD-PD-0', 'E2ECD-PD-1'],
  t_facture: ['E2ECD-F-DEP-0', 'E2ECD-F-DEP-1', 'E2ECD-F-DEP-2', 'E2ECD-F-ORD-0', 'E2ECD-F-ORD-1'],
  t_preenregistrement_compte_client_tiers_payent: ['E2ECD-B-DEP', 'E2ECD-B-ORD'],
  t_preenregistrement: ['E2ECD-V-DEP', 'E2ECD-V-ORD'],
  t_compte_client_tiers_payant: ['E2ECD-CC-DEP', 'E2ECD-CC-ORD'],
  t_tiers_payant: ['E2ECD-TP-DEPOT', 'E2ECD-TP-NORMAL']
};
const hex = (s) => Buffer.from(s, 'utf8').toString('hex').toUpperCase();

/* Condition soumise au controle, eventuellement appliquee a une autre colonne (cas synthetiques). */
function conditionTestee(t, col) {
  const c = col || t.cle;
  if (ancien) { return c + " LIKE '" + N.MARQUE + "%'"; }
  const vraie = N.condition(t).split(t.cle).join(c);
  return mutant ? vraie.split('BINARY ').join('') : vraie;
}

// 0. Inventaire : memes tables, memes identifiants que la liste attendue.
ok('inventaire : les 7 tables attendues, enfants avant parents',
   JSON.stringify(N.TABLES.map(t => t.table)) === JSON.stringify(Object.keys(ATTENDU)));
ok('inventaire : identifiants identiques a la liste attendue',
   N.TABLES.every(t => JSON.stringify(t.ids) === JSON.stringify(ATTENDU[t.table])));

// 1. Cas synthetiques (aucune table lue), avec la collation des colonnes reelles.
const t0 = N.TABLES.find(t => t.table === 't_preenregistrement');
[
  ['E2ECD-V-DEP', 1], ['E2ECD-V-ORD', 1],
  ['e2ecd-v-dep', 0], ['E2ECD-V-DEP ', 0], ['E2ECD-V-DEP-SUITE', 0], ['E2ECD-V-INCONNU', 0],
  ['e2ecd4f0-1b2c-4d5e-8f90-123456789abc', 0]
].forEach(([v, attendu]) => {
  const r = Number(q("SELECT COUNT(*) FROM (SELECT CONVERT('" + v + "' USING utf8mb3) COLLATE utf8mb3_general_ci AS id) x"
    + ' WHERE ' + conditionTestee(t0, 'x.id')));
  ok('synthetique : ' + JSON.stringify(v) + (attendu ? ' retenu' : ' ecarte'), r === attendu, 'retenu=' + r);
});

// 2. En base : identifiants retenus (hexadecimal) tous dans la liste attendue.
N.TABLES.forEach(t => {
  const retenus = q('SELECT HEX(' + t.cle + ') FROM ' + t.table + ' WHERE ' + conditionTestee(t))
    .split('\n').filter(Boolean);
  const permis = new Set(ATTENDU[t.table].map(hex));
  const etrangers = retenus.filter(h => !permis.has(h));
  ok(BASE + ' ' + t.table + ' : seules les donnees du test sont visees', etrangers.length === 0,
     'etrangeres=' + etrangers.length);
});

// 3. Plan : chaque suppression utilise un index.
N.TABLES.forEach(t => {
  const plan = q('EXPLAIN DELETE FROM ' + t.table + ' WHERE ' + conditionTestee(t)).split('\t');
  ok(BASE + ' ' + t.table + ' : suppression par index', plan[3] && plan[3] !== 'ALL',
     'acces=' + plan[3] + ' cle=' + plan[5]);
});

const passes = res.filter(Boolean).length;
console.log('\n===== ' + passes + '/' + res.length + ' PASS'
  + (ancien ? ' (ancienne condition)' : mutant ? ' (condition sans BINARY)' : '') + ' =====');
process.exit(passes === res.length ? 0 : 1);
