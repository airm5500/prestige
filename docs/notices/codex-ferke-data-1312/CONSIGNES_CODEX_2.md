# Contre-vérification par Codex (2) : Pilotage, compteurs sur les seuls produits actifs (13/12)

Lecture seule. Ne modifier aucun fichier, ne lancer aucun test d'écran ni build. Diff : `git diff HEAD` (changements non
commités du worktree `PRES-/ferke-data-2ef7cb`).

Décision de l'utilisateur (13/12) : dans le Pilotage, ruptures, sous le seuil, sans seuil, stock négatif et stock
dormant ne comptent que les produits ACTIFS (`t_famille.str_STATUT = 'enable'`), comme la valeur du stock.

Modifié : `PilotageSql.etatStock` (ruptures, négatifs, sous le seuil, sans seuil, nouveau `lignesActives`),
`PilotageSql.stockDormant`, `PilotageSql.anomaliesReferentiel` (sans seuil seulement), `PilotageService` (pourcentage
des ruptures sur `lignesActives`, listes `produitsStock` filtrées), tests `pilotage/test-chiffres-menus-1312.js`
(section 3) et `retours/test-pilotage-stock-qualite.js` (base attendue alignée).

Demandé : 1. régression, oubli (autre écran ou export qui montre les mêmes compteurs et compte encore les désactivés :
tableau de bord, KPI, alertes de l'onglet À suivre, PDF / Excel du Pilotage, agrégats mensuels) ; 2. cohérence tuile =
liste ; 3. les tests vérifient-ils vraiment la règle (cas manquants) ; 4. pour chaque point : fichier et ligne,
gravité, introduit ou préexistant, test qui le prouverait. Répondre en français.
