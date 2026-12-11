# Contre-verification : retours du 11/12 sur la reserve (lecture seule)

Depot : branche `PRES-/retours-1112-reserve`, partie de `5ac578ae6`. Voir `git log 5ac578ae6..HEAD` et
`git diff 5ac578ae6..HEAD`. Ne rien modifier, ne rien ecrire en base, ne lancer aucun test d'ecran (le poste les
serialise par verrou). Les tests unitaires peuvent etre lus ; s'ils sont lances, seulement
`mvn -o -q test -Dtest='MajRapide*CoherenceTest'`.

Application : Prestige (gestion d'officine), Java EE sur Payara, ExtJS 4.2, MariaDB. Regles du projet : aucune
regression ; aucune fenetre surgissante pour une modification (la confirmation se fait dans le bouton) ; tout nouveau
travail par API REST ; ne jamais ecrire dans une base de production ; une donnee ecrite en base doit etre relue par un
lecteur et un test.

## Ce qui a ete fait

A. Onglet MAJ RAPIDES de la gestion des reserves (`src/main/webapp/general/app/view/stockmanagement/reserve/`) :
   couleur d'onglet distincte de celle d'un onglet selectionne, sans bord colore (`ReserveManager.js`) ; curseur dans la
   recherche du produit ; « Nouvelle reserve » avant « Nouveau rayon » ; recalcul de l'autre valeur a chaque frappe ;
   saisies controlees (pas de negatif, pas de decimale, pas plus que le total) ; Entree ramene a la recherche ; code
   scanne (CIP ou EAN, zeros de tete) ajoute directement ; Valider vert ; Annuler avec confirmation dans le bouton ;
   listes de motifs elargies (`MajRapideGrid.js`, `ReserveServiceImpl.produitsMajRapide`, `codeNormalise`).
B. HISTORIQUE : filtre « MAJ RAPIDES » (`HistoriqueGrid.js`, `ReserveServiceImpl.clauseHistorique`).
C. Suivi mouvement article (complet et 2) : colonnes elargies pour lire les en-tetes (`correctifs-affichage.js`,
   `window.PrestigeEntetes`, `MonitoringArticle.js`, `MonitoringArticleComplet.js`).
MAJ enregistrees (demande de l'utilisateur en cours de travail) : « on doit pouvoir creer comme une commande et chacun
fait son traitement et valide ; liste des MAJ, consulter le detail, imprimer, creer un inventaire pour une ou plusieurs
MAJ ; par ligne l'operateur, la date et l'heure ; annuler une MAJ avec un droit ».
   - `V8.5.5__maj_rapides_enregistrees.sql` (tables, droit P_RESERVE_MAJ_RAPIDE_ANNULER) ;
   - `rest/MajRapidesRessource.java`, `rest/service/impl/MajRapideDocuments.java`,
     `ReserveServiceImpl.majRapide` (rattachement de la ligne validee) et `annulerMajRapide` ;
   - ecran `MajRapidesPanel.js` (liste paginee, Nouvelle MAJ, Reprendre / Consulter, detail, Imprimer, inventaire,
     Annuler la MAJ) et `MajRapideGrid.js` (saisie liee a la MAJ, chaque ligne enregistree, Terminer la MAJ) ;
   - droits : `ReserveRessource.droits`, `Header.js` (`PrestigeDroitsReserve.majRapideAnnuler`).
D. Lenteur d'annulation de vente : seul le script de mesure `src/test/e2e/perf/mesure-annulation-vente-0912.js` change
   (pages lues sur disque par annulation). Aucune correction de code.

Tests : `src/test/e2e/stock/test-reserve-maj-rapide-retours-1112.js`, `test-reserve-maj-rapides-enregistrees-1112.js`,
`test-reserve-maj-rapide-0812.js`, `test-suivi-mvt-entetes-1112.js` ; unitaires
`MajRapideSaisieEcranCoherenceTest`, `MajRapideReserveCoherenceTest`, `MajRapideDocumentsCoherenceTest`.

## A verifier, en citant fichier et ligne

1. Stock : une MAJ validee, puis annulee, laisse-t-elle exactement les traces attendues (un mouvement par ligne, un
   inverse rattache par ligne, stocks rayon et reserve revenus, rien d'autre) ? L'annulation est-elle bien tout ou rien
   (transaction, `markRollback`, `doMove` dans la meme transaction) ? Double validation ou double annulation possibles
   (deux postes, deux clics, requete rejouee) ?
2. `MajRapidesRessource.valider` : une ligne refusee a l'enregistrement est-elle bien exclue de la validation ? Une
   ligne d'une autre MAJ ou d'un autre emplacement peut-elle etre validee, lue, imprimee ou inventoriee ?
3. Droits : chaque route controle-t-elle le bon droit ? Un operateur peut-il modifier, valider, terminer ou abandonner
   la MAJ d'un autre ? Le bouton d'annulation est-il cache sans le droit et la route refusee ?
4. `MajRapideDocuments` : requetes SQL (parametres, emplacement, `IN ?2` avec une liste), `rafraichirVus` (ecriture
   pendant une lecture GET : detail et PDF), `abandonner` / `terminer`, statut d'une MAJ dont toutes les lignes sont
   validees, MAJ vides laissees en base.
5. Ecran : enregistrements asynchrones de lignes (ordre, course avec « Valider », ligne retiree pendant un
   enregistrement), reprise d'une MAJ sur un autre poste, retour a la liste, Annuler (A9) avec une MAJ, focus et
   saisie au clavier (A2 a A7), grille paginee a 1280x600, aucune fenetre surgissante.
6. Regressions : ancien chemin `POST v1/reserve/maj-rapide` toujours utilisable ; historique, onglets et droits des
   autres onglets inchanges ; `PrestigeEntetes` sur d'autres grilles ; couleurs des autres onglets.
7. Migration V8.5.5 : rejouable, compatible MariaDB 10.6, droits donnes aux bons profils, nom des contraintes.
8. Tests : chaque test echoue-t-il bien sur l'ancien code ? Les tests retirent-ils toutes leurs donnees (MAJ,
   inventaire, droits, mouvements) ? Rapprochements manquants (ecran, PDF, base) ? Cas varies (quantite 0, total
   atteint, refus, deux operateurs) ?
9. Securite : aucun secret, aucune donnee nominative de patient journalisee.

Pour chaque point : constat, gravite (bloquant / a corriger / mineur), defaut introduit ou preexistant, et l'essai qui
le prouverait. Ecrire en francais.
