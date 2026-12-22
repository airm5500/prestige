/* MIGRATIONS V8.9.8 ET V8.9.9 : KEY_PRISE_EN_CHARGE_TOTALE ET KEY_PRIX_REF_BASE_PAR_TP ACTIFS PAR DEFAUT (decisions du 22/12/2026).
 * Joue chaque fichier de migration lui-meme sur la copie de travail :
 *  - parametre a 0 (etat des officines avant), vide, NULL ou deja a 1 -> 1, description a jour ;
 *  - seconde execution apres une remise a 0 par l'officine -> reste a 0 ;
 *  - aucun autre parametre ni aucune explication ne change ; une seule ligne pour la cle.
 * La ligne du parametre est remise exactement comme avant.
 */
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
function verifier(CLE, nom, DESC_AVANT) {
const FICHIER = path.join(__dirname, '../../../main/resources/db/migration', nom);
console.log('--- ' + CLE);
const ligne = () => sql(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(MAX(str_VALUE), 'NULL'), MAX(str_DESCRIPTION LIKE '%actif par defaut%')) FROM t_parameters WHERE str_KEY = '${CLE}'`);
const reste = () => sql(`SET SESSION group_concat_max_len = 100000000; SELECT MD5(GROUP_CONCAT(CONCAT_WS('|', str_KEY, IFNULL(str_VALUE, 'NULL'), IFNULL(str_DESCRIPTION, 'NULL'), IFNULL(dt_UPDATED, '')) ORDER BY str_KEY)) FROM t_parameters WHERE str_KEY <> '${CLE}';`
  + " SELECT MD5(GROUP_CONCAT(CONCAT_WS('|', str_KEY, explication) ORDER BY str_KEY)) FROM parametre_explication;");
const poser = (v) => sql(`UPDATE t_parameters SET str_VALUE = ${v}, str_DESCRIPTION = '${DESC_AVANT}' WHERE str_KEY = '${CLE}'`);

ok('Fichier de migration present', fs.existsSync(FICHIER));
if (fs.existsSync(FICHIER)) {
  const migrer = () => sql(fs.readFileSync(FICHIER, 'utf8'));
  sql(`DROP TABLE IF EXISTS e2e_pec_param; CREATE TABLE e2e_pec_param AS SELECT * FROM t_parameters WHERE str_KEY = '${CLE}'`);
  const origine = sql('SELECT * FROM e2e_pec_param');
  const autres = reste();
  try {
    for (const v of ["'0'", "''", 'NULL', "'1'"]) {
      poser(v);
      migrer();
      ok(`Parametre a ${v} avant : actif apres la migration, une seule ligne, description a jour`, ligne() === '1|1|1', ligne());
    }
    sql(`UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = '${CLE}'`);
    migrer();
    ok('Desactive ensuite par l\'officine : une seconde execution le laisse a 0', ligne() === '1|0|1', ligne());
    ok('Aucun autre parametre ni explication modifie', autres !== '' && reste() === autres);
  } finally {
    sql(`DELETE FROM t_parameters WHERE str_KEY = '${CLE}'; INSERT INTO t_parameters SELECT * FROM e2e_pec_param;`);
    ok('Ligne du parametre remise exactement', sql(`SELECT * FROM t_parameters WHERE str_KEY = '${CLE}'`) === origine);
    sql('DROP TABLE e2e_pec_param');
  }
}
}
verifier('KEY_PRISE_EN_CHARGE_TOTALE', 'V8.9.8__prise_en_charge_totale_active.sql',
  'Vente assurance : une assurance mise a 100 % sur une ligne, apres confirmation, passe en premier et paie toute la ligne');
verifier('KEY_PRIX_REF_BASE_PAR_TP', 'V8.9.9__prix_ref_base_par_tp_active.sql',
  'Vente assurance : base de calcul de chaque tiers-payant = son propre prix de reference (1) ; 0 = regle du minimum des prix de reference de la vente (calcul inchange)');
console.log('\n' + res.filter(Boolean).length + '/' + res.length + (res.every(Boolean) ? ' OK' : ' ECHEC'));
process.exit(res.every(Boolean) ? 0 : 1);
