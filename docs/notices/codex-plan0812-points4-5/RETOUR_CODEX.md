# Contre-vérification du plan du 08/12 — points 4 et 5

Revue statique de la branche `PRES-/plan0812-points4-5-reserve` par rapport à `integration/recette-2026-10-29`. Lecture seule, sans exécution des tests.

### 1. Une clôture d’inventaire peut être écrasée par une MAJ rapide

**Gravité** importante · **Origine** préexistante dans le chemin de transfert, reprise par cette branche.

La MAJ rapide verrouille la réserve puis lit le rayon sans verrou. Une clôture d’inventaire concurrente peut écrire le rayon et le stock par type au moyen de SQL qui ne met pas à jour la colonne `@Version`. Par exemple, une MAJ rapide lit un rayon à 10 et vise 8. Si la clôture enregistre 7 entre cette lecture et l’écriture du transfert, la MAJ rapide peut ensuite enregistrer 8 et tracer un départ à 10. Le verrou sur la réserve et le contrôle optimiste du rayon ne détectent pas cette écriture SQL.

[ReserveServiceImpl.java:950](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:950) · [ReserveServiceImpl.java:1750](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:1750) · [ClotureInventaireSql.java:29](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ClotureInventaireSql.java:29) · [TFamilleStock.java:71](/D:/projet/p3/plan0812-points4-5/src/main/java/dal/TFamilleStock.java:71)

### 2. Le transfert peut rendre `int_NUMBER` négatif

**Gravité** importante · **Origine** préexistante dans `doMove`, reprise par cette branche.

Le transfert vers la réserve contrôle `int_NUMBER_AVAILABLE`, puis retire la quantité de `int_NUMBER` également. Si une fiche contient 6 disponibles et 3 dans `int_NUMBER`, une MAJ rapide vers un rayon cible de 2 transfère 4 unités. Le disponible et le stock rayon par type passent à 2, tandis que `int_NUMBER` passe à −1. Le total affiché reste cohérent et masque cette anomalie.

[ReserveServiceImpl.java:499](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:499)

### 3. L’API accepte un mouvement sans les stocks vus

**Gravité** importante · **Origine** introduite par la branche.

Chaque valeur vue est comparée uniquement si elle est renseignée. Avec un rayon passé de 4 à 3 depuis la constitution du panier et une réserve à 10, une requête qui omet `rayonVu` et vise un rayon à 9 peut transférer 6 unités. La même requête avec `rayonVu: 4` est refusée. L’écran transmet les deux valeurs, mais le serveur autorise leur omission.

[ReserveServiceImpl.java:931](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:931) · [MajRapideReserve.java:65](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/MajRapideReserve.java:65)

### 4. Une entrée mal formée empêche de traiter les autres produits du panier

**Gravité** mineure · **Origine** introduite par la branche.

Avec un panier contenant un produit valide puis `null`, `arr.getJSONObject(i)` lève une exception pendant la lecture du panier. L’appel au service par produit n’a pas lieu et le produit valide ne bénéficie pas du traitement indépendant prévu.

[ReserveRessource.java:465](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/ReserveRessource.java:465)

### 5. L’onglet apparaît pendant le chargement des droits et reste visible si la requête échoue

**Gravité** importante · **Origine** introduite par la branche pour MAJ RAPIDES.

Pour un compte sans le droit, l’onglet est présent tant que `/reserve/droits` est en attente. Si la requête échoue, le cache garde `{}`, `majRapide()` continue de renvoyer `null`, et le gestionnaire ne retire l’onglet que pour `false`. Les trois routes contrôlent le droit côté serveur. Le défaut concerne la visibilité de l’onglet.

[ReserveManager.js:178](/D:/projet/p3/plan0812-points4-5/src/main/webapp/general/app/view/stockmanagement/reserve/ReserveManager.js:178) · [ReserveManager.js:220](/D:/projet/p3/plan0812-points4-5/src/main/webapp/general/app/view/stockmanagement/reserve/ReserveManager.js:220) · [Header.js:648](/D:/projet/p3/plan0812-points4-5/src/main/webapp/general/app/view/Header.js:648) · [ReserveRessource.java:423](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/ReserveRessource.java:423)

### 6. La LISTE RÉSERVE peut afficher un refus déjà effacé en base

**Gravité** mineure · **Origine** préexistante pour la priorité donnée au résultat local, avec un écart écran/base introduit par la persistance des refus.

La colonne État consulte `me.refus` avant les données de la ligne chargée. Si une session reçoit un refus, puis qu’une deuxième session enregistre le même produit avec succès, la première peut recharger la liste « Tous » et continuer à afficher l’ancien refus. Le filtre « Refusés » et les exports interrogent la base et excluent alors le produit.

[ListeReserveGrid.js:339](/D:/projet/p3/plan0812-points4-5/src/main/webapp/general/app/view/stockmanagement/reserve/ListeReserveGrid.js:339) · [ListeReserveGrid.js:381](/D:/projet/p3/plan0812-points4-5/src/main/webapp/general/app/view/stockmanagement/reserve/ListeReserveGrid.js:381) · [ListeReserveService.java:157](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ListeReserveService.java:157) · [ListeReserveService.java:388](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ListeReserveService.java:388)

### 7. Le test à 1280 × 600 laisse passer un débordement vertical

**Gravité** remarque · **Origine** introduite par la branche dans le test.

Le scénario contrôle la visibilité du bouton et des colonnes ainsi que le débordement horizontal. Un panier assez rempli pour déclencher un défilement vertical pourrait passer ce contrôle. Le scénario ne vérifie pas non plus qu’un clic suivi d’un cran de molette modifie la quantité et recalcule la valeur complémentaire.

[test-reserve-maj-rapide-0812.js:175](/D:/projet/p3/plan0812-points4-5/src/test/e2e/stock/test-reserve-maj-rapide-0812.js:175)

### Vérifications complémentaires

- Le panier appelle le service via le proxy EJB et ouvre une transaction `REQUIRES_NEW` par produit. Les deux sens mettent à jour le stock rayon par type à partir du disponible. Le chemin MAJ rapide désactive la remise à zéro du compteur de ventes. Les appels historiques conservent cette remise à zéro lors du réassort. [ReserveServiceImpl.java:508](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:508) · [ReserveServiceImpl.java:965](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:965) · [ReserveServiceImpl.java:997](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:997)
- L’origine, le libellé figé du motif et le commentaire sont écrits dans la transaction du mouvement. L’historique et son Excel les lisent, et l’annulation est refusée côté service pour cette origine. Les lecteurs de suivi et d’audit examinés restent compatibles avec les types `ASSORT` et `REASSORT` et les champs de stock qu’ils exploitent. [ReserveServiceImpl.java:970](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:970) · [ReserveServiceImpl.java:1073](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:1073) · [ReserveServiceImpl.java:1203](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ReserveServiceImpl.java:1203) · [ProduitServiceImpl.java:1171](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ProduitServiceImpl.java:1171) · [AuditAnalyseService.java:124](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/audit/AuditAnalyseService.java:124)
- Le dernier refus est enregistré par produit et emplacement, puis supprimé lors d’un enregistrement sans refus. L’écran, l’Excel et le PDF utilisent le filtre `REFUSES`. Le test unitaire couvre les deux sens, les saisies simples et doubles, la conservation du total et les valeurs vues périmées. Les scénarios E2E comparent les stocks et les compteurs avant/après, les traces de l’historique et de son Excel, ainsi que les refus en base et le contenu des exports. Les scénarios concurrents des points 1 et 6 restent à couvrir. [ListeReserveService.java:385](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/service/impl/ListeReserveService.java:385) · [ReserveRessource.java:641](/D:/projet/p3/plan0812-points4-5/src/main/java/rest/ReserveRessource.java:641) · [MajRapideReserveCoherenceTest.java:60](/D:/projet/p3/plan0812-points4-5/src/test/java/rest/service/impl/MajRapideReserveCoherenceTest.java:60) · [test-reserve-maj-rapide-0812.js:194](/D:/projet/p3/plan0812-points4-5/src/test/e2e/stock/test-reserve-maj-rapide-0812.js:194) · [test-liste-reserve-refus-0812.js:171](/D:/projet/p3/plan0812-points4-5/src/test/e2e/stock/test-liste-reserve-refus-0812.js:171)