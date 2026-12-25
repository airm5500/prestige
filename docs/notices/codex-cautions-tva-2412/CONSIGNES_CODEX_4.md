# Relecture 4 : suites de RETOUR_CODEX_3.md (lecture seule)

A relire : `git diff HEAD -- src` et les fichiers non suivis de `src`, surtout `verrouillerCautions` dans
`SalesServiceImpl` et ses trois appels.

- Point 1 prouve (V2 bis et V3 bis echouent sur la version relue) : les articles de la vente reprise sont maintenant
  verrouilles avant les cautions. Ordre : vente, vente reprise, articles, cautions, compteur.
- Point 2 ecarte : ligne comptant refusee hors type 2, caution reservee au type 3, aucune paire dans six bases.
- Point 3 corrige : V2 attend que les deux transactions soient en attente.
- Point 4 ecarte : aucune vente sous caution a plusieurs lignes dans six bases, une seule ligne creee par le code.
- Point 5 : cas F retire du test permanent.
- Preexistant, a signaler sans le traiter : le compteur est pris avant l'encours de l'organisme a l'annulation et apres a
  la cloture ; deux operations ordinaires croisees sur le meme organisme s'interbloquent (reproduit).

Verifie : effet de `flush` / `refresh` de `verrouillerArticles` a ces trois endroits (ecriture perdue, refus sans
retour arriere), et toute regression pour une vente sans caution. Ne rien modifier.
