# Prestige : version finale 4 du 29/12/2026

- Fichier : `prestige-officine-2026-12-29-finale4.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `35a9d991db443020c443dfa6c6e6ff2f65049026d83a7c229de1a2531bf671fa`
- Code : branche `PRES-/retour-deux-volets-2812`, `ebfc7f557` : la version finale 3 plus les changements ci-dessous. Pas
  encore dans `integration/recette-2026-10-29`.
- C'est la version installée sur domain1 (base appaul) le 29/12.
- Remplace la version finale 3 du 28/12. Tout le contenu de sa notice reste valable.
- **La campagne complète n'a pas encore été passée sur cette version.** L'essayer sur un poste d'essai avant une officine.

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Aucun fichier à copier. Une migration, V9.2.1, passe seule au démarrage :
   - une colonne « boîtes prises en réserve » sur les lignes de retour, à 0 pour les anciens retours ;
   - un index, pour la vitesse ;
   - le motif « Retrait de lot », seulement s'il n'existe pas déjà.
3. Depuis une version plus ancienne que la finale 3, suivre aussi les notices précédentes.
4. Déployer le WAR. Prestige est coupé 2 à 4 minutes.
5. Sur chaque poste, vider le cache du navigateur (Ctrl + F5).

**Retour à la version finale 3** : possible, la colonne ajoutée ne la gêne pas. Mais elle ne connaît pas la part prise en
réserve : ne pas y annuler un retour qui a pris des boîtes en réserve, elles reviendraient au rayon.

## Retour fournisseur : nouvelle fenêtre à deux volets
- **Ouverture** : « Nouveau retour » ouvre une fenêtre au-dessus de la liste. L'icône de retour de l'état de contrôle des
  achats ouvre la même.
- **À gauche**, les produits du BL ; **à droite**, le retour en préparation. Un clic, ou un code suivi d'Entrée, ajoute le
  produit.
- **Rayon puis réserve** : pour 7 boîtes avec 5 au rayon et 4 en réserve, la fenêtre propose 5 + 2. La répartition se
  change à la main.
- **Lots et motifs** : plusieurs lignes possibles pour un même produit, avec un lot ou un motif différent.
- **Rien n'est écrit pendant la saisie** : fermer sans enregistrer ne laisse aucune trace.
- **Validation** : confirmation dans le bouton. Si le retour a changé entre-temps, elle est refusée et il faut le rouvrir.
- **Réponse PharmaML** : seules les quantités acceptées par le grossiste sortent du stock.
- **Annulation** : les boîtes prises en réserve y retournent. Elle est refusée depuis un autre emplacement.
- **PDF du retour** : il indique la part venant de la réserve.

## Corrections
- **Stock négatif après un retour** : deux lignes du même produit (4 + 3) avec 5 en stock passaient, et le stock tombait à
  -2. Le total du produit est maintenant contrôlé.
- **Modification d'un retour depuis le mobile** : le total des lignes d'un produit ne peut plus dépasser la quantité reçue.
- **Création d'un grossiste** : elle échouait sur les bases anciennes, comme appaul, qui rendent obligatoires des champs
  PharmaML absents de l'écran.
- **Messages du grossiste** : ils nomment les champs vides, rappellent la règle de la date butoir (15 ou plus) et disent
  quel champ la base refuse.
- **PDF du contrôle des achats** : un seul bloc par grossiste, avec ses bons dans l'ordre des dates et son sous-total.
  Avant, un grossiste revenait plusieurs fois.

## À savoir
- **Lots** : un retour peut encore prendre plus de boîtes que n'en contient le lot choisi. Le stock du produit reste juste,
  pas celui du lot. Défaut ancien, non corrigé.
- **Mobile** : une ligne de retour déjà acceptée par le grossiste peut encore être supprimée. Défaut ancien, non corrigé.
- **Vente au carnet** : écart possible de 1 à 2 F entre la proforma et la vente. Ancien, non corrigé.
- Le message « Veuillez renseignez les champs obligatoires » reste vague dans une douzaine d'autres écrans.

## Tests
- Retour fournisseur : les 20 tests d'écran liés aux retours passent, dont la fenêtre (43/43), ses protections (22/22) et le
  stock cumulé (6/6). Ils ont été passés sur providence et clementine, avant les corrections du grossiste et du PDF ; sur le
  paquet final, la fenêtre et ses protections ont été rejouées.
- Grossiste : 9/9 pour la création et les messages, 37/37 pour le menu. La règle d'appaul est imitée sur providence ; aucune
  création n'a été faite sur appaul même.
- Contrôle des achats : 21/21, nombre de bons et sous-totaux HT et TTC comparés à la base. Un autre test de cet écran garde
  un échec ancien sur la colonne « Détails » (15 sur 16).
- Tests unitaires : seuls ceux qui touchent à ces changements ont été passés, avec succès.
- Relecture par Codex : deux passes sur le retour fournisseur, deux sur le grossiste et le PDF.
