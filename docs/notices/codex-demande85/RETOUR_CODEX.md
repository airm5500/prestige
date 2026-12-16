# Contre-vérification — Demande 85

**Avis favorable sur le code de lecture, avec réserves importantes sur les tests et la prise en charge des emojis.**

J’ai examiné le commit `2d2b80f24` par rapport à `origin/integration/recette-2026-10-29`, ainsi que sa compatibilité avec la branche de la demande 82.

Les consignes de lecture seule ont été respectées. Aucun fichier modifié, aucune écriture en base, aucun accès à `D:\CONF`. Les conclusions distinguent les preuves statiques des comportements nécessitant une exécution sur Payara.

## Synthèse

| Point | Verdict | Gravité | Preuve |
|---|---|---|---|
| Sérialisation JSON | Implémentation correcte, fournisseur réel à confirmer | Important | Partielle |
| Sept requêtes JPQL | Conformes, aucune requête supplémentaire introduite | Mineur | Statique |
| Pagination | Ordre instable en cas d’homonymes | Important | Risque prouvé |
| Droits | Masquage correctement conservé | Mineur | Statique |
| Emojis | Incompatibilité avec `utf8mb3` | Important | Prouvée sous cette condition |
| Autres appelants | Aucune régression identifiée | Mineur | Statique |
| Compatibilité demande 82 | Fusion compatible, capacités cumulées | Mineur | Prouvée |
| Couverture des tests | Plusieurs faux positifs possibles | Important | Prouvée |
| Nettoyage E2E | Risque sur les données et droits préexistants | Important | Prouvé |

## 1. Sérialisation JSON sous Payara 5

### Clé `str_COMMENTAIRE`

**Conforme dans le code — preuve statique.**

`DetailInventaireDTO.java:90-94`

```java
@javax.json.bind.annotation.JsonbProperty("str_COMMENTAIRE")
@com.fasterxml.jackson.annotation.JsonProperty("str_COMMENTAIRE")
public String getCommentaire() {
    return commentaire == null ? "" : commentaire;
}
```

Les deux annotations portent exactement le même nom. Le champ est privé et le getter garantit une chaîne non nulle.

Le comportement correspond à celui de la route de référence dans `InventaireRessource.java:916`.

Les autres getters restent inchangés.

| Propriétés | Référence |
|---|---|
| `boolInventaire`, `id` | `DetailInventaireDTO.java:96-102` |
| `produitName`, `produitCip` | `DetailInventaireDTO.java:104-110` |
| `produitPrixAchat`, `produitPrixUni` | `DetailInventaireDTO.java:112-118` |
| `quantiteInitiale`, `quantiteSaisie` | `DetailInventaireDTO.java:120-128` |
| `dtUpdated` | `DetailInventaireDTO.java:143-145` |
| `auteurId`, `auteurLogin`, `auteurNom` | `DetailInventaireDTO.java:147-157` |

### Fournisseur réellement utilisé

**Important — probable, non confirmé en exécution.**

- `JaxRsConfig.java:15-16` ne sélectionne pas explicitement Jackson.
- `pom.xml:229-230` déclare Jackson Databind.
- `SaisieInvalide.java:147-158` contient une reconnaissance explicite de `JsonBindingProvider`, ce qui constitue un indice en faveur de JSON-B/Yasson.

JSON-B/Yasson est donc le fournisseur probable. La présence de Jackson dans les dépendances ne suffit pas à établir qu’il sérialise ces réponses.

**Lacune de validation** — `Demande85CoherenceTest.java:62,94-99` utilise exclusivement Jackson. De plus, `readTree()` et `JSON.parse()` peuvent écraser une clé dupliquée pendant le décodage.

La présence unique de la clé dans le JSON brut et la stabilité de toutes les anciennes propriétés restent à confirmer sur le serveur réel.

## 2. JPQL, DISTINCT, pagination et nombre de requêtes

### Les sept projections

**Conformes — preuve statique.**

Toutes les projections se terminent par `o.dtUPDATED, o.strCOMMENTAIRE`.

| Méthode | `InventaireServiceImpl.java` |
|---|---:|
| `fetchDetails` | 347-350 |
| `fetchDetailsUntouchedRayon` | 392-395 |
| `fetchDetailsTouchedRayon` | 437-440 |
| `fetchDetailsAll` | 482-485 |
| `fetchDetailsAllUntouched` | 525-528 |
| `fetchDetailsAllTouched` | 572-575 |
| `fetchDetailsAllEcarts` | 620-623 |

Le constructeur correspondant existe à `DetailInventaireDTO.java:76-81`. Il reprend le constructeur précédent et ajoute un dernier paramètre `String`.

Le type de la propriété persistante est bien `String` dans `TInventaireFamille.java:70`.

Aucune ambiguïté nouvelle de constructeur identifiée. La résolution effective par le fournisseur JPA reste à confirmer en exécution.

### Effet du DISTINCT

**Conforme — prouvé par la structure de la projection.**

Référence `InventaireServiceImpl.java:347-353` et projections équivalentes.

La jointure avec `tFamilleGrossisteCollection` peut produire plusieurs occurrences d’une même ligne. Le commentaire appartient à cette ligne d’inventaire, dont l’identifiant figure déjà dans la projection.

Pour un même identifiant, le commentaire est identique quelle que soit l’occurrence issue de la jointure. Son ajout ne modifie donc pas la déduplication logique.

Un coût supplémentaire de tri ou de traitement du `DISTINCT` reste possible, puisque chaque ligne projetée contient davantage de données.

### Pagination

**Important — défaut préexistant, risque reproductible.**

`InventaireServiceImpl.java:363,408,453,497,544,592,636`

```java
ORDER BY o.lgFAMILLEID.strNAME ASC
```

Le tri ne départage pas les produits portant le même nom.

Avec plusieurs produits homonymes à cheval sur deux pages, SQL ne garantit pas leur ordre relatif. Une ligne peut apparaître deux fois ou être omise entre deux lectures paginées.

`setFirstResult(page)` et `setMaxResults(maxResult)` sont correctement conservés, notamment aux lignes 375-377. `page` représente ici un décalage.

**Correction recommandée**

```java
ORDER BY o.lgFAMILLEID.strNAME ASC,
         o.lgINVENTAIREFAMILLEID ASC
```

### Nombre de requêtes SQL

**Conforme pour la demande 85 — preuve statique.**

Les sept méthodes retournent `avecAuteurs(q.getResultList())` aux lignes 380, 425, 470, 513, 560, 608 et 652.

`avecAuteurs()` charge les auteurs par lots de 1 000 identifiants, `InventaireServiceImpl.java:308-331`.

| Lignes retournées | Requêtes attendues pour les lignes et auteurs |
|---:|---:|
| 0 | 1 |
| 1 à 1 000 | 2 |
| 1 001 à 2 000 | 3 |
| 2 001 à 3 000 | 4 |

La formule est `1 + ceil(nombreDeLignes / 1000)`.

**La demande 85 ajoute zéro requête** à ce mécanisme. Le nombre total de requêtes HTTP, droits et session compris, reste à mesurer.

## 3. Droits et masquage

**Conforme — prouvé dans le code.**

`ErpRessource.java:318-325` calcule indépendamment les deux restrictions.

Les sept routes passent par `masquer()` aux lignes 335, 345-346, 357-358, 368, 379, 390 et 401.

Dans `DetailInventaireDTO.java:137-141`, cette méthode modifie uniquement `stockMasque` et `compteMasque`.

| Droits disponibles | Quantité initiale | Quantité saisie | Commentaire |
|---|---|---|---|
| Les deux | Visible | Visible | Visible |
| Stock uniquement | Visible | Masquée | Visible |
| Déjà compté uniquement | Masquée | Visible | Visible |
| Aucun | Masquée | Masquée | Visible |

Le getter du commentaire est indépendant des deux indicateurs.

Réserve mineure concernant la représentation JSON des quantités masquées. Les getters retournent `null` aux lignes 121-128. Leur omission effective dépend de la configuration du sérialiseur.

## 4. Jeu de caractères et emojis

**Important — défaut préexistant du 13/12.**

La migration `V8.5.9__commentaire_ligne_inventaire.sql:6` contient uniquement :

```sql
ALTER TABLE t_inventaire_famille
ADD COLUMN IF NOT EXISTS str_COMMENTAIRE VARCHAR(255) NULL;
```

Elle ne fixe aucun jeu de caractères. La colonne hérite du jeu de caractères par défaut de la table au moment de sa création.

Si la colonne est effectivement en `utf8mb3`, un emoji comme `😀` ne peut pas y être conservé fidèlement.

| Configuration | Comportement attendu |
|---|---|
| `utf8mb3`, mode strict | Rejet de l’écriture |
| `utf8mb3`, mode permissif | Altération possible avec avertissement |
| `utf8mb4`, connexion compatible | Conservation possible |

Le comportement du mode strict est documenté par [MariaDB — SQL_MODE](https://mariadb.com/docs/server/server-management/variables-and-modes/sql_mode).

Le chemin Java conserve les emojis :

- `InventaireRessource.java:163-176` reçoit le commentaire.
- `CommentairesInventaire.java:27-38` limite correctement la longueur à 255 points de code.
- `InventaireServiceImpl.java:1186-1189` affecte le texte à l’entité et renvoie la valeur Java.

Ce dernier point est important. La réponse est construite à partir du texte Java, sans relecture de la valeur réellement persistée.

**Scénario reproductible** — enregistrer `Carton 😀`, puis comparer le commentaire de la réponse et les octets persistés en base.

La demande 85 ne modifie ni la migration ni le chemin d’écriture. Elle expose donc une limitation antérieure.

Je n’ai pas interrogé la base pour déterminer le jeu de caractères et le mode SQL réellement actifs.

## 5. Autres appelants et compatibilité avec la demande 82

### DTO, exports et PDF

**Mineur — aucune régression identifiée.**

La recherche dans `src/main/java` retrouve les références concernées dans quatre fichiers uniquement :

- `ErpRessource.java:318-401`
- `InventaireService.java:37-54`
- `InventaireServiceImpl.java:308-655`
- `DetailInventaireDTO.java:10-164`

Les trois anciens constructeurs restent disponibles aux lignes 30, 44 et 58.

L’édition PDF utilise directement le commentaire de l’entité dans `InventaireRessource.java:222`.

Aucun autre appelant Java affecté identifié.

### Fusion avec la demande 82

**Conforme — vérification de fusion réalisée sans écriture.**

J’ai comparé la branche `PRES-/demande82-cumul-inventaire`, commit `6bef70f3e`, avec `2d2b80f24` au moyen de `git merge-tree --trivial-merge`.

Aucun conflit textuel détecté.

La demande 82 crée `capacites.cumulServeur` dans sa version de `AccountResource.java:367`.

La demande 85 récupère l’objet existant aux lignes 73-76 et ajoute sa propriété avant le retour de la réponse, ligne 381.

Le résultat attendu après fusion est bien :

```json
{
  "capacites": {
    "cumulServeur": true,
    "commentaireLigne": true
  }
}
```

Le test `Demande85CoherenceTest.java:133-158` vérifie également que les propriétés préexistantes sont conservées.

## 6. Qualité et couverture des tests

### Couverture fonctionnelle

| Cas | Couverture | Référence |
|---|---|---|
| Sans commentaire | Oui | E2E:117,124 |
| Commentaire court | Oui | E2E:118 |
| Texte supérieur à 255 | Oui | E2E:70,119 |
| Exactement 255 points de code | Oui, avec emojis | E2E:72,123 |
| Accents et emojis | Oui, dépend du stockage | E2E:71,120 |
| Effacement | Partielle | E2E:121,130-132 |
| Compté et non compté | Oui | E2E:116-126,210-215 |
| Inventaire clôturé | Statut simulé | E2E:147-155,231-232 |
| Pagination | Oui, hors homonymes garantis | E2E:175-193 |
| Retrait indépendant des droits | Oui | E2E:235-240 |
| Comparaison avec la base | Oui | E2E:38-42,143-145 |
| Comparaison avec la route web | Oui | E2E:216-227 |
| Nombre de requêtes | Facultative et imparfaite | E2E:245-261 |

E2E désigne ici `src/test/e2e/mobile/test-demande85-1512.js`.

### Faux positifs et limites identifiés

#### A. Une route vide peut passer avec succès

**Important — prouvé.**

`test-demande85-1512.js:185-205,210-215`

L’ensemble `vus` est commun aux différentes routes. La couverture de tous les identifiants est donc vérifiée globalement.

Par exemple, `detailsTouchedRayon` pourrait systématiquement retourner `[]`. Les autres routes pourraient fournir tous les identifiants nécessaires et permettre au contrôle global de réussir.

Il faut comparer les identifiants attendus et obtenus **pour chaque route et chaque rayon**.

#### B. Le masquage permanent des quantités pourrait passer

**Important — prouvé.**

`test-demande85-1512.js:199,208,235-239`

Le test vérifie l’absence des quantités interdites. Il ne vérifie pas systématiquement la présence et la valeur des quantités autorisées.

Un serveur supprimant les deux quantités pour tous les utilisateurs pourrait satisfaire ces assertions.

#### C. L’effacement peut réussir sans enregistrement initial

**Mineur — prouvé.**

`test-demande85-1512.js:129-132`

Le premier appel doit uniquement retourner HTTP 200. Aucune vérification intermédiaire en base ne garantit que le commentaire à effacer a effectivement été enregistré.

#### D. Le test Java ne valide pas réellement la JPQL

**Important — prouvé.**

`Demande85CoherenceTest.java:113-130`

Le contrôle repose sur une expression régulière appliquée au fichier source et sur la réflexion Java.

Il vérifie correctement la projection attendue et l’existence du constructeur. Il ne déclenche ni compilation JPQL par le fournisseur JPA ni exécution SQL.

#### E. Le compteur SQL peut sous-compter ou surcompter

**Important — prouvé.**

`compteur-sql.js:39-43`

```javascript
const texte = cmd === 0x17
  ? ''
  : tampon.slice(5, 4 + lg).toString('utf8').toLowerCase();
```

Pour `COM_STMT_EXECUTE`, le texte est vide. Le compteur ne peut donc pas attribuer cette exécution au motif `t_inventaire_famille`.

Une instruction préparée une fois puis exécutée plusieurs fois peut produire un comptage par motif incorrect.

Autres limites :

- Le compteur est partagé entre les connexions, lignes 24-27.
- Les requêtes concurrentes peuvent perturber les mesures.
- Le test ne contrôle pas le nombre total de requêtes, uniquement le motif, `test-demande85-1512.js:253-258`.
- L’absence de `COMPTEUR_SQL` permet de terminer sans mesurer les requêtes, lignes 259-261.
- Une page vide retournant deux requêtes est également acceptée par la première condition de la ligne 258.

Le relais constitue un indicateur utile, mais ne démontre pas à lui seul l’absence de requêtes supplémentaires.

### Nettoyage et intégrité des données

**Important — risque concret.**

#### Droits du rôle

`test-demande85-1512.js:45-55,235-241,264-265`

Le test supprime puis recrée des droits préexistants sur le rôle du compte utilisé.

Conséquences possibles :

- modification temporaire des droits d’autres utilisateurs partageant ce rôle ;
- perte d’une modification concurrente ;
- droits incomplets en cas d’interruption du processus ;
- interruption du nettoyage si `rendreDroits()` échoue dans le `finally`.

#### Suppression des inventaires

`test-demande85-1512.js:99-107,268-278`

Le tableau `crees` limite normalement les suppressions aux identifiants renvoyés lors des créations.

Cependant, la suppression de secours des lignes intervient avant toute vérification du préfixe du libellé :

```javascript
DELETE FROM t_inventaire_famille
WHERE lg_INVENTAIRE_ID = '${id}'
```

La condition `str_NAME LIKE 'ZZE2E-D85-%'` protège uniquement la suppression de l’inventaire parent, ligne 277.

En outre, les préconditions des lignes 92-94 enregistrent un échec sans interrompre le scénario, puisque `ok()` se contente d’enregistrer le résultat, ligne 26.

Le `CHECKSUM` final détecte certaines différences après coup. Il ne protège pas contre leur survenue.

**Recommandation** — réserver ce test à une base isolée et à un rôle dédié, vérifier l’appartenance de chaque inventaire au scénario avant toute suppression, et interrompre immédiatement l’exécution lorsque les préconditions échouent.

---

## Priorités avant validation définitive

| Priorité | Action |
|---|---|
| 1 | Sécuriser le nettoyage E2E et isoler les droits manipulés. |
| 2 | Confirmer le jeu de caractères réel et traiter l’incompatibilité des emojis. |
| 3 | Vérifier le JSON brut sous Payara, y compris les anciennes clés et les doublons. |
| 4 | Renforcer les assertions par route, rayon et combinaison de droits. |
| 5 | Fiabiliser le compteur SQL pour les instructions préparées. |
| 6 | Stabiliser la pagination avec l’identifiant de ligne comme second critère de tri. |

**Conclusion :** aucun défaut bloquant directement introduit par les modifications de lecture de la demande 85 n’a été identifié. Le code est cohérent avec le besoin fonctionnel et compatible avec la demande 82. La validation complète en conditions réelles reste toutefois ouverte, principalement pour la sérialisation Payara, les emojis et la fiabilité des tests E2E.
