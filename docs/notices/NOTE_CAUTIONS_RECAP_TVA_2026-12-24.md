# Cautions déductibles ou informatives, récap TVA annuel (plan du 24/12, points 1 et 8)

## Cautions (GESTION DES TIERS-PAYANTS > Cautions)
- À l'ajout, choisir le type. **Déductible** : les ventes du compte carnet sont prises sur la caution (fonctionnement
  d'avant). **Informative** : la caution est gardée pour information, les ventes se calculent comme sans caution.
- Dans les deux cas, l'ajout, l'ajustement et la suppression créent le mouvement de caisse.
- Le type se change par l'icône de la ligne (deux clics), tant qu'aucune vente n'est prise sur la caution.
- Le filtre « Type » s'applique à la liste, au total et au bouton « Imprimer ».
- Une vente en attente calculée avant le changement demande de recalculer le net.

### Pour l'application mobile
- `GET v1/cautions` : deux champs en plus, `deductible` et `typeLibelle` ; paramètre facultatif `type`
  (`DEDUCTIBLE`, `INFORMATIVE`). Sans lui, toutes les cautions sont rendues : pour rappeler le solde à la vente, ne
  compter que `deductible = true`.
- `POST v1/cautions` : champ facultatif `deductible`. Absent : nouvelle caution déductible ; sur une caution existante,
  le type est gardé.
- `PUT v1/cautions/{id}/type`, corps `{"deductible": false}`.

## Récap TVA (ANALYSE DE GESTION > Statistique sur TVA2, onglet « Récap TVA » ; Statistiques sur TVA, bouton « Récap TVA »)
- Choisir l'année, puis « État annuel » (modèle de l'officine) ou « Par taux » (colonnes de l'onglet TVA). « Imprimer »
  sort la présentation affichée ; « Actualiser » recalcule l'année.
- Chiffre d'affaires et TVA exigible : même calcul que l'onglet TVA, mois par mois. TVA déductible : bons de livraison
  entrés en stock, au mois de leur date de livraison. Retours fournisseurs non déduits.
- Le total de l'année est la somme des mois : il peut différer de quelques francs de l'onglet TVA demandé du 01/01 au
  31/12, qui arrondit une seule fois.

## Installation
- Migration `V9.0.5__caution_deductible.sql` (cautions existantes : déductibles).
- Modèles à copier dans `REPORTS` : `cautions_liste.jrxml`, `recap_tva_annuel.jrxml`, `recap_tva_taux.jrxml` (ils sont
  aussi dans l'application, l'impression fonctionne sans la copie).

## Suites de la seconde relecture (25/12)

Test : `retours/test-caution-verrous-modification-2512.js`. Une transaction SQL garde une ligne pendant que l'opération
passe par l'API de l'écran ; on observe ce que l'opération en attente tient déjà.

| Point | Constat | Suite |
|---|---|---|
| 1. Clôture et annulation croisées sur la même caution | Prouvé : « Échec de validation de la vente » (interblocage) | Un seul ordre : vente, vente reprise, articles, cautions, compteur du jour (`verrouillerCautions`) |
| 3. Clôture d'une modification et vente d'origine | Ordre inversé prouvé ; interblocage complet non provoqué | Même ordre |
| 2. Modification d'une vente sous caution | Prouvé : passer de 2 à 5 boîtes prenait 7 parts au lieu de 5, et l'encours du compte tombait à 0 | L'ancienne part revient à la caution, l'encours n'est plus touché, la contre-écriture figure au relevé |
| 10. Mois en échec affiché à zéro | Écarté : requête en erreur ou coupée par un délai, l'écran affiche une erreur et aucun PDF ne sort | Aucun code changé |
| 11. TVA déductible d'un mois à venir | Prouvé par `RecapTvaMoisTest` | Bornée à la fin du mois en cours |
| 7. TTC négatif | Aucun sur capitale, de 2024-01 à 2026-12 (108 couples mois et taux, plus petit : 24 075 F) | Constat seul |

Une vente sans caution ne prend aucun verrou de plus : elle se clôt et s'annule pendant que toutes les cautions sont
tenues.

## Vente modifiée et annulation simple (25/12)

Test : `retours/test-caution-modification-net-2512.js` (52 contrôles) ; règle de calcul :
`CautionVenteModifieeCoherenceTest` (20 000 ventes tirées au hasard, modifiées trois fois).

| Sujet | Avant | Maintenant |
|---|---|---|
| Net d'une vente modifiée, caution presque épuisée | Vente de 2 ramenée à 1, caution épuisée : le client payait 3 710 F | 0 F : la part de la vente remplacée compte comme disponible. Modifier donne le même résultat que vendre directement la nouvelle quantité |
| Annulation simple sous caution | L'encours perdait une part qui n'y était pas (7 000 devenait 0 ou 3 190) ; le compte d'un organisme dépôt aussi | Seule la caution est rendue |
| « Modifier infos client » sous caution | L'encours du premier organisme (ou du premier client) perdait la part | La part n'entre dans l'encours que si l'organisme n'est plus celui de la caution, et elle en sort à l'annulation ou à la modification |

Le premier sujet ne concerne que la modification d'une vente prise sur la même caution déductible. Hors caution et sous
caution informative, rien ne change (N9, A4, A5, A7).

Relectures Codex 5 et 6 : le défaut de « Modifier infos client » (relecture 5, point 1) est prouvé par I1 à I4 puis
corrigé. Relecture 6, point 1 (encours d'un nouvel organisme recalculé par une facturation) : antérieur à la branche.
Relecture 6, point 2 (lecture en échec pendant une restitution) : théorique, non reproduit, aucun code changé.

Restent, sans correction :
- organisme géré comme dépôt, sous caution : la modification d'une vente débite son compte, qui n'avait pas pris la part
  (lu dans le code, `annulerVenteAnterieur`) ;
- vente sous caution passée à un autre organisme par « Modifier infos client » : la part reste prise sur la première
  caution et entre aussi dans l'encours du nouvel organisme ; la ligne reste « payée », donc jamais facturée (la règle
  attendue est à décider) ;
- pendant une modification, l'écran de vente rappelle le solde réel de la caution, sans l'ancienne part ;
- hors caution, annulation et clôture croisées sur le même organisme s'interbloquent (compteur du jour contre encours) ;
- deux modifications croisées échangeant les mêmes produits peuvent s'interbloquer, avec ou sans caution (lu dans le
  code, non reproduit).
