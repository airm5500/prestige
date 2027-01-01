# Prestige : version finale 10 du 01/01/2027

- Fichier : `prestige-officine-2027-01-01-finale10.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `9cc9039aae5e6769e0dd04cf861f344130f9dde68c143fbeae3bd6daea640b84`
- Code : commit `835b2be42`, fusionné le 01/01/2027 dans `integration/recette-2026-10-29` (`cdcb3f64e`).
- Remplace la version finale 9, dont elle garde tout le contenu (fusion de produits, droit de facture).
- Campagne complète 67 sur la base capitale : 192 lancements de tests, 180 verts, 12 en échec, aucun défaut nouveau.

## Corrections

### Clôture d'inventaire pendant une vente ou une reprise
- Avant : si une vente au comptant ou une reprise « livré non facturé » tombait au même moment que la clôture, sur les
  mêmes produits, elle pouvait être refusée (« Echec de validation de la vente »). La clôture, elle, aboutissait, et le
  stock restait juste.
- Maintenant : l'une attend simplement que l'autre finisse, puis les deux aboutissent.
- Même correction entre la clôture d'un inventaire du rayon et celle d'un inventaire de la réserve.

### Reprise « livré non facturé » pendant la vente d'un détail
- Même défaut, même correction : la vente n'est plus interrompue.

Aucun changement d'écran, de calcul ni de droit.

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Déployer le WAR. Prestige est coupé 3 à 6 minutes.
3. Depuis la finale 9 : aucune migration, aucun réglage. Depuis une version plus ancienne, les migrations passent seules
   au démarrage ; suivre aussi la notice de la finale 9 (droits à vérifier) et les précédentes.
4. Sur chaque poste, vider le cache du navigateur (Ctrl + F5), puis se reconnecter.

## Retour à la version finale 9
Redéployer son WAR. Rien n'est à défaire en base.

## Tests
- Blocages prouvés sur l'ancien code, puis corrigés :
  - clôture contre reprise, vente au comptant, vente d'un détail et clôture de réserve : 10/18 avant, 25/25 après ;
  - reprise contre vente d'un détail : 11/12 avant, 12/12 après.
- Inventaire de 11 203 lignes : la réservation des produits, ajoutée à la clôture, prend moins de 0,1 seconde.
- Campagne 67, le 01/01 de 14 h 15 à 17 h 38 : 124 classes de tests unitaires sur 124 au vert, et 192 lancements de tests
  d'écran, de cohérence et de bilan, dont 180 au vert. Elle ne rejoue pas tous les tests du dépôt (environ 1 300).
- 9 échecs étaient déjà dans la campagne 66, avec les mêmes résultats.
- 3 échecs viennent du passage à 2027, dans les tests et non dans Prestige : mois de janvier encore sans achat, seuils
  recalculés au 1er du mois, année 2017 sortie de la liste des dix années. Tests corrigés et rejoués : 24/24, 45/45, 56/56.

## À savoir
- Ces blocages ont été reproduits en essai. Aucun blocage relevé dans les journaux de pharmacie de décembre n'a pu être
  relié à une clôture d'inventaire.
- Pendant la clôture d'un gros inventaire, une vente des mêmes produits peut attendre la fin de la clôture.
- D'autres croisements plus anciens sont possibles, par exemple entre deux entrées en stock simultanées. Ils ne sont pas
  prouvés et n'ont pas été modifiés.
- Les points « À savoir » de la finale 9 restent valables.
