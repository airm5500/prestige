# Contre-vérification : unités gratuites comptées à partir de l'activation (commit 747bb95ac)

Lecture seule. Le dossier de travail peut changer de branche pendant ta relecture : lis le code par
`git show 747bb95ac`, `git show 747bb95ac:<chemin>` et `git show 747bb95ac~1:<chemin>`, jamais dans les fichiers du disque.

## Besoin
Sur fatima, activer KEY_CHECK_UG a fait baisser le chiffre d'affaires des journées passées : les rapports recalculaient la
part UG depuis les lignes (int_UG x prix) pour toutes les ventes. Règle voulue : activer le paramètre sur un site ne change
pas les chiffres passés ; seule la part UG enregistrée avec la vente (mvttransaction.montantttcug, posée à la vente
seulement quand le paramètre est actif) est déduite.

## Correction
`BalanceServiceImpl` : dans BALANCE_SQL_QUERY, RAPPORT_SQL_QUERY, TABLEAU_BOARD_SQL et TVAS_SQL, la part UG d'une vente
n'est comptée que si `m.montantttcug <> 0`.

## Test
`src/test/e2e/balance/test-ug-a-partir-activation-1812.js` : écran « Balance Vente/Caisse2 », réponse, PDF et base ; J1 avant
activation, J2 après ; 20/25 sur l'ancien code (5 échecs, tous sur J1 après activation), 25/25 sur la correction.

## À vérifier
1. Toutes les requêtes qui retirent les UG sont-elles couvertes (balance, rapport d'activité, tableau de bord, TVA, ticket Z,
   états de caisse, exports, `TvaDataServiceImpl`, chemins JSP) ? Liste celles qui recalculent encore depuis les lignes et
   dis si cela change un chiffre affiché.
2. L'alias `m` désigne-t-il bien mvttransaction dans chaque requête modifiée ? Une vente peut-elle avoir plusieurs
   mouvements (doublon de lignes, somme faussée) ou aucun (vente exclue) ?
3. Cas limites : vente avec UG enregistrée partiellement, annulation (montantttcug négatif ?), vente à crédit, vente
   modifiée, part UG enregistrée mais différente de la somme des lignes.
4. Le test prouve-t-il vraiment la règle (écran réel, rapprochement écran = réponse = PDF = base, bilan, nettoyage par
   marque ZZE2E-UG, paramètre remis) ?
Ne lance aucun test e2e et n'écris dans aucune base. Classe chaque point : confirmé (preuve), suspecté, ou faux positif.
