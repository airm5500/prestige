# Prestige : version du 27/12/2026

**État : installable. La campagne 53 ne laisse aucun nouvel échec inexpliqué.**

- Fichier : `prestige-officine-2026-12-27.war`, dans `D:\projet\p3\wars-session-principale\`.
- sha256 : `1ec134ef2cbcb9d880b4ba1ca3d0e26c25a584bc8f166315d804f33f7c83cf97`
- Code : `f56563d12` dans `integration/recette-2026-10-29`, plan du 27/12 (premier plan). La « suite du plan » n'y est pas.

## Tests
- Tests unitaires : 3 925, aucun échec.
- Campagne 53 (base plaque) : 138 fichiers de tests sur environ 1 300 existants, 124 réussis, 14 en échec. 12 échouaient
  déjà à la campagne 52, sur les mêmes contrôles.
- Les 2 autres passent une fois rejoués seuls : prévente interrompue 19/19 (mémoire du poste épuisée pendant la campagne),
  activité à quatre postes 9/9 (le test n'avait presque plus d'articles à vendre ; son choix a été élargi).

## Ce qui change
1. **Export CSV des suggestions** : aucune ligne perdue. Codes CIP et EAN placés selon leur longueur à la réconciliation
   Ubipharm.
2. **Ventes avec avoir** : mention sur le ticket, nombre de tickets réglable, ticket de validation, avoir jamais négatif.
3. **Inventaire** : écarts par emplacement, Excel sur une page de large, réserve créée, commentaires imprimables.
4. **Suggestion** : consommation du mois en cours et des trois mois précédents dans la bulle.
5. **Ruptures** : produits à cocher et à suggérer depuis le tableau de bord, manquants saisis à la main chez un
   grossiste, durée en jours ou en mois, seuil pris en compte ou non.

## Installation (hors des heures de vente)
1. Sauvegarder la base et garder le WAR actuel.
2. Depuis la version du 26/12 : aucun fichier à copier. Depuis une version plus ancienne : suivre aussi les notices
   précédentes.
3. Déployer le WAR. Les migrations V9.1.1 et V9.1.2 passent toutes seules au démarrage.
4. Dans le navigateur, vider le cache (Ctrl + F5).

## À vérifier après l'installation
- Le code 8234795 d'un export de suggestion, sur le site du grossiste.
- Les avoirs négatifs déjà en base ne sont pas corrigés tout seuls : script `outils/officine/corriger-avoirs-negatifs.sql`,
  à lancer seulement après l'avoir relu.
