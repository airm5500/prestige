# Contre-vérification Codex : défauts A, B, C du support de capitale (07/12/2026)

Lecture seule. Ne modifie aucun fichier sauf `RETOUR_CODEX.md` dans ce dossier. Ne te connecte à aucune base, ne lance
ni Payara ni test d'écran, n'ouvre pas `D:\CONF\LABOREX\CONF`. Réponds en français.

Branche `PRES-/defauts-support-0712`, commit `ae5b1df69`, comparé à `origin/integration/recette-2026-10-29`
(`git diff origin/integration/recette-2026-10-29...HEAD`). Contexte : `docs/notices/JOURNAL_SUPPORT_CAPITALE_2026-12-07.md`
sur la branche `claude/new-session-xm8ptu` (`git show origin/claude/new-session-xm8ptu:docs/notices/JOURNAL_SUPPORT_CAPITALE_2026-12-07.md`).

Corrections :
- A. `HorlogeService.etat()` en `NOT_SUPPORTED` : la route `horloge/etat` rendait 500 quand la base était coupée.
- B. Incidents du pool (`PoolReparation`) : code avec le poste, détail préfixé « Constaté le … sur le poste … » ;
  `SupportEventServiceImpl.recordServerIncident` : colonne Utilisateur « WATCHDOG [poste] », détail gardé en base.
- C. `PoolReparation.premiereAlerte` : alertes « base injoignable » et « pool irréparable » une fois par incident.

Tests : `src/test/java/job/PoolAlerteCoherenceTest.java`,
`src/test/java/rest/service/impl/SupportIncidentServeurCoherenceTest.java`,
`src/test/e2e/support/test-horloge-base-coupee-0712.js`, `src/test/e2e/support/test-incident-pool-poste-0712.js`.

À vérifier, avec pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, et le test qui le
prouverait (scénario précis) :
1. Régressions : autres appelants de `recordServerIncident` (signature, dédoublonnage, nouvelles lignes après mise à
   jour), lecteurs de `utilisateur` (comparaisons exactes, filtres, tickets automatiques, exports, écrans),
   `HorlogeService.etat()` hors transaction (veiller(), écritures, cache, essais), concurrence sur `alertees`.
2. Les tests prouvent-ils vraiment chaque défaut et chaque correction ? Oracles tautologiques, cas manquants
   (poste vide, détail long > 64 Ko, incident publié le lendemain, plusieurs incidents en attente, redémarrage).
3. Données écrites sans lecteur, ou lecteur sans test.
4. Toute autre erreur.

Écris le retour dans `RETOUR_CODEX.md` (ce dossier) : liste numérotée, chaque point classé confirmé / suspecté / remarque.
