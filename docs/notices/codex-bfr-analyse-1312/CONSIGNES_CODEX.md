# Contre-vérification : onglet « Analyse » du menu BFR (13/12)

Tu ne modifies aucun fichier du dépôt. Ton retour est ton dernier message (il est enregistré dans
`docs/notices/codex-bfr-analyse-1312/RETOUR_CODEX.md`).
Branche : `PRES-/bfr-analyse-1312` (worktree `D:/projet/p3/bfr-analyse`). Le changement à relire : `git diff origin/integration/recette-2026-10-29`.

## La demande de l'utilisateur

« BFR : ajouter un onglet analyse pour expliquer de façon terre à terre ce que c'est le BFR, les valeurs utilisées pour le
calcul et les résultats obtenus, pour que le menu soit explicite. »

## Le changement

- `src/main/webapp/general/app/view/analyse/Bfr.js` :
  - premier onglet « Analyse » (`#bfrAnalyse`) ;
  - fonctions `analyseChiffres(o)` (chiffres) et `analyse(o)` (HTML), construites à partir de la même réponse
    `../api/v1/bfr` que la synthèse. Aucun changement côté serveur ;
  - le tabpanel prend la hauteur restante (`flex: 1`, `minHeight: 340`) au lieu de la hauteur de ses grilles.
- `src/test/e2e/analyse/test-bfr-1911.js` : section 3b. Elle couvre :
  - le rapprochement analyse = synthèse = base ;
  - la cohérence sur 5 000 cas tirés au hasard dans la page (graine 20261213) ;
  - l'ergonomie à 1280×600.

## À vérifier, en citant fichier:ligne

1. Exactitude de chaque phrase de l'explication par rapport au calcul réel (`BfrService`, `BfrRegles`,
   `ReglementFournisseurService.aRegler`, `ReglementServiceImpl.soldeDifferes`, `ProduitService.valorisationStock`,
   `AnalyseMargesService.caHt`). Par exemple : le stock est-il bien au prix d'achat de la fiche ? La limite « dettes
   depuis la date de départ » est-elle juste ? Les noms des écrans cités existent-ils dans les menus ?
2. Calculs de `analyseChiffres` :
   - créances, BFR, CA HT par jour, parts en % (somme 100), couverture, sens du résultat ;
   - cas limites : différés négatifs, avance nulle ou négative, CA HT nul ou négatif, détail vide, organisme sans nom ;
   - un chiffre de l'analyse peut-il différer de la synthèse ?
3. Échappement HTML : noms d'organismes et de grossistes, dates. Aucun « NaN », « undefined » ni « Infinity ».
4. Régressions : synthèse, trois grilles de détail, Actualiser, message d'erreur, droit `P_SM_BFR`, carte et route du
   tableau de bord. Le passage du tabpanel à `flex: 1` change-t-il l'affichage des grilles à 1280×600, 1366×768 et
   1920×1080 ?
5. Le test : vérifie-t-il vraiment ce qu'il dit ? Repère-t-il un faux succès possible, par exemple un `montant()` qui
   lit mal un nombre négatif ?
6. Règles du projet : aucune fenêtre surgissante, aucun menu nouveau (rien à déclarer dans `correctifs-affichage.js`),
   aucune tuile à bord coloré.

## Test à rejouer toi-même (après la fin de la session principale)

Poste local, **domain9** (http://localhost:16090/prestige, base `capitale`, WAR de la branche déployé).

Verrou :
- attendre l'absence de `D:/projet/p3/verrou-tests-ecran` et de `D:/projet/p3/verrou-tests-ecran-domain9` ;
- créer `D:/projet/p3/verrou-tests-ecran-domain9`, avec un fichier `qui` ;
- le retirer à la fin, même en cas d'échec.

Variables :

```
NODE_PATH=D:\outils-e2e\node_modules PLAYWRIGHT_BROWSERS_PATH=D:\pw-browsers DB_TEST=capitale E2E_BASE_LIBRE=1
BASE=http://localhost:16090/prestige E2E_DOMAINE=domain9
SERVER_LOG=D:/payara5/payara5/glassfish/domains/domain9/logs/server.log
```

Commande : `node src/test/e2e/analyse/test-bfr-1911.js`.

La précondition « différés non nuls » échoue déjà avant ce changement : la base `capitale` n'a aucun différé. Dis si
tu juges ce cas suffisamment couvert par les 5 000 cas tirés au hasard.

## Format du retour

Pour chaque point :
- confirmé, suspecté ou faux positif ;
- fichier:ligne ;
- gravité ;
- défaut préexistant ou introduit ;
- test qui le prouverait.

Termine par le résultat du test rejoué.
