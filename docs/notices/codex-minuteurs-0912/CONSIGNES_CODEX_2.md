# Contre-vérification Codex, 2e lot : NotificationJob et SupportNightlyCatchUp (09/12/2026)

Lecture seule. Ne modifie aucun fichier sauf `RETOUR_CODEX_2.md` dans ce dossier. Ne te connecte à aucune base, ne
lance ni Payara ni test d'écran, n'ouvre pas `D:\CONF\LABOREX\CONF`. Réponds en français.

Branche `PRES-/schedule-bmt-0912`, dernier commit comparé à `d6651ee3f` (`git diff d6651ee3f...HEAD`). Contexte :
`COMPTE_RENDU_CONTRE_VERIFICATION.md` (ce dossier), points 9 et 11 de ton premier retour.

Corrections :
- `NotificationJob` : transactions gérées par le bean ; `@Timeout` entièrement dans un `try` (journal court si la base
  est injoignable). Au démarrage, la lecture de l'heure d'envoi ne se fait plus dans une transaction qui, en échec,
  annulait le minuteur créé.
- `SupportNightlyCatchUp` : transactions gérées par le bean ; une lecture des derniers passages ou un travail en échec
  faute de base (`JournalBaseInjoignable.baseInjoignable`) reprogramme le rattrapage 5 min plus tard, tant que la base
  manque ; une autre erreur (table absente) garde l'ancien comportement (pas de rattrapage forcé, pas de boucle).

Tests : `src/test/java/job/MinuteursProgrammesApresCoupureTest.java` (rouge puis vert),
`src/test/e2e/support/test-rattrapage-apres-coupure-0912.js` (démarrage sans base, rattrapage pendant la coupure,
retour de la base : rouge sur l'ancien code, puis vert).

À vérifier, avec pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, et le test qui le
prouverait (scénario précis) :
1. Boucle ou doublons : reprogrammations multiples (deux minuteurs en vol), rattrapage qui repart après un travail
   déjà fait, concurrence entre le minuteur de démarrage et une reprise, champ `aReprendre` sur un singleton.
2. Travaux dont l'échec faute de base n'est pas vu (exceptions avalées dans les services appelés) ; travaux relancés
   à tort après une reprise.
3. NotificationJob : création du minuteur sans base (heures par défaut gardées jusqu'au redémarrage), annulation des
   anciens minuteurs, transaction de `sendPointActivite`.
4. Les tests prouvent-ils vraiment chaque défaut et chaque correction ? Oracles tautologiques, cas manquants.
5. Toute autre erreur.

Écris le retour dans `RETOUR_CODEX_2.md` (ce dossier) : liste numérotée, chaque point classé confirmé / suspecté / remarque.
