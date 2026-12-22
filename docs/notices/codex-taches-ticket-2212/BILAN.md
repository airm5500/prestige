# Bilan du 22/12/2026 : règles d'assurance par défaut, taux du ticket, survol des tâches

Branches : `PRES-/prise-en-charge-defaut-2212` et `PRES-/taches-infobulles-2212`, à partir de `c7741a642`. Non fusionnées ;
la fusion des deux ne donne aucun conflit. Campagne complète à faire sur le résultat fusionné.

## Tests
| Sujet | Avant | Après |
|---|---|---|
| Survol des tâches (texte affiché = base, 6 tâches, 6 colonnes, rapport) | 8/16 | 16/16 |
| Vider les tâches, tâches internes | | 14/14, 30/30 |
| Taux du ticket, bases différentes | 7/10 | 10/10 |
| Migrations V8.9.8 et V8.9.9 (rejouées, 0 conservé) | | 16/16 |
| Calcul et ticket, tests unitaires | | 207, 0 échec |
| Écrans assurance (saisie, clôture, caisse, bilan, ticket, bascule) | | tous au vert |

Trois tests corrigés, sans défaut de Prestige : ils attendaient le paramètre à 0 à la fin, arrondissaient ligne par ligne
alors que le moteur arrondit une fois par organisme, ou comptaient les relevés périodiques du bandeau. Deux échecs ne se sont
pas reproduits : `test-non-regression-net` sur domain7 (ventes tenues par un autre poste ; 8/8 sur domain6) et
`test-bilan-avant-apres` sur domain6 (lectures de base vides ; 25/25 au rejeu et sur domain7).

## Avis de Codex, reconfirmé
| Point | Reconfirmation | Suite |
|---|---|---|
| Vente en attente recalculée avec la nouvelle règle | exact, voulu par l'activation | signalé |
| 100 % limité au prix de référence de l'organisme | exact, règle d'origine | description précisée, signalé |
| Taux imprimé « 0 % » à côté d'une part | prouvé par un test en échec | corrigé |
| Carnet concerné | 0 vente carnet à deux organismes dans 5 bases ; un seul organisme : calcul identique | aucune |
| Somme des parts au-delà du prix de 1 F (arrondis) | préexistant | signalé |
| Montant réduit par un plafond : taux du contrat imprimé | préexistant | signalé |
| Récapitulatif et facture : taux du contrat | préexistant | signalé |
| Décision de prix inconnue présentée comme « non modifié » | exact | corrigé |
| Nombres sans info-bulle | jamais coupés dans leur colonne | aucune |

`GET v1/maintenance/update-vo-amount` recalcule des ventes closes et ne contrôle pas la session dans son code. Aucun écran ne
l'appelle. Préexistant, suspecté, non corrigé.
