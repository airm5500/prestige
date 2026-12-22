# Contre-vérification de la fusion — lot 2 du 22/12

**Verdict : non bloquant.** Aucune régression supplémentaire imputable à la fusion n’a été identifiée entre `c7741a642` et `9bd68af14`.

## 1. Intégrité de la fusion

**Gravité : aucune anomalie.**

| Branche | Commit | Fichiers | Écarts après fusion |
|---|---|---:|---:|
| Assurance et ticket | `e58b4824e` | 13 | 0 |
| Tâches et infobulles | `41608073d` | 3 | 0 |

Les 16 fichiers sont identiques à leurs versions respectives dans les deux branches. Aucun changement perdu, doublé ou écrasé.

## 2. Migrations Flyway

**Gravité : aucune anomalie.**

| Fichier | Vérification |
|---|---|
| `V8.9.8__prise_en_charge_totale_active.sql:7-12` | Activation du premier paramètre |
| `V8.9.9__prix_ref_base_par_tp_active.sql:7-11` | Activation du second paramètre |
| `FlywayStartupBean.java:89` | `outOfOrder(true)` confirmé |

J’ai également vérifié les migrations réservées dans le commit `78f4be0af`.

- `V8.9.5__securite_base.sql:13-18`
- `V8.9.6__securite_journal.sql:9-16`
- `V8.9.7__securite_archives.sql:15-34`

**Scénario vérifié.** Une officine ayant déjà installé V8.9.8 et V8.9.9 pourra recevoir ultérieurement V8.9.5 à V8.9.7. Ces migrations manipulent des clés de sécurité distinctes et une table dédiée. Aucun conflit ni doublon de version identifié.

## 3. Autres lecteurs et tests existants

| Gravité | Fichier et lignes | Scénario |
|---|---|---|
| Aucune | `GenerateTicketServiceImpl.java:1149-1175` | Le nouveau calcul reste limité aux lignes possédant des bases distinctes. |
| Aucune | `CreditLigne.java:230-255` | La nouvelle méthode conserve l’ancienne API. |
| Aucune | `ConversionTicket.java:398`, `TicketCombine.java:124` | Le plafond de 100 % reste appliqué au récapitulatif des organismes. |
| Aucune | `TauxOrganismesTicketsTest.java:153-155,168-190` | Les assertions historiques concernent le récapitulatif et la méthode conservée. |
| Aucune | `TicketOrdreTiersPayantTest.java:41-61` | Les contrôles d’ordre et de plafonnement restent compatibles. |
| Aucune | `TachesInternes.js:25-37,139-176,217-222` | Aucun lecteur ou test existant identifié ne dépend de l’ancien attribut `title` supprimé. |

## 4. Compatibilité JDK 11

**Gravité : aucune incompatibilité détectée en analyse statique.**

- `pom.xml:307-308` — source et cible Java 11.
- `GenerateTicketServiceImpl.java:1149-1158,1185-1192` — syntaxe et API compatibles.
- `CreditLigne.java:243-255` — opérations numériques compatibles.
- `BaseParTiersPayantTest.java:375-397` et `CreditLigneTauxBasesPropresTest.java:1-70` — aucune construction nécessitant une version supérieure.

## Conclusion

**Fusion validable sur le périmètre demandé.** Les réserves fonctionnelles des deux revues précédentes restent indépendantes de ce verdict.

Contrôle effectué exclusivement en lecture seule. Aucun fichier modifié, aucune compilation, migration ou exécution de test lancée, conformément aux consignes.