# Contre-vérification : inversion des menus par paire (écrans d'origine « sans produits cochés »)

Lecture seule : ne modifie aucun fichier. Branche PRES-/menus-hors-ca-1812-15af7b ; diff à relire :
`git diff 1ab839a04..24c68d522` (1ab839a04 = paires dans l'ancien sens, déjà relues : docs/notices/codex-menus-sans-coches-1812).

## Décision de l'utilisateur (19/12)

« garder les écrans d'origine sans produits cochés ; pour ne pas faire perdre les utilisateurs ». Donc :
- Ticket Z, Balance Vente/Caisse2, Tableau bord pharmacien, Statistique sur TVA2, Rapport activité gardent nom, droit
  et chiffre d'avant (sans les produits cochés hors chiffre d'affaires) ; sur capitale, la balance de novembre reste à
  180 455 168 ;
- leurs copies deviennent « … tout compris » (migration V8.9.0 refaite, renommée ensuite V8.9.2 (collision avec PRES-/rapports-caisses-serveur), correctifs-affichage.js, même droit et même
  statut que le menu d'origine) ;
- la ligne « VENTES HORS CHIFFRE D'AFFAIRES » du Z est hors de ce changement (décision attendue) ;
- titres : seule la version « tout compris » le dit (PDF, Excel, TVA, grilles) ; l'origine garde ses titres d'avant.

## À vérifier, point par point

1. Les cinq écrans d'origine envoient sansCoches=true (ou rien) partout : écran, PDF, Excel, routes annexes (analyse,
   panier, évolution du CA), et retrouvent exactement leurs titres d'avant le 18/12 (compare avec c2c29b2a4).
2. Les cinq copies envoient sansCoches=false partout et disent « tout compris » dans leurs titres.
3. Contrôleurs : un écran introuvable doit donner « sans » (comportement d'avant), jamais « tout compris ».
4. Migration (V8.9.0, devenue V8.9.2) : rejouable, droit, statut, module et rang repris ; aucune trace de l'ancienne V8.9.0
   (xtypes *sanscoches) dans le code, les vues, correctifs-affichage.js, metro-icones.js ; V8.9.1 n'est pas prise.
5. Tests : test-menus-tout-compris-rapprochement-1812.js (paires), test-hors-ca-rapprochement-1812.js,
   test-ticketz-balance-especes-0512.js, test-ticketz.js, test-evolution-ca-0312.js : bons écrans, bons sens,
   peuvent-ils passer à tort ?
6. Toute régression par rapport au comportement d'avant le 18/12 pour les utilisateurs des menus d'origine.

Réponds par point : confirmé / suspecté / faux positif, avec le fichier et la ligne cités, et la gravité.
