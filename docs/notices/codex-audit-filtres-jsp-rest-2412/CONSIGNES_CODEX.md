# Contre-vérification : filtres passés des anciennes JSP au REST (24/12)

Tu ne modifies aucun fichier du dépôt, tu ne déploies rien, tu ne touches ni à domain1 ni à domain7, ni à une base autre que `capitale` (copie locale). N'ouvre pas `D:\CONF\LABOREX\CONF`. N'affiche aucun nom de client, d'ayant droit ou d'ordonnance.

## Changement
Commit e8babea2d, branche `PRES-/audit-filtres-jsp-rest-2412` (base e322fde4e) : `git diff e322fde4e e8babea2d`. Dix-sept filtres ou recherches perdus en passant des JSP au REST : commandes en cours, suggestions, liste des BL, détail d'un BL, périmés saisis, tiers payants, bons par organisme, liste de caisse (et export), gestion de caisse (et PDF), fonds de caisse, ventes aux dépôts, proforma, produits (« Tous »), réserve, pilotage (« Tous »), évaluation des ventes (« Suggérer »), créer une facture (recherche ignorée à la génération).

## Ce que j'attends
1. Relecture : régression, requête refusée (paramètres numérotés avec trou, alias, jointure implicite qui écarte des lignes), lenteur (EXISTS, OR), total différent de la liste, export ou PDF différent de l'écran, autres appelants des méthodes changées (mobile compris).
2. Les corrections rendent-elles la règle de l'ancienne page (`git log`, `src/main/webapp/webservices/**/ws_*.jsp`, `src/main/java/bll`) ? Un cas oublié parmi : filtres vides, chacun seul, combinés, « ALL » ?
3. Les tests prouvent-ils ce qu'ils disent (vrai écran, nettoyage limité à leurs données, bilan) ?
4. Rejoue toi-même, l'un après l'autre (le script prend le verrou du domaine 9) :
   - `bash "C:/Users/AIRMAN/AppData/Local/Temp/claude/s/252016005432/scratchpad/jouer.sh" filtres/test-filtres-commandes-2412.js filtres/test-filtres-perimes-tp-bons-2412.js filtres/test-filtres-caisse-2412.js filtres/test-filtres-ventes-depot-devis-2412.js filtres/test-filtres-articles-2412.js facturation/test-facture-recherche-2412.js`
   - tests Java : `FiltresJspRestCoherenceTest`, `PeriodeSaisieCoherenceTest`, `FactureParNomTest` (si ton bac à sable le permet, sans écrire dans `target`).
   Si tu ne peux pas en lancer un, dis-le et pourquoi.

Pour chaque point : fichier et ligne, préexistant ou introduit, gravité, et le test qui échouerait. Écris ta réponse complète en sortie, en français.
