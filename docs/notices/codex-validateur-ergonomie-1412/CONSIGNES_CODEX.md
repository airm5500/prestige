# Contre-vérification : balayage d'ergonomie et campagne rapide du validateur (14/12)

Tu ne modifies aucun fichier du dépôt. Seul fichier à écrire : `docs/notices/codex-validateur-ergonomie-1412/RETOUR_CODEX.md`.
Branche : `PRES-/validateur-ergonomie-1412` (worktree `D:/projet/p3/prestige/.claude/worktrees/validateur-ergonomie-1412-afc8dd`).
Le changement à relire : `git diff 7fe0dc961..HEAD` (tests et outils du validateur seulement, aucun code de l'application).

## Contexte

Le 14/12, l'utilisateur a signalé quatre défauts d'écran que la campagne du validateur (86 tests, 3 h 30) n'avait pas
vus : bouton imprimer caché par la barre de défilement (Retours fournisseurs), icônes rognées (Emplacements), défilement
horizontal (Ajustement), tableau de bord commande en bande étroite au premier affichage. Le validateur tournait sous
Chromium sans fenêtre, qui ne dessine pas les barres de défilement ; les officines travaillent sous Firefox (Windows 11,
barres superposées).

## Ce qui a été fait

1. `src/test/e2e/validateur/test-balayage-ergonomie.js` : parcours de toutes les entrées de l'arbre de navigation par
   le vrai menu, sous Firefox, à 1280x600 et 1366x768 ; contrôles : boutons et icônes d'action de la première ligne
   entiers et désignés par `elementFromPoint` (aussi souris sur la grille, barre superposée déduite : 12 px),
   défilement horizontal (page, zone, panneaux, barres d'outils), premier affichage (écran collé à 95 %, autre écran :
   pas plus petit que sa zone en coupant son contenu, pas moins de 120 px), erreurs JavaScript et 500. Écritures
   interceptées ; compte d'essai `ZZE2E-ERGO` (profil chargé de commande) créé puis retiré.
2. `catalogue.js` : module `ergonomie` ; liste `RAPIDE` des tests critiques de la campagne rapide, chacun avec la raison
   tirée de l'historique.
3. `lancer-validateur.js` : `MODE=rapide` (tests Java, liste RAPIDE, balayage) ; `MODE=complet` par défaut ; sortie
   `docs/validateur/<date>-rapide` ; mode et durée réelle dans `resultats.json`.
4. `rapports.js` : bandeau du mode en tête du tableau de bord et du cahier ; modules sans test en mode rapide en gris
   (« non joué en mode rapide »), jamais verts ; liste des tests rapides avec leur raison.

## À vérifier, en citant fichier:ligne

1. Le balayage peut-il passer à côté d'un bouton caché ou rogné (bouton dans un menu de débordement, écran flottant,
   fenêtre, onglet non actif, grille à colonnes verrouillées, icône dessinée par un `renderer` hors `.x-action-col-*`) ?
   Faux positifs probables (barre superposée de 12 px, bouton volontairement hors de vue dans une zone qui défile) ?
2. Interception des écritures : un écran peut-il écrire en base malgré la règle reprise de `recette-ecrans.js`
   (GET qui écrit, URL hors du motif) ? L'élargissement de la période (`elargirPeriode`) ne fait-il que lire ?
3. Le compte `ZZE2E-ERGO` est-il toujours retiré (exception, interruption) ; reste-t-il une trace (t_event_log,
   sessions, préférences, autre table) ?
4. Les quatre défauts du 14/12 sont-ils reconnus pour la bonne raison (`CONNUS_1412`, fonction `reconnu`), et non par
   coïncidence d'un autre défaut du même écran ?
5. Campagne rapide : un mode rapide peut-il produire un tableau de bord « vert » qui ressemble à une campagne complète
   (décision, couleur des modules, reprise `REPRISE=1` d'une campagne de l'autre mode) ? Le choix des tests RAPIDE
   est-il cohérent avec l'historique (`D:/projet/p3/*/docs/validateur/*/resultats.json`, `constats.json`,
   `D:/projet/p3/validateur-fusion-1112-*.log`) ; manque-t-il un test qui a attrapé un vrai défaut d'argent, de stock
   ou de caisse ?
6. `jugement.js` lit-il correctement la sortie du balayage (lignes PASS / FAIL, bilan `n/m`) ?

## Tests à rejouer toi-même

Lecture seule : ne lance AUCUN navigateur ni test d'écran (le poste n'en supporte qu'un, et le domaine est tenu par la
session). Rejoue ce qui ne demande pas de serveur : `node src/test/e2e/validateur/test-jugement.js`,
`node --check` des fichiers modifiés, et appuie-toi sur les résultats déposés :
`docs/validateur/ergonomie-1412/` (balayage sur le WAR 7fe0dc961 : 4/4 défauts du 14/12 ; puis les mêmes écrans avec
les correctifs des branches `PRES-/retours-1412-tableau-bord` et `PRES-/retours-1412-ecrans` servis en sources locales :
ils passent). La campagne rapide a été jouée en entier : résultats dans `docs/validateur/2026-12-14-rapide/`
(`resultats.json`, `TABLEAU_DE_BORD.html`, `CAHIER_RECETTE.md`), journal `D:/projet/p3/validateur-rapide-1412.log`.
Ne lance pas Maven (il reformate des fichiers du worktree).
Pour chaque point : confirmé, infirmé ou incertain, avec la preuve.
