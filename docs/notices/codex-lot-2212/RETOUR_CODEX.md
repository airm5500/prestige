## Verdict — fusion non bloquante

Contre-vérification effectuée en lecture seule sur `fusion-1112`, HEAD `c7741a642`, par rapport à `4ed97a21f`. Aucune régression liée à la combinaison des trois branches identifiée.

| Point contrôlé | Gravité | Conclusion |
|---|---|---|
| Icône et ajout allégé | Aucune anomalie détectée | Compatibles |
| Démarrage sans base et services du plan | Aucune anomalie détectée | Compatibles |
| Intégrité de la fusion | Aucune perte détectée | 43 fichiers présents |

### 1. Icône du second paiement et ajout allégé

**Gravité — non bloquant.**

- `VenteCtr.js:3616-3625` — chaque suspension est levée dans un `finally`, même si un `setValue` échoue.
- `VenteCtr.js:3651-3661` et `3702-3710` — les rappels `onDone()` restent après la reprise des mises en page.
- `VenteCtr.js:12002-12006` — la largeur de 36 pixels est imposée directement, sans mesure préalable du composant.

**Scénario examiné.** Ajout d’un article pendant un paiement fractionné. Les montants sont actualisés, la suspension est levée, puis le complément est recalculé. Le chargement du logo conserve son traitement indépendant.

Aucune suspension oubliée, mesure prématurée ou perte de rappel imputable à la fusion.

### 2. Démarrage sans base et services du plan

**Gravité — non bloquant.**

- `PilotageAgregatScheduler.java:42-54,77-118` — gestion transactionnelle propre au planificateur et programmation de la reprise.
- `PilotageAgregats.java:49-50,177-180,891-917` — séparation des transactions et gestion du rollback.
- `HorlogeVeille.java:37,188-199` — vérification de la disponibilité de la base.
- `SalesStatsServiceImpl.java:885-941`, `RhServiceImpl.java:48-85`, `ListDesBonServiceImpl.java:266-270` — modifications du plan indépendantes du mécanisme de démarrage.

**Scénario examiné.** Déploiement avec MariaDB indisponible, puis retour de la base. Aucun nouveau lien d’injection, cycle de démarrage ou conflit transactionnel introduit par la combinaison des branches n’a été identifié.

### 3. Intégrité de la fusion

**Gravité — aucune perte détectée.**

| Branche | Commit | Fichiers modifiés | Vérification |
|---|---|---:|---|
| `plan-2112` | `3f05d78de` | 31 | Conservés |
| `ajout-allege-2212` | `06d1c1f02` | 2 | Conservés |
| `demarrage-sans-base-2212` | `3c1d8b3ec` | 11 | Conservés |

Les trois branches ont la même base `4ed97a21f`. Les 42 fichiers propres à une seule branche sont identiques à leur version de branche dans HEAD.

Le seul fichier commun, `VenteCtr.js`, contient les modifications des deux branches aux lignes `3249`, `3283`, `3616`, `3651`, `3702` et `12002`.

**Bilan — 43 fichiers distincts, 2 086 insertions et 57 suppressions. Aucun ajout perdu identifié.**

Conformément aux consignes, aucun fichier modifié, aucune compilation et aucun test lancé. Le verdict repose sur une analyse statique de la fusion.