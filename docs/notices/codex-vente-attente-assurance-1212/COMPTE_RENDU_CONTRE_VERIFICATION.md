# Contre-vérification Codex — branche `PRES-/vente-attente-assurance-1212` (12/12)

Codex a relu la branche en lecture seule : consignes dans `CONSIGNES_CODEX.md`, retour dans `RETOUR_CODEX.md`.
J'ai reconfirmé chaque point dans le code, à l'endroit cité. Seul un point prouvé par un test qui échoue a été corrigé.

Tous les tests d'écran ont été joués seuls, un par un, sous le verrou de domain10. Ce domaine pointe sur la base
**providence** depuis 16:45. Avant, sur laborex_v1_db, les nettoyages des tests lancés en parallèle sur d'autres
domaines (`ventesDuTest()` de `audits/commun.js`) supprimaient les ventes d'essai, ce qui produisait de faux échecs.

## Points corrigés (prouvés par un test qui échoue)

| # | Avis de Codex | Reconfirmation | Test, avant → après | Correction |
|---|---|---|---|---|
| 1 | **Élevé, introduit.** La clôture assurance mobile + mobile n'a pas le contrôle des deux parts appliqué au comptant. | Confirmé. Le comptant (VenteCtr ~3522) exige deux parts > 0 dont la somme est égale au net ; l'assurance (~9216) ne contrôle rien. L'écran complète lui-même la seconde part : une somme différente du net ne se saisit pas, mais une **part Wave à 0** passe. | `test-assurance-deux-reglements-1212.js`, cas E (part Wave 0, Orange = net). Avant : vente close avec un règlement Wave à 0 (`is_Closed\|2\|1`). Après : clôture refusée par le message « somme des deux modes », rien n'est écrit. | `VenteCtr.js`, clôture assurance : même règle qu'au comptant. Si la part secondaire est à 0 et la part principale égale au net, retour à un seul mode. |
| 2 | **Moyen, préexistant, rendu accessible.** La vente comptant liée garde le mode principal même quand elle reçoit l'autre mode. | Confirmé. `LigneComptant.parametresVenteComptant` copie `typeRegleId` sans regarder les règlements répartis. Le défaut existait déjà en **espèces + Wave** avec une ligne cochée « C » : le test de cohérence échoue sur ce cas avec l'ancien code. | (a) `LigneComptantTest.modeDuMouvementPrisParmiLesReglementsDeChaqueVente`, avant : attendu 7, obtenu 10. (b) `LigneComptantCoherenceTest.leModeDuMouvementDeChaqueVenteEstParmiSesReglements` (tirages à graine fixe ; modes espèces / Orange / Wave ; parts au hasard ; différé), avant : échec. (c) Écran, cas F (ligne « C » à 2275, Wave 500 + Orange 3165), avant : vente liée avec règlement `7:2275` mais mouvement `10:2275`. Après : les trois passent, mouvement `7:2275`. | `LigneComptant.modeParmi` : le mouvement de chaque vente prend le mode principal s'il figure parmi ses règlements payés, sinon le premier de ceux-ci ; sans règlement payé (différé), le mode reste inchangé. |
| 3 | Test des pages : le contrôle final accepte l'absence de PUT. | Confirmé. | `test-comptant-pages-1212.js`, B4 : un PUT refusé par le serveur est désormais exigé. 32/32. | Test seul. |

## Points reconfirmés, non corrigés (« suspectés » : aucun test ne les prouve)

| Avis de Codex | Reconfirmation |
|---|---|
| Cochage paginé : un total périmé (0 ou 1, ou égal à la page) peut refuser sans PUT. | Fenêtre de course pendant un rechargement, préexistante. Le nouveau code prend le maximum entre le total et les lignes chargées, ce qui réduit le cas. Non reproduit. |
| Deux PUT simultanés sur les deux dernières lignes assurance. | Aucun verrou commun, c'est exact. La clôture assurance refuse pourtant un panier entièrement coché (garde ~3729), donc rien de faux ne peut être enregistré. Préexistant. |
| Prévente : filtres de la liste (statut, propriétaire sans `str_SHOW_VENTE`, date, nature, lignes) et course sur le verrou de rappel. | Lecture exacte. Les scénarios rejoués (prévente reprise par un autre compte puis remise en attente ; trois rappels successifs par la fenêtre ; rappel avec une autre vente ouverte) passent tous : 58/58 et 82/82. Défaut non reproduit, aucune correction. |
| Ticket : parts recherchées par montant seul. | `ticketPorte` vérifie le libellé et le montant sur la même ligne pour chaque mode. Les parts sont retrouvées par montant sur le ticket, puis comparées à la base. Risque faible, laissé tel quel. |
| Prévente, variante admin : identité comparée à elle-même ; pas de rappel concurrent. | Amélioration possible des tests, sans défaut produit. À reprendre si le point 1 réapparaît en production. |

## Série finale (WAR p4, providence, un test à la fois)

| Test | Résultat |
|---|---|
| test-assurance-deux-reglements-1212 (A espèces + Wave, B Wave + Orange, E part à 0, F ligne « C » + deux mobiles, C carnet, D comptant deux mobiles) | 33/33 |
| test-comptant-pages-1212 | 32/32 |
| test-vente-attente-rappels-1212 | 82/82 |
| test-prevente-reprise-attente-1212 | 58/58 |
| test-bilan-ligne-comptant | 23/23 |
| test-rapprochement-ligne-comptant | 21/21 |
| test-non-regression-cloture | 11/11 |
| test-attente-reprise | 9/9 |
| test-paiement-mixte-1911 | 13/13 |
| test-paiement-mixte-ligne-0312 | 27/27 |
| test-modes-sans-defilement-3011 | 12/12 |
| Unitaires LigneComptant*, PartsParMode, MonnaieVenteLiee | 26/26 |
