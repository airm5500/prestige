# Prestige : installation du lot 15 (25/12/2026)

**État : installable. Campagne 51 du 26/12 sur la base plaque : 129 tests d'écran ou d'API sur environ 1 300, aucun nouvel
échec par rapport à la campagne 50 ; 3 873 tests unitaires sans échec. Si la version finale du 26/12 est livrée, l'installer
à la place : elle contient ce lot.**

- WAR : `prestige-officine-2026-12-25-lot15.war`
- sha256 : `959bb994ac8acc0849927dce450a34c312cdc78f76652a4d60b32223a74e4e36`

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
3. Déployer le WAR. Les migrations V9.0.8 et V9.0.9 passent toutes seules au démarrage.

## Droits
- Le menu est donné aux rôles qui ont déjà la gestion des entrées de BL, et au rôle du compte admin.
- La reprise par le grossiste demande aussi le droit de valider un retour fournisseur.

## Refus voulus
- Supprimer un BL déjà entré en stock, ou une facture de régularisation depuis la liste des BL.
- Un retour avec avoir sur des boîtes jamais facturées : passer par la reprise.
- Annuler une facture dont les boîtes sont sur un retour.
