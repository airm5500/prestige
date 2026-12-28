# Prestige : version finale 3 du 28/12/2026

- Fichier : `prestige-officine-2026-12-28-finale3.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `48ec851530e26ac563eaab21dcf3769b32ff37435e725157846aade2bcb5107d`
- Code : branche `PRES-/retours-proforma-2812`, `d16744594` : la version finale 2 plus les corrections ci-dessous. Pas encore dans
  `integration/recette-2026-10-29`.
- Remplace la version finale 2 du 28/12. Tout le contenu de sa notice reste valable.

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Aucun fichier à copier et aucune nouvelle migration depuis la version finale ou finale 2 du 28/12. Depuis une version
   plus ancienne, suivre aussi les notices précédentes.
3. Déployer le WAR.
4. Sur chaque poste, vider le cache du navigateur (Ctrl + F5).

## Corrections

### Rapport d'activité
- **Crédits accordés** : le dernier jour de la période était oublié ; une seule journée affichait 0.
- **Vente à deux organismes** : chacun reçoit sa part. Avant, tout allait à un seul. Le total général ne change pas.
- **PDF des crédits** : une vente à deux organismes et un client à deux organismes comptent une seule fois dans le total.
- **Total comptant** : il compte tous les encaissements (espèces, mobile money, carte, chèque...). Comptant + crédit =
  montant net, et les deux parts font 100 %. Même changement sur l'impression et sur le mobile.
- **Nouvelle recherche** : elle repart de la première page. Avant, une liste courte pouvait s'afficher vide.

### Tâches en attente
- Liste par pages de 50, sans gel. Au-delà de 2 000 tâches, les plus anciennes ne sont plus cachées.
- « Vider les tâches » porte sur toutes les pages ; le tri aussi.

### Stock, suggestions et commandes
- **MAJ rapides de la réserve** : valider un grand panier ne fige plus l'écran.
- **Suggestions** : un produit désactivé ou sans stock reste visible, avec un repère. Avant, il disparaissait de la liste.
- **Suppression d'une suggestion** : elle est retentée si la base est occupée, au lieu de finir en erreur.
- **Inventaire** : une impression dont le modèle du poste est périmé utilise celui de l'application. 12 modèles qui
  manquaient dans le WAR y sont ajoutés.

- **Suggestion de réserve à deux postes** : supprimée ailleurs pendant son traitement, elle est refusée avec un message.
  L'écran annonçait parfois un traitement réussi de 0 ligne. Le stock n'était pas touché.

### Retour fournisseur
- **Produits introuvables** : la liste des produits du BL s'affiche. La recherche prenait 5,4 s sur une grosse base et
  l'écran abandonnait à 1,8 s.
- **Deux BL du même numéro** : seuls les produits du BL choisi sont proposés.
- **Anciens BL sans commande** : ils n'apparaissent plus et ne vident plus la liste. Aucun retour n'est possible dessus.

### Proforma
- **Net à payer** toujours affiché à côté du total et de la remise.
- **Carnet** : la remise suit chaque ajout et chaque changement de quantité.
- **Ligne retirée** : l'imprimé porte la nouvelle remise, plus l'ancienne.
- **Modification refusée ou panne** : un message s'affiche et la quantité revient à celle enregistrée.

### État de contrôle des achats
- **Bouton « Récents d'abord » / « Anciens d'abord »** : ordre des dates de la liste, du PDF et de l'Excel. À l'ouverture,
  l'ordre reste celui d'avant (récents d'abord).

### Vente et serveur
- Quitter la vente pendant une recherche de client lente ne provoque plus d'erreur.
- Prestige n'ouvre plus une connexion vide à MariaDB toutes les 5 secondes : le journal de la base ne se remplit plus.

## À savoir
- Dans le rapport d'activité, si les retours d'une journée dépassent presque les ventes, les pourcentages peuvent sortir
  de 0 à 100 %. Les montants restent justes.
- Après une coupure de la base, Prestige peut mettre 2 secondes au lieu d'1 à s'en apercevoir, une fois par coupure.

## Tests
- Tests unitaires : 4 058 réussis sur 4 059. L'échec signalait une police absente de deux modèles d'inventaire ; corrigé,
  puis ce test et ceux des impressions repassés avec succès.
- Tests d'écran de cette version : retour fournisseur 12/12, contrôle des achats 19/19, proforma 33/33, suggestion à deux
  postes 38/38 et 34/34, tâches, rapport d'activité, MAJ rapides et retours voisins au vert.
- Relecture par Codex en deux passes ; chaque point retenu est corrigé et couvert par un test.
- La campagne complète n'a pas été relancée sur cette version : elle le sera avant l'entrée dans `integration`.
