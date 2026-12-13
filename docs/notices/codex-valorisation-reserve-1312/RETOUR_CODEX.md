# Contre-vérification Codex — valorisation du stock et lignes de réserve en double

Branche `PRES-/valorisation-reserve-double-9d5bb0`, commit `527b50f78`, diff `929ba0940..HEAD`. Revue en lecture seule du code, des tests, de `laborex_v1_db` et des journaux de `domain8`.

**Conclusion.** Le correctif supprime l’erreur MariaDB 1242 causée par les doublons de réserve dans le calcul du jour. Le SELECT avec `MAX` et la jointure agrégée concordent sur les données locales et sur 400 cas construits en SQL. Deux points restent ouverts côté valorisation. L’écran peut encore afficher zéro après un échec SQL, et les éditions utilisent toujours des montants sur 32 bits. La revue relève également des chemins historiques qui peuvent créer une ligne supplémentaire lorsqu’ils rencontrent un doublon.

## 1. Cohérence de la règle `MAX`

**Gravité moyenne, divergence antérieure entre les écrans.** `MAX` donne une valeur déterministe pour l’écran Valorisation, les éditions du jour et le prochain relevé de nuit. Le module Réserve lit et verrouille une ligne quelconque avec `setMaxResults(1)`, sans tri ni filtre de statut sur ces lectures. La fiche article charge les lignes actives et conserve la dernière valeur rencontrée. La Liste Réserve additionne les lignes. Références dans `src/main/java/rest/service/impl/` : `ProduitServiceImpl.java:888,2686`, `DailyStockService.java:269`, `ReserveServiceImpl.java:1998,2021,2053`, `FicheArticleServiceImpl.java:985–997`, `ListeReserveService.java:104,333`.

Avec deux lignes actives à **3 et 8**, le SELECT rejoué donne **8** avec `MAX` et **11** avec `SUM`. La fiche et le module peuvent afficher **3** ou **8** selon la ligne retenue. Si la ligne à 3 est le stock courant et celle à 8 une ancienne ligne restée active, la valorisation surestime la réserve de 5 unités. Si les deux lignes représentent des quantités distinctes à cumuler, elle la sous-estime de 3. Pour trois lignes à zéro comme dans le cas signalé, `MAX` donne zéro. La règle résout la multiplicité SQL. L’exactitude métier dépend de la nature des lignes.

## 2. Erreurs de calcul et lectures exposées aux doublons

**Gravité élevée sur l’ancien code, défaut ciblé corrigé.** Le journal `domain8/logs/server.log_2026-12-13T01-32-00:17611–17615` contient une erreur **1242 / SQLSTATE 21000** à 01:27:59 UTC. La même trace passe par `Stock.produireValorisation` à la ligne 17656. Le journal montre ensuite une `NullPointerException` parce que `tva` est nul, aux lignes 17830–17831. Mon SELECT scalaire sans agrégat sur deux lignes a reproduit la 1242. Avec `MAX`, le résultat est une seule valeur.

- **Jour, PDF et Excel.** Le détail et la ventilation TVA passent par `qtyExpr`, dont la sous-requête agrégée ne peut plus rendre plusieurs lignes pour un produit. Les six `catch` du jour, de l’historique JSON et du relevé relationnel renvoient `ValorisationDTO.echec()`. Le garde contrôle aussi un échec de la TVA seule ou une liste absente, avant le premier déréférencement et avant l’export. Références : `ProduitServiceImpl.java:2686,2828,2885,3012,3144,3313,3455`, `ValorisationDTO.java:52`, `Stock.java:206–222,245–252`.
- **Historique et archivage.** Le JSON lit `jt.qtyReserve`, le relationnel lit `s.qty_reserve`, et l’archive PDF réutilise la chaîne PDF en Stock total. Je n’ai trouvé dans ces chemins aucune autre sous-requête scalaire sur `t_type_stock_famille` qui puisse produire la même 1242. Les valeurs historiques déjà enregistrées restent celles du relevé de leur date. Références : `ProduitServiceImpl.java:2631–2672,2747–2754`, `DailyStockService.java:214–238`, `Stock.java:193–198`.
- **Écran, gravité moyenne, antérieur.** Le `catch` de l’agrégat réserve renvoie encore `new Params(0, 0)`. Une erreur SQL peut donc afficher une réserve à zéro et un total ramené au rayon alors que l’édition échoue. Au relevé de nuit, `loadReserveMap` journalise et rend la carte disponible, puis la quantité de réserve manquante vaut zéro. Ces deux constats viennent des branches d’erreur du code. Je n’ai pas injecté de panne. Références : `ProduitServiceImpl.java:1821–1847,1959–1967`, `DailyStockService.java:214,269–290`.

**Inventaire hors valorisation, gravité moyenne à élevée selon l’appelant, comportements antérieurs.** Le compte rendu omet des lectures JPQL avec `getSingleResult()` sans limite. Deux lignes correspondantes peuvent provoquer `NonUniqueResultException`.

| Lecture | Conséquence visible dans le code |
|---|---|
| `bll/warehouse/WarehouseManager.java:2648–2655` | La lecture unitaire échoue et passe par le `catch`. |
| `bll/stockManagement/StockManager.java:1690–1707,1717–1725,1767–1784` | Les trois lectures peuvent passer sur un chemin de création après l’échec. |
| `bll/commandeManagement/bonLivraisonManagement.java:1828–1844` | La lecture peut passer sur un chemin de création après l’échec. |

Je n’ai pas repéré d’autre sous-requête scalaire non bornée sur cette table dans les lectures examinées. Les cas `AnalyseMargesService.java:220–221` et `InventaireServiceImpl.java:1180–1183` ont un `LIMIT 1`. `ProduitExtraInfoServiceImpl.java:129–132`, `OrderServiceImpl.java:3060–3064`, `SearchProduitServcieImpl.java:1500–1507`, `InventaireServiceImpl.java:1475–1481` et `ReserveServiceImpl.java:2056–2062` bornent la lecture à une ligne. Des jointures ou des agrégats peuvent toutefois produire des lignes dupliquées ou des valeurs différentes, par exemple dans `rest/EspaceProduitRessource.java:97`, `ListeReserveService.java:104,333` et `FamilleArticleServiceImpl.java:589–591`.

## 3. Paramètre nommé et filtres

**Aucune régression relevée par lecture et par SELECT.** Chaque branche du `switch` insère une seule fois `RESERVE_ACTIVE_MAX`, qui contient l’unique occurrence SQL de `:emplacementId`. Le code lie ce paramètre une fois. Le filtre porte sur l’emplacement de stock avant le `GROUP BY`. Le mode **Emplacement** conserve son filtre distinct sur la zone géographique. Les modes Famille, Emplacement et Grossiste conservent la sélection par identifiants et les bornes de code en l’absence de sélection explicite. Le statut actif du produit reste filtré. Références : `ProduitServiceImpl.java:888–890,1888–1963`.

Les quatre rapprochements SQL ont réussi avec des valeurs littérales. La liaison du paramètre nommé par Hibernate dans le WAR reste à vérifier en exécution. Le test JDBC de cohérence remplace lui-même `:emplacementId` par `?` à `ValorisationReserveDoublonsCoherenceTest.java:164`.

## 4. Exception applicative et archivage

**Gravité moyenne pour la validation Payara.** `Stock` est un EJB `@Stateless`. Lorsque `getValeurStockPdf` rend un DTO en échec à `Stock`, `exigerEditable` lève une `ValorisationIndisponibleException` annotée `@ApplicationException(rollback = true)`. Le comportement attendu à cette frontière EJB est la propagation de l’exception applicative au servlet, avec annulation de la transaction. Si la transaction partagée était déjà marquée pour annulation et que le DTO revient bien à `Stock`, le garde lève toujours cette exception. Si un appel EJB lève auparavant une exception système ou de transaction, le garde ne reçoit aucun DTO et le `catch` spécifique du servlet ne couvre pas ce cas. Le journal consulté et le test unitaire ne permettent pas de trancher le comportement Payara après un échec SQL sur le WAR corrigé. Références : `Stock.java:38,206–220,245–252`, `ValorisationIndisponibleException.java:10`, `SockServlet.java:54–76,84–108`, `ValorisationEditionEchecTest.java:51–56,78–112`.

**Archivage, comportement nominal observé dans le journal.** Sur un échec détecté par le garde, l’exception intervient avant la génération du PDF. `ValorisationPdfArchiveService` journalise l’échec et retourne `null` dans son `catch`. Le planificateur ne purge les anciennes archives et n’enregistre le succès que s’il obtient un chemin. Une exception à la sortie de l’EJB passe par le `catch` du planificateur. Le `server.log` courant contient quatre messages de génération réussie à 03:55:36–03:55:37 UTC, sur des threads HTTP, aux lignes 7054–7064. Ils attestent des générations précédentes. Le déclenchement horaire et l’échec forcé du calcul n’ont pas été rejoués. Références : `ValorisationPdfArchiveService.java:134–165`, `job/ValorisationPdfScheduler.java:55–85`.

## 5. Rayon, montants et Excel Simple

- **Rayon et écran 64 bits, aucune régression relevée.** Le rayon du jour garde sa requête et `qtyExpr` garde `s.int_NUMBER_AVAILABLE` pour le type Rayon. Les montants de l’écran sont lus et additionnés en `long`. Le SELECT local retrouve l’identité Rayon + Réserve = Total à l’achat et à la vente. Références : `ProduitServiceImpl.java:1821–1847,1962–1964,2686–2695`.
- **PDF et Excel, gravité élevée si les volumes dépassent la borne, antérieur.** Les groupes de l’édition du jour convertissent encore les montants en `Integer`, et les totaux sont ramenés à `int`. Un groupe à **2 147 483 648** provoque une `NumberFormatException` à la conversion. Si seuls les totaux de groupes dépassent la borne, leur réduction à `int` peut produire un montant erroné. Le nouveau garde rend le premier cas lisible si le DTO d’échec lui parvient. La base locale utilisée ici reste sous la borne pour les montants calculés. Références : `ProduitServiceImpl.java:2738–2742,3275–3288,3300–3308`.
- **Périmètre écran et édition, gravité moyenne, antérieur.** L’écran Réserve part des réserves agrégées jointes à `t_famille`. L’édition part de `t_famille_stock`. Une réserve active sans ligne de rayon correspondante peut entrer dans l’écran et manquer dans l’édition. Plusieurs lignes de rayon pour le même couple peuvent répéter la quantité de réserve en édition. Le SELECT local a trouvé **0** réserve active sans ligne de rayon et **0** couple réserve-rayon avec plusieurs lignes de rayon parmi les 591 produits concernés. Références : `ProduitServiceImpl.java:1890–1896,1948–1949,2686–2688,3157–3169`.
- **Excel Simple, aucune régression de structure relevée.** `mode > 0` continue à commander le tableau de détail. En Simple, le classeur garde les montants, l’éclatement TVA et le total général. Le changement intervient avant la fabrication du classeur lorsque le calcul ou sa TVA échoue. Vérification par lecture du code. Références : `Stock.java:245–252`, `rest/service/utils/ReportExcelExportService.java:228–248,282–310`.
- **Changement incident introduit, gravité faible.** Le diff remplace aussi `put` par `merge(..., Math::max)` dans `loadTvaMap` et y copie le commentaire sur les doublons de réserve. La requête joint chaque fiche à son code TVA et renvoie au plus un taux par fiche avec les clés attendues. La modification n’a donc pas d’effet fonctionnel identifié. Référence : `DailyStockService.java:297–312`.

## 6. Origine possible des doublons

**Gravité élevée pour la récidive, chemins antérieurs.** MariaDB confirme que le seul index unique de `t_type_stock_famille` est la clé primaire sur l’identifiant de ligne. Le code établit les mécanismes ci-dessous. Il ne permet pas d’attribuer les trois lignes observées à Ferke à un appel précis.

- **Confirmé pour les deux méthodes citées.** `StockManager.java:1684–1707` et `bonLivraisonManagement.java:1822–1844` recherchent une ligne via `getSingleResult()` et créent une ligne après une exception générale. Deux lignes suffisent pour emprunter le chemin de création. La recherche utilise l’emplacement passé en paramètre, la création celui de l’utilisateur.
- **Deux chemins supplémentaires dans `StockManager`.** Les recherches à `1717–1725` et `1767–1784` appellent également `createTypeStockFamille` depuis leur `catch`. Elles peuvent donc amplifier un doublon pour le type fourni, y compris le type 2.
- **Confirmé pour la fiche article.** Le passage de `bool_RESERVE` de faux à vrai déclenche une création à zéro sans vérifier la présence d’une ligne. Le décochage dépend de la branche de transfert et travaille sur une ligne. Une ligne restante suivie d’un recochage suffit à expliquer une nouvelle insertion. Références : `bll/configManagement/familleManagement.java:4078–4097`.
- **Rectification concernant la Liste Réserve.** `ListeReserveService.java:338–341` lit le nombre de lignes de réserve dans une requête qui prend un `FOR UPDATE` sur la fiche produit. L’insertion à `400–408` dépend d’un compte nul. La course entre deux validations de cette liste avancée dans le compte rendu n’est pas démontrée par le code. L’index ne protège toujours pas des autres chemins d’écriture qui ne prennent pas ce verrou.
- **Créations initiales.** Les créations de produit peuvent aussi insérer le type 2 sans recherche préalable. Dans les appels repérés, elles initialisent une fiche nouvellement créée. Je n’ai pas établi de scénario de doublon sur une fiche existante à partir de ces appels. `DepotServiceImpl.java:80–85` crée le type 3 et sort du périmètre réserve. Références : `ProduitServiceImpl.java:3949–3951,4017–4031`, `familleManagement.java:278–291,6782–6819`.

## Contrôles rejoués en lecture seule

Connexion via `mariadb --defaults-extra-file=%USERPROFILE%/.prestige-e2e.cnf` à `laborex_v1_db`, MariaDB **10.6.18**. Les données de simulation ont été construites dans des CTE de SELECT.

| Contrôle | Résultat |
|---|---|
| Reproduction de l’ancien scalaire et vérification du correctif | **3/3**. Deux lignes sans agrégat donnent la 1242 attendue. Trois lignes à zéro donnent 0 avec `MAX`. Les lignes 0, 3 et 8 donnent une réserve de 8 et un total de 18 pour un rayon de 10. |
| Concordance entre jointure agrégée et sous-requête corrélée sur données synthétiques | **400/400**, aucun écart. Cas déterministes avec réserve absente, doublons, ligne inactive et autre emplacement. Rayon 3 173, réserve 9 500, total 12 673 unités. |
| Concordance sur les données locales | **4/4** rapprochements achat/vente, un par mode. Simple sur 591 produits de réserve, plus un jeu filtré par dimension pour chacun des trois autres modes. |
| Identité Rayon + Réserve = Total, mode Simple | **2/2**. Achat 196 891 293 + 118 857 339 = **315 748 632**. Vente 293 296 290 + 180 510 600 = **473 806 890**. Montants bruts SQL. |
| Contrôle de cardinalité et d’index | **2 constats confirmés**. Aucun doublon de réserve active dans la base au moment de la lecture et aucun index unique sur le triplet métier. |
| Syntaxe des scripts Playwright | **2/2**, `node --check` réussi sur les deux scripts demandés. |
| Contrôle du diff | **1/1**, `git diff --check 929ba0940..HEAD` réussi. |

## Tests non rejoués et preuves déjà disponibles

| Test demandé | Motif et preuve disponible |
|---|---|
| `src/test/e2e/stock/test-valorisation-reserve-doublons-1312.js` | **0 contrôle de parcours rejoué.** Le verrou `D:/projet/p3/verrou-tests-ecran-domain8` impose la création d’un fichier `qui`. Le script insère et supprime les fixtures, écrit les fichiers téléchargés et déclenche la génération des PDF côté serveur. Le **58/58** est celui du `COMPTE_RENDU.md`. Les clics, le rapprochement écran/PDF/Excel/base, le bilan avant/après et l’ergonomie aux trois tailles restent des résultats de cette exécution précédente. |
| `ValorisationReserveDoublonsCoherenceTest` | **0 contrôle JUnit rejoué.** Le test crée des tables temporaires et insère des fixtures dans les tables métier avant de faire un `rollback`. Le rapport Surefire présent indique **1/1**. Mes **400/400** portent sur un jeu déterministe construit par SELECT, distinct du jeu JDBC créé avec la graine `20261213`. |
| `ValorisationEditionEchecTest` | **0 contrôle JUnit rejoué.** Le lancement Maven demandé écrit dans `target`, dont les rapports Surefire. Le rapport présent indique **4/4**. Le test vérifie le garde, l’annotation et le HTML en Java, sans passer par le conteneur Payara. |
| `src/test/e2e/retours/test-valorisation-archivee.js` | **0 contrôle de parcours rejoué.** Le script change des paramètres en base et crée, force ou supprime des archives sur disque. Le **24/24** est celui du `COMPTE_RENDU.md`. |
| `ValorisationPdfArchiveTest` et `SetValorisationTest` | **0 contrôle JUnit rejoué.** Le lancement Maven écrit dans `target`. Les rapports Surefire présents indiquent respectivement **10/10** et **9/9**. |
| Simulation manuelle ZZE2E dans les trois onglets | **0 contrôle écran, PDF ou Excel rejoué.** La simulation exige le verrou d’écran, des écritures en base et la génération des documents. Le cas à deux lignes actives a été vérifié par SELECT uniquement. |

Les journaux et rapports existants documentent les exécutions précédentes. Aucun parcours Payara ni aucun test Maven n’a été lancé pendant cette contre-vérification.