# Audit des filtres passés des anciennes JSP au REST (24/12/2026)

Branche `PRES-/audit-filtres-jsp-rest-2412`, partie de `integration/recette-2026-10-29` (e322fde4e). Non fusionnée.

Le modèle du défaut cherché : `ZoneGeographiqueServiceImpl`, où un emplacement non choisi exigeait un emplacement vide. 187 couples écran / route ont été comparés à leur ancienne JSP dans quatre cas : filtres vides, chaque filtre seul, filtres combinés, valeur « ALL ».

- **19 lignes de défauts prouvés** par un test joué dans le vrai écran, puis corrigés (tableau 1), et **3 de plus** après la relecture de Codex (partie 3).
- **1 soupçon écarté** par un test (heure vidée de la liste de caisse).
- **Les autres écarts restent « suspectés »**, voulus ou hérités : ils sont listés, pas corrigés.

## 1. Défauts prouvés et corrigés

« Avant » et « après » : chiffres relevés à l'écran sur la base `capitale`.

| Écran | Route | Cas en défaut | Avant → après | Depuis | Test |
|---|---|---|---|---|---|
| Commande en cours | v1/commande/list | recherche par grossiste ou EAN | 0 → trouvée | 7137ebcf1, 17a5b0d42 | commandes, 1 |
| Commande en cours | v1/commande/list | recherche par produit : montants de la commande | 1 ligne sur 2, totaux partiels → entiers | 17a5b0d42 | commandes, 1 |
| Suggestions | v1/suggestion/list | recherche par EAN ; totaux partiels par produit | 0 → trouvée ; totaux entiers | 92f1b71a8 au plus tard | commandes, 2 |
| Gestion des entrées (BL) | v1/commande/list-bons | recherche par nom, CIP ou EAN d'un produit | 0 → trouvé | 1d1c0254b | commandes, 3 |
| Détail d'un BL | v1/commande/bon/items | « Quantité reçue égale à zéro » ; contrôle de date avec « Tous » ou quantité zéro | 24 lignes → 21, 14, 13 | 1d1c0254b | commandes, 4 |
| Périmés saisis | v1/fichearticle/saisieperimes | milieu du nom ; nom du grossiste | 0/2, 0/515 → tous | 26ff3b797 | perimes-tp-bons, 1 |
| Tiers payants | v1/tierspayant/list | « Nom complet » | 0/1 → 1 | 88392fc9a, 2028bf9f9 | perimes-tp-bons, 2 |
| Bons par organisme (liste, totaux, éditions) | v1/facture-subro/list | **toute** recherche sans organisme choisi | 0 → trouvés | 3eccaa4a7 | perimes-tp-bons, 3 |
| Bons par organisme | v1/facture-subro/list | prénom, nom complet, référence de vente, ticket | 0 → trouvés | 6be1fec67 | perimes-tp-bons, 3 |
| Liste de caisse (et export) | v1/caisse/listecaisse | type de règlement : entrées et sorties de caisse absentes | 833/843 → 843 | 83d358dbd | caisse, 1 |
| Gestion de caisse (et PDF) | v1/caisse/resumecaisse | « Au » seul, « Du » vidé | 0/7 → 7 | 0974aea92 | caisse, 2 |
| Attribution fonds de caisse | v1/billetage/list-fond-caisse | nom complet affiché | 0/1 → 1 | 91e2fb13f | caisse, 3 |
| Liste des ventes dépôts | v1/ventestats (dépôts) | type de dépôt | 3 au lieu de 1 et 2 → exact | 7c88c55c6 | ventes-depot-devis, 1 |
| Proforma (et préventes dépôt) | v1/ventestats/devis, preventes-depot | recherche trouvant plusieurs lignes d'un devis | 76 au lieu de 26 → 26 | ab0511aad | ventes-depot-devis, 2 |
| Produits (et « Cocher tout le résultat ») | v1/fichearticle/account | **emplacement « Tous » (ALL)**, seul et combiné | 0/11851 → 11851 | 4164685fb | articles, 1 |
| Gestion des réserves (3 onglets) | v1/reserve/articles | EAN, code grossiste | 0 → trouvé | bd01b1164, 520a1d2c2, 9a48fdf1a | articles, 2 |
| **Évaluation des ventes, « Suggérer »** | v1/evaluation-vente/suggerer | recherche ignorée | 6584 produits suggérés au lieu de 1 → 1 | ef1c4e63a | articles, 3 |
| Pilotage, achats | v1/pilotage/onglet/achats | **famille ou emplacement « Tous » (ALL)** | 0 → comme sans filtre | pas de JSP | articles, 4 |
| **Créer une facture, « Générer »** | v1/facture-tiers-payant/transaction | recherche ignorée | 3 organismes facturés au lieu de 1 → 1 | 534c723a3 | facture-recherche |

Les tests : `src/test/e2e/filtres/test-filtres-{commandes,perimes-tp-bons,caisse,ventes-depot-devis,articles}-2412.js` et `src/test/e2e/facturation/test-facture-recherche-2412.js`.

**Soupçon écarté.** Liste de caisse, heure vidée : le champ de l'écran remet sa dernière valeur, la période est gardée. Le cas n'est possible que par un appel direct de l'API ; rien n'a été changé.

**Test corrigé en cours de route.** Le premier test de la gestion de caisse laissait « Du » à la date du jour (l'écran la pose à l'ouverture). Il vide maintenant « Du ». Il a été rejoué avec l'ancien code remis en place : 0/7, puis 7/7 avec la correction.

## 2. Écarts non corrigés

Tous sont **suspectés** : lus dans le code, pas joués à l'écran.

### À trancher
| Écran | Écart | Depuis | Voulu ? |
|---|---|---|---|
| Gestion de caisse | « Du » vide valait 7 jours avant « Au » dans la JSP ; ici, le seul jour « Au » | 0974aea92 | non tranché |
| **Créer une facture, « Sélection massive »** | après « Tous sélectionner », décocher deux organismes puis « Tous » : les exclusions restent et des organismes non choisis peuvent être facturés, certains plusieurs fois | hérité | non, **risque réel** |
| Créer une facture | période modifiée sans relancer la liste : la facture suit la nouvelle période ; bons de la dernière minute du jour | hérité | non |
| Créer une facture, par sélection de bons et par groupes | « Tous sélectionner » facture sans tenir compte de la recherche ; la JSP faisait pareil | hérité | non, risque réel |
| Factures : relevé PDF et export | numéro exact hors période trouvé à l'écran, absent des documents ; recherche du relevé plus étroite | 9e3c2773e, 4851528f7 | non |
| Bordereaux | sans destinataire, l'écran envoie le texte « null » : liste vide | inconnu | non |
| Règlements, dossiers en attente, récapitulatif par organisme | pages 2 et 3 pouvant répéter la page 1 (taille de page fixe) ; filtres perdus en changeant de page | hérité | non |
| Factures de groupe | total trop petit en cherchant un numéro de facture de groupe | hérité | non |
| Inventaire, « Articles manquants » | requête du total mal écrite, total sans doute à 0 | hérité | non |
| Produits | recherche par EAN et code grossiste perdue ; le champ annonce « Nom ou CIP » | 4164685fb | peut-être |
| Évaluation des ventes | recherche par EAN perdue ; articles sans vente absents | ef1c4e63a | peut-être |
| Ventes en attente | recherche par EAN perdue | ab0511aad | non tranché |
| Ventes terminées | « Au » vidé fait ignorer « Du » ; vente sans caissier absente | 7c88c55c6 | non |
| Choisir un assuré | type de client ignoré | 75cd3cafe | non |
| Création d'inventaire | intervalle De / A inaccessible | e4385c13c | non tranché |

### Visibles seulement avec des dépôts
Mouvements de caisse (067dd48ae), fonds de caisse (91e2fb13f), ventes en attente (3a9e9dbb7), liste de caisse avec « voir toute l'activité » (adf7b61c8), bons par organisme (6be1fec67), suivi détail stock / ventes (b7c3bb8cf), emplacements proposés à la création rapide (95a2a434a) et au basculement (86db58814).

### Voulus, ou sans doute
Lots : période sur la date de création (b8d1989f6). Listes de familles : « commence par » (95a2a434a, bf60a127e, 9af460fd6). Articles vendus : filtre sur le seuil (8548ebe9b). Début de numéro de facture limité à la période (9e3c2773e). Relevé de groupe sur un an (e6491a591). Écran « Ventes sans bon » retiré (2bffa1424).

### Vus en testant, sans lien avec la migration
- Une recherche lancée depuis la page 2 garde la page courante et peut paraître vide (`load()` au lieu de `loadPage(1)`) : proforma, commandes, suggestions, BL.
- Suggestions et gestion des entrées : une douchette qui envoie Entrée aussitôt après le code fait partir le texte précédent (`val.value` au lieu de `getValue()`).

## 3. Contrôles

| Demande de CLAUDE.md | Réponse |
|---|---|
| Où la donnée apparaît, et rapprochement | total et lignes de chaque écran = base, dans les six tests ; gestion de caisse : écran = base, période du PDF = écran ; caisse et ventes dépôts : montant du bas = base ; produits : liste = nombre annoncé par « Cocher tout le résultat » ; factures : liste = facture créée = bons en base. |
| Règles de calcul, et cohérence | `PeriodeSaisieCoherenceTest` (5 000 tirages), `FactureParNomTest` (2 000 tirages), `FiltresJspRestCoherenceTest` (combinaisons de filtres, paramètres SQL, « ALL »). |
| Traces attendues, et bilan | commandes, BL, ventes dépôt, suggestions et factures d'essai retirés ; empreintes avant / après identiques. |
| Écrans touchés, et ergonomie | seul le contenu des listes change, sauf « Montant Total » des ventes dépôts, contrôlé à 1280 × 600, 1366 × 768 et 1920 × 1080 (voir ci-dessous) ; le test du défilement des suggestions et celui des boutons de « Créer une facture » ont été rejoués. |
| Cas variés | filtre vide, seul, combiné, « Tous », page suivante, milieu de texte, EAN, code grossiste, plusieurs organismes, quantités supérieures à 1 et nulles. |

**Vitesse** (requêtes seules, base `capitale`) : recherche d'un BL sur 18 188 bons, 0,16 s avant et 0,20 s après ; liste de caisse en espèces sur deux ans, 2,07 s avant et 2,03 s après.

### Résultats des tests (domaine 9, base `capitale`)

| Test | Ancien code | Code corrigé |
|---|---|---|
| filtres/test-filtres-commandes-2412 | 21/39 | 39/39 |
| filtres/test-filtres-perimes-tp-bons-2412 | 9/18 | 20/20 |
| filtres/test-filtres-caisse-2412 | 14/19 | 22/22 |
| filtres/test-filtres-ventes-depot-devis-2412 | 5/8 | 16/16 |
| filtres/test-filtres-articles-2412 | 10/24 | 24/24 |
| facturation/test-facture-recherche-2412 | 12/17 | 19/19 |

Les nombres de contrôles diffèrent : des contrôles ont été ajoutés après la relecture de Codex.

**Écrans voisins.** 18 tests rejoués après la première série de corrections, 16 au vert. Les trois contrôles en échec échouent à l'identique avec l'ancien code remis en place : ce ne sont pas des régressions.
- `facturation/test-bons-organisme-1511` : 4/5, clic impossible sur la croix d'une liste ;
- `filtres/test-impressions-filtres` : 15/17, noms des rayons absents de l'évaluation des ventes et de la feuille de match.

Après la seconde série (points de Codex), les voisins de facturation (16/16 et 30/30) et `test-filtre-multiple-menus` (62/62 seul ; un premier passage avait été coupé par un plantage du navigateur) ont été rejoués. Les autres voisins ne l'ont pas été.

### Contre-vérification par Codex

Codex a relu le code, joué les tests Java (6/6) et contrôlé des requêtes. **Il n'a joué aucun des six tests d'écran** : son bac à sable lui refuse la création du verrou. Sa recommandation était de ne pas fusionner en l'état. Rapport complet : `docs/notices/codex-audit-filtres-jsp-rest-2412/RETOUR_CODEX.md`.

| Point de Codex | Reconfirmation | Test | Suite |
|---|---|---|---|
| 1.4 Bons par organisme : le nom affiché (ayant droit) n'est pas trouvé | exact, préexistant | 0 bon au lieu de 1 | corrigé, 20/20 |
| 1.5 Ventes dépôts : « Montant Total » faux | exact, préexistant : il restait à 0 | 0 au lieu de 8 100, 1 100, 7 000 et 2 300 | corrigé, mêmes conditions que la liste |
| 1.2 Facture lancée pendant un chargement | exact, laissé par ma première correction | recherche vide envoyée, donc tous les organismes | corrigé, la dernière liste affichée fait foi |
| 5.1, 5.2 Nettoyage des tests trop large | exact, introduit | relecture | corrigé : lignes écrites pendant l'essai seulement |
| 5.3 Contrôles trop faibles (suggestions, totaux de caisse, montant dépôt) | exact | renforcés | total de caisse exact ; suggestions exactes |
| 1.1 Facture, « Sélection massive » : exclusions gardées après avoir décoché « Tous » | code relu, préexistant, **grave** | pas encore joué | suspecté, tâche à part |
| 1.2 Facture : dates modifiées sans relancer la liste | code relu, préexistant | pas joué | suspecté, même tâche |
| 1.3 Facture : liste jusqu'à 23:59, génération jusqu'à 23:59:59 | code relu par Codex, préexistant | pas joué | suspecté, même tâche |
| 1.6 Gestion de caisse : 7 jours | déjà signalé | - | à trancher (partie 2) |
| 1.7 Réserve : code cherché au milieu, pas seulement au début | exact, choisi : même règle que le nom et le CIP | - | gardé |
| 1.8 « Suggérer » suit le texte en cours de frappe | exact, préexistant pour les autres filtres | pas joué | suspecté |
| 1.9 Description de l'article non cherchée | sans effet : nom et description identiques sur tous les articles des cinq bases vérifiées | - | écarté |
| 1.10 Fonds de caisse sans limite d'emplacement ; statuts du détail BL ; textes non encodés des éditions | non rejoués | - | suspectés |
| 3 Caisse plus lente | deux ans, 350 000 mouvements : 2,3 s avant, 2,5 à 2,8 s après | mesure SQL, trois passages, d'autres tests tournaient | gardé |
| 5.4 Lanceur qui affiche « code 0 » | exact, script personnel hors dépôt | - | les bilans ont été lus test par test |

**Deuxième relecture par Codex**, limitée aux corrections ci-dessus : aucun défaut démontré dans le code de l'application. Deux contrôles trop tolérants (facture, total de caisse) ont été durcis et rejoués : 19/19 et 22/22. Il signale aussi que le nettoyage du test de facturation supprimerait une facture créée au même moment par un autre poste, pour le même organisme et le même jour : cas laissé, le test ne tourne que sur une copie, sous verrou. `montantDepot` ne multiplie pas les ventes : ses jointures portent sur des clés primaires.

**Ergonomie des ventes dépôts.** Montant et pagination visibles et cliquables aux trois tailles (à 1280 × 600, après un tour de molette). Défaut ancien constaté : « Rechercher » sort de l'écran à droite à 1280 et 1366 de large ; la touche Entrée dans le champ de recherche fonctionne. Non corrigé.


## 4. Proposition pour le validateur

À inscrire dans `src/test/e2e/validateur/catalogue.js`, non fait ici. Les tests cherchent leurs données dans la base et affichent « SANS OBJET » si un cas n'y existe pas ; ils n'ont tourné que sur `capitale` : les jouer une fois sur la base de la campagne avant de les inscrire.

```js
/* module des commandes et receptions */
t('filtres/test-filtres-commandes-2412.js', 'ecran', ['non-regression', 'rapprochement', 'bilan']),
/* module de la fiche article */
t('filtres/test-filtres-articles-2412.js', 'ecran', ['non-regression', 'rapprochement', 'bilan']),
/* module de la caisse */
t('filtres/test-filtres-caisse-2412.js', 'ecran', ['non-regression', 'rapprochement']),
/* module de l'assurance et de la facturation */
t('facturation/test-facture-recherche-2412.js', 'ecran', ['non-regression', 'rapprochement', 'bilan']),
t('filtres/test-filtres-perimes-tp-bons-2412.js', 'ecran', ['non-regression', 'rapprochement'], false),
/* module des ventes */
t('filtres/test-filtres-ventes-depot-devis-2412.js', 'ecran', ['non-regression', 'rapprochement', 'bilan', 'ergonomie'], false),
```
Java : `FiltresJspRestCoherenceTest`, `PeriodeSaisieCoherenceTest`, `FactureParNomTest`.

## 5. Tableau complet des écrans comparés

« = » : même règle dans la JSP et le REST. Les repères (B1, E3...) sont propres à chaque lot. Dans ce tableau, un écart est l'avis de la lecture du code ; son état final est donné aux parties 1 et 2.

### Lot A : Stock et articles (37 lignes)

| Écran (JS) | Route | JSP | Filtres vides | Chaque filtre seul | Combinés | ALL | Verdict |
|---|---|---|---|---|---|---|---|
| famille/Products.js (Gestion des articles) | v1/fichearticle/… (+ account-lot) | sm_user/famille/ws_data.jsp | = | **recherche : EAN et code grossiste perdus** | idem | **emplacement « Tous » : 0 article** | **ÉCARTS P1, P2** |
| suivistockvente/EvaluationVenteMoyenneManager.js | v1/evaluation-vente | ws_data_evaluation_ventemoyenne.jsp | **articles sans vente absents** | **EAN et code grossiste perdus** | = | = | **ÉCART A-E2** |
| idem, bouton Suggérer | v1/evaluation-vente/suggerer | aucune trouvée | = | **recherche ignorée** | **recherche ignorée** | = | **ÉCART A-E1** |
| stockmanagement/reserve (onglets Réserve) | v1/reserve/… | stockmanagement/reserve/ws_data.jsp | = | **EAN et code grossiste perdus** | idem | = | **ÉCART A-R1** |
| SuiviDetailStockVenteManager | v1/stock-movements | ws_data_mouvement_*.jsp | **ventes de tous les emplacements** | idem | idem | = | **ÉCART A-M1** |
| Report/saisieperimes/SaisiePerimeManager.js | v1/fichearticle/saisieperimes | ws_data.jsp (supprimée, visible en 26ff3b797^) | = | **« commence par » au lieu de « contient » ; libellé grossiste perdu** | idem | = | **ÉCART A-S1** |
| Report/saisieperimes/action/add.js (produits) | recherche produits des périmés | WarehouseManager.getListArticle | = | = | = | n/a | identique |
| Report/saisieperimes/action/add.js (saisie en cours) | saisie-encours | WarehouseManager.getProducts | toutes dates + emplacement, au lieu du jour | = | = | n/a | changé, voulu (audit 06, PE-02/PE-04) |
| Basculement : liste des produits | v1/zones-geographiques/… | JSP de basculement | déjà corrigé | = | = | = | corrigé avant ce lot |
| Basculement : listes origine / destination | v1/zones-geographiques | StockManager.getZone | **zones des dépôts avec privilège** | idem | idem | n/a | **ÉCART A-Z1** |
| ZoneGeographiqueManager | v1/zones-geographiques | zonegeographique/ws_data.jsp | = | « contient » au lieu de « commence par » | = | n/a | élargi, voulu |
| updatezonegeo.js | v1/referentiel-article/zones-geographiques | même méthode bll | = | = | = | n/a | identique |
| EtatStockManager | état de stock REST | même méthode StockManager.etatStock | = | = | = | = | identique |
| Lots | v1/… (LotServiceImpl) | bonLivraisonManagement | = | **période sur la création, plus sur la modification** | idem | = | ÉCART A-L1, mineur, peut-être voulu |
| EtiquetteManager, EtiquettePanier, addBis.js | v1/etiquette-panier… | stockmanagement/etiquette/ws_data*.jsp | = | = | = | = | identique |
| detailArticle.js / detailArticleOther.js : fiche | v1/produit-search/fiche | sm_user/famille/ws_data.jsp | = | = | = | n/a | identique |
| detailArticle.js : Infos.Consommations | v1/suivi-stock-vente/detail-sortie-famille | ws_data_mouvement_vente.jsp / ws_data_detailsortie_famille.jsp | = | = | = | n/a | identique au comportement réel (D1) |
| detailArticle*.js : commandes | v1/commande/produit/commande/famille | getListeLivraisonByProductAndGrossiste | = (aujourd'hui) | recherche réduite au n° de BL, sans effet (produit déjà fixé) | = | = | identique |
| detailArticle*.js : ventes par famille | stat-vente-famille | même méthode bll | = | = | = | n/a | identique |
| mouvementprix | MouchardPrixService | ws_data mouvementprix | = | = | = | = | identique (même JPQL) |
| Valorisation | v1/produit/… (ProduitServiceImpl:2602-2632) | listes JSP, remplacées par des cases | sélection vide bloquée par un message | = (ids à virgules) | = | = | identique |
| store/Search.js | v1/produit-search/produits | commandemanagement/order/ws_data_init.jsp | = | = + EAN fabricant | = | n/a | élargi |
| Écrans sur v1/vente/search (saisies commande, BL, livraison) | v1/vente/search | ws_data_initial.jsp / ws_data_jdbc.jsp | = | CIP, code article, nom, EAN présents (SalesServiceImpl:5547-5550) | n/a | n/a | pas de perte vue ; comparaison sommaire |
| SuggerercdeManager | v1/referentiel-article/recherche-produits | ws_search_data.jsp | = | = | n/a | n/a | identique (même méthode) |
| ArticleVendu / ArticleVenduBis | SalesStatsServiceImpl | Preenregistrement.articlesVendusSpecialisation | = | **seuil : compare le seuil mini, plus le stock** | idem | = | ÉCART A-A1, vraisemblablement voulu |
| FamilleManager (liste + PDF) | v1/produit-search/fiche | sm_user/famille/ws_data.jsp | = | = + zone, TVA, stock | = | = | identique / élargi |
| FamilleManager : DCI, TVA | v1/common/dcis, tvas | ws_data dci, codetva | = | = | n/a | = | identique |
| famille/action/add.js : liste Famille | v1/common/famille-articles | famillearticle/ws_data.jsp | = | **« commence par » au lieu de « contient »** | n/a | n/a | ÉCART A-F1, mineur |
| dci-famille | route REST DCI | ws_data dci | = | « contient », statut NULL accepté | = | n/a | élargi, voulu |
| addgrossiste.js | v1/famille-grossiste | même méthode bll | = | = | = | n/a | identique |
| maxVente.js | v1/referentiel-article/valeur-max-vente | ws_data_maxVente.jsp | n/a | n/a | n/a | n/a | identique (lecture d'un paramètre) |
| qtyorder | v1/produit/stats/vente-annuelle | JSP des quantités | = | = | = | = | identique (année lue sur la date de vente, mineur) |
| Inventaire : liste, lignes, critères | v1/inventaire/… | ws_data inventaire | = | = + recherche | = | = | identique |
| Inventaire : addArticle.js | v1/inventaire/articles-unitaires | ws_data_article.jsp | = | « contient » + nom | = | n/a (l'écran convertit null en "") | élargi |
| Report/peremptions | v1/fichearticle/perimes | aucune | — | — | — | géré (FiltreListe) | REST dès le premier commit, rien à comparer |
| SuiviStockVenteManager, ajustementmanagement, doDecondition, changeProduitEmplacement | — | toujours en JSP | — | — | — | — | non migrés |
| stockmanagement/perime/PerimeManager.js, store/Statistics/* | — | toujours en JSP | — | — | — | — | non migrés ; déclaré dans app.js:432 pour PerimeManager, vie réelle non vérifiée |

### Lot B : Inventaire, commandes, fournisseurs, référentiels (46 lignes)

| Écran (JS) | Route | JSP | Filtres vides | Chaque filtre seul | Combinés | ALL | Verdict |
|---|---|---|---|---|---|---|---|
| bonlivraison/action/add.js (détail d'un BL) | v1/commande/bon/items/{id} | bonlivraisondetail/ws_data | identique | « Quantité reçue égale à zéro » et « Produits avec contrôle de date » ignorés | le contrôle de date n'agit qu'avec PRIX | identique | **ÉCART B-B1** |
| bonlivraison/BonLivraisonManager.js | v1/commande/list-bons | bonlivraison/ws_data | identique (statut enable ; les BL sans ligne apparaissent en plus) | recherche limitée au n° de BL | sans objet | sans objet | **ÉCART B-B2** |
| order/OrderManager.js | v1/commande/list | order/ws_data | identique | recherche : libellé du grossiste et EAN perdus | sans objet | sans objet | **ÉCART B-B3** |
| Report/saisieperimes/SaisiePerimeManager.js | v1/fichearticle/saisieperimes | Report/saisieperimes/ws_data | identique (jour courant, création ou péremption) | recherche : « contient » devenu « commence par », libellé du grossiste perdu ; nouveaux filtres corrects | identique | géré (FiltreListe) | **ÉCART B-B4** |
| commandemanagement/lots (LotGrid, LotsManager) | v1/lot/listlot | lots/ws_data | jour courant, mais sur la date de création au lieu de la date de mise à jour | même recherche | identique | sans objet | **ÉCART B-B5** (sans doute voulu) |
| suggestion/Suggestion_Manager.js | v1/suggestion/list | suggestionOrder/ws_data | statuts clôturée et commandée en plus (voulu) | recherche : EAN perdu | identique | « Tous les statuts » = vide : correct | **ÉCART B-B6** |
| stockmanagement/etatstock/EtatStockManager.js, famille/action/add.js (liste Famille) | v1/common/famille-articles | famillearticle/ws_data | identique | « contient » devenu « commence par » (code ajouté) | sans objet | sans objet | **ÉCART B-B7** |
| famille/action/add2.js (liste Famille) | v1/common/famillearticle | famillearticle/ws_data | identique | même perte que B7 | sans objet | sans objet | **ÉCART B-B7** |
| famille/action/add2.js (liste Emplacement) | v1/common/emplacement | zonegeographique/ws_data | restriction à l'emplacement de l'utilisateur perdue | identique | restriction perdue | sans objet | **ÉCART B-B8** |
| inventaire/action/addBis.js, selectionCriteres.js | v1/inventaire/criteres et creation | ws_data_other (zone, famille, grossiste), ws_transaction | tout l'axe, comme avant | intervalle De / A inaccessible | identique | « Tous » = vide, "0" et "%%" neutralisés | **ÉCART B-B9** |
| inventaire/InventaireManager.js | v1/inventaire/liste | inventaire/ws_data | identique | recherche ignorée avant, active maintenant | identique | géré | sans perte |
| inventaire/action/editInventaireManager.js, detailInventaireManager.js | v1/inventaire/detail | ws_data_inventaire_famille | identique (mêmes méthodes) | identique ; compteur « Articles manquants » : défaut hérité H1 | identique | géré (ALL, "null") | identique, sauf hérité H1 |
| inventaire/action/addArticle.js | v1/inventaire/articles-unitaires | JSP article unitaire | identique | élargi à « contient » | identique | géré | sans perte |
| Critère Utilisateur de l'inventaire | v1/inventaire/criteres | sm_user/utilisateur/ws_data | saisisseurs, sinon tous | élargi | sans objet | « Tous » masqué pendant une recherche (voulu, 12/12) | sans perte |
| order/action/add.js (détail d'une commande) | v1/commande/commande-en-cours-items | orderdetail/ws_data | identique (ALL par défaut) | identique (CIP ou nom, « commence par ») | identique | identique | identique |
| cmde_passees/OrderPassManager.js | v1/commande/list/passees | order/ws_data_order_passed | sans objet | sans objet | sans objet | sans objet | écran mort (JS supprimé, route sans appelant JS) |
| cmde_passees/action/livraison.js, order/action/manageorderpass.js | sans objet | orderdetail | sans objet | sans objet | sans objet | sans objet | écran mort (JS supprimé) |
| cmde_passees/action/edit.js | v1/grossiste/all | grossiste/ws_data | identique | identique | sans objet | sans objet | identique (fenêtre de l'état de contrôle) |
| grossisteview.js (commandes) | v1/commande/grossiste/{id} | order/ws_data_order_passed_grossiste | identique (4 mêmes statuts) | recherche ignorée des deux côtés | sans objet | sans objet | identique |
| grossisteview.js (contrôle d'achat) | v1/grossistes/{id}/etat-controle-achat | etats/ws_data | identique (jour courant) | identique | identique | sans objet | identique |
| etats/EtatControleManager.js | v1/etat-control-bon/list | etats/ws_data | BL annulés retirés, repris par l'onglet « BL annulés » (31/10) | identique, recherche « contient » | identique | « Tous » et ALL gérés | sans perte |
| sm_user/suggerercde/SuggerercdeManager.js | v1/suggestion/list/items | suggerercde/ws_data | identique | identique (CIP, nom, EAN) | sans objet | sans objet | sans perte (filtre de statut des lignes retiré) |
| retourfournisseur/retourFrsManager.js | v1/produit/retours-data | retourfournisseur/ws_data | retours en attente et refusés en plus (voulu, 13/10) | libellé du grossiste non cherché dans le texte ; liste Grossiste disponible | identique | géré | voir note N1 |
| retourfournisseur/action/add.js (lignes) | v1/retourfournisseur/retours-items | retourfournisseurdetail/ws_data | aucun retour : aucune ligne | statut delete non exclu, mais la suppression est physique | sans objet | sans objet | identique |
| retourfournisseur/action/add.js (motifs) | v1/common/motifs-retour | motifretour/ws_data | non comparé à la JSP | non comparé | sans objet | sans objet | non tranché |
| retourfournisseur/action/add.js (produits) | RetourFourData (servlet) | famille/ws_data_retourfrs | non comparé | non comparé | sans objet | sans objet | hors REST |
| Listes de grossistes | v1/grossiste/all, v1/grossistes | grossiste/ws_data, ws_data_other | identique | identique (libellé ou code) | sans objet | sans objet | identique |
| addgrossiste.js, addfamillegrossiste.js | v1/famille-grossiste | famillegrossiste/ws_data | identique | identique (même méthode) | identique | sans objet | identique |
| Listes de familles (autres écrans) | v1/familles-article | famillearticle/ws_data(_other) | identique | « contient », code en plus | sans objet | géré | sans perte |
| Listes de zones (EtatStock, basculement, detailArticleOther) | v1/zones-geographiques, v1/referentiel-article/zones-geographiques | zonegeographique/ws_data | même visibilité par emplacement | élargi à « contient » | identique | géré | sans perte |
| basculement.js (produits) | v1/zones-geographiques/produits | stock/ws_productbyzone | cas exemple, déjà corrigé (5163e4481, 23/12) | identique | identique | sans objet | corrigé |
| TVA, DCI, laboratoires, codes de gestion, types d'étiquette | v1/common/tvas, v1/common/dcis, v1/referentiel-article/* | codetva, dci, fabriquant, codegestion, typeetiquette | identique | identique ou élargi | sans objet | sans objet | sans perte |
| Codes d'acte, DCI d'un produit | v1/referentiel-article/codeactes, dci-famille | codeacte, dci/ws_data_dci_famille | identique d'après le code REST | idem | sans objet | sans objet | JSP non relue |
| addClientLast.js (villes, types de client, catégories, risques, types de tiers payant) | v1/common/* | ville, typeclient, categorieayantdroit, risque, typetierspayant | identique | la JSP ignorait la saisie ; REST filtre « commence par » | sans objet | sans objet | sans perte |
| Report/statqties/qtygrid.js | v1/produit/stats/vente-annuelle | Report/qtyorder/ws_data | identique (année courante) | identique | identique | géré ; la JSP comparait à « ALL » | sans perte |
| Report/activities/rapportactivite.js | v1/recap/activites | recapactivities/ws_data | jour courant | dates seules, même emplacement | sans objet | sans objet | sans perte |
| Report/analyseFrequentationOff | v1/frequentation-horaire | visitorstatistics/ws_data | jour courant | identique (vente close, non annulée, montant positif) | sans objet | sans objet | identique |
| Report/statistiquefamillearticle | aucune | statistiquefamillearticle | sans objet | sans objet | sans objet | sans objet | écran mort (JS absent) |
| litige/LitigeManager.js | v1/litiges | litige/ws_data | litiges ouverts par défaut ; la JSP rendait tout | la JSP ignorait tous les filtres ; ils fonctionnent | identique | filtre de statut | sans perte (choix d'écran) |
| etiquette/EtiquetteManager.js | v1/etiquette | etiquette/ws_data | identique (mêmes statuts, même emplacement) | élargi à « contient » | identique | sans objet | sans perte |
| famille/action/detailArticleOther.js (ventes) | v1/suivi-stock-vente/detail-sortie-famille | suivistockvente/ws_data_detailsortie_famille | identique | identique (même méthode) | identique | sans objet | identique |
| famille/action/detailArticle.js (ventes) | v1/suivi-stock-vente/detail-sortie-famille | suivistockvente/ws_data_mouvement_vente | jour courant | requête d'origine non relue | non tranché | sans objet | non tranché |
| detailArticle.js, detailArticleOther.js (statistiques) | v1/suivi-stock-vente/stat-vente-famille | ws_data_statVente_famille | identique (même méthode) | sans objet | sans objet | sans objet | identique |
| detailArticleOther.js (commandes) | v1/commande/produit/commande/famille/{id} | perime/ws_data_famille | la JSP listait autre chose (périmés) | pas comparable | pas comparable | sans objet | source changée (a1c5f601e), non tranché |
| rupturefournisseur/RuptureFournisseurManager.js | v1/grossiste/all (liste seule) | rupturefournisseur/ws_data | la grille est encore en JSP | sans objet | sans objet | sans objet | pas de passage en REST |
| EtatStockManager.js (grille) | v1/etat-stock | JSP état du stock | même méthode d'après le commentaire Java | idem | idem | idem | JSP non relue |

### Lot C : Facturation des tiers payants et groupes (25 lignes)

| Écran (JS) | Route | JSP | Filtres vides | Chaque filtre seul | Combinés | ALL | Verdict |
|---|---|---|---|---|---|---|---|
| J/editfacture/EditFactureManager.js | facture-tiers-payant/list | facturation/ws_data.jsp | identique | début de n° hors période : plus trouvé (E9) ; n° exact : trouvé | n° exact : période et tiers payant ignorés, comme l'ancien champ code | « Tout » règlement = vide, identique | liste cohérente ; écart de relevé/export (E4, E5) |
| J/editfacture/EditFactureManagerSo.js | list | ws_data.jsp | - | - | - | - | écran mort (classe redéfinie, chargé nulle part) |
| J/factureregle/FactureRegleManager.js | list | ws_data.jsp | identique | identique | identique ; perdus en page 2 (hérité) | identique | identique ; suppression cassée, héritée (H4). Accès par le menu non vérifié |
| J/editfacture/action/add.js, grille des tiers payants | assiette, puis transaction | ws_data_detail_tiers_payant.jsp, ws_transaction.jsp | identique | `search_value` filtre la liste, pas l'action | idem | « Tous » ignore la recherche | **écart E1** ; H1 |
| J/editfacture/action/add.js, mode par groupes | groupe-tierspayant/bons-groupe, puis facturation-groupe | groupe/ws_facturation.jsp pour l'action | identique | recherche ignorée par l'action | idem | mode 0 : tout le groupe | **écart E3** (hérité) ; H2 |
| J/editfacture/action/add.js, sélection de bons | tous-bons, puis facturation-bons | groupe/ws_selectedBons.jsp pour l'action | identique | recherche ignorée par l'action | idem | mode 0 : tous les bons | **écart E2** (hérité) |
| J/editfacture/action/add.js | groupe-tierspayant/facture-data | JSP du groupe | identique | identique | identique | sans objet | identique |
| J/editfacture/action/add.js | order-detail/list | orderdetail/ws_data.jsp | '' : JSP rien, REST tout (15 lignes) | identique | identique | sans objet | écart invisible : magasin lié à aucune grille affichée |
| J/factureregle/action/add.js | assiette, order-detail | idem | - | - | - | - | écran mort (même nom de classe que editfacture/action/add.js, qui est chargé) |
| J/diffclient/action/BuyDiffere.js | assiette, order-detail | idem | identique | `lg_customer_id` lu par aucun des deux | identique | sans objet | vraisemblablement écran mort (xtype ouvert par personne) |
| J/editfacture/action/detailTransactionTiersPayant.js | detail-facture | ws_data_detail_facture.jsp | identique | identique | recherche perdue en page 2 (hérité) | sans objet | identique |
| J/editfacture/action/detailTransactionTiersPayant.js | details-vente | ws_data_details_vente.jsp | sans vente : réponse vide (voulu) | identique | identique | sans objet | identique |
| J/editbordereau/action/addBordereau.js | list?impayes=impayes | bordereau/ws_data_detail_tiers_payant_bordereau.jsp, jamais présente dans git | `lg_customer_id=null` : liste vide | dates : correct | idem | sans objet | **écart E6** ; comparaison à la JSP impossible |
| J/editbordereau/action/add.js | list?impayes=impayes | idem | - | - | - | - | aucun ouvreur trouvé, vraisemblablement mort |
| G/groupe.js | groupe-tierspayant/list | groupe/ws_*.jsp | identique | identique (commence par) | identique | sans objet | identique |
| G/groupeInvoices.js | invoices | groupe/ws_groupeInvoices.jsp | identique (1 mois) | n° de facture de groupe : total faux (E8) | idem | -1 = tous, identique | liste identique ; relevé : E7 |
| G/action/facturegroupe.js | invoice-details | groupe/ws_invoiceDetails.jsp | identique | filtre de groupe ajouté (voulu) | identique | -1/vide ignoré | identique |
| G/reglementGroup.js | invoices-reglement, reglement-facture/groupe | groupe/ws_invoices.jsp, ws_reglement.jsp | identique | identique | identique | mode 0/1 identique | identique ; au-delà de 200 factures, suite en page 2 (voulu) |
| G/action/groupetierspayants.js | tiers-payants, transaction modes 5/6 | ws_groupe_notein.jsp, ws_groupe_tierspayant.jsp | identique | identique | identique | « Tout basculer » envoie la recherche | identique |
| Liste déroulante des tiers payants | reglement-facture/tierspayants | ws_search_data.jsp | identique | identique | identique | sans objet | identique |
| Liste déroulante des tiers payants | client/tiers-payants | tierspayant/ws_data.jsp, supprimée | tous les actifs | « contient » (voulu, demande du 28/10) | identique | sans objet | voulu |
| Types de tiers payant | reglement-facture/types-tierspayant | JSP du type | identique | saisie ignorée des deux côtés | identique | sans objet | identique |
| Types de facture | reglement-facture/types-facture | inexistante dans git | - | - | - | - | comparaison impossible |
| Grossistes | reglement-facture/grossistes | JSP grossiste | identique | identique | identique | sans objet | identique |
| J/reglement/FactureenAttendeEditionManager.js | facture-tiers-payant/dossiers-en-attente/list | journalvente/ws_facture_ententeedition.jsp | identique (jour) | identique | identique ; heures ignorées des deux côtés | sans objet | identique |

### Lot D : Règlements, clients, tiers payants, balances âgées, litiges (40 lignes)

| Écran (JS) | Route | JSP | Filtres vides | Chaque filtre seul | Combinés | ALL | Verdict |
|---|---|---|---|---|---|---|---|
| sm_user/reglement/ReglementManager.js | v1/reglement-facture/list | sm_user/reglement/ws_data.jsp | = (jour) | = | = | sans objet | Identique (même méthode) ; voir H1 |
| sm_user/reglement/action/DoReglement.js | v1/reglement-facture/details-bordereau | ws_data_reglement_by_bordereau.jsp | = | = | = | sans objet | Identique |
| idem | v1/reglement-facture/types-reglement, modes-reglement | ws_mode_reglemnt.jsp, modereglement/ws_data.jsp | = | = | = | sans objet | Identique |
| sm_user/reglement/action/ReglementDetails.js | v1/reglement-facture/details | ws_details_reglement.jsp | = | = | = | sans objet | Identique |
| écrans de règlement et factures | v1/reglement-facture/types-tierspayant, tierspayants | typetierspayant/ws_data.jsp, tierspayant/ws_data.jsp | = | = | = | = (→ %%) | Identique |
| sm_user/reglement/FactureenAttendeEditionManager.js | v1/facture-tiers-payant/dossiers-en-attente/list (v1/dossiers-attente-edition/list n'existe plus) | journalvente/ws_facture_ententeedition.jsp | = | = | = | sans objet | Identique ; voir H1 |
| store/RecpaOrganisme.js, sm_user/RecapOrganisme/RecapManager.js | v1/reglement-facture/recap-organisme/list (remplace v1/recap-organisme/list) | RecapOrganisme/ws_data.jsp | = | = | = | sans objet | Identique ; voir H1, N2 |
| balanceagee/BalanceageeManager.js | v1/balance-agee/recap/liste | ws_data_balance_agee.jsp | = (mieux géré) | = (dates ignorées des deux côtés) | = | = | Identique |
| balanceagee_detail/BalanceageeDetailManager.js | v1/balance-agee/mensuel/liste | ws_data_balance_agee_detail.jsp | = | = | = | = | Identique |
| balanceagee_detail/BalanceageeRecapitulatifDetailManager.js | v1/balance-agee/detail/liste | ws_data_balance_agee_recapitulatifdetail.jsp | = | = ; client ignoré des deux côtés (zone cachée) | = | = | Identique ; voir H2 |
| idem | v1/tierspayant/clients-combo | client/ws_data_compteclttierspayants.jsp | = | = | = | REST ne gère pas « ALL » (API seule) | Identique à l'écran |
| balances, litiges | v1/tierspayant/combo | tierspayant/ws_data_other.jsp | = | = | = | « Tous » = vide, = | Identique |
| TiersPayantManager.js, action/add.js, balances, bons | v1/tierspayant/types | typetierspayant/ws_data.jsp | = | aucun filtre envoyé | = | = | Identique |
| sm_user/journalvente/FactureSubrogatoireManager.js | v1/facture-subrogatoire/liste | ws_facture_subrogatoire.jsp | = | = | = | = | Identique (même vue, mêmes privilèges) |
| **sm_user/journalvente/FactureSubrogatoireBisManager.js** (+ FactureSubrogatoireCtr.js) | v1/facture-subro/list | ws_facture_subrogatoire_other.jsp (supprimée) | = pour les zones ; périmètre d'emplacement différent | **recherche : prénom, nom + prénom, réf. vente, ticket perdus** | idem | = | **Écarts D1 et D2** |
| **tierspayant/TiersPayantManager.js** | v1/tierspayant/list | tierspayant/ws_data.jsp (supprimée) | = | **recherche : nom complet perdu** ; type = | idem | pas d'entrée « Tous » | **Écart D3** (l'écran n'appelait déjà plus la JSP) |
| **tierspayant/TiersPayantDesactiveManager.js** | v1/tierspayant/list?str_STATUT=disable | tierspayant/ws_data.jsp | = (statut respecté) | **recherche : nom complet perdu** ; type = | idem | idem | **Écart D3** |
| tierspayant/action/detailstierspayant.js | v1/tierspayant/gestion/clients | tierspayant/ws_client.jsp | = | = | = | sans objet | Identique |
| idem | v1/tierspayant/gestion/compte | ws_tierspayantaccount.jsp | = (01/12/2015 → jour) | = | = | sans objet | Identique |
| tierspayant/action/add.js | v1/facturation/modelfacture/liste | ws_data_model.jsp | non comparé en détail | aucun filtre à l'écran | - | - | Non tranché (hors filtre) |
| listes déroulantes TP | v1/client/tiers-payants | tierspayant/ws_data_search.jsp | = (actifs) | « contient » au lieu de « commence par » (voulu) | = | = | Élargi, voulu |
| configmanagement/client/ClientManager.js | v1/client/gestion | client/ws_data.jsp | = | = ; recherche élargie (prénom, téléphone, « contient ») | = | « Tous les types » = vide, = | Identique ou plus large ; voir N1 |
| client/ClientDesactiveManager.js | v1/client/gestion?actifs=false | client/ws_data.jsp (str_STATUT=disable) | = | = | = | sans objet | Identique ; voir H1 |
| client/action/venteClient.js | v1/client/gestion/ventes | client/ws_vente.jsp | = (jour) | = | = | sans objet | Identique (mêmes méthodes, repli client standard compris) |
| idem | v1/client/gestion/tiers-payants-liste | client/ws_clientTierspayant.jsp | = | = | = | sans objet | Identique |
| client/action/showclttierspayant.js, detailsclient.js | v1/client/gestion/tiers-payants | compteclienttierspayant/ws_data.jsp, clienttierspayants.jsp | = | = | = | sans objet | Identique ; compte désactivé : voit en plus ses TP (voulu) |
| client/action/detailsclient.js, addcltayantdroit.js | v1/ayants-droits | clientayantdroits.jsp, ayantdroit/ws_data.jsp | = | = | = | sans objet | Identique |
| client/action/addClientLast.js | v1/common/types-client, types-tiers-payant, categories-ayant-droit | typeclient, typetierspayant, categorieayantdroit/ws_data.jsp | = | listes de choix ; JSP catégories non relue | = | « ALL » non envoyé | Pas d'écart vu ; villes et risques non comparés |
| compteclient/action/addclttierspayant.js | v1/client/tiers-payants | tierspayant/ws_data.jsp | = | élargi | = | sans objet | Pas d'écart |
| clientaccounttierspayant/ClientAccountTPManager.js | v1/client/gestion/tiers-payants | compteclienttierspayant/ws_data.jsp | = | = | = | sans objet | **Écran probablement mort** : aucun appel de `clientaccounttpmanager` dans le JS |
| litige/LitigeManager.js | v1/litiges | litige/ws_data.jsp | « ouverts » par défaut au lieu de tout (voulu) | la JSP ignorait tous ses filtres ; REST les applique | OK | « tous » = tout, OK | Refonte voulue, amélioration |
| litige/LitigeManager.js, action/add.js | v1/litiges/types | ws_data_typelitige.jsp | = (actifs) | pas de filtre | - | - | Identique |
| litige/action/add.js | v1/litiges/dossiers | ws_compte_client_vente_data.jsp, sm_user/clients/ws_data.jsp (absentes du dépôt), vente/ws_data.jsp | sans TP : vide avec message (voulu) | OK | OK | « Tous » = vide → message | Refonte voulue, pas de comparaison possible |
| view/reglement/Differe.js (`delayed`) | v1/reglement/liste, v1/reglement/delayed, v1/client/delayed | sm_user/diffclient/ws_data.jsp (écran DiffManager.js) | emplacement de l'utilisateur seulement | recherche plus étroite que la JSP | = | « Tous » (état) OK | Pas une migration : voir N3 |
| sm_user/diffclient/DiffManager.js, BuyDiffere.js | (JSP encore appelée) | diffclient/ws_data.jsp | - | - | - | - | Liste non passée en REST ; `diffmanager` jamais appelé dans le JS |
| sm_user/Defferedpaiement/DefferedPaiement.js, Report/listeDiffereClient | (JSP encore appelées) | defferredpayment/*.jsp | - | - | - | - | Non passé en REST (Defferedpaiement) ; Report non relu |
| view/vente/VenteTiersPayant.js (ex DetailsVentesTP.js) | v1/client/ventes-tierspayant, v1/facturation/groupetierspayant | aucune JSP de liste (PDF seul) | OK | OK | OK | OK (« ALL » ignoré) | Pas de référence JSP ; pas de défaut vu |
| GestionCarnetDepotCtr.js | v1/facturation/carnet-depot/* | ws_rp_facture_tiers_payant.jsp (impression) | - | - | - | - | Pas de JSP de liste remplacée |
| sm_user/vente/VenteManagerBis.js (ventes sans bon) | aucune | sm_user/vente/ws_vente_without_bon.jsp | - | - | - | - | **Écran supprimé** par 2bffa1424 ; voir N4 |
| sm_user/editfacture/action/add.js, factureregle/action/add.js | v1/facture-tiers-payant/*, groupe-tierspayant/* | divers | - | - | - | - | Non traité ici (factures et groupes) |

### Lot E : Caisse, ventes, utilisateurs et droits, divers (39 lignes)

| Écran (JS) | Route | JSP | Filtres vides | Chaque filtre seul | Combinés | ALL | Verdict |
|---|---|---|---|---|---|---|---|
| Liste de caisse, Visualiser la caisse (J/view/caisseManager/ListeCaisse.js, VisualisationGrid.js) | v1/caisse/listecaisse (+ export, PDF non relu) | listacaisse/ws_data | heures par défaut : même jour ; une heure vidée : plus aucune période | règlement : mouvements hors vente perdus | mêmes défauts | combo sans « Tous », vide = tout | **Écarts E1, E2, E8** |
| Mouvements de caisse (J/view/sm_user/mvtcaisse/MvtCaisseManager.js) | v1/caisse/mvts-others, -summary | cashtransactiondata/ws_data, mvtcaisse/ws_data | emplacement perdu ; date vidée : liste vide | utilisateur, type : corrects | emplacement perdu | types limités au journal : voulu | **Écart E4** |
| Ajout de mouvement (mvtcaisse/action/add.js) | v1/typeMvtCaisse/list | typemvtcaisse/ws_data | + statut enable | recherche : commence-par au lieu de contient | sans objet | sans objet | Identique à l'écran (différence mineure) |
| Clôture de caisse (sm_user/caisse/CaisseManager.js) | v1/billetage/cloture-data | caisse/ws_data_user_cloture | identique | aucun filtre | sans objet | sans objet | Identique |
| Ouverture de caisse (sm_user/ouverturecaisse) | v1/billetage/ouventure-data | ouverturecaisse/ws_data_user_ouverture | identique | aucun filtre | sans objet | sans objet | Identique |
| Attribution Caisse (sm_user/coffrecaisse/CoffrecaisseManager.js) | v1/billetage/list-fond-caisse | coffrecaisse/ws_data | dates vides = aujourd'hui (identique) ; emplacement perdu | « Nom Prénom » complet ne trouve rien | idem | sans objet | **Écart E5** |
| Gestion de caisse (caisseManager/GestionCaisse.js) | v1/caisse/resumecaisse | gestcaisse/ws_data | aujourd'hui au lieu de 7 jours | « Au » seul ignoré ; utilisateur correct | corrects | vide = tous | **Écart E3** |
| Balance vente/caisse (BalanceVenteCtr.js) | v1/balance/balancesalecash | balance/ws_data, ws_datas | dates du jour par défaut | dates seulement | sans objet | sans objet | Non tranché (JSP non retrouvées) |
| Balance para | aucune | balance/ws_datas_paras | sans objet | sans objet | sans objet | sans objet | Écran mort, JSP non retrouvée |
| ventecaisse (VentecaisseManager.js), listecaisse, gestcaisse (anciens) | remplacés | balance/ws_mvts, … | sans objet | sans objet | sans objet | sans objet | Écrans morts (dossiers absents) |
| Ventes terminées (VenteFinisCtr.js, vente/VentesFinis.js) | v1/ventestats | vente/ws_data | identique | « Du » ignoré si « Au » vide ; vente sans caissier absente | heures sur plusieurs jours : période continue | traité dans le JS | **Écart E9** |
| Ventes en attente, préventes (Pending.js, PreSaleManager.js, VenteView.js) | v1/ventestats/preventes | preenregistrement/ws_data | emplacement perdu ; jour + garde : voulu | EAN13 perdu | idem | « ALL » traité côté serveur | **Écart E6** |
| Ventes annulées (AnnulationCtr, vente/Removed.js) | v1/ventestats/annulations | non identifiée | aujourd'hui | corrects ; « Du » ignoré si « Au » vide | corrects | motif vide = tous | Pas d'écart prouvable, sauf dates (voir E9) |
| Devis (DevisListCtr, devis/Devis.js) | v1/ventestats/devis | preenregistrement/ws_data (devis) | identique | recherche : lignes en double, total gonflé | idem | sans objet | **Écart E10** |
| Prévente dépôt (DepotListCtr) | v1/ventestats/preventes-depot | preenregistrement/ws_data | aujourd'hui | même méthode que devis : doublons avec la recherche | idem | sans objet | **Écart E10** |
| Historique des ventes de dépôt (StatVenteDepotCtr.js) | v1/ventestats (depotOnly) | vente/ws_data_depot | nature 3 au lieu des types 4 et 5 | **Type.vente ignoré** ; dépôt correct | type ignoré | pas de « Tous » | **Écart E7** |
| Ventes sans bon | v1/ventestats sansBon=true | ws_vente_without_bon | sans objet | sans objet | sans objet | sans objet | Écran mort : tous les JS envoient sansBon=false (API : ventes annulées non exclues, I/SalesStatsServiceImpl.java buildWhereClose) |
| VenteManager, VendeurCaissier, DoVente, JournalVente (anciens) | remplacés | vente/ws_data_user_sell, journalvente/ws_data | sans objet | sans objet | sans objet | sans objet | Écrans morts |
| Détail des produits (journalvente/action/detailProduct.js) | v1/details-vente/list | detailsvente/ws_data | identique | identique | identique | sans objet | Identique (mêmes méthodes métier) |
| Recherche article à la vente (VenteVNO.js, DoDevis.js…) | v1/vente/search | famille/ws_data_jdbc | identique | désignation (str_DESCRIPTION) non cherchée, str_NAME oui | sans objet | sans objet | Quasi identique ; écart mineur (N1) |
| Recherche par DCI à la vente | aucune route équivalente relevée | famille/ws_data_jdbc_dci | sans objet | sans objet | sans objet | sans objet | JSP sans appel dans les JS |
| Recherche client assuré/carnet (VenteCtr.js) | v1/client/all | diffclient/ws_customer_data | l'écran n'interroge pas à vide | nom, prénom, matricule, code : conservés, + téléphone | type client correct | sans objet | Identique ; client sans tiers payant actif masqué : voulu (commentaire du 02/11) |
| Recherche client standard (VenteCtr.js) | v1/client/lambda | diffclient/ws_customer_data | tous | conservé, + téléphone | sans objet | sans objet | Identique ; matricule non cherché (type standard) |
| Modifier le client d'une vente, « Choisir un assuré » (UpdateVenteClientTpForm.js) | v1/client/bytype/{type} | pas de JSP d'origine | tous types | **type ignoré** | type ignoré | sans objet | **Écart E11** |
| Liste Utilisateurs (UserManager.js) | v1/utilisateurs | utilisateur/ws_data | identique | identique, + login | identique | sans objet | Identique |
| Profil, lieu de travail (fiche utilisateur) | v1/utilisateurs/profils, lieux-travail | role/ws_data, emplacement/ws_data | identique | identique | identique | sans objet | Identique |
| Listes déroulantes d'utilisateurs | v1/common/users | utilisateur/ws_data | admins affichés sans excludeAdmin ; super admin limité à son emplacement | identique | identique | sans objet | Écart mineur (N2) |
| Gestion des profils (role/RoleManager.js) | v1/roles | role/ws_data | identique | identique | identique | sans objet | Identique |
| Privilèges d'un profil (role/action/addPrivilegeBis.js) | v1/roles/privileges | role/ws_data_privilege | identique | identique | identique | sans objet | Identique |
| Notifications sortantes (outboudmessage) | v1/sms/sortants | outboudmessage/ws_data | tous statuts | recherche contient, téléphone ou texte | sans objet | sans objet | Non tranché : `getListeMessageWaiting` n'existe plus dans le code Java (nom : « en attente ») ; la JSP ne compilait plus (commentaire du 08/10) |
| Paramètres (parameter/ParameterManager.js) | v1/app-params/liste | parameter/ws_data_all | identique | identique, + type et rubrique | identique | vide = tout | Identique ; secrets masqués : voulu |
| Lecture d'un paramètre (LaborexWorkFlow.js) | v1/app-params/detail | parameter/ws_data | sans objet | clé : identique | sans objet | sans objet | Identique ; secret refusé : voulu |
| Notifications, compte (App.js, MyaccountManager.js) | v1/user/account | notification/ws_data, myaccount/ws_data | sans filtre | sans filtre | sans objet | sans objet | Pas de liste filtrée ; contenu non comparé |
| Menu (Navigation.js) | v1/menu-navigation | menumanagement/ws_tree_menu | identique | sans filtre | sans objet | sans objet | Identique |
| Journal des opérations (configmanagement/logfile/logGrid.js) | v1/common/logs | aucune JSP retrouvée | aujourd'hui | corrects | corrects | -1 = tous | Pas d'écart ; le PDF n'envoie pas le poste (N3) |
| Prix modifiés (mouvementprix/Mouvementprixvente.js) | v1/mouchard-prix/liste | prixmodifies/ws_data | identique | identique | identique | traité | Identique (`defaultIfEmpty(…, "%%")`) |
| Factures subrogatoires (FactureSubrogatoireManager.js) | v1/facture-subrogatoire/liste | journalvente/ws_facture_subrogatoire | identique | identique | identique | vide = tout | Identique |
| Remises, types et grilles de remise, tableaux, DCI, dépôts, types de dépôt, n° de caisse, régimes, recettes, types de dépense | restés en JSP | configmanagement/*/ws_data | sans objet | sans objet | sans objet | sans objet | Hors sujet (pas passés en REST) |
| Modes et types de règlement, natures et types de vente (listes déroulantes) | v1/common/type-reglements, natures, alltypeventes | modereglement, naturevente, typevente | actifs | sans filtre | sans objet | « Tous » ajouté par le JS | Rien repéré côté REST ; JSP non relues, donc non tranché |
