# Seconde contre-vérification : comptes FNE Production et Test (22/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base, ne lance aucun déploiement, n'appelle pas la FNE. N'ouvre pas `D:\CONF\LABOREX\CONF`.

Changement : commit HEAD de cette branche (`git show HEAD`). Ta première relecture : `docs/notices/codex-fne-menu-2212/codex.log`. Tri et corrections : `docs/notices/codex-fne-menu-2212/RECONFIRMATION.md`.

Vérifie seulement :
1. les corrections des points 1, 2, 3 et 11, et les défauts qu'elles auraient introduits (en particulier `ComptesFneService.enregistrer` : changement d'adresse, retour aux réglages du fichier, clé illisible) ;
2. la requête de `PiecesFneTest.lire` (alias ajoutés) ;
3. si un point non retenu te paraît mal jugé, dis pourquoi avec un scénario concret d'officine.

Réponse courte (une page), par point : fichier et ligne, introduit ou préexistant, gravité, test qui échouerait.
