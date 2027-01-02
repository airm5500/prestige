# Avis : NON FUSIONNABLE

Relecture effectuée sur `PRES-/stat-famille-veto-0201`, par rapport à `cdcb3f64e`, avec les fichiers non suivis demandés. Aucune modification, aucune fenêtre ouverte.

**Deux points bloquants**, dont un défaut préexistant et un problème de déploiement de la migration corrective.

## 🔴 Bloquants

### B1 — Une famille sans code peut empêcher l’affichage et l’impression

**Fichier** — `FamilleArticleServiceImpl.java:108,1173`

```java
Comparator.comparing(FamilleArticleStatDTO::getCode);
```

Le tri final ne supporte pas les codes `null`. Or `TFamillearticle.java:51` autorise cette valeur et le constructeur du DTO la conserve.

**Scénario** — Deux familles sont vendues pendant la période, dont une sans code. Le tri peut lever une `NullPointerException`, en dehors du bloc `try/catch`.

Conséquences possibles sur la route `veto` et le PDF qui appelle le même service.

C’est un défaut préexistant, toujours présent malgré la prise en charge des familles sans code dans le nouvel onglet.

**Correction recommandée** — Utiliser `Comparator.nullsFirst(Comparator.naturalOrder())` pour la comparaison des codes et ajouter un test avec plusieurs familles dont deux sans code.

### B2 — L’officine ayant déjà échoué sur la migration reste bloquée

**Fichiers** — `V7.6.41.2203__ventes_saisie_attente.sql:29-42`, `FlywayStartupBean.java:89-113`

L’ajout de `ROW_FORMAT=DYNAMIC` corrige l’instruction SQL, mais le démarrage Flyway ne retire que les traces d’échec des migrations répétables.

La migration `V7.6.41.2203` est versionnée.

**Scénario** — L’officine avec `str_PHONE_CUSTOME VARCHAR(255)` possède déjà une entrée `success = 0` dans `flyway_schema_history`. Après installation de la nouvelle version, Flyway peut toujours refuser de poursuivre avant même d’exécuter le SQL corrigé.

Ni `outOfOrder(true)` ni `validateOnMigrate(false)` ne règlent ce cas.

**Correction recommandée** — Prévoir une procédure de reprise ciblée pour cette version, avec vérification de l’état réel du schéma avant toute intervention sur l’historique. Éviter un `repair()` général automatique.

## 🟠 Importants

### I1 — Modification possible du dénominateur des pourcentages HT

**Fichier** — `FamilleArticleServiceImpl.java:195-196,1029-1031`

Avant, `totalMontantBrutHT()` calculait le total indépendamment des regroupements par famille. Désormais, le dénominateur est la somme des lignes effectivement rattachées à une famille par les jointures internes.

**Scénario** — Sans filtre famille, 900 de HT sont rattachés à une famille et 100 concernent un article sans famille article.

| Résultat | Avant | Après |
|---|---:|---:|
| Dénominateur HT | 1 000 | 900 |
| Part de la famille | 90 % | 100 % |

Le rattachement à une famille article est facultatif dans `TFamille.java:294`.

Cette divergence est plausible d’après les critères JPA supprimés. Elle reste à confirmer avec le SQL réellement produit par l’ancien fournisseur JPA et les données d’officine.

### I2 — Choix du modèle PDF incohérent pour douze mois

**Fichiers** — `Balance.java:1075-1077`, `FamilleArticleServiceImpl.java:1028-1033`

Le service utilise `ChronoUnit.MONTHS.between()`, tandis que le PDF utilise `Period.getMonths()`, qui représente la composante mensuelle résiduelle après extraction des années.

**Scénario** — Du 01/01/2026 au 01/01/2027.

- Service : 12 mois, donc sans cumul annuel.
- PDF : 1 an et 0 mois, donc modèle court avec cumul.

Défaut préexistant. Les deux traitements devraient partager la même règle de sélection.

### I3 — Les tests ne démontrent pas l’équivalence complète du PDF et du JSON

**Fichier** — `perf/test-stat-famille-veto-0201.js:64-77`

Le test vérifie plusieurs montants et les cumuls, mais le contrôle PDF se limite à la signature `%PDF` et au délai.

Un PDF qui affiche une mauvaise remise, un mauvais pourcentage ou des cumuls incorrects peut passer ce test.

Il manque notamment les contrôles suivants :

- Ventilation VO/VNO, vétérinaire et remises.
- Pourcentages HT et marge.
- Période supérieure à un mois sur l’ancien onglet.
- Période courte traversant le 31 décembre.
- Contenu chiffré du PDF.
- Filtre grossiste.

### I4 — Le test E2E identifie les familles par leur code

**Fichier** — `perf/test-stat-famille-veto-0201.js:32-37,67-70,90-102`

Le SQL groupe par identifiant, puis le dictionnaire JavaScript utilise le code comme clé.

**Scénario** — Deux familles sans code, ou deux familles partageant le même code. Une entrée écrase l’autre dans la référence SQL du test.

Le nouvel algorithme de comparaison distingue correctement ces familles par leur identifiant. Le test ne permet pas de valider ce comportement de manière fiable.

### I5 — Le test de migration ne reproduit pas un démarrage Flyway

**Fichier** — `securite/test-migration-ligne-large-0201.js:16-33`

Le test extrait l’`ALTER TABLE` et l’exécute sur des copies vides. C’est pertinent pour vérifier la largeur de ligne.

Il ne couvre toutefois pas :

- L’historique Flyway en échec.
- Une migration déjà réussie avec l’ancien checksum.
- Le passage effectif des migrations suivantes.
- La reconstruction d’une table volumineuse avec ses données et contraintes.
- La vérification explicite du format final `Dynamic`.

## 🟡 Mineurs

### M1 — La période en cours englobe aussi les dates futures

**Fichiers** — `ComparaisonPeriodes.java:69-70,115-121`, `FamilleArticleServiceImpl.java:975-978`

Le 2 janvier 2027, l’année en cours est interrogée jusqu’au 1er janvier 2028 exclu.

Une vente datée par erreur du 15 février 2027 sera comptabilisée. À préciser si la période en cours doit s’arrêter à aujourd’hui inclus.

L’exclusion de cette colonne du calcul de l’évolution est, elle, correcte.

### M2 — Fuite possible du droit temporaire pendant le test

**Fichier** — `perf/test-stat-famille-veto-0201.js:43-49,136-138`

Le droit est accordé avant l’entrée dans le `try/finally`. Si Chromium ou la création du contexte échoue, le retrait du droit n’est pas garanti.

### M3 — L’impression conserve une ouverture de fenêtre

**Fichier** — `FamilleArticleStatVetoCtr.js:115`

L’appel existant `window.open(linkUrl)` est conservé. Le nouvel onglet n’introduit pas d’ouverture de fenêtre explicite.

Si la règle « aucune fenêtre surgissante » s’applique également à l’impression dans l’application, ce comportement reste à corriger.

## Vérification fonctionnelle

| Point contrôlé | Conclusion statique |
|---|---|
| Bornes de dates inclusives | Conservées |
| Emplacement utilisateur | Conservé |
| Statut, annulation, prix positif, exclusion dépôt | Conservés |
| Recherche, famille, rayon, grossiste | Conservés |
| TTC, achat, TVA, remise | Formules conservées |
| Marge brute | Conservée |
| Ventilation VO/VNO et vétérinaire | Conservée |
| HT nul donnant 0 % | Correction correcte, `FamilleArticleStatDTO.java:467` |
| Cumul annuel brut sans déduction des remises | Conservé |
| Période supérieure ou égale à un mois entier | Même branche de calcul |
| Période courte à cheval sur deux années | Année de début conservée |
| Famille sans code | **Tri défaillant sur l’ancien onglet** |
| Champs JSON et paramètres PDF | Structure conservée |
| Comparaison 3/6 mois et 2/3 ans | Correcte |
| Période en cours facultative et hors évolution | Correcte |
| Protection contre les réponses AJAX tardives | Correcte |
| Séparation des deux grilles ExtJS | Correcte |

Pour une période courte du 20/12/2026 au 05/01/2027, le cumul reste celui de 2026, y compris pour une famille vendue uniquement en janvier qui aura un cumul nul. C’est cohérent avec le comportement antérieur, même si la règle métier mérite d’être connue.

## Risques spécifiques à Flyway

| État de la base | Conséquence attendue |
|---|---|
| Migration jamais exécutée | Le nouvel `ALTER` sera utilisé. Correction pertinente pour une table InnoDB trop large. |
| Migration déjà réussie | Pas de réexécution automatique. Le format précédent reste en place. |
| Migration déjà échouée | **Blocage persistant si la trace d’échec existe.** |
| Migration absente avec versions supérieures déjà appliquées | `outOfOrder` permet son application tardive. |
| Validation explicite ultérieure | Risque de divergence de checksum sur les bases déjà migrées. |
| Migrations suivantes | Aucun conflit direct identifié avec `DYNAMIC`. Elles restent conditionnées au succès de Flyway. |

La migration ultérieure `V8.4.6__preenregistrement_index_en_double.sql` supprime conditionnellement des index redondants. Je n’ai identifié aucune incompatibilité directe avec le nouveau format.

La reconstruction d’une grosse table reste susceptible de mobiliser du temps, de l’espace disque et des verrous.

## Vérifications réalisées et limites

- ✅ Lecture du diff et des fichiers non suivis demandés.
- ✅ Inspection des DTO, du service, du PDF et du démarrage Flyway.
- ✅ `git diff --check cdcb3f64e` sans erreur.
- ✅ `node --check` réussi sur les cinq fichiers JavaScript concernés.
- ⚪ Compilation Java et JUnit non exécutés.
- ⚪ Tests Playwright et MariaDB non exécutés, car ils écrivent des données, accordent des droits temporaires ou créent des tables.
- ⚪ Performances, plans SQL, rendu PDF et ergonomie réelle non vérifiés.

## Décision

**NON FUSIONNABLE en l’état.**

L’optimisation des sommes et des cumuls paraît globalement fidèle. Le nouvel onglet est correctement isolé et son calcul des périodes est cohérent.

Avant fusion, je retiens trois priorités :

1. Sécuriser le tri des familles sans code.
2. Garantir la reprise de l’officine ayant déjà subi l’échec Flyway.
3. Confirmer l’équivalence du dénominateur HT et compléter les contrôles de non-régression JSON/PDF.

Aucun fichier modifié pendant cette relecture.