# Relecture en lecture seule : cautions (point 1) et récap TVA (point 8), plan du 24/12

Ne modifie rien, ne te connecte à aucune base, n'ouvre pas `D:\CONF\LABOREX\CONF`. Relis `git diff lot12` (modifications non encore validées, fichiers nouveaux compris).

## Règles voulues
1. Caution carnet « déductible » (fonctionnement d'avant) ou « informative » (les ventes n'y touchent pas).
   Mouvement de caisse à l'ajout, à l'ajustement et à la suppression dans les deux cas. Type modifiable tant que
   `conso` = 0, contrôlé par le serveur. Versement d'un autre type refusé avant la caisse. Champ absent (mobile) :
   comportement d'avant. Vente informative = vente sans caution. Vente en attente calculée avant le changement : refus
   de clôture sans écriture, puis recalcul. Filtre appliqué à la liste, au total et au PDF.
2. Récap TVA d'une année : mois = calcul de l'onglet TVA (`BalanceService.statistiqueTva`), exonéré = taux 0, taxable =
   autres taux, déductible = TVA des bons entrés en stock (`is_Closed`) au mois de leur date de livraison, à payer =
   exigible − déductible (négatif affiché). Deux présentations des mêmes chiffres : « État annuel » et « Par taux ».
   Le total de l'année est la somme des mois. Impression de la présentation affichée.

## À chercher
Régression sur les ventes carnet, les cautions existantes, le mobile ; concurrence (clôture et changement de type) ;
écriture partielle avant un refus ; lecteurs de `TPreenregistrement.caution` ou `TTiersPayant.getCaution` oubliés ;
erreurs de l'écran ExtJS ; montants faux ; tests qui ne prouvent rien.

## Réponse
Liste numérotée : fichier:ligne, gravité, scénario concret, préexistant ou introduit. Dis « rien » si rien.
