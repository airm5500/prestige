# Chiffre complet malgré le prélèvement du « Menu personnel » (20/12/2026)

Branche `PRES-/chiffre-complet-2012-5dab11`. Règle : tous les états habituels affichent le chiffre réel complet ; le
prélèvement du Menu personnel (xtype `kobysky`) ne réduit plus aucun chiffre. Pas de menu parallèle.

## 1. Recensement : où le prélèvement réduisait un chiffre

Le prélèvement (`FlagService.ponctionnerMontant`) écrit, pour chaque vente comptant espèces touchée :
`t_preenregistrement.int_ACCOUNT` et `int_PRICE_OTHER` = montant prélevé ; `mvttransaction.montantAcc` = montant prélevé,
`flag` = 1, `flag_id` ; `vente_reglement.flaged_amount` = montant prélevé, `flag_id`. Les montants `montant`, `montantNet`,
`int_PRICE`, `vr.montant`, `vr.montant_attentu` ne sont pas touchés.

| Endroit | Ce qui était retiré | État(s) affiché(s) | Corrigé |
|---|---|---|---|
| `BalanceServiceImpl.buildVenteBalance` | `flagedAmount` des lignes (TTC) et `flaged_amount` des règlements (modes) | Balance Vente/Caisse2 (écran, PDF), récap | oui |
| `BalanceServiceImpl.montantsParMode`, `serieModesParJour` | `flaged_amount` | modes de règlement de la balance, séries par jour | oui |
| `BalanceServiceImpl.buildVente` | `flaged_amount` | Tableau de bord pharmacien (écran, Excel), Rapport d'activité | oui |
| `BalanceServiceImpl.statistiqueTvaPeriodique` / `GroupingByDay` | `montantAcc` des ventes `flag_id` | Statistique TVA2, TVA (écran, PDF) | oui |
| `BalanceServiceImpl.montantToRemove` / source « signale » | `montant − montantAcc` des ventes `flag` sans `flag_id` (ancien prélèvement), si `KEY_TAKE_INTO_ACCOUNT` = 1 | balance, TVA | oui (vaut 0) |
| `CaisseServiceImpl.montantAccount` (2 variantes `flaged=TRUE`) | part signalée | `TvaDataServiceImpl` (TVA « avec critères », exclusion tiers payant), `SalesStatsServiceImpl.tvasRapport0/20` | oui (vaut 0) |
| `TvaDataServiceImpl.statistiqueTva` (`montantFlag`) | `montantAcc` des ventes `flag` | TVA ancien chemin | oui |
| Ticket Z (`fetch-tickez`) | rien (lit les règlements) | Ticket Z | rien à faire (test : inchangé, même sur l'ancien code) |

Non touché exprès (hors sujet ou autre branche, voir § 5) : produits non pris en compte au CA (`bool_ACCOUNT`,
`montantTTCDetatil`), UG, balance « para » de `CaisseServiceImpl` (`montant − montantAcc`), chemins JSP (`MyBean`,
`caisseManagement`) qui lisent `int_ACCOUNT`.

## 2. `int_ACCOUNT` écrasé : comment retrouver l'original

`int_ACCOUNT` d'une vente comptant = somme des `int_PRICE` des lignes prises en compte au CA (`bool_ACCOUNT`), et
`mvttransaction.montantAcc` = `int_ACCOUNT` à la vente (`SalesServiceImpl` l. 332). Vérifié sur `clementine` depuis le
01/11 : 11 326 ventes comptant espèces positives sur 11 326 ont `montantAcc = int_ACCOUNT` (les 30 écarts sont tous des
annulations, jamais prélevées). La correction n'a pas besoin de l'original (aucun état ne le lit plus après
prélèvement). L'annulation d'un prélèvement (`FlagService.upadte`) remet `int_ACCOUNT = int_PRICE` : juste seulement si
toutes les lignes sont prises en compte au CA — signalé, non corrigé (§ 5).

## 3. Tests

### Cohérence (unitaire) — `BalanceChiffreCompletCoherenceTest`
5 000 tirages, graine 20122026 : 1 à 5 ventes, montants de 0 à 1 000 000, remises, prélèvement 0 / 30 % / 35 %, trois
modes ; « tout afficher » à 0 et à 1. Règles : TTC = somme des lignes, net = TTC − remises, total des modes = somme des
montants attendus, espèces = somme des espèces. **Ancien code : échec au tirage 0 (627 685 attendu, 427 643 affiché) ;
correction : vert.**

### Rapprochement, bilan, ergonomie (e2e) — `src/test/e2e/balance/test-chiffre-complet-prelevement-2012.js`
Domaine 4 (base `clementine`, copie locale), sous `avec-verrou.sh`. Jour 08/12/2026 : 540 ventes, dont comptant et
crédit. Prélèvement fait par l'écran Menu personnel (montant cible 457 620 F = 25 % des espèces comptant) :
**141 ventes touchées, 457 620 F prélevés.**

| Chiffre (08/12/2026) | Avant prélèvement | Après, ancien code | Après, correction | Base |
|---|---:|---:|---:|---:|
| Balance : TTC comptant | 2 822 385 | 2 364 765 | 2 822 385 | |
| Balance : net comptant | 2 822 385 | 2 364 765 | 2 822 385 | |
| Balance : espèces comptant | 1 830 470 | 1 372 850 | 1 830 470 | 1 830 470 |
| Balance : total des modes comptant | 2 822 385 | 2 364 765 | 2 822 385 | |
| Statistique TVA2 : total TTC | 3 007 655 | 2 550 035 | 3 007 655 | |
| Tableau de bord, Excel : C.A. net | 3 007 655 | réduit | 3 007 655 | = TVA2 |
| Balance (toutes lignes, PDF), tableau de bord (toutes lignes), TVA par taux, rapport d'activité | — | différents | identiques | |
| Ticket Z | — | identique | identique | |

Chaque écart de l'ancien code = 457 620 F, le montant prélevé. **Ancien code : 17/30 contrôles ; correction : 30/30.**

- Rapprochement : réponse de l'écran = PDF « Imprimer » = base (espèces) ; Excel du tableau de bord = TVA2 ; avant = après.
- Bilan : le prélèvement ne crée qu'une ligne `flag`, aucun prix de vente ne change ; à la fin, les colonnes touchées
  sont remises à leur valeur d'origine et la ligne `flag` retirée : base identique à l'instantané du début.
- Ergonomie : Balance Vente/Caisse2, prélèvement en place, à 1280 × 600, 1366 × 768, 1920 × 1080 : aucune zone coupée.

### Non-régression
Tests unitaires de la balance (`Balance*Test`, `VentilationBalanceTest`, `FusionJoursTest`, `PerimetreVenteSqlTest`,
`TableauBord*Test`, `TvaIndexDateTest`) verts ; suite complète : voir le compte rendu final.

## 4. Incident pendant la mise au point (réparé)
Une première version du test a échoué au milieu de la remise à l'identique (colonne `flag` en BIT lue comme un octet). Sur
`clementine`, les ventes étaient remises ; 141 mouvements et 141 règlements gardaient le prélèvement. Réparé à la main
selon la règle du § 2 (`montantAcc = int_ACCOUNT`, exacte sur 11 326 cas sur 11 326), `flag` = 0, `flaged_amount` = 0,
ligne `flag` supprimée. Contrôle : 0 mouvement, 0 règlement, 0 ligne flag restant. Le test garde désormais son
instantané sur disque avant le prélèvement.

## 5. Points signalés, non traités ici
1. `FlagService.upadte` (annulation d'un prélèvement) remet `int_ACCOUNT = int_PRICE` au lieu de la somme des lignes
   `bool_ACCOUNT` : faux pour une vente avec un produit hors CA (défaut suspecté, préexistant).
2. Chemins JSP (`MyBean`, `caisseManagement`) : lisent `int_ACCOUNT` quand le paramètre AMOUNT2 est actif ; non
   revus (règle : pas de nouveau travail sur les JSP).
3. Balance « para » (`CaisseServiceImpl.balanceFormatPara`, `montant − montantAcc`) : relève des produits hors CA,
   autre branche.
4. Une vente prélevée puis modifiée (`SalesServiceImpl` l. 4098, `int_PRICE_OTHER = int_ACCOUNT`) repartirait du
   montant prélevé : non testé.
5. Écran Menu personnel : à l'ouverture, fenêtre d'erreur vide quand le jour n'a pas de vente (préexistant).
