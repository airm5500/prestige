# Relecture : demande mobile 90, terminal partagé

Lecture seule, en français. Changements : `git diff origin/integration/recette-2026-10-29` et le fichier non suivi
`src/test/e2e/mobile/test-demande90-terminal-partage-2312.js`.

Règle demandée : la réservation d'un BL en pointage appartient au terminal. Sur le même `appareil`, elle passe au
nouvel utilisateur, qui devient l'auteur affiché ; quantités pointées et explications d'écart suivent la même règle.
Autre terminal : 409 inchangé. Sans appareil comparable (absent, ou T-XXXXXX contre empreinte) : règle d'avant.
Le passage est gardé dans `t_event_log` (nouveau `TypeLog`, enregistré par son rang), sans nom ni empreinte dans les
journaux du serveur.

À contrôler en particulier :
1. un appareil vide n'est jamais « le même terminal » ;
2. concurrence : verrous, interblocage possible avec `presence`, `liberer`, `refusOccupe` ; instantané InnoDB ;
3. le signal du précédent est retiré ; une libération tardive de sa part n'enlève rien au nouveau ;
4. le journal : transaction, `bon` jamais nul, longueur de la description, effets du nouveau type sur les lecteurs ;
5. les tests : contrôle toujours vrai, dépendance aux délais, donnée non retirée.

Limite connue, à ne pas compter comme défaut : un signal tardif du précédent ne se distingue pas d'une vraie
réouverture ; il reprend la réservation, sans jamais bloquer le nouvel utilisateur, qui la retrouve à son prochain signal.

Pour chaque point : gravité (bloquant, important, mineur), fichier et ligne, scénario concret, défaut introduit ou
préexistant. Termine par un avis global.
