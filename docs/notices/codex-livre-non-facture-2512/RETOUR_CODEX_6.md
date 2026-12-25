## 1. Contre-vérification de HEAD `e215a0699`

| Point | Verdict | Fichier et lignes |
|---|---|---|
| N17 | **Partiel**, sans incidence en production puisque V9.0.8 jamais déployée. Stock historique estimé. | `V9.0.9__livre_non_facture_recalcul.sql:10-13` |
| N18 | **Partiel**. Scénario initial corrigé, variante bloquante ci-dessous. | `LivreNonFactureService.java:541-552`, `LivreNonFacture.java:161-180` |
| N19 | **Corrigé** | `LivreNonFactureService.java:697-711` |
| N20 | **Corrigé** dans le scénario signalé. | `LivreNonFactureService.java:630-635,655-670` |
| N22 | **Corrigé** dans le scénario signalé. | `LivreNonFactureService.java:727-733` |
| N24 | **Corrigé**. Mise à jour par identifiant. | `LivreNonFactureService.java:713-725` |

N21 et N23 écartés conformément aux décisions.

## 2. Nouveau défaut bloquant

**N25 — Une nouvelle livraison permet de valoriser deux fois la seule boîte restante des anciens BL.**

Même produit, opérations à des instants distincts.

| Étape | Stock | PMP |
|---|---:|---:|
| BL A, 1 boîte à 100 | 1 | 100 |
| BL B, 1 boîte à 100 | 2 | 100 |
| Vente d’une boîte | 1 | 100 |
| Facture B à 140 | 1 | 140 |
| BL C, 1 boîte à 100 | 2 | 120 |
| Facture A à 120 | 2 | **130** |

Vérification contre le code pour A :

- `stock = 2`, `presentes = 1`.
- `deja = 1`, `dejaAnciennes = 0`, puisque B est plus récent.
- `valorisees = min(2 − 1, 1 − 0) = 1`.
- PMP obtenu = `(2 × 120 + 20) / 2 = 130`.

**Attendu 120, obtenu 130.** La seule boîte restante de A et B avait déjà été valorisée par B. La réception C ne doit pas rendre une boîte disponible pour A.

Valeur du stock surévaluée de 20.

`LivreNonFactureService.java:537-553,581-588`  
`LivreNonFacture.java:87-102,161-180`

Défaut introduit par HEAD, également reproduit par le rejeu des annulations.

Je ne retiens pas d’autre défaut suffisamment établi dans le périmètre demandé.

## 3. Avis

**Fusion déconseillée.** Corriger N25 avant fusion. N17 ne constitue plus un obstacle dans votre contexte de déploiement.

Lecture seule, aucune modification, aucun test exécuté.