# Contre-vérification par Codex : fusion de produits (13/12)

Relecture **en lecture seule** de la branche `fusionArticle` (partie de `e20faf362`). Ne rien modifier, ne rien écrire
en base, ne lancer aucun serveur ni test d'écran. Rendre l'avis dans la réponse. Diff : `git diff e20faf362..HEAD`.
Notice : `docs/notices/NOTICE_FUSION_PRODUITS.md`.

## Ce qui a été fait

- Migration `V8.6.1__fusion_produits.sql` : types de mouvement 15 à 18, droit `P_FUSION_PRODUIT`, menu, tables
  `t_fusion_produit` et `t_fusion_produit_ligne`.
- `FusionPlan` (calcul pur), `FusionProduitService` (refus, aperçu, exécution sous verrou FOR UPDATE, annulation,
  historique), `FusionProduitRessource` (`v1/fusion-produit`), `VentesFusionnees`.
- Suivi des mouvements (`ProduitServiceImpl`) : colonnes Fusion + / Fusion − ; stock initial et final du jour lus par
  emplacement (correction d'un défaut préexistant).
- Écran ExtJS `FusionProduits.js`, action de la fiche article (`FamilleManager.js`), bandeau et case de `detailArticle.js`.
- Tests : `FusionPlanCoherenceTest` (8000 cas), `VentesFusionneesCoherenceTest`, `test-fusion-produits-1312` (53/53),
  `test-fusion-cas-ferke-1312` (18/18).

## Ce qui est demandé

1. Régression, cas oublié, erreur de calcul, risque sur les données (stock, lots, réserve, codes grossistes).
2. De près :
   - tables liées à `lg_FAMILLE_ID` oubliées par la fusion ou l'annulation ;
   - annulation : refus si la cible a bougé, retour exact de tous les éléments (codes, EAN, cip2, lots, réserve, statut) ;
   - concurrence (vente pendant la fusion), ordre des verrous, interblocage ;
   - lecteurs des types 15 à 18 : écrans, exports, états, suivi complet, stock à une date, tableaux de bord qui
     filtrent les types de mouvement et ignoreraient ou compteraient mal la fusion ;
   - correction du stock initial/final par emplacement : régression possible ailleurs ;
   - droits : chaque appel REST contrôlé.
3. Pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, et le test qui le prouverait.
