Deuxieme relecture, en lecture seule, en francais. Ne modifie rien. Lis d'abord RETOUR_CODEX.md du meme dossier.
Ton point 2 (cloture rayon avec MAJ rapide et cloture reserve simultanees) est confirme : prouve par le cas 4 du test
(20/24). Corrige : VERROU_RESERVE_MAJ d'abord (toutes les reserves des lignes avec MAJ), puis VERROU_PRODUITS (fiche puis
stock, par produit). Voir `git diff` et src/test/e2e/retours/test-inventaire-cloture-verrous-0101.js.
Deja tranche, ne pas y revenir : nettoyage du journal du compte d'essai par audits/commun.js (convention du projet, compte
d'essai seul), marque fixe et verrou de domaine, sentinelle 'aucun'.
Verifie seulement :
1. le cycle rayon / reserve est-il ferme dans tous les ordres ? sinon, donne l'enchainement pas a pas ;
2. la correction introduit-elle un autre cycle qui n'existait pas avant le lot (vente, fusion, reprise, transfert et MAJ
   rapide de reserve, entree en stock, annulations) ? pas a pas, et dis si l'ancien code l'avait deja ;
3. MAJ rapide, refus et resultats inchanges ; inventaire sans MAJ ; inventaire d'un autre emplacement.
Pour chaque point : fichier:ligne, gravite, preexistant ou introduit. Termine par FUSIONNABLE ou NON FUSIONNABLE.
