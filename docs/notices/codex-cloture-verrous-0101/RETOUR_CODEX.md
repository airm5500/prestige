## Verdict de relecture

**Deux points bloquants** ressortent de la revue. Un nouvel ordre de verrouillage peut provoquer un interblocage entre deux clôtures de nature différente. Le nettoyage du test peut également supprimer des traces étrangères au scénario.

Relecture effectuée sans modification. J’ai consulté le code et interrogé la copie locale MariaDB 10.6.18 en lecture seule, sous `REPEATABLE READ`. Je n’ai exécuté ni clôture ni test E2E, puisqu’ils écrivent en base.

### 1. Ordre réel des verrous MariaDB

**Gravité faible — introduit — plan local conforme, garantie à nuancer.**

`ClotureInventaireSql.java:37-44`  
`ClotureInventaireSqlTest.java:43-56`

L’`EXPLAIN` de la requête exacte avec `FOR UPDATE`, sur un inventaire réel de 11 203 lignes, donne le plan suivant.

| Ordre | Table | Accès | Index |
|---|---|---|---|
| 1 | `<derived2>` | ALL | Table matérialisée |
| 2 | `f` | eq_ref | PRIMARY |
| 3 | `t` | ref | lg_FAMILLE_ID |
| 4 | `s` | eq_ref | PRIMARY |
| Dérivée | `i` | ref, Using filesort | lg_INVENTAIRE_ID |

Le tri est conservé, les trois tables sont présentes et aucun tampon de jointure n’apparaît dans ce plan. Les `COUNT` empêchent effectivement leur élimination sur cette base.

La réserve est toutefois recherchée par l’index de famille, qui ne discrimine pas le type de stock. L’étendue physique des verrous peut donc dépasser les seules lignes de réserve recherchées.

Le test unitaire vérifie la syntaxe SQL. Il ne démontre ni le plan physique ni l’ordre effectif des acquisitions après changement de statistiques ou de version MariaDB.

### 2. Nouveaux interblocages

**Gravité élevée — introduit — risque entre clôture rayon et clôture réserve.**

`ClotureInventaireSql.java:37-44,60-63,72-84`  
`CommandeServiceImpl.java:1285-1309`

La clôture de réserve verrouille ses réserves, puis son `INSERT ... SELECT` de mouvements lit les stocks rayon. La nouvelle clôture rayon peut, elle, déjà détenir un stock rayon avant de demander la réserve du produit suivant.

Scénario avec deux produits A < B, deux inventaires distincts, A sans MAJ rapide et B avec MAJ rapide dans l’inventaire rayon.

| Étape | Clôture rayon | Clôture réserve |
|---|---|---|
| 1 | Verrouille fiche et stock A | |
| 2 | | Verrouille les réserves A et B |
| 3 | Attend la réserve B | |
| 4 | | Lit le stock A pour `MOUVEMENT_RESERVE` et attend son verrou |

Sous `REPEATABLE READ`, la lecture source verrouillante de l’`INSERT ... SELECT` peut fermer le cycle.

**Différence avec l’ancien code** — `ClotureMajReserve.appliquer` traitait B avant le `STOCK_RAYON` collectif. La clôture rayon ne détenait donc pas encore le stock A lorsqu’elle demandait la réserve B.

C’est un contre-exemple statique à l’absence de nouveau cycle, à confirmer par reproduction transactionnelle. Je ne présente pas ce scénario comme une erreur 1213 observée.

#### Autres parcours

| Parcours | Référence | Conclusion |
|---|---|---|
| Vente | `MvtProduitServiceImpl.java:193-211,248` | Ordre compatible, y compris la boîte sans verrou préalable de fiche. |
| Annulation de vente | `MvtProduitServiceImpl.java:361-397` | Même mécanisme de verrouillage des articles. |
| Reprise non facturée | `LivreNonFactureService.java:818-825` | Ordre compatible, produits triés. |
| Fusion | `FusionProduitService.java:79-85,672,943` | Ordre compatible, fiche puis stocks par produit. |
| Transfert réserve | `ReserveServiceImpl.java:489-547` | Réserve verrouillée avant écriture du rayon. Aucun nouveau cycle simple établi. |
| MAJ rapide | `ReserveServiceImpl.java:1060-1071,1126-1140` | Réserve puis traitement du rayon, transaction par produit. |
| Entrée en stock | `CommandeServiceImpl.java:373-394` | Le `TreeSet` prépare le chargement, la boucle conserve l’ordre du BL. Absence de cycle non démontrée. |
| Retour fournisseur | `MvtProduitServiceImpl.java:1489-1532` | Verrou du retour et des lignes BL. Ordre global des écritures produit non garanti par ces verrous. |
| Ajustement | `MvtProduitServiceImpl.java:910-937` | Parcours des détails sans tri explicite à cet endroit. Risque multiproduit préexistant, absence de régression non démontrée. |
| Saisie d’inventaire | `InventaireServiceImpl.java:1338-1360,1450` | Même en-tête verrouillé en premier. |
| Seconde clôture du même inventaire | `CommandeServiceImpl.java:1269-1279` | Sérialisation sur l’en-tête et refus conservé. |
| Deux clôtures rayon | `ClotureInventaireSql.java:37-44` | Ordre commun compatible sur le plan observé. |
| Clôture rayon et réserve | `ClotureInventaireSql.java:60-84` | **Nouveau cycle potentiel décrit ci-dessus.** |

### 3. MAJ rapide pendant la clôture

**Gravité faible — comportement préexistant conservé pour `ClotureMajReserve`.**

`CommandeServiceImpl.java:1269-1309`  
`ClotureMajReserve.java:58-62,83-101,106-117,172-174`

Les garanties importantes restent présentes.

- L’en-tête est verrouillé avant la première lecture ordinaire.
- La sélection des MAJ reste identique.
- Les quantités réserve et rayon sont relues avec `FOR UPDATE`.
- Les refus de stock introuvable ou de quantité insuffisante sont inchangés.
- L’incrément de `VERSION` demeure présent.

La nouvelle requête ne remplace aucune de ces lectures. Je ne relève pas de régression de fraîcheur dans `ClotureMajReserve` lui-même.

### 4. Durée et étendue des verrous

**Gravité moyenne — introduit — contention accrue certaine, durée supplémentaire non mesurée en charge.**

`ClotureInventaireSql.java:37-50,95-110`  
`CommandeServiceImpl.java:1285-1334`

Mesures sur l’inventaire local `16718947358504859461`.

| Indicateur | Valeur |
|---|---:|
| Lignes retenues | 11 203 |
| Lignes avec écart | 597 |
| Lignes sans écart | 10 606 |
| MAJ rapides | 0 |
| Lecture équivalente sans `FOR UPDATE` | 51,7 ms |
| Dont matérialisation et tri | 19,0 ms |

Le nouveau verrou couvre les 11 203 fiches et stocks dès le début. Le nombre de produits concernés représente **18,8 fois** celui des lignes en écart dans cet exemple.

Avant, les écritures de stock et de date d’inventaire ciblaient les écarts. L’historique lisait ensuite toutes les fiches retenues.

**Oui, certaines ventes peuvent attendre plus longtemps qu’avant**, particulièrement celles portant sur des produits sans écart ou situés en début de tri. Leurs verrous exclusifs sont désormais acquis avant le récapitulatif et conservés jusqu’à la fin de la transaction.

Les 51,7 ms mesurent uniquement le parcours sans verrouillage. Ils ne permettent pas de chiffrer la durée de blocage d’une caisse.

### 5. Réserve, lignes manquantes, résultats et messages

**Gravité faible — comportement fonctionnel conservé, avec une limite préexistante.**

`CommandeServiceImpl.java:1285-1309,1362-1376`  
`ClotureInventaireSql.java:40-50,103-110`  
`ClotureMajReserve.java:58-62,89-94`

- **Inventaire de réserve** — branche inchangée, nouvelle requête explicitement exclue.
- **Stock absent** — `LEFT JOIN` conserve la fiche. La MAJ rapide continue de refuser le stock introuvable.
- **Fiche absente** — le `JOIN` interne exclut le produit du préverrouillage. L’ancien `STOCK_RAYON` reste susceptible de traiter un stock correspondant indépendamment de cette jointure. La base locale possède toutefois une clé étrangère du stock vers la fiche.
- **Résultats et messages** — le résultat agrégé est ignoré. Aucun calcul métier, texte de refus ou message de succès n’a été modifié.

La nouvelle requête ajoute néanmoins un point susceptible de produire une erreur technique de verrouillage.

### 6. Test E2E et nettoyage

#### 6.1. Nettoyage excessif

**Gravité élevée — défaut préexistant dans le helper, introduit dans ce nouveau scénario par son utilisation.**

`test-inventaire-cloture-verrous-0101.js:168,181`  
`audits/commun.js:167-170,232-238`

`A.nettoyer()` supprime notamment les notifications et événements du compte administrateur depuis le début du test, sauf certaines traces rattachables aux autres ventes.

Une notification indépendante d’une vente, créée par le même utilisateur pendant le scénario, satisfait potentiellement ces critères de suppression.

Le verrou de domaine et la marque fixe ne protègent pas ces données étrangères. La vérification finale des restes ne détecte pas non plus une suppression excessive.

Autre anomalie dans `test-inventaire-cloture-verrous-0101.js:32-45` — la sentinelle littérale `'aucun'` est injectée dans plusieurs listes de suppression, même lorsqu’aucune pièce n’existe.

#### 6.2. Détection des interblocages

**Gravité moyenne — introduit.**

`test-inventaire-cloture-verrous-0101.js:116-132,162-165`

Les attentes et le dernier interblocage sont observés à l’échelle du serveur entier.

- Deux attentes étrangères peuvent satisfaire `jusqua(2)`.
- Un interblocage étranger peut faire échouer le scénario.
- Le troisième scénario repose sur une temporisation de 1 seconde et une vente simulée en SQL.

La convention de non-concurrence d’un même test ne résout pas ces trois limites entre domaines différents.

#### 6.3. Échec sur l’ancien code

**Gravité informative — régression pertinente.**

`test-inventaire-cloture-verrous-0101.js:119-159`

Les deux premiers scénarios orchestrent correctement le défaut annoncé. L’ancienne clôture détient le stock A, attend le stock par type de C, tandis que la reprise ou la vente détient la fiche A et demande son stock. La libération de C permet alors à la clôture de demander la fiche A.

Le mécanisme est cohérent avec les **10/18 avant correction** communiqués. Je n’ai pas reproduit ce résultat indépendamment, conformément à la lecture seule.

## Conditions avant fusion

1. Éliminer ou réfuter expérimentalement le cycle entre clôture rayon avec MAJ rapide et clôture réserve.
2. Restreindre le nettoyage aux données effectivement créées par ce scénario, y compris les notifications et journaux.
3. Mesurer la durée réelle d’attente des ventes sur un inventaire volumineux.
4. Ajouter une couverture concurrente des clôtures mixtes et identifier les transactions attendues dans le test.

Le correctif répond de manière convaincante au défaut initial vente/reprise sur le plan MariaDB observé. La sécurité des clôtures mixtes et l’innocuité du nettoyage restent insuffisamment établies.

**NON FUSIONNABLE**