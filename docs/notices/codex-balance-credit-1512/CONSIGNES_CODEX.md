# Contre-vérification : balance vente caisse, ligne CRÉDIT du tableau du haut (retour du 15/12)

Lecture seule : ne modifie aucun fichier, aucune base. Réponds en français.

## Demande de l'utilisateur
Sur la balance vente caisse, la tuile « CRÉDIT » affichait 50 177 (part des organismes) et la ligne « CRÉDIT » du
tableau du haut 56 225 (net des ventes à crédit, part client comprise). L'utilisateur : « le crédit c'est le crédit,
ça prête à confusion, ici on affiche juste la part crédit c'est tout », puis « corrige aussi l'écran ».

## Ce qui a été fait (branche PRES-/balance-ligne-credit-1512, comparer à origin/integration/recette-2026-10-29)
- `src/main/java/rest/service/impl/EditionBalance.java` : section 1 du PDF, la ligne VO devient « CRÉDIT » (brut = net
  = montantTp, remise 0, espèces 0, mobile 0) et une ligne « Part client des ventes à crédit » (brut − tp, remise,
  net − tp, espèces, mobile), absente quand tout est nul. Le TOTAL n'est pas modifié.
- `src/main/webapp/general/app/view/caisseManager/balance/BalanceSaleCash.js` : `lignesTableau` fait la même
  séparation pour le tableau du haut de l'écran (15 colonnes) ; gabarit : `nv`, libellé `VO_CLIENT`.
- `src/main/webapp/general/app/controller/BalanceVenteCtr.js` : le panneau reçoit `lignesTableau(...)`.
- Tests : `BalanceCreditCaisseCoherenceTest.tableauDuHautCreditEgalPartDesOrganismes`,
  `src/test/e2e/balance/test-balance-credit-tp-total-caisse-1012.js` (contrôles « tableau du haut »).

## À vérifier, point par point
1. Calculs : pour chaque colonne, COMPTANT + CRÉDIT + part client = TOTAL ? Cas des annulations (montantTp négatif ou
   supérieur au net), des remises, d'une ligne VO absente, de montantTp absent de la réponse.
2. Pourcentages de l'écran : arrondis, somme à 100, cas d'un chiffre d'affaires nul.
3. Autres consommateurs de `EditionBalance.lignes` ou des lignes du panneau (export Excel, autres éditions, balance
   dépôt, carnet, ancienne grille) : un effet de bord ? une régression ?
4. Cohérence écran / PDF / bloc « Clients et ventes » / tuile CRÉDIT.
5. Ergonomie : libellés, cellules vides ou à zéro, ligne secondaire.
6. Les tests prouvent-ils vraiment la demande ? Qu'est-ce qui manque ?
7. Règles du projet (CLAUDE.md) : pas de fenêtre surgissante, pas de nouvelle JSP, aucun secret.

Si tu peux, lance : `mvn -o -q -Dtest=BalanceCreditCaisseCoherenceTest,VentilationBalanceTest test` (JDK 11).
Rends un avis : « bon pour intégration » ou « à corriger », avec pour chaque point le fichier et la ligne.

## Deuxième passe (15/12) : les parts font 100
Depuis ta première relecture : `BalanceServiceImpl.pourcentages` (crédit = complément à 100 quand les deux montants
sont positifs, zéro si total nul), `VentilationBalance.complement` (parts des ventes et du chiffre d'affaires à une
décimale), `BalanceSaleCash.js` `lignesTableau` (valeur absolue du chiffre d'affaires, part des organismes bornée à
celle de la ligne). Le panier moyen de la ligne CRÉDIT reste volontairement celui de la vente entière.
Vérifie seulement ces trois points : cas où la somme ne ferait pas 100, part négative ou supérieure à 100 par
complément, régression pour un autre consommateur de `pourcentage`. Avis : « bon pour intégration » ou « à corriger ».
