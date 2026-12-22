**Verdict : il reste un point BLOQUANT pour la fusion.**

| Point | Contre-vérification |
|---|---|
| **1 – Horloge** | Partiellement corrigé. Une panne reconnue préserve le repère et suspend le suivi. Une exception SQL non reconnue retourne encore un tableau vide et peut faire perdre la détection du recul. `HorlogeVeille.java:140-145,199-203`. |
| **3 – Reprise** | Partiellement corrigé. La panne à la validation est comptabilisée si sa cause est reconnue. La reprise nocturne est ajoutée. Le compteur global et le faux succès en cas de rattrapage concurrent subsistent. `PilotageAgregats.java:513-515,541-543`, `PilotageAgregatScheduler.java:85-88`. |
| **Nouvelle régression** | Risque de minuteurs multiples si la reprise du démarrage et la tâche nocturne échouent pendant la même coupure. `PilotageAgregatScheduler.java:91-98,135-137`. |

**`photosDeTrop` affaiblit légèrement le test.** Le principe est pertinent, mais la fin de toutes les requêtes signalées ne garantit pas la fin de l’incident. Une requête bloquée encore non signalée peut maintenir celui-ci. Une photographie supplémentaire serait alors acceptée à tort. `coupure-domaine-0812.js:55-63`, `SuiviBlocages.java:94-100`.

**BLOQUANT — `HorlogeVeille.java:145`.** Retourner `null` pour toute exception de lecture du repère, en conservant une journalisation adaptée. Seule une lecture réussie sans ligne doit produire un tableau vide.

Les autres réserves restent non bloquantes pour cette correction ciblée.

Lecture statique uniquement, aucun fichier modifié, aucun test lancé.