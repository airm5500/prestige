/* Controle de support/traces-essai.js, sans ecran : un passage interrompu laisse un inventaire retenu au journal ;
   le passage suivant le retire, lui seul, et un inventaire de meme libelle cree hors du test reste en place.

   Lancement : DB_TEST=<base> E2E_BASE_LIBRE=1 node src/test/e2e/support/test-traces-essai.js */
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const traces = require('./traces-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-e', s], { encoding: 'utf8' });

const NOM_TEST = 'test-traces-essai';
const LIBELLE = 'INVENTAIRE ZZE2E TRACES';
let dehors = null, interrompu = null, cree = null;
try {
  // passage interrompu : l'inventaire « du test » apparait apres le releve, il est retenu au journal, puis plus rien
  const passage1 = traces.inventaires(q, exec, NOM_TEST);
  passage1.retirer();
  dehors = passage1.leurre('ZZE2E-TRACES-DEHORS', LIBELLE + ' DEHORS', '2020-01-15 10:00:00');
  const avant = passage1.releve(LIBELLE + '%');
  interrompu = passage1.leurre('ZZE2E-TRACES-TEST', LIBELLE + ' TEST', null);
  const retenus = passage1.retenir(LIBELLE + '%', avant);
  ok('Seul l inventaire apparu apres le releve est retenu', JSON.stringify(retenus) === '["ZZE2E-TRACES-TEST"]', JSON.stringify(retenus));
  ok('Il est ecrit au journal du poste', fs.existsSync(traces.journal(NOM_TEST).fichier));

  // passage suivant : nouvel objet, meme journal
  const passage2 = traces.inventaires(q, exec, NOM_TEST);
  ok('Le passage suivant retrouve l inventaire retenu', JSON.stringify(passage2.retenus()) === '["ZZE2E-TRACES-TEST"]', JSON.stringify(passage2.retenus()));
  const retires = passage2.retirer();
  ok('Il le retire avec sa ligne', JSON.stringify(retires) === '["ZZE2E-TRACES-TEST"]' && !interrompu.present()
    && q("SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID='ZZE2E-TRACES-TEST'") === '0', JSON.stringify(retires));
  ok('L inventaire de meme libelle cree hors du test reste en place, avec sa ligne', dehors.present());
  ok('Le journal est vide ensuite', !fs.existsSync(traces.journal(NOM_TEST).fichier) && passage2.retirer().length === 0);

  // le releve porte aussi sur la description (inventaire au nom generique « Inventaire reserve-TOUS »)
  const avantDescription = passage2.releve('ZZE2E description%');
  exec("INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)"
    + " SELECT 'ZZE2E-TRACES-DESC', 'Inventaire reserve-TOUS ZZE2E', 'ZZE2E description', 'unique', 'enable', NOW(), NOW(), lg_USER_ID, '1'"
    + " FROM t_user WHERE str_LOGIN = " + traces.lit(ENV_E2E.LOGIN) + ' LIMIT 1');
  cree = passage2.retenir('ZZE2E description%', avantDescription);
  ok('Un inventaire au nom generique est retenu par sa description', JSON.stringify(cree) === '["ZZE2E-TRACES-DESC"]', JSON.stringify(cree));
  passage2.retirer();
  ok('Et retire par son identifiant', q("SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID='ZZE2E-TRACES-DESC'") === '0');
} catch (e) {
  ok('Deroulement sans exception', false, e.stack);
} finally {
  if (dehors) { dehors.retirer(); }
  if (interrompu) { interrompu.retirer(); }
  exec("DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID='ZZE2E-TRACES-DESC'");
  traces.journal(NOM_TEST).oublier('t_inventaire');
  ok('Aucune trace laissee', q("SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID LIKE BINARY 'ZZE2E-TRACES-%'") === '0');
}
const ko = res.filter((x) => !x.c).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
