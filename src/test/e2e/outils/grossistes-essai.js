/* GROSSISTES « DPCI » ET « COPHARMED » POUR LES TESTS D'IMPORT (28/12).
 *
 * Certaines bases nomment ces grossistes « DPCI ZONE3 », « COPHARMED ABIDJAN » : les tests, qui les choisissent par leur
 * nom exact, y echouaient avant de commencer. Le nom est pose au chargement et rendu a la sortie ; de meme le lien DPCI /
 * extranet et une collecte vide de la liste des BL, crees seulement s'ils manquent. Etat garde sur disque : un passage
 * interrompu est repare au chargement suivant.
 */
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ENV_E2E = require('./poste');
const sql = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const ETAT = path.join(os.tmpdir(), 'e2e-grossistes-' + ENV_E2E.BASE + '.json');
const NOMS = { '51217123242587374880': 'DPCI', '51217123424022365243': 'COPHARMED' };
const DPCI = '51217123242587374880';
function rendre() {
  if (!fs.existsSync(ETAT)) { return; }
  JSON.parse(fs.readFileSync(ETAT, 'utf8')).forEach((s) => sql(s));
  fs.unlinkSync(ETAT);
}
rendre();
const poser = [], retour = [];
for (const [id, nom] of Object.entries(NOMS)) {
  if (sql(`SELECT COUNT(*) FROM t_grossiste WHERE str_LIBELLE = '${nom}' AND str_STATUT = 'enable'`) !== '0') { continue; }
  const avant = sql(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${id}' AND str_STATUT = 'enable'`);
  if (!avant) { continue; }
  poser.push(`UPDATE t_grossiste SET str_LIBELLE = '${nom}' WHERE lg_GROSSISTE_ID = '${id}'`);
  retour.push(`UPDATE t_grossiste SET str_LIBELLE = '${avant.replace(/'/g, "''")}' WHERE lg_GROSSISTE_ID = '${id}'`);
}
if (sql(`SELECT COUNT(*) FROM extranet_grossiste WHERE lg_GROSSISTE_ID = '${DPCI}'`) === '0') {
  poser.push(`INSERT INTO extranet_grossiste (lg_GROSSISTE_ID, source, modifie_le, modifie_par) VALUES ('${DPCI}', 'DPCI', NOW(), 'E2E')`);
  retour.push(`DELETE FROM extranet_grossiste WHERE lg_GROSSISTE_ID = '${DPCI}' AND modifie_par = 'E2E'`);
}
if (sql("SELECT COUNT(*) FROM extranet_collecte WHERE source = 'DPCI' AND module = 'LISTE_DPCI_BL' AND statut = 'COMPLETE'") === '0') {
  poser.push("INSERT INTO extranet_collecte (source, module, utilisateur, debut, fin, statut, message) VALUES ('DPCI', 'LISTE_DPCI_BL', 'e2e', NOW(), NOW(), 'COMPLETE', 'E2E')");
  retour.push("DELETE l FROM extranet_liste_ligne l JOIN extranet_collecte c ON c.id = l.collecte_id WHERE c.message = 'E2E' AND c.utilisateur = 'e2e'", "DELETE FROM extranet_collecte WHERE message = 'E2E' AND utilisateur = 'e2e'");
}
if (poser.length) {
  fs.writeFileSync(ETAT, JSON.stringify(retour));
  process.on('exit', rendre);
  poser.forEach((s) => sql(s));
}
