Relecture en lecture seule, en francais. Ne modifie rien.
Correctif : `git diff` sur src/main/java/rest/service/impl/achats/LivreNonFactureService.java (ordre des verrous de la
reprise « livre non facture »), et test src/test/e2e/achats/test-livre-non-facture-verrous-vente-0101.js (fichier nouveau).
Defaut prouve (11/12 avant) : la reprise prenait toutes les fiches puis les stocks ; une vente de detail tient le stock de
la boite sans sa fiche puis demande la fiche suivante : erreur 1213. Correction : fiche puis stock, produit par produit trie.
Verifie :
1. l'ordre est le meme que MvtProduitServiceImpl.verrouillerArticles et FusionProduitService.verrouillerProduits ;
2. aucun nouvel interblocage avec entree en stock, retour fournisseur, annulation de BL, rattrapage d'UG, ajustement,
   inventaire, facture recue et son annulation ;
3. lecture du stock apres verrou toujours a jour (REPEATABLE READ, cache JPA) ;
4. lignes de stock en double ou inactives ; emplacement de l'utilisateur ; messages et montants inchanges ;
5. le test echoue bien sur l'ancien code, nettoie tout ce qu'il cree et rien d'autre.
Pour chaque point : fichier:ligne, gravite, preexistant ou introduit, preuve. Termine par FUSIONNABLE ou NON FUSIONNABLE.
