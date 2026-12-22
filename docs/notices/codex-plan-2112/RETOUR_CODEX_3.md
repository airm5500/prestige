## Verdict — Bloquant pour les tests sur base partagée

Les corrections fonctionnelles sont cohérentes. Le refus des avoirs Tedis intervient avant toute transaction. Deux risques de suppression de données étrangères aux tests subsistent.

### Points restants

| Gravité | Fichier et ligne | Scénario |
|---|---|---|
| **Élevée** | `test-import-tedis-10-colonnes-2112.js:18-21` | Un autre test importe une commande Tedis avec le même compte pendant l'exécution. Le nettoyage supprime également cette commande, ses lignes et ses traces. Utiliser les `orderId` renvoyés par le serveur. |
| **Élevée** | `test-utilisateurs-desactives-2112.js:85` | Un autre traitement crée un employé rattaché à un utilisateur pendant le test. Le nettoyage peut supprimer cet employé. Restreindre la suppression aux créations attribuables au scénario. |
| **Faible** | `FileFormaManager.java:131-149` | Une requête multipart sans fichier provoque une exception avant le `finally`. Le `ThreadLocal` vide reste attaché au thread. Défaut préexistant, sans incidence sur le refus normal des avoirs. |
| **Faible** | `XLSXController.js:35-39` | Si ce contrôleur est réactivé, il affichera une erreur générique au lieu du motif Tedis. Il est actuellement désactivé dans `ImportXLS.js:16`. |

### Vérifications conformes

- **Dépôt** — Modifier et Supprimer sont identifiés par leur colonne après déplacement. L'impression reste indépendante.
- **Tedis** — Les formats de BL normaux documentés sont acceptés. Le refus est limité à `TEDIS` et `TEDIS_2`.
- **Refus d'avoir** — Réponse JSON correctement exploitée par `ImportXLS.js`, nettoyage du `ThreadLocal` et aucune transaction ouverte.
- **Syntaxe** — Les cinq fichiers JavaScript modifiés passent `node --check`. `git diff --check` passe également.

**Réserve** — La détection des avoirs repose exclusivement sur le nom du fichier. Un avoir renommé sans marqueur `AV-` échappe au contrôle.

Relecture effectuée en lecture seule. Aucun fichier modifié. Tests Java et E2E non exécutés.