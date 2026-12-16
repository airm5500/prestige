# Contre-verification : sondes du serveur et rapport du jour (etapes C et D, lecture seule)

Depot : D:\projet\p3\sondes-cd, branche PRES-/sondes-serveur-rapport-1612. Changements : `git diff e4620e54c..HEAD`.
Ne rien modifier, ne rien ecrire en base, ne rien lancer contre un serveur. Lecture seule. Ne pas ouvrir
D:\CONF\LABOREX\CONF. Notice d'ensemble : docs/notices/SONDES_SERVEUR_RAPPORT_JOUR.md.

Contexte : Prestige (Payara 5 + MariaDB, ExtJS 4.2) ; chaque caisse peut avoir son propre Payara relie a la base du
serveur. But : savoir apres coup si un gel de poste venait du reseau, de la base, du serveur Java ou du navigateur.

Fichiers principaux :
- serveur : src/main/java/rest/service/impl/serveur/{JournalJour,RequetesLentesJournal,GardeJournal,RapportJour,
  RapportJourService,RapportJourHtml,ConfigPayara,ApplicationPayara,CalculReglages,ReglagesServeur}.java ;
  src/main/java/filter/SlowRequestFilter.java ; src/main/java/job/{GardeMachine,TrajetBase,SupportWatchdog}.java ;
  src/main/java/rest/SupportServeurRessource.java
- ecran : src/main/webapp/general/app/view/support/SupportServeur.js (onglet « Rapport du jour »)
- scripts : outils/officine/1-configurer-payara.ps1 (-Mesures), outils/officine/10-mesures-mariadb.ps1,
  outils/diagnostic/trajet-base-par-poste.sql
- tests : src/test/java/job/TrajetBaseEspacementTest.java, src/test/java/rest/service/impl/serveur/
  {MesuresServeurReglagesTest,RapportJourCoherenceTest}.java, src/test/e2e/sondes/test-rapport-jour-1612.js

Verifier, en citant fichier et ligne :
1. Aucune regression : le filtre SlowRequestFilter ne peut jamais lever ni ralentir une requete ; le surveillant
   (TrajetBase, SupportWatchdog) donne toujours une mesure exploitable a l'ecran et au diagnostic ; les reglages
   conseilles et la liste fermee des commandes asadmin (ApplicationPayara) n'acceptent rien de plus que voulu.
2. Donnees : rien de nominatif ni de secret dans les journaux, le rapport et la page HTML (routes avec {id}, texte SQL
   jamais garde, en-tete X-Poste nettoye, echappement HTML). Chemins de fichiers : aucun ecrit hors du dossier logs.
3. Exactitude du rapport : dedoublonnage des gels, totaux = somme des postes, origine des gels (reseau, base, serveur,
   navigateur, inconnue), fenetres par minute, coupures, redemarrages, journees a cheval / fuseau, plafond des 20 Mo,
   lecture du journal lent MariaDB (formats, fichier relatif au datadir, 256 derniers Mo), gc.log.
4. Concurrence et robustesse : ecritures concurrentes dans JournalJour, purge a 30 jours, GardeMachine (fil bloque,
   minute qui se chevauche, arret), rapport garde (.tmp puis deplacement), rapport d'aujourd'hui jamais garde.
5. Script 10-mesures-mariadb.ps1 : refus de skip-name-resolve quand il couperait un compte ; my.ini sans doublon ;
   mot de passe jamais garde ni affiche ; -Essai. 1-configurer-payara.ps1 -Mesures et -Annuler.
6. Ecran : periode (plugin champperiode), refus de plus de 31 jours, grilles, detail, telechargement ; aucune fenetre ;
   requete d'un jour ancien qui arrive apres un plus recent.
7. Tests : couvrent-ils les regles ? un test passe-t-il a tort ? le test e2e retire-t-il bien ses traces et elles
   seules ?

Pour chaque point : constat, gravite (bloquant / a corriger / mineur), defaut preexistant ou introduit, et comment le
prouver par un test qui echoue. Ne signaler comme defaut que ce qui est etaye par le code cite. Ecrire en francais.
