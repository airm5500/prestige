# Contre-vérification Codex : validateur, modules « installation » et « charge-postes » (10/12/2026)

Lecture seule. Ne modifie aucun fichier. Ne te connecte à aucune base, ne lance ni Payara ni test d'écran, n'ouvre ni
`D:\CONF\LABOREX\CONF` ni aucun `domain.xml` (ils portent des mots de passe). Réponds en français.

Branche `PRES-/validateur-installation-charge`, comparée à `origin/integration/recette-2026-10-29`
(`git diff origin/integration/recette-2026-10-29...HEAD`).

Contexte : le validateur de production passait au vert alors qu'en production (07 et 08/12) Moaye tournait avec
5 fils HTTP (réglage d'origine de Payara au lieu des 32 posés par `outils/officine/1-configurer-payara.ps1`) et que des
postes de Capitale perdaient la base (pool sans délais, essais de connexion pendant la requête). Le validateur joue un
utilisateur à la fois sur un domaine local déjà réglé.

Ajouts :
- `src/test/e2e/validateur/installation.js` : lecture de `domain.xml` (config `server-config` seulement) et règles
  (fils HTTP, pool JDBC, mémoire, Java du processus, magasins PKCS12, réglage en attente de redémarrage, Flyway) ;
- `test-installation.js` : rassemble l'état réel du domaine en lecture seule (processus Java par `Win32_Process`,
  `java -version`, 2 premiers octets des magasins, API d'administration `_get-restart-required`, historique Flyway) ;
  `NIVEAU=critique` (rouge) ou `NIVEAU=conseils` (orange) ;
- `test-installation-regles.js` : règles sans serveur, un défaut à la fois ;
- `test-charge-postes.js` : 15 postes en même temps (`perf/charge-officine.js`) + 3 états lourds, plafonds de délai,
  erreurs du pool et interblocages lus au journal du serveur pendant l'essai, garde domain2 / `_perf` /
  `CHARGE_AUTORISEE=1` ;
- `catalogue.js`, `lancer-validateur.js` (installation jouée en premier), `outils/validateur/lancer-validateur.ps1`.

Preuves déjà faites (sorties dans ce dossier) : domain2 à 5 fils rouge, réglé par le script vert, remis à 5 fils rouge,
remis à 32 vert ; même chose pour l'essai de charge.

Tu peux lancer : `node src/test/e2e/validateur/test-installation-regles.js` (sans serveur ni base).

À vérifier, avec pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, et le test qui le
prouverait (scénario précis) :
1. Faux verts du module installation : un domaine mal réglé jugé bon (valeurs par défaut de Payara mal supposées,
   mauvaise config lue, mauvais pool, ports ou attributs mal lus, processus d'un autre domaine pris : domain1 contre
   domain11, chemins avec guillemets ou barres obliques, -Xmx répété, Java 1.8).
2. Faux rouges : un domaine correctement réglé par le script jugé mauvais (seuils trop stricts, méthode de validation
   `table` avec table, statement-timeout posé par `-DelaisJdbc`, poste de caisse `-PoolSeulement`).
3. Secrets : un mot de passe ou un utilisateur peut-il sortir (sortie, journal, rapports du validateur) ?
4. Essai de charge : plafonds (justifiés par `docs/notices/RAPPORT_CHARGE_2026-10-29.md`), lecture du journal du
   serveur (rotation, encodage, lignes d'avant l'essai), comptes d'erreurs du pool et d'interblocages, erreurs des
   états lourds écartées à tort, garde de domaine, verrou global (`estMesure` dans `lancer-validateur.js`), jugement
   « non joué » (code 2 sans PASS/FAIL) et couleur du module dans `rapports.js`.
5. Les tests prouvent-ils vraiment chaque règle ? Oracles tautologiques, cas manquants.
6. Toute autre erreur.

Rends le retour : liste numérotée, chaque point classé confirmé / suspecté / remarque.
