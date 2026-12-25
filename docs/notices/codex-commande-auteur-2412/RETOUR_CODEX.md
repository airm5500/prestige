# Relecture du commit `35edd0bbf`

**Avis défavorable à la mise en production en l’état.** Le contrôle commun à la création est pertinent, mais le script peut supprimer fonctionnellement une commande réelle et le test de modification du prix peut réussir alors que l’opération a échoué.

Relecture effectuée en lecture seule. Aucun fichier modifié, aucun script SQL exécuté.

## 1. Anomalies critiques

### C1 — Une commande réelle peut être classée DOUBLON

**Gravité critique · Introduit**

`outils/officine/commandes-sans-utilisateur.sql:31-51,78-82`

Le classement repose sur trois critères uniquement.

- Même grossiste.
- Écart inférieur ou égal à 48 heures.
- Mêmes identifiants produits et quantités.

**Preuve par contre-exemple**

| Commande | Date | Produit | Quantité | Utilisateur |
|---|---|---|---:|---|
| A, reçue | 22 décembre, 9 h | Doliprane | 10 | Paul |
| B, réellement renouvelée | 23 décembre, 15 h | Doliprane | 10 | NULL |

La commande B sera classée `DOUBLON`, même si elle correspond à un nouvel approvisionnement légitime.

Le script ne vérifie ni les références commerciales, ni les prix, ni l'origine de la commande, ni les échanges PharmaML. Il accepte également une commande jumelle postérieure.

L'en-tête et toutes les lignes de B passent à `delete`.

**Correction recommandée** — Rattacher les commandes à l'utilisateur système et présenter les doublons potentiels pour validation humaine. Réserver la suppression automatique aux cas disposant d'une preuve technique d'identité.

### C2 — Une modification concurrente peut provoquer une correction partielle

**Gravité critique · Introduit**

`outils/officine/commandes-sans-utilisateur.sql:31-51,70-83`

Le classement est calculé avant `START TRANSACTION`.

De plus, les deux mises à jour ne possèdent pas les mêmes conditions.

- Ligne 80, l'en-tête est modifié uniquement si son utilisateur est toujours NULL.
- Ligne 82, les détails sont supprimés sans vérifier cette condition.

**Scénario reproductible**

1. Le script classe une commande en `DOUBLON`.
2. Un utilisateur intervient et lui attribue un auteur.
3. La première mise à jour ignore la commande.
4. La seconde supprime néanmoins toutes ses lignes.
5. Le `COMMIT` valide cette incohérence.

Une réception ou une modification des quantités entre le classement et la correction présente également un risque.

**Correction recommandée** — Verrouiller et revalider les commandes concernées dans la transaction, puis modifier uniquement les lignes des commandes effectivement corrigées.

### C3 — Le test E2E peut supprimer des données étrangères au test

**Gravité critique · Introduit**

`src/test/e2e/commande/test-commande-toujours-un-auteur-2412.js:19-35,105-106`

La fonction `nouvelles()` sélectionne toutes les commandes créées depuis le début du test et absentes de l'inventaire initial.

Le nettoyage effectue ensuite des `DELETE` physiques sur ces commandes et leurs lignes.

Une commande créée simultanément par un autre test ou un utilisateur entre donc dans le périmètre de suppression.

Autre problème, si `zz_commandes_sans_utilisateur` existe avant le test, le retour arrière exécuté ligne 106 restaure aussi les anciennes sauvegardes puis supprime cette table.

**Correction recommandée** — Mémoriser exclusivement les identifiants créés par le scénario et refuser son démarrage si la table de sauvegarde existe déjà.

## 2. Anomalies applicatives

### A1 — La modification du prix par en-têtes peut toujours échouer

**Gravité élevée · Préexistant, correction incomplète**

- `CommandeRessource.java:366-377`
- `OrderServiceImpl.java:1169-1191`
- `AuthenticationFilter.java:178-182`

Le filtre renseigne l'utilisateur issu des en-têtes dans `SessionHelperService`. La route de modification récupère uniquement celui de la session HTTP.

Le nouveau code retrouve correctement un auteur pour la commande, mais la variable locale `user` reste NULL.

La ligne 1189 exécute ensuite :

```java
user.getStrFIRSTNAME() + " " + user.getStrLASTNAME()
```

Une `NullPointerException` est donc possible, même après la nouvelle affectation de l'auteur. Les appels de journalisation et d'historisation reçoivent également cet utilisateur NULL.

La ressource intercepte l'exception et répond **HTTP 200 avec `success:false`**.

**Correction recommandée** — Résoudre l'utilisateur effectif dès l'entrée de la méthode et l'utiliser uniformément pour l'ensemble des opérations.

### A2 — Le test du prix peut donner un faux succès

**Gravité élevée · Introduit**

`test-commande-toujours-un-auteur-2412.js:65-66`

Le test vérifie seulement :

```javascript
m2.s === 200 && auteur(id) === MOI
```

Or, en cas d'échec transactionnel, la commande conserve son auteur initial et la route retourne HTTP 200.

Les deux conditions sont satisfaites malgré l'échec.

De plus, le prix transmis reprend le prix initial du produit.

**Correction recommandée** — Utiliser un prix différent, vérifier `success === true`, puis relire le prix enregistré et l'auteur en base.

### A3 — La garantie ne couvre pas toutes les modifications

**Gravité élevée · Préexistant, protection incomplète**

- `AuteurCommandeListener.java:19-26`
- `TOrder.java:67-69,183-185`

L'écouteur utilise uniquement `@PrePersist`. Il ne contrôle pas les mises à jour d'une entité existante.

La relation utilisateur reste nullable dans le mapping JPA. Une entité existante dont l'auteur devient NULL peut donc encore être enregistrée par `merge()`.

Je n'ai pas identifié dans les affectations directes examinées un deuxième chemin actif effaçant explicitement l'auteur après la correction. La garantie générale reste néanmoins absente.

**Correction recommandée** — Ajouter un contrôle adapté aux mises à jour et envisager une contrainte en base après assainissement des données existantes.

### A4 — Mauvais utilisateur possible lorsque session et en-têtes divergent

**Gravité élevée · Préexistant, non corrigé**

- `AuthenticationFilter.java:178-201`
- `CommandeRessource.java:425-428,508-511`
- `AuteurCommandeListener.java:21-23`
- `OrderServiceImpl.java:1180-1181`

Le filtre privilégie l'identité déclarée par les en-têtes acceptés. Plusieurs routes privilégient encore l'utilisateur de la session HTTP.

Si une session appartient à A et que les en-têtes authentifient B, l'écouteur conserve A puisque l'auteur transmis est déjà renseigné.

Le test couvre séparément les deux modes de connexion, sans tester leur coexistence.

**Correction recommandée** — Employer une source d'identité cohérente avec celle retenue par le filtre d'authentification.

### A5 — PharmaML dépend de l'existence de l'utilisateur système

**Gravité élevée · Risque introduit sous condition**

`PharmaMlServiceImpl.java:2257-2262`

Lorsqu'une réponse à une commande de rupture est relevée hors requête, le code recherche l'utilisateur `00`.

Si celui-ci est absent, les deux sources d'utilisateur sont NULL et le nouvel écouteur refuse `em.persist(order)`.

La commande fournisseur peut alors avoir déjà été transmise.

**Nuance importante** — Le traitement différé utilise `REQUIRES_NEW` ligne 579. L'acquittement intervient après l'application de la réponse, lignes 553-565. Je n'ai donc pas établi de perte définitive du message différé dans ce scénario. Le traitement peut toutefois rester bloqué.

**Correction recommandée** — Garantir l'existence du compte système et tester explicitement le traitement différé avec et sans ce compte.

## 3. Autres risques du script SQL

| Gravité | Lignes | Origine | Constat |
|---|---:|---|---|
| Élevée | 65-77,89-93 | Introduit | `INSERT IGNORE` conserve une ancienne sauvegarde si la clé existe déjà. Le retour arrière peut restaurer un état obsolète. |
| Élevée | 89-93 | Introduit | Le retour arrière écrase sans condition les auteurs et statuts modifiés depuis la correction. Il supprime ensuite toute la sauvegarde. |
| Élevée | 89-93 | Introduit | Les deux restaurations ne sont pas encadrées par une transaction. Une erreur intermédiaire peut laisser une restauration partielle. |
| Élevée | 33-34,40-41 | Introduit | L'empreinte inclut toutes les lignes, y compris celles déjà supprimées, sans distinguer leur statut. Deux commandes commercialement différentes peuvent avoir la même empreinte. |
| Moyenne | 49-51 | Introduit | Le classement ignore `recu`. Une commande reçue conservant un statut `passed` ou `pharma`, sans BL associé, peut être classée `DOUBLON`. |
| Moyenne | 57-62 | Introduit | La requête de présentation sélectionne plusieurs colonnes non agrégées en regroupant uniquement par `c.id`. Elle est incompatible avec `ONLY_FULL_GROUP_BY`. |
| Moyenne | 28-30,67 | Introduit | Les noms `utf8mb3` et `utf8mb3_general_ci` compromettent la compatibilité avec les anciennes versions MariaDB 10.x. |

MariaDB documente le renommage de `utf8` en `utf8mb3` à partir de la version 10.6.1. Le dépôt contient déjà des migrations utilisant cette dénomination, ce qui doit être rapproché des versions réellement déployées. [Documentation MariaDB](https://mariadb.com/resources/blog/announcing-mariadb-server-10-6-1-beta/)

Pour les collations, les colonnes temporaires `id` et `grossiste` imposent `utf8mb3_general_ci`, tandis que d'autres colonnes héritent des paramètres de la base. Une incompatibilité reste possible selon le schéma installé. Je ne peux pas confirmer un conflit effectif sans les définitions des tables de l'officine.

## 4. Déclencheurs et indicateurs produits

**Fonctionnement confirmé par lecture statique.**

Fichiers examinés :

- `V8.4.2__etat_commande_fiche.sql:77-109`
- `V8.4.8__indicateur_ajout_sans_verrou_intervalle.sql:85-107`
- `R__proc_indicateur_sugges.sql:39-56`

Les changements de statut de la commande et de ses détails provoquent le recalcul de `int_ORERSTATUS` et `b_CODEINDICATEUR`.

La procédure exclut les commandes supprimées et prend en compte les autres commandes actives.

Conséquences :

- Le simple rattachement d'un utilisateur ne nécessite pas de recalcul.
- La suppression d'un doublon peut effectivement libérer ses produits.
- Un faux doublon peut libérer à tort un produit réellement commandé.
- Les mises à jour du script ne joignent pas directement `t_famille`. Je n'ai pas identifié de conflit évident de type erreur 1442 dans ces instructions.

Le retour arrière réexécute les déclencheurs. Il recalcule les indicateurs selon les données présentes au moment de la restauration. Il ne garantit donc pas la restitution exacte de leurs anciennes valeurs.

## 5. Défaut supplémentaire du nettoyage E2E

**Gravité moyenne · Introduit**

`test-commande-toujours-un-auteur-2412.js:18,32,51,115`

Le test sauvegarde uniquement `str_VALUE`, puis force :

```sql
str_VALUE = '1', str_STATUT = 'enable'
```

Le nettoyage restaure uniquement `str_VALUE`.

Si le paramètre était initialement désactivé, il reste activé après le test. Le bilan final ne détecte pas cette différence.

## 6. Bilan de couverture

| Point demandé | Résultat |
|---|---|
| Créations JPA ordinaires | Protection commune présente |
| Modification sans auteur | Garantie incomplète |
| Anciennes pages et imports | Aucun refus légitime supplémentaire démontré |
| Borne et mobile | Aucun chemin défaillant confirmé par lecture statique |
| Attribution incorrecte | Possible avec session et en-têtes divergents |
| PharmaML | Blocage possible si `00` absent |
| Faux doublons | Démontré |
| Correction partielle | Démontrée par scénario concurrent |
| Retour arrière exact | Non garanti |
| Déclencheurs | Cohérents avec la suppression fonctionnelle |
| Compatibilité MariaDB 10.x | Incomplète |
| Fiabilité du test E2E | Plusieurs défauts confirmés |

## Conclusion

Je recommande de bloquer en priorité :

1. **La suppression automatique des doublons présumés.**
2. **La correction SQL sans revalidation transactionnelle.**
3. **Le nettoyage E2E susceptible de supprimer des commandes étrangères au test.**
4. **Le faux succès du changement de prix par en-têtes.**

Le principe de l'écouteur JPA est à conserver. Il constitue une bonne première protection, mais le commit ne garantit pas encore qu'une commande aura toujours un auteur valide sur l'ensemble de son cycle de vie.

**Périmètre de vérification** — Analyse statique du dernier commit et des chemins associés. Aucun essai applicatif ni test MariaDB exécuté, conformément à la consigne de lecture seule.