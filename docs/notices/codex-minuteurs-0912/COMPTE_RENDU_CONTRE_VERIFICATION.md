# Minuteurs @Schedule après une coupure de la base : compte rendu (09/12/2026)

Branche `PRES-/schedule-bmt-0912` (depuis `PRES-/capitale-fgh-0812`). Codex a relu en lecture seule
(`codex exec -s read-only`), retour dans `RETOUR_CODEX.md`. Chaque point est reconfirmé ci-dessous.

## Constat reproduit (essai e2e sur domain10, ancien code)

`src/test/e2e/support/test-minuteurs-apres-coupure-0912.js` : relais TCP entre le pool et MariaDB, deux coupures de
6 min. Sur l'ancien code (5/12) : la veille de l'horloge n'écrit plus `horloge_repere.maj_le` après le retour de la
base ; à la coupure 2, aucune plainte de la veille de l'horloge, de la veille des ventes en saisie, de l'indicatif du
pays, du vidage PharmaML (pourtant en `NOT_SUPPORTED`) ni des extranets. Chacun s'est plaint deux fois à la coupure 1
(battement + rejeu), puis plus jamais.

## Beans

| Bean | Appel qui marque la transaction du battement | EntityManager | Traitement |
|---|---|---|---|
| BlocageWatchdog | SupportEventService (REQUIRED) | non | BMT |
| AbcReclassScheduler | AbcAnalysisService ; AppConfig hors `try` | non | BMT + `try` complet |
| CampagneScheduler | CampagneService ; AppConfig hors `try` | non | BMT + `try` complet |
| JournalPurgeScheduler | LogService ; AppConfig hors `try` | non | BMT + `try` complet |
| MobileClientRefPurgeScheduler | MobileClientRefService ; AppConfig | non | BMT + `try` complet |
| NotificationScheduler | appels @Asynchronous ; aucun `try` | non | BMT + `try` |
| PaysOfficineBootstrap | — | lecture (`em.find`) : marque la transaction | BMT (lecture hors transaction) |
| PharmaMlVidageScheduler (NOT_SUPPORTED) | PharmaMlService | lectures | BMT + `try` complet |
| PilotageAgregatScheduler (NOT_SUPPORTED) | CDI ; aucun `try` | non | BMT + `try` |
| PointagePhotoPurgeScheduler | RhPointageService ; AppConfig | non | BMT + `try` complet |
| PoolReparation (NOT_SUPPORTED) | SupportEventService | non | BMT |
| PrevisionCommandeScheduler (NOT_SUPPORTED) | PrevisionCommandeService ; AppConfig | lecture | BMT + garde protégée |
| RafraichissementExtranetsScheduler | ExtranetService ; AppConfig | non | BMT + `try` complet |
| RappelHabitudeScheduler, RappelRenouvellementScheduler (NOT_SUPPORTED) | services REQUIRED ; AppConfig | non | BMT + `try` complet |
| SauvegardeScheduler | SauvegardeService | non | BMT |
| StockDailyScheduler | appels @Asynchronous ; aucun `try` | non | BMT + `try` |
| StockSnapshotBackfillScheduler, StockSnapshotPurgeScheduler (NOT_SUPPORTED) | services ; AppConfig | non | BMT + `try` complet |
| SupportCoherenceScheduler, SupportPurgeScheduler | SupportCoherenceService, SupportEventService ; AppConfig | non | BMT + `try` complet |
| SupportDatabaseMonitor | SupportEventService ; AppConfig | lectures (`SHOW …`) | BMT + `try` complet |
| SupportPoolMonitor | SupportEventService | lecture | BMT |
| SupportResourceMonitor | SupportEventService | non | BMT |
| ValorisationPdfScheduler (NOT_SUPPORTED) | services ; AppConfig | non | BMT + `try` complet |
| VenteAttenteExpiration | SalesStatsService, SupportEventService ; AppConfig | non | BMT + garde protégée |
| SupportWatchdog | — | — | déjà BMT (08/12), inchangé |
| HorlogeVeille | — | **écrit** (`horloge_repere`, `horloge_trace`) | `@Schedule` retiré → `job.MinuteurVeilleHorloge` |
| VenteSaisieService (REQUIRES_NEW) | — | **écrit** | `@Schedule` retiré → `job.MinuteurVeilleVentesSaisie` |
| PaiementsMobileService | — | **écrit** | `@Schedule` retiré → `job.MinuteurExpirationPaiementsMobile` |
| JobCalendar | — | **écrit** (`merge`, `executeUpdate`) | `@Schedule` retiré → `job.MinuteurCalendrier` |
| SupportJobMonitor | — | **écrit** (`t_support_job`) | `@Schedule` retiré → `job.MinuteurSurveillanceJobs` |

Correction des consignes : `AppConfig.isServerMode()` est en NOT_SUPPORTED et `revoir()` avale ses erreurs (point 12
de Codex) ; la garde « AppConfig hors `try` » n'est donc pas une cause constatée de mort du minuteur, mais une
protection : toute exception qui sortirait du battement (proxy indisponible, erreur imprévue) aurait le même effet.

Les cinq services qui écrivent par leur EntityManager gardent leurs transactions du conteneur (BMT y aurait cassé les
écritures, et leurs autres méthodes servent les écrans) : un minuteur à part, en BMT, les appelle par le conteneur,
même horaire, même transaction qu'avant pour le travail.

Hors `@Schedule` : `StockReapproJob` (exécuteur planifié, `scheduleAtFixedRate`) corrigé après le point 10 de Codex.
Laissés tels quels : `SupportNightlyCatchUp` (minuteur unique, pas de battement suivant à perdre),
`NotificationJob` (minuteur calendrier programmatique), voir points 9 et 11.

## Tests

- `src/test/java/job/MinuteursApresCoupureTest.java` : un cas par bean (BMT, aucun attribut de transaction), un cas
  par battement (services absents : aucune exception ne sort), un cas par service déporté (plus de `@Schedule`, même
  horaire au minuteur), minuteurs : un appel par battement avec compteur propre, échecs variés avalés, battement suivant
  appelé ; inventaire des `@Schedule` des sources ; `StockReapproJob`. Rouge sur l'ancien code (60 échecs sur 67, puis
  le cas `StockReapproJob`), vert après.
- e2e `test-minuteurs-apres-coupure-0912.js` : rouge sur l'ancien code (5/12), vert après (voir ci-dessous).

## Points de Codex

1. Expiration des ventes hors de la transaction du rattrapage. Reconfirmé : l'ordre des validations change.
   `recordJobRun` était déjà en REQUIRES_NEW, et un échec qui annulait la transaction du rattrapage était justement le
   cas qui tuait le minuteur. Une expiration validée qui survit est le comportement voulu (elle est rejouable, le témoin
   non écrit fait reprendre le travail). Aucun test ne montre un résultat faux : pas de correction.
2. Purge du support validée avant son témoin. Même raisonnement : avant, un témoin en échec (REQUIRES_NEW, exception
   avalée par le battement) laissait déjà la purge validée. Purge idempotente. Pas de correction.
3. Témoin des ventes après un travail incomplet : préexistant, dans `SalesStatsServiceImpl`, hors sujet. Suite possible.
4. Remarque : aucune écriture devenue sans transaction. Reconfirmé par la relecture des méthodes publiques.
5. Remarque : horaires et verrous des minuteurs. Les battements par minute restent sérialisés (verrou exclusif du
   minuteur) ; vérifié par le test unitaire (horaires) et l'e2e (reprise de la veille).
6. Tests Java : compteur commun et `@Schedules` mal lu. Reconfirmé, corrigé (compteur par minuteur, échecs variés,
   lecture de `@Schedules`).
7. e2e : motifs sans les minuteurs `job.Minuteur*`, journal relu trop tôt. Reconfirmé, corrigé (motifs élargis,
   relecture après l'attente de la reprise). Le planificateur des extranets (10 min) n'est observé que si une échéance
   tombe dans la coupure : c'est le cas dans les deux essais ; l'oracle métier dur reste `horloge_repere.maj_le`.
8. e2e : relais arrêté même si le port n'est pas remis. Reconfirmé, corrigé (relais gardé et message tant que le port
   d'origine n'est pas relu).
9. `NotificationJob` (minuteur programmatique, CMT) : suspecté, préexistant, non prouvé. Suite possible.
10. `StockReapproJob` : confirmé par un test rouge (exception qui sort de la tâche planifiée), corrigé.
11. `SupportNightlyCatchUp` : rattrapage unique consommé pendant une coupure, préexistant. Suite possible.
12. `AppConfig.revoir()` : `true` mis en cache après une lecture en échec, préexistant, hors sujet. Suite possible.
