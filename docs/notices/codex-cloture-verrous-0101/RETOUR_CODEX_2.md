## Verdict de deuxième relecture

**Un nouveau cycle bloquant subsiste avec l’annulation d’une MAJ rapide multiproduit.** Le cycle précis du cas 4 est corrigé.

Relecture en lecture seule de `RETOUR_CODEX.md`, du `git diff`, du test E2E et des parcours concernés. Je n’ai exécuté aucun test écrivant en base. Les contre-exemples ci-dessous résultent de l’analyse du code.

### 1. Clôture rayon / clôture réserve

**Gravité élevée — défaut du premier correctif résolu pour le cas 4.**

`ClotureInventaireSql.java:33-38,48-53,69-72,81-92`  
`CommandeServiceImpl.java:1285-1290,1301-1305`  
`test-inventaire-cloture-verrous-0101.js:169-180`

Avec A sans MAJ et C avec MAJ, le cycle précédemment signalé disparaît dans les deux ordres.

- Si le rayon obtient la réserve C en premier, la clôture réserve attend avant de lire le stock rayon A.
- Si la réserve obtient C en premier, la clôture rayon attend avant de détenir le stock rayon A.

La dépendance circulaire du cas 4 est donc supprimée.

**Réserve sur la généralisation à tous les ordres — gravité élevée, risque préexistant.**

`ClotureInventaireSql.java:33-38,69-72,98-102`

Les deux requêtes ne spécifient pas le même ordre pour les réserves.

- `VERROU_RESERVE_MAJ` trie par identifiant de famille.
- `VERROU_RESERVE` trie par identifiant de stock par type.

Avec deux MAJ sur A et B, si le parcours physique de la seconde requête rencontre B avant A :

1. Le rayon verrouille la réserve A.
2. La réserve verrouille la réserve B.
3. Le rayon demande la réserve B et attend.
4. La réserve demande la réserve A et attend.

L’ancien `ClotureMajReserve.appliquer` parcourait déjà les familles triées (`ClotureMajReserve.java:58-62,83-87`). Cette divergence existait donc avant le lot.

L’ordre physique effectif dépend du plan MariaDB. Je ne présente pas ce scénario comme une erreur 1213 reproduite.

### 2. Autres cycles

#### 2.1. Annulation d’une MAJ rapide multiproduit

**Gravité élevée — introduit par le lot — bloquant.**

`ClotureInventaireSql.java:33-38,48-53`  
`CommandeServiceImpl.java:1285-1290`  
`ReserveServiceImpl.java:1162-1175,1189-1200,1222-1242,489-492,539-547`

Prendre A < B, avec les conditions suivantes.

- Inventaire rayon contenant A **sans écart et sans MAJ**, et B avec MAJ rapide.
- Une ancienne MAJ rapide indépendante de cet inventaire, comportant deux mouvements ordinaires validés sur A puis B, est annulée simultanément.

L’annulation est atomique. Le `flush()` de chaque ligne conserve les verrous jusqu’à la fin de la transaction.

| Étape | Clôture rayon | Annulation MAJ rapide |
|---|---|---|
| 1 | | Inverse A et verrouille sa réserve |
| 2 | | Écrit le stock rayon A et exécute `flush()` |
| 3 | `VERROU_RESERVE_MAJ` verrouille la réserve B | |
| 4 | `VERROU_PRODUITS` demande le stock rayon A et attend | |
| 5 | | Passe à B et demande sa réserve, déjà détenue par la clôture |

**Cycle obtenu.** La clôture attend le stock A et l’annulation attend la réserve B.

**Comparaison avec l’ancien code.** Dans cette configuration précise, avant le lot :

- `ClotureMajReserve.appliquer` traitait B uniquement.
- `STOCK_RAYON` excluait A, puisqu’il était sans écart.
- `HISTORIQUE` lisait la fiche A sans demander son stock.

L’ancien code n’avait donc pas cette dépendance sur le stock rayon A. C’est l’extension du verrouillage aux stocks sans écart qui introduit ce contre-exemple.

Si A était en écart, une variante du cycle pouvait déjà exister avant le lot.

#### 2.2. Mise en place de réserve et annulation

**Gravité élevée — préexistant pour un produit faisant l’objet d’une MAJ.**

`ReserveServiceImpl.java:1475-1499,1637-1654`  
`ClotureMajReserve.java:83-94`

Ces parcours particuliers prennent les stocks rayon avant les réserves.

1. La mise en place ou son annulation verrouille le stock du principal.
2. La clôture verrouille la réserve du principal.
3. La clôture demande son stock rayon et attend.
4. La mise en place demande sa réserve et attend.

L’ancien code prenait déjà la réserve avant le rayon dans `ClotureMajReserve`. Cette inversion est préexistante.

#### 2.3. Autres parcours examinés

| Parcours | Fichier et lignes | Gravité et origine |
|---|---|---|
| Vente | `MvtProduitServiceImpl.java:193-211,248` | Aucune nouvelle inversion identifiée. Ordre compatible. |
| Annulation de vente | `MvtProduitServiceImpl.java:361-397` | Aucune nouvelle inversion identifiée. |
| Reprise non facturée | `LivreNonFactureService.java:817-825` | Aucune nouvelle inversion identifiée. |
| Fusion | `FusionProduitService.java:79-85,363-366,672,723-724` | Aucun nouveau cycle établi. Le contrôle d’inventaire en cours constitue une protection supplémentaire. |
| Annulation de fusion | `FusionProduitService.java:943-955,986-987` | L’ordre produits puis réserves existait déjà face aux MAJ de clôture. |
| Transfert ordinaire | `ReserveServiceImpl.java:377-402,489-547` | Aucun nouveau cycle simple identifié sur une ligne avec MAJ. |
| MAJ rapide ordinaire | `ReserveServiceImpl.java:1006,1060-1071,1126-1140` | Aucun nouveau cycle simple identifié. Transaction par ligne. |
| Entrée en stock | `CommandeServiceImpl.java:373-394` | Risque multiproduit préexistant. La boucle conserve l’ordre du BL. |

Pour l’entrée en stock, l’absence de tri des écritures reste une limite. Je n’ai pas établi de nouvel enchaînement certain à partir du seul ordre de cette boucle et des écritures différées de JPA.

### 3. MAJ rapide, refus, résultats et emplacements

**Gravité informative — comportement fonctionnel conservé hors concurrence.**

| Vérification | Référence | Conclusion |
|---|---|---|
| Sélection des MAJ | `ClotureInventaireSql.java:33-38`, `ClotureMajReserve.java:58-62` | Mêmes critères, y compris une quantité non nulle au sens SQL valant zéro. |
| Fraîcheur des quantités | `ClotureMajReserve.java:83-101` | Lectures verrouillantes conservées. |
| Refus | `ClotureMajReserve.java:89-103,172-174` | Stocks introuvables et refus métier conservés. |
| Quantités et version | `ClotureMajReserve.java:106-117` | Calculs et incrément de version inchangés. |
| Résultats | `CommandeServiceImpl.java:1291-1334,1368-1382` | Agrégats de préverrouillage ignorés. Calculs métier inchangés. |
| Inventaire sans MAJ | `ClotureInventaireSql.java:33-38,48-53` | Aucune réserve sélectionnée logiquement. Toutes les fiches et tous les stocks retenus restent préverrouillés. |
| Inventaire réserve | `CommandeServiceImpl.java:1285-1290,1297-1305` | Les deux nouveaux préverrouillages sont exclus. |
| Autre emplacement | `ClotureInventaireSql.java:38,53,172-174` | Réserve filtrée par emplacement, stock ciblé par son identifiant, type rayon 3 conservé. |

**Gravité moyenne — introduit.** Le verrouillage des stocks sans écart demeure une modification du comportement concurrent. Le contre-exemple du point 2.1 montre qu’il peut désormais provoquer un échec transactionnel supplémentaire malgré des calculs métier inchangés.

### Conclusion

Le cas 4 couvre correctement le défaut précédemment remonté. Il manque un scénario associant une clôture avec MAJ sur B et l’annulation atomique d’une MAJ indépendante sur A puis B, avec A sans écart dans l’inventaire.

Je considère ce nouveau cycle comme bloquant avant fusion.

**NON FUSIONNABLE**