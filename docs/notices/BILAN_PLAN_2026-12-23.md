# Bilan du plan du 23/12/2026 (branche PRES-/plan-2312)

## 1. Groupes et compagnies
Le détail d'un groupe passe par l'API REST (`v1/groupe-tierspayant/tiers-payants`), recherche et pages comprises. Une
lecture en échec est annoncée, au lieu d'une liste vide. Restent en JSP dans ce dossier : récapitulatifs et PDF.

## 2. Recherche de produits dans les emplacements
Défaut introduit par la livraison 86db58814 du 13/09/2026 (passage de l'écran au REST) : sans emplacement choisi, la
recherche exigeait un emplacement vide. Corrigé. « Tout sélectionner » porte sur la liste affichée, même si la recherche
suivante échoue, et est refusé sans origine ni vraie recherche.

## 3. Import UBIPHARM
Le grossiste a retiré « Etablissement » et « Qté UG » le 23/12 ; la lecture par position prenait le prix public pour une
quantité. Les colonnes sont lues par leur titre : UG lue dès qu'elle est présente, où qu'elle soit, 0 si elle manque.

## 4. Coupure pendant une opération
Vente, annulation, entrée en stock : tout ou rien, prouvé par coupure réelle de la base après les premières écritures.
Défauts trouvés et corrigés : ajustement, retour fournisseur et retour dépôt à moitié enregistrés puis rejoués ; retour
dépôt confirmé deux fois ; règlement de groupe annoncé « effectué » avec une facture non réglée (une procédure de
statistiques validait au milieu) ; règlement partiel perdu quand le reste du dossier est vide en base.

## 5. Tickets et mobile money
Le nombre de tickets mobile money s'applique aussi à une vente payée en partie en mobile. La carte bancaire ne compte pas.

## Contrôles
- Rapprochement : fichier = base = écran (import) ; base = écran (emplacements, groupes) ; règlement = dossiers =
  mouvements de caisse = transactions = statistiques.
- Cohérence : 6 000 fichiers UBIPHARM tirés au hasard, colonnes déplacées comprises.
- Bilan avant / après : stock, mouvements, caisse, répartition des emplacements.
- Codex : quatre relectures (`codex-plan-2312/`), chaque point reconfirmé ; ceux retenus sont corrigés avec leur test.

## Défauts anciens, non traités ici
Retour fournisseur validé vide si ses lignes sont illisibles ; retour dépôt pouvant rendre un stock négatif ; règlement
partiel d'une facture seule, règlement de carnet dépôt et transfert de réserve rejouables ; pas de garde « déjà réglé » sur
le règlement de groupe ; écart de 2 F entre ticket et dette d'une vente différée sur plaque.
