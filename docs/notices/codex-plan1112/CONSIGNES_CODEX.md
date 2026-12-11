# Contre-vérification Codex (11/12) : plan du 11/12, points 1 et 3

Tu relis et tu **rejoues les tests**, sans modifier ni le code ni le dépôt : aucun commit, aucune écriture de fichier
du dépôt sauf ta réponse. Ne lis pas `D:\CONF`, aucune colonne nominative (clients, ayants droit, ordonnances), aucun
secret dans ta réponse. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Branche `PRES-/plan11122026-1f12f9`, sur `161bbc760` : `git log --oneline 161bbc760..HEAD`, `git diff 161bbc760..HEAD`.

## Point 3 : Classification ABC, libellé « Si appliqué »
Ancien libellé « Si appliqué : N montent, N descendent ». Nouveau : « Si appliqué aux fiches : ↑ N en classe
supérieure, ↓ N en classe inférieure », infobulle avec les quatre nombres (montent, descendent, inchangés, nouveaux).
Le résumé passe à la ligne au lieu de recouvrir « Créer suggestion » et « Créer inventaire » (1280 et 1366 px).
Fichier : `src/main/webapp/general/app/view/Report/abc/AbcManager.js`. Calcul serveur inchangé
(`EvolutionAbc.siApplique`, `AbcAnalysisServiceImpl.marquerSiApplique`).

## Point 1 : onglet « Tableau de bord du chargé de commande » (Commandes en cours)
Même composant que le tableau de bord de l'accueil (`TableauBord.js`, étendu par `TableauBordCommande.js`), droit
`P_CEC_TDB_COMMANDE` (migration `V8.5.3`), routes `v1/tableau-bord-commande` (`TableauBordCommandeRessource.java`),
lectures ajoutées à `TableauBordServiceImpl` (`grossistesPeriode`, `achatsParUtilisateur`) et
`SousSeuilADeciderService.retiresDeLaSuggestion`. Le tableau de bord de l'accueil ne doit pas changer.

## Tests à rejouer (un seul test d'écran à la fois)
Domaine **domain8** (HTTP 15090, base `laborex_audit`, copie locale), déjà déployé avec cette branche. Avant chaque
test d'écran, prends le verrou `mkdir D:/projet/p3/verrou-tests-ecran-domain8` (s'il existe, attends) et retire-le
(`rmdir`) dès la fin du test, même en échec. N'utilise aucun autre domaine (domain3 et domain11 interdits).

```
export BASE=http://localhost:15090/prestige DB_TEST=laborex_audit E2E_BASE_LIBRE=1 PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain8 NODE_PATH='D:\outils-e2e\node_modules' PLAYWRIGHT_BROWSERS_PATH='D:\pw-browsers' E2E_CAPTURES=0
node src/test/e2e/commande/test-tableau-bord-commande-1112.js      # attendu 61/61
node src/test/e2e/reappro/test-libelle-si-applique-1112.js        # attendu 31/31
node src/test/e2e/reappro/test-evolution-classe-abc-0812.js        # non-régression du point 3
```
Unitaires (JDK 11, `JAVA_HOME=/c/Program Files/AdoptOpenJDK/jdk-11.0.9.101-hotspot`) :
`mvn -o -q test -Dtest='TableauBordCommandeCoherenceTest,*Abc*Test' -DfailIfNoTests=false`, puis
`git checkout --` des fichiers reformatés par Maven (`ProduitRessource.java`, `EtatControlBon.java`).

Après les tests d'écran, vérifie en base qu'il ne reste rien : `t_suggestion_ligne_retiree` sans `lg_ID` `ZZE2E%`,
privilège `P_CEC_TDB_COMMANDE` toujours donné aux mêmes rôles, préférence `tableau-bord` de l'utilisateur d'essai
inchangée.

## Questions (fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)
1. Point 1, chiffres : achats par utilisateur (mode saisie et mode date du BL), grossistes du mois et de la quinzaine,
   saisie et délai des BL, retirés sous le seuil, contrôle des suggestions, BL à contrôler : chacun égal à l'écran
   d'origine (accueil « Voir plus », Analyse des équipes, Suggestions, État de contrôle) ? Bornes de dates, BL non
   clôturés, BL d'avoir, utilisateur supprimé, emplacement.
2. Point 1, droits : chaque route refuse sans le droit (401 / 403) ; rien d'autre n'est exposé (ventes, caisse,
   données nominatives).
3. Point 1, non-régression de l'accueil : refactor de `TableauBord.js` (tuilesDef, cartesDef, clePreference, routeCarte,
   segmentEcran, REGLAGES_ALERTES) ; préférences de l'accueil séparées de celles du nouvel onglet.
4. Point 3 : libellé et infobulle justes (sens monter / descendre, produits sans classe), ergonomie aux trois tailles.
5. `CLAUDE.md` : pas de fenêtre surgissante, pas de tuile à bord coloré, menu déclaré dans `correctifs-affichage.js`,
   pas de nouvelle JSP.
6. Les tests prouvent-ils ce qu'ils annoncent ?

Retour : résultats des tests rejoués, puis liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
