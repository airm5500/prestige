1. **Cycle 2.1 fermé.** La clôture verrouille la réserve B, mais `stock_ecrit = NULL` pour A. Elle n’attend donc plus le stock A détenu par l’annulation. Le contrôle `NOWAIT` du cas 1 vérifie cette propriété.

2. **Cycle introduit par le lot : aucun** identifié après comparaison avec `HEAD`.

   Préexistants : ordre des réserves, annulation multiproduit avec écart, mise en place de réserve et son annulation, annulation de fusion, entrée en stock multiproduit.

3. **Couverture complète des écritures de stock rayon.** Pour les lignes retenues (`bool_INVENTAIRE = 1`), la condition couvre exactement les deux parcours :
   - `STOCK_RAYON` — `int_NUMBER <> int_NUMBER_INIT`.
   - `ClotureMajReserve` — `int_MAJ_QTE IS NOT NULL`, y compris zéro.

Relecture statique uniquement, sans modification ni exécution des tests.

**FUSIONNABLE**