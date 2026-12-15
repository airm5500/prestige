/* Controle du nettoyage du test de facturation des carnets depot (sans navigateur).

   Defaut du 14/12 : le nettoyage supprimait avec LIKE 'E2ECD%' ; la collation etant insensible a la casse, il
   attrapait de vrais identifiants UUID commencant par « e2ecd » (quatre suppressions sur leana, refusees par les
   cles etrangeres sur appaul).

   Le controle pose, dans chacune des sept tables nettoyees :
     - une ligne du test (identifiant « E2ECD-ZZE2E-... »), qui doit disparaitre ;
     - un leurre a l'identifiant d'UUID en minuscules « e2ecd... », qui doit rester ;
     - un leurre « e2ecd-... » (meme prefixe que le test, casse seule differente), qui doit rester : il prouve que
       la comparaison binaire est necessaire, le tiret ne suffisant pas sous une collation insensible a la casse ;
   et, dans t_tiers_payant, un leurre d'UUID en majuscules « E2ECD0... », qui doit rester aussi.
   Avant toute suppression, le filtre est essaye en lecture sur les leurres : s'il en retient un, le nettoyage n'est
   pas lance (une regression du filtre ne doit pas detruire de vraies lignes pendant le controle). Les lignes du
   controle sont posees et retirees par leur identifiant exact, jamais par le filtre controle. Les leurres portent
   « zze2e » dans l'identifiant pour etre reconnus en cas d'arret brutal. */
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const nettoyage = require('./nettoyage-carnet-depot');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 280) + ']' : '')); }

const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim().replace(/\r/g, '');
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, BASE, '-e', s], { encoding: 'utf8' });

/* identifiants : le test (« E2ECD-ZZE2E-xx »), les leurres minuscules et le leurre majuscule */
const P = nettoyage.PREFIXE + 'ZZE2E-';
const leurre = (n) => 'e2ecd0f' + n + '-0000-4000-8000-zze2e000000' + n;
const LEURRE_MAJ = 'E2ECD0F9-0000-4000-8000-ZZE2E0000009';
/* « e2ecd-zze2e-leurre-xx » : distinct, meme sans egard a la casse, de « E2ECD-ZZE2E-xx » (cle unique) */
const leurreTiret = (k) => 'e2ecd-zze2e-leurre-' + k;
const ID = {};
['tp', 'fac', 'fd', 'cc', 'v', 'pd', 'b'].forEach((k, n) => { ID[k] = [P + k.toUpperCase(), leurre(n + 1), leurreTiret(k)]; });
const TABLE = {
  tp: 't_tiers_payant', fac: 't_facture', fd: 't_facture_detail', cc: 't_compte_client_tiers_payant',
  v: 't_preenregistrement', pd: 't_preenregistrement_detail', b: 't_preenregistrement_compte_client_tiers_payent'
};
const CLE = {};
nettoyage.TABLES.forEach(([t, c]) => { Object.keys(TABLE).forEach((k) => { if (TABLE[k] === t) { CLE[k] = c; } }); });

/* copie d'une ligne existante sous un autre identifiant (meme procede que le test carnet depot) */
function cloner(k, id, ou, sets) {
  exec('CREATE TEMPORARY TABLE tmp_z SELECT * FROM ' + TABLE[k] + (ou ? ' WHERE ' + ou : '') + ' LIMIT 1;'
    + " UPDATE tmp_z SET " + CLE[k] + "='" + id + "'" + (sets ? ', ' + sets : '') + ';'
    + ' INSERT INTO ' + TABLE[k] + ' SELECT * FROM tmp_z; DROP TEMPORARY TABLE tmp_z;');
}

/* une famille complete : tiers payant, facture et sa ligne, compte, vente et sa ligne, bon */
function semerFamille(i, tp) {
  const utilisateur = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN='" + ENV_E2E.LOGIN + "'");
  const compteClient = q('SELECT lg_COMPTE_CLIENT_ID FROM t_compte_client LIMIT 1');
  cloner('tp', tp, "str_STATUT='enable'", "str_NAME='ZZE2E NETTOYAGE', str_FULLNAME='ZZE2E NETTOYAGE', is_depot=1");
  cloner('fac', ID.fac[i], '', "str_CUSTOMER='" + tp + "', tiersPayant='" + tp + "', str_CODE_FACTURE='ZZE2E" + i + "'");
  cloner('fd', ID.fd[i], '', "lg_FACTURE_ID='" + ID.fac[i] + "'");
  cloner('cc', ID.cc[i], '', "lg_TIERS_PAYANT_ID='" + tp + "', lg_COMPTE_CLIENT_ID='" + compteClient + "'");
  cloner('v', ID.v[i], "str_STATUT='is_Closed'", "lg_USER_ID='" + utilisateur + "'");
  cloner('pd', ID.pd[i], '', "lg_PREENREGISTREMENT_ID='" + ID.v[i] + "'");
  cloner('b', ID.b[i], '', "lg_PREENREGISTREMENT_ID='" + ID.v[i] + "', lg_COMPTE_CLIENT_TIERS_PAYANT_ID='" + ID.cc[i]
    + "', lg_USER_ID='" + utilisateur + "'");
}

const existe = (k, id) => q('SELECT COUNT(*) FROM ' + TABLE[k] + ' WHERE ' + CLE[k] + " = '" + id + "'") === '1';
/* lignes que l'ancien filtre pouvait atteindre (prefixe « e2ecd » sans egard a la casse) : vraies lignes comprises.
   Le compte se limite a cette zone, pour ne pas dependre des ecritures d'autres postes sur la meme base. */
const total = (k) => Number(q('SELECT COUNT(*) FROM ' + TABLE[k] + ' WHERE ' + CLE[k] + " LIKE 'E2ECD%'"));

const leurres = (k) => [ID[k][1], ID[k][2]].concat(k === 'tp' ? [LEURRE_MAJ] : []);
const liste = (ids) => ids.map((x) => "'" + x + "'").join(',');

/* retrait des lignes du controle (leurres et lignes « du test ») par identifiant exact, filles d'abord */
function retirerTout() {
  ['fd', 'pd', 'fac', 'b', 'v', 'cc', 'tp'].forEach((k) => {
    exec('DELETE FROM ' + TABLE[k] + ' WHERE ' + CLE[k] + ' IN (' + liste([ID[k][0]].concat(leurres(k))) + ')');
  });
}

/* leurres que le filtre retiendrait, essaye en lecture seule */
function leurresRetenus() {
  return Object.keys(TABLE).map((k) => q('SELECT GROUP_CONCAT(' + CLE[k] + ') FROM ' + TABLE[k] + ' WHERE ' + CLE[k]
    + ' IN (' + liste(leurres(k)) + ') AND ' + nettoyage.filtre(CLE[k]))).filter((x) => x && x !== 'NULL');
}

let codeSortie = 1;
try {
  retirerTout();
  const avant = {};
  Object.keys(TABLE).forEach((k) => { avant[k] = total(k); });

  semerFamille(0, ID.tp[0]);
  semerFamille(1, ID.tp[1]);
  semerFamille(2, ID.tp[2]);
  cloner('tp', LEURRE_MAJ, "str_STATUT='enable'", "str_NAME='ZZE2E LEURRE MAJ', str_FULLNAME='ZZE2E LEURRE MAJ'");
  Object.keys(TABLE).forEach((k) => {
    ok('semis : la ligne du test et les leurres existent dans ' + TABLE[k], ID[k].every((id) => existe(k, id)));
  });

  const retenus = leurresRetenus();
  ok('garde-fou : essaye en lecture, le filtre ne retient aucun leurre', retenus.length === 0, retenus.join(','));
  let erreur = '';
  if (retenus.length) {
    erreur = 'nettoyage non lance : le filtre retiendrait des leurres';
  } else {
    try { nettoyage.nettoyer(exec); } catch (e) { erreur = String(e.message).split('\n')[0]; }
  }
  ok('le nettoyage aboutit sans erreur (aucune cle etrangere vers une ligne qui n est pas au test)', !erreur, erreur);

  Object.keys(TABLE).forEach((k) => {
    ok('nettoyage : la ligne du test est retiree de ' + TABLE[k], !existe(k, ID[k][0]));
    ok('nettoyage : le leurre « e2ecd... » en minuscules est garde dans ' + TABLE[k], existe(k, ID[k][1]), ID[k][1]);
    ok('nettoyage : le leurre « e2ecd-... » (casse seule differente) est garde dans ' + TABLE[k], existe(k, ID[k][2]), ID[k][2]);
  });
  ok('nettoyage : le leurre d UUID en majuscules « E2ECD0... » est garde', existe('tp', LEURRE_MAJ), LEURRE_MAJ);

  /* bilan : apres retrait des lignes du controle, chaque table retrouve exactement son compte d'avant */
  retirerTout();
  Object.keys(TABLE).forEach((k) => {
    const apres = total(k);
    ok('bilan : ' + TABLE[k] + ' garde toutes ses lignes « e2ecd... » d avant (vraies lignes comprises)', apres === avant[k], 'avant=' + avant[k] + ' apres=' + apres);
  });
  const passes = res.filter((r) => r.c).length;
  console.log('\n===== ' + passes + '/' + res.length + ' PASS =====');
  codeSortie = passes === res.length ? 0 : 1;
} finally {
  try { retirerTout(); } catch (e) { console.log('remise en etat : ' + String(e.message).split('\n')[0]); }
}
process.exit(codeSortie);
