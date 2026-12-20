# Retour de la contre-vérification Codex : Balance Depot, choix « TOUT » (20/12)

Avis complet : `codex.log`. Verdict de Codex : correction juste, défaut reproduit, aucune régression pour un dépôt seul
ni pour l'officine.

## Points et reconfirmation

| # | Avis de Codex | Reconfirmation (code relu) | Suite |
|---|---|---|---|
| 1 | Les 27 champs sommables sont bien cumulés ; HT, total espèces et fonds sont sommables | Confirmé (`buildBalance` 1017-1110) | Aucune |
| 2 | Panier moyen et ratios : mêmes règles que la balance d'un dépôt ; 8 contrôles indépendants contre `buildBalance` | Confirmé | Aucune |
| 3 | Commentaire « douze cases » imprécis : 13 cases visibles corrigées | Confirmé, commentaire seul | Corrigé (commentaires) |
| 4 | Test d'écran : arrondi JS des ratios différent de Java (201/200 → 100 au lieu de 101) | Confirmé, introduit par mon test | Corrigé (12 chiffres significatifs) |
| 5 | Test d'écran : dépôt inséré avant d'enregistrer son retrait | Confirmé, introduit | Corrigé (retraits enregistrés d'abord) |
| 6 | Test d'écran : contrôle du net qui accepte aussi le TTC ; grilles vides acceptées ; route sans les cases calculées | Confirmé, introduit | Corrigé |
| 7 | Test d'écran : virement, remise, règlement de différé et mouvements restent à 0 | Confirmé ; le test unitaire les couvre (2 000 tirages) | Laissé, signalé |
| 8 | PDF « toutdepot » : le modèle externe n'imprime que TTC, net, marge, nombre ; `convertJsonToSummaryDto` perd le différé | Confirmé ; préexistant, hors de la demande | Suspecté, non corrigé |
| 9 | Liste « Choisir un dépôt » : tous les emplacements hors officine ; TOUT : type 2 seulement | Confirmé à la lecture ; préexistant ; aucune base d'essai n'a d'autre type | Suspecté, non corrigé |
| 10 | PDF : double lecture des dépôts | Préexistant, performance | Non corrigé |
| 11 | Outil commun des tests : lots (`t_lot`) et numéros de l'officine non remis ; erreurs de nettoyage non bloquantes | Préexistant (outil commun) ; produit utilisé sans lot éligible | Signalé |

## Tests
- `BalanceTousDepotsCoherenceTest` : ancien code 0/2 (1 612 tirages en écart, 0 au lieu de 4 910) ; nouveau 2/2.
- `test-balance-tous-depots-2012.js` (domain8, providence) : ancien WAR 16/19 (« TOUT » montre un différé de 0 au lieu de
  3 730, un HT de 0 et un panier moyen de 0) ; nouveau WAR 19/19.
