/* VALIDATEUR : les regles de jugement (jugement.js) ne declarent jamais « passe » un test qui n'a rien prouve.
 * Retour Codex du 06/12 : un test sorti avec le code 0 sans aucune assertion etait a la fois « ok » et « interrompu », et
 * son module restait vert ; une classe Java dont tous les cas sont sautes comptait comme verte.
 * Lancement : node src/test/e2e/validateur/test-jugement.js
 */
const { etatE2e, etatJava } = require('./jugement');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + d + ']' : '')); }
const xml = (tests, failures, errors, skipped) => `<testsuite name="X" tests="${tests}" failures="${failures}" errors="${errors}" skipped="${skipped}"></testsuite>`;

/* tests node */
const vide = etatE2e({ status: 0 }, 'demarrage\nrien d\'autre\n');
ok('Node, code 0 sans aucune assertion ni bilan : pas « passe »', vide.ok === false, JSON.stringify({ ok: vide.ok, interrompu: vide.interrompu }));
ok('Node, code 0 sans aucune assertion ni bilan : marque interrompu', vide.interrompu === true);
const bon = etatE2e({ status: 0 }, 'PASS  un\nPASS  deux\n\n2/2 OK\n');
ok('Node, deux PASS et bilan 2/2, code 0 : passe', bon.ok === true && bon.interrompu === false);
const bilanSeul = etatE2e({ status: 0 }, '== 3/3 assertions OK\n');
ok('Node, bilan 3/3 seul (sans lignes PASS), code 0 : passe', bilanSeul.ok === true);
const ko = etatE2e({ status: 1 }, 'PASS  un\nFAIL  deux\n\n1/2 ECHEC\n');
ok('Node, un FAIL : echec, non interrompu', ko.ok === false && ko.interrompu === false && ko.echecs.length === 1);
const bilanFaux = etatE2e({ status: 0 }, 'PASS  un\n\n1/2\n');
ok('Node, bilan 1/2 avec code 0 : echec', bilanFaux.ok === false);
const crash = etatE2e({ status: 1 }, 'TypeError: x is undefined\n');
ok('Node, plantage sans assertion : echec interrompu, erreur relevee', crash.ok === false && crash.interrompu === true && /TypeError/.test(crash.erreur));
const tue = etatE2e({ status: null, error: { code: 'ETIMEDOUT' } }, 'PASS  un\n');
ok('Node, delai depasse : echec', tue.ok === false && /ETIMEDOUT/.test(tue.bilan));

/* classes Java */
ok('Java, 5 cas passes : verte', etatJava(xml(5, 0, 0, 0)).ok === true);
ok('Java, tous les cas sautes : pas verte', etatJava(xml(3, 0, 0, 3)).ok === false, etatJava(xml(3, 0, 0, 3)).bilan);
ok('Java, aucun cas : pas verte', etatJava(xml(0, 0, 0, 0)).ok === false);
ok('Java, un echec : pas verte', etatJava(xml(4, 1, 0, 0)).ok === false);
ok('Java, une erreur : pas verte', etatJava(xml(4, 0, 1, 0)).ok === false);
ok('Java, 4 cas dont 1 saute, aucun echec : verte (au moins un cas joue)', etatJava(xml(4, 0, 0, 1)).ok === true);

const k = res.filter((x) => !x).length;
console.log('\n' + (res.length - k) + '/' + res.length + (k ? ' ECHEC' : ' OK'));
process.exit(k ? 1 : 0);
