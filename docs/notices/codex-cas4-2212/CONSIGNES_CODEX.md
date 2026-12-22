# Contre-verification (lecture seule) : cas 4 remis a jour sur l'integration

Branche PRES-/cas4-2212 = integration 4ed97a21f + essai/cas4-2311. Diff : `git diff 4ed97a21f HEAD`. Ne modifie rien, ne lance
rien, ne lis aucun fichier de configuration hors du depot (mots de passe). Notices : docs/notices/NOTICE_SECURITE_BASE_LOT_*.md.
Aucun secret dans ta reponse.

Verifie :
1. fusion : SupportServeurRessource (points d'entree des rapports du jour et des caisses conserves, controles de droit),
   ApplicationPayara (liste fermee des reglages : rien d'elargi par erreur), JdbConnexion, InvoiceServlet, SauvegardeService,
   PoolMariaDb, ValorisationSauvegarde face au code arrive depuis le 23/11 ;
2. KEY_SECURITE_BASE = 0 : comportement strictement inchange (anciens ecrans, sauvegarde, valorisation, demarrage) ;
3. rotation : retour arriere, compte MariaDB partage par plusieurs serveurs ou plusieurs hotes, coupure en cours de route,
   deux rotations simultanees, caisses ayant leur propre Payara relie a la meme base ;
4. fuite d'un secret (journal, reponse, fichier temporaire, ligne de commande) ;
5. migrations V8.9.5 a V8.9.7 : rejouables, sans doublon ; script 2-configurer-mariadb.ps1 (parametre -Base).
Pour chaque point : gravite, fichier:ligne, scenario concret, introduit ou preexistant. Verdict bloquant ou non. En francais.
