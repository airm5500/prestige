Relecture en lecture seule, en francais. Ne modifie rien.
Correctif : `git diff` (ClotureInventaireSql.VERROU_PRODUITS, CommandeServiceImpl.cloturerInvetaire, test unitaire) et test
nouveau src/test/e2e/retours/test-inventaire-cloture-verrous-0101.js.
Defaut prouve (10/18 avant) : la cloture d'un inventaire du rayon ecrivait tous les stocks puis toutes les fiches ; une
reprise « livre non facture » ou une vente au comptant simultanee etait interrompue (erreur 1213). Correction : verrou
produit par produit trie (fiche, reserve des lignes avec MAJ rapide, stock) avant toute ecriture.
Verifie :
1. l'ordre reel des verrous de la requete sous MariaDB (tri de la table derivee, STRAIGHT_JOIN, elimination de table) ;
2. aucun NOUVEL interblocage introduit : vente, annulation de vente, transfert et MAJ rapide de reserve, entree en stock,
   retour, ajustement, fusion, saisie d'inventaire en cours, seconde cloture, cloture de deux inventaires ;
3. MAJ rapide pendant la cloture (ClotureMajReserve) : lectures toujours a jour, refus inchanges ;
4. duree et etendue des verrous sur un inventaire de 10 000 lignes (ventes en attente : plus longues qu'avant ?) ;
5. inventaire de reserve inchange ; lignes sans stock ou sans fiche ; resultats et messages inchanges ;
6. le test echoue sur l'ancien code, nettoie ce qu'il cree et rien d'autre.
Convention du projet : chaque test a une marque fixe et un verrou de domaine, deux passages simultanes sont impossibles.
Pour chaque point : fichier:ligne, gravite, preexistant ou introduit, preuve. Termine par FUSIONNABLE ou NON FUSIONNABLE.
