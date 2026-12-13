# Valorisation du stock : produit à plusieurs lignes de réserve actives (13/12)

Branche `PRES-/valorisation-reserve-double-9d5bb0`. Pas de fusion : c'est la session principale qui fusionne.

## Le défaut (constaté en production à ferke le 12/12)

« Édition valorisation total » tombait en page 500. Un produit avait trois lignes de réserve actives
(`t_type_stock_famille`, type 2, `enable`, même emplacement, toutes à 0) ; la table n'a aucune contrainte d'unicité.

- `ProduitServiceImpl.qtyExpr` : sous-requête scalaire sans agrégat → MariaDB 1242 « Subquery returns more than 1 row ».
- Le `catch` rendait un `ValorisationDTO` vide sans `tvas` → NullPointerException dans `Stock.produireValorisation`
  → page 500 (PDF) ; l'Excel échouait aussi.
- Défaut voisin, trouvé par le test : les chiffres de l'**écran** (`getValeurReserveStockForCurrentDate`, jointure
  directe) comptaient chaque doublon : +5 825 F d'achat sur le jeu d'essai (P2 4 × 730 et P4 7 × 415 en trop).

Reproduit sur l'ancien code (domain8, même code de valorisation que la branche de départ) :
PDF et Excel « Stock réserve » et « Stock total » en 500 (page d'erreur Payara), écran réserve 118 887 519 au lieu de
118 881 694. Test de cohérence sur l'ancienne sous-requête : `SQLException: Subquery returns more than 1 row`.

## Règle retenue : la plus grande ligne active (MAX)

Plusieurs lignes actives d'un même produit au même emplacement → la plus grande, jamais la somme.

- La somme compterait les doublons en double (une ligne recopiée doublerait la réserve) : c'est le défaut de l'écran.
- Le module réserve (`ReserveServiceImpl.findTypeStock`, `setMaxResults(1)`) et la fiche article lisent **une** ligne,
  sans ordre : le résultat dépend de l'ordre physique. MAX est déterministe et ne dépasse jamais la vraie réserve
  d'aucune des lignes. Dans le cas de ferke (trois lignes à 0), toutes les règles donnent 0.
- Même règle déjà en place dans `ProduitServiceImpl.stocksReserve` (`MAX`) et dans le relevé de nuit désormais.

## Corrections

| Endroit | Avant | Après |
|---|---|---|
| `ProduitServiceImpl.qtyExpr` (édition PDF/Excel, types Total et Réserve, tous modes) | sous-requête à plusieurs lignes | `SELECT MAX(z.int_NUMBER)` |
| `getValeurReserveStockForCurrentDate` (chiffres de l'écran) | jointure directe, doublons comptés | jointure sur `RESERVE_ACTIVE_MAX` (MAX par produit) |
| `DailyStockService.loadReserveMap` (relevé de nuit → historique) | dernière ligne lue | `Math::max` |
| six `catch` de la valorisation (jour, JSON, relevé) | état vide | `ValorisationDTO.echec()` |
| `Stock.produireValorisation` / `valorisationExcel` | NPE sur `getTvas()` | `exigerEditable` → `ValorisationIndisponibleException` |
| `SockServlet` (VALORISATION, VALORISATION_EXCEL) | page 500 de Payara | page lisible : « La valorisation du stock n'a pas pu être calculée. Aucun document n'a été produit… » |

L'archivage automatique (`ValorisationPdfArchiveService`) attrape déjà toute exception et la note : il garde ce comportement.

## Inventaire des autres lectures de `t_type_stock_famille`

Aucune autre ne peut tomber en erreur avec des doublons :
- `AnalyseMargesService:220` et `InventaireServiceImpl:1180` : `LIMIT 1` ; `ProduitExtraInfoServiceImpl:129`,
  `OrderServiceImpl:3060`, `ReserveServiceImpl:2056`, `SearchProduitServcieImpl:1500`, `InventaireServiceImpl:1475` :
  `setMaxResults(1)` (une ligne quelconque) ;
- `FicheArticleServiceImpl:985`, `ReserveServiceImpl:645`, `StockManager:2499`, `AbcAnalysisServiceImpl:1476`,
  `SuggestionImpl:2111`, `SuggestionReserveServiceImpl:1558` : table de correspondance, la dernière ligne lue gagne ;
- **somment les doublons** (comptent deux fois) : `ListeReserveService:104/333`, `PrevisionCommandeServiceImpl`,
  `RisqueRuptureService:102`, `SuggestionImpl:438/2979`, `SousSeuilADecider:40`, `InventaireRessource:1020`,
  `AbcAnalysisServiceImpl:256`, `FamilleArticleServiceImpl:590`.
- Historique : `qtyExprJson` et `qtyExprReleve` lisent l'archive et le relevé (une valeur par produit) : sans risque.

Ces lectures divergentes ne cassent rien, mais un produit en doublon n'a pas la même réserve partout. Point de suite :
une seule règle pour tous, ou mieux, plus de doublons (ci-dessous).

## Origine des doublons (suspectée, non prouvée en production)

Chemins qui créent une ligne de réserve sans s'assurer qu'il n'y en a pas déjà une :
1. `bonLivraisonManagement.getTypeStockFamilleByTypestock` (l. 1822) et `StockManager.getTypeStockFamilleByTypestock`
   (l. 1684, appelé par `WarehouseManager:3484`) : `getSingleResult` dans un `try`, et **toute** exception crée une
   nouvelle ligne, y compris `NonUniqueResultException` quand il y en a déjà deux : chaque appel en ajoute une. La
   recherche porte sur l'emplacement passé en paramètre, la création sur l'emplacement de l'utilisateur.
2. Fiche article (`familleManagement`, l. 4093) : cocher « réserve » sur un produit dont `bool_RESERVE` vaut 0 crée une
   ligne sans regarder l'existante. Décocher ne supprime la ligne que si le réassort réussit (`transfere`) : un
   décochage raté puis un cochage laissent deux lignes ; trois allers-retours, trois lignes à 0 (cas de ferke).
3. `StockManager` l. 1717–1725 et 1767–1784, `WarehouseManager` l. 2648–2655 (relevés par Codex) : même schéma
   que le point 1, `getSingleResult` puis création dans le `catch`.
4. Rectification (Codex) : `ListeReserveService` compte les lignes de réserve sous un `FOR UPDATE` sur la fiche
   (l. 338–341) avant d'insérer (l. 400–408) ; la course entre deux validations de cette liste, avancée dans une
   première version de ce compte rendu, n'existe pas.

Proposition (chantier à part, non fait ici) : dédoublonner (garder la plus grande, désactiver les autres), puis
empêcher la récidive par un index unique sur (`lg_FAMILLE_ID`, `lg_TYPE_STOCK_ID`, `lg_EMPLACEMENT_ID`) — ce qui oblige
d'abord à corriger les chemins 1 à 3 (lire avant d'écrire, `NonUniqueResultException` traitée), sinon ces écrans
tomberaient en erreur d'insertion.

## Tests

| Exigence | Test | Résultat |
|---|---|---|
| Reproduction (ancien code) | `src/test/e2e/stock/test-valorisation-reserve-doublons-1312.js` sur domain8 avant redéploiement | 500 en PDF et Excel Réserve/Total, écran +5 825 |
| Écran réel, clics (modes Simple, Famille, Emplacement, Grossiste ; onglets Rayon, Réserve, Total ; Imprimer, Exporter Excel) | même test, branche | **58/58** |
| Rapprochement écran / PDF / Excel / base | même test : réserve et total affichés = base (MAX) ; ligne de la famille, de l'emplacement, éclatement TVA et total général du PDF et de l'Excel = attendu = base ; Simple et Grossiste sur toute la base | inclus dans 58/58 |
| Cohérence (règles du calcul) | `ValorisationReserveDoublonsCoherenceTest` : 400 produits tirés au hasard (graine 20261213), 0 à 4 lignes, actives ou non, doublons égaux ou différents, autre emplacement, rayon négatif ; réserve = MAX actif, total = rayon + réserve, réserve ≤ somme, écran = édition, somme des produits = groupe ; transaction annulée | 1/1 ; **échoue sur l'ancienne sous-requête** (1242) |
| Échec du calcul : message clair, plus de NPE | `ValorisationEditionEchecTest` (PDF et Excel, 4 modes × 3 types, état en échec ou sans TVA ; page sans détail technique) | 4/4 |
| Bilan avant / après | même test e2e : nombre et somme des lignes de réserve, empreinte des lignes et du stock des produits, nombre de mouvements de stock et de caisse | identiques |
| Ergonomie (1280 × 600, 1366 × 768, 1920 × 1080) | même test : « Imprimer » et « Exporter Excel » atteignables et non recouverts ; zones de l'écran en mode Simple | OK |
| Non-régression | `test-valorisation-archivee.js` 24/24 ; `ValorisationPdfArchiveTest` 10/10 ; `SetValorisationTest` 9/9 | OK |
| Lenteur (seul sur le poste, verrou global, laborex_v1_db : 22 596 produits) | requête de l'édition (Total, mode Simple) et de l'écran, 5 mesures après une de chauffe | édition 232 → 233 ms, écran 139 → 146 ms (meilleurs 213/228 et 120/111) ; mêmes résultats sans doublon |

Cas variés couverts par le jeu d'écran : réserve 0/0/0 (ferke), 4/9 (doublons différents : 9 retenu), 6 + 50
désactivée (ignorée), 7/7 (7 et non 14) ; prix et TVA (0, 9, 18 %) différents d'un produit à l'autre ; rayon 0, 2, 3, 5.

Défaut antérieur relevé, non corrigé (l'écran n'est pas modifié ici) : à 1280 × 600, avec la sélection par cases
ouverte (modes Famille, Emplacement, Grossiste), l'onglet « Stock réserve » est écrasé à 0 px de haut et les deux
grilles de la sélection sont coupées de 26 px (test : ligne `NOTE`).

## Contre-vérification Codex

Consignes : `CONSIGNES_CODEX.md` ; retour : `RETOUR_CODEX.md`. Codex a tourné **en lecture seule** (le mode avec
écriture a été refusé sur le poste) : il a relu le code et les journaux de domain8 et rejoué en SELECT sur
`laborex_v1_db` (1242 reproduite, 400/400 concordances jointure agrégée / sous-requête, 4/4 rapprochements par mode,
Rayon + Réserve = Total à l'achat et à la vente, `node --check`, `git diff --check`). Il n'a rejoué **ni le test
d'écran ni Maven** (écritures en base, sur disque et dans `target`) : les 58/58, 24/24, 4/4, 1/1, 10/10 et 9/9 sont
ceux de mes passages, relevés par Codex dans les rapports Surefire et ce compte rendu.

| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 | MAX déterministe ; exactitude métier dépendante de la nature des lignes ; divergence antérieure entre écrans (fiche, module réserve, liste réserve) | Exact. MAX gardé : il ne peut pas compter un doublon recopié ; les autres lectures sont listées plus haut (point de suite) | cohérence 1/1 | aucune (antérieur) |
| 2 | Défaut ciblé corrigé ; l'écran rend encore 0 sur erreur SQL (`new Params(0,0)`), `loadReserveMap` aussi | Relu `ProduitServiceImpl` l. 1965–1967 : antérieur, aucune erreur SQL ne subsiste sur ce chemin après correction ; non prouvé par un test qui échoue | — | aucune (point de suite) |
| 3 | Paramètre nommé : pas de régression par lecture | Vérifié en exécution sous Payara : les quatre modes de l'écran passent par Hibernate dans le test d'écran | 58/58 | aucune |
| 4 | Exception applicative non vérifiée sous Payara après un échec SQL réel | Le journal de domain8 (ancien code) montre la 1242 puis la NPE **dans `Stock.produireValorisation`** : après l'échec SQL, le DTO revient bien à `Stock` sous Payara ; c'est à cet endroit précis que `exigerEditable` lève désormais l'exception. Panne SQL non injectée sur le WAR corrigé | `ValorisationEditionEchecTest` 4/4 | aucune |
| 5a | Montants de l'édition sur 32 bits (`Integer.valueOf`) | Relu l. 2859–2880, 3112–3139, 3274–3305 : antérieur, hors du diff ; base locale sous la borne | — | aucune (point de suite) |
| 5b | Périmètre écran (réserve) / édition (`t_famille_stock`) différent | Antérieur ; 0 cas en base (Codex) | — | aucune |
| 5c | Changement incident dans `loadTvaMap` (merge + commentaire copiés) | Exact, introduit par erreur, sans effet (un taux par fiche) | build | **annulé** (retour à `put`), build OK |
| 6 | Origine des doublons : chemins `StockManager`/`WarehouseManager` en plus ; course `ListeReserveService` réfutée (FOR UPDATE) | Relu : exact | — | compte rendu rectifié (section Origine) ; pas de correction du code (chantier à part) |

## Points de suite (non faits ici)

1. Chemins qui créent une ligne de réserve en double (`StockManager`, `bonLivraisonManagement`, `WarehouseManager`,
   fiche article) ; puis dédoublonnage et index unique.
2. Une seule règle de lecture de la réserve (lectures qui somment ou prennent une ligne quelconque).
3. Écran Valorisation : erreur SQL affichée comme une réserve à 0 (`new Params(0,0)`).
4. Montants de l'édition sur 32 bits.
5. Ergonomie à 1280 × 600 en mode Grossiste (onglet « Stock réserve » écrasé).
