# Classe et substance homonymes : contre-vérification (10/12)

Demande de l'utilisateur : une classe portant exactement le nom d'une substance ne doit plus être confondue avec elle.
Codex a fait trois relectures en lecture seule (retours bruts : `RETOUR_CODEX_TYPES_BRUT.txt`, `..._TYPES2_BRUT.txt`,
`..._TYPES3_BRUT.txt`). Claude Code a reconfirmé chaque point. Un point n'est corrigé que s'il est prouvé par un test
qui échoue.

## Correctif de départ (`488d9fb01`)

À la vente, les membres des produits et les côtés des couples sont comparés avec leur type (« DCI|clé », « CLASSE|clé »),
y compris pour la règle « l'officine prime ».
- `InteractionsLocalesCoherenceTest` : avec une classe « codeine » qui ne contient pas la codéine, 23 alertes au lieu de
  14 sur l'ancien code.
- `classeHomonymeDUneSubstanceDistincteALaVente` : sur l'ancien code, la substance ALPHA déclenchait l'alerte de la
  classe ALPHA.

## 1re relecture

| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | L'écriture ignore les types (unicité, doublons) | Confirmé | `saisieEtImportDistinguentClasseEtSubstanceHomonymes` : échouait (saisie refusée) | V8.5.0 : unicité clés + types + source. Saisie, modification, import et Mayité cherchent les doublons avec les types (`7e9d9c42f`). |
| 2 | Le dictionnaire Mayité remplace la substance par la classe homonyme | Confirmé (`m.put`) | `dictionnaireMayitePrefereLaSubstanceALaClasseHomonyme` : échouait | La substance est gardée |
| 3 | À clé égale, le rangement dépend de l'ordre de saisie | Confirmé | `ImportInteractionsTest` (oracle mis à jour) et la saisie dans l'autre sens est refusée | À clé égale, la classe d'abord (`InteractionsLocales.inverser`) |
| 4 | Types vides ou en minuscules | Écarté : toutes les écritures normalisent le type | – | Espaces retirés dans `typee` par sécurité |
| 5 | L'oracle reproduit l'ordre des clés | Conforme à l'invariant de stockage | – | – |
| 6 | Une ligne de classe pourrait masquer la ligne Mayité de la substance | Le code était déjà juste, l'assertion manquait | Ajoutée au test de la vente | – |

## 2e relecture

| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | Une ligne ancienne (substance avant classe) permet un doublon | Confirmé | `migrationRangeLesLignesAnciennes` : échouait | V8.5.0 range les lignes anciennes, libellés permutés (`f81fbfcad`) |
| 2 | Une page inchangée garde l'ancienne classification Mayité | Confirmé (empreinte calculée sur les clés seules) | `MiseAJourMayiteTest.unChangementDeTypeFaitRelireLaPage` : échouait | L'empreinte inclut les types. Chaque page est relue une fois après la mise à niveau ; la monographie était déjà téléchargée à chaque passage. |
| 3 | La priorité de la substance dépend de l'ordre des lignes | Confirmé | `dictionnaireMayiteSubstanceConnueParUnCoupleSeulement` : échouait | Toutes les substances d'abord, puis les classes |
| 4 | Fenêtre sans unicité pendant la migration | Confirmé | même test, parti du schéma V8.3.8 | Nouvelle unicité posée avant le retrait de l'ancienne |
| 5 | Chemin Mayité non testé | Juste | `miseAJourMayiteNeReprendPasLaLigneDeLaClasseHomonyme` | – |

## 3e relecture

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Flyway ne rejouera pas un V8.4.8 déjà appliqué | Écarté pour l'officine : la branche n'est ni fusionnée ni installée. Voir le renommage ci-dessous. | Renommée en V8.5.0 |
| 2 | Une ligne Mayité de classe validée par l'officine reste active | Voulu : une décision de l'officine n'est jamais écrasée par Mayité | Aucune |
| 3 | Tests de mise à niveau trop faibles | Juste | La migration part de l'index V8.3.8. La ligne de classe est rattachée à la page relue, et sa désactivation est vérifiée. |
| 4 à 6 | UPDATE avec table dérivée, priorité, coût | Vérifiés conformes | – |

## Renommage de la migration (10/12)

La session principale a signalé que le numéro 8.4.8 était déjà pris par la correction des interblocages
(`PRES-/interblocages-verrouiller-articles-984bba`, `V8.4.8__indicateur_ajout_sans_verrou_intervalle.sql`). Sur domain8
(laborex_audit), cette migration-là était passée à 02:38 ; Flyway a donc tenu 8.4.8 pour faite et n'a pas appliqué la
nôtre au déploiement de 02:58. Les tests Java n'étaient pas touchés : la migration avait été appliquée à la main sur la
copie, et `migrationRangeLesLignesAnciennes` exécute le fichier lui-même. Les tests d'écran, eux, sont rejoués.

- Migration renommée `V8.5.0__interactions_types_distincts.sql`, contenu inchangé. 8.5.0 est libre sur toutes les
  branches, locales et distantes (8.4.5 à 8.4.9 sont prises).
- Avant le redéploiement, la copie est remise dans l'état V8.3.8 (ancienne unicité), pour que Flyway construise vraiment
  le nouvel index. Après le déploiement, on vérifie que 8.5.0 figure dans `flyway_schema_history` et que l'index
  `t_interaction_uk_types` est en place.
