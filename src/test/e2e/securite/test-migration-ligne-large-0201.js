/* MIGRATION V7.6.41.2203 SUR UNE TABLE DES VENTES LARGE (02/01/2027).
 *
 * Officine dont t_preenregistrement.str_PHONE_CUSTOME fait 255 caracteres (40 ailleurs) : l'ajout des colonnes de la mise
 * en attente etait refuse (« Row size too large ») et toutes les mises a jour suivantes etaient bloquees.
 * L'ALTER est lu dans le script lui-meme et joue sur des copies VIDES de la structure (zze2e_ligne_*), retirees a la fin :
 *  - telephone a 40 puis a 255 caracteres : accepte, les 6 colonnes et l'index sont la ;
 *  - une colonne de 255 caracteres de plus passe encore ensuite (versions suivantes) ;
 *  - aucune autre colonne n'est changee de type.
 */
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs'); const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\r/g, '').trim();
const script = fs.readFileSync(path.join(__dirname, '../../../main/resources/db/migration/V7.6.41.2203__ventes_saisie_attente.sql'), 'utf8');
const alter = /'(ALTER TABLE t_preenregistrement[\s\S]*?)', 'SELECT 1'\)/.exec(script)[1];
const COLS = "'etat_saisie','saisie_poste','saisie_session','saisie_signal','saisie_interruption','saisie_avant_maj'";
const types = (t) => q(`SELECT GROUP_CONCAT(column_name, column_type ORDER BY column_name) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = '${t}' AND column_name NOT IN (${COLS})`);
for (const large of [40, 255]) {
  const t = 'zze2e_ligne_' + large;
  try {
    q(`DROP TABLE IF EXISTS ${t}; CREATE TABLE ${t} LIKE t_preenregistrement; ALTER TABLE ${t} ROW_FORMAT=COMPACT, DROP INDEX IF EXISTS idx_preenregistrement_etat_saisie,`
      + COLS.split(',').map((c) => ' DROP COLUMN IF EXISTS ' + c.replace(/'/g, '')).join(',') + `, MODIFY str_PHONE_CUSTOME VARCHAR(${large}) NULL`);
    const avant = types(t);
    let refus = ''; try { q(alter.replace('ALTER TABLE t_preenregistrement', 'ALTER TABLE ' + t)); } catch (e) { refus = String(e.stderr || e.message); }
    ok(`Téléphone à ${large} caractères : ajout accepté`, !refus, refus);
    ok(`Téléphone à ${large} caractères : 6 colonnes et l'index ajoutés`, q(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = '${t}' AND column_name IN (${COLS})`) === '6'
      && q(`SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = '${t}' AND index_name = 'idx_preenregistrement_etat_saisie'`) === '2');
    ok(`Téléphone à ${large} caractères : aucune autre colonne changée`, types(t) === avant);
    let apres = ''; try { q(`ALTER TABLE ${t} ADD COLUMN zze2e_plus VARCHAR(255) NULL`); } catch (e) { apres = String(e.stderr || e.message); }
    ok(`Téléphone à ${large} caractères : une colonne de plus passe encore`, !apres, apres);
  } catch (e) { ok('Parcours sans exception', false, e.stderr || e.stack); } finally { q('DROP TABLE IF EXISTS ' + t); }
}
ok('Copies vides retirées', q("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name LIKE 'zze2e_ligne%'") === '0');
const ko = res.filter((x) => !x.c).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0);
