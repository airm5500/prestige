# Annulation d'un règlement de facture : analyse propre, avant Codex (22/12/2026)

## Position
Contre-passation : le règlement d'origine reste intact, une écriture inverse datée du jour s'ajoute, liée à lui.
Unité annulable : un règlement d'une facture, en entier. Un règlement de groupe s'annule facture par facture ou en totalité.
Une partie seulement, un mauvais montant, une mauvaise facture : annuler puis refaire, dans la même opération, prérempli.

## Constaté
- Aucune annulation n'existe pour les tiers payants, les carnets et les différés. Elle existe pour les fournisseurs.
- Deux messages demandent pourtant « Annulez d'abord le règlement » : GroupeTierspayantRessource:500, FneServiceImpl:513.
- Un règlement écrit : dossier, détails par bon, règlement, facture (payé, restant, statut), lignes de facture, bon
  (reste, statut), plafonds et quotas, mouvement de caisse, transaction de caisse, mvttransaction, cumul mensuel, journal.
- Aucune recette (t_recettes), aucun bordereau (table vide) : « bordereau » n'est que le libellé de nature.
- La caisse porte la date du jour, même si la date du règlement est antérieure.
- L'attendu de la caisse vient de t_mvt_caisse (utilisateur + heure de création), balance et ticket Z de mvttransaction.

## Où est l'argent (espèces seulement)
A. Jamais entré, caisse d'origine encore ouverte : l'attendu de cette caisse-là baisse.
B. Jamais entré, caisse d'origine clôturée : aucun tiroir du jour n'est touché ; régularisation hors tiroir, qui explique
   le manquant constaté à la clôture.
C. Rendu aujourd'hui : sortie de la caisse ouverte de celui qui rend, reçu signé.
D. Reste en caisse mais mal affecté : annuler et refaire, moins puis plus, solde nul.

## Règles
- On rend exactement ce que ce règlement avait écrit, bon par bon ; l'ordre d'annulation est donc libre.
- Bon rétabli à « facturé », jamais à « non facturé » : sinon il serait facturé deux fois.
- Plafonds et quotas : la baisse au règlement est conditionnelle et non tracée ; tracer pour les nouveaux, ne pas toucher
  pour les anciens et le dire.
- Refus : déjà annulé, écriture d'annulation, sans détail, facture en avoir, litige clos sur un bon, caisse fermée si des
  espèces sortent, erreur de mode seul (sujet 3).
- Droits : demander / valider, distincts de régler. Espèces : celui qui a encaissé ne valide pas, sauf titulaire, signalé.
- Écriture inverse du même type (3) en négatif : un écran oublié affiche quand même un total juste.
- Contrôles d'existence à passer au net : factureManagement:1000, FneServiceImpl:508, LitigeServiceImpl:156 et 202,
  SalesServiceImpl:732 et 845.

## Périmètre
Même règle pour différés et carnets (mêmes tables) ; fournisseurs : garder l'existant, y ajouter droit, motif, trace.
