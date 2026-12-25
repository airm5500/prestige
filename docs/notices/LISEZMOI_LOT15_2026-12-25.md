# Prestige : installation du lot 15 (25/12/2026)

**État : NE PAS INSTALLER. La relecture a trouvé des défauts dans l'annulation et l'ordre d'arrivée des factures. Ils sont
corrigés sur la branche `PRES-/livre-non-facture-2512` (V9.0.9), à fusionner sur accord puis à passer en campagne.**

## Ce qui change : livré non facturé
1. Sur un BL ouvert, la colonne « NON FACT. » indique les boîtes livrées mais absentes de la facture. Le montant du BL
   baisse aussitôt ; les boîtes entrent en stock et peuvent être vendues.
2. Nouveau menu « Livré non facturé » (Gestion des commandes) : liste à régulariser par grossiste.
3. Facture reçue : numéro, date, quantité et prix. Montant et TVA comptent au mois de la facture. Si le prix diffère,
   la ligne et la valeur du stock restant sont corrigées, pas les ventes déjà faites.
4. Reprise par le grossiste : seules les boîtes encore en stock repartent, le reste demeure à facturer.
5. Une facture saisie par erreur s'annule depuis le même menu.

## Ordre d'installation
1. Sauvegarder la base et garder le WAR actuel.
2. Depuis le lot 14 : aucun fichier à copier. Depuis une version plus ancienne : suivre aussi les notices des lots 13 et 14.
3. Déployer le WAR. La migration V9.0.8 passe toute seule au démarrage.

## Droits
- Le menu est donné aux rôles qui ont déjà la gestion des entrées de BL, et au rôle du compte admin.
- La reprise par le grossiste demande aussi le droit de valider un retour fournisseur.

## Refus voulus
- Supprimer un BL déjà entré en stock, ou une facture de régularisation depuis la liste des BL.
- Un retour avec avoir sur des boîtes jamais facturées : passer par la reprise.
- Annuler une facture dont les boîtes sont sur un retour.
