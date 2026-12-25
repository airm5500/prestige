# Contre-vérification : « Créer une facture » ne facture que ce qui est coché et affiché (24/12)

Tu ne modifies aucun fichier du dépôt, tu ne déploies rien, tu ne touches ni à domain1, ni à domain3, ni à domain7, ni à une base autre que `capitale` (copie locale). N'ouvre pas `D:\CONF\LABOREX\CONF`. N'affiche aucun nom de client, d'ayant droit, d'ordonnance ou d'organisme.

## Changement
Branche `PRES-/facture-selection-2412`, modifications non commitées par-dessus d9dff4b8d : `git diff d9dff4b8d` et les fichiers non suivis (`git status`). Le tout est déployé sur domain9 (http://localhost:16090/prestige).
- « Sélection massive » : des exclusions gardées après avoir décoché « Tous » facturaient les organismes non cochés ;
- « Tous sélectionner » par bons et par groupes ignorait la recherche ;
- période, type ou mode changé sans relancer la liste : la facture suit maintenant la liste affichée (`filtresAffiches`) ;
- bons à 00:00:00 (listés, non facturés) et après 23:59:00 (facturés, non listés) ;
- cases cochées puis décochées avant « Tous », aller-retour de mode ; erreur JavaScript à la première case cochée.

## Ce que j'attends
1. Relecture : régression, cas oublié, écart entre la liste et la facture (filtres de `findAllBons`, `getGoupBons`, `bonFacturable`, `generateInvoices`), numéro de facture groupée changé, autres appelants des méthodes changées, limite de taille d'une demande, anciennes JSP.
2. `afterRequest` du proxy ExtJS : appelé dans tous les cas (échec, pagination, deux chargements en vol) ?
3. Les tests prouvent-ils ce qu'ils disent (vrai écran, nettoyage limité à leurs données, bilan) ?
4. Rejoue toi-même, l'un après l'autre. LE VERROU DU DOMAINE 9 EST DÉJÀ TENU POUR TOI pendant toute ta session : ne passe pas par `avec-verrou.sh`, lance directement, en PowerShell, après avoir posé `NODE_PATH=D:\outils-e2e\node_modules`, `PLAYWRIGHT_BROWSERS_PATH=D:\pw-browsers`, `DB_TEST=capitale`, `E2E_BASE_LIBRE=1`, `BASE=http://localhost:16090/prestige`, `E2E_DOMAINE=domain9`, `E2E_CAPTURES=0` :
   - `node src/test/e2e/facturation/test-facture-selection-2412.js` (environ 4 min)
   - `node src/test/e2e/facturation/test-facture-recherche-2412.js`
   - `node src/test/e2e/facturation/test-creer-facture-boutons-1911.js` et `test-creer-facture-disposition.js`
   Si tu ne peux pas en lancer un, dis-le et pourquoi, sans contourner ton bac à sable.

Pour chaque point : fichier et ligne, préexistant ou introduit, gravité, et le test qui échouerait. Écris ta réponse complète en sortie, en français.
