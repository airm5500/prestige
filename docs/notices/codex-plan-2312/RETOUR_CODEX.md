# Rapport de contre-vérification du plan du 23/12/2026

**Branche annoncée** — `PRES-/plan-2312`  
**Base vérifiée** — `613a6ea47`  
**Périmètre** — modifications locales du `git diff`, nouveaux fichiers signalés par `git status`, appelants et dépendances concernés.

La vérification a été effectuée **en lecture seule**. Aucun fichier modifié, aucune commande de construction lancée, aucune écriture en base. Les tests proposés ci-dessous sont des tests de confirmation à exécuter. Je ne les présente pas comme déjà réussis.

Les fichiers `Suggestion*Ressource.java` et `SuggestionImpl.java` ont été exclus conformément aux consignes.

## 1. Synthèse

**Avis général — corrections nécessaires avant validation du plan.**

Les changements transactionnels vont globalement dans le bon sens. En revanche, trois anomalies fonctionnelles introduites méritent une correction prioritaire.

| Réf. | Anomalie | Origine | Gravité |
|---|---|---|---|
| EMP-01 | Basculement de toute l'officine avec une recherche `%` | INTRODUIT | Critique |
| EMP-02 | Basculement sur une recherche différente de celle affichée | PRÉEXISTANT, aggravé | Élevée |
| UBI-01 | Établissement attribué sur une simple correspondance de préfixe | INTRODUIT | Élevée |
| TIK-01 | La carte bancaire déclenche également les copies supplémentaires | INTRODUIT | Élevée |
| UBI-02 | Lecture hors limites d'une ligne historique de 10 colonnes non reconnue | PRÉEXISTANT | Moyenne |
| CPL-01 | Retour fournisseur potentiellement validé sans ses lignes | PRÉEXISTANT | Élevée |
| CPL-02 | Retour dépôt susceptible de produire un stock négatif | PRÉEXISTANT | Élevée |
| GRP-01 | Une erreur de lecture apparaît comme une liste vide normale | INTRODUIT | Moyenne |
| TEST-01 | Le test des emplacements laisse une affectation secondaire incorrecte | INTRODUIT | Élevée |
| TEST-02 | Le test de coupure peut interrompre une transaction étrangère | INTRODUIT | Critique sur base partagée |
| TEST-03 | Nettoyage des commandes incomplet et compteur potentiellement régressif | INTRODUIT | Élevée |
| TEST-04 | Le test de règlement emploie de vraies factures sans restauration complète | INTRODUIT | Élevée |

La qualification « introduit » porte sur le diff contrôlé. Les défauts préexistants sont distingués pour éviter d'imputer au plan des comportements déjà présents dans la base.

---

# 2. Import des BL UBIPHARM

## 2.1. Vérification des colonnes

Fichiers examinés notamment :

- `src/main/java/fileupload/FormatUbipharm.java`
- `src/main/java/fileupload/FileFormaManager.java`
- `src/main/java/fileupload/DecoupageBl.java`
- `src/main/java/fileupload/NumeroBlImport.java`
- `src/main/java/rest/CommandeRessource.java`

La normalisation des colonnes est cohérente pour les dispositions annoncées, sous réserve que l'en-tête soit correctement reconnu.

| Information | 10 colonnes sans établissement ni UG | 15 colonnes sans établissement ni UG | 17 colonnes avec établissement et UG |
|---|---|---|---|
| Établissement | Nom du fichier | Nom du fichier | A |
| Facture | A | A | B |
| Numéro de ligne | B | B | C |
| CIP | C | C | D |
| Libellé | D | D | E |
| Quantité commandée | E | E | F |
| UG | 0 | 0 | G |
| Quantité livrée | F | F | H |
| Prix de cession | G | G | I |
| Prix public | H | H | J |
| Numéro de commande | I | I | K |
| TVA | J | J | L |
| Autres codes | Absents | K à O | M à Q |

### Points jugés sains

`FormatUbipharm.java:60-70` ajoute l'établissement en première position et insère ensuite les UG à l'indice 6.

Les champs suivants sont donc correctement décalés de deux positions, notamment les quantités, les prix et les codes supplémentaires.

`FileFormaManager.java:318-346,841-848` et `DecoupageBl.java:263-292,326-348` utilisent la même disposition normalisée.

J'ai également vérifié les points suivants.

- Les UG présentes dans l'ancienne disposition sont conservées.
- Les UG absentes dans la nouvelle disposition valent zéro.
- La quantité utilisée est la quantité livrée.
- Les autres codes commencent bien à l'indice normalisé 12.
- Les lignes de frais utilisent également les colonnes normalisées.
- Le nom du fichier multipart est transmis à l'analyse en masse.
- Le découpage DPCI et Copharmed conserve sa logique propre.
- Le numéro d'une commande n'est conservé que si toutes les lignes portent un numéro unique et complet.

### Contrôle indépendant des quatre fichiers fournis

J'ai relu les données des quatre CSV et recalculé les quantités et les montants HT à partir des prix de cession.

| Fichier | Colonnes | Lignes | Unités | UG | HT attendu |
|---|---:|---:|---:|---:|---:|
| `FACTURE-BKE-787599.csv` | 15 | 1 | 2 | 0 | 3 064 |
| `FACTURE-VRI-719058.csv` | 15 | 1 | 2 | 0 | 7 226 |
| `FACTURE-YOP-260846.csv` | 15 | 2 | 3 | 0 | 76 878 |
| `FACTURE-YOP-261289.csv` | 15 | 7 | 15 | 0 | 62 507 |
| **Total** | | **11** | **22** | **0** | **149 675** |

Les quatre fichiers sont compatibles avec la nouvelle disposition.

## UBI-01 — Numéro de BL susceptible d'être inventé

**INTRODUIT — Gravité élevée**

**Localisation**

- `FormatUbipharm.java:27`
- `FormatUbipharm.java:87-90`
- `DecoupageBl.java:274-292`
- `FileFormaManager.java:324-325`

Le rapprochement entre le nom et la facture repose sur cette condition.

```java
f.startsWith(factureDuNom)
```

Le motif du nom accepte seulement trois chiffres comme longueur minimale.

La prise en charge d'un nom tronqué est intentionnelle. Le commentaire cite le cas réel de `73967` pour une facture `739673`. Cependant, le code accepte toute longueur de troncature et toute facture partageant le préfixe.

### Scénario concret

Nom du fichier :

```text
FACTURE-BKE-787.csv
```

Facture contenue dans la ligne :

```text
787599
```

Le code construit `BKE-787599`.

Or la seule correspondance des trois premiers chiffres ne permet pas d'établir que la facture appartient à BKE.

Le problème devient plus manifeste avec deux factures `787599` et `787600` dans le même fichier. L'analyse en masse attribuera BKE aux deux.

### Résultat attendu

En l'absence d'une correspondance suffisamment fiable, laisser le numéro absent dans l'import simple et demander le nom d'origine dans l'import en masse.

### Test qui le prouverait

Ajouter à `FormatUbipharmCoherenceTest` les cas suivants.

| Nom | Facture | Résultat attendu |
|---|---|---|
| `FACTURE-BKE-787599.csv` | 787599 | `BKE-787599` |
| `FACTURE-BKE-73967.csv` | 739673 | Acceptation selon la règle métier de troncature |
| `FACTURE-BKE-787.csv` | 787599 | Refus |
| `FACTURE-BKE-78759.csv` | 787599 et 787598 | Refus de l'attribution ambiguë |
| `FACTURE-BKE-787599.csv` | 7875991 | Refus sauf règle métier explicite |

Il faut limiter la tolérance aux troncatures réellement admises par le grossiste et contrôler l'ambiguïté à l'échelle du fichier.

## UBI-02 — Ligne historique de 10 colonnes non reconnue

**PRÉEXISTANT — Gravité moyenne**

**Localisation**

- `FileFormaManager.java:841-848`
- `FileFormaManager.java:851-864`
- `DecoupageBl.java:326-348`

Ce défaut concerne une ligne déjà dans la disposition historique avec établissement et UG, limitée aux dix premières colonnes. Il ne concerne pas une ligne de dix colonnes sans établissement correctement normalisée, qui en possède douze après transformation.

Le découpage accepte dix colonnes normalisées. Le chemin de réconciliation d'un produit inconnu lit toutefois systématiquement la colonne d'indice 10.

```java
cSVRecord.get(10)
```

### Scénario concret

```text
BKE;787599;1;9999999;PRODUIT INCONNU;2;1;2;1532;2315
```

La ligne contient exactement dix colonnes.

- Produit reconnu : les données nécessaires à la création du détail sont accessibles.
- Produit inconnu : passage dans `buildOrderItemFromLaborexRecord`.
- Lecture de la onzième colonne inexistante.
- Exception au lieu d'une ligne à rapprocher.

### Test qui le prouverait

Importer le même fichier avec un CIP existant puis avec un CIP inconnu. Vérifier que le second import retourne un produit à rapprocher sans exception et sans perte des autres lignes.

## 2.2. Risque de confusion avec une vraie commande Laborex

**Aucune confusion démontrée sur les formats examinés.**

`FormatUbipharm.java:45-52` impose simultanément les marqueurs suivants.

- A contient `facture`.
- C contient `cip`.
- F contient `livr`.
- G contient `cession`.

Une commande Laborex historique possédant l'établissement en A et le CIP en D ne satisfait pas cette signature.

La détection reste néanmoins fondée sur quatre sous-chaînes et ne vérifie pas l'intégralité de l'en-tête. Un en-tête atypique ou hybride peut donc être mal interprété.

Je ne classe pas cette possibilité théorique comme une régression avérée. Il manque un fichier témoin d'une véritable commande Laborex distincte des factures UBIPHARM pour conclure plus fortement.

## 2.3. Montants et arrondis

**Comportement préexistant conservé.**

`DecoupageBl.java:346-347` et `FileFormaManager.java:844-846` convertissent les prix décimaux en entiers avec `intValue()`.

Exemple : `1532.9` devient `1532`.

Le nouveau test de cohérence utilise des prix comportant `.5`, mais compare deux parcours appliquant la même règle. Il ne démontre donc pas la conformité de cette troncature à une éventuelle règle métier d'arrondi.

Aucune nouvelle divergence entre les deux dispositions n'a été trouvée sur ce point.

---

# 3. Emplacements

## EMP-01 — Le garde-fou « Tous » peut être contourné par les caractères génériques

**INTRODUIT — Gravité critique**

**Localisation**

- `ZoneGeographiqueServiceImpl.java:289-291`
- `ZoneGeographiqueServiceImpl.java:298-306`
- `ZoneGeographiqueServiceImpl.java:349-357`
- `basculement.js:530-552`

Le nouveau prédicat permet de rechercher dans toutes les zones lorsque l'origine est vide.

```java
(?1 = '' OR o.lgZONEGEOID.lgZONEGEOID = ?1)
```

La protection refuse uniquement une origine et une recherche simultanément blanches.

```java
StringUtils.isAllBlank(zoneOrigineId, recherche)
```

La recherche est ensuite directement employée dans un `LIKE`, avec ajout de `%`.

### Scénario concret

L'utilisateur effectue une recherche `%`, sans emplacement d'origine, puis coche « Tous sélectionner ».

La recherche SQL devient `LIKE '%%'`.

Le garde-fou considère `%` comme une recherche renseignée.

**Résultat obtenu** — tous les produits actifs répondant au périmètre de l'officine peuvent être basculés dans la destination.

Le caractère `_` pose également problème puisqu'il correspond à un caractère quelconque.

### Pourquoi le défaut est introduit

Les caractères génériques existaient déjà dans la recherche. L'ancienne condition exigeait toutefois une zone d'origine correspondante. Le nouveau prédicat permet désormais de les appliquer simultanément à toutes les zones.

### Test qui le prouverait

Sur une base isolée comportant trois zones distinctes et plusieurs produits dans chacune, contrôler les demandes `ALL` suivantes.

| Origine | Recherche | Attendu |
|---|---|---|
| Vide | Vide | Refus |
| Vide | Espaces | Refus |
| Vide | `%` | Refus ou recherche littérale |
| Vide | `%%` | Refus ou recherche littérale |
| Vide | `_` | Refus ou recherche littérale |
| Vide | `DOL` | Uniquement les produits correspondants |
| Zone A | Vide | Uniquement les produits de A |

Comparer les identifiants effectivement déplacés, dans les deux tables d'affectation.

## EMP-02 — Le filtre envoyé lors du basculement peut différer de celui affiché

**PRÉEXISTANT, aggravé par le nouveau périmètre — Gravité élevée**

**Localisation**

- `basculement.js:236-243`
- `basculement.js:361-388`
- `basculement.js:530-553`
- `basculement.js:640-656`
- `basculement.js:684-692`

La recherche est exécutée par Entrée ou par le bouton correspondant.

Lors du basculement, le code relit directement le contenu courant du champ.

```javascript
search_value: val.getValue()
```

Ce contenu peut avoir changé depuis le dernier chargement de la grille.

### Scénario concret

1. Rechercher `DOLIPRANE`.
2. La grille affiche huit produits.
3. Cocher « Tous sélectionner ».
4. Modifier le champ en `D` sans relancer la recherche.
5. Cliquer sur « Basculer ».

La grille et son compteur correspondent toujours aux huit produits précédents.

Le serveur recalcule ses cibles avec `D%` et peut déplacer plusieurs centaines de produits.

L'ouverture de la recherche à toutes les zones amplifie cette anomalie.

### Test qui le prouverait

Automatiser ce scénario en enregistrant les identifiants affichés, le compteur, le contenu de la requête POST et les identifiants modifiés en base.

Le basculement doit employer le filtre ayant produit la grille ou être bloqué tant qu'une modification du filtre n'a pas été appliquée.

## EMP-03 — Contrôle incomplet du périmètre en sélection explicite

**PRÉEXISTANT — Gravité élevée si plusieurs emplacements physiques sont exploités**

**Localisation**

- `ZoneGeographiqueServiceImpl.java:340-348`
- `ZoneGeographiqueServiceImpl.java:361-376`

La destination est recherchée par son identifiant. Dans le mode de sélection explicite, les produits sont également chargés directement par leurs identifiants.

Le contrôle de l'emplacement physique de l'utilisateur, présent dans la requête de recherche, n'est pas reproduit pour ces entités.

### Scénario concret

Une sélection conservée après un changement de filtre comporte un produit désormais rattaché à un autre emplacement physique.

Le service peut le réaffecter sans vérifier qu'il appartient encore au périmètre de l'utilisateur.

### Test qui le prouverait

Préparer deux emplacements physiques, deux utilisateurs et des zones distinctes. Vérifier que le service refuse une destination ou un produit hors du périmètre courant et ne modifie aucune affectation.

## Points jugés sains

- Une recherche sans zone d'origine devient possible.
- Le filtre de l'emplacement physique de l'utilisateur reste présent dans la requête commune.
- La liste et le décompte utilisent le même prédicat.
- La recherche repart de la première page.
- L'origine mémorisée est actualisée lors de la recherche.
- Le serveur refuse bien une demande `ALL` sans origine et sans recherche, même lorsque l'écran est contourné.
- Les éléments décochés sont retirés de la sélection calculée côté serveur.

---

# 4. Groupes de tiers payants

## 4.1. Comparaison avec les deux JSP

**Résultat global favorable sur le fonctionnement nominal.**

Fichiers comparés :

- `GroupeTierspayantRessource.java:178-218`
- `groupetierspayants.js:41-62,208-214,462-468`
- `ws_groupe_tierspayant.jsp:27-60`
- `ws_groupe_notein.jsp:27-61`
- `GroupeTierspayantController.java:356-469`

| Comportement | Anciennes JSP | Nouvelle route | Verdict |
|---|---|---|---|
| Liste des associés | Même méthode du contrôleur | Même méthode | Conforme |
| Liste des non-associés | Même méthode du contrôleur | Même méthode | Conforme |
| Comptage | Méthodes dédiées | Mêmes méthodes | Conforme |
| Priorité de `query` | Oui | Oui | Conforme |
| `start` et `limit` | Oui | Oui | Conforme |
| Identifiant du groupe | Oui | Oui | Conforme |
| Identifiant du tiers payant | Oui | Oui | Conforme |
| Libellé du groupe absent | Chaîne vide côté non-associés | Chaîne vide | Conforme |
| `isChecked` | `false` | `false` | Conforme |
| Recherche depuis une autre page | Retour imparfait | Page 1 | Amélioration |

La JSP des non-associés initialise sa recherche à `%%`, tandis que la route utilise une chaîne vide. Le contrôleur ajoute lui-même `%`. Dans les deux cas, la recherche vide produit un filtre couvrant les noms renseignés.

## GRP-01 — Une panne est transformée en résultat vide

**INTRODUIT — Gravité moyenne**

**Localisation**

- `GroupeTierspayantRessource.java:209-216`

En cas d'exception, la route renvoie une réponse HTTP réussie contenant une liste vide et un total nul.

### Scénario concret

Un groupe contient 25 organismes.

La connexion à la base échoue pendant l'exécution de la requête.

L'écran reçoit l'équivalent de :

```json
{"data":[],"total":0}
```

L'utilisateur peut conclure que son groupe ne contient plus aucun tiers payant.

### Test qui le prouverait

Simuler une exception du contrôleur pendant la lecture, puis vérifier que la réponse permet à l'écran de distinguer une indisponibilité d'un groupe réellement vide.

## Point de vigilance préexistant

Les requêtes paginées du contrôleur, notamment `GroupeTierspayantController.java:365-385,426-442`, ne définissent pas d'ordre explicite.

Ce risque de pagination instable existait déjà dans les JSP. Le changement REST ne le crée pas.

Le test comparatif peut établir une égalité sur la base courante sans garantir l'absence future de doublons ou d'omissions entre pages.

---

# 5. Coupure pendant une opération et intégrité transactionnelle

## 5.1. Vérification des `setRollbackOnly()`

Les deux services sont des EJB avec gestion transactionnelle par le conteneur.

| Service | Méthode | Ligne du rollback | Conclusion |
|---|---|---:|---|
| `MvtProduitServiceImpl` | `creerAjustement` | 729 | Cohérent |
| `MvtProduitServiceImpl` | `cloreAjustement` | 1015 | Cohérent |
| `MvtProduitServiceImpl` | `validerRetourFournisseur` | 1644 | Cohérent |
| `MvtProduitServiceImpl` | `validerRetourDepot` | 1994 | Cohérent |
| `MouvementProduitImpl` | `creerAjustement` | 301 | Cohérent |
| `MouvementProduitImpl` | `cloreAjustement` | 446 | Cohérent |
| `MouvementProduitImpl` | `annulerAjustement` | 715 | Cohérent |

### Un appelant récupère-t-il déjà l'échec pour continuer un travail légitime ?

Je n'ai trouvé aucun appelant Java métier qui consomme ces échecs pour poursuivre une opération dont les écritures précédentes devraient impérativement rester validées.

Les principaux appelants sont :

- `AjustRessource.java:65,79,135`
- `AjustementRessource.java:87,104,167`
- `ProduitRessource.java:145`
- `DepotRessource.java:55`

Le cas particulier de l'application mobile a été contrôlé.

`MobileClientRefService.java:229-242,257-272` enregistre la référence client dans la même transaction que l'opération et annule déjà cette transaction quand le JSON indique un échec.

Le nouveau `setRollbackOnly()` est donc compatible avec cette logique.

### Le rollback annule-t-il une correction partielle légitime ?

**Non sur le parcours vérifié.**

`MvtProduitServiceImpl.java:944-948,997-1007` distingue explicitement les lignes refusées pour stock insuffisant.

Ces refus métier produisent une réponse comportant :

```json
{
  "success": true,
  "avecRefus": true
}
```

Les autres lignes sont volontairement conservées. Le nouveau rollback est situé dans le traitement des exceptions et ne modifie pas cette règle.

### Test complémentaire indispensable

Préparer deux produits :

- A avec stock 10, ajustement +4.
- B avec stock 5, ajustement −8.

Vérifier le résultat suivant.

- A passe à 14.
- B reste à 5.
- Une seule ligne est refusée.
- La réponse contient `success:true` et `avecRefus:true`.
- L'ajustement est clôturé conformément à la règle historique.

Répéter avec une référence `X-Client-Ref`.

## 5.2. Retour dépôt et double confirmation

**Correction favorable.**

`MvtProduitServiceImpl.java:1980-1995` verrouille désormais le retour avec `PESSIMISTIC_WRITE` avant de contrôler `boolPending`.

`MvtProduitServiceImpl.java:2064-2069` remet cet indicateur à faux lors de la confirmation.

Le deuxième appel doit donc constater la confirmation précédente après libération du verrou.

La protection JavaScript de `retourdepotManager.js:142` complète celle du serveur.

### Un cas légitime est-il maintenant refusé ?

Je n'ai pas établi de régression sur le cycle normal.

`DepotManager.java:941,1685-1687` initialise `boolPending` selon `boolSAMELOCATION`.

Lorsque le dépôt n'est pas dans le circuit de confirmation concerné, le retour suit déjà un traitement différent.

`ws_data.jsp:205` présente par ailleurs une valeur nulle comme fausse. Le nouvel écran reste cohérent avec cette présentation historique.

**Réserve** — les anciens retours dont `bool_pending` est nul ne pourront plus être confirmés par cette route. Une vérification des données historiques permettrait de déterminer s'il existe effectivement des retours légitimes dans cette situation.

### Test qui le prouverait

Tester séparément un retour en attente, un retour confirmé, un retour historique avec indicateur nul et deux premières confirmations concurrentes sur un retour encore en attente.

## CPL-01 — Une erreur de lecture des détails peut être assimilée à un retour vide

**PRÉEXISTANT — Gravité élevée**

**Localisation**

- `MvtProduitServiceImpl.java:1503`
- `MvtProduitServiceImpl.java:1537-1555`
- `MvtProduitServiceImpl.java:1632-1644`
- `MvtProduitServiceImpl.java:1687-1697`

La méthode `getTRetourFournisseurDetail` intercepte toute exception et renvoie une liste vide.

```java
catch (Exception e) {
    LOG.log(Level.SEVERE, null, e);
    return Collections.emptyList();
}
```

La validation principale ne distingue pas cette situation d'une absence réelle de détails.

### Scénario concret

Un retour comporte trois lignes.

Une erreur récupérable survient pendant leur lecture, sans marquer automatiquement la transaction pour annulation.

Le service poursuit avec une liste vide.

- Aucun produit déstocké.
- Montant calculé à zéro.
- Retour potentiellement marqué validé.

Le nouveau `setRollbackOnly()` du traitement principal ne sera pas atteint puisque l'exception a déjà été absorbée.

Une coupure physique de connexion peut, selon le fournisseur JPA, invalider elle-même la transaction. Le scénario dépend donc de la nature de l'erreur de lecture.

### Test qui le prouverait

Faire échouer uniquement la lecture des détails avec une exception ne condamnant pas automatiquement la transaction.

Vérifier que la validation échoue, que le retour garde son statut initial et qu'aucun montant, mouvement ou historique n'est enregistré.

## CPL-02 — Le retour dépôt peut produire un stock négatif

**PRÉEXISTANT — Gravité élevée**

**Localisation**

- `MvtProduitServiceImpl.java:2035-2040`

Le calcul soustrait la quantité retournée sans vérifier la disponibilité.

```java
int deFinale = deStockInit
        - ODRetourdepot.getIntNUMBERRETURN();
```

### Scénario concret

- Stock disponible du dépôt : 2.
- Quantité à retourner : 3.
- Stock officine : 10.

Résultat possible :

- Dépôt : −1.
- Officine : 13.
- Confirmation réussie.

Le rollback ajouté ne protège pas contre cette anomalie puisque le calcul ne déclenche aucune exception en Java.

### Test qui le prouverait

Créer un retour en attente avec une quantité supérieure au stock disponible. Vérifier le refus, l'absence de mouvement, la conservation des deux stocks et le maintien du retour en attente.

## 5.3. Entrée en stock et privilège

**Correction jugée saine.**

`CommandeServiceImpl.java:268-276,1205-1227`

La requête de vérification du privilège est inchangée.

Le nouveau chemin `privilegeAccorde` laisse remonter l'exception technique au lieu de la transformer en absence de droit.

Les autres appelants de `hasPrivilege` conservent leur comportement antérieur.

### Résultats attendus

| Situation | Résultat |
|---|---|
| Utilisateur autorisé, base disponible | Traitement normal |
| Utilisateur sans droit, base disponible | Refus de privilège |
| Lecture du privilège impossible | Échec technique |
| Erreur pendant les écritures | Annulation de la transaction ouverte |

Les traitements volontairement exécutés après le commit, notamment les correspondances grossistes et suggestions, restent séparés du traitement principal.

### CPL-03 — Une erreur de gestion du rollback peut encore aboutir à une réponse de succès

**PRÉEXISTANT — Gravité moyenne à élevée**

**Localisation**

- `CommandeServiceImpl.java:755-789`

Dans le premier bloc d'interception, le retour d'échec est placé à l'intérieur d'un second `try`.

Si `userTransaction.getStatus()` ou `rollback()` déclenche une `SystemException`, le second `catch` journalise l'erreur puis laisse l'exécution atteindre les réponses de succès situées à la fin de la méthode.

### Scénario concret

Une erreur initiale survient pendant l'entrée en stock. Le gestionnaire de transaction devient lui-même indisponible au moment de consulter son état.

Le code peut alors annoncer une réussite sans avoir établi le résultat transactionnel.

### Test qui le prouverait

Simuler successivement une exception initiale et une `SystemException` de `getStatus()` ou `rollback()`. Vérifier qu'aucune réponse de succès n'est possible.

## 5.4. Règlement des factures de groupe

**Correction jugée saine pour les deux exceptions modifiées.**

**Localisation**

- `reglementManager.java:2215-2363`
- `reglementManager.java:2365-2474`
- `reglementManager.java:2508-2638`
- `ReglementFactureRessource.java:435`

### Les exceptions relancées cassent-elles un autre appelant ?

**Non, aucun autre appelant trouvé.**

Les deux méthodes sont privées.

| Méthode | Appels trouvés dans `reglementManager.java` |
|---|---|
| `makeInvoice` | 2261, 2296, 2310 |
| `makePartialInvoice` | 2252, 2319 |

Tous se situent dans `makeGroupInvoicePayment`.

Le bloc extérieur, lignes 2347-2361, capture l'exception, construit une réponse d'échec et annule la transaction lorsqu'elle est active.

Les erreurs auparavant avalées par les deux méthodes ne permettent donc plus de poursuivre normalement vers le commit du groupe.

### Test complémentaire

Le test fourni couvre un mode de règlement inexistant. Il faut également vérifier :

1. Un règlement intégral valide.
2. Un règlement partiel valide.
3. Une erreur sur la deuxième facture après traitement de la première.
4. Une erreur pendant le traitement partiel.
5. L'absence de dossier, règlement, mouvement de caisse, mouvement de transaction et modification des soldes après chaque échec.
6. Une reprise réussie ne produisant qu'un règlement.

---

# 6. Tickets de caisse

## TIK-01 — La carte bancaire déclenche les exemplaires supplémentaires

**INTRODUIT — Gravité élevée**

**Localisation**

- `GenerateTicketServiceImpl.java:3426-3443`
- `CommonUtils.java:74-77`
- `Constant.java:174`

La nouvelle méthode `payeeParMobile` utilise :

```java
CommonUtils.isMobileTypeReglement(...)
```

Or cette méthode retourne :

```java
return MobileMoney.est(reglId)
        || Constant.MODE_CB.equals(reglId);
```

Et `MODE_CB` vaut `"3"`.

La carte bancaire est donc explicitement assimilée au mobile money par ce prédicat historique.

### Scénario concret

Paramètre `KEY_NOMBRE_TICKET_OTHER_ESPECE = 3`.

Une vente assurance comporte une vente au comptant liée.

Le paiement est réparti ainsi :

- Espèces : 5 000.
- Carte bancaire : 2 000.
- Mobile money : 0.

Avant le changement, le ticket combiné sortait une fois.

Avec le changement, `payeeParMobile` retourne vrai et le ticket combiné sort trois fois.

**La règle « toutes les autres ventes inchangées » est donc violée.**

### Test qui le prouverait

Ajouter les cas de carte bancaire aux tests des ventes liées.

| Paiement | Paramètre | Tickets combinés attendus |
|---|---:|---:|
| Espèces seules | 3 | 1 |
| Carte bancaire seule | 3 | 1 |
| Espèces + carte bancaire | 3 | 1 |
| Espèces + mobile money | 3 | 3 |
| Carte bancaire + mobile money | 3 | 3 |

La correction devrait employer la classification métier propre au mobile money pour le nouveau calcul du ticket combiné, tout en préservant le comportement historique des autres types de tickets.

## TIK-02 — Présence d'une ligne mobile sans paiement positif

**INTRODUIT sur le combiné — Gravité moyenne, conditionnelle**

**Localisation**

- `GenerateTicketServiceImpl.java:3426-3429,3436-3443`
- `VenteReglement.java:37-41`

La détection vérifie uniquement le type de règlement.

Elle ne vérifie pas que le montant effectivement affecté à ce règlement est positif.

### Scénario concret

Une vente liée possède deux lignes enregistrées :

- Espèces : 10 000.
- Mobile money : 0.

La présence de la seconde ligne suffit à déclencher les exemplaires supplémentaires.

Ce risque dépend de la possibilité de conserver effectivement une ligne de montant nul dans les parcours de vente.

### Test qui le prouverait

Créer une vente liée possédant une ligne mobile à zéro et vérifier que le ticket combiné conserve un seul exemplaire.

## Points jugés sains

`GenerateTicketServiceImpl.java:1226-1232,1318-1321,2519-2520,2549-2550`

- Le ticket combiné recherche les règlements des deux ventes.
- Le calcul est appliqué aux deux branches de première impression, avec ou sans pagination.
- Le paramètre est lu avec une valeur de repli.
- Le minimum d'un exemplaire est conservé.
- Les appels historiques de la surcharge sans nombre explicite gardent un exemplaire.
- Les parcours de réédition examinés utilisent cette surcharge.
- L'impression des autres tickets conserve ses appels historiques.
- L'aperçu de clôture VNO réutilise le parcours de génération existant.

`ImpressionServiceImpl.java:400-407` confirme qu'en aperçu, chaque appel à `printTicketVente(1)` transmet un document au collecteur lorsque le nouveau modèle est actif.

Cette observation valide le principe du comptage des documents en aperçu. Elle ne constitue pas une vérification d'impression physique.

---

# 7. Contre-vérification des tests

## 7.1. `FormatUbipharmCoherenceTest.java`

**Couverture utile, mais insuffisante pour l'affirmation « établissement jamais inventé ».**

| Partie | Ce qu'elle démontre | Limite |
|---|---|---|
| Lignes 49-63 | Lecture des quatre fichiers reçus | Tous les fichiers réels ont 15 colonnes |
| Lignes 66-101 | Équivalence de 3 000 factures générées | Même code de calcul des deux côtés |
| Lignes 104-116 | Refus des noms absents ou totalement différents | Aucun préfixe commun ambigu |
| Lignes 119-130 | Lettres des colonnes en erreur | Peu de variantes malformées |

### Manques importants

- Aucun parcours valide complet de dix colonnes sans établissement.
- Aucune vraie commande Laborex indépendante.
- Aucun fichier comportant deux factures partageant un préfixe.
- Aucun contrôle des troncatures excessives.
- Les 3 000 factures ont systématiquement zéro UG.
- Le quatrième fichier réel n'est pas intégralement contrôlé pour ses unités et son montant total.
- Les prix décimaux sont comparés entre deux parcours qui peuvent reproduire la même erreur.

### Test à compléter immédiatement

Pour `FACTURE-YOP-261289.csv`, vérifier explicitement sept lignes, quinze unités, zéro UG et 62 507 de HT.

---

## 7.2. `test-import-bl-ubipharm-2312.js`

Le test contrôle utilement l'import simple, les quantités livrées, les UG historiques, la commande renommée et l'analyse en masse.

Il vérifie également la présence du numéro sur l'écran.

L'analyse en masse est testée au stade de l'analyse. La création effective de plusieurs commandes ou BL par le parcours de masse n'est pas démontrée.

### TEST-03 — Nettoyage incomplet et compteur régressif

**INTRODUIT — Gravité élevée**

**Localisation**

- `test-import-bl-ubipharm-2312.js:31,52-57,90-91,140-141`

Les commandes à supprimer sont identifiées à partir des `orderId` récupérés dans les réponses HTTP.

### Scénario concret

Le serveur crée une commande et valide sa transaction. La réponse HTTP est perdue ou illisible.

L'identifiant n'est jamais ajouté à `crees`.

Le nettoyage ignore la commande et le contrôle final peut annoncer qu'aucune donnée ne reste puisqu'il utilise la même liste incomplète.

Par ailleurs, le compteur `KEY_LAST_ORDER_COMMAND_NUMBER` est restauré à sa valeur initiale sans vérifier si une autre commande a été créée entre-temps.

### Test qui le prouverait

Simuler une perte de réponse après création effective de la commande.

Rechercher ensuite toutes les commandes par un marqueur indépendant des réponses HTTP. Vérifier également qu'une commande créée concurremment ne fait pas régresser le compteur.

---

## 7.3. `test-recherche-emplacements-2312.js`

Les contrôles de recherche, de pagination et de correspondance avec la base sont pertinents.

### TEST-01 — L'affectation secondaire reste modifiée après le test

**INTRODUIT — Gravité élevée — Défaut confirmé par lecture du code**

**Localisation**

- `test-recherche-emplacements-2312.js:68-82,91-95`
- `ZoneGeographiqueServiceImpl.java:372-376,394-415`

Le véritable basculement modifie deux représentations de l'emplacement.

1. La zone du produit dans `t_famille`.
2. Le lien correspondant dans `t_famille_zonegeo`.

Le test restaure uniquement la première.

### Scénario concret

Avant le test :

| Table | Zone |
|---|---|
| `t_famille` | A |
| `t_famille_zonegeo` | A |

Après le basculement vers B puis le nettoyage :

| Table | Zone |
|---|---|
| `t_famille` | A |
| `t_famille_zonegeo` | **B** |

Si aucun lien n'existait initialement, le service en crée un qui restera également en base.

Les dates de mise à jour modifiées ne sont pas restaurées non plus.

### Test qui le prouverait

Comparer avant et après le test l'intégralité des lignes des deux tables pour le produit et l'emplacement concernés.

Effectuer le contrôle avec un lien existant puis sans lien initial.

### Autres limites

Le test contrôle uniquement le refus de `ALL` avec une recherche vide.

Il ne couvre pas `%`, `_`, une recherche modifiée sans rechargement ni une sélection globale avec des exceptions décochées sur plusieurs pages.

---

## 7.4. `test-details-groupe-rest-2312.js`

**Bon test de comparaison fonctionnelle.**

Les lignes 56-68 réalisent effectivement 40 combinaisons de demandes, avec deux groupes, deux catégories, cinq recherches et deux positions de départ.

Les contrôles couvrent également l'ouverture de l'écran, la recherche, le basculement et l'absence de session.

### Limites de démonstration

- Les comparaisons portent sur une projection des lignes, sans vérifier tous les champs JSON.
- Le paramètre `query` prioritaire n'est pas directement confronté à un `search_value` différent.
- Le lecteur de réponse transforme deux réponses illisibles de même statut en valeurs comparables.
- La recherche sans session vérifie l'absence d'un champ, sans imposer un contrat précis d'erreur.
- Les erreurs de lecture du serveur ne sont pas simulées.

### TEST-05 — Groupe d'essai précédemment existant et restauration incomplète

**INTRODUIT — Gravité moyenne**

**Localisation**

- `test-details-groupe-rest-2312.js:21-35,98-102`

Le test utilise un libellé fixe et supprime les groupes correspondants avant même d'enregistrer son état initial.

Il ne sauvegarde pour restauration que les identifiants des organismes initialement libres.

### Scénario concret

Une exécution précédente interrompue a laissé un groupe portant le même nom.

La nouvelle exécution commence par tenter de supprimer ce groupe. Des rattachements résiduels peuvent provoquer une erreur ou être perdus selon les contraintes existantes.

Une défaillance au lancement du navigateur après l'insertion du groupe survient également avant le `try/finally`.

### Test qui le prouverait

Interrompre le scénario après l'insertion du groupe puis après le premier basculement. Vérifier une restauration complète à chaque étape, y compris les rattachements et leurs dates.

---

## 7.5. `test-coupure-pendant-operation-2312.js`

Le principe est intéressant. Le test crée une attente sur verrou, observe une transaction bloquée, interrompt sa connexion et vérifie les effets d'une reprise.

L'utilisation de `trx_rows_modified` constitue une preuve utile que certaines interruptions interviennent après des écritures.

### TEST-02 — Possibilité d'interrompre une transaction étrangère

**INTRODUIT — Gravité critique sur base partagée**

**Localisation**

- `test-coupure-pendant-operation-2312.js:23-27,36-43`

La transaction sélectionnée est la plus ancienne transaction en attente de verrou dans la base.

Aucune condition ne prouve qu'elle attend précisément le verrou créé par le test.

### Scénario concret

Une autre opération métier attend déjà un verrou dans cette base.

Le scénario de test commence ensuite sa propre vente.

La recherche de transaction bloquée peut sélectionner l'opération métier antérieure et interrompre sa connexion.

Le test aura alors perturbé une transaction étrangère tout en produisant un diagnostic potentiellement faux sur sa propre vente.

### Test qui le prouverait

Sur une instance exclusivement réservée à l'essai, préparer deux attentes de verrou indépendantes. Vérifier que le mécanisme identifie exclusivement la transaction rattachée au verrou du scénario.

### TEST-06 — Sauvegarde fixe et nettoyage partiel

**INTRODUIT — Gravité élevée**

**Localisation**

- `test-coupure-pendant-operation-2312.js:53-64,113-120`

Le test utilise une table de sauvegarde persistante nommée `e2e_2312_f`, qu'il supprime avant de la recréer.

### Scénario concret

Une première exécution est interrompue après modification des produits.

La table de sauvegarde existe encore et contient l'état initial.

La seconde exécution supprime cette sauvegarde avant d'avoir restauré les produits.

La récupération de l'état d'origine devient alors incertaine.

En complément, la réussite de l'entrée en stock peut déclencher des traitements après commit, notamment la mise à jour des suggestions et des ventes ratées. La suppression du BL et des mouvements ne démontre pas à elle seule leur restauration.

### Limite de la preuve sur le privilège

Les coupures sont déclenchées sur des verrous de produits ou de stocks.

La lecture du privilège intervient avant ces étapes, à `CommandeServiceImpl.java:272`.

Le contrôle de la ligne 109 vérifie les messages observés pendant ces essais, mais ne provoque pas de manière déterministe une erreur pendant la requête de privilège elle-même.

Il faut un test ciblé pour établir cette correction.

---

## 7.6. `test-operations-tout-ou-rien-2312.js`

Les trois parcours concernent les ajustements, les règlements de groupe et les confirmations de retour dépôt.

### TEST-04 — Utilisation de factures existantes sans sauvegarde complète

**INTRODUIT — Gravité élevée**

**Localisation**

- `test-operations-tout-ou-rien-2312.js:54-68,95-102`

Le test sélectionne un groupe de factures existantes et tente son règlement avec un mode inconnu.

Le nettoyage retire certains dossiers créés pendant l'essai. Il ne restaure pas intégralement l'état initial des factures, des détails, des rattachements et de toutes les écritures financières associées.

### Scénario concret

La régression que le test cherche précisément à détecter réapparaît : le règlement modifie les soldes des factures malgré l'erreur.

Le test échoue, puis supprime certains dossiers.

Les factures peuvent néanmoins rester modifiées.

Le test peut donc dégrader sa propre base lorsqu'il détecte effectivement le défaut recherché.

### Test qui le prouverait

Employer un groupe de factures exclusivement créé pour le test. Comparer l'intégralité des états comptables et provoquer volontairement une défaillance après une première écriture.

### Autres insuffisances de couverture

**Ajustements — lignes 31-50**

Le test suppose que le produit privé de stock sera traité après le premier produit.

La requête `MvtProduitServiceImpl.java:1040-1043` ne contient pas d'ordre explicite.

Si le produit fautif est traité en premier, le test peut réussir sans avoir réellement vérifié l'annulation d'une première correction.

**Règlement — lignes 54-68**

Le commentaire initial annonce également une non-régression du fonctionnement normal. Le scénario B ne réalise toutefois aucun règlement réussi et ne force pas explicitement le parcours de règlement partiel.

Le contrôle porte notamment sur `t_mvt_caisse`, alors que `reglementManager.java:2457,2620,2669-2673` produit également des écritures `MvtTransaction`.

**Retour dépôt — lignes 82-90**

La première confirmation réussit avant les deux confirmations concurrentes.

Ce scénario démontre le refus d'une répétition déjà confirmée. Il ne démontre pas que deux premières confirmations simultanées sur un retour encore en attente sont correctement sérialisées.

Il faut démarrer simultanément les deux premières demandes et exiger exactement une réussite, un refus et quatre mouvements pour les deux produits.

---

## 7.7. `test-nombre-tickets-mobile-2312.js`

### Ce que le test démontre correctement

- Variation du paramètre pour les ventes au comptant.
- Plusieurs opérateurs historiques.
- Vente au comptant en espèces et en paiement mixte.
- Génération du ticket combiné.
- Comptage des tickets combinés en aperçu.
- Minimum d'un exemplaire lorsque le paramètre vaut zéro.
- Réédition simple sur les parcours contrôlés.

### TEST-07 — La régression carte bancaire n'est pas détectée

**INTRODUIT — Gravité élevée pour la couverture**

**Localisation**

- `test-nombre-tickets-mobile-2312.js:47-51,74-78,83-100`

Les opérateurs sont recherchés uniquement parmi les types `7`, `8`, `9` et `10`.

Le type carte bancaire `3` est absent.

Le test peut donc réussir intégralement malgré le défaut TIK-01.

### TEST-08 — Le paiement mixte de la vente liée est reconstitué après clôture

**INTRODUIT — Gravité moyenne pour la couverture**

**Localisation**

- `test-nombre-tickets-mobile-2312.js:64-79`

Le scénario clôture d'abord une vente à l'écran, puis répartit directement les règlements par SQL.

Lorsque la vente est liée, il modifie systématiquement la vente au comptant liée.

Cela démontre la lecture du règlement enregistré par le générateur de tickets. Cela ne démontre pas entièrement le parcours de saisie, de répartition et de première impression d'un véritable paiement mixte.

Les cas suivants manquent notamment :

- Mobile uniquement sur la partie assurance liée.
- Mobile réparti sur les deux ventes.
- Carte bancaire sans mobile.
- Opérateur mobile créé par configuration en base.
- Ticket combiné comportant plusieurs pages.

### TEST-09 — Comparaison partielle des exemplaires

**INTRODUIT — Gravité faible à moyenne**

**Localisation**

- `test-nombre-tickets-mobile-2312.js:81-97`

L'identification des tickets combinés repose sur le modèle, les titres et le net.

Deux tickets comportant les mêmes titres et le même net mais une différence dans les lignes, les quantités ou les règlements peuvent être considérés comme identiques.

Le contrôle des ventes assurance sans liaison utilise également un comptage relativement permissif.

Le test devrait comparer le contenu complet des documents normalisés et les rapprocher des montants effectivement enregistrés pour les deux ventes.

---

# 8. Bilan des risques de données résiduelles

| Test | Risque de reste | Évaluation |
|---|---|---|
| `FormatUbipharmCoherenceTest` | Aucun accès métier en écriture identifié | Sain |
| Import BL | Commande dont la réponse est perdue, compteur, notifications | Élevé |
| Emplacements | `t_famille_zonegeo`, dates de mise à jour | **Confirmé** |
| Groupes | Groupe fixe, rattachements après interruption | Moyen |
| Coupure | Table de sauvegarde, traitements après commit, intervention sur transaction étrangère | Élevé à critique |
| Tout ou rien | Factures existantes, soldes, écritures financières | Élevé |
| Tickets | Paramètres et données de vente dépendant du nettoyage partagé | À contrôler |

Le module partagé `src/test/e2e/audits/commun.js` prévoit effectivement un mécanisme de nettoyage, y compris un traitement à la sortie du processus, ligne 425.

Cette protection est utile. Elle ne couvre pas automatiquement toutes les écritures spécifiques ajoutées par les nouveaux scénarios.

---

# 9. Priorités de correction

## Priorité 1 — Avant validation fonctionnelle

1. **EMP-01** — empêcher qu'une recherche composée de caractères génériques permette un déplacement global sans origine.
2. **EMP-02** — associer le basculement au filtre effectivement chargé dans la grille.
3. **UBI-01** — encadrer la reconnaissance des factures tronquées et refuser les rapprochements ambigus.
4. **TIK-01** — distinguer la carte bancaire du mobile money dans le calcul des tickets combinés.
5. **TEST-01** — restaurer les deux représentations de l'affectation des produits.
6. **TEST-02** — identifier sans ambiguïté la transaction propre au scénario de coupure.
7. **TEST-04** — isoler les factures utilisées pour tester les erreurs de règlement.

## Priorité 2 — Avant utilisation régulière des tests

8. Sécuriser le nettoyage des commandes et du compteur.
9. Ajouter les cas valides de dix colonnes et une vraie commande Laborex.
10. Tester deux premières confirmations réellement concurrentes.
11. Tester les règlements complets et partiels avec échec après une première facture.
12. Vérifier les erreurs de lecture des privilèges de manière déterministe.
13. Contrôler les paramètres, les écritures annexes et les données restaurées après chaque scénario.

## Priorité 3 — Défauts préexistants à traiter séparément

- Réconciliation d'une ligne historique de dix colonnes.
- Validation d'un retour fournisseur après échec de lecture des détails.
- Prévention du stock négatif sur retour dépôt.
- Contrôle du périmètre des produits et destinations sélectionnés explicitement.
- Gestion d'une défaillance du gestionnaire de transactions pendant le rollback.
- Stabilisation de l'ordre de pagination des groupes.

---

# 10. Conclusion par point du plan

| Point | Verdict |
|---|---|
| 1. Import UBIPHARM | **À corriger.** Colonnes cohérentes sur les fichiers fournis, rapprochement du numéro trop permissif. |
| 2. Emplacements | **Bloquant.** Un déplacement global reste possible avec `%`, et le filtre peut différer de celui affiché. |
| 3. Groupes | **Favorable sur le parcours nominal.** Équivalence fonctionnelle retrouvée, gestion des erreurs à améliorer. |
| 4. Coupures | **Favorable sur les modifications transactionnelles.** Aucun appelant incompatible identifié. Plusieurs risques préexistants subsistent. |
| 5. Tickets | **À corriger.** Le nouveau calcul inclut également la carte bancaire. |
| 6. Tests | **À renforcer avant validation.** Plusieurs preuves sont partielles et certains nettoyages présentent un risque réel pour les données. |

**Décision recommandée — ne pas valider le plan en l'état.** Conserver les corrections transactionnelles et la normalisation des colonnes, puis corriger les anomalies prioritaires et compléter les scénarios de non-régression.

La présente contre-vérification est statique et en lecture seule. Les conclusions portant sur les branches de code, les colonnes et les appelants reposent sur leur inspection directe. Les comportements dépendant du conteneur EJB, de MariaDB, du navigateur et de l'impression physique restent à confirmer par exécution sur une base d'essai isolée.