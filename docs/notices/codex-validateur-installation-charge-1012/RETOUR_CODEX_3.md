# RETOUR_CODEX_3.md — Audit du nettoyage des carnets dépôt

**Commit contrôlé :** `6d5901bf3`  
**Date :** 15/12/2026  
**Base contrôlée :** `laborex_v1_db` — MariaDB 10.6.18  
**Mode :** lecture seule. Aucun fichier modifié, aucune écriture en base, aucun test d'écran lancé.

## Synthèse

| Point | Avis | Gravité |
|---|---|---|
| 1. Exhaustivité des identifiants | Conforme, 17 identifiants couverts | Aucune |
| 2. Ordre des suppressions | Conforme aux 6 clés étrangères vérifiées | Aucune |
| 3. Exactitude de `BINARY IN` | Conforme | Aucune |
| 3. Utilisation des index | 7 parcours complets de table | Moyenne |
| 4. Bilan de fin | Correct pour les données actuelles, avec des limites | Faible |
| 5. Autres suppressions par marque hexadécimale | Plusieurs cas à examiner | Variable |
| 6. Robustesse du contrôle de non-régression | Condition tautologique | Moyenne |
| 7. Nettoyage en cas d'échec prématuré | Nettoyage potentiellement contourné | Moyenne |

**Verdict général :** le correctif élimine le risque identifié de suppression accidentelle des UUID commençant par `e2ecd`. La liste est exhaustive et l'ordre de suppression est correct. Une amélioration des performances et du contrôle de non-régression reste recommandée.

Les chemins abrégés des sections 1 à 4, 6 et 7 sont relatifs à `src/test/e2e/carnet-depot/`.

---

## 1. Exhaustivité de la liste des identifiants

**Avis : CONFORME**  
**Gravité : aucune anomalie constatée**

J'ai comparé les identifiants construits par `semer()`, `clonerBon()` et `rattacherArticles()` avec les identifiants déclarés dans `TABLES`.

| Table | Identifiants créés, préfixe `E2ECD` omis | Nombre | Preuve de création | Preuve de nettoyage |
|---|---|---:|---|---|
| `t_tiers_payant` | `-TP-DEPOT`, `-TP-NORMAL` | 2 | `test-facturation-carnet-depot.js:20-21,29-33,107-108` | `nettoyage-carnet-depot.js:18` |
| `t_facture` | `-F-DEP-0`, `-F-DEP-1`, `-F-DEP-2`, `-F-ORD-0`, `-F-ORD-1` | 5 | `test-facturation-carnet-depot.js:22,36-46,109-113` | `nettoyage-carnet-depot.js:12-13` |
| `t_compte_client_tiers_payant` | `-CC-DEP`, `-CC-ORD` | 2 | `test-facturation-carnet-depot.js:51-64,114-115` | `nettoyage-carnet-depot.js:17` |
| `t_preenregistrement` | `-V-DEP`, `-V-ORD` | 2 | `test-facturation-carnet-depot.js:53,65-68,114-115` | `nettoyage-carnet-depot.js:16` |
| `t_preenregistrement_compte_client_tiers_payent` | `-B-DEP`, `-B-ORD` | 2 | `test-facturation-carnet-depot.js:54,69-78,114-115` | `nettoyage-carnet-depot.js:14-15` |
| `t_facture_detail` | `-FD` | 1 | `test-facturation-carnet-depot.js:84-89,116` | `nettoyage-carnet-depot.js:10` |
| `t_preenregistrement_detail` | `-PD-0`, `-PD-1` | 2 | `test-facturation-carnet-depot.js:90-101,116` | `nettoyage-carnet-depot.js:11` |
| **Total** | | **17** | | |

### Vérifications particulières

- `NB_FACTURES_DEPOT` vaut bien `3`. La boucle produit les indices `0`, `1` et `2`.
- Les deux appels à `clonerBon()` utilisent exclusivement les suffixes `DEP` et `ORD`.
- `rattacherArticles()` est appelé une seule fois, pour `DEP`.
- La sélection des produits comporte `LIMIT 2`. Les indices attendus sont donc `0` et `1` pour des références produits au format normal.
- Les valeurs `str_CODE_FACTURE`, `str_REF_BON`, `P_KEY` et `str_REF` sont des attributs ou des références des lignes déjà recensées.
- Les tables temporaires de clonage ne constituent pas des données persistantes supplémentaires.

### Risque d'évolution

La liste des identifiants est maintenue séparément du code qui les construit.

Une modification future de `NB_FACTURES_DEPOT`, du nombre de produits ou des suffixes pourrait rendre le nettoyage incomplet.

**Preuves**

- `test-facturation-carnet-depot.js:22,92-97,105-116`
- `nettoyage-carnet-depot.js:9-19`

**Recommandation :** ajouter un contrôle indépendant de concordance entre les identifiants produits et les identifiants autorisés au nettoyage.

---

## 2. Respect des clés étrangères

**Avis : CONFORME**  
**Gravité : aucune anomalie constatée**

L'ordre de suppression est défini par le tableau `TABLES`, puis conservé par `map()` et `forEach()`.

**Preuves**

- `nettoyage-carnet-depot.js:9-19,26-27`
- `test-facturation-carnet-depot.js:24-26`

J'ai interrogé en lecture seule `information_schema.KEY_COLUMN_USAGE` sur `laborex_v1_db`.

Les six relations effectivement déclarées entre les sept tables concernées respectent l'ordre suivant.

| Table enfant | Colonne de référence | Table parent | Positions de suppression | Résultat |
|---|---|---|---|---|
| `t_facture_detail` | `lg_FACTURE_ID` | `t_facture` | 1 avant 3 | OK |
| `t_preenregistrement_detail` | `lg_PREENREGISTREMENT_ID` | `t_preenregistrement` | 2 avant 5 | OK |
| `t_facture` | `tiersPayant` | `t_tiers_payant` | 3 avant 7 | OK |
| `t_preenregistrement_compte_client_tiers_payent` | `lg_PREENREGISTREMENT_ID` | `t_preenregistrement` | 4 avant 5 | OK |
| `t_preenregistrement_compte_client_tiers_payent` | `lg_COMPTE_CLIENT_TIERS_PAYANT_ID` | `t_compte_client_tiers_payant` | 4 avant 6 | OK |
| `t_compte_client_tiers_payant` | `lg_TIERS_PAYANT_ID` | `t_tiers_payant` | 6 avant 7 | OK |

Les affectations réalisées pendant le clonage concordent avec ces relations.

**Preuves complémentaires**

- Facture vers tiers payant : `test-facturation-carnet-depot.js:42-43`
- Compte vers tiers payant : `test-facturation-carnet-depot.js:61-62`
- Bon vers vente et compte : `test-facturation-carnet-depot.js:70-71`
- Détail de facture vers facture : `test-facturation-carnet-depot.js:87-88`
- Détail de vente vers vente : `test-facturation-carnet-depot.js:97-98`

La relation métier portée par `t_facture_detail.P_KEY` est également respectée, puisque le détail de facture est supprimé avant la vente.

**Conclusion :** aucun changement d'ordre nécessaire pour les données créées par ce test.

---

## 3. Exactitude de la comparaison binaire et utilisation des index

### 3.1. Exactitude

**Avis : CONFORME**  
**Gravité : aucune anomalie constatée**

La condition produite est de la forme suivante.

```sql
WHERE BINARY lg_PREENREGISTREMENT_ID
      IN ('E2ECD-V-DEP', 'E2ECD-V-ORD')
```

**Preuve :** `nettoyage-carnet-depot.js:21-27`.

Les sept colonnes contrôlées sur la base locale sont des clés primaires `VARCHAR(40)` avec la collation `utf8mb3_general_ci`.

La conversion `BINARY` impose une comparaison octet par octet et rend significatifs la casse et les espaces finaux.

Vérification exécutée en lecture seule sur MariaDB 10.6.18.

```sql
SELECT
    BINARY 'a' IN ('A'),
    BINARY 'a ' IN ('a');
```

| Comparaison | Résultat obtenu |
|---|---:|
| `BINARY 'a' IN ('A')` | 0 |
| `BINARY 'a ' IN ('a')` | 0 |

Conséquences pour le nettoyage :

| Valeur de la clé | Suppression attendue |
|---|---|
| `E2ECD-V-DEP` | Oui |
| `e2ecd-v-dep` | Non |
| `E2ECD-V-DEP ` | Non |
| `E2ECD-V-DEP-SUITE` | Non |
| `E2ECD-V-INCONNU` | Non |
| UUID commençant par `e2ecd` | Non |

Le problème de collision ayant motivé le commit est corrigé.

### 3.2. Utilisation des index

**Avis : DÉGRADATION CONFIRMÉE**  
**Gravité : moyenne**

L'application de `BINARY` directement sur la colonne empêche ici MariaDB d'utiliser l'index pour rechercher directement les identifiants.

**Preuve :** `nettoyage-carnet-depot.js:22-23`.

J'ai effectué des `EXPLAIN DELETE` en lecture seule sur les sept requêtes générées. Ces commandes analysent le plan sans exécuter la suppression.

| Table | Type d'accès | Index choisi | Lignes estimées |
|---|---|---|---:|
| `t_facture_detail` | `ALL` | Aucun | 66 393 |
| `t_preenregistrement_detail` | `ALL` | Aucun | 882 576 |
| `t_facture` | `ALL` | Aucun | 4 499 |
| `t_preenregistrement_compte_client_tiers_payent` | `ALL` | Aucun | 78 021 |
| `t_preenregistrement` | `ALL` | Aucun | 472 995 |
| `t_compte_client_tiers_payant` | `ALL` | Aucun | 29 918 |
| `t_tiers_payant` | `ALL` | Aucun | 607 |
| **Total estimé par nettoyage** | | | **1 535 009** |

Le nettoyage est appelé avant le semis et à la fin du scénario.

**Preuves**

- `test-facturation-carnet-depot.js:105-106`
- `test-facturation-carnet-depot.js:338-340`

Cela représente environ **3,07 millions de lignes estimées pour les deux nettoyages**, hors bilan final, pour seulement 17 identifiants recherchés.

Ces chiffres correspondent aux estimations de l'optimiseur. Aucun temps réel de suppression n'a été mesuré.

### 3.3. Correction recommandée

Combiner une présélection indexable et une vérification binaire exacte.

```sql
WHERE lg_PREENREGISTREMENT_ID
      IN ('E2ECD-V-DEP', 'E2ECD-V-ORD')
  AND BINARY lg_PREENREGISTREMENT_ID
      IN ('E2ECD-V-DEP', 'E2ECD-V-ORD')
```

Proposition pour `nettoyage-carnet-depot.js:22-24` :

```javascript
function condition(t) {
  const liste = t.ids.map(id => "'" + id + "'").join(',');
  return 'BINARY ' + t.cle + ' IN (' + liste + ')'
    + ' AND ' + t.cle + ' IN (' + liste + ')';
}
```

La première condition conserve la sécurité actuelle. La seconde fournit une condition exploitable par l'optimiseur.

La variante avec la présélection ordinaire placée en premier a été contrôlée par `EXPLAIN DELETE` sur les sept tables.

| Table | Accès actuel | Accès avec double condition | Lignes estimées après optimisation |
|---|---|---|---:|
| `t_facture_detail` | `ALL` | `range` | 1 |
| `t_preenregistrement_detail` | `ALL` | `range` | 2 |
| `t_facture` | `ALL` | `range` | 5 |
| `t_preenregistrement_compte_client_tiers_payent` | `ALL` | `range` | 2 |
| `t_preenregistrement` | `ALL` | `range` | 2 |
| `t_compte_client_tiers_payant` | `ALL` | `range` | 2 |
| `t_tiers_payant` | `ALL` | `range` | 2 |
| **Total** | | | **16** |

Les sept plans observés utilisent alors un index.

Pour `t_preenregistrement_detail`, MariaDB choisit l'index nommé `lg_PREENREGISTREMENT_DETAIL_ID`. Pour les six autres tables, il choisit `PRIMARY`.

**Recommandation :** conserver impérativement la condition binaire lors de cette optimisation.

---

## 4. Fiabilité du bilan de fin

**Avis : correct pour le scénario actuel, avec des limites**  
**Gravité : faible**

Le bilan utilise la condition suivante.

```sql
WHERE cle LIKE BINARY 'E2ECD-%'
```

**Preuve :** `test-facturation-carnet-depot.js:341-344`.

### 4.1. Protection contre les UUID réels

Le bilan impose simultanément :

- la casse exacte `E2ECD` ;
- un tiret immédiatement après les cinq caractères ;
- une recherche depuis le début de la valeur.

Un UUID standard possède huit caractères avant son premier tiret.

Par conséquent, même un UUID écrit en majuscules commençant par `E2ECD` ne correspond normalement pas au motif `E2ECD-%`.

Le défaut de l'ancien nettoyage ne se reproduit donc pas dans ce bilan.

### 4.2. Faux rouge possible

Une ligne extérieure au scénario pourrait posséder un identifiant comme :

```text
E2ECD-AUTRE-TEST
```

Cette ligne serait :

- conservée par le nettoyage exact ;
- comptée par le bilan ;
- signalée comme une donnée restante.

Cela peut notamment arriver avec un autre scénario partageant la même marque ou une ancienne version du test ayant créé d'autres identifiants.

**Preuves**

- Liste fermée de suppression : `nettoyage-carnet-depot.js:9-23`
- Contrôle élargi par préfixe : `test-facturation-carnet-depot.js:342-344`

Ce comportement constitue également une protection utile contre les oublis futurs dans la liste des identifiants.

### 4.3. Faux vert possible

Le bilan peut devenir insuffisant dans les situations suivantes.

| Situation | Détection |
|---|---|
| Identifiant actuel oublié dans la liste, table toujours contrôlée | Oui |
| Nouvel identifiant `E2ECD-...` dans une table déjà recensée | Oui |
| Nouvelle table créée par le scénario et absente de `TABLES` | Non |
| Identifiant créé avec une autre casse | Non |
| Identifiant créé avec un autre préfixe | Non |
| Donnée indirectement créée avec un UUID généré par le serveur | Non |

La principale faiblesse est le partage du même inventaire de tables entre la suppression et le bilan.

**Preuves**

- `nettoyage-carnet-depot.js:9-19`
- `test-facturation-carnet-depot.js:342`

Si une table entière disparaît accidentellement de `TABLES`, les deux mécanismes l'ignorent.

### 4.4. Recommandation

Conserver le bilan par préfixe binaire, qui apporte une détection supplémentaire des identifiants oubliés.

Ajouter idéalement deux résultats distincts :

1. Nombre d'identifiants exacts du scénario encore présents.
2. Nombre d'identifiants portant la marque `E2ECD-` mais absents de la liste autorisée.

Cela permettrait de distinguer les échecs de suppression des données marquées d'origine inconnue.

Ne jamais supprimer automatiquement les identifiants inconnus détectés par le second contrôle.

---

## 5. Autres tests utilisant un `LIKE` insensible à la casse sur une marque hexadécimale

**Avis : plusieurs occurrences à examiner**  
**Gravité : variable selon la colonne et les restrictions complémentaires**

Recherche effectuée dans les fichiers suivis du dépôt, avec examen des motifs littéraux et des marques construites par variables JavaScript.

Les chemins suivants sont relatifs à `src/test/e2e/`.

### 5.1. Suppressions par préfixe hexadécimal alphabétique

| Fichier et ligne | Table / colonne | Motif | Gravité |
|---|---|---|---|
| `retours/test-rh-pointage.js:30` | `t_pointage_modele.marque` | `LIKE 'E2E%'` | Moyenne |
| `retours/test-client-standard.js:35` | `t_client.str_LAST_NAME` | `LIKE 'E2E%'` | Faible |

#### `retours/test-rh-pointage.js:30`

```sql
DELETE FROM t_pointage_modele
WHERE marque LIKE 'E2E%'
```

La marque `E2E` est exclusivement hexadécimale.

La colonne locale utilise `utf8mb3_general_ci`. Le motif peut donc également sélectionner des marques commençant par `e2e`, `E2e` ou `e2E`.

Aucune restriction complémentaire ne limite cette suppression sur la ligne concernée.

#### `retours/test-client-standard.js:35`

```sql
DELETE FROM t_client
WHERE str_TELEPHONE IN (...)
  AND str_LAST_NAME LIKE 'E2E%'
```

La colonne `str_LAST_NAME` utilise également `utf8mb3_general_ci`.

La restriction supplémentaire sur les deux numéros de téléphone réduit le risque de collision.

### 5.2. Suppressions dans les journaux par sous-chaîne hexadécimale

| Fichier et ligne | Marque | Colonne | Gravité |
|---|---|---|---|
| `audits/test-ecran-stock-entree-bl.js:24-25,56` | `E2EA06` | `t_event_log.str_DESCRIPTION` | Moyenne |
| `retours/test-demande59-bl-recu.js:38,90` | `E2ED59A` ou `E2ED59B` + 5 chiffres | `t_event_log.str_DESCRIPTION` | Faible |
| `retours/test-etiquettes-apres-entree.js:20,39` | `E2EEAE` + 6 chiffres | `t_event_log.str_DESCRIPTION` | Faible |

La colonne `t_event_log.str_DESCRIPTION` utilise `utf8mb3_general_ci` sur la base contrôlée.

#### `audits/test-ecran-stock-entree-bl.js:56`

```sql
DELETE FROM t_event_log
WHERE dt_CREATED >= ...
  AND str_DESCRIPTION LIKE '%E2EA06%'
```

La recherche porte sur une sous-chaîne fixe de six caractères hexadécimaux, susceptible d'apparaître dans une référence ou un UUID inclus dans la description.

Le filtre temporel limite les lignes concernées aux événements récents.

#### `retours/test-demande59-bl-recu.js:38,90`

Les deux références sont construites avec des lettres hexadécimales et cinq chiffres issus de l'horodatage.

```javascript
const REF1 = 'E2ED59A' + String(Date.now()).slice(-5);
const REF2 = 'E2ED59B' + String(Date.now()).slice(-5);
```

Le nettoyage utilise ces références dans des recherches `LIKE '%...%'`.

La longueur des références et la restriction temporelle réduisent fortement la probabilité d'une collision.

#### `retours/test-etiquettes-apres-entree.js:20,39`

Même principe avec :

```javascript
const REF = 'E2EEAE' + String(Date.now()).slice(-6);
```

La marque complète comporte douze caractères hexadécimaux.

### 5.3. Cas numériques à signaler séparément

Les chiffres seuls appartiennent également à l'alphabet hexadécimal. La casse n'a cependant aucun effet sur ces motifs.

| Fichier et ligne | Table / colonne | Motif |
|---|---|---|
| `campagnes/test-campagnes-parametres-0825.js:21` | `whatsapp_discussion.numero` | `2299000091%` |
| `campagnes/test-campagnes-repondu.js:36` | `whatsapp_discussion.numero` | `010099100%` |
| `campagnes/test-campagnes-suivi.js:25` | `whatsapp_discussion.numero` | `2299000090%` |

**Gravité : à apprécier selon la réservation effective des plages téléphoniques de test.**

Ces requêtes peuvent sélectionner plusieurs numéros partageant un préfixe. Elles présentent un risque de suppression trop large si ces plages contiennent des numéros réels.

### 5.4. Conclusion de la recherche

Je n'ai identifié aucun autre `DELETE` présentant exactement la combinaison dangereuse du défaut initial :

- recherche par préfixe exclusivement hexadécimal ;
- comparaison insensible à la casse ;
- application directe à une colonne d'identifiants UUID ;
- absence de séparateur protecteur.

Les cinq occurrences alphabétiques recensées concernent des marques métier, des noms ou des descriptions de journaux. Les trois occurrences numériques concernent des numéros de téléphone.

Les motifs tels que `E2E-...`, `ZZE2E...` ou les marques contenant des lettres hors de `A-F` ont été écartés de cette catégorie lorsqu'ils ne pouvaient pas correspondre au début d'un UUID standard.

Cette conclusion repose sur l'analyse statique des requêtes et des constructions de marques identifiables dans le dépôt. Elle ne garantit pas la détection de toutes les requêtes SQL assemblées dynamiquement à l'exécution.

Aucun de ces tests n'a été modifié ou exécuté.

---

## 6. Observation supplémentaire — Contrôle de non-régression tautologique

**Avis : contrôle insuffisamment indépendant**  
**Gravité : moyenne**

**Preuve :** `test-nettoyage-carnet-depot.js:24-28`.

Le contrôle actuel construit la condition suivante.

```javascript
const cond = ancien
  ? t.cle + " LIKE '" + N.MARQUE + "%'"
  : N.condition(t);

const etranger = Number(q(
  'SELECT COUNT(*) FROM ' + t.table
  + ' WHERE (' + cond + ')'
  + ' AND NOT (' + N.condition(t) + ')'
));
```

En mode normal, `cond` et `N.condition(t)` sont identiques.

La requête revient donc à :

```sql
SELECT COUNT(*)
FROM une_table
WHERE condition
  AND NOT (condition)
```

Cette expression ne peut sélectionner aucune ligne.

Même si `N.condition(t)` devenait incorrecte, les deux côtés évolueraient ensemble et le compteur resterait nul.

Les trois premiers contrôles apportent néanmoins une protection partielle :

- vérification du préfixe ;
- vérification des doublons ;
- vérification de la forme des requêtes et de l'absence de `LIKE`.

**Preuve :** `test-nettoyage-carnet-depot.js:17-22`.

Ils ne garantissent pas que la condition SQL sélectionne exclusivement les identifiants prévus.

### Recommandation

Construire un résultat attendu indépendant du générateur SQL testé.

Par exemple :

1. Exécuter uniquement un `SELECT` reprenant la condition de nettoyage.
2. Récupérer les identifiants sélectionnés sous forme hexadécimale avec `HEX(cle)`.
3. Comparer chaque résultat en JavaScript à un ensemble indépendant d'identifiants attendus.
4. Ajouter des cas synthétiques sans écriture en base pour vérifier les différences de casse, les espaces finaux, les suffixes et les UUID.

Le contrôle pourrait ainsi détecter une régression même lorsque la base locale ne contient aucun UUID correspondant à l'ancienne marque.

---

## 7. Observation supplémentaire — Nettoyage en cas d'échec prématuré

**Avis : risque de données résiduelles**  
**Gravité : moyenne**

Le semis commence avant l'entrée dans le bloc `try`.

**Preuve :** `test-facturation-carnet-depot.js:120-141`.

```javascript
(async () => {
  semer();
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage(...);

  // Connexion et attentes...

  try {
```

Le nettoyage final se trouve dans le `finally`.

**Preuve :** `test-facturation-carnet-depot.js:338-345`.

```javascript
} finally {
  await b.close();
  nettoyer();
  // Bilan...
}
```

Trois situations peuvent laisser des données persistantes :

1. Une insertion échoue après plusieurs insertions réussies dans `semer()`.
2. Le lancement du navigateur, la navigation ou la connexion échoue avant le `try`.
3. `await b.close()` lève une exception avant l'appel à `nettoyer()`.

Le nettoyage initial de l'exécution suivante peut récupérer ces données, sous réserve que cette exécution ait lieu et que les identifiants soient toujours recensés.

### Recommandation

Englober le semis et l'initialisation du navigateur dans le `try`, puis protéger l'appel au nettoyage par un `finally` indépendant de la fermeture du navigateur.

Structure indicative :

```javascript
let b;

try {
  semer();
  b = await ENV_E2E.lancer(chromium);

  // Initialisation et scénarios.
} finally {
  try {
    if (b) await b.close();
  } finally {
    nettoyer();

    // Bilan de nettoyage.
  }
}
```

Cette modification améliorerait la récupération après une exception JavaScript. Elle ne couvrirait pas une interruption brutale du processus.

---

## 8. Résultats des contrôles exécutés

### 8.1. Nouvelle condition

Commande exécutée :

```text
node src/test/e2e/carnet-depot/test-nettoyage-carnet-depot.js
```

**Résultat : 10/10 PASS**

### 8.2. Ancienne condition

Commande exécutée :

```text
node src/test/e2e/carnet-depot/test-nettoyage-carnet-depot.js --ancien
```

**Résultat : 10/10 PASS**

### 8.3. Comparaison des résultats

| Table | Nouvelle condition, lignes étrangères | Ancienne condition, lignes étrangères |
|---|---:|---:|
| `t_facture_detail` | 0 | 0 |
| `t_preenregistrement_detail` | 0 | 0 |
| `t_facture` | 0 | 0 |
| `t_preenregistrement_compte_client_tiers_payent` | 0 | 0 |
| `t_preenregistrement` | 0 | 0 |
| `t_compte_client_tiers_payant` | 0 | 0 |
| `t_tiers_payant` | 0 | 0 |

**Interprétation :** la copie locale `laborex_v1_db` ne présente actuellement aucune ligne étrangère détectée par l'ancienne condition.

Le succès de `--ancien` sur cette base ne démontre pas la sécurité de l'ancien nettoyage.

Les collisions historiques mentionnées pour `appaul` et `leana` sont documentées dans `nettoyage-carnet-depot.js:1-5`. Elles n'ont pas été reproduites sur ces bases pendant cet audit.

Le succès du contrôle normal doit également être interprété en tenant compte de la tautologie décrite au point 6.

### 8.4. Autres vérifications réalisées

| Contrôle | Résultat |
|---|---|
| Commit courant | `6d5901bf3` |
| Version MariaDB | `10.6.18-MariaDB` |
| Inventaire des identifiants | 17 sur 17 |
| Relations étrangères entre les tables | 6 sur 6 conformes |
| Comparaison binaire de casse | Conforme |
| Comparaison binaire d'espace final | Conforme |
| Plans actuels de suppression | 7 accès `ALL` |
| Plans avec double condition | 7 accès `range` |
| Écritures en base | Aucune |
| Tests d'écran | Aucun |
| Fichiers modifiés | Aucun |

---

## 9. Priorités recommandées

| Priorité | Action | Justification |
|---|---|---|
| P1 | Conserver la liste exacte et la comparaison binaire | Protection contre les suppressions accidentelles |
| P1 | Rendre indépendant le contrôle de non-régression | Éviter les faux succès systématiques |
| P2 | Ajouter la présélection indexable | Réduire les parcours complets des tables volumineuses |
| P2 | Étendre la portée du `try/finally` | Garantir le nettoyage après les erreurs récupérables |
| P2 | Examiner `test-rh-pointage.js:30` et `test-ecran-stock-entree-bl.js:56` | Réduire les suppressions par marque courte |
| P3 | Distinguer les résidus connus des marques inconnues dans le bilan | Faciliter le diagnostic |
| P3 | Examiner les autres motifs recensés au point 5 | Prévention des collisions futures |

## Conclusion

**Avis favorable sur le correctif de sécurité du commit `6d5901bf3`, avec réserves sur les performances et la robustesse des contrôles.**

Les 17 identifiants attendus sont couverts. Les six contraintes référentielles vérifiées sont respectées. La comparaison binaire protège correctement contre les différences de casse, les espaces finaux et les collisions avec les UUID réels.

Les principales améliorations concernent les sept parcours complets de table, le caractère tautologique du contrôle SQL en mode normal et la possibilité de laisser des données après une erreur survenant avant le bloc `try`.

Aucune modification du dépôt ni aucune suppression en base n'a été effectuée.
34 487
# RETOUR_CODEX_3.md — Audit du nettoyage des carnets dépôt

**Commit contrôlé :** `6d5901bf3`  
**Date :** 15/12/2026  
**Base contrôlée :** `laborex_v1_db` — MariaDB 10.6.18  
**Mode :** lecture seule. Aucun fichier modifié, aucune écriture en base, aucun test d'écran lancé.

## Synthèse

| Point | Avis | Gravité |
|---|---|---|
| 1. Exhaustivité des identifiants | Conforme, 17 identifiants couverts | Aucune |
| 2. Ordre des suppressions | Conforme aux 6 clés étrangères vérifiées | Aucune |
| 3. Exactitude de `BINARY IN` | Conforme | Aucune |
| 3. Utilisation des index | 7 parcours complets de table | Moyenne |
| 4. Bilan de fin | Correct pour les données actuelles, avec des limites | Faible |
| 5. Autres suppressions par marque hexadécimale | Plusieurs cas à examiner | Variable |
| 6. Robustesse du contrôle de non-régression | Condition tautologique | Moyenne |
| 7. Nettoyage en cas d'échec prématuré | Nettoyage potentiellement contourné | Moyenne |

**Verdict général :** le correctif élimine le risque identifié de suppression accidentelle des UUID commençant par `e2ecd`. La liste est exhaustive et l'ordre de suppression est correct. Une amélioration des performances et du contrôle de non-régression reste recommandée.

Les chemins abrégés des sections 1 à 4, 6 et 7 sont relatifs à `src/test/e2e/carnet-depot/`.

---

## 1. Exhaustivité de la liste des identifiants

**Avis : CONFORME**  
**Gravité : aucune anomalie constatée**

J'ai comparé les identifiants construits par `semer()`, `clonerBon()` et `rattacherArticles()` avec les identifiants déclarés dans `TABLES`.

| Table | Identifiants créés, préfixe `E2ECD` omis | Nombre | Preuve de création | Preuve de nettoyage |
|---|---|---:|---|---|
| `t_tiers_payant` | `-TP-DEPOT`, `-TP-NORMAL` | 2 | `test-facturation-carnet-depot.js:20-21,29-33,107-108` | `nettoyage-carnet-depot.js:18` |
| `t_facture` | `-F-DEP-0`, `-F-DEP-1`, `-F-DEP-2`, `-F-ORD-0`, `-F-ORD-1` | 5 | `test-facturation-carnet-depot.js:22,36-46,109-113` | `nettoyage-carnet-depot.js:12-13` |
| `t_compte_client_tiers_payant` | `-CC-DEP`, `-CC-ORD` | 2 | `test-facturation-carnet-depot.js:51-64,114-115` | `nettoyage-carnet-depot.js:17` |
| `t_preenregistrement` | `-V-DEP`, `-V-ORD` | 2 | `test-facturation-carnet-depot.js:53,65-68,114-115` | `nettoyage-carnet-depot.js:16` |
| `t_preenregistrement_compte_client_tiers_payent` | `-B-DEP`, `-B-ORD` | 2 | `test-facturation-carnet-depot.js:54,69-78,114-115` | `nettoyage-carnet-depot.js:14-15` |
| `t_facture_detail` | `-FD` | 1 | `test-facturation-carnet-depot.js:84-89,116` | `nettoyage-carnet-depot.js:10` |
| `t_preenregistrement_detail` | `-PD-0`, `-PD-1` | 2 | `test-facturation-carnet-depot.js:90-101,116` | `nettoyage-carnet-depot.js:11` |
| **Total** | | **17** | | |

### Vérifications particulières

- `NB_FACTURES_DEPOT` vaut bien `3`. La boucle produit les indices `0`, `1` et `2`.
- Les deux appels à `clonerBon()` utilisent exclusivement les suffixes `DEP` et `ORD`.
- `rattacherArticles()` est appelé une seule fois, pour `DEP`.
- La sélection des produits comporte `LIMIT 2`. Les indices attendus sont donc `0` et `1` pour des références produits au format normal.
- Les valeurs `str_CODE_FACTURE`, `str_REF_BON`, `P_KEY` et `str_REF` sont des attributs ou des références des lignes déjà recensées.
- Les tables temporaires de clonage ne constituent pas des données persistantes supplémentaires.

### Risque d'évolution

La liste des identifiants est maintenue séparément du code qui les construit.

Une modification future de `NB_FACTURES_DEPOT`, du nombre de produits ou des suffixes pourrait rendre le nettoyage incomplet.

**Preuves**

- `test-facturation-carnet-depot.js:22,92-97,105-116`
- `nettoyage-carnet-depot.js:9-19`

**Recommandation :** ajouter un contrôle indépendant de concordance entre les identifiants produits et les identifiants autorisés au nettoyage.

---

## 2. Respect des clés étrangères

**Avis : CONFORME**  
**Gravité : aucune anomalie constatée**

L'ordre de suppression est défini par le tableau `TABLES`, puis conservé par `map()` et `forEach()`.

**Preuves**

- `nettoyage-carnet-depot.js:9-19,26-27`
- `test-facturation-carnet-depot.js:24-26`

J'ai interrogé en lecture seule `information_schema.KEY_COLUMN_USAGE` sur `laborex_v1_db`.

Les six relations effectivement déclarées entre les sept tables concernées respectent l'ordre suivant.

| Table enfant | Colonne de référence | Table parent | Positions de suppression | Résultat |
|---|---|---|---|---|
| `t_facture_detail` | `lg_FACTURE_ID` | `t_facture` | 1 avant 3 | OK |
| `t_preenregistrement_detail` | `lg_PREENREGISTREMENT_ID` | `t_preenregistrement` | 2 avant 5 | OK |
| `t_facture` | `tiersPayant` | `t_tiers_payant` | 3 avant 7 | OK |
| `t_preenregistrement_compte_client_tiers_payent` | `lg_PREENREGISTREMENT_ID` | `t_preenregistrement` | 4 avant 5 | OK |
| `t_preenregistrement_compte_client_tiers_payent` | `lg_COMPTE_CLIENT_TIERS_PAYANT_ID` | `t_compte_client_tiers_payant` | 4 avant 6 | OK |
| `t_compte_client_tiers_payant` | `lg_TIERS_PAYANT_ID` | `t_tiers_payant` | 6 avant 7 | OK |

Les affectations réalisées pendant le clonage concordent avec ces relations.

**Preuves complémentaires**

- Facture vers tiers payant : `test-facturation-carnet-depot.js:42-43`
- Compte vers tiers payant : `test-facturation-carnet-depot.js:61-62`
- Bon vers vente et compte : `test-facturation-carnet-depot.js:70-71`
- Détail de facture vers facture : `test-facturation-carnet-depot.js:87-88`
- Détail de vente vers vente : `test-facturation-carnet-depot.js:97-98`

La relation métier portée par `t_facture_detail.P_KEY` est également respectée, puisque le détail de facture est supprimé avant la vente.

**Conclusion :** aucun changement d'ordre nécessaire pour les données créées par ce test.

---

## 3. Exactitude de la comparaison binaire et utilisation des index

### 3.1. Exactitude

**Avis : CONFORME**  
**Gravité : aucune anomalie constatée**

La condition produite est de la forme suivante.

```sql
WHERE BINARY lg_PREENREGISTREMENT_ID
      IN ('E2ECD-V-DEP', 'E2ECD-V-ORD')
```

**Preuve :** `nettoyage-carnet-depot.js:21-27`.

Les sept colonnes contrôlées sur la base locale sont des clés primaires `VARCHAR(40)` avec la collation `utf8mb3_general_ci`.

La conversion `BINARY` impose une comparaison octet par octet et rend significatifs la casse et les espaces finaux.

Vérification exécutée en lecture seule sur MariaDB 10.6.18.

```sql
SELECT
    BINARY 'a' IN ('A'),
    BINARY 'a ' IN ('a');
```

| Comparaison | Résultat obtenu |
|---|---:|
| `BINARY 'a' IN ('A')` | 0 |
| `BINARY 'a ' IN ('a')` | 0 |

Conséquences pour le nettoyage :

| Valeur de la clé | Suppression attendue |
|---|---|
| `E2ECD-V-DEP` | Oui |
| `e2ecd-v-dep` | Non |
| `E2ECD-V-DEP ` | Non |
| `E2ECD-V-DEP-SUITE` | Non |
| `E2ECD-V-INCONNU` | Non |
| UUID commençant par `e2ecd` | Non |

Le problème de collision ayant motivé le commit est corrigé.

### 3.2. Utilisation des index

**Avis : DÉGRADATION CONFIRMÉE**  
**Gravité : moyenne**

L'application de `BINARY` directement sur la colonne empêche ici MariaDB d'utiliser l'index pour rechercher directement les identifiants.

**Preuve :** `nettoyage-carnet-depot.js:22-23`.

J'ai effectué des `EXPLAIN DELETE` en lecture seule sur les sept requêtes générées. Ces commandes analysent le plan sans exécuter la suppression.

| Table | Type d'accès | Index choisi | Lignes estimées |
|---|---|---|---:|
| `t_facture_detail` | `ALL` | Aucun | 66 393 |
| `t_preenregistrement_detail` | `ALL` | Aucun | 882 576 |
| `t_facture` | `ALL` | Aucun | 4 499 |
| `t_preenregistrement_compte_client_tiers_payent` | `ALL` | Aucun | 78 021 |
| `t_preenregistrement` | `ALL` | Aucun | 472 995 |
| `t_compte_client_tiers_payant` | `ALL` | Aucun | 29 918 |
| `t_tiers_payant` | `ALL` | Aucun | 607 |
| **Total estimé par nettoyage** | | | **1 535 009** |

Le nettoyage est appelé avant le semis et à la fin du scénario.

**Preuves**

- `test-facturation-carnet-depot.js:105-106`
- `test-facturation-carnet-depot.js:338-340`

Cela représente environ **3,07 millions de lignes estimées pour les deux nettoyages**, hors bilan final, pour seulement 17 identifiants recherchés.

Ces chiffres correspondent aux estimations de l'optimiseur. Aucun temps réel de suppression n'a été mesuré.

### 3.3. Correction recommandée

Combiner une présélection indexable et une vérification binaire exacte.

```sql
WHERE lg_PREENREGISTREMENT_ID
      IN ('E2ECD-V-DEP', 'E2ECD-V-ORD')
  AND BINARY lg_PREENREGISTREMENT_ID
      IN ('E2ECD-V-DEP', 'E2ECD-V-ORD')
```

Proposition pour `nettoyage-carnet-depot.js:22-24` :

```javascript
function condition(t) {
  const liste = t.ids.map(id => "'" + id + "'").join(',');
  return 'BINARY ' + t.cle + ' IN (' + liste + ')'
    + ' AND ' + t.cle + ' IN (' + liste + ')';
}
```

La première condition conserve la sécurité actuelle. La seconde fournit une condition exploitable par l'optimiseur.

La variante avec la présélection ordinaire placée en premier a été contrôlée par `EXPLAIN DELETE` sur les sept tables.

| Table | Accès actuel | Accès avec double condition | Lignes estimées après optimisation |
|---|---|---|---:|
| `t_facture_detail` | `ALL` | `range` | 1 |
| `t_preenregistrement_detail` | `ALL` | `range` | 2 |
| `t_facture` | `ALL` | `range` | 5 |
| `t_preenregistrement_compte_client_tiers_payent` | `ALL` | `range` | 2 |
| `t_preenregistrement` | `ALL` | `range` | 2 |
| `t_compte_client_tiers_payant` | `ALL` | `range` | 2 |
| `t_tiers_payant` | `ALL` | `range` | 2 |
| **Total** | | | **16** |

Les sept plans observés utilisent alors un index.

Pour `t_preenregistrement_detail`, MariaDB choisit l'index nommé `lg_PREENREGISTREMENT_DETAIL_ID`. Pour les six autres tables, il choisit `PRIMARY`.

**Recommandation :** conserver impérativement la condition binaire lors de cette optimisation.

---

## 4. Fiabilité du bilan de fin

**Avis : correct pour le scénario actuel, avec des limites**  
**Gravité : faible**

Le bilan utilise la condition suivante.

```sql
WHERE cle LIKE BINARY 'E2ECD-%'
```

**Preuve :** `test-facturation-carnet-depot.js:341-344`.

### 4.1. Protection contre les UUID réels

Le bilan impose simultanément :

- la casse exacte `E2ECD` ;
- un tiret immédiatement après les cinq caractères ;
- une recherche depuis le début de la valeur.

Un UUID standard possède huit caractères avant son premier tiret.

Par conséquent, même un UUID écrit en majuscules commençant par `E2ECD` ne correspond normalement pas au motif `E2ECD-%`.

Le défaut de l'ancien nettoyage ne se reproduit donc pas dans ce bilan.

### 4.2. Faux rouge possible

Une ligne extérieure au scénario pourrait posséder un identifiant comme :

```text
E2ECD-AUTRE-TEST
```

Cette ligne serait :

- conservée par le nettoyage exact ;
- comptée par le bilan ;
- signalée comme une donnée restante.

Cela peut notamment arriver avec un autre scénario partageant la même marque ou une ancienne version du test ayant créé d'autres identifiants.

**Preuves**

- Liste fermée de suppression : `nettoyage-carnet-depot.js:9-23`
- Contrôle élargi par préfixe : `test-facturation-carnet-depot.js:342-344`

Ce comportement constitue également une protection utile contre les oublis futurs dans la liste des identifiants.

### 4.3. Faux vert possible

Le bilan peut devenir insuffisant dans les situations suivantes.

| Situation | Détection |
|---|---|
| Identifiant actuel oublié dans la liste, table toujours contrôlée | Oui |
| Nouvel identifiant `E2ECD-...` dans une table déjà recensée | Oui |
| Nouvelle table créée par le scénario et absente de `TABLES` | Non |
| Identifiant créé avec une autre casse | Non |
| Identifiant créé avec un autre préfixe | Non |
| Donnée indirectement créée avec un UUID généré par le serveur | Non |

La principale faiblesse est le partage du même inventaire de tables entre la suppression et le bilan.

**Preuves**

- `nettoyage-carnet-depot.js:9-19`
- `test-facturation-carnet-depot.js:342`

Si une table entière disparaît accidentellement de `TABLES`, les deux mécanismes l'ignorent.

### 4.4. Recommandation

Conserver le bilan par préfixe binaire, qui apporte une détection supplémentaire des identifiants oubliés.

Ajouter idéalement deux résultats distincts :

1. Nombre d'identifiants exacts du scénario encore présents.
2. Nombre d'identifiants portant la marque `E2ECD-` mais absents de la liste autorisée.

Cela permettrait de distinguer les échecs de suppression des données marquées d'origine inconnue.

Ne jamais supprimer automatiquement les identifiants inconnus détectés par le second contrôle.

---

## 5. Autres tests utilisant un `LIKE` insensible à la casse sur une marque hexadécimale

**Avis : plusieurs occurrences à examiner**  
**Gravité : variable selon la colonne et les restrictions complémentaires**

Recherche effectuée dans les fichiers suivis du dépôt, avec examen des motifs littéraux et des marques construites par variables JavaScript.

Les chemins suivants sont relatifs à `src/test/e2e/`.

### 5.1. Suppressions par préfixe hexadécimal alphabétique

| Fichier et ligne | Table / colonne | Motif | Gravité |
|---|---|---|---|
| `retours/test-rh-pointage.js:30` | `t_pointage_modele.marque` | `LIKE 'E2E%'` | Moyenne |
| `retours/test-client-standard.js:35` | `t_client.str_LAST_NAME` | `LIKE 'E2E%'` | Faible |

#### `retours/test-rh-pointage.js:30`

```sql
DELETE FROM t_pointage_modele
WHERE marque LIKE 'E2E%'
```

La marque `E2E` est exclusivement hexadécimale.

La colonne locale utilise `utf8mb3_general_ci`. Le motif peut donc également sélectionner des marques commençant par `e2e`, `E2e` ou `e2E`.

Aucune restriction complémentaire ne limite cette suppression sur la ligne concernée.

#### `retours/test-client-standard.js:35`

```sql
DELETE FROM t_client
WHERE str_TELEPHONE IN (...)
  AND str_LAST_NAME LIKE 'E2E%'
```

La colonne `str_LAST_NAME` utilise également `utf8mb3_general_ci`.

La restriction supplémentaire sur les deux numéros de téléphone réduit le risque de collision.

### 5.2. Suppressions dans les journaux par sous-chaîne hexadécimale

| Fichier et ligne | Marque | Colonne | Gravité |
|---|---|---|---|
| `audits/test-ecran-stock-entree-bl.js:24-25,56` | `E2EA06` | `t_event_log.str_DESCRIPTION` | Moyenne |
| `retours/test-demande59-bl-recu.js:38,90` | `E2ED59A` ou `E2ED59B` + 5 chiffres | `t_event_log.str_DESCRIPTION` | Faible |
| `retours/test-etiquettes-apres-entree.js:20,39` | `E2EEAE` + 6 chiffres | `t_event_log.str_DESCRIPTION` | Faible |

La colonne `t_event_log.str_DESCRIPTION` utilise `utf8mb3_general_ci` sur la base contrôlée.

#### `audits/test-ecran-stock-entree-bl.js:56`

```sql
DELETE FROM t_event_log
WHERE dt_CREATED >= ...
  AND str_DESCRIPTION LIKE '%E2EA06%'
```

La recherche porte sur une sous-chaîne fixe de six caractères hexadécimaux, susceptible d'apparaître dans une référence ou un UUID inclus dans la description.

Le filtre temporel limite les lignes concernées aux événements récents.

#### `retours/test-demande59-bl-recu.js:38,90`

Les deux références sont construites avec des lettres hexadécimales et cinq chiffres issus de l'horodatage.

```javascript
const REF1 = 'E2ED59A' + String(Date.now()).slice(-5);
const REF2 = 'E2ED59B' + String(Date.now()).slice(-5);
```

Le nettoyage utilise ces références dans des recherches `LIKE '%...%'`.

La longueur des références et la restriction temporelle réduisent fortement la probabilité d'une collision.

#### `retours/test-etiquettes-apres-entree.js:20,39`

Même principe avec :

```javascript
const REF = 'E2EEAE' + String(Date.now()).slice(-6);
```

La marque complète comporte douze caractères hexadécimaux.

### 5.3. Cas numériques à signaler séparément

Les chiffres seuls appartiennent également à l'alphabet hexadécimal. La casse n'a cependant aucun effet sur ces motifs.

| Fichier et ligne | Table / colonne | Motif |
|---|---|---|
| `campagnes/test-campagnes-parametres-0825.js:21` | `whatsapp_discussion.numero` | `2299000091%` |
| `campagnes/test-campagnes-repondu.js:36` | `whatsapp_discussion.numero` | `010099100%` |
| `campagnes/test-campagnes-suivi.js:25` | `whatsapp_discussion.numero` | `2299000090%` |

**Gravité : à apprécier selon la réservation effective des plages téléphoniques de test.**

Ces requêtes peuvent sélectionner plusieurs numéros partageant un préfixe. Elles présentent un risque de suppression trop large si ces plages contiennent des numéros réels.

### 5.4. Conclusion de la recherche

Je n'ai identifié aucun autre `DELETE` présentant exactement la combinaison dangereuse du défaut initial :

- recherche par préfixe exclusivement hexadécimal ;
- comparaison insensible à la casse ;
- application directe à une colonne d'identifiants UUID ;
- absence de séparateur protecteur.

Les cinq occurrences alphabétiques recensées concernent des marques métier, des noms ou des descriptions de journaux. Les trois occurrences numériques concernent des numéros de téléphone.

Les motifs tels que `E2E-...`, `ZZE2E...` ou les marques contenant des lettres hors de `A-F` ont été écartés de cette catégorie lorsqu'ils ne pouvaient pas correspondre au début d'un UUID standard.

Cette conclusion repose sur l'analyse statique des requêtes et des constructions de marques identifiables dans le dépôt. Elle ne garantit pas la détection de toutes les requêtes SQL assemblées dynamiquement à l'exécution.

Aucun de ces tests n'a été modifié ou exécuté.

---

## 6. Observation supplémentaire — Contrôle de non-régression tautologique

**Avis : contrôle insuffisamment indépendant**  
**Gravité : moyenne**

**Preuve :** `test-nettoyage-carnet-depot.js:24-28`.

Le contrôle actuel construit la condition suivante.

```javascript
const cond = ancien
  ? t.cle + " LIKE '" + N.MARQUE + "%'"
  : N.condition(t);

const etranger = Number(q(
  'SELECT COUNT(*) FROM ' + t.table
  + ' WHERE (' + cond + ')'
  + ' AND NOT (' + N.condition(t) + ')'
));
```

En mode normal, `cond` et `N.condition(t)` sont identiques.

La requête revient donc à :

```sql
SELECT COUNT(*)
FROM une_table
WHERE condition
  AND NOT (condition)
```

Cette expression ne peut sélectionner aucune ligne.

Même si `N.condition(t)` devenait incorrecte, les deux côtés évolueraient ensemble et le compteur resterait nul.

Les trois premiers contrôles apportent néanmoins une protection partielle :

- vérification du préfixe ;
- vérification des doublons ;
- vérification de la forme des requêtes et de l'absence de `LIKE`.

**Preuve :** `test-nettoyage-carnet-depot.js:17-22`.

Ils ne garantissent pas que la condition SQL sélectionne exclusivement les identifiants prévus.

### Recommandation

Construire un résultat attendu indépendant du générateur SQL testé.

Par exemple :

1. Exécuter uniquement un `SELECT` reprenant la condition de nettoyage.
2. Récupérer les identifiants sélectionnés sous forme hexadécimale avec `HEX(cle)`.
3. Comparer chaque résultat en JavaScript à un ensemble indépendant d'identifiants attendus.
4. Ajouter des cas synthétiques sans écriture en base pour vérifier les différences de casse, les espaces finaux, les suffixes et les UUID.

Le contrôle pourrait ainsi détecter une régression même lorsque la base locale ne contient aucun UUID correspondant à l'ancienne marque.

---

## 7. Observation supplémentaire — Nettoyage en cas d'échec prématuré

**Avis : risque de données résiduelles**  
**Gravité : moyenne**

Le semis commence avant l'entrée dans le bloc `try`.

**Preuve :** `test-facturation-carnet-depot.js:120-141`.

```javascript
(async () => {
  semer();
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage(...);

  // Connexion et attentes...

  try {
```

Le nettoyage final se trouve dans le `finally`.

**Preuve :** `test-facturation-carnet-depot.js:338-345`.

```javascript
} finally {
  await b.close();
  nettoyer();
  // Bilan...
}
```

Trois situations peuvent laisser des données persistantes :

1. Une insertion échoue après plusieurs insertions réussies dans `semer()`.
2. Le lancement du navigateur, la navigation ou la connexion échoue avant le `try`.
3. `await b.close()` lève une exception avant l'appel à `nettoyer()`.

Le nettoyage initial de l'exécution suivante peut récupérer ces données, sous réserve que cette exécution ait lieu et que les identifiants soient toujours recensés.

### Recommandation

Englober le semis et l'initialisation du navigateur dans le `try`, puis protéger l'appel au nettoyage par un `finally` indépendant de la fermeture du navigateur.

Structure indicative :

```javascript
let b;

try {
  semer();
  b = await ENV_E2E.lancer(chromium);

  // Initialisation et scénarios.
} finally {
  try {
    if (b) await b.close();
  } finally {
    nettoyer();

    // Bilan de nettoyage.
  }
}
```

Cette modification améliorerait la récupération après une exception JavaScript. Elle ne couvrirait pas une interruption brutale du processus.

---

## 8. Résultats des contrôles exécutés

### 8.1. Nouvelle condition

Commande exécutée :

```text
node src/test/e2e/carnet-depot/test-nettoyage-carnet-depot.js
```

**Résultat : 10/10 PASS**

### 8.2. Ancienne condition

Commande exécutée :

```text
node src/test/e2e/carnet-depot/test-nettoyage-carnet-depot.js --ancien
```

**Résultat : 10/10 PASS**

### 8.3. Comparaison des résultats

| Table | Nouvelle condition, lignes étrangères | Ancienne condition, lignes étrangères |
|---|---:|---:|
| `t_facture_detail` | 0 | 0 |
| `t_preenregistrement_detail` | 0 | 0 |
| `t_facture` | 0 | 0 |
| `t_preenregistrement_compte_client_tiers_payent` | 0 | 0 |
| `t_preenregistrement` | 0 | 0 |
| `t_compte_client_tiers_payant` | 0 | 0 |
| `t_tiers_payant` | 0 | 0 |

**Interprétation :** la copie locale `laborex_v1_db` ne présente actuellement aucune ligne étrangère détectée par l'ancienne condition.

Le succès de `--ancien` sur cette base ne démontre pas la sécurité de l'ancien nettoyage.

Les collisions historiques mentionnées pour `appaul` et `leana` sont documentées dans `nettoyage-carnet-depot.js:1-5`. Elles n'ont pas été reproduites sur ces bases pendant cet audit.

Le succès du contrôle normal doit également être interprété en tenant compte de la tautologie décrite au point 6.

### 8.4. Autres vérifications réalisées

| Contrôle | Résultat |
|---|---|
| Commit courant | `6d5901bf3` |
| Version MariaDB | `10.6.18-MariaDB` |
| Inventaire des identifiants | 17 sur 17 |
| Relations étrangères entre les tables | 6 sur 6 conformes |
| Comparaison binaire de casse | Conforme |
| Comparaison binaire d'espace final | Conforme |
| Plans actuels de suppression | 7 accès `ALL` |
| Plans avec double condition | 7 accès `range` |
| Écritures en base | Aucune |
| Tests d'écran | Aucun |
| Fichiers modifiés | Aucun |

---

## 9. Priorités recommandées

| Priorité | Action | Justification |
|---|---|---|
| P1 | Conserver la liste exacte et la comparaison binaire | Protection contre les suppressions accidentelles |
| P1 | Rendre indépendant le contrôle de non-régression | Éviter les faux succès systématiques |
| P2 | Ajouter la présélection indexable | Réduire les parcours complets des tables volumineuses |
| P2 | Étendre la portée du `try/finally` | Garantir le nettoyage après les erreurs récupérables |
| P2 | Examiner `test-rh-pointage.js:30` et `test-ecran-stock-entree-bl.js:56` | Réduire les suppressions par marque courte |
| P3 | Distinguer les résidus connus des marques inconnues dans le bilan | Faciliter le diagnostic |
| P3 | Examiner les autres motifs recensés au point 5 | Prévention des collisions futures |

## Conclusion

**Avis favorable sur le correctif de sécurité du commit `6d5901bf3`, avec réserves sur les performances et la robustesse des contrôles.**

Les 17 identifiants attendus sont couverts. Les six contraintes référentielles vérifiées sont respectées. La comparaison binaire protège correctement contre les différences de casse, les espaces finaux et les collisions avec les UUID réels.

Les principales améliorations concernent les sept parcours complets de table, le caractère tautologique du contrôle SQL en mode normal et la possibilité de laisser des données après une erreur survenant avant le bloc `try`.

Aucune modification du dépôt ni aucune suppression en base n'a été effectuée.
