# Prestige : version finale 7 du 30/12/2026

- Fichier : `prestige-officine-2026-12-30-finale7.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `475262aac018a68f696f14c4c57012888fbfdd7a518b5e466ffabfb2a94e205d`
- Code : `integration/recette-2026-10-29`, commit `b3471879f`.
- Remplace la version finale 6. **Une seule différence : le bouton « Net » de la proforma.**
- C'est le fichier testé par la campagne 60, et celui qui est installé sur domain1 depuis le 30/12.

## Correction
- **Proforma, bouton « Net » sans produit** : le clic provoquait une erreur et rien ne s'affichait. Un message dit
  maintenant quoi faire, et le curseur se place dans le bon champ :
  - sans client : « Choisissez un client, puis ajoutez un produit pour afficher le net. » ;
  - avec un client mais sans produit : « Ajoutez un produit à la proforma pour afficher le net. »
- Avec au moins un produit, le bouton fonctionne comme avant. Aucun calcul n'est modifié.

## Installation
1. Sauvegarder la base et garder le WAR actuel.
2. Depuis la finale 6 : aucun fichier à copier, aucune migration de la base.
3. Depuis une version plus ancienne, suivre aussi les notices précédentes. Les migrations manquantes passent seules au
   démarrage.
4. Déployer le WAR. Prestige est coupé 3 à 6 minutes.
5. Sur chaque poste, vider le cache du navigateur (Ctrl + F5), sinon l'ancien écran de proforma peut rester affiché.

**Retour à la version finale 6** : redéployer son WAR. Rien à défaire dans la base.

## Tests
- **Campagne 60 : 171 tests d'écran, 160 réussis et 11 en échec**, 116 classes de tests unitaires au vert.
  - Aucun échec nouveau : les 11 étaient déjà dans la campagne 59, sur la finale 6.
  - « Le détail suit le code CIP », rejoué seul après la campagne : au vert (17 contrôles). Échec intermittent, cause non
    trouvée.
  - Les 10 autres n'ont pas été rejoués.
- **Bouton « Net »** : nouveau test d'écran, 21 contrôles sur 21. Il échouait sur l'ancien code.
- **Non vérifié par la campagne** : les quantités de la proforma avec une remise de 10 %. La base d'essai capitale n'a pas
  cette remise, et le test s'arrête avant de commencer.
- Relecture par Codex : avis favorable, aucune régression relevée.

## À savoir
Les points « À savoir » de la finale 6 restent valables, en particulier :
- l'import des mois repris n'a été essayé qu'avec des fichiers fabriqués : comparer les montants avec le document avant
  de confirmer ;
- les espèces du ticket Z et de la balance peuvent différer pour d'anciennes journées : vente assurance avec un produit
  coché « comptant », payée en deux modes, enregistrée par une version d'avant le 12/12. Les nouvelles ventes sont justes
  (corrigé le 12/12, commit `9727cb800`). La finale 6 disait à tort « non corrigé ». Les anciennes ventes ne sont pas
  rectifiées ;
- l'écran « Évaluation des Offres de Prix » renvoie une erreur (défaut ancien, non corrigé).
