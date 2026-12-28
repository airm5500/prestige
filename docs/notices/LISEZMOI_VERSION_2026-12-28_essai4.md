# Prestige : 4e version d'essai du 28/12/2026

**État : version d'essai. Pas encore fusionnée dans integration, pas de campagne complète sur
cette version : ne pas installer en production.**

- Fichier : `prestige-officine-2026-12-28-essai4.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `716472c4f1ae0c0bcc55ea850497e55090d400e619ede42dcbfc9e328c11cdb4`
- Remplace : `essai3.war`. Tout son contenu y est ; il est décrit dans `LISEZMOI_VERSION_2026-12-28_essai3.md`.
- Code : branche `PRES-/retours-essai-2812`, `b27ad4071`.
- **Absent** : le nouveau site Tedis, encore dans une branche séparée.

## Nouveautés depuis essai3

### État de réapprovisionnement après l'entrée en stock
- Nouvelle présentation : **feuille de rangement par emplacement**, avec une case à cocher et la quantité à ranger en
  gros. Les produits sans emplacement sont à la fin.
- Elle s'ouvre après l'entrée en stock (« Oui » à l'impression) et par l'imprimante de la ligne dans « Etat de contrôle
  Achats ».
- Stock avant et après : ceux du mouvement réel de l'entrée.
- Corrigé : quand deux grossistes avaient un bon du **même numéro**, l'impression depuis « Etat de contrôle Achats »
  tombait en erreur.

### Impressions plus rapides
- Les anciennes impressions ne reconstruisent plus leur modèle à chaque clic.

### Ventes terminées
- Le repère « ⇄ réf » des ventes scindées était coupé par la colonne. Il s'affiche sous la référence.

### Sous seuil, à décider
- Le nombre de jours pendant lesquels une vente ne remet pas le produit dans l'automatique se règle dans les paramètres :
  `KEY_SOUS_SEUIL_JOURS`, 15 par défaut, de 0 à 365. À 0, il peut être remis tout de suite.

### État de stock
- Bouton « Masquer le stock » / « Afficher le stock » : vaut pour l'écran et pour « Imprimer ».
- Les exports CSV et Excel contiennent toujours le stock.

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Aucun fichier à copier.
3. Déployer le WAR. La migration V9.2.0 (le paramètre des jours) passe toute seule au démarrage.
4. Dans le navigateur, vider le cache (Ctrl + F5).

## Tests
| Contrôle | Résultat |
|---|---|
| État de réappro par le bouton d'« Etat de contrôle Achats » | 8 sur 8 ; 4 échecs sur l'ancienne version |
| Feuille comparée à la base et à l'ancien état (66 et 296 lignes) | 17 sur 17 |
| Entrée en stock complète, impression comprise | 36 sur 36 |
| Écrans voisins (contrôle des achats, étiquettes, entrée en lot, réserve) | 73 sur 73 |
| Ventes scindées ; sous seuil ; stock masqué | 15 sur 15 ; 27 sur 27 ; 12 sur 12 |
| Tests unitaires, suite entière | 4 015 lancés, aucun échec, 15 sautés |
| Relectures par Codex | 3 |
| Campagne complète | **à faire** sur le résultat fusionné |
