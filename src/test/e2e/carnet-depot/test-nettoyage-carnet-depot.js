/* Le nettoyage du test des carnets depot ne doit viser QUE ce que le test cree.
   Lecture seule : pour chaque table, compte les lignes que la condition de nettoyage
   attraperait et qui ne sont pas des donnees du test (identifiant hors liste exacte).
   Attendu : 0 partout. Avec --ancien, rejoue l'ancienne condition « LIKE 'E2ECD%' », qui
   doit echouer sur une base dont un vrai UUID commence par « e2ecd » (appaul, leana). */
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const N = require('./nettoyage-carnet-depot');

const BASE = process.env.DB_TEST || ENV_E2E.BASE;
const ancien = process.argv.includes('--ancien');
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + d + ']' : '')); }

// 1. La liste ne contient que des identifiants marques, sans doublon.
const tous = [].concat(...N.TABLES.map(t => t.ids));
ok('liste : identifiants tous prefixes ' + N.MARQUE + '-', tous.every(id => id.indexOf(N.MARQUE + '-') === 0));
ok('liste : aucun doublon par table', N.TABLES.every(t => new Set(t.ids).size === t.ids.length));
ok('requetes : DELETE exact et binaire, sans LIKE',
   N.requetesNettoyage().every(r => /WHERE BINARY \w+ IN \(/.test(r) && !/LIKE/i.test(r)));

// 2. En base : ce que le nettoyage attraperait hors des donnees du test.
N.TABLES.forEach(t => {
  const cond = ancien ? t.cle + " LIKE '" + N.MARQUE + "%'" : N.condition(t);
  const etranger = Number(q('SELECT COUNT(*) FROM ' + t.table + ' WHERE (' + cond + ') AND NOT (' + N.condition(t) + ')'));
  ok(BASE + ' ' + t.table + ' : aucune ligne etrangere au test visee', etranger === 0, 'etrangeres=' + etranger);
});

const passes = res.filter(Boolean).length;
console.log('\n===== ' + passes + '/' + res.length + ' PASS' + (ancien ? ' (ancienne condition)' : '') + ' =====');
process.exit(passes === res.length ? 0 : 1);
