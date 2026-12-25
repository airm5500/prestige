### Seconde relecture

| Point précédent | Verdict |
|---|---|
| Copies perdues à la reprise | ✅ Corrigé pour les nouvelles interruptions. Suppression après validation globale, famille en dernier. |
| Nouvel essai écrasant les copies | ✅ Corrigé. Refus si une copie subsiste. |
| Historique | ⚠️ Partiel. Transaction par ligne contre les interruptions, mais suppression concurrente toujours possible après `MAX(lg_ID)`. La purge depuis `DEBUT` subsiste également. |
| Collation | ✅ Corrigé par `BINARY` et `<=>`. |
| Remise incomplète seulement journalisée | ⚠️ Partiel. Les écarts passent par `ok()`, mais les exceptions échappant à `remettreTout` restent seulement journalisées (`pic-officine.js:661`). |
| Couverture des tests | ⚠️ Partielle. Coupure et reprise ajoutées, concurrence et recréation d’une famille toujours absentes. |

### Défauts introduits par la correction

- **Élevé — `remise-identique.js:49-54`**. Toute copie absente est silencieusement ignorée, sans distinguer un retrait interrompu d’une disparition accidentelle. La remise peut être déclarée réussie et les autres copies supprimées.
- **Moyen — `pic-officine.js:312-313,327`**. Les anciennes copies orphelines sans copie famille bloquent désormais tout nouvel essai, alors que `NETTOYER_SEUL=1` ne peut pas les reprendre.

**Avis défavorable en l’état**, principalement pour la suppression possible d’historiques concurrents et la validation silencieuse d’une sauvegarde incomplète.

Relecture statique uniquement. Aucune construction, aucun test, aucun accès à la base.