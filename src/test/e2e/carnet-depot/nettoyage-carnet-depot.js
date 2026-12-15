/* Donnees semees par test-facturation-carnet-depot.js, et leur nettoyage.
   Le test ne cree que des identifiants FIXES, tous prefixes « E2ECD- ». Le nettoyage les vise un
   par un, en comparaison BINAIRE : l'ancien « LIKE 'E2ECD%' » ignorait la casse et attrapait de
   vrais identifiants (UUID) commencant par « e2ecd » (appaul : 2 ventes et 5 lignes, leana :
   1 vente, le 15/12). */
const MARQUE = 'E2ECD';

/* Ordre de suppression : les enfants avant les parents (cles etrangeres). */
const TABLES = [
  { table: 't_facture_detail', cle: 'lg_FACTURE_DETAIL_ID', ids: [MARQUE + '-FD'] },
  { table: 't_preenregistrement_detail', cle: 'lg_PREENREGISTREMENT_DETAIL_ID', ids: [MARQUE + '-PD-0', MARQUE + '-PD-1'] },
  { table: 't_facture', cle: 'lg_FACTURE_ID',
    ids: [MARQUE + '-F-DEP-0', MARQUE + '-F-DEP-1', MARQUE + '-F-DEP-2', MARQUE + '-F-ORD-0', MARQUE + '-F-ORD-1'] },
  { table: 't_preenregistrement_compte_client_tiers_payent', cle: 'lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID',
    ids: [MARQUE + '-B-DEP', MARQUE + '-B-ORD'] },
  { table: 't_preenregistrement', cle: 'lg_PREENREGISTREMENT_ID', ids: [MARQUE + '-V-DEP', MARQUE + '-V-ORD'] },
  { table: 't_compte_client_tiers_payant', cle: 'lg_COMPTE_CLIENT_TIERS_PAYANT_ID', ids: [MARQUE + '-CC-DEP', MARQUE + '-CC-ORD'] },
  { table: 't_tiers_payant', cle: 'lg_TIERS_PAYANT_ID', ids: [MARQUE + '-TP-DEPOT', MARQUE + '-TP-NORMAL'] }
];

/* Condition exacte : la premiere moitie passe par l'index de la cle (BINARY seul force un parcours
   complet de la table) ; la seconde compare octet par octet (casse et espace final comptent). */
function condition(t) {
  const liste = '(' + t.ids.map(id => "'" + id + "'").join(',') + ')';
  return t.cle + ' IN ' + liste + ' AND BINARY ' + t.cle + ' IN ' + liste;
}

function requetesNettoyage() {
  return TABLES.map(t => 'DELETE FROM ' + t.table + ' WHERE ' + condition(t));
}

module.exports = { MARQUE, TABLES, condition, requetesNettoyage };
