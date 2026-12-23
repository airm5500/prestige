# Troisième relecture : demande 89, dernières retouches

Lecture seule, en français. Règles : `CONSIGNES_CODEX.md` ; retours précédents : `RETOUR_CODEX.md`, `RETOUR_CODEX_2.md`.
Changements de la demande : `git diff origin/integration/recette-2026-10-29`. À relire en particulier :

- `EtatControleManager.js`, `montrerExplications` et colonne « Motif » : largeurs (`flex` 2, `minWidth` 180, motif 215),
  retouchées après ta seconde relecture ;
- `test-demande89-explications-2212.js` : attente de la transaction de suppression par `INNODB_TRX`, trace de la table
  absente, journal tourné, comparaison des en-têtes et cellules coupés avec un BL sans explication ;
- la reprise de l'intégration (menu FNE, V9.0.2) : interaction éventuelle avec la demande 89.

Dis si tes deux dernières remarques sont résolues, puis les défauts nouveaux seulement (gravité, fichier, ligne,
scénario). Termine par un avis global.
