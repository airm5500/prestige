# Prestige : version finale 8 du 31/12/2026

- Fichier : `prestige-officine-2026-12-31-finale8.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `3e7bfceeaca610595055ea86c75d7e0cb1daf3aa76712a7f7632ae51ad00141e`
- Code : `integration/recette-2026-10-29`, commit `2c7a03ad5`.
- Remplace la version finale 7. C'est la version installée sur domain1 depuis le 31/12.
- **Installable en pharmacie** : la campagne complète 64, faite sur ce fichier exact, n'a montré aucun nouveau défaut (voir
  « Tests »).

## Nouveautés

### Stock et achats
- **Rattrapage d'unités gratuites** (nouveau menu, GESTION DU STOCK) : pour les UG oubliées à l'entrée en stock.
  - Choisir le BL, saisir les UG par produit, puis dire si les boîtes entrent au stock ou si elles y sont déjà comptées
    (inventaire, ajustement).
  - Le stock, la quantité UG et le prix moyen sont mis à jour. L'historique dit qui l'a fait et permet d'annuler.
- **BL avec un retour fournisseur** : son annulation complète est refusée quand un retour est validé ou en attente. Avant,
  les boîtes sortaient deux fois du stock. L'icône est pâle et la raison s'affiche.
- **Annulation complète d'un BL** : ses UG sont aussi retirées de la quantité UG du produit.
- **État de réappro** : une ligne par produit et des caractères plus petits, donc moins de pages.
  - Classement au choix, par emplacement ou par ordre alphabétique.
  - Emplacement en première colonne, case « Pointage » après le stock, colonne « À ranger » retirée.

### Ventes
- **Ventes terminées, aperçu du ticket** : deux boutons de plus sous le ticket.
  - « PDF » ouvre le ticket en PDF, identique à l'aperçu.
  - « Envoyer » l'envoie en PDF par WhatsApp au numéro de la vente. Sans numéro, on le saisit et il est enregistré.
  - Un client qui a répondu STOP ne reçoit rien.
- **Vente dépôt, caisse fermée** : la question d'ouverture de la caisse ne revient plus en boucle, la vente se valide.

### Autres
- **Emplacements/Dépôts** : écran refait, avec recherche.
- **Support, « Me contacter »** : la liste affiche le vrai résultat de l'envoi. Si l'envoi est coupé, le message dit
  comment le rétablir.
- **WhatsApp, STOP** : le numéro est aussi reconnu dans le téléphone de la fiche client, même saisi avec des parenthèses.

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Déployer le WAR. Prestige est coupé 3 à 6 minutes. La migration V9.2.3 passe seule au démarrage : elle crée la table
   des rattrapages d'UG, le menu et son droit.
3. Depuis une version plus ancienne que la finale 7, suivre aussi les notices précédentes.
4. **État de réappro** : si `rp_entree_stock_2.jrxml` existe dans le dossier `REPORTS` du serveur, le mettre de côté, sinon
   l'ancienne présentation reste. S'il n'y est pas, rien à faire.
5. Sur chaque poste, vider le cache du navigateur (Ctrl + F5), puis se reconnecter.

## Réglages à vérifier
- **Droit « Rattrapage d'unités gratuites »** : donné aux rôles qui ont l'ajustement du stock et à celui du compte admin.
  Le retirer ou l'ajouter dans la gestion des rôles.
- **Mail du support** : si le paramètre `SUPPORT_EMAIL` vaut `AUCUN`, rien ne part. Le vider pour utiliser l'adresse de
  `dicisms.properties`, ou y saisir l'adresse du support.
- **WhatsApp** : le bouton « Envoyer » demande un compte WhatsApp actif et connecté. La nuit, le message attend 8 h.

## Retour à la version finale 7
Redéployer son WAR. La table et le menu ajoutés restent en base, mais l'écran de rattrapage n'existe pas dans la
finale 7. Les rattrapages déjà faits gardent leur effet sur le stock.

## Tests
- **Campagne 63 (31/12)**, juste avant la dernière correction : 179 tests, 167 réussis et 12 en échec ; 120 classes de tests
  unitaires au vert.
  - 10 échecs étaient déjà dans la campagne précédente.
  - Un ralentissement passager (articles semblables) : rejoué seul, 20/20.
  - Un vrai défaut : le nom de l'officine sur deux lignes dans le ticket en PDF. Corrigé, puis 25/25 sur deux bases.
- **Campagne 64 (31/12)**, sur ce fichier exact : 179 tests, 167 réussis et 12 en échec ; 120 classes de tests unitaires au
  vert.
  - 10 échecs étaient déjà dans la campagne 63.
  - 2 échecs nouveaux, réussis une fois rejoués seuls sur la même version : changement de compte pendant une vente (13/13)
    et fichiers d'exportation du grossiste (34/34).
- Relecture par Codex : aucun défaut dans les dernières corrections, avis « fusionnable ».

## À savoir
- **Espèces du ticket Z et de la balance** : d'anciennes journées, d'avant le 12/12, peuvent encore différer. Le script
  `outils/officine/rectifier-especes-wave-ticket-z.sql` les rattrape ; mode d'emploi dans
  `docs/notices/RATTRAPAGE_ESPECES_WAVE_TICKET_Z.md`.
- Les BL déjà annulés après un retour fournisseur ne sont pas corrigés : seules les nouvelles annulations sont bloquées.
- La fusion d'articles n'est pas dans cette version : elle est prévue pour une version suivante.
- L'écran « Évaluation des Offres de Prix » renvoie une erreur (défaut ancien, non corrigé).
- Les autres points « À savoir » des finales 6 et 7 restent valables.
