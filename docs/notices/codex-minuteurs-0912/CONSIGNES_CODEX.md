# Contre-vérification Codex : minuteurs @Schedule après une coupure de la base (09/12/2026)

Lecture seule. Ne modifie aucun fichier sauf `RETOUR_CODEX.md` dans ce dossier. Ne te connecte à aucune base, ne lance
ni Payara ni test d'écran, n'ouvre pas `D:\CONF\LABOREX\CONF`. Réponds en français.

Branche `PRES-/schedule-bmt-0912`, comparée à `PRES-/capitale-fgh-0812` (`git diff PRES-/capitale-fgh-0812...HEAD`).

Constat (domain10, Payara 5.2022.5, 08/12 et 09/12) : un battement `@Schedule` dont la transaction du conteneur est
marquée en échec (service REQUIRED en échec, ou EntityManager du battement sans connexion) est rejoué une fois, puis
plus jamais déclenché jusqu'au redémarrage. `NOT_SUPPORTED` sur la méthode et la classe n'a pas suffi (PharmaMlVidage,
en NOT_SUPPORTED, meurt aussi dans l'essai du 09/12).

Corrections :
- 26 beans planificateurs passent en `@TransactionManagement(BEAN)`, sans `@TransactionAttribute` ; tout le corps du
  battement est dans un `try`, y compris `appConfig.isServerMode()` (AppConfig est un EJB REQUIRED qui lit la base
  quand la base est sur une autre machine).
- 5 services qui écrivent par leur propre EntityManager pendant le battement (`HorlogeVeille.veiller`,
  `VenteSaisieService.veiller`, `PaiementsMobileService.expirer`, `JobCalendar.execute`, `SupportJobMonitor.verifier`)
  perdent leur `@Schedule` ; un minuteur à part (`job.Minuteur*`, gestion par le bean) les appelle par le conteneur,
  même horaire, même transaction qu'avant pour le travail.
- `SupportNightlyCatchUp` (minuteur unique par `TimerService`, pas un `@Schedule`) laissé tel quel.

Tests : `src/test/java/job/MinuteursApresCoupureTest.java` (un cas par bean, rouge puis vert),
`src/test/e2e/support/test-minuteurs-apres-coupure-0912.js` (deux coupures par relais TCP, rouge sur l'ancien code).

À vérifier, avec pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, et le test qui le
prouverait (scénario précis) :
1. Régressions de transaction : une méthode publique d'un bean passé en BEAN, appelée par un autre bean ou une
   ressource REST, qui écrivait par la transaction de l'appelant ou du conteneur (EntityManager du bean, service CDI
   sans transaction propre) ; lectures par EntityManager hors transaction (entités détachées, chargement paresseux) ;
   `@PostConstruct` ; appels `this.` qui comptaient sur la transaction du battement.
2. Les minuteurs à part : horaire identique, verrou (`@Lock`) et concurrence, sécurité (appel sans utilisateur),
   transaction du service (REQUIRES_NEW de VenteSaisieService, REQUIRED ailleurs), double déclenchement possible.
3. Atomicité changée : `VenteAttenteExpiration` appelée par `SupportNightlyCatchUp` (avant : une seule transaction pour
   l'expiration et `recordJobRun`), autres cas du même genre.
4. Les tests prouvent-ils vraiment chaque défaut et chaque correction ? Oracles tautologiques, cas manquants.
5. Tout autre `@Schedule`, `@Timeout` ou minuteur qui peut encore mourir après une coupure.
6. Toute autre erreur.

Écris le retour dans `RETOUR_CODEX.md` (ce dossier) : liste numérotée, chaque point classé confirmé / suspecté / remarque.
