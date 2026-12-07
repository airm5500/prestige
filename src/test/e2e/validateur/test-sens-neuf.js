/* VALIDATEUR : test de sens-neuf.js sans base (retour Codex du 07/12 : un sous-processus qui sort en erreur apres un
 * PASS donnait une assertion verte). Des scripts temoins remplacent invariants-base.js :
 *  - PASS puis code 1 (controle interrompu) : le test appelant doit recevoir un echec ;
 *  - aucune regle et code 0 : echec ;
 *  - PASS et FAIL, code 1 : le FAIL est transmis ;
 *  - deux PASS, code 0 : deux assertions vertes, rien d'autre.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { verifierSens } = require('./sens-neuf');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'sens-neuf-'));
const temoin = (nom, corps) => { const f = path.join(dossier, nom + '.js'); fs.writeFileSync(f, corps); return f; };
const jouer = (script) => { const vu = []; verifierSens((n, c, d) => vu.push({ n, c: !!c, d }), '2026-12-07', ['A'], ['02'], script); return vu; };

try {
  const a = jouer(temoin('pass-code1', "console.log('PASS  Regle une  [ok]'); process.exit(1);"));
  ok('PASS puis code 1 : un echec est transmis', a.some((x) => !x.c), JSON.stringify(a));
  const b = jouer(temoin('muet', 'process.exit(0);'));
  ok('Aucune regle, code 0 : un echec est transmis', b.length > 0 && b.every((x) => !x.c), JSON.stringify(b));
  const c = jouer(temoin('pass-fail', "console.log('PASS  Regle une'); console.log('FAIL  Regle deux  [ecart]'); process.exit(1);"));
  ok('PASS et FAIL, code 1 : le FAIL est transmis', c.filter((x) => !x.c).length >= 1 && c.some((x) => /Regle deux/.test(x.n) && !x.c), JSON.stringify(c));
  const d = jouer(temoin('deux-pass', "console.log('PASS  Regle une'); console.log('PASS  Regle deux'); process.exit(0);"));
  ok('Deux PASS, code 0 : deux assertions vertes, rien d\'autre', d.length === 2 && d.every((x) => x.c), JSON.stringify(d));
} finally {
  fs.rmSync(dossier, { recursive: true, force: true });
}
const ko = res.filter((x) => !x).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
