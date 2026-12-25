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
