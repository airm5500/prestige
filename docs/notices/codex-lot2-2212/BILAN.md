# Bilan du lot 2 du 22/12/2026

Poussé le 22/12/2026 à 17 h 16 sur `integration/recette-2026-10-29` : `9bd68af14` (avant : `c7741a642`).
WAR validé : `prestige-officine-2026-12-22-lot2.war`.

## Contenu

- `PRES-/prise-en-charge-defaut-2212` : `KEY_PRISE_EN_CHARGE_TOTALE` et `KEY_PRIX_REF_BASE_PAR_TP` à 1 par défaut
  (Flyway V8.9.8 et V8.9.9), taux exact sur le ticket.
- `PRES-/taches-infobulles-2212` : texte complet au survol des tâches en attente.

## Campagne 37 (domain7, base plaque), comparée à la campagne 36

- Tests unitaires : 71 classes sur 71.
- 12 tests en échec dans les deux campagnes : aucun nouveau.
- 5 tests en échec dans la 37 seulement, tous au vert rejoués seuls sur la même version et la même base :

| Test | Campagne | Seul |
|---|---|---|
| ligne-comptant/test-bilan-ligne-comptant | 22/23 | 23/23 |
| ligne-comptant/test-rapprochement-ligne-comptant | 19/21 | 21/21 |
| ligne-comptant/test-non-regression-cloture | 9/11 | 11/11 |
| retours/test-motif-manque-rayon-2112 | 33/36 | 36/36 |
| audits/test-ecran-gestion-caisse | arrêté | 16/16 |

Gestion de caisse : `test-promotion-et-carnet`, coupé à 14 h 21, avait laissé `ZZAUDIT-caisse` ouverte ; retirée avant
la relance. Les quatre autres : échecs obtenus pendant d'autres séries lancées en même temps ; certaines lectures de la
base étaient vides. Cause probable, non prouvée. Le correctif des lectures (`PRES-/lectures-sures-e2e-1312`) n'est pas
encore fusionné.
