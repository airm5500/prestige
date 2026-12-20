# Contre-vérification : chiffre complet malgré le prélèvement du « Menu personnel » (branche PRES-/chiffre-complet-2012-5dab11)

Lecture seule. Lis le code par `git show <commit>` et `git show <commit>:<chemin>` (commits de la branche
`PRES-/chiffre-complet-2012-5dab11` depuis `0422f57cd`), jamais dans les fichiers du disque d'un autre dossier.

## Besoin
Le « Menu personnel » (xtype `kobysky`, `FlagService.ponctionnerMontant`) prélève 30 à 35 % des ventes comptant en espèces
jusqu'à un montant cible. Il réécrit `t_preenregistrement.int_ACCOUNT` / `int_PRICE_OTHER`, `mvttransaction.montantAcc`,
`flag`, `flag_id`, et `vente_reglement.flaged_amount`, `flag_id`. Les états habituels (Ticket Z, Balance Vente/Caisse2,
Tableau de bord pharmacien, Statistique TVA2, Rapport d'activité, leurs PDF et Excel) affichaient alors un chiffre
réduit. Règle voulue : un seul chiffre partout, le vrai, sans tenir compte du prélèvement. Pas de menu parallèle.

## Correction
- `BalanceServiceImpl` : plus de déduction de `flaged_amount` (balance, modes de règlement, série par jour, tableau de bord,
  `buildVenteBalance`), plus de déduction de `montantAcc` des ventes `flag_id` dans la statistique TVA (périodique et par
  jour), `montantToRemove` (ancien prélèvement `flag` sans `flag_id`) vaut 0, `reglageSource` vaut toujours « normal ».
- `CaisseServiceImpl.montantAccount` (les deux variantes filtrées sur `flaged=TRUE`) vaut 0 : utilisé par
  `TvaDataServiceImpl` et `SalesStatsServiceImpl` (rapports TVA) pour retrancher la part signalée.
- `TvaDataServiceImpl.statistiqueTva` : plus de `montantFlag`.
- Non touché exprès : produits non pris en compte au CA (`bool_ACCOUNT`, `montantTTCDetatil` / `Real`) et UG, traités dans
  une autre branche ; balance « para » de `CaisseServiceImpl` (montant − montantAcc), chemins JSP (`MyBean`, `caisseManagement`).

## Tests
- `src/test/java/rest/service/impl/BalanceChiffreCompletCoherenceTest.java` : 5 000 tirages, échoue sur l'ancien code.
- `src/test/e2e/balance/test-chiffre-complet-prelevement-2012.js` : prélèvement appliqué par l'écran Menu personnel, puis
  rapprochement avant / après (balance écran + réponse + PDF, tableau de bord + Excel, TVA2, Ticket Z, rapport d'activité,
  base), bilan, ergonomie à trois tailles, remise à l'identique.

## À vérifier
1. Reste-t-il un chiffre affiché (écran, PDF, Excel, ticket, JSP) qui baisse après un prélèvement ? Cherche tous les
   lecteurs de `int_ACCOUNT`, `int_PRICE_OTHER`, `montantAcc`, `flag`, `flag_id`, `flaged_amount` et dis pour chacun si le
   chiffre change.
2. La correction a-t-elle changé un chiffre qui ne dépend pas du prélèvement (régression) ? En particulier : sites où
   `KEY_TAKE_INTO_ACCOUNT` = 1 sans prélèvement, `montantAccount` ailleurs, sources de balance gardées (`SourceBalance`,
   versions « signale » / « normal »), cache d'états.
3. `int_ACCOUNT` est écrasé par le prélèvement : peut-on retrouver la valeur d'origine (lignes `bool_ACCOUNT`) ? L'annulation
   (`FlagService.upadte`) la remet-elle juste ?
4. Les tests prouvent-ils la règle (écran réel, rapprochement, bilan, nettoyage exact, cas variés) ?
Rejoue les tests unitaires (`mvn -o -q test -Dtest=BalanceChiffreCompletCoherenceTest`). N'écris dans aucune base, ne lance
aucun test e2e. Classe chaque point : confirmé (preuve), suspecté, ou faux positif.
