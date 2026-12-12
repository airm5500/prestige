# SupportWatchdogRepriseTest : 3 echecs selon la machine (12/12)

Constat : build complet sur une autre machine, 3 echecs « arret brutal signale ==> expected <1> but was <0> ».

Causes (reproduites, puis corrigees) :
1. Le diagnostic lisait le vrai journal Windows de la machine d'essai : une extinction normale puis un redemarrage depuis
   la date du temoin simule (1074, 6006, 6005) donnent EXTINCTION_MACHINE (INFO), sans incident. Reproduit en injectant
   ces trois evenements : memes 3 echecs, memes messages.
2. Le temoin simule portait « version=essai » ; Maven remplit la version du build : MISE_A_JOUR (INFO), sans incident.
   Reproduit avec un journal vide : memes 3 echecs.
Le poste de developpement passait : ses vraies coupures de courant (41, 6008 les 07/12 et 09/12) donnaient un niveau
WARN, qui masquait les deux causes.

Correction : `SupportWatchdog.journalWindows` (par defaut `MesureServeur::journalWindows`, meme appel qu'avant), remplace
par un journal vide dans le test ; temoin simule portant `VersionBuild.libelle()`.

Essais : SupportWatchdog*, CauseArret* et tests du paquet job 135/135 ; suite unitaire complete 3437 tests, 0 echec.

Codex (RETOUR_CODEX.md) : aucun point bloquant, les deux causes confirmees. Repris : commentaire « dans l'heure »
inexact (la fenetre part de la date du temoin), corrige. Non repris, non prouves par un essai qui echoue : fichiers
hs_err/hprof dans le dossier courant (changent la cause, le compteur reste a 1), fuseau, parallelisme des tests
(Surefire sequentiel), horloge au 07/12.
