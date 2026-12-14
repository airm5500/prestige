# Contre-vérification par Codex (6) : retours de ferke après la mise en place de la réserve (13/12)

Lecture seule : ne modifier aucun fichier, ne lancer ni build ni test d'écran (domain4 est pris par la non-régression).
Le diff à relire est celui du dossier de travail (`git diff` et les fichiers non suivis listés par `git status`), pas
encore commité. Les tests unitaires peuvent être lus et, si le JDK 11 est disponible, lancés hors ligne.

## Demandes de l'utilisateur
1. Liste réserve. Après l'inventaire, impossible d'appliquer la capacité maxi et le seuil mini rayon aux produits déjà
   en réserve. La décision : la capacité maxi rayon prend le stock rayon compté (le stock réserve si le rayon est à 0),
   et le seuil mini rayon vaut ½ par défaut.
2. Mise en place : afficher le prix de vente des deux produits (fiche R et principal).
3. Mise en place : bouton « Réactiver » quand le principal est désactivé (cause d'échec).
4. Mise en place : impression, et Rapport Excel qui suit le filtre « Afficher ».
5. MAJ rapides : consulter les échecs, les traiter et les réintégrer.

## Changements
- **Liste réserve**
  - `RegleListeReserve.capaciteStock` et son équivalent JS dans `ListeReserveGrid.js` (statics `capaciteStock`).
  - Choix « VMJ × / stock rayon » et bouton « Appliquer » (question dans le bouton) qui propose la règle à tous les
    produits en réserve de la recherche, sans toucher aux saisies manuelles. `ListeReserveService.tout` renvoie
    `stockRayon`.
- **Mise en place**
  - `MiseEnPlaceDocuments` : prix `prixPrincipal` et `prixSource` ; `FILTRES` et `retenue` (avec le filtre ECHEC) ;
    `rapport(user, id, filtre)` et `impression(user, id, filtre)` (PDF par `TableauPdf`).
  - `MiseEnPlaceReserveRessource` : `GET {id}/impression?filtre=` et `rapport?filtre=`.
  - `MiseEnPlaceGrid.js` : colonnes PV ; « Réactiver le principal » dans la colonne État (deux clics), qui appelle
    `POST ../api/v1/produit/enable-desactives/{id}` puis recharge ; boutons Imprimer et Rapport selon le filtre ;
    bouton « Reprendre les échecs ».
  - `ReserveServiceImpl` (validation d'une ligne de mise en place) : le refus « Stock introuvable » dit désormais
    « Le produit principal est désactivé… » quand le principal n'est pas `enable`.
- **Échecs**
  - Migration `V8.6.2__maj_reserve_echecs.sql` : colonne `dt_ECHEC`.
  - `apresValidation` (MAJ et mise en place) date le refus.
  - `MajRapideDocuments.abandonner` (appelé aussi par `terminer`) passe en ECHEC les lignes `A_VALIDER` dont
    `dt_ECHEC` est rempli, au lieu de les supprimer.
  - `liste` : `nbValidees` = VALIDEE ou ANNULEE ; nouveaux `nbEchecs` et `nbReprises` ; filtre `ECHECS`.
  - `reprendreEchecs` recopie les lignes en échec dans une nouvelle MAJ : pour une mise en place, par
    `MiseEnPlaceDocuments.importer` d'un CSV construit ; pour une MAJ simple, par `enregistrerLigne`. Les lignes
    d'origine passent à REPRISE.
  - `MajRapidesRessource` : `POST {id}/reprendre-echecs`.
  - `MajRapidesPanel.js` : colonne, filtre « Avec échecs », bouton « Reprendre les échecs » (question dans le bouton).

## Points à vérifier
- **Régressions.** Requêtes qui comptent ou filtrent par statut de ligne et qui traiteraient ECHEC ou REPRISE comme
  validée ou à valider : annulation d'une MAJ ou d'une mise en place, désactivation des fiches R, unicité d'une fiche R
  dans une mise en place en cours, inventaire depuis des MAJ, PDF des MAJ.
- **Reprise.** Double reprise possible (deux postes) ? Une ligne marquée REPRISE alors qu'elle n'a pas été recréée ?
  Une MAJ créée vide ? Droits : n'importe quel opérateur peut-il reprendre la MAJ d'un autre ?
- **Liste réserve.** Le bouton « Appliquer » peut-il écraser une saisie manuelle, ou changer un produit hors réserve ?
  `capaciteStock` Java = JS ?
- **Filtre.** Écran, PDF et Excel retiennent-ils les mêmes lignes ? Voir `MiseEnPlaceFiltreCoherenceTest`.
- **Réactivation.** Effets de bord de `enable-desactives` : stocks, codes grossiste, journal.
- **Tests.** Ceux-ci suffisent-ils, et que manque-t-il ?
  - `test-liste-reserve-regle-stock-1312.js` (20/20) ;
  - `test-reserve-mise-en-place-retours-1312.js` (20/20) ;
  - `test-reserve-echecs-reprise-1312.js` (23/23) ;
  - les tests unitaires (`RegleListeReserveCoherenceTest`, `MiseEnPlaceFiltreCoherenceTest`).

Pour chaque point : fichier et ligne, gravité, défaut introduit ou préexistant, et le test qui le prouverait.
Répondre en français.
