/* Nettoyage des donnees du test de facturation des carnets depot.

   Le test cree toutes ses lignes avec un identifiant qui commence par « E2ECD- » (en majuscules, suivi d'un tiret).
   La collation des bases est insensible a la casse : un simple LIKE 'E2ECD%' attrape aussi les vrais identifiants
   UUID qui commencent par « e2ecd » (constate sur appaul et leana le 14/12). Chaque suppression compare donc le
   prefixe en binaire (casse et tiret compris) ; le LIKE ordinaire qui l'accompagne garde l'usage de l'index.
   Aucun UUID ne porte de tiret en sixieme position : le prefixe « E2ECD- » ne peut designer que les lignes du test. */
const MARQUE = 'E2ECD';
const PREFIXE = MARQUE + '-';

/* tables dans l'ordre des suppressions (les lignes filles d'abord) et leur cle */
const TABLES = [
  ['t_facture_detail', 'lg_FACTURE_DETAIL_ID'],
  ['t_preenregistrement_detail', 'lg_PREENREGISTREMENT_DETAIL_ID'],
  ['t_facture', 'lg_FACTURE_ID'],
  ['t_preenregistrement_compte_client_tiers_payent', 'lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID'],
  ['t_preenregistrement', 'lg_PREENREGISTREMENT_ID'],
  ['t_compte_client_tiers_payant', 'lg_COMPTE_CLIENT_TIERS_PAYANT_ID'],
  ['t_tiers_payant', 'lg_TIERS_PAYANT_ID']
];

/* condition qui ne retient que les lignes du test */
function filtre(colonne) {
  return colonne + " LIKE '" + PREFIXE + "%' AND " + colonne + " LIKE BINARY '" + PREFIXE + "%'";
}

function requetes() {
  return TABLES.map(([table, cle]) => 'DELETE FROM ' + table + ' WHERE ' + filtre(cle));
}

function nettoyer(exec) {
  requetes().forEach((r) => exec(r));
}

module.exports = { MARQUE, PREFIXE, TABLES, filtre, requetes, nettoyer };
