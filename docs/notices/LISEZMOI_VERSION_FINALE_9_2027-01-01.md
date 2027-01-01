# Prestige : version finale 9 du 01/01/2027

- Fichier : `prestige-officine-2027-01-01-finale9.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `8b6d8d0f93d41c707dcc5f2d116442e7f64f7db4969153a783ba560cadbc4c2d`
- Code : commit `5dfe6f0df`, fusionné le 01/01/2027 dans `integration/recette-2026-10-29` (`8e5ad8b6a`).
- Remplace la version finale 8, dont elle garde tout le contenu.
- Campagne complète 66 sur la base capitale : 190 lancements de tests, 179 verts, 11 en échec, aucun défaut nouveau.

## Nouveautés

### Stock : fusion de produits (nouveau menu, GESTION DU STOCK)
- Pour deux fiches du même produit : une fiche en double est absorbée par l'autre.
  - Choisir la fiche à garder et la fiche en double, lire l'aperçu chiffré, puis cliquer deux fois sur « Fusionner ».
  - Le stock, la réserve, les lots et les codes passent sur la fiche gardée. La fiche absorbée est désactivée, jamais
    supprimée, et garde son historique.
  - Aussi par la fiche article, menu « … », « Fusionner avec… ».
  - Une fusion peut être annulée depuis son historique.
- La fusion est refusée, avec la raison, quand une opération est en cours sur les fiches (inventaire, vente, commande, BL,
  retour, ajustement), quand un stock est négatif ou pour une boîte vendue au détail.

### Factures
- **Droit « Autorisation génération de facture »** : sans lui, le bouton « Créer » n'apparaît pas dans Factures, Factures
  provisoires et Gestion carnet dépôt, et le serveur refuse la création.
- **Survol de la liste des factures** : l'utilisateur, la date et l'heure de génération s'ajoutent à chaque bulle.
- Le montant net et le nombre de bons sont en gras.

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Déployer le WAR. Prestige est coupé 3 à 6 minutes. Les migrations V9.2.4 et V9.2.5 passent seules au démarrage.
3. Depuis une version plus ancienne que la finale 8, suivre aussi les notices précédentes.
4. Sur chaque poste, vider le cache du navigateur (Ctrl + F5), puis se reconnecter.

## Réglages à vérifier, dans la gestion des rôles
- **« Autorisation génération de facture »** : donné aux rôles qui ont un des trois menus de facturation et au rôle du
  compte admin. Le retirer à ceux qui ne doivent pas facturer.
- **« Fusionner des produits »** : donné aux rôles qui peuvent désactiver un article et au rôle du compte admin.
- **« Autorisation entrée en stock »** (droit déjà existant) : il affiche le bouton « ENTREE EN STOCK ». Il est donné à
  tous les rôles sur les bases vérifiées ; le retirer à ceux qui ne doivent pas valider une entrée.
- Un droit donné ou retiré prend effet à la connexion suivante de l'utilisateur.

## Retour à la version finale 8
Redéployer son WAR. Les ajouts restent en base sans effet. Les fusions déjà faites restent faites : la finale 8 n'a pas
d'écran pour les annuler.

## Tests
- Campagne 66, du 31/12 à 22 h 13 au 01/01 à 1 h 31 : 124 classes de tests unitaires sur 124 au vert, et 190 lancements
  de tests d'écran, de cohérence et de bilan, dont 179 au vert. Elle ne rejoue pas tous les tests du dépôt (environ 1 300).
- 9 échecs étaient déjà dans les campagnes 64 et 65, avant ces nouveautés.
- 2 tests étaient verts dans la campagne 65 :
  - rattrapage des unités gratuites, 66/67 : il tournait à minuit. Rejoué seul : 67/67.
  - analyse des périmés, 16/17 : le test attend que son produit de 2026 sorte de « Année N-1 », or N-1 est 2026 depuis le
    1er janvier. L'écran affiche la bonne période. Le test est à corriger, pas l'écran.
- Un échec déjà connu (reprise de l'historique) compte une vérification de plus : la courbe du tableau de bord montre les
  trois dernières années, donc 2024 n'y est plus en 2027.
- Droit de facture : 51 vérifications sur 51. Fusion de produits : 8 tests, tous verts.
- Version commune essayée aussi sur la base appaul : 202 vérifications, aucune en échec.

## À savoir
- Les anciennes factures n'ont un auteur que si le journal en a gardé la trace. Les autres affichent la date et l'heure,
  avec « utilisateur non enregistré à l'époque ».
- L'auteur d'une facture provisoire n'est pas enregistré.
- Les points « À savoir » de la finale 8 restent valables, sauf celui sur la fusion d'articles, qui est dans cette version.
