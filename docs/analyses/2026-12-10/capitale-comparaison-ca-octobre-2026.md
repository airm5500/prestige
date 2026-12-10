# Capitale : comparaison des chiffres d'affaires d'octobre 2026 entre sept états

Base : copie `capitale` chargée le 10/12/2026 (servie par domain3, port 10090). Période : du 01/10/2026 au
31/10/2026. Lecture seule : aucun écrit dans la base, tables temporaires seulement.

Méthode : session ouverte par le formulaire de connexion avec le compte d'essai, puis appel des adresses REST que
chaque écran appelle lui-même ; chaque écart est ensuite recalculé en SQL sur `t_preenregistrement`,
`t_preenregistrement_detail`, `mvttransaction` et `vente_reglement`. Le ticket Z a été lu par son aperçu
(`fetch-tickez`), sans impression.

## 0. Avec la prise en compte des unités gratuites (complément du 10/12)

Dans la copie, le réglage « On vérifie les ug » (`KEY_CHECK_UG`) est à 0 : les sections 1 à 4 ont été relevées
ainsi. L'officine travaillant avec ce réglage actif, il a été mis à 1 sur la copie, les états relevés à nouveau,
puis le réglage remis à 0. Chiffre d'affaires de référence avec unités gratuites déduites :
171 441 322 − 4 750 875 = **166 690 447 F**.

| | Balance vente/caisse 2 | Ticket Z | Tableau de bord du pharmacien 2 | Rapport de gestion | Récapitulatif activité | Statistique TVA 2 |
|---|---:|---:|---:|---:|---:|---:|
| CA TTC | 166 690 447 | **171 441 322** | **164 170 647** (TTC) / **165 795 397** (CA net) | **173 973 922** | **166 796 262** (TTC) / 166 690 447 (net) | **166 796 262** |
| Espèces | 92 557 151 | 94 311 501 | — | — | 92 557 151 | — |
| Mobile | 35 937 164 | 36 716 014 | — | — | 35 937 164 | — |
| Carte bancaire | 824 870 | 871 470 | — | — | 824 870 | — |
| Comptant (tous modes) | 129 306 332 | — | **124 568 310** | — | 129 306 332 | — |
| Crédit tiers payants | 42 134 963 | 42 134 963 | 42 123 163 | — | 42 134 963 | — |
| TVA | 7 013 709 | — | — | 7 013 556 | 6 769 154 | 6 769 154 |
| HT | 159 676 738 | — | — | 166 960 366 | 160 027 108 | 160 027 108 |

Ce que le réglage change, et ce qu'il ne change pas :

- **Balance** : le chiffre d'affaires baisse de 4 750 875 F, mais aucun mode de règlement ne bouge. La somme des
  modes et du crédit (171 454 148) dépasse donc le chiffre d'affaires de 4 763 701 F (unités gratuites + les
  12 826 F du 4.2). La TVA de l'en-tête reste à 7 013 709 F.
- **Ticket Z** : aucun chiffre ne change. Son « chiffre d'affaires total global » reste à 171 441 322 F, soit
  4 750 875 F de plus que la balance.
- **Tableau de bord du pharmacien 2** : TTC, CA net et comptant baissent tous de 4 750 875 F. Les écarts du 4.1
  restent les mêmes (TTC −2 519 800, CA net −895 050, 118 ventes, crédit −11 800). Son comptant (124 568 310) ne
  se compare plus à celui de la balance (129 306 332), qui ne déduit pas les unités gratuites des modes.
- **Statistique TVA 2 et récapitulatif d'activité** : le TTC fait 166 796 262 F, soit 105 815 F de plus que la
  balance. Les unités gratuites ne sont déduites que du taux 0 % (4 645 060 F) ; 15 unités gratuites sur des
  produits à 18 % (105 815 F) ne le sont pas (`statistiqueTvaPeriodique`). Le récapitulatif affiche ainsi un TTC
  et un net différents alors que la remise est nulle.
- **Rapport de gestion** : aucun chiffre ne change (173 973 922 F) : il ne déduit ni le hors chiffre d'affaires
  ni les unités gratuites.
- **Balance para** : inchangée, les unités gratuites ne portent que sur des produits comptés.
- **Ventes unités gratuites** : 4 750 875 F, exactement le montant déduit par la balance. Les 2 118 unités sont
  toutes dans des ventes au comptant.
- **Récapitulatif d'activité** : les pourcentages passent à 56 % et 44 %, toujours faux pour la même raison (4.6).

## 1. Ce que la base contient (référence recalculée)

| Grandeur | Montant (F) |
|---|---:|
| Toutes les ventes clôturées (22 315 mouvements, 21 943 ventes hors annulations) | 173 973 922 |
| dont lignes comptées au chiffre d'affaires | **171 441 322** |
| dont lignes hors chiffre d'affaires (produits « hors CA ») | 2 532 600 |
| — au comptant (VNO) | 2 519 800 |
| — à crédit (VO), 2 ventes | 12 800 |
| Part des tiers payants (crédit) | 42 134 963 |
| Règlements de tiers payants encaissés (8 mouvements) | 842 570 |
| Unités gratuites vendues : 2 118 unités, 1 764 ventes, au prix de vente | 4 750 875 |

Les sections 1 à 4 sont relevées avec `KEY_CHECK_UG` = 0, valeur trouvée dans la copie : les unités gratuites y
restent dans le chiffre d'affaires. La section 0 donne les chiffres avec le réglage actif.

## 2. Les sept états côte à côte

| | Balance vente/caisse 2 | Ticket Z | Tableau de bord du pharmacien 2 | Rapport de gestion | Récapitulatif activité | Statistique TVA 2 |
|---|---:|---:|---:|---:|---:|---:|
| CA TTC | 171 441 322 | 171 441 322 | **168 921 522** (TTC) / **170 546 272** (CA net) | **173 973 922** | 171 441 322 | 171 441 322 |
| Nombre de ventes | 21 943 | — | **21 825** | — | — | — |
| Espèces | 92 557 151 | 94 311 501 | — | — | 92 557 151 | — |
| Wave | 31 262 944 | 31 984 544 | — | — | 31 262 944 | — |
| Orange | 4 552 305 | 4 609 555 | — | — | 4 552 305 | — |
| MTN | 121 915 | 121 915 | — | — | 121 915 | — |
| Mobile (total) | 35 937 164 | 36 716 014 | — | — | 35 937 164 | — |
| Carte bancaire | 824 870 | 871 470 | — | — | 824 870 | — |
| Chèque | 0 | 722 285 | — | — | — | — |
| Comptant (tous modes) | 129 306 332 | — | 129 319 185 | — | 129 306 332 | — |
| Crédit tiers payants | 42 134 963 | 42 134 963 | **42 123 163** | — | 42 134 963 | — |
| Hors chiffre d'affaires | 1 694 350 (espèces seules) | 2 532 600 | — | inclus dans le CA | — | — |
| TVA | **7 013 709** | — | — | 7 013 556 | 6 769 154 | 6 769 154 |
| HT | **164 427 613** | — | — | 166 960 366 | 164 672 168 | 164 672 168 |

L'ancienne balance vente/caisse rend exactement les mêmes chiffres que la balance 2.

Balance para : 2 355 385 F TTC sur 358 ventes (espèces 1 662 875, mobile 673 465, carte 19 045).
Ventes unités gratuites : 2 118 unités sur 1 923 lignes, 4 750 875 F.

## 3. Ce qui concorde

- Le chiffre d'affaires TTC de 171 441 322 F est le même dans la balance, le ticket Z, le récapitulatif d'activité
  et la statistique TVA.
- Balance et récapitulatif d'activité donnent les mêmes montants par mode, au franc près.
- Le ticket Z se rapproche de la balance au franc près une fois ajoutés le hors chiffre d'affaires et les
  règlements de tiers payants :

| Mode | Balance | + hors CA | + règlements tiers payants | = Ticket Z |
|---|---:|---:|---:|---:|
| Espèces | 92 557 151 | 1 694 350 | 60 000 | 94 311 501 |
| Wave | 31 262 944 | 721 600 | (48 060 non ajoutés) | 31 984 544 |
| Orange | 4 552 305 | 57 250 | (12 225 non ajoutés) | 4 609 555 |
| Carte bancaire | 824 870 | 46 600 | — | 871 470 |
| Chèque | 0 | — | 722 285 | 722 285 |

- Rapport de gestion : 173 973 922 = 171 441 322 + 2 532 600. Il compte les produits hors chiffre d'affaires.
- Unités gratuites : écran et base donnent 2 118 unités et 4 750 875 F.

## 4. Écarts trouvés

### 4.1 Tableau de bord du pharmacien 2 : chiffre d'affaires sous-évalué

| Chiffre | Affiché | Attendu | Écart | Cause recalculée |
|---|---:|---:|---:|---|
| Montant TTC | 168 921 522 | 171 441 322 | −2 519 800 | le hors CA du comptant est retiré une seconde fois, alors que la somme ne porte déjà que sur les lignes comptées |
| CA net | 170 546 272 | 171 441 322 | −895 050 | les 117 ventes au comptant faites uniquement de produits hors CA (896 050 F) sont écartées par la requête, puis leur montant est encore retiré ; 1 000 F de hors CA d'une vente à crédit restent comptés |
| Nombre de clients | 21 825 | 21 943 | −118 | 118 ventes sans aucune ligne comptée sont écartées |
| Crédit | 42 123 163 | 42 134 963 | −11 800 | une vente à crédit entièrement hors CA |
| Comptant | 129 319 185 | 129 306 332 | +12 853 | voir 4.2 |

Origine dans le code : `BalanceServiceImpl`, requête `TABLEAU_BOARD_SQL` (sous-requête filtrée sur
`bool_ACCOUNT`, donc jointure qui perd les ventes sans ligne comptée) et `buildVente` (retrait de `amount_non_ca`
sur un montant qui l'exclut déjà).

### 4.2 Balance : la somme des modes dépasse le chiffre d'affaires de 12 826 F

Espèces + mobile + carte + crédit = 171 454 148 F pour un chiffre d'affaires de 171 441 322 F.

- 12 800 F : produits hors CA vendus dans 2 ventes à crédit. Le montant hors CA n'est pas renseigné sur les
  règlements des ventes à crédit (`amount_non_ca` = 0), donc il n'est retiré ni des modes (1 000 F) ni du crédit
  (11 800 F).
- 26 F : arrondis de la part client sur les ventes à crédit.

### 4.3 Balance : TVA et HT de l'en-tête faux de 244 555 F

L'en-tête affiche 7 013 709 F de TVA et 164 427 613 F de HT. La ventilation par taux de la même balance, le
récapitulatif d'activité et la statistique TVA donnent 6 769 154 F de TVA et 164 672 168 F de HT.

- 240 781 F : TVA des lignes hors chiffre d'affaires, comptée dans l'en-tête alors que leur TTC en est retiré.
- 3 774 F : TVA additionnée ligne par ligne d'un côté, recalculée par taux de l'autre.

Le rapport de gestion a le même mélange dans l'autre sens : son HT (166 960 366) est cohérent avec son TTC, qui
compte le hors CA.

### 4.4 Balance para : 164 415 F de moins que le vrai hors chiffre d'affaires du comptant

L'écran prend les ventes au comptant dont le montant diffère du montant compté. Les annulations ont un montant
compté à 0 : 10 annulations de ventes ordinaires (−164 415 F, aucun produit hors CA) entrent donc dans la balance
para comme des montants négatifs.

| | Écran | Base | Écart |
|---|---:|---:|---:|
| TTC | 2 355 385 | 2 519 800 | −164 415 |
| Espèces | 1 662 875 | 1 694 350 | −31 475 |
| Mobile | 673 465 | 778 850 | −105 385 |
| Carte bancaire | 19 045 | 46 600 | −27 555 |
| TVA | 648 945 | 240 628 | +408 317 |

La TVA affichée est celle de la vente entière, pas celle des seules lignes hors CA : le HT affiché (1 706 440 F)
est donc trop bas.

### 4.5 Ticket Z : totaux par mode traités de trois façons

- TOTAL ESP ajoute les règlements de tiers payants en espèces (60 000 F).
- TOTAL OM et TOTAL WAVE ne comptent pas les règlements de tiers payants reçus par ces modes (12 225 F et
  48 060 F), affichés seulement sur la ligne de l'opérateur.
- TOTAL CH ne contient que des règlements de tiers payants (722 285 F).

La somme des totaux du ticket Z fait 174 756 233 F : toutes les ventes (173 973 922), plus 782 285 F de
règlements, plus 26 F d'arrondis.

### 4.6 Récapitulatif d'activité : pourcentage du crédit faux

L'écran affiche « VO 42 134 963 (46 %) » et « VNO 92 557 151 (54 %) ». Le 54 % est la part des espèces dans le
chiffre d'affaires ; le 46 % est son complément, qui range le mobile et la carte dans le crédit. La part réelle
du crédit est de 24,6 %. Le libellé « VNO » porte en fait les seules espèces (le comptant total est de
129 306 332 F).

### 4.7 Points mineurs

- Balance : la ligne « espèces hors CA » (1 694 350 F) ne montre que les espèces ; le hors CA réglé par mobile
  (778 850 F) et par carte (46 600 F) n'apparaît nulle part dans la balance.
- Rapport de gestion : 204 lignes « Fonds de caisse » à 0 F classées en dépenses, une par ouverture de caisse.
- Ventes unités gratuites : le total de l'écran s'appelle `montantAchat` mais porte la valeur au prix de vente ;
  la valeur d'achat des lignes est à 0.
- Statistique TVA 2 : la colonne des unités gratuites est à 0 (cohérent avec `KEY_CHECK_UG` = 0).

## 5. Temps de réponse relevés (un seul appel, poste local, à titre indicatif)

| État | Temps |
|---|---:|
| Rapport de gestion | 91 s |
| Ventes unités gratuites (2 Mo de réponse, 1 923 lignes non paginées) | 57 s |
| Balance vente/caisse 2 (premier appel) | 15 s |
| Récapitulatif (tableau) | 7 s |
| Balance para, récapitulatif d'activité | 5 s |
| Autres | moins de 2 s |

## 6. Non fait

- Chèque et virement : aucune vente d'octobre réglée par ces modes, donc rien à comparer hors règlements de tiers
  payants.
- Les écrans n'ont pas été lus à l'affichage : les chiffres viennent des réponses REST que ces écrans chargent.
- Aucune correction de code : les écarts 4.1 à 4.6 sont à décider.
