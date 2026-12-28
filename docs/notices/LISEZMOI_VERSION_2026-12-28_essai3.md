# Prestige : 3e version d'essai du 28/12/2026

**État : version d'essai. Pas encore fusionnée dans integration, pas de campagne complète sur
cette version : ne pas installer en production.**

- Fichier : `prestige-officine-2026-12-28-essai3.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `94f35eebfab1afeb81a0eb52b65cd47b7b7e51110b4f7f33baa926e60a52854f`
- Remplace : `essai2.war`, qui contient les défauts corrigés ci-dessous, et `essai.war`. Le contenu de la première
  version est décrit dans `LISEZMOI_VERSION_2026-12-28.md`.
- Code : branche `PRES-/retours-essai-2812`, `02c2913e9` (le commit suivant ne touche que les tests).
- **Absent** : le nouveau site Tedis, encore dans une branche séparée. La connexion à l'extranet Tedis échoue donc.

## Corrigé depuis essai2
- Tâche « BL TVA incohérente » : « Fait » renvoyait toujours une erreur et la tâche restait ouverte. Elle se ferme, garde
  la raison et l'auteur, et laisse une ligne au journal.
- Vente avec deux opérateurs mobile money : les cases des 4 caractères étaient trop étroites pour être lues.
- Onglet « Constats » : titres « Transmis le » et « Retourné » coupés.
- Fenêtre « Sous seuil, à décider » : la dernière ligne du message était coupée.

## Nouveautés

### BL importés : TVA du fichier
- « Créer BL » calcule la TVA avec les **taux du fichier du grossiste**, plus avec ceux des fiches.
- **Quand on confirme la création du BL**, les fiches dont le taux est différent prennent celui du fichier. Rien ne
  change à l'import ni à l'entrée en stock.
- Un taux corrigé à la main dans la commande passe avant celui du fichier.
- Ne changent rien : les unités gratuites, un taux illisible ou inconnu, des taux contradictoires pour un même produit.
- **Une commande importée avec une version plus ancienne n'a pas gardé les taux du fichier : il faut la supprimer et la
  réimporter.**
- Les lignes du fichier non rattachées à un produit ne comptent pas dans la TVA : les traiter d'abord par la
  réconciliation.

### Produit au détail
- Quand une boîte change de code CIP, son détail suit : nouveau code de la boîte suivi de « D ».
- Le détail suit aussi la TVA de la boîte s'il avait le même taux qu'elle.

### Fenêtre « Sous seuil, à décider »
- « Remettre en suggestion » crée une **nouvelle suggestion par grossiste**, au statut « Manuelle », avec le commentaire
  « Sous seuil, à décider du … ». L'automatique n'est plus mélangée. Le pied de la fenêtre donne la référence de chacune.
- Une vente n'ajoute pas ces produits une seconde fois dans l'automatique pendant 15 jours.
- La case de l'en-tête coche **toutes les pages** ; filtre par **raison** ; en-têtes alignés ; message au-dessus des
  boutons.
- Libellé plus clair pour un produit à 0 : « En rupture, hors suggestion : à ajouter à la main ».

### Ticket Z
- Aperçu PDF : **deux caissiers par ligne**, sur toute la largeur. Chaque total est en face de son montant.

### Vente
- Ticket monnaie et 4 derniers caractères du mobile money affichés ensemble sans se gêner. Le bandeau du ticket monnaie
  rappelle qu'il ne sert qu'en espèces.
- « Nouvelle vente » quitte l'en-tête : bulle à gauche de l'accueil.
- Bulle d'accès rapide un peu plus haute, qui grossit au survol.

### Ventes terminées : réimpressions
- Nombre affiché sur le bouton, filtre par utilisateur, PDF et Excel.
- Alerte « tickets réimprimés du jour » au tableau de bord.
- Visible avec le privilège `P_CONTROLE_DUPLICATAS`, déjà donné aux profils administrateur et pharmacien.

### Achats
- **Saisir une rupture** : une fenêtre où l'on choisit d'abord le grossiste. S'il a déjà une liste, on la continue ou on
  en crée une. Bouton « Imprimer » sur chaque ligne.
- **Livré non facturé, onglet « Constats »** : quantité retournée par produit, « Tout retourné », filtre en attente ou
  envoyé. Trace seulement : ni stock ni montant.
- **TVA incohérente** : bouton dans l'état de contrôle des achats, alerte au tableau de bord et tâche.

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Aucun fichier à copier depuis la version du 27/12 ou la première version d'essai du 28/12. Depuis une version plus
   ancienne : suivre aussi les notices précédentes.
3. Déployer le WAR. Les migrations passent toutes seules au démarrage : V9.1.8 et V9.1.9, plus V9.1.3 à V9.1.6 si la
   première version d'essai n'était pas installée.
4. Dans le navigateur, vider le cache (Ctrl + F5).

## À essayer en premier
1. Réimporter un BL, traiter les lignes non reconnues, ouvrir « Créer BL » et comparer la TVA au PDF du grossiste.
2. Remettre des produits depuis « Sous seuil, à décider », puis ouvrir la nouvelle suggestion.
3. Ticket Z, bouton « Aperçu ».
4. Une vente en mobile money avec un ticket monnaie disponible.

## Tests, au 28/12 à 4 h 52
| Contrôle | Résultat |
|---|---|
| Tests écrits pour ces nouveautés, sur les anciennes versions | échouent, comme attendu |
| TVA du fichier importé, création en lot comprise | 27 sur 27 |
| Création des BL en lot ; import de BL en masse | 25 sur 25 ; 86 sur 86 |
| Ruptures saisies, constats de retour, TVA incohérente | tous bons |
| Sous seuil, à décider | 24 sur 24 et 36 sur 36 |
| Vente avec un ou deux opérateurs mobile money | 16 sur 16 |
| Ticket monnaie : création ; utilisation | 44 sur 44 ; 40 sur 40 |
| PDF du ticket Z | 21 sur 21 |
| Autres tests d'écran de la série (détail, imports, tableau de bord, bulles) | tous bons |
| Tests unitaires | 4 007 lancés, 15 sautés ; 2 erreurs dans un ancien test, complété puis repassé seul sans échec |
| Relectures par Codex | 8, points réels corrigés |
| Campagne complète | **à faire** sur le résultat fusionné ; la campagne 54 portait sur la version précédente |

Certains tests ont été joués sur la version précédente, dont seuls diffèrent les points de « Corrigé depuis essai2 ».

## Limites connues
- Le code mobile money n'est pas demandé pour la clôture d'une vente dépôt, ni pour le règlement d'un différé ou d'une
  facture.
- Les détails déjà décalés de leur boîte avant cette version ne sont pas repris.
- Sur un écran de 600 points de haut, une vente en mobile money demande de faire défiler pour atteindre « Terminer ».
