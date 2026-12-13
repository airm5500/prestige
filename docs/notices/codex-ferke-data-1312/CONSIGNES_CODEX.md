# Contre-vérification par Codex : ferke, mise en place de la réserve, export des emplacements, chiffres des menus (13/12)

Branche `PRES-/ferke-data-2ef7cb` (worktree `D:\projet\p3\prestige\.claude\worktrees\ferke-data-2ef7cb`), partie de
`origin/integration/recette-2026-10-29`. Diff à relire : `git diff origin/integration/recette-2026-10-29...HEAD`.

**Règles** : ne modifier aucun fichier du dépôt, ne rien committer. Rendre l'avis dans la réponse finale (Claude Code
l'écrit dans `RETOUR_CODEX.md`). Ne pas ouvrir `D:\CONF\LABOREX\CONF`. Ne lire aucune colonne nominative (clients,
ayants droit, ordonnances). Tests d'écran **uniquement** sur domain4 (`http://localhost:11090/prestige`, base
`clementine`, copie d'officine ; le verrou `D:\projet\p3\verrou-tests-ecran-domain4` est tenu par la session, ne pas le
toucher) ; un seul test d'écran à la fois ; ne toucher à aucun autre domaine Payara ni à aucune autre base ; ne pas
redéployer ni redémarrer domain4.

## Ce qui a été fait

1. **Mise en place de la réserve** (fiches « R… » / « RV … » qui portent la réserve d'un produit) :
   - migration `V8.5.7__mise_en_place_reserve.sql` ; règles pures `MiseEnPlaceReserve.java` ; EJB
     `MiseEnPlaceDocuments.java` (import CSV/Excel, correspondance avec le principal, désactivation, rapport) ;
     `ReserveServiceImpl.miseEnPlace` / `miseEnPlaceLot` / `annulerLigneMiseEnPlace` ; `MajRapideDocuments.java`
     (type MAJ / MISE_EN_PLACE) ; ressource `MiseEnPlaceReserveRessource.java` ; écran `MiseEnPlaceGrid.js` et
     `MajRapidesPanel.js`.
   - Règle validée par l'utilisateur : le stock de la fiche R est **ajouté** à la réserve du principal (rayon du
     principal inchangé), la fiche R passe à 0 par un ajustement ; rapport ; puis désactivation des fiches R (stock 0).
2. **Export des produits d'un emplacement** (CSV / Excel) : `ZoneGeographiqueService/Impl/Ressource`,
   `ZoneGeographiqueManager.js`, icône `.act-csv` dans `vente-theme.css`.
3. **Chiffres des menus** :
   - tableau de bord, produits dormants (`TableauBordServiceImpl.dormants`) : seule une vente clôturée non annulée
     compte ;
   - Pilotage, tuile « En stock sans prix » (`PilotageSql`, `PilotageService`) : un article sans aucun des deux prix
     compte une fois (avant : somme des deux compteurs).

## Ce qui est demandé

1. Relire le diff : régression, cas oublié, erreur de calcul, risque sur les données (stock en double, mouvement
   manquant ou en trop, annulation incomplète, transaction partielle, concurrence entre deux utilisateurs, fichier
   piégé : séparateur, guillemets, CIP avec tabulation, colonnes manquantes, fichier énorme).
   Points à regarder : `annulerLigneMiseEnPlace` (réactivation de la fiche R avant le verrou de stock) ; exclusion des
   lignes de mise en place du chemin MAJ habituel ; désactivation (`ProduitService.desactiverProduitDesactive`) ;
   droits des nouvelles routes REST ; requêtes natives (colonnes de même nom, tinyint lus en booléen).
2. Rejouer **vous-même** les tests (JDK 11 : `C:/Program Files/AdoptOpenJDK/jdk-11.0.9.101-hotspot`) :
   - unitaires : `mvn -o -q test -Dtest='MiseEnPlaceReserveCoherenceTest,MajRapide*Test,Pilotage*Test,TableauBord*Test'`
     (puis `git checkout -- src/main/java/rest/ProduitRessource.java src/main/java/rest/service/dto/EtatControlBon.java`,
     reformatés par le build) ;
   - écran, l'un après l'autre, avec `BASE=http://localhost:11090/prestige DB_TEST=clementine E2E_BASE_LIBRE=1
     PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain4 NODE_PATH=D:\outils-e2e\node_modules
     PLAYWRIGHT_BROWSERS_PATH=D:\pw-browsers` :
     `node src/test/e2e/stock/test-reserve-mise-en-place-1312.js` (clics réels : import, ✓, combo du principal, ✕,
     validation, bilan stock / mouvements / ajustements, rapport, désactivation, annulation, ergonomie 1280×600,
     1366×768, 1920×1080) ; `node src/test/e2e/stock/test-export-produits-emplacement-1312.js` ;
     `node src/test/e2e/pilotage/test-chiffres-menus-1312.js` ; non-régression
     `node src/test/e2e/stock/test-reserve-maj-rapide-0812.js`.
   - Dire si les tests vérifient vraiment ce qu'ils annoncent (rapprochement écran = base = fichier, bilan exact,
     cohérence sur des cas variés) et ce qui manque.
3. Pour chaque point : fichier et ligne, gravité, défaut introduit par la branche ou préexistant, et comment le
   prouver (test qui échouerait).
