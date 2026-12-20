# Contre-vérification : index de l'état de l'horloge

Lecture seule. Branche PRES-/horloge-index-createdat-1912, diff avec 0422f57cd :
`src/main/resources/db/migration/V8.9.1__mvttransaction_index_createdat.sql` et
`src/test/e2e/perf/test-horloge-index-1912.js`.

Constat (rapport du jour du 18/12, SERVEUR) : GET api/v1/horloge/etat à 8,4 s ; MariaDB 8,39 s, 1,33 million de lignes
examinées. La requête `HorlogeService.etat` (COUNT(*) FROM mvttransaction WHERE createdAt > ? AND typeTransaction <> ?)
n'avait pas d'index utilisable (createdAt seulement en second dans l'index emplacement + createdAt).

À vérifier :
1. La migration : numéro V8.9.1 libre (8.9.0 est pris sur la branche PRES-/menus-hors-ca-1812-15af7b, non fusionnée),
   idempotence, coût de création de l'index sur une grosse table en production (verrou, durée), conflit de nom.
2. Effet sur les écritures de mvttransaction (chaque vente) et sur les autres requêtes : un plan pourrait-il basculer
   sur ce nouvel index et devenir plus lent (balance, tableau de bord, Z, requêtes filtrant createdAt + emplacement) ?
3. Résultat identique de la requête (aucun changement de code Java).
4. Solidité du test (rapprochement, jeu d'essai, nettoyage limité à ses lignes ZZE2E-HORLOGE).

Réponds par point : confirmé / suspecté / faux positif, avec la ligne citée.
