# Prestige : version finale du 26/12/2026

**État : installable. La campagne 52 ne montre aucun nouvel échec.**

- Fichier : `prestige-officine-2026-12-26-finale.war` (build du 26/12/2026 à 1 h 30), dans
  `D:\projet\p3\wars-session-principale\`.
- sha256 : `a13e47cc2298f860dcf6ec368d12c13001518355d4a2ec5890e0e9dd75487d49`
- Code : `6debaf1c7`, dans `integration/recette-2026-10-29`.

## Tests
- Tests unitaires : 3 907, aucun échec, 15 ignorés.
- Campagne 52 (base plaque) : 129 tests sur environ 1 300 existants, 117 réussis, 12 en échec. Les 12 échouaient déjà à la
  campagne 51, sur les mêmes contrôles.
- TVA des bons 56/56, prix de référence du mobile 18/18, annulation du livré non facturé 23/23.

Cette version contient le lot 15 (livré non facturé, voir `LISEZMOI_LOT15_2026-12-25.md`) et les trois points ci-dessous.

## Ce qui change
1. **TVA des bons de livraison.** À la création et à la modification d'un bon, Prestige calcule la TVA d'après ses
   produits (quantité facturée × prix d'achat × taux de la fiche). Si la TVA saisie s'en écarte de plus de 100 F + 10 %,
   il faut la corriger ou écrire pourquoi on la garde (5 à 150 caractères). Tout le monde peut la garder, avec une raison.
2. **Récap TVA.** Un bouton « Bons à vérifier » liste les bons douteux de l'année, exportables en Excel. Aucun bon n'est
   corrigé tout seul. L'impression reprend les chiffres affichés, sans les recalculer.
3. **Heure du serveur.** L'écart avec l'heure d'Internet était pris à l'envers : l'heure réelle proposée était fausse.
4. **Mobile, prix de référence.** L'aperçu refuse les mêmes cas que l'enregistrement ; la répartition est renvoyée après
   un passage en premier ; un net non calculé est signalé.

## Ordre d'installation (hors des heures de vente)
1. Terminer ou annuler toute « régularisation à date passée » en cours : son délai de 24 h se décalerait une fois.
2. Sauvegarder la base et garder le WAR actuel.
3. Depuis le lot 14 ou 15 : aucun fichier à copier. Depuis une version plus ancienne : suivre aussi les notices des lots
   13 et 14.
4. Déployer le WAR. Les migrations V9.0.8, V9.0.9 et V9.1.0 passent toutes seules au démarrage.

## À savoir
- Le taux utilisé est celui de la fiche article aujourd'hui. Un bon listé est à comparer à sa facture papier ; si le taux
  de la fiche est faux, c'est la fiche qu'il faut corriger.
- Les bons créés depuis le mobile ou par lot ne posent pas la question ; ceux qui sont douteux apparaissent dans la liste.
- Le paramètre `KEY_CONTROLE_TVA_BL` à 0 désactive le contrôle et la liste.
- Après une remise à l'heure du serveur, la mesure affichée peut rester l'ancienne pendant 4 minutes.
- Cas non traité : un même produit sur deux lignes d'une commande PharmaML à deux prix d'achat différents. Aucun
  cas dans les 59 087 commandes des cinq bases vérifiées.
