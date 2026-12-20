# Écran de vente désorganisé (19/12) : reconfirmation des relectures Codex

Branche `PRES-/vente-mise-en-page-bloquee-1912`.
Test : `src/test/e2e/vente/test-vente-entete-desorganisee-1912.js`, 26/26 sur domain7 (build du 19/12 16:31).

## Première relecture (codex.log)

| Point | Avis Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1.1 | Fausse alerte après défilement (maximum initialisé à 0) | Confirmé, introduit | Cas 1 (défilement à la molette, bandeau à −92 px) : échouait (WARN puis ERROR sur un écran sain) | Mesure relative au bandeau |
| 1.2 | Compteurs partagés entre ventes | Confirmé, introduit | Cas 3 (nouvelle vente pendant la pause) : échouait | État propre à chaque écran |
| 1.3 | WARN annonçant une réparation ratée | Confirmé, introduit | Cas 2 : échouait | WARN seulement si l'écran est réparé |
| 1.4 | Boucle si le défaut revient | Confirmé, introduit | Cas 4 (dix tentatives en 20 s) : échouait | Trois tentatives, puis ERROR et pause de 30 s |
| 1.5 | Suspension locale ignorée | Confirmé, introduit | Cas 5 : échouait | `isLayoutSuspended()` ; relevés interrompus non rapprochés ; pause en temps réel |
| 1.6 | Critère trop large (titre, statut) | Écarté : aucun cas spontané ; un titre hors du bandeau est aussi un bandeau écrasé | — | — |
| 1.8 | Coût d'un relevé par seconde | Écarté : 0,065 ms par relevé mesuré (260 composants) | — | — |
| 2 | Corps vide avec en-tête sain non détecté | Limite assumée | — | — |
| 3.5, 3.6 | Bilan trop permissif, nettoyage | Confirmé (test) | Bilan exact en base ; nettoyage par marque en tête | Test renforcé |
| 3.8 | Vente en dépôt non testée | Confirmé | Cas dépôt (onglet, changement d'onglet, réparation) | — |
| 4.1 | Quota du support consommé par des messages chiffrés | Confirmé | Cas 6 | Messages sans chiffres, mesures dans la pile |
| Mesure à 1000 px | (trouvé en test) | La remise en page de l'écran et de l'en-tête laisse le bandeau écrasé ; seule la racine répare | Cas 6 : échouait | Remise en page graduée : écran, puis en-tête, puis racine |

## Seconde relecture (codex-2.log)

| Point | Avis Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1.2 | Pause perdue en changeant d'onglet | Retenu par précaution | Cas dépôt (onglet pendant la pause) : passe aussi sur l'ancien code, non discriminant | État porté par l'écran lui-même |
| 1.4.2 | Une période saine ne remet jamais les tentatives à zéro | Confirmé, introduit | Cas 4 bis (quatre désorganisations espacées) : échouait | 10 relevés sains de suite remettent les tentatives à zéro |
| 1.4.3 | Pas de plafond glissant strict | Règle voulue : 3 tentatives puis pause de 30 s ; documentée | — | Commentaire |
| 1.3.1 | Mesure impossible prise pour une réparation | Écarté : simulé seulement (en-tête détruit pendant la remise en page), aucun cas réel | — | — |
| 1.3.2 | Réparation différée sans incident | Choix assumé : origine incertaine | — | — |
| 1.5.2 | Suspension propre à l'en-tête | Écarté : aucun code de l'application ne suspend l'en-tête seul | — | — |
| 1.5.4 | Minuteur gelé en arrière-plan | Écarté : non reproductible par un test ; deux relevés après le retour suffisent à une réparation légitime | — | — |
| 2.2 | Coût de la racine | Mesuré : 16 ms | Cas 6 (moins de 100 ms) | — |
| 2.3 | Effets sur la saisie | Vérifié : texte tapé et focus conservés | Cas 6 | — |
| 2.4 | Interaction avec correctifs-affichage.js | Pas de défaut prouvé | — | — |
| 3.3 | Le cas à 1000 px ne prouvait pas la racine | Confirmé (test) | Appels comptés à chaque niveau : écran ≥ 1, en-tête 1, racine 1 | Test |
| 3.4 | Cas 4 faussé par une tentative du cas 3 | Confirmé (test) | Ancien code : 2 appels au lieu de 3 | 11 s saines avant le cas 4 ; compte exact de 3 |

## Ce que le test ne couvre pas

Le déclencheur réel sur le poste n'est pas connu. L'état de la photo est simulé : écran masqué le temps d'une mise en page.
