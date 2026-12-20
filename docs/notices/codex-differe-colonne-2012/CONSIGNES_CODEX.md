# Contre-vérification : « Différé clients » lit le total de la colonne « Différé » (20/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base.

## Contexte
Balance vente caisse. L'ancienne balance affichait déjà une colonne « Différé » (lignes COMPTANT, CRÉDIT, part client,
TOTAL = `metaData.montantDiff`, somme des `mvttransaction.montantRestant`). Le 10/12 une tuile « Différé clients (ventes
à crédit) » avait été ajoutée avec un second calcul limité aux ventes à crédit (0 affiché pour une vente au comptant
laissée en différé). Le matin du 20/12, ce second calcul avait été étendu au comptant (clé `differeClients`).
L'utilisateur demande une simple retouche : reprendre le chiffre de l'ancienne balance.

## Changement (worktree `D:/projet/p3/differe-comptant-2012`, branche `PRES-/balance-differe-comptant-2012`, commit 72cddd487)
`git -C D:/projet/p3/differe-comptant-2012 show 72cddd487`
- `VentilationBalance.java` : la clé `differeClients` est supprimée (plus de second calcul).
- `EditionBalance.java` (PDF) : « Différé clients » = `metaData.montantDiff`, à côté de TOTAL CAISSE.
- `BalanceSaleCash.js` : tuile `data-vb="differeClients"` = `values.resume.montantDiff` (même valeur que la cellule
  TOTAL de la colonne « Différé » du tableau).
- Tests : `VentilationBalanceTest`, `BalanceCreditCaisseCoherenceTest`, `src/test/e2e/balance/test-balance-differe-client-1012.js`.

## À vérifier
1. Le chiffre de la tuile, du PDF et de la cellule TOTAL de la colonne « Différé » vient bien de la même valeur, sur
   l'écran et le PDF, pour toutes les périodes et tous les emplacements (dépôts compris).
2. Aucun autre lecteur de `differeClients` / `differeClientCredit` (JS, Java, jrxml, Excel, tableau de bord, ticket Z,
   autres écrans) ne casse : cherche dans tout `src/`.
3. `values.resume` est-il toujours présent quand la tuile est rendue (période vide, erreur, premier affichage) ?
   Le `<tpl if>` a été retiré.
4. Le PDF : `resume.has("montantDiff")` est-il vrai dans la réponse réelle (`metaData` construit depuis `SummaryDTO`) ?
5. Les tests échouent-ils bien sur l'ancien code et prouvent-ils le rapprochement tuile = TOTAL colonne = PDF = base ?
6. Toute régression possible (affichage, mise en page de la rangée « Résumé », export).

Pour chaque point : constat, fichier:ligne, gravité, et s'il est préexistant ou introduit. Indique clairement les faux
positifs écartés. Écris ta réponse complète en sortie.
