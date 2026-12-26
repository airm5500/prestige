/* CONTROLE DE LA TVA DES BONS COUPE POUR CE TEST (demande du 26/12).
 *
 * Les tests anterieurs au controle saisissent une TVA quelconque (0, 137...) sur des produits quelconques : ils portent
 * sur autre chose. Le parametre KEY_CONTROLE_TVA_BL est mis a 0 au chargement et remis a la sortie du processus. Le
 * controle lui-meme est couvert par achats/test-tva-bl-2612.js. Parametre absent (ancienne version) : sans effet.
 */
const { execFileSync } = require('child_process');
const ENV_E2E = require('./poste');
const sql = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const avant = sql("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CONTROLE_TVA_BL'");
if (avant !== '' && avant !== '0') {
  sql("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = 'KEY_CONTROLE_TVA_BL'");
  process.on('exit', () => sql("UPDATE t_parameters SET str_VALUE = '" + avant.replace(/\D/g, '') + "' WHERE str_KEY = 'KEY_CONTROLE_TVA_BL'"));
}
