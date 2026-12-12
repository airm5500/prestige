# Ferke, 12/12/2026 : analyse avant toute écriture

Base `ferke` (copie locale), lue le 12/12 vers 15 h. Rien n'a été écrit en base.
Fichiers joints (non versionnés, dossier `livrables-ferke/` du worktree) :
- `ferke-analyse-fiches-reserve-R-RV.csv` : une ligne par fiche de réserve, avec son principal retrouvé ;
- `ferke-produits-tva-8.csv` : point 3.

## 1. Fiches de réserve « R… »

### Combien

| Fiches | Total | Actives | Avec stock | Unités |
|---|---:|---:|---:|---:|
| CIP commençant par R (ex. R3232018) | 157 | 149 | 121 | 17 048 |
| Nom « RV … », CIP numérique (souvent CIP + « 1 », ex. 80542311) | 711 | 207 | 147 | 18 438 |
| **À traiter (actives ou avec stock)** | **357** | | **268** | **35 486** |

Les 504 fiches « RV » désactivées et sans stock n'ont rien à reprendre.

### Principal retrouvé (fiches à traiter)

| Correspondance | Fiches | Sûre | À confirmer |
|---|---:|---:|---:|
| CIP sans le R | 106 | 101 | 5 |
| CIP sans le dernier chiffre (fiches « RV » à CIP + 1) | 164 | 154 | 9 |
| Code grossiste du principal = CIP de la fiche R | 34 | 31 | 3 |
| Même nom sans « RV » ni « RESERVE » | 11 | 11 | 0 |
| Aucun principal | 42 | | |

« À confirmer » : la désignation ne ressemble pas assez. Un vrai faux ami : RV PARACETAMOL UBI 500MG CPR B/1000
tombe sur PARACETAMOL UBI 120MG/5ML SP. Les 42 fiches sans principal portent 5 272 unités.
Dix principaux sont désactivés alors que leur fiche R est active (ex. R8024081 → LITACOLD SP 8024081).

### Le constat qui change la méthode

- **213 fiches sur 235 avec stock** ont un stock **supérieur au stock total de leur principal** (R : 2 520,
  principal : 748…). L'inventaire a donc compté la réserve **sur la fiche R**, à part du principal.
- Une MAJ rapide ne fait que **répartir** le total existant (rayon + réserve = total). Elle refuserait ces 213 cas.
  Pour reprendre le stock, il faut **l'ajouter** : réserve du principal = stock de la fiche R, total du principal
  + stock R, fiche R à 0 puis désactivée. Le stock global de l'officine (en unités) ne change pas.
- **Valorisation** : si les PAF diffèrent, la valeur du stock change. Sur 28 fiches, l'écart est de −2,54 M FCFA, dont
  −1,89 M pour le faux ami PARACETAMOL.
- Aucun principal n'a encore de ligne de réserve : dans toute la base, il n'existe qu'une ligne réserve (type 2).
  La mise en place doit la créer et marquer le produit comme suivi en réserve.
- **L'inventaire « INVENTAIRE FIN EXERCICE 2026 » n'est pas clôturé** dans cette copie (statut `enable`, stocks non
  mis à jour). Trois fiches ont un compté différent du stock : 34128611 (100 → 200), R3314526 (75 → 76),
  R80861711 (220 → 200).
- Les fiches R se vendent encore au comptoir : 932 lignes de vente en 2026.

## 2. Chiffres des menus

Chaque chiffre a été recalculé en base avec la requête du code (cartographie complète :
`side-session-notes/…/ferke-chiffres-menus-cartographie.md`).

### Tableau de bord

| Chiffre | Ce qu'il compte | En base | Avis |
|---|---|---:|---|
| 413 ruptures | Rayon ≤ 0, actif, non déconditionné, **vendu dans les 90 derniers jours** | 413 | Juste. Ce n'est pas « stock = 0 » : 1 634 actifs sont à ≤ 0. La réserve est ignorée. |
| 808 produits / 43,8 M | En stock, actif, entré il y a plus d'un mois, aucune ligne de vente depuis | 808 / 43 805 323 | **Défaut** : une ligne annulée ou en attente compte comme vendue. Réel : 819. 125 de ces 808 sont des fiches R (23,8 M). |
| 2 607 | Libellé exact : « produits entrés **et vendus** » (base de comparaison des 808) | 2 607 | Juste, mais ce ne sont pas des « non vendus ». |
| 519 entrés non vendus (30 j) | Reçus dans un BL clôturé depuis 30 j, sans vente depuis | 519 | Juste (BL datés par leur dernière modification). |
| Stock négatif 1 | Rayon < 0, actif | 1 | Juste. |
| 8 avoirs en cours | Ventes avec avoir, avoir non clôturé, toutes dates | 8 | Juste. |

### Pilotage

| Chiffre | Ce qu'il compte | En base | Avis |
|---|---|---:|---|
| Synthèse ratio 2 | CA TTC net / achats TTC, du 01/12 au 12/12 | 74,56 M / 37,31 M = 2,00 | Juste |
| Achats / ventes 1,42 | Même formule, cumul du 01/01 au 12/12 | 1 859 M / 1 309 M = 1,42 | Juste. L'écart vient de la période : 12 jours contre l'année. |
| Sous le seuil 1 112 | Seuil > 0 et stock < seuil, **fiches désactivées comprises** | 1 112 (actifs : 868) | **Défaut** |
| Sans seuil 9 509 | **Toutes** les fiches, désactivées comprises | 9 509 (actifs : 2 809) | **Défaut** |
| Dormant 62,6 M (en FCFA : 62 597 618), 873 réf. | En stock, aucune vente clôturée depuis 12 mois, désactivées comprises | 873 / 62,6 M (actifs : 841 / 62,0 M) | **Défaut** (statut). 213 réf. / 43,8 M sont des fiches R. |
| Stock négatif 5 | Stock < 0, désactivées comprises | 5 (actifs : 1) | **Défaut**, d'où l'écart avec le tableau de bord |
| Rupture 8 541 (61,7 %) | Stock = 0 sur **toutes** les fiches (13 851) | 8 541 (actifs : 1 633) | **Défaut** |
| Exploitation « sans prix » 6 | Sans PAF + sans prix de vente (un article sans les deux compterait deux fois) | 6, tous sans PAF | Juste ici (pas de double ce jour). Liste : MICROPRE 1530/3, HEMAFER INJ DET, BONBONS 5, 25, 50, BONBON TAMARAIN. |
| Exploitation sans seuil 1 666 | En stock et sans seuil | 1 666 (actifs : 1 634) | **Défaut** (statut) |
| À suivre « vendus en rupture » 417 | Vendus en 90 j, actifs, aucun stock > 0 (déconditionnés compris) | 417 | 413 au tableau de bord : les déconditionnés n'y sont pas exclus. À aligner. |
| À suivre « sous le prix d'achat » 13 | Ventes de décembre à un prix unitaire < PAF actuel | 13 | Juste, mais le compteur est **plafonné à 15**. Liste plus bas. |

Ventes sous le prix d'achat (décembre) :
LITACOLD JR SP (10 boîtes à **3 FCFA**, PAF 1 003), CAPTOPRIL+HCT DENK 50 DET (1 250 contre PAF 10 773 : PAF de la
boîte sur un article détail ?), DEXERYL CREME, NIVEA SPRAY DRY MEN, NIVEA DEO COOL KICK, ZEMTOUX SIROP, COLCHICINA
SEID, HEMAFER 100MG, SPASFON SUPPO, LINGETTE LUNETTE, PRESERV DOMINO, T-VAGIMYCIN, TITANOREINE LIDO.
Sauf LITACOLD et CAPTOPRIL, le prix de vente est sous le PAF mais au-dessus de la fiche : le PAF a monté après la vente
ou la vente a été faite à un ancien prix.

### BFR

| Poste | Valeur en base | Avis |
|---|---:|---|
| Stock rayon (actifs, PAF) | 194,6 M | Inclut 54,8 M de fiches R |
| Stock réserve | 0 | Aucune réserve tenue (cf. point 1) |
| Factures tiers payant restant dues | 128,1 M | |
| **Parts tiers payant non facturées** | **2 306 M** | **Suspect** : 2 281 M sont des ventes **CARNET** jamais passées à « facturé » (environ 600 M par an depuis 2023, 1,2 an de CA). Les carnets se règlent sans doute autrement. À éclaircir avec le pharmacien. |
| Dettes fournisseurs | BL livrés depuis le 01/11/2026 seulement (144,5 M TTC avant règlements) | Les dettes plus anciennes ne comptent pas : BFR surestimé |

Le BFR affiché n'est donc pas fiable tant que les carnets et la date de départ des dettes ne sont pas réglés.

## 3. Produits à 8 %

Seul sens possible dans le schéma : le code TVA 8 % (`t_code_tva` id 4). Aucun taux de marque, de marge ni de
remboursement ne vaut 8. 55 produits, dont 25 actifs et 20 avec du stock : `livrables-ferke/ferke-produits-tva-8.csv`.
