# Retour de la contre-vérification Codex — Différé clients = total de la colonne Différé (20/12)

Verdict de Codex : conforme, aucune régression introduite (codex.log).

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| Tuile, TOTAL de la colonne, PDF | même valeur `metaData.montantDiff`, même formateur | relu BalanceSaleCash.js (TOTAL et tuile) et EditionBalance.java | rien à corriger |
| Lecteurs des anciennes clés | aucun dans `src/` | grep refait : seuls les tests et l'attribut `data-vb` | rien à corriger |
| `<tpl if>` retiré | `resume` toujours présent, 0 si vide | `n(v || 0)` relu | rien à corriger |
| `montantDiff` dans le PDF réel | présent, 0 compris (exécuté en mémoire) | e2e : PDF 4 910 | rien à corriger |
| Tests | 12/14 sur l'ancien code, 14/14 sur le nouveau | rejoué : mêmes résultats ; e2e 14/15 ancien, 15/15 nouveau | ligne crédit du test ciblée (Part client, CRÉDIT 0) |
| « Tous les dépôts » : différé cumulé à 0 | préexistant, gravité élevée, reproduit en mémoire | relu BalanceServiceImpl aggregateSummary/aggregateBalance : `montantDiff` non cumulé | hors de cette retouche : à prouver par un test d'écran puis corriger séparément |
| PDF : montants ≥ 100 milliards tronqués | préexistant | largeur du champ c4 du jrxml | non corrigé (montants irréalistes pour une officine) |
| Commentaire « douze indicateurs » obsolète, cache de 5 min | préexistants, faibles | — | non corrigés |
