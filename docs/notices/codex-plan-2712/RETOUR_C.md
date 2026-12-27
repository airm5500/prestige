## Relecture des corrections non commitées

**Bilan — 7 points corrigés sans défaut identifié, 3 corrections incomplètes.** Relecture statique limitée au `git diff -- src/main`, avec consultation du code environnant nécessaire. Aucun fichier modifié, aucun test exécuté, aucune configuration ouverte.

### Défauts restants

**B1 — Partiellement corrigé · Gravité élevée · Défaut préexistant conservé**  
`GenerateTicketServiceImpl.java:2515-2519,2537-2543,3546-3552`  
Le ticket combiné complète désormais correctement les exemplaires lorsque le reçu de caisse est supprimé. Lorsque celui-ci sort également, le total peut dépasser le paramétrage.

Exemple avec trois exemplaires d’avoir demandés, vente liée, hors paiement mobile, sur une page.

| Situation | Organismes | Reçus | Combinés | Total |
|---|---:|---:|---:|---:|
| Avoir assurance, un tiers payant | 1 | 0 | 2 | 3 |
| Avoir assurance, ticket unique | 0 | 3 | 1 | **4** |
| Avoir assurance, aucun tiers payant | 0 | 3 | 1 | **4** |
| Avoir uniquement sur la vente comptant, ticket unique | 0 | 1 | 2 | 3 |

Le reçu complète déjà les trois exemplaires de l’assurance, puis le combiné ajoute son exemplaire minimal.  
**Test** — Compter les appels effectifs à l’impression dans les quatre situations, puis répéter avec paiement mobile.

**B7 — Partiellement corrigé · Gravité moyenne · Défaut concurrent préexistant conservé**  
`RuptureManuelleService.java:115-116,130,186-189`  
Le maximum des rangs corrige la suppression intermédiaire. Cependant, le verrou porte sur le grossiste et le rang est commun à toute la journée.  
**Cas concret** — Deux grossistes distincts sont saisis simultanément le 27/12. Les deux transactions lisent un maximum de 2 et produisent `M261227-03`.  
**Test** — Synchroniser les deux transactions avant insertion et vérifier l’unicité des références. Sous `REPEATABLE READ`, chaque transaction peut conserver son propre instantané.

**B8 — Partiellement corrigé · Gravité moyenne · Défaut préexistant conservé**  
`Rupturepharma.js:667,698,707-708`  
La comparaison des valeurs initiale et finale ne détecte pas toutes les interventions de l’utilisateur.  
**Cas concret** — Quantité initiale 1, l’utilisateur saisit 7 puis revient volontairement à 1. La réponse tardive propose 12 et remplace son choix.  
**Test** — Retarder la réponse, effectuer cette séquence et vérifier que la quantité enregistrée reste 1.

### Points corrigés

| Point | Verdict et vérification |
|---|---|
| **A1** | **Corrigé — aucun défaut.** `ListeReserveService.java:366-374`. La relecture verrouillée préserve les seuils concurrents 20 et 5. |
| **A2** | **Corrigé — aucun défaut.** `ListeReserveService.java:359-365`. Une clôture validée avant l’acquisition du verrou entraîne un refus 409. |
| **A3** | **Corrigé — aucun défaut.** `EcartsInventaire.java:231`. Un écart rayon nul et réserve −3 déclenche le gras. |
| **B2** | **Corrigé — aucun défaut.** `SalesServiceImpl.java:2662-2672`. Quantité 3, servie −1 donnent désormais 0 servi et 3 en avoir. |
| **B5** | **Corrigé — aucun défaut.** `RupturesASuggererService.java:113,123-133`. Avec 15 jours configurés, une suggestion commandée depuis 30 jours est exclue de l’encours. |
| **B6** | **Corrigé — aucun défaut.** `RuptureManuelleService.java:115-123`. Deux saisies du même grossiste sont sérialisées avant la recherche de la rupture et de sa ligne. |
| **EAN** | **Corrigé — aucun défaut.** `ReconciliationPanel.js:849,1491`, `ws_transaction.jsp:112-113,274-277`. Créations individuelle et en masse transmettent `int_EAN13`, sans conversion numérique. |

### Verrous et régressions

- **A1/A2** — Ordre inventaire puis famille, compatible avec la clôture (`InventaireManager.java:1739`). Les deux `FOR UPDATE` effectuent des lectures courantes sous `REPEATABLE READ`. Aucun cycle d’interblocage identifié entre ces parcours.
- **B6/B7** — Le verrou grossiste précède les lectures ordinaires. Aucun instantané périmé identifié pour deux créations du même grossiste. La collision entre grossistes distincts demeure.
- **Régressions** — Aucune régression supplémentaire démontrée dans le diff examiné. Les impressions physiques et les entrelacements transactionnels restent à confirmer par les tests proposés.