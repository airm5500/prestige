## 1. Contre-vérification de HEAD `d2efd8ba6`

| Point | Verdict | Fichier et lignes |
|---|---|---|
| N25 | **Corrigé**. PMP final de 120 au lieu de 130. | `LivreNonFacture.java:165-199` |
| N18 | **Corrigé**. Sans vente, les deux boîtes sont valorisées, PMP final de 130. | `LivreNonFacture.java:149-199` |

La facturation et le rejeu des annulations utilisent désormais le même calcul. `LivreNonFactureService.java:537-560,584-594,643-647`.

## 2. Défaut restant réaliste

**N26 — Taux de marque erroné après modification du prix de vente puis annulation.**

| Heure | Opération | Taux de marque |
|---|---|---:|
| 09:00:00 | Livraison, achat 100, vente 200 | 50 % |
| 09:05:00 | Facturation à 120 | 40 % |
| 10:00:00 | Modification du prix de vente à 220, taux actualisé | 45 % |
| 11:00:00 | Annulation, achat rétabli à 100 | **50 %** |

**Attendu 55 %, obtenu 50 %.**

L’annulation reconnaît le taux de 45 %, puis restaure l’ancien taux de 50 % sans le recalculer avec le nouveau prix de vente.

`LivreNonFactureService.java:573-578,737-743`  
`ProduitServiceImpl.java:4067-4069`  
`TauxMarque.java:17-22`

Je ne retiens pas d’autre défaut suffisamment établi dans le périmètre demandé.

## 3. Avis

**Fusion possible.** N18 et N25 sont corrigés. N26 mérite une correction, mais ne bloque pas la fusion selon moi.

Lecture seule, aucune modification, aucun test exécuté.