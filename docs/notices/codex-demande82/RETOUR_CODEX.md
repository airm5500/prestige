# Contre-vérification Codex — Demande 82

**Branche** `PRES-/demande82-cumul-inventaire`  
**Commit** `838e4ddc8`  
**Périmètre** `origin/integration/recette-2026-10-29...HEAD`

## Synthèse

**Avis : validation sous réserve de correction de la concurrence sur les clés et de compléments de tests.**

L’addition en une instruction SQL est correctement conçue pour éviter la perte d’une saisie concurrente. Le chemin historique de remplacement est conservé. Les demandes B et C sont correctement implémentées.

Le principal risque concerne deux envois simultanés de la même clé. Sous `REPEATABLE READ`, le second peut recevoir un faux `409 CLE_REUTILISEE` alors que la première saisie a bien été enregistrée.

Revue effectuée intégralement en lecture seule, sans exécution des tests, sans écriture en base et sans consultation de `D:\CONF`. Les constats prouvés ci-dessous résultent de la lecture du code. Les comportements dépendant de MariaDB, de Payara ou de leur configuration sont signalés comme supposés.

| Point | Gravité | Conclusion |
|---|---|---|
| 1. Compatibilité historique | Mineur | Conforme pour la route de saisie |
| 2. Addition concurrente, clés différentes | Important | Calcul atomique correct, interblocage possible |
| 2. Envois simultanés, même clé | Bloquant | Faux conflit possible sous `REPEATABLE READ` |
| 2. Échec après réservation | Important | Atomicité assurée sous les conditions transactionnelles indiquées |
| 3. Clé partagée avec le lot | Important | Cohérence générale correcte, deux réserves |
| 4. Droits et refus | Important | Masquage correct, course avec la clôture et plafond supplémentaire |
| 5. Cache JPA et transaction | Mineur | Pas de régression immédiate identifiée |
| 5. Redéploiement JACC | Important | Procédure spécifique nécessaire |
| 6. Tests | Important | Couverture incomplète des scénarios critiques |

## 1. Non-régression de la saisie web et des terminaux actuels

### 1.1. Chemin sans mode conservé

**Gravité : mineur — Prouvé par lecture du code.**

Références :

- `src/main/webapp/general/app/view/stockmanagement/inventaire/action/editInventaireManager.js:609-620`
- `src/main/java/rest/InventaireRessource.java:139-175`
- `src/main/java/rest/service/impl/InventaireServiceImpl.java:660-702`

L’écran web envoie toujours uniquement `lg_INVENTAIRE_FAMILLE_ID` et `int_NUMBER`.

En l’absence de `mode`, `modeSaisie` renvoie `remplacer`. La ressource appelle ensuite exactement la méthode historique `updateQuantiteLigne`, sans transformation supplémentaire de sa réponse.

Le succès reste un HTTP 200 avec :

```json
{"success":1,"int_NUMBER":3}
```

Les refus historiques et la mise à jour de l’auteur et de la date restent inchangés.

**Conclusion :** aucune régression identifiée sur cette route pour les clients existants. Le mode explicite `remplacer` emprunte également ce chemin.

### 1.2. Compatibilité des réponses de connexion

**Gravité : mineur — Prouvé.**

`src/main/java/rest/AccountResource.java:365-369,468-476`

La connexion reçoit un champ supplémentaire `capacites.cumulServeur`. La route des droits reçoit `droitsInventaire`.

Ces évolutions sont additives. La réponse de connexion complète n’est donc plus strictement identique, même si les anciens champs restent présents. Aucun problème concret avec les clients historiques n’est démontré.

## 2. Concurrence et atomicité

### 2.1. Deux additions simultanées avec des clés différentes

**Gravité : important — Calcul prouvé par lecture SQL, exécution concurrente non vérifiée.**

`src/main/java/rest/service/impl/InventaireServiceImpl.java:778-787`

L’écriture réalise directement :

```sql
UPDATE t_inventaire_famille
SET int_NUMBER = CASE
    WHEN dt_UPDATED IS NULL THEN ?1
    ELSE int_NUMBER + ?1
END,
dt_UPDATED = NOW(),
str_UPDATED_ID = ?2
WHERE lg_INVENTAIRE_FAMILLE_ID = ?3
```

Avec une table transactionnelle InnoDB, les écritures concurrentes sur la même ligne sont sérialisées par le verrou d’écriture.

Pour une ligne déjà comptée à 5, deux saisies de 3 et 4 donnent 12 lorsque les deux transactions aboutissent. Les réponses intermédiaires attendues sont 8 puis 12, ou 9 puis 12.

Pour une ligne jamais comptée dont le stock vaut 17, les mêmes saisies doivent donner 7. La première initialise la quantité et la seconde additionne.

Le `SELECT int_NUMBER` exécuté après l’écriture permet de récupérer la valeur produite par la transaction.

**Réserve :** la purge systématique des anciennes clés peut empêcher l’une des transactions d’aboutir, comme indiqué au point 3.2.

### 2.2. Deux envois simultanés de la même clé

**Gravité : bloquant — Supposé, scénario reproductible sous `REPEATABLE READ`.**

Références :

- `src/main/java/rest/service/impl/InventaireServiceImpl.java:739-745,756-776`
- `src/main/resources/db/migration/V7.1.2__inventaire_versement.sql:4-13`

La clé primaire empêche correctement une seconde réservation de la même clé.

En revanche, la lecture du rapport après `INSERT IGNORE` utilise un `SELECT` ordinaire. La transaction a déjà pu établir son instantané lors du `em.find` de la ligne.

Scénario à reproduire avec deux transactions indépendantes en `REPEATABLE READ` :

1. T1 et T2 chargent la même ligne à 5 avant toute validation.
2. T1 réserve la clé K.
3. T2 tente de réserver K et attend T1.
4. T1 ajoute 3, enregistre le rapport contenant 8 et valide.
5. T2 reprend. Son `INSERT IGNORE` retourne zéro.
6. Le `SELECT` ordinaire de T2 peut continuer à utiliser l’instantané antérieur à la validation de T1.
7. La liste est vide et le code retourne `409 CLE_REUTILISEE`.

La quantité en base reste correctement à 8, mais le second terminal reçoit un conflit injustifié au lieu de la réponse attendue :

```json
{"success":1,"id":123,"quantite":8,"ajoute":3,"dejaTraite":true}
```

Cette anomalie dépend du niveau d’isolation effectif et de l’ordre d’exécution. Elle n’a pas été observée sur le banc pendant cette revue.

**Correction recommandée :** effectuer une lecture courante verrouillée du rapport après l’échec de réservation, par exemple avec `LOCK IN SHARE MODE` dans MariaDB, puis vérifier le comportement avec deux transactions réellement concurrentes. Éviter une conversion inutile vers un verrou exclusif qui pourrait elle-même provoquer des interblocages.

La même faiblesse existe dans le versement en lot, `InventaireServiceImpl.java:198-213`.

### 2.3. Échec transactionnel après réservation

**Gravité : important — Structure transactionnelle prouvée, rollback réel à tester.**

Références :

- `src/main/java/rest/InventaireRessource.java:45-46,167-171`
- `src/main/java/rest/service/impl/InventaireServiceImpl.java:55-64,725-790`
- `src/main/resources/META-INF/persistence.xml:9-20`
- `src/main/resources/db/migration/V7.1.2__inventaire_versement.sql:4-13`

Le service est un EJB `@Stateless`, appelé par injection `@EJB`, avec un contexte de persistance `JTA_UNIT`.

En l’absence de surcharge transactionnelle, la méthode bénéficie du comportement transactionnel EJB `REQUIRED`.

La réservation, l’addition et l’écriture du rapport utilisent le même `EntityManager`. Les exceptions techniques de ces opérations ne sont pas interceptées pour retourner artificiellement un succès.

**Conclusion :** si une exception technique provoque le rollback de la transaction et si les tables concernées sont transactionnelles, la réservation est annulée avec l’addition. La clé ne doit pas rester réservée avec un rapport vide.

La migration confirme InnoDB pour `t_inventaire_versement`. Le moteur effectivement utilisé pour `t_inventaire_famille` sur le banc reste à vérifier.

**Test manquant :** provoquer une exception après la réservation, vérifier l’absence de la clé et l’intégrité de la quantité, puis réenvoyer exactement la même requête. Elle doit réussir une seule fois.

## 3. Cohérence avec le versement en lot

### 3.1. Collision et empreinte

**Gravité : important — Prouvé par lecture du code.**

Références :

- `src/main/java/rest/service/impl/InventaireServiceImpl.java:174-213,283-295,754-776`
- `src/main/resources/db/migration/V7.1.2__inventaire_versement.sql:4-13`

Les deux opérations partagent effectivement une clé primaire globale.

Les empreintes sont construites différemment :

- Lot : `mode + "|" + lignes.toString()`
- Ligne : `"ligne|" + ligneId + "|" + quantite`

Le préfixe `ligne|` distingue correctement une saisie unitaire des modes autorisés pour un lot.

Une réutilisation séquentielle de la même clé entre les deux opérations doit donc produire `409 CLE_REUTILISEE`, dans les deux sens.

La conservation du résultat final dans le rapport permet également de restituer la quantité historique lors d’un rejeu, même si d’autres saisies ont modifié la ligne depuis.

**Réserve :** le lot compare explicitement `lg_INVENTAIRE_ID` à la ligne 209. La saisie unitaire sélectionne également cette colonne à la ligne 769, mais ne la compare pas à la ligne 772.

L’identifiant de ligne rend normalement cette vérification redondante. Il serait néanmoins préférable d’aligner les deux implémentations, notamment en cas de réaffectation ou de réutilisation d’identifiants.

### 3.2. Purge des clés et interblocages

**Gravité : important — Conservation prouvée, risque d’interblocage supposé.**

Références :

- `src/main/java/rest/service/impl/InventaireServiceImpl.java:194-195,756-764`
- `src/main/resources/db/migration/V7.1.2__inventaire_versement.sql:10-13`

Les deux chemins purgent les clés de plus de 30 jours. La durée minimale demandée de 7 jours est respectée par ces deux traitements.

En revanche, chaque addition exécute une suppression globale avant de réserver sa clé.

Sous InnoDB en `REPEATABLE READ`, ce `DELETE` peut prendre des verrous d’intervalle sur l’index `created_at`. Deux transactions qui purgent simultanément une table vide ou peu remplie peuvent ensuite se bloquer mutuellement au moment des insertions.

Le risque concerne également deux lignes d’inventaire différentes.

**Scénario à tester :** table de versement vide, deux transactions exécutant toutes deux la purge avant que chacune tente d’insérer une clé distincte. Vérifier l’absence d’erreur d’interblocage et la réussite des deux saisies.

**Correction recommandée :** sortir la purge du traitement individuel de chaque produit et la réaliser périodiquement dans une transaction indépendante. Prévoir une reprise maîtrisée des transactions victimes d’un interblocage.

### 3.3. Comparaison des clés en base

**Gravité : mineur — Supposé selon la collation effective.**

`src/main/resources/db/migration/V7.1.2__inventaire_versement.sql:5,11-13`

La clé est un `VARCHAR(64)` sans collation binaire explicitement définie.

Si la collation effective ignore la casse, deux clés de 16 caractères différant seulement par une majuscule peuvent être considérées comme identiques.

Avec une empreinte identique, la seconde saisie pourrait être interprétée comme un rejeu.

Définir explicitement la sensibilité à la casse des clés et vérifier la collation réellement installée avant toute modification du schéma partagé.

## 4. Droits, session et refus

### 4.1. Masquage de la quantité

**Gravité : important — Prouvé par lecture du code.**

- `src/main/java/rest/InventaireRessource.java:161-168`
- `src/main/java/rest/service/impl/InventaireServiceImpl.java:715-722,776,790`

La ressource vérifie `P_INVENTAIRE_VOIR_DEJA_COMPTE` dans les privilèges de session.

Sans ce droit, la réponse d’ajout ne contient ni `quantite` ni `int_NUMBER`. Elle conserve `id`, `ajoute`, `success` et `dejaTraite`.

Le rejeu passe par le même constructeur de réponse et applique les droits de l’utilisateur qui effectue le rejeu. Le rapport enregistré en base n’est pas renvoyé directement.

**Conclusion :** masquage correct sur les deux chemins.

### 4.2. Session absente, ligne inconnue et inventaire clôturé

**Gravité : important — Prouvé.**

- `src/main/java/rest/InventaireRessource.java:141-146,1269-1275`
- `src/main/java/rest/service/impl/InventaireServiceImpl.java:727-746,1235-1246`

| Situation | Résultat constaté dans le code |
|---|---|
| Session sans utilisateur | Réponse historique de déconnexion, HTTP 200 |
| Identifiant absent ou incorrect | `success:0`, ligne non identifiée |
| Ligne inexistante, clé valide | `success:0`, ligne inexistante |
| Ligne clôturée | `success:0`, `INVENTAIRE_CLOTURE` |
| Inventaire clôturé ou supprimé | `success:0`, `INVENTAIRE_CLOTURE` |
| Mode inconnu | HTTP 400, `MODE_INVALIDE` |
| Clé absente ou invalide en ajout | HTTP 400, `CLE_INVALIDE` |

Ces contrôles interviennent avant la réservation de la clé.

### 4.3. Clôture concurrente entre contrôle et écriture

**Gravité : important — Supposé, scénario reproductible.**

`src/main/java/rest/service/impl/InventaireServiceImpl.java:739-745,756-781,1235-1246`

Le service lit le statut de l’inventaire, puis réserve la clé et écrit la quantité. L’`UPDATE` final ne comporte aucune condition sur le statut de la ligne ou de l’inventaire.

Scénario :

1. T1 vérifie que l’inventaire est ouvert.
2. T2 clôture l’inventaire et valide.
3. T1 exécute l’addition après la clôture.

En l’absence de verrouillage coordonné avec la procédure de clôture, T1 peut modifier un inventaire déjà clôturé.

Le chemin historique présente également un contrôle préalable comparable.

**Correction recommandée :** coordonner les verrous de la saisie et de la clôture, ou conditionner l’écriture à un statut encore valide et contrôler le nombre de lignes effectivement modifiées. En cas de refus après réservation, annuler aussi la réservation.

### 4.4. Plafond supplémentaire sur la quantité

**Gravité : important — Prouvé, écart avec la demande résumée.**

`src/main/java/rest/service/impl/InventaireServiceImpl.java:665-667,730-732`

Le remplacement historique refuse uniquement une quantité absente ou négative. L’ajout refuse également toute valeur supérieure à `1_000_000`.

Scénario reproductible avec une ligne ouverte et une clé valide :

```json
{
  "lg_INVENTAIRE_FAMILLE_ID": 123,
  "int_NUMBER": 1000001,
  "mode": "ajouter",
  "cle": "demande82-test-001"
}
```

Le nouvel ajout retourne `success:0`, alors que le contrôle historique accepte cette quantité.

Ce plafond supplémentaire n’apparaît pas dans la demande résumée qui prévoit les mêmes refus qu’auparavant.

**À corriger ou à faire confirmer fonctionnellement.** Le plafond par saisie ne protège d’ailleurs pas contre un dépassement de capacité du total après plusieurs additions.

### 4.5. Paramètre de cumul et actualisation des droits

**Gravité : mineur — Prouvé conforme.**

- `src/main/java/rest/service/impl/ReceptionMobileService.java:67-82`
- `src/main/java/rest/AccountResource.java:59-69,348-365,462-476`

Les sept valeurs demandées sont reconnues après suppression des espaces périphériques et conversion en minuscules avec `Locale.ROOT`.

La connexion et `GET /api/v1/user/droits` utilisent le même constructeur `droitsInventaire`.

Le paramètre de cumul est relu lors de la consultation des droits. Les privilèges proviennent toujours de la session. Une modification des privilèges directement en base sans renouvellement de la session n’est donc pas garantie visible immédiatement.

Les demandes B et C sont satisfaites selon leur formulation.

## 5. Cache JPA, transaction EJB et JACC

### 5.1. Entité chargée avant l’écriture native

**Gravité : mineur — Prouvé pour le contexte de persistance, conséquence fonctionnelle non constatée.**

`src/main/java/rest/service/impl/InventaireServiceImpl.java:739,778-790`

L’entité chargée avec `em.find` reste gérée dans le contexte de persistance après l’écriture SQL native.

L’appel suivant :

```java
em.getEntityManagerFactory().getCache()
    .evict(TInventaireFamille.class, ligneId);
```

concerne le cache partagé de second niveau. Il ne rafraîchit pas l’entité déjà présente dans le contexte de premier niveau.

Dans la méthode actuelle, la valeur finale est relue par une requête SQL scalaire. L’entité obsolète n’est ensuite ni relue ni modifiée. Aucune écriture parasite immédiate n’est identifiée.

Le commentaire indiquant que l’entité chargée ne doit pas masquer l’écriture directe est donc partiellement trompeur.

**Recommandation :** utiliser `em.refresh(ligne)` ou `em.detach(ligne)` si la méthode doit garantir la cohérence du contexte après l’écriture native. Éviter toute modification ultérieure de l’entité obsolète.

### 5.2. Transaction EJB

**Gravité : important — Prouvé par la structure du code.**

`src/main/java/rest/service/impl/InventaireServiceImpl.java:55-64,725-790`  
`src/main/resources/META-INF/persistence.xml:9-20`

La transaction gérée par le conteneur est adaptée au besoin. La méthode est appelée à travers l’EJB injecté et les opérations utilisent le même contexte JTA.

Aucune transaction indépendante de réservation n’a été introduite. C’est le comportement attendu pour préserver l’atomicité.

Le test de rollback reste nécessaire pour confirmer le fonctionnement sur le serveur cible.

### 5.3. Politique JACC au redéploiement

**Gravité : important — Nouvelle signature prouvée, incident au redéploiement supposé.**

Références :

- `src/main/java/rest/service/InventaireService.java:106-113`
- `src/main/java/rest/service/impl/InventaireServiceImpl.java:725-726`
- `docs/notices/ANALYSE_TICKET_MONNAIE_2026-12-02.md:320-321`
- `docs/notices/FAISABILITE_CONNECTEURS_GROSSISTES_2026-11-07.md:387,427`

La demande ajoute une méthode à l’interface d’un EJB existant. Les notices du projet documentent déjà des politiques JACC non régénérées lors de redéploiements.

Un déploiement conservant une ancienne politique peut laisser fonctionner `updateQuantiteLigne` et refuser uniquement `ajouterQuantiteLigne`.

Les sept fichiers du diff ne comprennent pas de notice de déploiement rappelant cette particularité.

**À prévoir dans la mise en officine :**

1. Appliquer la procédure JACC documentée dans le projet, avec retrait de l’application, nettoyage de sa politique générée et nouveau déploiement.
2. Respecter la procédure de redémarrage du domaine applicable au serveur cible.
3. Vérifier une véritable saisie `ajouter` après déploiement, en complément du contrôle de connexion et du remplacement historique.

Aucune opération de déploiement n’a été effectuée pendant cette revue.

## 6. Couverture des tests

### 6.1. Tests Java

**Gravité : important — Prouvé.**

`src/test/java/rest/Demande82CoherenceTest.java:33-109`

Les tests couvrent correctement :

- Les sept valeurs reconnues du paramètre.
- Les valeurs non reconnues.
- Les modes et les longueurs de clé.
- La construction de la réponse selon le droit.
- La règle arithmétique théorique du cumul.

Cependant, `additionParLeServeur`, lignes 57 à 65, appelle exclusivement `quantiteApresAjout`.

Cette méthode, définie dans `InventaireServiceImpl.java:711-713`, n’est jamais appelée par le traitement réel, qui utilise le SQL des lignes 778 à 781.

**Conséquence prouvée :** une erreur dans le `CASE` SQL pourrait laisser passer les 20 000 essais arithmétiques Java.

De même, le test du masquage vérifie le constructeur JSON avec un booléen fourni directement. Il ne vérifie pas la récupération du droit dans une véritable session.

### 6.2. Test de bout en bout

**Gravité : important — Prouvé par lecture du scénario.**

`src/test/e2e/mobile/test-demande82-cumul-1512.js:61-116`

| Scénario | Couverture |
|---|---|
| Remplacement sans mode | Oui, lignes 61-64 |
| Remplacement explicite | Oui, lignes 65-66 |
| Première saisie sans reprendre le stock | Oui, lignes 68-71 |
| Addition sur quantité existante | Oui, lignes 72-76 |
| Rejeu séquentiel de la même clé | Oui, lignes 77-78 |
| Même clé avec quantité différente | Oui, lignes 79-80 |
| Deux clés différentes en parallèle | Oui, lignes 82-86 |
| Mode invalide, clé absente ou courte | Oui, lignes 88-94 |
| Quantité négative | Oui, lignes 95-96 |
| Actualisation du paramètre et forme des droits | Oui, lignes 98-111 |
| Deux envois simultanés de la même clé | **Non** |
| Rollback après réservation | **Non** |
| Collision entre lot et ligne dans les deux sens | **Non** |
| Rejeu après une autre modification de la quantité | **Non** |
| Utilisateur sans droit de voir le déjà compté | **Non** |
| Session absente | **Non** |
| Inventaire clôturé, ligne inconnue | **Non** |
| Conservation et purge des clés | **Non** |
| Parcours réel de l’écran web de saisie | **Non** |
| Redéploiement avec nouvelle méthode EJB | **Non** |

Le `Promise.all` des lignes 84-85 utilise deux clés distinctes dans la même page et la même session. Il ne garantit ni deux sessions indépendantes ni le chevauchement des transactions à l’endroit critique.

### 6.3. Cas prioritaire susceptible d’échouer

**Gravité : bloquant — Supposé sous `REPEATABLE READ`.**

Ajouter un essai avec deux sessions indépendantes, une même ligne à 5, une même clé et une quantité de 3.

Les deux requêtes doivent partir avant la validation de la première, avec synchronisation transactionnelle si nécessaire.

Résultats exigés :

- Deux réponses HTTP 200.
- Deux réponses avec `success:1`.
- Une réponse avec `dejaTraite:false`.
- Une réponse avec `dejaTraite:true`.
- Deux quantités finales à 8 pour les utilisateurs autorisés.
- Une seule clé enregistrée.
- Une seule addition en base.

Le code actuel est susceptible de retourner un HTTP 409 pour la seconde requête. Ce cas doit être distingué du rejeu séquentiel déjà testé.

### 6.4. Restauration incomplète du paramètre par le test

**Gravité : important — Prouvé par lecture du script.**

`src/test/e2e/mobile/test-demande82-cumul-1512.js:22-29,50-53,101-105,119-127`

Le script mémorise uniquement `str_VALUE` du paramètre initial, puis supprime complètement son enregistrement avec `param(null)`.

Lorsque le paramètre existait initialement, sa recréation utilise une description, un type, un statut et des dates déterminés par le script.

La restauration finale rétablit uniquement sa valeur. Les autres colonnes d’origine sont perdues.

De plus, `IFNULL(str_VALUE, '')` confond une valeur SQL `NULL` et une chaîne vide. Le `.trim()` de la fonction `q` peut également supprimer des espaces finaux.

Le contrôle final compare la même représentation incomplète et peut donc annoncer une restauration réussie malgré ces modifications.

**Scénario reproductible :** exécuter le test sur un paramètre existant dont la date de création est ancienne ou dont la description est personnalisée. Après le test, comparer toutes les colonnes à leur valeur initiale.

**Correction recommandée :** sauvegarder et restaurer l’enregistrement complet, en conservant les valeurs nulles, les métadonnées et les dates. Réserver ce test à un banc isolé, puisque les appels réels déclenchent également la purge globale des anciennes clés.

## Conclusion et priorités

### Avant validation

1. Sécuriser la lecture du rapport après une réservation concurrente de la même clé.
2. Tester deux envois réellement simultanés de la même clé sous le niveau d’isolation du serveur cible.
3. Vérifier la purge concurrente, particulièrement avec une table de versement vide.
4. Démontrer le rollback complet après réservation.
5. Corriger la restauration du paramètre dans le test de bout en bout.
6. Confirmer ou retirer le plafond supplémentaire de `1_000_000`.

### Avant mise en officine

7. Compléter les essais de droits, de session, de clôture et de collision avec le lot.
8. Vérifier le comportement en cas de clôture concurrente.
9. Ajouter la procédure JACC à la notice de déploiement et contrôler la nouvelle méthode après déploiement.

**Bilan final :** les demandes B et C sont conformes à la lecture du code. La demande A conserve le fonctionnement historique et réalise correctement l’addition atomique. La garantie de rejeu simultané reste toutefois insuffisamment établie pour valider intégralement la demande 82.