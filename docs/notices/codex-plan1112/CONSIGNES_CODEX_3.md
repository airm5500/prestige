# Contre-vérification Codex, plan du 11/12, point 4 (extension du 11/12)

Accord de l'utilisateur : « oui pour les trois recherches ». Le blocage d'une espace, « - », « * » ou « + » en tête
(à la frappe et au collage) s'étend :
- au filtre Motif du journal des ventes en saisie (`JournalSaisieVente.js`, `#jsvMotif`) ;
- à la recherche Client de la vente : `clientSearchTextField` (VenteVNO.js, DoDevis.js), `queryClientAssurance`
  (vente/user/ClientGrid.js, vente/endepot/ClientGrid.js, devis/form/DevisClientGrid.js), `rechercheClient`
  (parcours ordonnance) ;
- à la recherche Médecin : `rechercheMedecin` (parcours ordonnance), `queryMedecin` (fenêtre de choix, VenteCtr.js).

Le mécanisme est celui du point 4 (`window.PrestigeRecherche`, fin de `correctifs-affichage.js`), activé par
`rechercheSansSigne: true`. Commits : 5f33966ef et suivants sur `PRES-/plan11122026-1f12f9`.

À faire, en lecture seule :
1. Relire chaque champ marqué : oubli d'une recherche Client ou Médecin de la vente (autres fenêtres, ayants droit) ?
2. Effet de bord : une recherche client par téléphone ou par numéro commençant par « + » (indicatif) devient-elle
   impossible ? Un motif commençant par « - » est-il une saisie légitime ?
3. Relire le test `src/test/e2e/vente/test-recherche-sans-signe-en-tete-1112.js` : les nouveaux champs sont-ils
   vraiment joués par les gestes de l'utilisateur, et la vérification réseau a-t-elle un sens pour chacun ?

Retour attendu dans `RETOUR_CODEX_3.md` : pour chaque point, constat, endroit cité (fichier:ligne), gravité,
confirmé ou suspecté.
