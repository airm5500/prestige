# Contre-verification : SupportWatchdogRepriseTest dependant de la machine (lecture seule)

Ne rien modifier. Branche `PRES-/test-watchdog-journal-windows`, modifications non commitees : voir `git diff`
(fichiers `src/main/java/job/SupportWatchdog.java` et `src/test/java/job/SupportWatchdogRepriseTest.java`).

Constat : un `mvn package` sur une autre machine a donne 3 echecs, chacun « expected <1> but was <0> » sur le nombre
d'incidents « arret brutal » : `arretPendantLAttenteGardeLeTemoinDuCrash`, `autreErreurDInscriptionNeBloquePas`,
`baseInjoignableALInscriptionLeDemarrageAttend`. Le poste de developpement passait.

Causes avancees (verifier, en citant fichier et ligne) :
1. `SupportWatchdog.diagnostiquer` lit le vrai journal Windows (`MesureServeur.journalWindows`, wevtutil). Depuis
   l'horodatage du temoin simule (07/12 07:00), une extinction normale suivie d'un redemarrage (1074, 6006, 6005)
   donne EXTINCTION_MACHINE (INFO) dans `CauseArret.diagnostiquer` : pas d'incident. Les vraies coupures de courant du
   poste de developpement (41, 6008 les 07/12 et 09/12) donnaient un niveau critique, d'ou le succes.
2. Le temoin simule portait `version=essai`. Maven filtre `prestige-build.properties` : `VersionBuild.libelle()` est
   rempli, `CauseArret.versionChangee` est vrai, d'ou MISE_A_JOUR (INFO) quand aucun evenement Windows ne passe avant.

Correction : champ `journalWindows` (Function) dans SupportWatchdog, valeur par defaut `MesureServeur::journalWindows`,
remplace par un journal vide dans le test ; temoin simule portant `VersionBuild.libelle()`.

Verifier :
- les deux causes sont-elles exactes et suffisantes ? reste-t-il une dependance a la machine (hs_err dans user.dir,
  fichiers .hprof, uptime MariaDB via `vie.statutMariadb`, fuseau horaire, ordre des tests, cache statique de
  `VersionBuild`) qui pourrait encore faire echouer ces tests ailleurs ?
- le changement de SupportWatchdog est-il sans effet en production (EJB @Singleton, champ non prive non statique,
  valeur par defaut identique a l'ancien appel, serialisation, proxy) ?
- le test garde-t-il sa valeur (il verifie toujours que le crash est signale une fois) ?
- les autres tests du paquet `job` ou de `CauseArret` dependent-ils aussi du journal Windows ou de la version ?

Pour chaque point : constat, gravite (bloquant / a corriger / mineur), et comment le prouver par un essai. En francais.
