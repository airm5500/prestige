# Reconfirmation des deux relectures Codex : opérations futures de l'horloge (19/12)

## Relecture 1 (index sur createdAt, V8.9.1)
| Point Codex | Reconfirmation | Suite |
|---|---|---|
| 2.2 Plans du Z / de la caisse / du tableau de bord « suspectés » | **Confirmé par mesure** : journal général relevé sur Z, balance, tableau de bord, liste de caisse ; avec l'index, la liste de caisse sur un mois passe de `range` à `ref indexMvtEmplCreatedAt` (comptage 22 → 37 ms, page 0 → 20 ms, total par règlement 3 → 39 ms sur plaque) | Index et migration **retirés** ; comptage par emplacement dans HorlogeService |
| 1.4 Verrou / durée de création | Sans objet (plus d'index) | — |
| 2.1 Surcoût des écritures | Sans objet (plus d'index) | — |
| 4.2 Contrôle du plan trop permissif | Confirmé | Plan lu en JSON (type, index, colonnes utilisées) |
| 4.3 Borne API / base | Confirmé | Aucune opération à ±10/15 min du seuil + heure réelle du service à moins de 5 min de MariaDB |
| 4.4 Message « 2 opérations » figé, insertion non vérifiée | Confirmé | Message selon le total attendu, nombre de lignes insérées vérifié |
| 4.6 Nettoyage par préfixe commun | Confirmé | Identifiants propres à l'exécution, même liste pour le nettoyage et le bilan |

## Relecture 2 (comptage par emplacement)
| Point Codex | Reconfirmation | Suite |
|---|---|---|
| 1.1 Équivalence | Confirmé (5 bornes, 300 au hasard, 60 bornes serrées, 15 autour des mouvements d'essai sur 2 emplacements) | — |
| 1.2 Emplacement NULL | Faux positif : colonne NOT NULL en base et dans l'entité | — |
| 1.4 Beaucoup d'emplacements (N + 1 requêtes) | Suspecté, non prouvé : une officine a 1 à quelques emplacements ; chaque requête lit une plage de l'index | Aucune correction |
| 1.5 Écritures concurrentes | Possible en théorie (lectures successives hors transaction) ; alerte informative recalculée toutes les 5 min ; pas de test qui échoue | Aucune correction (la transaction a été retirée exprès : erreurs XA) |
| 2.4 Borne très ancienne → tout l'emplacement | Confirmé, hors fonctionnement normal (borne = heure réelle + 5 min) | Aucune correction |
| 3.4 Base ayant reçu V8.9.1 | Seule plaque l'a reçue (domain7) : index et ligne Flyway retirés, vérifié | — |
| 4.2 key_len et règle différente selon la série | Confirmé | `used_key_parts` ; une seule règle (plage emplacement + createdAt au-delà de 1 000 mouvements, jamais ALL ni index) |
| 4.4 Bornes peu représentatives, avant le 2e emplacement | Confirmé | Bornes serrées autour des 20 derniers mouvements et des mouvements d'essai (2 emplacements) |
| 4.5 Garde-fou partiel | Confirmé | Première page ajoutée |
| 4.6 TRUNCATE du journal général | **Confirmé, prioritaire** | Plus de TRUNCATE : journal dans un fichier propre au test, refus si déjà actif, réglage d'origine remis, fichier supprimé |
| 4.7 Requêtes envoyées incomplètement contrôlées | Confirmé | Capture pendant l'essai à 2 emplacements : liste des emplacements, un comptage par emplacement (tous), achats exclus, aucun comptage global |
| 4.8 Heure de référence | Confirmé | Contrôle de l'écart heure réelle / MariaDB |

## Constat annexe
Lectures vides du client `mariadb` (code 0, aucune erreur), constatées aussitôt après un déploiement ; non reproduites
sur 400 lectures à froid. Le test ne prend plus jamais une sortie vide pour une valeur : relance jusqu'à deux fois,
relances comptées au bilan (1 relance observée juste après un déploiement, résultat 18/18).

## Résultats
- Ancien WAR (0422f57cd) : échec du contrôle des requêtes réellement envoyées (comptage sans emplacement).
- Nouveau WAR : 18/18, trois passages.
- `test-horloge.js` et `test-horloge-blocage-2411.js` échouent de même sur l'ancien WAR (horloge simulée absente de
  domain7) : préexistant.
