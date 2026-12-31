# Relecture 3 — Lot fusion du 31/12

Branche `PRES-/lot-fusion-3112`, HEAD `071fca084`, base finale 8 `2c7a03ad5`. Corrections examinées depuis `512095a11`.

**Deux régressions subsistent dans l’annulation complète d’un BL**, dont une pouvant conduire à un stock négatif.

## 1. Synthèse

| Point | Verdict | Régression introduite | Gravité résiduelle |
|---|---|---|---|
| 6.2 — Annulation concurrente d’une fusion | Partiellement corrigé | Oui, CIP nul et risque d’interblocage | Critique |
| 6.3 — État de contrôle des achats | Corrigé | Aucune identifiée dans ce service | Faible |
| 9.2 — Clôture V2, toutes lignes refusées | Corrigé | Aucune identifiée | Aucune sur le scénario initial |

## 2. Point 6.2 — Annulation concurrente d’une fusion

### 2.1. Protection concurrente initiale

**CORRIGÉE pour une fiche dont le CIP est renseigné.**

- `RetourFournisseurServiceImpl.java:446-462`
- `FusionProduitService.java:107-116,645-654`
- `RetoursDuBl.java:85-92`

L’annulation verrouille maintenant les fiches du BL avant de rechercher une fusion active en lecture verrouillante.

Si la fusion détient déjà la fiche A, l’annulation attend sa validation puis constate son absorption. Si l’annulation obtient la fiche en premier, la fusion attend.

La fenêtre de concurrence identifiée lors de la relecture 2 est donc fermée dans le scénario nominal.

### 2.2. Nouvelle régression — Fusion active avec CIP nul

**CONFIRMÉE dans le code — Gravité critique — Introduite par le dernier correctif.**

- `FusionProduitService.java:89-95,112-116,674`
- `FusionPlan.java:152-157`
- `V9.2.4__fusion_produits.sql:50`
- `MvtProduitServiceImpl.java:2234-2241`

La nouvelle requête utilise `MIN(f.source_cip)` et considère un résultat SQL nul comme une absence de fusion.

Or :

- `source_cip` accepte `NULL` dans la migration ;
- `FusionPlan.nettoyer()` transforme également un CIP vide ou entièrement composé de blancs en `null` ;
- la fusion enregistre cette valeur nettoyée.

**Scénario concret**

1. A possède dix boîtes et un CIP vide. B possède cinq boîtes.
2. La fusion de A dans B est effectuée. A vaut zéro, B quinze.
3. L’annulation complète du BL de A est demandée directement au serveur.
4. La fusion existe, mais `MIN(source_cip)` renvoie `NULL`.
5. Le serveur laisse passer l’annulation et soustrait les dix boîtes.

Résultat possible : **A = −10, B = 15**.

L’ancienne méthode groupée conservait la présence du BL dans la map grâce à `String.valueOf(r[1])`, même lorsque le CIP était nul. Le nouveau contrôle serveur perd cette information.

**Correction recommandée.** Déterminer l’existence de la fusion indépendamment du CIP, avec par exemple `MIN(COALESCE(f.source_cip, f.source_id))`, en conservant la lecture verrouillante.

## 3. Ordre des verrous de `returnFullBonLivraison`

### 3.1. Face à la clôture d’une vente

**RISQUE D’INTERBLOCAGE IDENTIFIÉ — Gravité élevée — Introduit par le nouveau verrouillage des fiches du BL.**

- `SalesServiceImpl.java:2062`
- `MvtProduitServiceImpl.java:178-184,193-211,2231-2250`
- `RetourFournisseurServiceImpl.java:458-459,483`
- `FusionProduitService.java:107-110`

Les ordres de verrouillage diffèrent.

| Annulation du BL | Clôture de vente |
|---|---|
| BL et détails | — |
| Toutes les fiches produits triées | Fiche du premier produit vendu |
| Contrôle de fusion | Stock du premier produit |
| Modification des stocks | Fiche puis stock du produit suivant |

Pour deux produits ordinaires, l’alternance fiche/stock de la vente ne suffit pas à démontrer un cycle puisque les fiches communes sont verrouillées dans le même ordre logique.

**Le cas particulier du déconditionnement change cette conclusion.**

Lorsqu’une boîte parent n’est pas elle-même vendue, `verrouillerArticles()` verrouille son stock sans verrouiller sa fiche, aux lignes 204-210.

Scénario avec A, boîte parent d’un détail vendu, et B, autre produit vendu, avec `A < B`. Le BL contient A et B.

| Étape | Vente | Annulation du BL |
|---|---|---|
| 1 | Verrouille le stock de A, sans sa fiche | |
| 2 | | Verrouille les fiches A et B |
| 3 | Attend la fiche B | |
| 4 | | Attend l’écriture du stock de A |

Le cycle est constitué. InnoDB peut choisir l’une des transactions comme victime.

La conséquence attendue est l’échec d’une opération, éventuellement une clôture de caisse, avec annulation transactionnelle. Je n’ai pas établi de corruption silencieuse pour ce scénario.

**Correction recommandée.** Harmoniser l’ordre de verrouillage, notamment en verrouillant également la fiche des boîtes parentes avant leur stock dans le parcours de vente.

### 3.2. Face à la fusion

**Aucune inversion directe démontrée sur les produits communs ordinaires.**

- `FusionProduitService.java:107-116,173-180,204-207,645-654,669-674`
- `RetourFournisseurServiceImpl.java:449-459,483`

La fusion prend les deux fiches selon l’ordre des identifiants avant de verrouiller leurs stocks. L’annulation du BL prend également les fiches avant les modifications de stock.

Il existe toutefois une imprécision dans le commentaire de `FusionProduitService.java:102-105`. L’exécution d’une nouvelle fusion verrouille les stocks à la ligne 653 avant l’insertion de l’enregistrement de fusion à la ligne 669.

Je retiens également une réserve technique : l’`ORDER BY` de la requête SQL du BL ne garantit pas à lui seul l’ordre physique d’acquisition des verrous pour tous les plans d’exécution. Ce risque reste à mesurer sur la base installée.

## 4. Point 6.3 — État de contrôle des achats

**CORRIGÉ — Aucune régression propre à ce service identifiée.**

- `EtatControleAchatService.java:75-93`
- `FusionProduitService.java:84-98`
- `RetoursDuBl.java:62-77`

Le service complète maintenant les refus existants avec les BL contenant une fiche absorbée. Le `putIfAbsent` conserve le motif prioritaire lorsqu’un retour fournisseur existe déjà.

| Scénario | Résultat |
|---|---|
| BL ordinaire éligible | Annulation proposée |
| BL avec fiche absorbée | Annulation interdite |
| BL avec fusion annulée | Aucun refus lié à cette fusion |
| BL avec retour fournisseur et fusion | Motif du retour conservé |
| Utilisateur sans droit d’annulation | Annulation interdite |

Le champ `refusAnnulation` est également renseigné.

La régression du CIP nul signalée en 2.2 crée néanmoins une incohérence entre cet écran et le nouveau contrôle serveur. L’écran interdit toujours l’opération alors que le serveur peut l’accepter.

## 5. Point 9.2 — Clôture V2 avec toutes les lignes refusées

**CORRIGÉ — Gravité initiale élevée — Aucune régression identifiée sur les scénarios examinés.**

- `MouvementProduitImpl.java:375-395,409-419,447-478`

Le nouveau retour anticipé intervient avant la notification et avant le passage de l’en-tête à `STATUT_ENABLE`.

Scénario initial : ajustement de −5, stock ramené à deux par une vente.

| Résultat | Avant | HEAD |
|---|---|---|
| `success` | `true` | `false` |
| `code` | — | `REFUS` |
| `avecRefus` | `true` | `true` |
| `nbRefus` | 1 | 1 |
| Stock | 2 | 2 |
| Ajustement | Clôturé | Ouvert |
| Nouvelle tentative | Impossible | Possible |

La clôture partielle conserve son comportement antérieur. Les lignes acceptées sont appliquées et les refus sont signalés.

**Réserve distincte, préexistante et non bloquante pour ce correctif.** Une liste entièrement vide ne satisfait pas `!refus.isEmpty()` et peut encore conduire à une clôture réussie. Ce cas est distinct du refus de toutes les lignes.

## 6. Conditions avant intégration

Je retiens deux corrections nécessaires :

1. **Dissocier la détection d’une fusion active de la présence d’un CIP**, afin d’empêcher toute annulation complète d’un BL absorbé.
2. **Supprimer l’inversion de verrous avec les ventes de produits déconditionnés**, puis éprouver le scénario concurrent boîte parent / autre produit.

Relecture exclusivement statique et en lecture seule. `git diff --check 512095a11 HEAD -- src/main` ne signale aucune anomalie. Aucun fichier ni aucune donnée modifiés. Les transactions concurrentes et le comportement du mobile installé n’ont pas été exécutés.

NON FUSIONNABLE