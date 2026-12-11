# Contre-verification : demarrage bloque, purge des suggestions puis SEMOIS (lecture seule)

Depot : D:/projet/p3/semois-demarrage, branche PRES-/semois-demarrage-1112, partie de integration/recette-2026-10-29
(5b0354009). Changements non commites : `git -C D:/projet/p3/semois-demarrage diff` et `git status` (2 fichiers neufs).
Ne rien modifier, ne lancer aucun test, aucune ecriture en base.

Constat (11/12, copie leana, premier demarrage du mois) : demarrage jamais fini, application en 404, « Lock wait
timeout exceeded » toutes les 50 s dans SemoisService.updateProduitSeuilAndQtyReappro. Transaction InnoDB ouverte des
le debut du pipeline, en Sleep, 185 237 verrous.

Cause retenue : le @PostConstruct de job/StartupOrchestrationService (Singleton CMT) tournait dans une transaction du
conteneur englobant tout le pipeline. L'etape Calendrier (JobCalendar.removeSuggestionO) purge les suggestions de plus
d'un mois ; depuis V8.4.2 (09/12) le declencheur AFTER DELETE de t_suggestion_order_details appelle
proc_indicateur_sugges, qui fait UPDATE t_famille et garde la fiche verrouillee jusqu'a la validation. SEMOIS (BMT,
autre connexion) met ensuite a jour les memes fiches et attend une transaction suspendue qui ne sera validee qu'apres lui.

Correction : @TransactionAttribute(NOT_SUPPORTED) sur onStartup() ; chaque etape (EJB) ouvre et valide la sienne.
Tests : src/test/java/job/DemarrageSansTransactionEnglobanteTest.java (unitaire) ;
src/test/e2e/support/test-demarrage-purge-semois-1112.js (vrai arret-demarrage d'un domaine, copie, jeu ZZE2E).
Avant correction (domain9, copie clementine_sugg) : 14/17, pipeline 54 s, attente de verrou relevee sur
« update t_famille set int_SEUIL_MIN=... », un Lock wait timeout.

Verifier, en citant fichier et ligne :
a. La cause : la correction supprime-t-elle reellement l'auto-blocage ? Reste-t-il une etape du pipeline (JobCalendar,
   StockReapproJob, JobLot, StockDailyScheduler, PilotageAgregatScheduler, NotificationScheduler, SemoisService) qui
   ouvre une transaction englobant une autre etape, ou qui suppose une transaction de l'appelant ?
b. Regressions : validation plus tot de la purge et du calendrier (em.remove, merge, cascades), une exception d'une
   etape qui n'annule plus les autres, delai JTA par etape, @Lock du Singleton, ordre avec FlywayStartupBean
   (@DependsOn). Y a-t-il un comportement qui dependait de la transaction unique ?
c. MinuteurCalendrier (battement de minuit) et tout autre appelant de JobCalendar ou SemoisService : inchanges ?
   Peuvent-ils produire le meme auto-blocage (un appel CMT qui purge puis un appel BMT qui met a jour t_famille dans
   la meme transaction) ?
d. Autres chemins ou le declencheur de V8.4.2 (suppression de lignes de suggestion) tourne dans une transaction longue
   suivie d'une mise a jour de t_famille sur une autre connexion.
e. Les tests : le test e2e echouerait-il sur l'ancien code pour la bonne raison ? Faux positifs possibles (fiches non
   touchees par SEMOIS, plafond, lecture du journal) ? Nettoyage ZZE2E et remise de KEY_DAY_SEUIL_REAPPRO complets ?
   Le test unitaire est-il trop faible ?
f. Defaut annexe signale : SemoisService.execute ne compare que le mois, pas l'annee. Confirme-le ou ecarte-le.

Pour chaque point : constat, gravite (bloquant / a corriger / mineur), et comment le prouver par un essai.
Ecrire en francais. Ecrire le retour dans la reponse finale.
