Troisieme relecture, courte, en lecture seule, en francais. Ne modifie rien. Lis RETOUR_CODEX_2.md du meme dossier.
Ton point 2.1 est retenu : le stock d'une ligne sans ecart ni MAJ n'est plus verrouille (VERROU_PRODUITS, stock_ecrit NULL).
Voir `git diff` et src/test/e2e/retours/test-inventaire-cloture-verrous-0101.js (controle NOWAIT ajoute au cas 1).
Verifie seulement :
1. le cycle 2.1 est-il ferme (A sans ecart ni MAJ, B avec MAJ) ?
2. reste-t-il un cycle INTRODUIT par le lot, absent de l'ancien code (git show HEAD:...) ? pas a pas, sinon dis « aucun ».
   Les cycles deja presents avant le lot sont hors sujet : cite-les en une ligne.
3. la condition du stock verrouille couvre-t-elle toutes les ecritures de stock de la cloture (STOCK_RAYON, ClotureMajReserve) ?
Termine par FUSIONNABLE ou NON FUSIONNABLE.
