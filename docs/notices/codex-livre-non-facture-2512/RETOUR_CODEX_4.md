# Contre-vérification du commit `317dac10b`

**Avis défavorable à la fusion en l’état.** J’ai identifié cinq anomalies, dont deux directement liées au nouveau mécanisme `redonner`.

Le scénario N11 du troisième retour est corrigé pour deux factures au même prix, avec un stock inchangé. La généralisation à des prix différents et à des entrées de stock intermédiaires reste incorrecte.

Relecture exclusivement statique, sans modification ni exécution de test. Les résultats ci-dessous sont calculés à partir du code du commit.

## Synthèse

| Réf. | Anomalie | Gravité | Origine |
|---|---|---|---|
| N12 | Une boîte d’un nouveau BL peut être revalorisée deux fois | Critique | Introduit par `317dac10b` |
| N13 | Double arrondi lors de la redistribution | Élevée | Introduit par `317dac10b` |
| N14 | Fiche incorrecte après annulation avec des prix différents | Élevée | Préexistant |
| N15 | Annulation appliquée au stock d’un nouveau BL | Critique | Préexistant |
| N16 | Interblocage entre deux annulations concurrentes | Élevée | Préexistant, risque étendu par le commit |

Dans les références suivantes, `LivreNonFactureService.java` et `LivreNonFacture.java` se trouvent dans `src/main/java/rest/service/impl/achats/`.

---

## N12 — Une boîte d’un nouveau BL est revalorisée deux fois

**Gravité critique — introduit par ce commit.**

**Fichier** — `LivreNonFactureService.java:639-655`, particulièrement les lignes 642-646.

Le problème vient du filtre suivant dans `redonner` :

```java
AND n.updated_at <=
 (SELECT x.created_at FROM t_bl_non_facture_operation x WHERE x.ordre = ?2)
```

Ce filtre exclut les BL entrés après la facture annulée. Il sert également à calculer les boîtes déjà occupées.

### Scénario

Même produit, même emplacement, opérations effectuées à des instants distincts.

| Étape | Opération | Stock | PMP |
|---|---|---:|---:|
| 1 | BL A et B, une boîte chacun à 100 | 2 | 100 |
| 2 | Vente d’une boîte | 1 | 100 |
| 3 | Facture A à 120, une boîte valorisée | 1 | 120 |
| 4 | Facture B à 130, aucune boîte disponible à valoriser | 1 | 120 |
| 5 | Vente de la dernière boîte | 0 | 120 |
| 6 | Nouveau BL C, une boîte à 100, PMP remis à 100 à l’entrée | 1 | 100 |
| 7 | Facture C à 140, une boîte valorisée | 1 | 140 |
| 8 | Annulation de A | 1 | **150** |

Détail de l’étape 8 :

- `rendreValeur` constate une rupture dans la chaîne des PMP, puisque C commence à 100 et A finit à 120.
- Le calcul inverse retire 20 au PMP courant. Il passe de 140 à 120.
- `redonner` exclut C, dont le BL est postérieur à la facture A.
- Il considère donc que `occupees = 0` et `libres = 1`.
- B récupère la boîte et applique son écart de 30.

**Résultat attendu** — PMP de **140**. La seule boîte présente provient de C et a déjà été corrigée.

**Résultat obtenu** — PMP de **150**, avec deux opérations actives B et C portant chacune `valorisees = 1`, pour une seule boîte en stock.

Avant ce commit, l’annulation produisait déjà un PMP incorrect de 120 dans ce scénario. La double attribution à B et C est nouvelle.

---

## N13 — Double arrondi lors de la redistribution

**Gravité élevée — introduit par ce commit.**

**Fichiers**

- `LivreNonFactureService.java:541-546,609-622,649-656`
- `LivreNonFacture.java:97-102`

Une même facture peut désormais être valorisée en plusieurs fois. Chaque fraction subit son propre arrondi.

### Scénario

Deux BL du même produit, prix prévu 100.

| Étape | Opération | Stock | PMP |
|---|---|---:|---:|
| 1 | BL A d’une boîte et BL B de deux boîtes | 3 | 100 |
| 2 | Vente d’une boîte | 2 | 100 |
| 3 | Facture A, une boîte à 120 | 2 | 110 |
| 4 | Facture B, deux boîtes à 101, dont une seule valorisable | 2 | 111 |
| 5 | Annulation de A, retrait de son effet de 10 | 2 | 101 |
| 6 | `redonner` attribue la deuxième boîte à B | 2 | **102** |

Calcul de la première correction de B :

```text
arrondi((2 × 110 + 1) / 2) = 111
```

Calcul de la seconde :

```text
arrondi((2 × 101 + 1) / 2) = 102
```

Pourtant, si B avait été enregistrée seule :

```text
arrondi((2 × 100 + 2 × 1) / 2) = 101
```

**Résultat attendu** — PMP de **101**.

**Résultat obtenu** — PMP de **102**.

La valeur totale du stock est ainsi surévaluée de 2.

L’annulation ultérieure de B peut parfaitement restituer 100. Un contrôle limité à l’état final après toutes les annulations ne détectera donc pas ce défaut.

---

## N14 — La fiche ne suit pas la facture restante lorsque son prix diffère

**Gravité élevée — préexistant.**

**Fichier** — `LivreNonFactureService.java:548-562,624-630,679-692`.

`passerLaFiche` recherche exclusivement une facture ayant le même prix prévu et le même prix facturé que celle annulée.

```java
AND p.fiche_paf IS NULL
AND p.prix_prevu = ?2
AND p.prix = ?3
```

### Scénario

Même produit et même grossiste. Deux BL d’une boîte chacun, au prix prévu de 100.

Fiche initiale avec PAF de 100 et PAT de 95.

| Opération | PMP | PAF | PAT |
|---|---:|---:|---:|
| Situation initiale | 100 | 100 | 95 |
| Facture A à 120 | 110 | 120 | 120 |
| Facture B à 130 | 125 | 120 | 120 |
| Annulation de A | 115 | **100** | **95** |
| Situation attendue avec B seule | 115 | **130** | **130** |

Lors de la facturation de B, le PAF vaut déjà 120. La condition de la ligne 548 empêche B de modifier la fiche.

À l’annulation de A, `passerLaFiche` refuse B puisque 130 est différent de 120. L’ancienne fiche est alors restaurée intégralement.

**Résultat attendu** — La même fiche que si B avait été enregistrée seule, avec PAF et PAT à 130, ainsi que le taux de marque correspondant.

**Résultat obtenu** — PAF de 100 et PAT de 95, malgré B toujours active. Le prix grossiste peut également revenir à 100.

Le PMP est correct dans cet exemple. La fiche est incorrecte.

---

## N15 — Une ancienne facture annulée modifie le PMP d’un nouveau stock

**Gravité critique — préexistant.**

**Fichiers**

- `LivreNonFactureService.java:597-622`
- `LivreNonFacture.java:97-102`

Ce défaut existe indépendamment de `redonner`.

### Scénario

| Étape | Opération | Stock | PMP |
|---|---|---:|---:|
| 1 | BL A, une boîte à 100 | 1 | 100 |
| 2 | Facture A à 120 | 1 | 120 |
| 3 | Vente de l’unique boîte | 0 | 120 |
| 4 | Nouveau BL B, une boîte à 200, PMP à 200 | 1 | 200 |
| 5 | Annulation de A | 1 | **180** |

Le PMP courant de 200 diffère du PMP enregistré après A, qui était de 120.

Le code emprunte donc la branche des lignes 617-620 :

```text
arrondi((1 × 200 + 1 × (100 − 120)) / 1)
= 180
```

**Résultat attendu** — **200**. Toutes les boîtes de A ont été vendues avant l’entrée de B.

**Résultat obtenu** — **180**.

La correction inverse de A est appliquée à une boîte qui n’existait pas encore lors de cette facture.

Une rupture complète du stock devrait empêcher cette ancienne correction de porter sur la nouvelle entrée.

---

## N16 — Interblocage possible entre deux annulations

**Gravité élevée — préexistant, avec de nouvelles possibilités d’interblocage dans ce commit.**

**Fichier** — `LivreNonFactureService.java:612-615,662-670,696-699,707-715`.

Les opérations sont verrouillées avant la fiche produit. Une fois la fiche obtenue, l’annulation peut modifier les opérations appartenant à une autre facture.

### Scénario

Même produit, deux BL distincts, deux boîtes en stock.

- Facture A, une boîte à 120.
- Facture B, une boîte à 130.
- PMP initial de 100, puis 110 et 125.
- Deux utilisateurs annulent simultanément A et B.

Déroulement possible avec InnoDB et des lectures verrouillées ciblées sur chaque facture :

| Transaction 1 — annulation A | Transaction 2 — annulation B |
|---|---|
| Verrouille l’opération A | |
| | Verrouille l’opération B |
| Verrouille la fiche produit | |
| | Attend la fiche produit |
| Cherche à décaler le PMP mémorisé de B | |
| Attend l’opération B | Attend toujours la fiche produit |

Chaque transaction attend une ressource détenue par l’autre.

**Résultat attendu** — Les deux annulations s’exécutent successivement et le PMP revient à 100.

**Résultat possible** — InnoDB détecte l’interblocage et abandonne une transaction. Sans nouvelle tentative, une facture reste active.

Le problème existait avec les mises à jour des lignes 612-615. Le nouveau `redonner` ajoute d’autres écritures croisées aux lignes 662-670.

Il s’agit d’un risque d’interblocage démontrable par l’ordre des acquisitions, pas d’une corruption systématique des données après validation.

---

## Points sans nouvelle anomalie démontrée

- **Reprise dédiée** — Je n’ai pas établi de nouveau scénario produisant directement un stock négatif par cette voie.
- **Quantité à régulariser** — Je n’ai pas identifié de chemin séquentiel nouveau permettant de dépasser la quantité déclarée.
- **Annulation complète du BL** — Le stock négatif déjà documenté dans la notice reste un défaut préexistant, distinct du commit.
- **Scénario N11 précédent** — La redistribution corrige effectivement le cas simple des deux factures au même prix et d’une seule boîte restante.

## Conclusion

Le nouveau contrôle des six ordres d’annulation, ajouté dans `src/test/e2e/achats/test-livre-non-facture-valeur-2512.js`, vérifie principalement l’état obtenu après toutes les annulations. Il ne suffit pas à démontrer la justesse des états intermédiaires.

**Je recommande de bloquer la fusion au minimum sur N12 et N13**, directement liés au commit, et de traiter N14 et N15 avant de considérer la réversibilité comme acquise.

Le critère de vérification essentiel est de comparer, après chaque annulation, le PMP et la fiche à ceux qu’auraient produits les seules factures encore actives, en respectant la chronologie des entrées, ventes et reprises.

Aucun fichier modifié. Aucun test lancé.