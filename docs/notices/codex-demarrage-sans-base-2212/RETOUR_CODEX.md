# Contre-vérification du démarrage sans base

**Verdict : correction pertinente, mais validation avec réserves importantes.** Le scénario de Tenena est nettement amélioré lorsque MariaDB refuse franchement les connexions. En revanche, une base dont le port répond mais qui reste indisponible expose encore Prestige à des blocages et à une perte de détection du recul de l’horloge.

J’ai examiné le diff, les sources correspondantes et les tests en lecture seule, sans modifier de fichier ni lancer de test.

## 1. Transactions EJB, reprise et concurrence

| Gravité | Constat et preuve | Origine |
|---|---|---|
| **Élevée** | L’annulation du mois n’annule pas nécessairement ses détails. Les règlements peuvent avoir été validés dans leur propre transaction avant la panne des grossistes. `PilotageAgregats.java:899,909-915,935-943` | Transactions séparées préexistantes, incohérence rendue possible par la nouvelle annulation du mois |
| **Élevée** | Une exception remontée par le conteneur à la sortie de la transaction peut être absorbée par `prechauffer()` sans incrémenter le compteur. Le scheduler considère alors le préchauffage comme réussi et ne programme aucune reprise. `PilotageAgregats.java:532,541-545`, `PilotageAgregatScheduler.java:85-88` | Défaut de reprise introduit |
| **Moyenne** | Le compteur atomique est partagé entre toutes les invocations. Une panne rencontrée par une requête utilisateur peut interrompre un préchauffage sain. `PilotageAgregats.java:146-158,525-532` | Introduit |
| **Moyenne** | Si un rattrapage est déjà actif, `prechauffer()` retourne immédiatement zéro. Le scheduler assimile cette absence de travail à un succès et lance les courbes. `PilotageAgregats.java:513-515`, `PilotageAgregatScheduler.java:76-88` | Garde préexistante, défaut de reprise introduit |
| **Moyenne** | Le singleton conserve son verrou exclusif pendant tout le préchauffage de reprise. La tâche nocturne peut donc attendre, et inversement. `PilotageAgregatScheduler.java:35,76-88,101-107,128-140` | Verrou préexistant, exposition supplémentaire introduite |
| **Moyenne** | Une erreur de création du minuteur ou une exception dans `reprendre()` est journalisée sans nouvelle tentative. `PilotageAgregatScheduler.java:91-107` | Introduit |
| **Faible** | Si l’exécuteur est absent ou refuse la tâche, les courbes sont exécutées dans le thread appelant, sous le verrou du singleton. `PilotageAgregatScheduler.java:117-125` | Préexistant |

### Ce qui est correct

- `NOT_SUPPORTED` sur la classe et `REQUIRES_NEW` sur les calculs individuels sont cohérents. Les appels passent bien par le proxy EJB `moiMeme`. `PilotageAgregats.java:49-50,176-177,891-892`.
- `setRollbackOnly()` est appelé dans la méthode transactionnelle du mois. Je ne vois pas d’utilisation illégale dans une méthode `NOT_SUPPORTED`. `PilotageAgregats.java:912-918`.
- Le `TimerService` programmatique et `@Timeout` sont compatibles avec ce singleton à transactions gérées par le bean. Le minuteur non persistant convient à une reprise réinitialisée au prochain démarrage. `PilotageAgregatScheduler.java:42,69-70,93,101`.
- `AtomicInteger` garantit la visibilité et l’atomicité des incréments. Le problème est l’attribution d’une panne à une opération particulière.

**Recommandation.** Faire remonter un résultat explicite du préchauffage distinguant réussite, base indisponible, travail déjà en cours et erreur. Réserver le compteur global à la supervision.

## 2. Sonde de disponibilité

| Gravité | Constat et preuve | Origine |
|---|---|---|
| **Élevée** | Un port TCP ouvert ne garantit ni l’acceptation des sessions MariaDB, ni l’authentification, ni la disponibilité du pool. Le blocage initial reste possible. `SondeBase.java:59-70` | Limite introduite par la sonde, blocage préexistant |
| **Élevée** | Une réponse positive reste valable cinq secondes après une coupure. Pendant cette fenêtre, les appels peuvent encore entrer dans le pool. `SondeBase.java:49-56` | Introduit |
| **Moyenne** | La seconde annoncée limite `connect()`, mais ne borne pas la résolution DNS, la lecture de `domain.xml` ni l’attente du verrou `synchronized`. `SondeBase.java:49-55,65,73-81` | Introduit |
| **Moyenne** | Une liaison lente ou une perte de paquets peut produire un faux négatif pendant cinq secondes, même si une connexion existante du pool reste utilisable. `SondeBase.java:27-29,65-69` | Introduit |
| **Moyenne** | Une configuration non reconnue fait déclarer la base joignable. Les variables Payara, certaines URL complexes et les adresses IPv6 ne sont pas correctement résolues par l’analyse actuelle. `SondeBase.java:60-62`, `PoolMariaDb.java:32-70` | Analyseur préexistant, nouvel usage |
| **Faible** | En fonctionnement normal et sous sollicitation continue, environ douze lectures et analyses de `domain.xml` et douze connexions TCP courtes par minute et par JVM. `SondeBase.java:49-55,64-65,76-78` | Introduit |

Le nom JNDI est cohérent avec les deux unités de persistance du projet. `PoolMariaDb.java:13` et `persistence.xml:4,11`.

Concernant les caisses, la latence pertinente est celle **entre la JVM qui exécute la sonde et MariaDB**. Si les caisses interrogent un Payara central avec MariaDB locale, leur propre latence réseau ne ralentit pas directement cette sonde.

La sonde constitue donc une optimisation utile, mais elle ne garantit pas une réponse en une seconde ni une absence totale de recours au pool.

## 3. Horloge et blocage des opérations

### Élevée — Le recul peut encore être perdu au démarrage

**Défaut préexistant, correction incomplète.**

Le scénario suivant reste possible.

1. MariaDB ouvre son port TCP.
2. La sonde répond positivement.
3. La lecture de `horloge_repere` échoue.
4. `repere()` retourne un tableau vide.
5. `suivi.passer()` initialise son estimation à partir de Windows en l’absence de référence Internet.
6. Au passage suivant, l’estimation persistée est ignorée puisque le suivi est déjà démarré.

Preuves :

- `HorlogeVeille.java:129-139,188-196`
- `SuiviHorloge.java:81-85,100-107`
- `DecisionHorloge.java:124-135`

C’est le défaut que je corrigerais en priorité. Une lecture impossible doit être distinguée d’une lecture réussie sans repère enregistré.

### Élevée — Une opération peut passer avant la réévaluation

**Comportement préexistant, fenêtre supplémentaire introduite.**

Au démarrage sans cache et sans Internet, l’aperçu initial peut considérer l’heure Windows comme plausible. Si MariaDB revient pendant les cinq secondes de validité d’une sonde négative, une opération métier peut atteindre la base avant la prochaine vérification du recul.

- `HorlogeVeille.java:108-119,228-242`
- `DecisionHorloge.java:120-135`
- `HorlogeBlocageFilter.java:75-85`

Le filtre laisse également passer la requête lorsque la décision d’horloge déclenche une exception. Ce dernier comportement est préexistant.

### Autres constats

| Gravité | Constat et preuve | Origine |
|---|---|---|
| **Élevée** | Si la sonde est positive mais que la lecture SQL échoue, le dernier repère valide est remplacé par un tableau vide. Une régularisation connue peut disparaître. `HorlogeVeille.java:115-117,136-139` | Préexistant, non couvert |
| **Moyenne** | Le cache utilise `System.currentTimeMillis()`. Après un recul réel de Windows, un cache peut demeurer considéré frais beaucoup plus de cinq secondes. `HorlogeVeille.java:81-84,109-111` | Préexistant |
| **Moyenne** | Une apparition puis une levée du blocage entièrement pendant la panne ne produisent aucune trace persistante. `HorlogeVeille.java:188-190,239-241` | Conséquence introduite de la suspension de la veille |
| **Moyenne** | Le suivi mémorise la transition avant la réussite des écritures SQL. Si celles-ci échouent, le prochain passage peut ne pas reproduire la trace. `SuiviHorloge.java:87-107`, `HorlogeVeille.java:193-211` | Préexistant |
| **Moyenne** | La trace d’une saisie en régularisation sollicite toujours la base, même avec une sonde négative. `HorlogeBlocageFilter.java:91-102`, `HorlogeVeille.java:293-299` | Préexistant |
| **Faible** | `HorlogeService` utilise le fuseau par défaut lorsque la base est absente, sans conserver le dernier fuseau lu. `HorlogeService.java:42,55-70` | Repli préexistant, désormais immédiat |

### Ce qui fonctionne

Quand la sonde détecte réellement l’absence de MariaDB, la veille ne démarre plus prématurément le suivi. Les derniers paramètres et le dernier repère restent disponibles en mémoire.

Une fois l’ancre établie, l’estimation progresse avec `nanoTime()`. La durée de régularisation continue donc à être évaluée, même pendant la panne.

Preuves dans `HorlogeVeille.java:86-95,112-114,188-190` et `SuiviHorloge.java:64-68,112-125`.

## 4. Arrêt des calculs et journalisation

**Moyenne — La reconnaissance des pannes reste partielle.**

`JournalBaseInjoignable.java:21-24,39-62` reconnaît plusieurs exceptions JDBC et messages connus, mais ne vérifie pas systématiquement les SQLState de classe `08`, les exceptions JDBC chaînées par `getNextException()` ou toutes les formes d’erreur de connexion.

Une panne non reconnue peut donc encore être traitée comme une grandeur simplement indisponible, avec poursuite du calcul. `PilotageAgregats.java:1042-1047`.

Ce classificateur est préexistant. Son utilisation pour décider de l’intégrité du mois est nouvelle.

**Moyenne — L’arrêt au premier échec n’est pas universel.**

- `agregats()` continue après l’échec de la lecture initiale et peut tenter un premier calcul supplémentaire. `PilotageAgregats.java:232-233,290-300`.
- Le contrôle d’intégrité journalise encore certaines exceptions avec leur pile. `PilotageAgregats.java:366-368,743-745`.
- Les courbes peuvent recevoir une liste incomplète d’agrégats et basculer sur les requêtes directes avant qu’une exception leur parvienne. `PilotageSuiviService.java:118-124,179-183,239-254`.
- La tâche nocturne lance les courbes même si le préchauffage des agrégats a échoué. `PilotageAgregatScheduler.java:128-138`.

Ces chemins sont principalement préexistants et restent partiellement couverts par la correction.

**Faible — Une seule ligne de journal par minute n’est pas strictement garantie.** La lecture puis l’écriture du dernier instant de journalisation ne forment pas une opération atomique. Deux threads peuvent journaliser simultanément. `JournalBaseInjoignable.java:75-86`, préexistant.

## 5. Valeur probante des tests

Les tests constituent de bonnes protections unitaires contre la répétition des calculs et l’initialisation prématurée du suivi. Ils ne démontrent pas encore le comportement transactionnel réel sous Payara.

| Test | Ce qu’il vérifie | Faiblesse |
|---|---|---|
| `PilotageSansBaseTest.java:144-151` | Une seule lecture lorsque la connexion est refusée | **Moyenne.** Accepte zéro ligne de journal. Le journal statique peut masquer une absence de journalisation. |
| `PilotageSansBaseTest.java:155-178` | Abandon du mois lorsqu’une grandeur échoue | **Élevée.** Les transactions sont simulées et toutes les écritures sont supprimées ensemble, contrairement aux `REQUIRES_NEW` indépendants. Voir lignes 81-108. |
| `PilotageSansBaseTest.java:52-64` | Injection de pannes de lecture | **Élevée.** `executeUpdate()` réussit toujours. Les pannes d’écriture et de validation transactionnelle ne sont pas reproduites. |
| `HorlogeSansBaseTest.java:94-111` | Absence de demande de connexion lorsque la sonde simulée est négative | **Moyenne.** Aucun véritable verrou Payara, DNS ou délai TCP. |
| `HorlogeSansBaseTest.java:118-132` | Conservation du repère de régularisation | **Moyenne.** Vérifie le cache privé, sans prouver le blocage, l’expiration ou la trace. |
| `HorlogeSansBaseTest.java:141-166` | Détection du recul au retour de la base | **Élevée.** La base devient immédiatement lisible. Le cas port ouvert et SQL indisponible manque. La boucle saute également la majorité des scénarios sans base après l’indice 20. |
| `HorlogeSansBaseTest.java:170-199` | Validité de cinq secondes de la sonde | **Moyenne.** Pas de concurrence réelle, de résolution d’hôte ni de configuration Payara représentative. |
| `PilotageAgregatSchedulerDemarrageTest.java:118-153` | Enchaînement des reprises et lancement final des courbes | **Élevée.** Le compteur est incrémenté artificiellement, le minuteur est simulé et `reprendre()` est appelé directement. Aucun verrou EJB ni déclenchement réel. |

Ces faiblesses concernent les nouveaux tests ou leurs extensions.

## 6. Priorités avant validation

Je recommande de traiter dans cet ordre les quatre points suivants.

1. **Empêcher tout premier `suivi.passer()` après une lecture SQL échouée**, même lorsque la sonde TCP est positive. Conserver également le dernier repère valide.
2. **Clarifier l’atomicité du mois et de ses détails**, puis vérifier une panne après validation des règlements et avant validation des grossistes.
3. **Remplacer le compteur global comme signal de reprise** par un résultat propre à chaque préchauffage, y compris en cas d’exception du conteneur.
4. **Ajouter une vérification d’intégration Payara/MariaDB** couvrant le démarrage tardif, le port ouvert avant disponibilité SQL, les transactions indépendantes, le minuteur et le blocage réel des opérations.

**Conclusion.** Je conserverais le principe de la correction. Elle répond bien au cas du refus de connexion observé à Tenena. Je ne considérerais toutefois pas encore comme démontrées les garanties de préservation du recul, d’atomicité complète du mois et de reprise systématique.

Cette conclusion repose exclusivement sur la lecture statique demandée. Aucun test exécuté, aucun fichier modifié.