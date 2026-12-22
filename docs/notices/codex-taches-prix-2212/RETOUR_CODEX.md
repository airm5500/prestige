# Contre-vérification — Tâches en attente

**Verdict : corrections recommandées avant validation.** Les deux boutons répondent à la demande et le contrat serveur est respecté. Deux risques fonctionnels subsistent autour de la confirmation et du prix affiché.

Revue statique du diff `41608073d..HEAD` dans `D:/projet/p3/taches-2212`. Aucun fichier modifié, aucun test exécuté, conformément aux consignes.

## 1. Anomalies et risques

| Gravité | Localisation | Scénario | Origine |
|---|---|---|---|
| **Élevée** | `TachesInternes.js:163-165`, `correctifs-affichage.js:2987-3015` | L'utilisateur arme « Vente », puis la grille est rafraîchie ou retriée. La confirmation reste à sa position initiale, potentiellement devant un autre article. Sa validation traite la tâche initiale. | Préexistant |
| **Élevée** | `TachesInternes.js:43-50`, `TacheInterneService.java:306-319` | La fiche affiche 1 500, puis un autre utilisateur la passe à 1 800. « Fiche 1 500 » conserve réellement 1 800. « Vente » avec report peut écraser entre-temps la modification concurrente. | Affichage trompeur introduit, concurrence préexistante |
| **Moyenne** | `TachesInternes.js:43,79-81`, `TacheInterneService.java:193` | Si le prix courant est absent, le bouton peut présenter l'ancien prix comme prix actuel ou rester vide, selon la représentation du champ manquant par ExtJS. | Introduit |
| **Moyenne** | `TachesInternes.js:41-49`, `TacheInterneService.java:296-301` | Une tâche anormale avec `nouveauPrix = null` présente un bouton Vente sans montant. Le serveur peut clôturer la tâche sans reporter de prix, même avec la case cochée. | Présentation introduite, comportement serveur préexistant |
| **Moyenne** | `TachesInternes.js:163-165,407-420`, `correctifs-affichage.js:2977-2992` | Les deux boutons peuvent armer chacun leur confirmation. Deux validations successives avant le rechargement peuvent envoyer deux POST concurrents. Le second peut afficher une erreur après le succès du premier. | Préexistant |
| **Moyenne** | `TachesInternes.js:212`, `vente-theme.css:4149-4151` | Deux montants comportant six ou sept chiffres peuvent dépasser les 188 px disponibles. Les boutons ne permettent aucun retour à la ligne. | Introduit |
| **Moyenne** | `correctifs-affichage.js:2980-2992,3019-3026` | Au clavier, le bouton initial est accessible, mais la confirmation est ajoutée à la fin du `body` sans transfert de focus. L'utilisateur dispose de cinq secondes pour l'atteindre. | Préexistant, partiellement amélioré |

Le serveur protège néanmoins contre un double traitement effectif grâce à son `UPDATE ... WHERE statut = 'EN_ATTENTE'` et au contrôle du nombre de lignes modifiées, dans `TacheInterneService.java:297-305`.

## 2. Vérifications satisfaisantes

| Point | Conclusion |
|---|---|
| Clic sur le libellé ou le montant | `TachesInternes.js:158` utilise `getTarget('.tache-prix')`, qui retrouve aussi le bouton parent du `<b>`. |
| `renderer` d'une `actioncolumn` | Compatible avec la version ExtJS embarquée. `ext/src/grid/column/Action.js:248,287` conserve et appelle le renderer personnalisé. |
| Double déclenchement `cellclick` / `actioncolumn` | Aucun conflit identifié. `Action.js:382-386` recherche les classes propres aux icônes ExtJS, absentes des nouveaux boutons. |
| Confirmation | `correctifs-affichage.js:3006-3017` empêche la propagation et ignore les validations pendant les 400 premières millisecondes. |
| Prix égal à zéro | Correctement conservé et affiché. Les comparaisons explicites ne confondent pas zéro et valeur absente. |
| Format des montants | Cohérent pour les prix entiers fournis par le serveur. |
| Encodage des info-bulles | `TachesInternes.js:46` applique `Ext.String.htmlEncode`. Aucun défaut identifié. |
| Effet du CSS sur les autres écrans | Aucun autre usage de `.tache-prix` trouvé dans l'application. |
| Contrat serveur | Fiche envoie `false`. Vente envoie la valeur de la case. Endpoint et corps JSON inchangés. |
| Autres types de tâches | L'icône « Fait » conserve sa condition et son traitement. |

## 3. Limites des tests

Fichier `src/test/e2e/taches/test-taches-choix-prix-2212.js`.

| Gravité | Lignes | Ce que le test ne démontre pas |
|---|---|---|
| **Élevée** | 25, 96-99 | La remise « à l'identique » est incomplète. Le serveur modifie également `dt_UPDATED` dans `TacheInterneService.java:319`, mais le nettoyage restaure uniquement le prix et le taux de marque. |
| **Moyenne** | 24, 38, 62-69 | Les essais de largeur portent exclusivement sur des prix à quatre chiffres. Ils ne couvrent pas les grands montants. |
| **Moyenne** | 19, 69 | `chiffres()` supprime tous les caractères non numériques. Un montant incorrectement groupé ou contenant un signe erroné peut être accepté. |
| **Moyenne** | 47, 73-89 | Le comptage des trois envois vérifie un parcours séquentiel normal. Il ne démontre aucune protection contre deux confirmations concurrentes. |
| **Moyenne** | 18, 89 | Le contrôle des autres tâches couvre essentiellement leur statut et leur auteur de traitement. Il ne démontre pas l'absence de toute autre modification. |
| **Faible** | 59, 68-70 | Les info-bulles sont collectées mais leur contenu et leur encodage ne sont jamais vérifiés. |
| **Faible** | 84 | Le parcours Vente décochée ne vérifie pas immédiatement l'absence d'écriture dans le journal, contrairement à la promesse de l'en-tête. |

Ces lacunes sont introduites par le nouveau test. Aucun scénario ne couvre le rafraîchissement pendant la confirmation, le clavier, les prix nuls ou zéro, ni une modification concurrente après chargement.

## 4. Corrections prioritaires

1. **Annuler la confirmation** lorsque la ligne disparaît, que la grille est rafraîchie ou que sa position change.
2. **Sécuriser le prix présenté** en distinguant un prix indisponible et en contrôlant les modifications concurrentes.
3. Verrouiller les deux choix d'une même tâche pendant l'envoi.
4. Tester les grands montants et transférer le focus à la confirmation.
5. Restaurer également `dt_UPDATED` dans le nettoyage du test.

**Conclusion :** le remplacement de la coche et de la corbeille est pertinent et techniquement compatible avec ExtJS 4. Je réserve la validation définitive aux corrections des risques de confirmation obsolète et de prix affiché différent du prix réellement conservé.