# Lot du 22/12 fusionne dans l'integration (c7741a642)

Plan du 21/12, ajout d'article allege, demarrage sans la base. Aucun conflit, aucune migration. Codex : non bloquant.

- Campagne 36 (domain7, plaque), reference campagne 35 : 71 classes unitaires vertes ; 13 tests d'ecran echouent avec le meme
  nombre de controles qu'en 35.
- `test-etiquette-disposition-route-2112` : jeu d'essai vide pendant la campagne, 26/26 au rejeu.
- `test-nouvelle-officine` : 75/76, « article introuvable a l'ecran », intermittent depuis la campagne 23 (ecran non modifie par
  le lot). Suspecte : recherche de la liste des produits lancee juste apres une autre. A etudier.
- Tests propres au lot sur la version fusionnee : 239 controles sur domain6 ; ajout allege 57/57 sur domain7.

WAR : D:/projet/p3/wars-session-principale/prestige-officine-2026-12-22-lot.war
