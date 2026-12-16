# Contre-verification : MAJ rapide de la reserve et reserve comptee depuis la saisie d'inventaire (13/12)

Branche `PRES-/inventaire-travaux-1212`, fichiers modifies non commites (`git diff`, `git status`) depuis `66ddec54b`.
Tu ne modifies aucun fichier, tu n'ecris dans aucune base, tu ne lances aucun test d'ecran (un seul test a la fois sur
le poste) : lecture du code et tests unitaires seulement. Ne lis aucune colonne nominative ; n'ouvre pas
`D:\CONF\LABOREX\CONF`.

## Cahier des charges valide
1. Colonne de rappel en lecture seule : « Stock réserve » (inventaire du rayon) / « Stock rayon » (inventaire de la
   reserve), lue avec la page, vide sans reserve.
2. Bouton sur la ligne d'un produit avec reserve, nouveau droit `P_INVENTAIRE_MAJ_RESERVE`, masque en consultation ;
   bulle sous la ligne (Entree enregistre et revient a la quantite, Echap revient sans enregistrer) :
   a. MAJ rapide comme le menu : nouveau rayon OU nouvelle reserve, l'autre deduit, total machine inchange ; la
      quantite comptee prend le rayon apres MAJ ;
   b. « reserve comptee » facultative : ecart reserve = reserve comptee - reserve deduite.
   Affichage « MAJ : 16 / 14 · réserve comptée 11 (−3) ». Modifiable jusqu'a la cloture. Rien ne bouge en stock avant.
3. Cloture, dans cet ordre : MAJ (repartition, total inchange ; une seule MAJ rapide « Inventaire X », une ligne par
   produit, un mouvement MAJ_RAPIDE) ; ecart de reserve (mouvement d'inventaire sur la reserve) ; inventaire du rayon
   comme avant (compte - stock rayon apres MAJ). Exemple : rayon 10, reserve 20, saisie rayon 16, reserve comptee 11
   -> ecart rayon 0, ecart reserve -3, rayon 16, reserve 11, total 27.
4. Tracabilite : badge dans le menu MAJ rapides (« Inventaire X, clôturé le … à … ») ; rapport imprimable ; colonne
   « écart réserve » dans la liste des ecarts imprimee ; suivi des mouvements juste ; MAJ « Inventaire X » non
   annulable.

## Choix faits (a contester si faux)
- La saisie garde sur `t_inventaire_famille` : `int_MAJ_QTE` (transfert, positif vers le rayon), valeurs vues,
  `int_RESERVE_COMPTEE`, auteur, heure ; `int_NUMBER_INIT` devient le rayon apres MAJ (depart hors MAJ + transfert) ;
  `int_NUMBER` aussi quand la repartition change. L'actualisation du stock ajoute `int_MAJ_QTE`.
- La cloture applique le transfert saisi a la reserve et au rayon EN BASE au moment de la cloture (une vente pendant
  l'inventaire reste comptee) ; reserve devenue insuffisante -> toute la cloture est refusee avec le produit nomme.
- Pas de MAJ sur un inventaire de la reserve (refus 422) ; la colonne de rappel y montre le rayon.
- L'inventaire est verrouille (FOR UPDATE) par la saisie et en tete de cloture ; seconde cloture refusee.

## A relire
- `MajReserveInventaire.java` (calcul pur), `ClotureMajReserve.java` (etape de cloture), `CommandeServiceImpl.cloturerInvetaire`.
- `InventaireServiceImpl.enregistrerMajReserve`, `refreshStockLigneInventaire`.
- `InventaireRessource` : `POST/GET ligne/maj-reserve`, `GET maj-reserve/pdf`, `stocksDesLignes`, `majReserve`
  (ligne de detail), `privilege-stock` (`majReserve`), `ecarts/pdf` (colonne ecart reserve).
- `EcartsInventaire.java` (colonnes et totaux de l'ecart de reserve).
- `ReserveServiceImpl.annulerMajRapide` (refus), `MajRapideDocuments.liste` (inventaire), `MajRapidesPanel.js` (badge).
- `editInventaireManager.js` : `colStockRappel`, `colMajReserve`, `rendreMajReserve`, `ouvrirMajReserve`,
  `chargerDroitMajReserve`, `beforecellclick`, bouton `btn_print_maj_reserve`.
- `TInventaireFamille` (colonnes en lecture seule), migration `V8.6.0__maj_reserve_inventaire.sql`.
- Tests : `MajReserveInventaireCoherenceTest`, `test-inventaire-maj-reserve-1312.js`.

## A chercher
- Erreur de calcul ou de signe (transfert, ecart, total), double application a la cloture, valeur perimee (cache
  EclipseLink de `TInventaireFamille`, merge qui ecraserait les colonnes ecrites en SQL) ;
- chemin qui modifie `int_NUMBER_INIT` sans tenir compte de `int_MAJ_QTE` (anciennes JSP comprises) ;
- concurrence : saisie pendant la cloture, deux postes, vente, transfert ou MAJ rapide du menu pendant l'inventaire ;
  ordre des verrous (inventaire, ligne, reserve, rayon) ; interblocage ;
- droits (sans le droit : bouton, routes, rapport ; stock machine expose a qui ne doit pas le voir) ;
- regression de la saisie d'inventaire (gel, requete de plus par page, curseur vole, navigation), de la cloture
  (recapitulatif, inventaire de reserve), de la liste des ecarts (sans ecart de reserve : edition identique), du menu
  MAJ rapides ;
- XSS dans la bulle, le libelle, le badge ; migration rejouable et compatible MariaDB des officines ;
- tests trop laches ou qui ne prouvent pas ce qu'ils disent.

## A rejouer
- `mvn -o -q test -Dtest=MajReserveInventaireCoherenceTest,MajRapideReserveCoherenceTest,EcartsInventaireCoherenceTest,EcartsInventaireNomEtNombreTest,CommentairesInventaireCoherenceTest`
  (JDK 11 : `C:\Program Files\AdoptOpenJDK\jdk-11.0.9.101-hotspot`), si le bac a sable le permet.

## Retour
Pour chaque point : fichier et ligne, gravite (bloquant / important / mineur), defaut introduit ou preexistant,
scenario concret qui le montre, et le test qui le prouverait. Ecris aussi ce que tu as verifie sans rien trouver.
