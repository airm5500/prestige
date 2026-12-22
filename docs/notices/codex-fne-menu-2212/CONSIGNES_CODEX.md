# Contre-vérification : comptes FNE Production et Test (demande du 22/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base, ne lance aucun déploiement, n'appelle pas la FNE. N'ouvre pas `D:\CONF\LABOREX\CONF`.

## Demande
Menu « Paramètres FNE » (PARAMETRAGES) : deux comptes (réel et test), une bascule manuelle. Le mode Test reste actif jusqu'à ce que l'utilisateur revienne en Production ; jamais de retour automatique. Le mode vaut pour toute l'officine.

## Règles attendues
- Officine déjà configurée : rien ne change en Production, les réglages du fichier `dicisms.properties` restent la valeur par défaut.
- La clé n'apparaît ni dans le JavaScript, ni dans une réponse d'API, ni dans un journal, ni dans l'historique ; chiffrée en base.
- Le compte Test n'emprunte jamais un réglage de la Production.
- Pièces de test à part (`fne_piece_test`) : `t_facture` et `fne_invoice` ne bougent pas, la facture reste certifiable en Production.
- Un avoir suit le compte de sa facture. En Test, rien n'est annulé dans Prestige.
- Si le mode a changé depuis l'affichage de l'écran, rien n'est envoyé.

## Fichiers (changements non commités ou dernier commit de la branche)
`src/main/java/rest/service/fne/*`, `FneRessource`, `FneParametresRessource`, `FactureTiersPayantRessource`, `GroupeTierspayantRessource`, `V9.0.2__comptes_fne_production_test.sql`, `ws_rp_facture_tiers_payant.jsp`, `general/resources/js/mode-fne.js`, `general/app/view/fne/ParametresFne.js`, `EditFactureManager.js`, `groupeInvoices.js`, `facturegroupe.js`, `CompteFneCoherenceTest`, `src/test/e2e/fne/test-comptes-fne-2212.js`.

## Ce que j'attends
1. Tout chemin par lequel une pièce de test pourrait partir en Production, ou l'inverse.
2. Toute fuite possible de la clé.
3. Toute régression en Production : listes, certification, avoir, groupe, édition PDF, Excel, rattachement.
4. Transactions et concurrence : bascule pendant un envoi, échec après l'envoi, deux clics.
5. Ce que les tests ne prouvent pas.

Pour chaque point : fichier et ligne, introduit ou préexistant, gravité, et le test qui échouerait. Écris ta réponse complète en sortie.
