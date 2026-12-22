# Contre-verification de la fusion (lecture seule) : deuxieme lot du 22/12

Arbre D:/projet/p3/fusion-1112, `git diff c7741a642..9bd68af14`. Ne modifie rien, ne lance rien, ne lis aucune configuration hors
du depot. Les deux branches ont deja ete relues (docs/notices/codex-assurance-defaut-2212 et codex-taches-ticket-2212 dans
D:/projet/p3/prestige) : ne repete pas leurs points. Verifie seulement ce que la FUSION peut casser :
1. modification perdue ou doublee par rapport aux deux branches ;
2. migrations V8.9.8 et V8.9.9 : ordre, doublon, effet quand V8.9.5 a V8.9.7 arriveront plus tard (Flyway outOfOrder actif) ;
3. autres lecteurs des fichiers touches (GenerateTicketServiceImpl, CreditLigne, TachesInternes.js) qui supposeraient l'ancien
   comportement, tests existants compris ;
4. compilation JDK 11.
Pour chaque point : gravite, fichier:ligne, scenario. Verdict : bloquant ou non. En francais.
