# Relecture 4 — Lot fusion du 31/12

Branche `PRES-/lot-fusion-3112`, correctifs non commités examinés en lecture seule.

**Les deux anomalies bloquantes de la relecture 3 sont corrigées.** Je n’ai identifié aucune nouvelle inversion de verrous imputable au correctif.

## 1. Synthèse

| Point | Verdict | Gravité résiduelle |
|---|---|---|
| 2.2 — Fusion active avec CIP nul | Corrigé | Aucune identifiée |
| 3.1 — Interblocage avec la vente d’un détail | Corrigé | Aucune sur le scénario initial |
| Rattrapage d’UG | Compatible | Aucune identifiée |
| Livré non facturé | Compatible avec le correctif | Risque préexistant distinct |
| Fusion croisée | Compatible | Aucune identifiée |
| Clôture de vente | Compatible | Aucune nouvelle identifiée |

## 2. Point 2.2 — CIP nul

**CORRIGÉ — Gravité initiale critique.**

- `FusionProduitService.java:63-66,72,106-109,134-140`
- `V9.2.4__fusion_produits.sql:48-52`
- `RetourFournisseurServiceImpl.java:458-461`

La nouvelle expression commune est correcte.

```sql
COALESCE(NULLIF(f.source_cip, ''),
         NULLIF(f.source_nom, ''),
         f.source_id)
```

`source_id` est déclaré `NOT NULL`. Une fusion active possède donc toujours une valeur permettant de détecter son existence.

| Situation | Résultat |
|---|---|
| CIP renseigné | CIP |
| CIP nul ou vide | Nom |
| CIP et nom absents | Identifiant |
| Aucune fusion active | `NULL` |

**Scénario initial.** Après fusion de A dans B, avec A à zéro et B à quinze, l’annulation complète du BL de A est refusée même si son CIP est nul. La soustraction des dix boîtes n’est plus atteinte.

Le correctif couvre également la consultation groupée et `ficheAbsorbee()`.

Le test ajouté dans `test-fusion-codex5-3112.js:142-146` reproduit directement cette anomalie.

## 3. Point 3.1 — Vente d’un détail

**CORRIGÉ — Gravité initiale élevée.**

- `FusionProduitService.java:79-86,124-140,672-673,943-947`
- `MvtProduitServiceImpl.java:193-211`
- `SalesServiceImpl.java:2062`

Le nouveau verrouillage utilise un `TreeSet` Java, comme la vente. Il prend successivement la fiche et les stocks de chaque produit.

Reprise du scénario initial, avec A boîte parent et B autre produit vendu, `A < B`.

| Étape | Vente | Annulation du BL |
|---|---|---|
| 1 | Verrouille le stock A | |
| 2 | | Verrouille la fiche A |
| 3 | | Attend le stock A |
| 4 | Verrouille la fiche B puis son stock | Attend toujours A |
| 5 | Termine et libère ses verrous | Reprend puis verrouille B |

L’annulation ne détient plus la fiche B lorsqu’elle attend le stock A. Le cycle précédemment démontré disparaît.

Le même raisonnement s’applique à l’exécution et à l’annulation d’une fusion.

**La modification de la vente n’est pas nécessaire pour corriger ce scénario.**

## 4. Recherche de nouveaux cycles

### 4.1. Rattrapage d’UG

**Aucune nouvelle inversion identifiée.**

- `RattrapageUgService.java:468-483,233-236`
- `FusionProduitService.java:79-86,943-947`

Le rattrapage prend le BL, ses détails, puis les produits distincts triés, fiche et stock successivement.

L’annulation du BL respecte cet ordre. La fusion prend également les produits dans cet ordre.

La consultation verrouillante de la fusion intervient après l’acquisition des produits concernés.

### 4.2. Livré non facturé

**Aucune nouvelle inversion directe avec la fusion.**

- `LivreNonFactureService.java:813-818,837-851,905-923,1002-1018`
- `FusionProduitService.java:79-86`

Le livré non facturé conserve toutes ses fiches triées avant ses opérations sur les stocks.

Cette différence ne suffit pas à constituer un cycle avec le nouveau verrouillage. Pour demander le stock A, la reprise doit déjà détenir la fiche A, que la fusion acquiert également avant ce stock.

#### Réserve préexistante — Gravité élevée

La reprise de produits livrés non facturés conserve toutefois l’ancien risque face à une vente de détail.

1. La vente détient le stock du parent A.
2. La reprise verrouille les fiches A et B.
3. La vente attend la fiche B.
4. La reprise demande le stock A.

Le cycle est possible si les deux produits sont admissibles à la reprise.

Ce risque existait avant le diff examiné. Il mérite un traitement séparé et ne constitue pas une régression du lot fusion.

### 4.3. Fusion croisée

**Aucune nouvelle inversion identifiée.**

- `FusionProduitService.java:669-679,934-947`

Pour A vers B et B vers A, avec `A < B`, les deux transactions demandent successivement la fiche A, les stocks A, la fiche B et les stocks B.

La seconde transaction attend dès le premier produit commun.

Les appels supplémentaires à `fiche(..., true)` et les lectures verrouillantes des stocks reprennent des verrous déjà détenus.

### 4.4. Clôture de vente

**Aucune nouvelle inversion identifiée sur les verrous explicites examinés.**

- `SalesServiceImpl.java:2060-2062`
- `MvtProduitServiceImpl.java:178-184,193-211,361-400`
- `FusionProduitService.java:79-86`

Les produits vendus et les boîtes parentes sont réunis dans le même ensemble trié.

La vente peut continuer à ne verrouiller que le stock d’une boîte parent non vendue directement. Le nouveau parcours de fusion attend désormais ce stock avant de poursuivre vers le produit suivant.

## 5. Régressions et réserves

### 5.1. Étendue des verrous — Gravité faible

`FusionProduitService.java:83-84`

L’annulation complète d’un BL verrouille désormais les stocks de tous les emplacements de chaque produit, y compris ceux qui ne seront pas modifiés.

Une vente dans un dépôt peut donc attendre une annulation concernant l’officine.

Conséquence possible : davantage de contention et une durée d’attente accrue sur les gros BL. Aucune corruption fonctionnelle démontrée.

### 5.2. Documentation — Gravité mineure

`FusionProduitService.java:50,97,122`

Les commentaires parlent toujours exclusivement du CIP. La valeur retournée peut désormais être le nom ou l’identifiant.

### 5.3. Test de concurrence non suivi par Git

`test-fusion-verrous-vente-3112.js:62-69,100-119`  
`catalogue.js:235`

Le nouveau test couvre les trois opérations concernées en simulant les verrous de la vente depuis une session MariaDB indépendante.

**Attention, ce fichier est actuellement non suivi (`??`).** Il faudra l’inclure dans le commit avec le catalogue.

Le test reproduit l’ordre des verrous SQL, sans exécuter une véritable clôture de vente avec déconditionnement.

## 6. Conclusion

Les deux motifs de refus de la relecture 3 sont levés. Je ne retiens aucune nouvelle anomalie fonctionnelle bloquante dans les correctifs examinés.

Relecture exclusivement statique. `git diff --check HEAD -- src/main src/test` ne signale aucune anomalie. Aucun fichier modifié, aucun test exécuté, aucune transaction concurrente lancée.

FUSIONNABLE