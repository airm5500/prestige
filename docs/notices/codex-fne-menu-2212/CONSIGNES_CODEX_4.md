# Quatrième contre-vérification : deux dernières corrections FNE (22/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base, ne lance ni build, ni test, ni déploiement, n'appelle pas la FNE. N'ouvre pas `D:\CONF\LABOREX\CONF`.

Changement à relire : `git diff c0b6a9879 HEAD -- src`. Il répond à ta troisième relecture (`codex-3.log`) :
1. `ComptesFneService.actif` : contrôle « compte Test distinct et vérifiable » refait avant chaque envoi en Test ;
2. `ComptesFneService.enregistrer` : une clé saisie garde toujours sa propre adresse en base ; `CompteFne.resoudre` : la clé du fichier ne sert que sur le serveur du fichier ;
3. tests : cas ajoutés, nettoyage après une préparation ratée, dossier temporaire supprimé, groupe par les boutons.

Dis si ces corrections sont complètes, et si elles introduisent un défaut ou une régression pour une officine déjà configurée par le fichier. N'invente pas de point. Réponse d'une demi-page : fichier et ligne, gravité, scénario concret, test qui échouerait.
