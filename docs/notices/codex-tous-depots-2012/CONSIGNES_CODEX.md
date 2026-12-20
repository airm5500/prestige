# Contre-vérification : Balance Depot, choix « TOUT » (tous les dépôts), 20/12

Lecture seule. Travaille dans `D:/projet/p3/tous-depots-2012` (branche `PRES-/balance-tous-depots-2012`, commit
`b5225220e` et suivants ; base : le lot `98d4f9d11`). Compare avec `git diff 98d4f9d11..HEAD`.

## Contexte
Écran GESTION COURANTE > Balance Depot (`BalanceSaleCashDepot.js`, route `/api/v1/balance/balancesalecashdepot`).
Avec « TOUT » (`emplacementId=ALL`), `BalanceServiceImpl.getBalanceForAllDepots` cumule les balances de chaque dépôt
d'extension (type 2). Tu avais signalé que `montantDiff` n'était pas cumulé. En fait douze cases du « Résumé Global
Détaillé » restaient à 0.

## Correction
- `aggregateSummary` cumule toutes les cases sommables de `SummaryDTO` ;
- `completerRatios` recalcule panier moyen et ratios sur les cumuls, avec les mêmes règles que `buildBalance`.

## Tests
- `src/test/java/rest/service/impl/BalanceTousDepotsCoherenceTest.java` : 2 000 tirages, graine fixe, plus le cas
  2 710 + 2 200 = 4 910. Il échoue sur l'ancien code (1 612 tirages en écart) et passe sur le nouveau.
- `src/test/e2e/balance/test-balance-tous-depots-2012.js` : deux dépôts d'essai, quatre ventes variées dans les
  dépôts, écran réel (TOUT, puis chaque dépôt), comparaison case par case, route, grille, nettoyage.

## À vérifier
1. Chaque case cumulée est-elle juste ? Y a-t-il une case oubliée ou cumulée à tort (champ non sommable) ?
2. Panier moyen et ratios : mêmes règles que la balance d'un dépôt ?
3. Le PDF « toutdepot » (`generateBalanceReport`, `convertJsonToSummaryDto`) porte-t-il désormais HT, TVA, remise,
   virement et panier moyen justes ? Reste-t-il un écart ?
4. Les tests prouvent-ils le défaut (échec sur l'ancien code) ? Sont-ils faibles quelque part ? Le nettoyage du test
   d'écran est-il complet (dépôts, stocks, ventes, mouvements, clients d'essai) ?
5. Y a-t-il une régression possible pour un dépôt seul ou pour la balance de l'officine ?

Écris ta réponse complète en sortie. Pour chaque point : constat, fichier:ligne, gravité, défaut introduit ou
préexistant, et preuve (test ou raisonnement reproductible).
