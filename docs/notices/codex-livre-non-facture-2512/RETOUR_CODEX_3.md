## Relecture du commit `184ca7248`

Lecture statique limitée à `git show HEAD -- src/main`. Aucun fichier modifié, aucun test lancé, aucune base consultée. N7 et N8 écartés conformément à la demande.

### 1. Vérification des corrections

| Point | Verdict | Constat |
|---|---|---|
| N1 | ✅ Corrigé | `LivreNonFactureService.java:479-480` — Une facture du 31 décembre saisie le 3 janvier est rattachée à décembre. |
| N2 | ✅ Corrigé pour le scénario initial | `LivreNonFactureService.java:596-616` — Les corrections suivantes sont décalées lors de l'annulation. Le scénario 100 → 101 → 102 retrouve 100 après les deux annulations. |
| N3 | ✅ Corrigé | `LivreNonFactureService.java:692-701` — L'annulation est refusée lorsque les retours engagés dépasseraient la quantité restant facturée. |
| N4 | ✅ Corrigé pour le scénario signalé | `OrderServiceImpl.java:2379-2382`, `LivreNonFactureService.java:262-264` — Suppression physique des régularisations et des BL comportant des quantités non facturées entrées en stock interdite. |
| N5 | ⚠️ Partiel | `LivreNonFactureService.java:532-545` — Le cumul inter-BL empêche la double revalorisation initiale, mais introduit le défaut décrit ci-dessous. |
| N6 | ✅ Corrigé pour le risque d'avoir | `RetourFournisseurServiceImpl.java:541,554,569-579` — Sur dix boîtes dont quatre non facturées, une réponse de dix est refusée. Le plafond est de six. |
| N9 | ✅ Corrigé pour le scénario signalé | `LivreNonFactureService.java:655-660,837-838` — Verrouillage préalable des produits dans un ordre commun aux factures et reprises. |
| N10 | ✅ Corrigé | `bonlivraison/action/add.js:497,738-742` — La clôture reste interdite après perte de réponse, même si l'ajout d'un lot réactive le bouton. |

### 2. Nouveau défaut grave introduit par ce commit

**🔴 N11 — Une annulation peut supprimer la revalorisation encore justifiée par une autre facture.**

`LivreNonFactureService.java:532-545,591-594,609-616,702-711`

Scénario concret, même produit et même grossiste :

- BL A et BL B de cinq boîtes chacun, prix prévu 100.
- Neuf boîtes vendues, une seule restante, PMP de 100.
- Facturation A à 120 puis B à 120.
- Annulation de A uniquement.

| Opération | Boîtes revalorisées | PMP |
|---|---:|---:|
| Facture A | 1 | 120 |
| Facture B | 0 | 120 |
| Annulation A | −1 | **100** |
| Attendu avec B toujours active | 1 | **120** |

Le nouveau plafonnement global attribue toute la correction à A. Son annulation retire cette correction sans réattribuer la boîte disponible à B.

La facture B reste active, mais son effet sur la valorisation disparaît. Le résultat dépend donc de l'ordre des annulations.

Cette anomalie est introduite par la combinaison des nouvelles corrections N2 et N5.

Je n'ai pas identifié d'autre nouveau défaut grave suffisamment établi dans le diff, notamment de stock négatif ou de rupture d'une opération ordinaire.

### 3. Avis sur la fusion

**🔴 Fusion déconseillée en l'état.**

Sept scénarios initiaux sur huit sont corrigés. N5 reste partiel.

Je recommande de corriger N11 avant fusion, en recalculant la répartition des quantités revalorisables entre les factures encore actives lors d'une annulation.