# Seconde relecture Codex — Demande 82

**Diff examiné** `838e4ddc8..217dbe4f3`  
**Avis général** — Le correctif du faux 409 est satisfaisant. Deux réserves subsistent concernant le dépassement de capacité du cumul et la restauration du banc de test.

Relecture effectuée intégralement en lecture seule, sans exécution des tests ni modification de la base. Les résultats des essais communiqués sont pris en compte sans avoir été reproduits indépendamment.

## Synthèse

| Point | Conclusion | Gravité | Qualification |
|---|---|---|---|
| 1. Faux 409 simultané | Corrigé sur la saisie unitaire | Bloquant levé | Prouvé par le code et les essais rapportés |
| 1. Interblocage introduit par le correctif | Aucun identifié | Mineur | Analyse statique |
| 1. Interblocage lié à la purge | Risque antérieur inchangé | Important | Supposé |
| 2. Dépassement de `int_NUMBER` | Risque propre au cumul, déjà présent avant correction | Important | Prouvé arithmétiquement |
| 3. Restauration du paramètre | Correcte en déroulement nominal | Mineur | Prouvé sous conditions |
| 3. Restauration après incident | Incomplètement garantie | Important | Prouvé |
| 3. Restauration des lignes | Correcte pour les données ordinaires, réserves sur les valeurs particulières | Mineur | Prouvé par lecture |

## 1. Lecture `LOCK IN SHARE MODE`

### 1.1. Correction du faux 409

**Gravité — Bloquant levé. Prouvé par lecture du code, corroboré par les essais communiqués.**

`src/main/java/rest/service/impl/InventaireServiceImpl.java:761-780`

Le nouveau traitement effectue correctement une lecture courante verrouillée après l'échec de réservation.

```sql
SELECT lg_INVENTAIRE_ID, empreinte, rapport
FROM t_inventaire_versement
WHERE cle = ?1
LOCK IN SHARE MODE
```

Sous InnoDB en `REPEATABLE READ`, le déroulement attendu est désormais le suivant.

1. T1 réserve la clé et effectue l'addition.
2. T2 tente de réserver la même clé et attend T1.
3. T1 enregistre le rapport puis valide.
4. T2 reprend et obtient `reservee == 0`.
5. La lecture verrouillée de T2 accède au rapport validé par T1, même si son instantané initial est antérieur.
6. T2 restitue le résultat avec `dejaTraite:true`.

Le contrôle de l'empreinte est conservé. Une même clé réutilisée pour une quantité différente continue donc à produire le véritable conflit 409 attendu.

Les résultats communiqués, 8 échecs sur 8 avant correction puis 22 réussites sur 22 après correction, concordent avec cette analyse.

### 1.2. Risque d'interblocage introduit par la correction

**Gravité — Mineur. Aucun nouvel interblocage identifié par lecture.**

`src/main/java/rest/service/impl/InventaireServiceImpl.java:766-780`

Le choix du verrou partagé est approprié.

- Plusieurs transactions peuvent détenir simultanément un verrou partagé sur le même enregistrement.
- Le chemin de rejeu ne demande ensuite aucun verrou exclusif sur cet enregistrement.
- Il retourne directement la réponse enregistrée.
- Il ne réalise aucune nouvelle addition.

Il n'y a donc pas de conversion explicite de verrou partagé vers un verrou exclusif dans cette branche.

**Conclusion — Je valide le choix de `LOCK IN SHARE MODE` pour ce scénario.** Aucun changement supplémentaire de cette requête ne me paraît nécessaire.

### 1.3. Risques antérieurs toujours présents

**Gravité — Important. Supposé pour la purge, prouvé pour l'absence de correction du lot.**

`src/main/java/rest/service/impl/InventaireServiceImpl.java:194-213,757-765`

La purge globale reste exécutée avant la réservation.

```sql
DELETE FROM t_inventaire_versement
WHERE created_at < NOW() - INTERVAL 30 DAY
```

Le risque d'interblocage lié aux verrous d'intervalle reste théoriquement possible selon l'état de la table, les index et le niveau d'isolation.

Le nouveau test en rafale constitue une amélioration réelle.

`src/test/e2e/mobile/test-demande82-cumul-1512.js:132-153`

Toutefois, la rafale intervient après plusieurs réservations réussies. Elle ne couvre donc pas spécifiquement une table de versement initialement vide.

Par ailleurs, le versement en lot conserve son ancienne lecture ordinaire après échec de réservation. Le faux 409 reste théoriquement possible sur ce chemin.

Ces deux réserves sont antérieures au correctif examiné.

## 2. Retrait du plafond de 1 000 000

### 2.1. Alignement des contrôles

**Gravité — Mineur. Prouvé.**

`src/main/java/rest/service/impl/InventaireServiceImpl.java:665-667,731-734`

Les deux modes refusent désormais les mêmes quantités absentes ou négatives.

Le retrait du plafond supplémentaire est conforme à la demande initiale.

### 2.2. Dépassement de capacité propre au cumul

**Gravité — Important. Prouvé arithmétiquement. Conséquence SQL dépendante de la configuration réelle.**

Références :

- `src/main/java/dal/TInventaireFamille.java:52-53`
- `src/main/java/rest/service/impl/InventaireServiceImpl.java:678,782-790`

L'entité utilise un `Integer` Java, dont la valeur maximale est `2 147 483 647`.

Le remplacement réalise une affectation directe.

```java
ligne.setIntNUMBER(quantite);
```

L'ajout réalise une addition SQL lorsque la ligne a déjà été comptée.

```sql
ELSE int_NUMBER + ?1
```

Deux opérandes individuellement valides peuvent produire un résultat qui dépasse la capacité cible.

| Quantité existante | Saisie | Remplacer | Ajouter |
|---:|---:|---:|---:|
| 5 | 1 000 001 | 1 000 001 | 1 000 006 |
| 5 | 2 147 483 647 | 2 147 483 647 | Dépassement |
| 2 147 483 647 | 1 | 1 | Dépassement |
| 2 147 000 000 | 500 000 | 500 000 | Dépassement |

Le dernier exemple démontre que l'ancien plafond de 1 000 000 ne protégeait déjà pas contre ce risque.

**Réponse précise à la question posée :**

- Oui, l'addition présente un risque de dépassement que le remplacement d'une valeur `Integer` valide ne présente pas dans une colonne `INT` signée.
- Non, le retrait du plafond ne crée pas ce risque. Il existait déjà.
- Le retrait du plafond augmente néanmoins le nombre de situations permettant de l'atteindre en une seule saisie.

Selon le type SQL effectif et le mode SQL du serveur, le dépassement pourrait provoquer une erreur transactionnelle ou une limitation silencieuse de la valeur. Une colonne SQL plus large laisserait également subsister le risque de conversion lors du `.intValue()` de la ligne 788.

Le schéma effectif et le mode SQL du banc n'ont pas été vérifiés pendant cette relecture.

### 2.3. Recommandation

Conserver la suppression du plafond arbitraire.

Sécuriser la capacité du **résultat** directement dans l'écriture atomique, par exemple avec une condition supplémentaire adaptée à une colonne `INT` signée.

```sql
AND (
    dt_UPDATED IS NULL
    OR int_NUMBER <= 2147483647 - ?1
)
```

Le traitement devra distinguer un dépassement d'une absence de modification effective et garantir l'annulation de la réservation de clé en cas de refus.

Ajouter des essais aux limites `Integer.MAX_VALUE`, notamment avec une quantité existante positive et une nouvelle saisie de `1`.

Le test actuel de `1 000 001`, lignes 154-158 du script e2e, vérifie correctement la suppression du plafond, mais ne couvre pas cette limite technique.

## 3. Restauration du banc e2e

### 3.1. Paramètre existant

**Gravité — Mineur. Correction satisfaisante en déroulement nominal. Prouvé.**

`src/test/e2e/mobile/test-demande82-cumul-1512.js:34-40,63,177-181`

La nouvelle version corrige les défauts principaux du premier script.

| Élément | Nouvelle gestion |
|---|---|
| Paramètre initialement absent | Création temporaire puis suppression |
| Valeur SQL `NULL` | Conservation explicite |
| Chaîne vide | Distinguée de `NULL` |
| Espaces initiaux et finaux | Conservés par `HEX` et `UNHEX` |
| Apostrophes et caractères spéciaux | Conservés par représentation hexadécimale |
| Description | Aucune modification explicite |
| Type et statut | Aucune modification explicite |
| Dates | Aucune modification explicite |
| Vérification finale | Empreinte des sept colonnes sélectionnées |

Le paramètre existant n'est plus supprimé puis recréé.

**Réserve supposée** — Si `dt_UPDATED` possède une mise à jour automatique ou si un déclencheur modifie les métadonnées, le script détectera normalement la différence grâce à son empreinte, mais ne restaurera pas lui-même ces métadonnées.

En l'absence de ce comportement automatique, la correction est satisfaisante.

### 3.2. Création du paramètre avant le bloc protégé

**Gravité — Important. Prouvé.**

`src/test/e2e/mobile/test-demande82-cumul-1512.js:38-41,43-56,73,172-178`

Lorsque le paramètre est absent, le script le crée avant d'entrer dans le `try`.

Plusieurs opérations susceptibles d'échouer interviennent ensuite, notamment :

- La récupération de l'inventaire.
- La lecture des lignes.
- Le calcul de l'instantané.
- Le lancement de Chromium.
- La création de la page.

Si le lancement de Chromium échoue, le `finally` n'est jamais atteint et le paramètre temporaire reste en base.

Il s'agit d'un défaut concret introduit par la nouvelle organisation du script.

**Correction recommandée** — Déplacer la création temporaire à l'intérieur du `try`, idéalement juste avant les essais du paramètre.

### 3.3. Restauration des quatre lignes

**Gravité — Mineur pour les données ordinaires. Limites de représentation prouvées.**

`src/test/e2e/mobile/test-demande82-cumul-1512.js:26,45-48,174-175,180-181`

Le script sauvegarde puis restaure les trois colonnes modifiées par les saisies.

- `int_NUMBER`
- `dt_UPDATED`
- `str_UPDATED_ID`

La vérification finale relit ces trois colonnes.

Pour des quantités numériques renseignées et des identifiants utilisateurs ordinaires, cette restauration est cohérente.

Elle n'est toutefois pas universellement exacte.

| Cas particulier | Conséquence possible |
|---|---|
| `int_NUMBER` SQL `NULL` | `CONCAT_WS` ignore la colonne et décale les champs |
| Identifiant utilisateur littéral `NULL` | Restauration en valeur SQL `NULL` |
| Identifiant contenant `\|` | Découpage incorrect |
| Identifiant contenant une apostrophe | Requête de restauration incorrecte |
| Espaces terminaux du dernier champ | Suppression possible par `.trim()` |

La possibilité réelle de rencontrer ces données dépend des contraintes du schéma.

Pour obtenir la même robustesse que celle du paramètre, utiliser une représentation hexadécimale et des marqueurs explicites de nullité pour les champs textuels.

### 3.4. Interruption du nettoyage

**Gravité — Important. Prouvé.**

`src/test/e2e/mobile/test-demande82-cumul-1512.js:172-181`

Le nettoyage commence par :

```javascript
await b.close();
```

Une exception à cette étape empêche toutes les restaurations SQL suivantes.

De même, une seule erreur dans `L.forEach(...)` empêche la restauration des lignes restantes, le nettoyage des clés et la remise en état du paramètre.

Il faut isoler les opérations de nettoyage afin qu'une erreur de fermeture du navigateur ou de restauration d'une ligne n'empêche pas les autres restaurations.

### 3.5. Clés préexistantes

**Gravité — Important sur une base partagée. Prouvé.**

`src/test/e2e/mobile/test-demande82-cumul-1512.js:28,32,176`

Le préfixe des clés est fixe. Le script supprime toutes les clés correspondantes au commencement et à la fin de son exécution.

Toute clé préexistante portant ce préfixe est définitivement supprimée.

La purge applicative des clés de plus de 30 jours reste également active pendant les appels.

Une restauration intégrale de la base n'est donc pas garantie. Le test doit rester réservé à un banc isolé. Un préfixe unique par exécution éviterait les collisions entre essais.

### 3.6. Couverture perdue du paramètre absent

**Gravité — Mineur. Prouvé.**

`src/test/e2e/mobile/test-demande82-cumul-1512.js:119-125`

Le scénario qui vérifiait la valeur fonctionnelle de `cumulQuantite` lorsque le paramètre était absent a été retiré.

La restauration est améliorée, mais ce cas fonctionnel n'est désormais plus testé.

## Conclusion finale

| Question | Réponse |
|---|---|
| Le faux 409 est-il corrigé ? | **Oui**, pour la saisie unitaire concurrente. |
| Le verrou partagé introduit-il un interblocage ? | Aucun nouveau mécanisme d'interblocage identifié. |
| Le retrait du plafond crée-t-il un risque inédit ? | **Non**, le dépassement était déjà possible avec le plafond. |
| Le cumul présente-t-il un risque supplémentaire par rapport au remplacement ? | **Oui**, lorsque la somme dépasse la capacité cible. |
| Le paramètre est-il restauré à l'identique ? | **Oui en déroulement nominal**, sous réserve des automatismes SQL. |
| Les lignes sont-elles restaurées à l'identique ? | **Oui pour les valeurs ordinaires**, sans garantie générale en cas d'incident ou de données particulières. |

**Avis de validation — Je lève la réserve bloquante concernant le faux 409 de la saisie unitaire.** Je recommande de conserver les deux corrections applicatives du diff et de compléter la protection du cumul contre les dépassements. La priorité sur le script e2e est de garantir le nettoyage dès la première modification de la base, y compris lorsque Chromium échoue.