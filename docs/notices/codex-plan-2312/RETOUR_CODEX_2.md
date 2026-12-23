## Contre-vérification — base `613a6ea47`

| Point | Verdict | Constat |
|---|---|---|
| EMP-01 | **Corrigé** | `ZoneGeographiqueServiceImpl.java:352` — `%`, `_` et leurs combinaisons sans origine sont refusés. |
| EMP-02 | **Pas entièrement corrigé** | `basculement.js:652-658,555` — filtre mémorisé avant réussite du chargement. Si la recherche B échoue, la grille peut encore afficher A et le basculement envoyer B. |
| UBI-01 | **Pas entièrement corrigé** | `FormatUbipharm.java:90-93` — `FACTURE-BKE-73967.csv` accepte encore indifféremment `739673` et `739674`. |
| TIK-01 | **Corrigé** | `GenerateTicketServiceImpl.java:3431-3448` — carte bancaire seule exclue des copies supplémentaires. |
| GRP-01 | **Corrigé** | `GroupeTierspayantRessource.java:211-215` — une exception remontée produit bien une réponse HTTP 500. |

### Règlements groupés

- **Corrigé** — `reglementManager.java:2339-2342,2375-2379` : appel statistique après validation de la transaction. Le reste nul est correctement repris du détail actualisé, lignes 2601-2603.
- **Nouveau risque de refus** — lignes 2425, 2445, 2580, 2587, 2616. Un `dbl_MONTANT_PAYE` nul provoque une exception et désormais l'annulation du groupe entier. Auparavant, l'exception était absorbée et pouvait laisser un règlement incomplet annoncé réussi. Présence effective de ces valeurs en production non vérifiée.
- **Défaut résiduel** — lignes 1474-1481. Si la procédure statistique échoue, le règlement reste validé et annoncé réussi sans garantie d'écriture statistique.

### Tests `*-2312.js`

**Couverture incomplète**, surtout `test-reglement-groupe-2312.js` :

- Lignes 37, 75-88 — `<>` ignore les `NULL` SQL. Un reste demeuré nul peut passer le contrôle.
- Lignes 41, 82 — somme mensuelle globale contrôlée, attribution au bon organisme non démontrée.
- Lignes 27-28, 49-50 — restauration de toutes les statistiques du mois susceptible d'écraser des encaissements concurrents.

Les cas carte bancaire et caractères génériques sont désormais explicitement testés (`test-nombre-tickets-mobile-2312.js:104`, `test-recherche-emplacements-2312.js:105`).

**Conclusion :** correction de l'atomicité convaincante à la lecture, mais réserves sur les données historiques nulles et la preuve statistique.

Contrôle statique uniquement, sans modification ni exécution des tests qui écrivent en base.