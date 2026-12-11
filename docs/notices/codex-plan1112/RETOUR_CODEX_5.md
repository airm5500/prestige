# Retour Codex 5 : bulle du tableau de bord (lecture seule) et reconfirmation

| # | Avis de Codex | Reconfirmation | Test | Suite |
|---|---|---|---|---|
| 1 | Carte « Alertes » retirée du tableau : la pastille compte quand même les alertes (faible) | Confirmé, introduit par la bulle : `retire('alertes')` (TableauBord.js) cache la carte, `resumeBulle` l'ignorait | B2 de `test-bulle-tableau-bord-1112.js` : échoue avant (pastille 3), passe après | Corrigé : carte retirée, aucune alerte lue ni comptée |
| 2 | Panneau temporaire vivant jusqu'au dernier rappel si le Metro est fermé avant (faible) | Exact, sans effet : lectures GET seules, aucune préférence écrite (bilan du test), panneau détruit à la fin, rappel protégé par `detruit` | Bilan : préférences inchangées | Remarque, rien à corriger |
| 3 | Pilule placée sans mesurer la place jusqu'à la recherche : pourrait la masquer dans un panneau étroit (moyenne) | Non reproduit : aux trois tailles (1280x600, 1366x768, 1920x1080), bulle entière, sur aucune tuile, c'est elle qui reçoit le clic ; captures `bulle-accueil-*.png` (pilule finie vers x=480, recherche à x=872 à 1280) | Ergonomie aux trois tailles | Suspecté seulement, non corrigé (règle : seul un défaut prouvé est corrigé) |
| 4 | Droits et cible : aucun écart | Confirmé | Profils A, B, C | — |
| 5 | Arrêt de tabulation après les tuiles ; clic clavier non testé (faible) | Bouton natif : Entrée/Espace l'activent ; navigation des tuiles et Échap inchangées (test du Metro 28/29, l'échec préexiste) | test-metro-groupes | Remarque |
