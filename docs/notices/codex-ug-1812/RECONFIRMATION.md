# Reconfirmation du retour Codex (tour 1, commit 747bb95ac)

| Point de Codex | Reconfirmation | Suite |
|---|---|---|
| Anciennes ventes (part enregistrée 0) gardent leur CA | confirmé (test : J1 à 0 = J1 à 1 = 12 700) | — |
| Part enregistrée ≠ UG des lignes (vente servie en partie) : déduction des lignes | **confirmé par un test qui échoue** (vente G : lignes 1 600, enregistré 800 ; J2 = 3 800 au lieu de 4 600) | **corrigé** : balance, rapport et tableau de bord déduisent `SUM(m.montantttcug)` ; 29/29 |
| UG de produits hors CA déduites du CA | réglé par la même correction (la part enregistrée remplace le recalcul des lignes) | — |
| Le test lisait la grille masquée `balanceGrid` | **confirmé** (`hidden: true` dans BalanceSaleCash.js) | **corrigé** : le test lit le tableau visible (ligne COMPTANT, ligne CRÉDIT, net du TOTAL = CA NET du PDF) |
| Commentaire « CA NET issu des règlements » faux | confirmé (P_KPI_CA = net du résumé) | corrigé |
| TVA : UG retirées du seul taux 0 | confirmé, **préexistant**, sans lien avec l'activation | non corrigé (aucune preuve d'un chiffre faux introduit) ; signalé |
| Ticket Z ne retire pas les UG (écart avec la balance) | confirmé, **préexistant** ; le ticket Z ne change pas à l'activation | non corrigé ; signalé |
| Panier moyen par famille sans retrait UG | confirmé, préexistant, état annexe | non corrigé ; signalé |
| Vente ancienne modifiée après activation | suspecté, non reproduit | non corrigé |
| Vente préparée avant l'activation, close après | suspecté | non corrigé |
| `TvaDataServiceImpl`, alias `m`, doublons de mouvements, annulations négatives | faux positifs (Codex) ; reconfirmé : index unique `pkey_unq` sur `mvttransaction.pkey` | — |
