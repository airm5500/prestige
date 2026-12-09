# Retour de Codex et reconfirmation : produits sous seuil non suggérés (09/12)

Revue de `954f3a2d2` et `36e2f3fe7` au-dessus de `d791dc7ab`, en lecture seule. Codex a rejoué les tests sur domain5
(`clementine_sugg`), sans redéployer.

## Tests rejoués par Codex

| Test | Résultat Codex |
|---|---|
| `EtatCommandeFicheSqlTest` | 3/3 |
| `SuppressionSuggestionTraceTest` (3000 suppressions, 3000 retraits) | 2/2 |
| `test-suggestion-apres-reception-0912.js` | 17/17 |
| `test-suppression-suggestion-trace-0912.js` | 16/16 |
| `test-etat-fiche-coherence-0912.js` | 5/5 (0 écart sur 11 196 fiches, 3600 contrôles après 300 opérations) |

Codex n'a pas pu lancer `mvn test` dans son bac à sable (`AccessDeniedException` de javac à la fermeture d'un JAR,
propre au bac à sable). Il a compilé les deux classes de test à part, puis lancé Surefire avec les classes du WAR
déployé. Le même `mvn test` passe hors du bac à sable (Claude Code : 3/3 et 2/2).

## Avis de Codex : aucun défaut confirmé ; remarques suspectées, reconfirmées une à une

| # | Avis de Codex (suspecté) | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Point 2 : boucle après commit, un appel par produit ; latence d'un gros BL non mesurée. | Réel, mais mesuré. Les tests d'entrée en stock rejoués passent : `test-entree-stock-bl-lot-0212` 35/35, `test-entree-stock-bilan-1311` 34/34, `audits/test-ecran-stock-entree-bl` 14/14. La boucle tourne après le commit : un incident ne remet pas en cause l'entrée. | Pas de correction. |
| 2 | Point 2 : produit déconditionné : le recalcul vise le parent, le comptage interroge l'enfant. | Exact, mais ce comptage ne sert qu'au total écrit dans le journal serveur (niveau FINE). La suggestion elle-même suit `proccessSuggetion`, inchangé, comme à la vente. | Pas de correction. |
| 3 | Point 3 : un retrait mixte par équivalence DCI (lignes avec et sans reliquat) peut écrire deux lignes de journal pour la même suggestion. | Exact : deux appels à `journaliserRetrait`, donc deux lignes. Chaque ligne est juste (motif, utilisateur, produits) ; il n'y a ni perte ni doublon de produit. | Pas de correction : aucun test n'échoue. Comportement signalé. |
| 4 | Point 3 : un échec d'écriture du journal peut annuler le retrait. | Le journal est écrit dans la transaction du retrait, comme la copie dans `t_suggestion_ligne_retiree`. C'est voulu : un retrait ne doit pas passer sans trace. | Pas de correction. |
| 5 | Point 4 : risque d'erreur MariaDB 1442 (instruction qui modifie une table à déclencheur en lisant `t_famille`). | Écarté. Recherche dans `src/main/java` : aucun DELETE ou UPDATE de `t_order_detail`, `t_suggestion_order_details`, `t_order` ou `t_suggestion_order` ne lit `t_famille`. Le seul DELETE avec jointure (`SupportMaintenanceServiceImpl`) ne joint que `t_order`. Les suppressions groupées (`removeInBulk`, `JobCalendar`) ne filtrent que sur l'identifiant. Rejoués par l'écran : nettoyage 18/18, bandeau 23/23, entrée de BL, BL en lot. | Pas de correction. |
| 6 | Point 4 : des chemins de vente anciens testent `b_CODEINDICATEUR != 1`. | Les valeurs 3/1 (passée), 2/1 (en cours), 1/1 (suggestion) et 4/3 sont celles des anciens déclencheurs. Seul changement : la fiche revient à 0/0 quand plus rien n'est en cours, au lieu de rester à 1 pour toujours. C'est la correction voulue. Le rattrapage remplace aussi les `NULL` par 0, ce qui supprime un risque de `NullPointerException` sur `!= 1`. | Pas de correction. |
| 7 | Tests : le contrôle de fin ne vérifie pas que les fiches sont remises à l'identique. | Exact. | Renforcé : `remettre` compare chaque ligne remise à la sauvegarde, colonne par colonne (hors `dt_UPDATED`, réécrit par le déclencheur de `t_famille`). Les trois tests exigent 0 écart. Ce contrôle a d'abord échoué (16/17, 15/16, 4/5). La remise par `INSERT … ON DUPLICATE KEY UPDATE` passait par les déclencheurs BEFORE INSERT, qui remplaçaient `dt_LAST_MOUVEMENT` (`t_famille`) et `dt_CREATED` (`t_famille_stock`) par l'heure courante. Aucune donnée d'essai ne restait. La remise passe désormais par `UPDATE … JOIN` sur la clé primaire : 17/17, 16/16, 5/5. |

## Mesure du coût des déclencheurs (point 4)

Commande de 300 lignes, dans une transaction annulée, trois passages :

| Base | Création (ms) | Passage en entrée en stock (ms) | Clôture (ms) |
|---|---|---|---|
| `clementine` (anciens déclencheurs) | 20 à 79 | 16 à 26 | 4 à 20 |
| `clementine_sugg` (V8.4.2) | 68 à 141 | 78 à 86 | 134 à 150 |

Environ 0,3 s de plus pour 300 lignes. La fiche n'est réécrite que si son état change.

## État final (après la reconfirmation)

`test-suggestion-apres-reception-0912` 17/17, `test-suppression-suggestion-trace-0912` 16/16,
`test-etat-fiche-coherence-0912` 5/5 ; unitaires 3/3 et 2/2. Non-régression sur domain5 : `test-suggestion-nettoyage-0312`
18/18, `test-suggestion-bandeau-nettoyage-2211` 23/23, `audits/test-ecran-stock-entree-bl` 14/14,
`achats/test-entree-stock-bl-lot-0212` 35/35, `achats/test-entree-stock-bilan-1311` 34/34.
