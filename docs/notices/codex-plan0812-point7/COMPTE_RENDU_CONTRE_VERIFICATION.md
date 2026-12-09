# Plan du 08/12, point 7 : compte rendu

Branche `PRES-/plan0812-point7-apercu-ticket`, commit `1f9c2719f`. Aucune migration.

## Ce qui est livré
- Ventes terminées : icône loupe « Aperçu du ticket » à côté de « Réimprimer le ticket ».
- Fenêtre d'aperçu : le ou les tickets que l'icône réimprimerait, dessinés par le serveur à la largeur de l'imprimante
  du poste ; « Imprimer » ferme la fenêtre et passe par la même réimpression (même règle de date, même route) ;
  « Fermer » ; si l'aperçu est impossible, le motif s'affiche dans la fenêtre et « Imprimer » reste grisé.
- Serveur : `GET vente/ticket/{reedition|depot}/{id}/image` (et `/image/texte`), lecture seule.

## Endroits où la donnée apparaît, et test de rapprochement
Fenêtre (images), route image, texte de l'image, réédition que l'icône imprime, lignes de la vente en base :
`src/test/e2e/plan0812/test-apercu-ticket-ventes-terminees-0812.js`.

## Règles de calcul, et test de cohérence
Largeur de l'image (demandée, sinon celle du poste pour son aperçu, sinon 80 mm ; toujours 58 ou 80 ; tient dans
la fenêtre) : `ApercuTicketLargeurCoherenceTest` (20 000 cas, graine 20261208, et cas choisis).

## Traces attendues, et test de bilan
L'aperçu n'écrit rien : vente, mouvements, règlements, recettes identiques avant et après ; « Fermer » n'imprime rien ;
« Imprimer » envoie une seule requête, identique à celle de l'icône.

## Cas variés
Comptant (qté 2 et 1), assurance liée (ticket assurance seul), comptant liée (ticket combiné seul), aperçu impossible.
Dépôt : non joué, aucune vente de type dépôt (4 ou 5) dans les 11 copies locales.

## Échec d'abord, puis réussite
e2e : 3/4 sur l'ancien code (icône absente), 29/29 sur le nouveau. Test de cohérence : ne compile pas sur l'ancien
code, 2/2 sur le nouveau.

## Non-régression (domain9, laborex_v1_db)
reedition-combinee 13/13, duplicata 17/17, ventes-largeur 2/2, demande63 36/36, demande66 29/29, modeles-ticket
32/32, ticket-vente-modifiee 64/64, modifier-vente-deja-modifiee 6/6, champ-periode-7-ecrans 51/51,
double-clic-fenetres 15/15.
Échecs identiques sur l'ancien code (préexistants, hors du point 7) : reedition-un-ticket 6/7 (attend deux tickets,
décision du 08/11 remplacée le 29/11), demande70 7/8 (organismes sur le ticket 58 mm), recette-date-vente 6/7
(champ `dtStart` masqué).

## Contre-vérification Codex (`RETOUR_CODEX.md`) : avis, reconfirmation, suite
1. Aperçu différent de l'impression (ancien modèle forcé au nouveau) : **faux positif en pratique** ; le modèle par
   défaut des tickets de vente est le nouveau, aucune officine n'a choisi l'ancien (laborex_v1_db, capitale,
   pontmain : nouveau ; appaul, clementine, leana, moaye, providence : par défaut ; lagunes, marchedivo : table
   absente). Ventes antérieures à la mise à jour : l'impression passe par l'ancienne JSP, l'aperçu par la
   réédition ; remarque, sans défaut prouvé.
2. Code-barres écrit sur disque pendant l'aperçu : **préexistant** (mêmes chemins que les aperçus existants) ; rien
   d'autre n'est écrit (bilan du test) ; pas de correction.
3. Contrôle d'accès par vente : **préexistant** (routes `apercu` existantes, connexion exigée) ; remarque.
4. Colonne d'actions élargie, fenêtre : le test de largeur des ventes (3 tailles) reste à 2/2 ; pas de défaut prouvé.
5. Coût du rendu PNG : remarque ; aperçu de quelques centaines de ms sur le poste d'essai.
6. Oracles du test : remarques retenues (dépôt non joué faute de données, sortie imprimée interceptée).
7. Textes et règles : remarques, sans défaut.
