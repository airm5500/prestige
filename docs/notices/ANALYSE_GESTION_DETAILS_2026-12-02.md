# Créateur massif et Suggestion détail : analyse avant code

Date : 2 décembre 2026. Branche : `PRES-/gestion-details`, à partir de `integration/recette-2026-10-29` (`b3e3fcfc5`).
Source : cahier « Créateur de détails et suggestions de déconditionnement » (02/12/2026).

**Décision de l'utilisateur, qui prime sur la section 2 du cahier.** Pas de nouveau menu : deux onglets de plus dans le
menu existant **Détails**, « Créateur massif » et « Suggestion détail ».

Cette note est une analyse. Aucun code n'a été écrit. Les chiffres « base locale » viennent de `laborex_v1_db` du
poste local : comptages seulement, aucune colonne nominative lue.

---

## 1. L'existant

### 1.1 Le menu « Détails »

| Élément | Fichier | Rôle |
|---|---|---|
| Vue | `webapp/general/app/view/produits/DetailsManager.js` (`xtype: 'detailsmanager'`, `Ext.tab.Panel`) | Deux onglets : « Historique des déconditionnements » et « Liste des Produits détaillés » (actif à l'ouverture) |
| Contrôleur | `webapp/general/app/controller/DetailsCtr.js` | Chargements, PDF, Excel, création d'inventaire, cochage conservé d'une page à l'autre |
| API | `rest/DetailsRessource.java` (`/api/v1/details/...`) | `produits`, `historique`, `print`, `excel`, `inventaire` ; seul contrôle : être connecté |
| Service | `rest/service/impl/DetailsProduitServiceImpl.java` | SQL natif : boîte `fp` + détail `fd` (via `lg_FAMILLE_PARENT_ID`) + stocks |
| Déclaration | `resources/js/correctifs-affichage.js` (lignes 992 et 1091) | `detailsmanager` est déjà déclaré (nouveau style, liste des écrans) |

Ajouter deux onglets dans `items: [ongletHistorique, ongletListe]` ne change ni le menu ni ses droits d'accès. Les
deux onglets existants restent tels quels. Le contrôleur reçoit de nouvelles entrées `'detailsmanager #...'`. Pour
éviter qu'il grossisse trop, le mieux est de mettre chaque nouvel onglet dans sa propre classe (sa vue et son
contrôleur).

### 1.2 Création individuelle d'une fiche détail

Parcours : Fiche article, action `CREER_DETAIL` (`FamilleManager.js`, l. 64). L'action n'est visible que si
`bool_DECONDITIONNE_EXIST == "0"` **et** `lg_EMPLACEMENT_ID == "1"`. Ensuite :

1. `onCreateDeconditionClick` (l. 1999) : refuse un article qui est déjà un détail, ou dont le détail existe déjà. Il
   pose le verrou de double clic `PrestigeChargement.verrou('creer-detail')`, charge la fiche de la boîte
   (`/api/v1/produit-search/produits/{id}?vue=modification`) et ouvre `famille/action/add.js` en mode `decondition`.
2. `add.js` : le formulaire de la boîte est **prérempli** avec ses valeurs. Le champ « Contenance CH »
   (`int_NUMBERDETAIL`, `minValue: 1`) est obligatoire. Quand il change, `onQtyDetailChange` recalcule :
   - `int_PAF = Math.round(PAF boîte / contenance)` ;
   - `int_PRICE = Math.round(prix boîte / contenance)`, **arrondi au plus proche**, pas aux 5 F supérieurs ;
   - Entrée sur la contenance place le curseur sur le prix de vente, contenu sélectionné (demande 6.2).
3. Contrôles côté écran : contenance `> 0` (**1 est accepté**), PAF ≤ prix, désignation non vide.
4. `POST /api/v1/produit/create-detail` (`ProduitRessource`, l. 680), puis
   `ProduitServiceImpl.createProduitDetail` (l. 3824) :
   - refuse si la boîte est elle-même un détail ou si `bool_DECONDITIONNE_EXIST = 1` ;
   - nouvelle fiche : `IdGenerator.getComplexId()`, `bool_DECONDITIONNE = 1`, `int_NUMBERDETAIL = 1` ;
   - **CIP du détail = CIP saisi + « D »** ; **nom = désignation normalisée + « DET »** ;
   - sur la boîte : `bool_DECONDITIONNE_EXIST = 1` et `int_NUMBERDETAIL` = contenance ;
   - `intProduitDetailCommon` : prix, PAF, PAT, taux de marque et code remise viennent de l'écran. Grossiste,
     famille d'article, code acte, code gestion, forme, fabricant, type d'étiquette, **TVA**, laboratoire, gamme et
     contrôle de péremption viennent de la **boîte** ; `lg_FAMILLE_PARENT_ID` = identifiant de la boîte ;
   - `createFamilleGrossiste` : code article = CIP du détail, PAF/prix du détail, grossiste de la boîte ;
   - `createFamilleStock(famille, 0)` et `createTypeStockFamille(…, "1", 0)` (et `"2"` si réserve) : **stock 0, sur le
     seul emplacement de l'utilisateur**, aucun mouvement ;
   - notification et journal `AJOUT_DE_DETAIL_PRODUIT`.

Ce qui manque côté serveur : aucun droit vérifié (seul `sessionHelperService.getCurrentUser()` sert) ; contenance non
contrôlée (1, 0 ou une valeur nulle passent par un appel direct) ; unicité du CIP « xxxD » non vérifiée ; aucune clé
d'idempotence. **Concurrence :** `TFamille` porte un `@Version`. Si deux créations simultanées visent la même boîte, la
seconde échoue au commit (`OptimisticLockException`). Pas de doublon, donc, mais l'utilisateur reçoit une erreur 500
sans explication.

Base locale : 428 détails. 425 suivent la règle CIP + « D », 427 la règle nom + « DET ». Aucune boîte n'a deux
détails actifs.

### 1.3 Déconditionnement existant

Il y a deux chemins, que le nouvel onglet doit tous deux laisser intacts :

- **Manuel** : action `DECONDITIONNER` de la fiche article, fenêtre `doDecondition.js`, puis
  `POST /api/v1/decondition/deconditionner` `{produitId: <id du DÉTAIL>, quantity: <boîtes>}`, et enfin
  `DeconditionServiceImpl.doDeconditionnementStock` (l. 261).
- **À la vente** : `POST /api/v1/decondition/vente`, puis `deconditionnementVente`, qui calcule le nombre de boîtes
  nécessaire à la ligne vendue.

Ce que fait `doDeconditionnementStock`, dans une seule transaction EJB :

- stock lu sur l'**emplacement de l'utilisateur** (`t_famille_stock` filtré par `lg_EMPLACEMENT_ID`), pour la boîte et
  pour le détail ;
- boîte : `-quantity` ; détail : `+quantity × int_NUMBERDETAIL(boîte)` ;
- deux `t_deconditionnement`, deux `hmvtproduit` (`06` négatif sur la boîte, `05` positif sur le détail),
  `t_mouvement` et `t_mouvement_snapshot` du jour, un journal `DECONDITIONNEMENT`, une notification, une suggestion
  automatique de la boîte (emplacement 1) ;
- valorisation : `hmvtproduit.prixAchat = int_PAF` de chaque fiche (PAF boîte pour la sortie, PAF détail pour l'entrée).

Défauts **suspectés**, à prouver par un test qui échoue avant toute correction :

| # | Constat | Effet |
|---|---|---|
| D1 | Stock insuffisant : `return` silencieux, réponse 200 vide | L'écran affiche « Le produit a été détaillé » alors que rien n'a bougé |
| D2 | `int_NUMBERDETAIL` de la boîte à 0 ou nul : aucun contrôle | Boîtes retirées, **0 unité** ajoutée (sortie sans entrée), ou erreur sur une valeur nulle. Base locale : 2 détails actifs ont une boîte à contenance ≤ 1 |
| D3 | `hmvtproduit` du détail : `qteMvt = quantity` (des **boîtes**), alors que `qteDebut → qteFinale` augmente de boîtes × contenance | La quantité du mouvement ne vaut pas la variation de stock ; valorisation de l'entrée détail = boîtes × PAF détail. L'historique compense déjà (« Qté Det » = boîtes, « (+N) » recalculé) |
| D4 | Aucune clé d'idempotence ; la concurrence ne repose que sur `@Version` de `TFamilleStock` | Double clic ou relance : deux opérations, ou une erreur 500 sans message |
| D5 | Aucun droit propre : seule la connexion est vérifiée | Tout utilisateur connecté peut déconditionner par appel direct |

D3 est un comportement établi : l'historique, le suivi et les tests existants en dépendent. **On ne le change pas** sans
décision. Le nouvel onglet appellera le même traitement et héritera du même comportement.

**Tranché le 05/12 (option 2) :** voir « D3 : livré le 05/12 » à la fin du lot 5.

### 1.4 Seuils existants

`TFamille` porte déjà `int_SEUIL_MIN`, `int_STOCK_REAPROVISONEMENT` (réapprovisionnement grossiste),
`int_SEUIL_MAX`, `int_SEUIL_RESERVE`, `int_SEUIL_MINI_RAYON`, `int_Q1_SEUIL_REAPPRO`… et **`int_SEUILDETAIL`**. Cette
dernière colonne n'est utilisée nulle part (seulement recopiée dans `FamilleDTO`). En base locale, elle est **nulle sur
les 11 678 fiches actives**.

On peut donc la reprendre comme « seuil de suggestion de déconditionnement, en unités détail ». Elle est distincte du
seuil de réapprovisionnement, comme le demande le cahier. La migration n'ajoute aucune colonne : elle pose le défaut 0
et `NOT NULL` (voir lot 1). **À confirmer** sur une copie d'officine avant la livraison : la colonne doit y être vide
elle aussi (requête de comptage sans données nominatives).

### 1.5 Droits

Les droits passent par des privilèges nommés (`t_privilege` + `t_role_privelege`), vérifiés avec
`hasAuthorityByName` (exemples : `P_CREER_INVENTAIRE` dans `AccountResource`, `P_IMPORT_BL_MASSE` dans la migration
V7.6.53, donné au profil super-administrateur). Il n'existe aujourd'hui **aucun droit propre** pour créer un détail ou
pour déconditionner.

### 1.6 Recherche produit

- `/api/v1/produit-search/produits` (`SearchProduitServcieRessource`) : la recherche de la fiche article ; elle porte
  `bool_DECONDITIONNE` et `bool_DECONDITIONNE_EXIST`.
- `DetailsProduitServiceImpl.produitsDetailles` : boîtes non détail (`fp.bool_DECONDITIONNE = 0`) et leur détail.
  **Attention :** les jointures de stock n'y filtrent pas l'emplacement. Le poste local n'en a qu'un, donc rien ne se
  voit. Avec des dépôts, en revanche, une ligne par emplacement apparaîtrait (défaut suspecté, à vérifier en officine
  multi-dépôts).

### 1.7 Données à corriger (base locale)

- 640 boîtes sont marquées `bool_DECONDITIONNE_EXIST = 1`, mais seulement 406 détails sont actifs. **Environ 234 boîtes
  ont donc un détail désactivé ou supprimé.** La création individuelle les refuse (« existe déjà ») ; la liste les
  affiche « Détail désactivé ».
- Sur ces 640 boîtes, 223 ont une contenance de 0 ou 1. Ce sont surtout les boîtes au détail désactivé : seuls 2
  détails actifs sont concernés.

---

## 2. Faisabilité : avis argumenté

**Faisable, sans régression, à quatre conditions :**

1. **Réutiliser `createProduitDetail`, pas le recopier.** Le cœur de la méthode (de la création de `TFamille` à
   `createTypeStockFamille` et la notification) passe dans une méthode interne, appelée à la fois par la création
   individuelle (inchangée vue de l'extérieur) et par la création en série. Les règles CIP + « D », nom + « DET » et
   héritage des attributs restent ainsi les mêmes. Le cahier demande de « ne pas inventer un CIP par suffixe » :
   ici on ne l'invente pas, **c'est la règle existante** (point 3.1).
2. **Aucune écriture de stock.** La création ne fait que `createFamilleStock(…, 0)` et `createTypeStockFamille(…, 0)`,
   sans mouvement, comme aujourd'hui. Le test de bilan le vérifie : zéro ligne dans `hmvtproduit`, `t_mouvement`,
   `t_mouvement_snapshot` et `t_deconditionnement` ; aucun stock existant modifié.
3. **Le stock reste lié à l'emplacement.** Suggestions et déconditionnement lisent `t_famille_stock` de l'emplacement
   de l'utilisateur, comme `doDeconditionnementStock`. On n'additionne jamais deux emplacements. Les boutons
   n'apparaissent qu'à l'emplacement 1, comme `CREER_DETAIL` (voir question Q8).
4. **Le déconditionnement depuis les suggestions appelle `deconditionner`**, en ajoutant devant lui les contrôles qui
   manquent (D1, D2, D4, D5). Les deux chemins existants restent inchangés tant que l'utilisateur n'a pas choisi
   d'étendre ces contrôles.

**Fluidité.** Il n'y a pas de requête par ligne du panier :
- ajouter au panier ne fait aucun appel serveur ; les colonnes boîte viennent de la ligne de recherche ;
- un seul `POST …/details/createur/controle` vérifie tout le panier : existants, CIP « D » pris, prix boîte modifié
  depuis l'ajout. Il utilise **une** requête `IN (…)` sur les boîtes et **une** sur les CIP « D » ;
- un seul `POST …/details/createur/creer` crée le lot : les fiches sont chargées en une fois, puis les persistances se
  font dans la même transaction. Pour 50 boîtes, on estime environ 6 insertions par boîte (~300). C'est acceptable :
  à mesurer avec un test de délai plafonné (règle du 15/11) ;
- les suggestions viennent d'une requête SQL unique et paginée, comme `produitsDetailles`.

**Ergonomie.** La grille du panier est un `cellediting` ExtJS 4. Le parcours Entrée « contenance → prix de vente →
contenance suivante » se fait avec un gestionnaire `specialkey` qui appelle `startEditByPosition` (même principe que
l'Entrée de `add.js`, l. 320). La dernière Entrée ne crée rien : elle valide la cellule et laisse le curseur en place.
Le bouton « Créer les fiches détail » commence par `completeEdit()`.

La confirmation se fait **dans le bouton**, sans fenêtre : premier clic « Créer 37 fiches ? », second clic création,
comme « Créer quand même ? » de `PrestigeArticleSemblable`. Les erreurs s'affichent dans une colonne « État » par
ligne, la première cellule fautive reçoit le curseur, et un bandeau au-dessus de la grille liste les CIP en cause.
**Pas d'`Ext.Msg` pour une modification** : `DetailsCtr` en utilise pour l'inventaire, cela ne sera pas étendu aux
nouveaux onglets.

**Article semblable.** `PrestigeArticleSemblable` est fait pour un formulaire (champs CIP et nom). En série, le CIP
« D » et le nom « DET » sont calculés à partir de la boîte, et le contrôle d'existence du lot remplace le bandeau : un
CIP « D » déjà pris donne l'état « existant » ou « conflit de CIP » sur la ligne. Le contrôle du nom semblable peut
réutiliser le même service côté serveur et donner un état « semblable » par ligne, que l'utilisateur accepte en le
cochant, sans fenêtre (question Q9).

---

## 3. Ce qui contredit le code ou les règles du projet

| # | Point du cahier | Contradiction | Proposition |
|---|---|---|---|
| C1 | §2 : nouveau menu « Créateur de détails » | Décision de l'utilisateur : deux onglets dans « Détails » | Onglets « Créateur massif » et « Suggestion détail » ; `detailsmanager` est déjà déclaré dans `correctifs-affichage.js` |
| C2 | §8.1 : « Ne pas inventer un CIP par suffixe » | La création individuelle **ajoute « D »** (425 détails sur 428) | Garder la règle existante, sinon on aurait deux logiques. Contrôler en plus que le CIP « D » est libre |
| C3 | §6.2 : prix de vente arrondi aux 5 F supérieurs | La création individuelle arrondit **au plus proche** (`Math.round`) | Arrondi aux 5 F supérieurs dans le créateur massif seulement : la création individuelle ne change pas (aucune régression). Aligner les deux plus tard, si l'utilisateur le veut (Q2) |
| C4 | §4.2 : contenance > 1 | La création individuelle accepte 1 (`minValue: 1`, contrôle `> 0`), et le serveur ne contrôle rien | Contrôle > 1 dans le service partagé **seulement pour la série**. Pour la création individuelle, décision Q6 : la durcir changerait son comportement |
| C5 | §3 : unicité « déjà lié à un détail » | `bool_DECONDITIONNE_EXIST = 1` reste vrai quand le détail est désactivé (~234 boîtes) | État « détail désactivé » dans le panier, avec renvoi vers la réactivation existante. Jamais de seconde fiche |
| C6 | §7.1 : nouveau champ de seuil | `int_SEUILDETAIL` existe déjà et n'est pas utilisé | Le reprendre, sans colonne nouvelle |
| C7 | §9 : historique de création (clé, prix source, proposé et final, poste) | Rien de tel aujourd'hui | Nouvelle table `t_detail_creation_lot` + lignes (lot 2). Chaque ligne écrite est relue par l'écran de résultat et par un test |
| C8 | §11 : récapitulatif « avant confirmation » | Règle du projet : pas de fenêtre surgissante pour une modification | Récapitulatif dans la ligne et dans le bouton (« Déconditionner 2 boîtes → +20 u ? »), pas de modale |
| C9 | §8.4 / §10 : « échec transactionnel sans mouvement partiel » | `deconditionner` : D1 (succès affiché à tort) et D2 (sortie sans entrée) | Contrôles en amont dans le nouveau chemin. D1 et D2 sont à faire confirmer par un test qui échoue, puis à corriger sur demande |
| C10 | §9 : « poste » | Le modèle ne garde pas de poste par opération ; il connaît l'emplacement de l'utilisateur | Enregistrer l'emplacement ; pas de poste |

---

## 4. Décisions à faire trancher (section 14 et compléments)

### 4.1 Décisions de l'utilisateur (04/12/2026)

Ces décisions priment sur les propositions du tableau 4.2.

| # | Décision | Conséquence pour le code et les tests |
|---|---|---|
| Q1 | **Pas d'arrondi** : on garde la partie entière du quotient | `PAF détail = floor(PAF boîte / contenance)`, calculé en `BigDecimal` (`RoundingMode.DOWN`), stocké en entier dans `int_PAF`. Exemple : 1 005 / 10 = 100,5 → **100**. Test de cohérence : `pafDet × c ≤ PAF boîte < (pafDet + 1) × c`. La création individuelle (`Math.round` dans `add.js`) s'aligne sur cette règle, au titre de Q6 : une seule règle pour les deux chemins (voir Q6) |
| Q2 | Prix de vente saisi à la main : **alerte dans la cellule** s'il n'est pas un multiple de 5, sans blocage | Le prix proposé reste `ceil(prix boîte / c / 5) × 5`. Un prix manuel entier > 0 est accepté, la cellule est marquée « pas un multiple de 5 » |
| Q3 | **Tout ou rien**, relance possible par la même clé, **et on doit savoir ce qui a bloqué** | Contrôle complet avant toute écriture : la réponse donne, ligne par ligne (CIP, désignation), la cause du refus. Si un incident survient pendant la création, la transaction est annulée ; l'échec est alors enregistré dans l'historique du lot par une transaction séparée (`REQUIRES_NEW`), avec la ligne et le message en cause. L'écran le montre sur la ligne fautive ; les autres lignes restent « non créées, bloquées par la ligne X ». Test : une ligne qui échoue en cours de lot → zéro fiche créée, lot « échec » relu avec la bonne ligne et la bonne cause |
| Q4 | **Un bouton par ligne** dans « Suggestion détail » | Lot 5 tel que décrit ; la sélection multiple reste pour plus tard |
| Q6 | **Durcir aussi la création individuelle** | Contenance > 1 (écran et serveur), CIP « D » libre vérifié côté serveur, règle du PAF de Q1, droit de création (dès que Q7 est tranché). C'est un changement visible de la fiche article : test de non-régression du parcours `CREER_DETAIL` avant et après, et test qui échoue d'abord pour chaque contrôle ajouté |
| Q11 | **Corriger les défauts du déconditionnement existant** | D1 (succès affiché à tort), D2 (contenance 0 ou vide), D4 (double clic, relance) et D5 (droit) : chacun d'abord prouvé par un test qui échoue sur le chemin existant, puis corrigé dans `doDeconditionnementStock` (les deux écrans existants en profitent). D3 (quantité du mouvement détail en boîtes) : **tranché le 05/12, option 2** (unités pour les opérations à venir, passé inchangé). **Fait au lot 5** (05/12) pour D1, D2 et D4 ; D5 laissé en l'état par Q7, confirmé le 05/12 (clos) |

Décisions complémentaires du 04/12 :

| # | Décision | Conséquence |
|---|---|---|
| Q7 | **Un seul droit nouveau : la création en série.** L'onglet « Créateur massif » est soumis à ce droit (un menu aurait été réservé par défaut aux profils Administrateur et Super Administrateur) | `P_DETAIL_CREER_SERIE` (type CUSTOMER), donné par la migration du lot 2 aux rôles « Administrateur » et « Super Administrateur ». Vérifié côté serveur (API de création) et côté écran (onglet masqué sans le droit). Pas de droit propre pour le seuil ni pour le déconditionnement |
| Q8 | Création à l'emplacement 1 seulement ; suggestions et déconditionnement sur l'emplacement de l'utilisateur | Comme proposé |
| Q10 | Bornes acceptées, contenance jusqu'à **5 000** | Contenance 2 à 5 000 ; seuil 0 à 100 000 ; prix 1 à 10 000 000 F ; panier ≤ 200 lignes |

Décision du 05/12 :

| # | Décision | Conséquence |
|---|---|---|
| Q12 | **Le stock après déconditionnement dépasse strictement le seuil** | `boitesNecessaires = plafond((seuil − stock + 1) / contenance)`, au moins 1. Seuil 20, stock 0, contenance 10 : 3 boîtes (30 u) et non 2 (20 u), sinon la ligne serait aussitôt proposée de nouveau. Boîtes insuffisantes : l'alerte dit « seuil non dépassé ». Cas du cahier inchangés (20/3/10/5 → 2 boîtes, 23 u) |

Toutes les questions sont tranchées : D3 (option 2, 05/12), Q5 (option a, 06/12), Q9 (option b, 06/12). Les propositions du tableau 4.2 s'appliquent tant
qu'ils ne sont pas tranchés.

### 4.2 Questions posées le 02/12 et propositions

Chaque question est accompagnée d'une proposition.

| # | Question | Options | Proposition |
|---|---|---|---|
| Q1 | Arrondi et stockage du **prix d'achat détail** | a) arrondi au plus proche, en entier (comme aujourd'hui) ; b) troncature ; c) arrondi supérieur ; d) stockage décimal | **a)** : `int_PAF` est un entier dans `t_famille`, `t_famille_grossiste` et `hmvtproduit`, et toutes les marges en dépendent. Passer au décimal toucherait tout le logiciel. Arrondi « demi vers le haut » en `BigDecimal` |
| Q2 | **Multiple de 5** imposé au prix de vente saisi à la main ? | a) oui ; b) non, tout entier > 0 ; c) non, mais une alerte dans la cellule | **c)** |
| Q3 | Comportement du lot en cas d'incident | a) tout ou rien ; b) partiel suivi, puis reprise | **a)** pour le contrôle (une ligne invalide bloque tout, comme le dit le cahier) **et** pour la création (une transaction, rien de créé si une ligne échoue). La relance avec la même clé retrouve le résultat. Plus simple à tester, aucune fiche orpheline |
| Q4 | Déconditionnement depuis « Suggestion détail » | a) un bouton par ligne ; b) les lignes cochées en lot ; c) renvoi vers l'écran existant ; d) affichage seulement | **a)** d'abord, puis **b)** dans un second temps |
| Q5 | Stock négatif ou réservations | a) ligne « anomalie », aucune proposition ; b) le négatif compte comme 0 | **a)** : base locale, aucun stock détail négatif. **Confirmé le 06/12 (option a)** |
| Q6 | Durcir la création **individuelle** (contenance > 1, CIP « D » libre, droit) ? | a) oui ; b) non, seulement la série | **a)** pour le CIP libre et la contenance > 1 (les deux sont sans risque) ; le droit, en même temps que Q7 |
| Q7 | Droits : en créer de nouveaux ? | `P_DETAIL_CREER_SERIE`, `P_DETAIL_SEUIL`, `P_DETAIL_DECONDITIONNER` ; la consultation reste l'accès au menu | Trois droits donnés au profil super-administrateur dans la migration. Les rôles existants ne les reçoivent pas : à distribuer par l'officine |
| Q8 | Emplacement | a) seulement l'emplacement 1 (comme `CREER_DETAIL`) ; b) l'emplacement de l'utilisateur | Création : **a)**. Suggestions et déconditionnement : **b)**, comme `deconditionner` |
| Q9 | Nom semblable en série | a) état « semblable », coche « créer quand même » sur la ligne ; b) ignoré, le nom étant dérivé de la boîte | **b)** : le nom « X DET » vient de la boîte, et le CIP « D » est déjà contrôlé. **Confirmé le 06/12 (option b)** |
| Q10 | Bornes | contenance 2 à 1 000 ; seuil 0 à 100 000 ; prix 1 à 10 000 000 F ; panier ≤ 200 lignes | Les valeurs proposées ici, sauf la contenance : la base locale monte jusqu'à 3 480 (à vérifier), donc borne haute à fixer au-dessus, par exemple 5 000 |
| Q11 | Défauts D1, D2, D4 du déconditionnement existant | corriger dans ce chantier, ou plus tard | Les confirmer par un test qui échoue au lot 5, et les corriger avec accord (le changement de comportement est visible) |

---

## 5. Découpage en lots

Chaque lot se livre seul, avec ses tests. Commit et push à chaque étape, aucune fusion.

### Lot 1 : livré le 04/12 (branche `PRES-/gestion-details`)

Ce qui a été fait, et en quoi cela diffère du plan ci-dessous :

- **Aucune migration** : `int_SEUILDETAIL` a déjà 0 pour valeur par défaut (vérifié sur `laborex_v1_db`). Un
  `UPDATE` de toutes les fiches aurait déclenché `t_famille_before_upd_tr` (date de mise à jour et une ligne de
  `t_famille_history` par fiche) : on ne le fait pas. Une fiche jamais renseignée (NULL) se lit 0 partout
  (`SeuilDetail.valeur`). Le droit de création en série part avec la migration du lot 2, là où il est lu.
- **Saisie** : champ « Seuil sugg. détail » de la fenêtre « Modifier » de la fiche article, visible seulement pour
  un produit détail ; rappel « 0 — Suggestion désactivée » sous le champ. Il est enregistré par le même appel REST que
  la fiche (`/api/v1/fichearticle/enregistrer`, mode `update`), contrôlé côté serveur (`SeuilDetail.refus`) ; pas de
  nouvelle JSP, pas de fenêtre.
- **Historique** : le seuil est un champ suivi de `ModificationFiche` ; chaque changement est une ligne de
  « Historique de la fiche » (avant → après). Passer de NULL à 0 ne trace rien.
- **Lecture** : colonne « Seuil sugg. détail » dans « Liste des Produits détaillés » (écran et API `details/produits`).
- **Défaut existant corrigé (D6, confirmé par le test sur l'ancien code)** : « Enregistrer » sur la fiche d'un
  détail remettait sa quantité détail (`int_NUMBERDETAIL`) de 1 à 0, car la fenêtre n'envoie pas ce champ pour un
  détail. La fiche détail garde désormais sa valeur. Base locale : 158 détails actifs ont déjà une valeur différente
  de 1 ; ils ne sont **pas** réparés (cette valeur n'est lue par aucun calcul : le déconditionnement lit celle de la
  boîte). Une remise à 1 peut être proposée à part.
- Tests :
  - `SeuilDetailCoherenceTest` (30 000 saisies, graine 20261204) et `ModificationFicheCoherenceTest` (nouveau champ
    suivi, cas NULL/0/20) ;
  - `src/test/e2e/details/test-seuil-detail-0412.js` (1280×600, clics) : sur l'ancien code 3/6 (champ absent, et
    quantité détail remise à 0) ; sur le nouveau code 17/17. Rapprochement fiche = liste (écran et API) = historique
    de la fiche = base ; refus du serveur ; bilan : reste de la fiche détail et de la boîte inchangé, aucun stock ni
    mouvement ;
  - non-régression (domain11, `laborex_v1_db`) : `test-historique-fiche-0212` 22/22, `test-ergonomie-lot3b` 21/21,
    `test-fiche-pscode-0611` 12/13 (seul échec : l'étape 6 bute sur la fenêtre voulue « Quitter la vente en cours ? »,
    postérieure au test ; sans lien avec le lot).

### Lot 2 : livré le 04/12 (branche `PRES-/gestion-details`)

Ce qui a été fait, et en quoi cela diffère du plan du lot 2 ci-dessous :

- **Migration `V8.2.2__detail_creation_serie.sql`** :
  - droit `P_DETAIL_CREER_SERIE` (type CUSTOMER), donné aux profils Administrateur et Super administrateur (par leurs
    identifiants livrés, et à tout profil marqué `P_PROFIL_SUPER_ADMIN`) ;
  - tables `t_detail_creation_lot` et `t_detail_creation_ligne`. La clé d'idempotence est unique **pour un lot créé**
    (`cle_succes`, renseignée seulement si le lot est créé) : un lot refusé puis corrigé peut être relancé avec la
    même clé. On n'a pas ajouté de `@Version` : la boîte est verrouillée (`SELECT … FOR UPDATE`, dans l'ordre des
    identifiants) puis relue dans la transaction.
- **Méthode partagée** `ProduitService.creerFicheDetail` (fiche, code grossiste, stock à 0, types de stock,
  notification, journal), appelée par la création individuelle et par la création en série. Le seuil de suggestion
  est posé sur la fiche détail (comme au lot 1).
- **Création individuelle durcie** :
  - côté serveur : contenance de 2 à 5 000, « CIP + D » déjà porté par une fiche non supprimée ou par un code
    grossiste actif refusé ; le refus est rendu sous la clé `errors` que lit l'écran (il affichait « undefined ») ;
  - côté écran (`add.js`) : contenance de 2 à 5 000, entière ; prix d'achat détail proposé en partie entière
    (`Math.floor`). Le prix de vente proposé de la fenêtre individuelle reste celui d'avant (arrondi au plus proche).
- **API** (`DetailsRessource`), droit vérifié par le serveur sur chaque route (sans session 401, sans droit 403) :
  - `GET /api/v1/details/createur/autorisation` : affichage de l'onglet (lot 3) ;
  - `POST /api/v1/details/createur/controle` `{lignes}` : état et prix de chaque ligne, rien n'est écrit ;
  - `POST /api/v1/details/createur/creer` `{cle, lignes}` : tout ou rien. Un refus dit pour chaque ligne sa cause, et
    les lignes prêtes reçoivent « Non créée : le lot est bloqué par la ligne N » ; un refus ou un échec est
    historisé dans sa propre transaction ;
  - `GET /api/v1/details/createur/lot/{cle}` : relecture depuis l'historique (après une coupure, par exemple).
- **Règles** : création depuis l'emplacement 1 seulement ; 1 à 200 lignes ; une saisie non entière est refusée,
  jamais arrondie ; deux boîtes de même CIP dans un panier : la seconde est « CIP détail déjà utilisé ». La fiche
  détail prend le nom et le CIP de la boîte, le prix d'achat détail (achat et PAT), le prix final (vente et prix
  conseillé), un EAN vide, aucune réserve et des seuils de réapprovisionnement à 0. Ce dernier point est à confirmer
  au lot 3.
- **Limite connue** : deux lots **concurrents** portant sur deux boîtes **différentes de même CIP** pourraient créer
  deux fois le même « CIP + D » (aucun index unique sur `int_CIP`). Ce cas est très rare : la base locale n'a aucun
  CIP actif en double.
- Tests :
  - `CalculPrixDetailCoherenceTest` (50 000 boîtes), `ControleLigneDetailCoherenceTest` (40 000 lignes, règles
    réécrites indépendamment, chaque état vu au moins 20 fois), `CreateurMassifDetailTest` (emplacement, taille du
    panier, saisies non entières jamais prêtes) ;
  - e2e `src/test/e2e/details/test-creation-serie-0412.js` (API) : **33/33** sur le nouveau code, **4/11** sur l'ancien
    (routes absentes). Il couvre :
    - les droits (sans session, sans droit, droit remis à l'identique) ;
    - le contrôle de 12 lignes variées, avec les prix recalculés par le test ;
    - un refus tout ou rien, avec l'historique relu ;
    - la création de 6 lignes, avec un rapprochement réponse = historique = fiche = code grossiste = stock = liste des
      produits détaillés ;
    - un bilan : par détail une fiche, un code, un stock à 0, un type de stock, une trace, une notification, aucun
      mouvement de plus, et les autres boîtes inchangées ;
    - l'idempotence, deux lots concurrents (un créé, l'autre « détail déjà existant ») et deux appels simultanés de
      même clé (un seul lot) ;
    - les délais : contrôle de 50 lignes en 24 ms (plafond 3 s), création de 50 lignes en 1,3 s (plafond 30 s) ;
  - e2e `src/test/e2e/details/test-creation-detail-durcie-0412.js` (écran, 1280×600) : **15/15** sur le nouveau code.
    Sur l'ancien code, l'étape 1 échoue : une contenance de 1 crée un détail. Le test couvre :
    - le refus de la contenance 1 ;
    - avec une contenance de 7, un prix d'achat affiché de 428 pour un PAF de 3 000 (l'arrondi donnait 429) ;
    - le rapprochement écran = fiche = code grossiste = liste ;
    - le refus d'un « CIP + D » déjà pris, avec son message en clair ;
  - non-régression : `test-seuil-detail-0412` 17/17.
- L'onglet « Créateur massif » (lot 3) appellera ces routes. Son test d'écran rejouera les clics.
- **Complément du 05/12 : « Créer le détail » jamais proposé sur un produit détail** (un seul niveau de détail).
  L'action n'était déjà affichée que si l'indicateur « détail existant » valait 0. En base locale, il vaut 1 (221
  fiches) ou est vide (185) sur les 406 détails actifs : aucun détail ne la montrait. La règle est désormais explicite
  (`FamilleManager.js`, `CREER_DETAIL.visible`). Le serveur refusait déjà la création. Test : étape 0 de
  `test-creation-detail-durcie-0412.js`, qui pose ce 0 sur un détail le temps du test. Il échoue sur l'ancien écran
  (icône proposée, 17/18) et passe sur le nouveau (18/18). `test-seuil-detail-0412.js` attend désormais la trace de
  fiche écrite en différé avant de la lire : il échouait par intermittence (deux fois sur trois), il passe deux fois
  sur deux.

### Lot 3 : livré le 05/12 (branche `PRES-/gestion-details`)

- **Onglet « Créateur massif »** (`CreateurMassifDetail.js`), ajouté au menu Détails seulement si le serveur répond que
  l'utilisateur a le droit `P_DETAIL_CREER_SERIE` (`GET details/createur/autorisation`). Sans le droit, l'onglet
  n'existe pas. L'onglet n'est pas un nouveau menu : `correctifs-affichage.js` connaît déjà `detailsmanager`.
- **Recherche** par CIP ou par désignation.
  - Un CIP tapé ou scanné, suivi d'Entrée, ajoute la boîte directement.
  - Sinon, le focus passe à la première ligne trouvée ; les flèches puis Entrée, ou un double clic, ajoutent la
    ligne. Entrée passe par une `KeyMap`, car `itemkeydown` ne reçoit pas Entrée en ExtJS 4.2.1.
  - Les lignes non ajoutables sont grisées, avec leur raison : produit détail (pas de détail de détail), boîte qui a
    déjà un détail (actif ou désactivé), boîte déjà dans le panier.
- **Panier** de 200 lignes au plus, édité au clavier.
  - La contenance part de 1 « à corriger ». Le curseur y est placé, avec la valeur sélectionnée.
  - Entrée enchaîne : contenance, puis prix de vente, puis contenance de la ligne suivante. Sur la dernière ligne,
    Entrée affiche seulement un message et ne crée rien.
  - Le prix d'achat détail est la partie entière. Le prix proposé est arrondi aux 5 F supérieurs.
  - Un prix saisi à la main est marqué ✎, et ⚠ s'il n'est pas multiple de 5. S'il est gardé alors que la contenance
    change, la ligne affiche « prix manuel, nouveau calcul : X F » avec un lien « Appliquer ».
  - Le seuil se saisit au clic ; 0 signifie « Suggestion désactivée ».
- **« Créer les fiches détail »**
  - La cellule en cours d'édition est d'abord validée.
  - Un contrôle local suit. Une ligne bloquante empêche tout envoi : le message donne son CIP et sa désignation, et
    le curseur va sur la cellule ; les saisies sont gardées.
  - Le serveur contrôle ensuite le panier, puis le bouton affiche « Créer N fiches ? » (confirmation dans le bouton,
    sans fenêtre).
  - La création envoie une clé gardée jusqu'au succès. Une réponse perdue est relue par `GET lot/{cle}`.
  - Un double clic ne crée qu'un lot. Les lignes passent à « Créé : CIP D ».
- **Tests**
  - e2e `src/test/e2e/details/test-createur-massif-0512.js`, par les clics, à 1280×600, 30 boîtes. Sur l'ancien
    code (f100e38e4), il échoue à l'étape 2 (onglet absent, 4/6). Sur le nouveau, il donne **34/34**. Il couvre :
    - le droit absent puis présent ;
    - le délai d'ouverture (environ 2 s, plafond 8 s) ;
    - l'ajout par la désignation (double clic et flèches) et par le CIP ;
    - les trois refus d'ajout ;
    - les contenances variées (de 4 à 61), deux prix manuels (dont un non multiple de 5), un seuil à 20, une
      contenance laissée à 1 (blocage) ;
    - la dernière cellule prise sans Entrée ;
    - le contrôle (environ 0,4 s, plafond 5 s) et la création de 30 fiches (1,2 s, plafond 20 s) ;
    - le rapprochement ligne par ligne : écran = fiche détail = boîte (indicateur et contenance) = historique du lot
      = liste des produits (recherche de fiche) ;
    - le bilan : 30 fiches, 30 codes, 30 stocks à 0, aucun mouvement, un seul lot, autres boîtes inchangées ;
    - l'ergonomie : bouton visible et panier qui défile jusqu'à la dernière ligne ;
    - aucune erreur JavaScript ;
    - le nettoyage complet.
  - Non-régression, un test à la fois, sur le WAR complet : `test-creation-serie-0412` 33/33, `test-creation-detail-durcie-0412` 18/18, `test-seuil-detail-0412` 17/17, `test-ergonomie-lot3b` 21/21, `test-style-lots-0510` 228/232 (Détails : tout passe). Les 4 échecs portent sur des écrans que le lot ne touche pas (icônes de `facturemanager` et `promotionmanager`, débordement de `retourfrsmanager` et `ajustementmanager`) : suspectés antérieurs, non rejoués sur l’ancien WAR.

### Lot 4 : livré le 05/12 (branche `PRES-/gestion-details`)

- **Onglet « Suggestion détail »** (`SuggestionDetail.js`), visible pour tous les utilisateurs du menu (aucun droit
  propre, Q7). Il est placé après « Créateur massif » et ne se charge qu'à sa première ouverture : le menu Détails
  ne ralentit pas. Il est **en lecture seule** : le bouton « Déconditionner » par ligne arrive au lot 5.
- **API** `GET /api/v1/details/suggestions?filtre=suggestions|anomalies&rech=&start=&limit=`, réservée à une
  session connectée (401 sinon).
  - Une requête lit les détails actifs dont le seuil est supérieur à 0 et qui ont un stock **sur l'emplacement de
    l'utilisateur**. Le stock de la boîte est lu sur le même emplacement ; deux emplacements ne sont jamais
    additionnés.
  - Le classement et la pagination se font ensuite en mémoire. La réponse donne les deux compteurs et le nom de
    l'emplacement.
- **Calcul** dans la classe pure `SuggestionDeconditionnement`, selon la formule validée du cahier (§10.3) :
  - besoin = seuil − stock ;
  - nécessaires = max(1, plafond(besoin / contenance)), en entiers, sans flottant ;
  - proposées = min(nécessaires, boîtes disponibles) ;
  - unités = proposées × contenance ; stock après = stock + unités.
- **États**
  - Stock au-dessus du seuil, ou seuil 0 : aucune ligne.
  - « À déconditionner », « Boîtes insuffisantes » et « Aucune boîte disponible » forment la liste
    « Suggestions », triée dans cet ordre.
  - Les anomalies forment une liste à part (Q5, proposition a) : boîte introuvable ou désactivée, contenance vide ou
    ≤ 1, stock absent ou en double sur l'emplacement, stock négatif. Elles ne donnent aucune proposition, mais ne
    sont jamais masquées.
- **Écran à 1280×600**
  - Les 14 colonnes du cahier (§10.2) tiennent sans défilement horizontal : en-têtes sur deux lignes, unités dans
    les en-têtes.
  - Les colonnes ne se trient pas : la liste est paginée par le serveur, et trier la seule page affichée induirait
    en erreur.
  - L'alerte est courte dans la cellule (« ⚠ Boîtes insuffisantes », « ⛔ Aucune boîte disponible », cause de
    l'anomalie). Le message entier est dans l'info-bulle, par exemple « 2 nécessaire(s), 1 disponible(s) ; seuil
    non atteint après l'opération (13 / 20) ».
  - Les lignes insuffisantes sont orangées, les lignes sans boîte et les anomalies rosées.
- **Tests**
  - `SuggestionDeconditionnementCoherenceTest` : 50 000 lignes (graine 20261205), plus le cas de référence et les
    anomalies. Il vérifie :
    - nécessaires = plus petit n ≥ 1 avec n × contenance ≥ besoin ;
    - 0 ≤ proposées ≤ nécessaires et proposées ≤ disponibles ;
    - unités et stock après exacts ;
    - boîtes suffisantes : seuil atteint, sans boîte de trop ;
    - boîtes insuffisantes : jamais annoncé couvert ;
    - les cas 20/3/10/5 → 2 boîtes (23 u), 20/3/10/1 → 1 boîte (13 u, alerte), égalité → 1 boîte ;
    - 11 anomalies, chacune avec sa cause.

    Il attrape la mutation « plancher au lieu de plafond » (2 échecs).
  - e2e `src/test/e2e/details/test-suggestion-detail-0512.js`, par les clics, à 1280×600, sur 39 détails préparés
    puis remis à l'identique. Sur l'ancien code (ecb08780f), il échoue à l'étape 1 (onglet absent, 3/5). Sur le
    nouveau, il donne **22/22**. Il couvre :
    - l'ordre des onglets, et le fait que l'ouverture du menu ne charge rien ;
    - les délais : premier affichage en environ 0,15 s (plafond 5 s), menu en environ 1,6 s (plafond 8 s) ;
    - les compteurs, comparés à la base ;
    - les cas du cahier, trouvés par une recherche par CIP ;
    - le parcours des 2 pages par la pagination de l'écran ;
    - le rapprochement colonne par colonne, sur toutes les pages : chaque ligne affichée est comparée à un calcul
      indépendant fait depuis la base ;
    - les trois anomalies ;
    - le bilan : afficher n'écrit rien ;
    - l'ergonomie : en-têtes entiers, pagination visible, dernière ligne atteinte ;
    - aucune erreur JavaScript.
  - Il n'y a pas d'export, l'onglet n'en ayant pas : le rapprochement porte sur l'écran et la base.
  - Non-régression sur le WAR complet :
    - tests unitaires : 2 943, aucun échec ;
    - tests d'écran, un à la fois : `test-createur-massif-0512` 34/34, `test-creation-serie-0412` 33/33,
      `test-creation-detail-durcie-0412` 18/18, `test-seuil-detail-0412` 17/17, `test-ergonomie-lot3b` 21/21 ;
    - `test-style-lots-0510` : 229/232. Détails passe entièrement (quatre onglets). Les 3 échecs portent sur
      `promotionmanager`, `retourfrsmanager` et `ajustementmanager`, que le lot ne touche pas. Ils étaient déjà là
      au lot 3, où `facturemanager` échouait aussi : cet échec-là est donc instable.
- **Q12, tranché le 05/12 : le stock après dépasse strictement le seuil.** La formule validée pouvait ramener le
  stock exactement au seuil (seuil 20, stock 0, contenance 10 : 2 boîtes, 20 après), et la ligne revenait aussitôt.
  Désormais `boitesNecessaires = plafond((besoin + 1) / contenance)` : 3 boîtes, 30 après. L'alerte des boîtes
  insuffisantes dit « seuil non dépassé ». Tests :
    - cohérence : `SuggestionDeconditionnementCoherenceTest` exige `stockApres > seuil` et `stockApres − contenance ≤
      seuil` sur les 50 000 cas, plus les cas 20/10/10/5 → 2 boîtes (30 u), 20/0/10/5 → 3 boîtes, 20/10/10/1 → 20
      après, alerte. Il échoue sur l'ancienne formule (« necessaires 72 trop peu ») et passe sur la nouvelle ;
    - écran : `test-suggestion-detail-0512` ajoute J (20/10/10/5 → 2 boîtes, 30 u) et K (même cas avec 1 boîte → 20
      après = seuil, alerte). 20/24 sur l'ancien WAR (B, J, K et le rapprochement), **24/24** sur le nouveau ;
    - non-régression : `test-createur-massif-0512` 34/34 ; suite unitaire 2 943 tests, 0 échec, 1 erreur
      d'environnement (`ChargementEtatJasperTest` : dossier temporaire verrouillé par Windows), 5/5 relancé seul.

### Lot 5 : livré le 05/12 (branche `PRES-/gestion-details`)

- **Défauts du déconditionnement existant (Q11), corrigés dans `doDeconditionnementStock`** : les deux chemins (fenêtre
  de la fiche article et onglet « Suggestion détail ») en profitent. Les contrôles sont dans la classe pure
  `ControleDeconditionnement`, appelés avant toute écriture ; un refus lève `DeconditionnementRefuse` (transaction
  annulée) et porte sa cause en clair.
  - **D1, confirmé** : 5 boîtes demandées pour 2 en stock, l'ancien code ne faisait rien et l'écran annonçait « Le
    produit a été détaillé ». Désormais : « Stock de la boîte insuffisant : 2 disponible(s), 5 demandée(s). Rien n'a
    été déconditionné. », la fenêtre reste ouverte et le bouton actif.
  - **D2, confirmé** : contenance de la boîte à 0, l'ancien code sortait 2 boîtes et n'ajoutait aucune unité. Refus
    « Contenance de la boîte invalide (0) : elle doit être supérieure à 1 », rien d'écrit.
  - **Même famille, constaté au test** : 0 boîte écrivait des traces à 0, et −2 boîtes **rendait 2 boîtes et retirait
    200 unités** (stock détail à −200). Refus « Nombre de boîtes invalide », rien d'écrit.
  - **D4, confirmé** : deux envois simultanés sur une boîte qui n'en permettait qu'un donnaient une erreur 500 sans
    message, et la même demande renvoyée faisait deux opérations. Désormais :
    - les deux stocks sont verrouillés (`SELECT … FOR UPDATE`, boîte puis détail) jusqu'à la fin de la transaction, et
      relus **sous verrou** : le second envoi lit le stock déjà diminué et reçoit « insuffisant » ;
    - une clé d'idempotence (envoyée par l'écran, unique en base) : la même clé rend l'opération déjà faite
      (`rejoue`), sans rien écrire ;
    - le double clic sur « Enregistrer » était déjà arrêté par le masque d'attente ; le bouton est en plus désactivé
      pendant l'envoi.
  - **D5, non changé** : la décision Q7 du 04/12 exclut un droit propre au déconditionnement. Un appel direct fait
    exactement ce que la fiche article permet à tout utilisateur connecté.
    Confirmé par l'utilisateur le 05/12 (« Non, garder Q7 ») : pas de droit propre, D5 est clos.
  - **D3** : non changé au lot 5, puis tranché et corrigé le 05/12 (voir ci-dessous).
- **Trace des opérations** : table `t_deconditionnement_operation` (migration **V8.2.5**). Elle reçoit une ligne par
  opération faite avec une clé : source (`fiche` ou `suggestion`), boîtes, contenance, unités, stocks avant et après,
  emplacement, utilisateur, les deux `t_deconditionnement`. Elle est relue par `DeconditionService.operation` (réponse
  rejouée) et par les tests de bilan.
- **Réponse de `POST /api/v1/decondition/deconditionner`** : du JSON `{success, msg, boites, unites, stocks avant et
  après}` au lieu d'une réponse vide. La fenêtre de la fiche affiche « Le produit a été détaillé : 3 boîte(s) → +24
  unité(s). », ou le refus.
- **Onglet « Suggestion détail » : une icône par ligne (Q4)** pour les lignes « à déconditionner » et « boîtes
  insuffisantes » ; aucune icône sur « aucune boîte » ni dans les anomalies.
  - Premier clic : « 2 boîtes → +10 u ? » s'affiche à la place de l'icône (`PrestigeConfirmation.icone`, aucune
    fenêtre) ; second clic : l'opération. Un double clic ne vaut pas confirmation.
  - `POST /api/v1/details/suggestions/deconditionner` `{cle, detailId, boites, stockBoiteVu, stockDetailVu}`
    (`DeconditionnementSuggestion`) : stocks verrouillés, suggestion recalculée sur eux, refus en clair si la ligne a
    changé depuis l'affichage (« Stock modifié depuis l'affichage (boîte 30 → 31, détail 1 → 1) »), si elle n'est plus
    suggérée, si elle est en anomalie ou si le nombre de boîtes diffère de la proposition. Ensuite, le traitement commun
    (mêmes mouvements, même valorisation que la fiche).
  - Le résultat s'affiche dans un bandeau au-dessus de la liste (« ✔ 0000542D … : 2 boîtes → +10 u ; stock boîte 30 →
    28, stock détail 2 → 12. », ou « ⛔ … » et la cause), puis la liste est recalculée.
- **Tests**
  - `ControleDeconditionnementCoherenceTest` : 50 000 cas (graine 20261205). Accepté si et seulement si toutes les
    conditions sont réunies ; boîte après = avant − k, jamais négative ; détail après = avant + k × contenance ; unités
    conservées (boîtes × contenance + détail, avant = après) ; refus toujours motivé ; cas de référence et débordement.
    Il attrape la mutation « contrôle du stock retiré » (accepté à tort, cas 1).
  - e2e `test-deconditionnement-fiche-0512.js` (fiche article, par les clics, plus deux cas de concurrence par la
    page) : **2/13 sur l'ancien WAR** (D1, D2, 0 et −2 boîtes, 500 en concurrence, deux opérations pour une clé),
    **13/13 sur le nouveau**. Bilan exact à chaque cas : stocks, 2 `t_deconditionnement`, `hmvtproduit` 06 / 05 sur
    l'emplacement 1, mouvements du jour, journal, opération tracée ; un refus n'écrit rien.
  - e2e `test-deconditionner-suggestion-0512.js` (onglet, par les clics, 1280×600) : **1/3 sur l'ancien WAR** (pas
    d'icône), **22/22 sur le nouveau**. Il couvre la confirmation dans l'icône (rien d'envoyé au premier clic), le
    bandeau en moins de 5 s, le bilan exact, le **rapprochement** bandeau = onglet « Historique des
    déconditionnements » = « Liste des Produits détaillés » = base, les boîtes insuffisantes, le stock changé entre
    l'affichage et la confirmation, les lignes sans icône, les doubles clics, la même clé envoyée deux fois en même
    temps et deux clés en même temps, l'ergonomie à 1280×600.
  - Aide commune `commun-deconditionnement.js` : choix des paires, sauvegarde et remise à l'identique (fiches,
    stocks, mouvements et instantanés du jour, traces retirées), relevé et attendu du bilan.
  - Non-régression, tests d'écran un à la fois : `test-suggestion-detail-0512` 24/24, `test-createur-massif-0512`
    34/34, `test-creation-serie-0412` 33/33, `test-creation-detail-durcie-0412` 18/18, `test-seuil-detail-0412`
    17/17, `test-ergonomie-lot3b` 21/21 ; suite unitaire 2 945 tests, 0 échec, 1 erreur d'environnement
    (`ChargementEtatJasperTest`, dossier temporaire verrouillé), 5/5 relancé seul. Le premier passage de `test-suggestion-detail-0512` (17/24) a montré que la
    colonne d'icônes portait le champ « proposées » et masquait la colonne « Boîtes prop. » à la lecture par champ :
    corrigé (colonne sans champ), 24/24 ensuite.
  - Incident de test (corrigé) : une connexion en échec, juste après un redéploiement, laissait les stocks préparés
    sans remise. Ils ont été remis d'après le relevé fait avant l'essai, recoupé avec le dernier mouvement de chaque
    produit ; les tests remettent maintenant les données même quand la connexion échoue.

### Lot 1 : plan initial (02/12)

- Migration `V8.0.x__seuil_suggestion_detail.sql`. **Numéro à coordonner** avec la session ticket monnaie : V8.0.2 si
  elle est encore libre au moment du code. La migration fait `UPDATE t_famille SET int_SEUILDETAIL = 0 WHERE … IS NULL`,
  puis `ALTER … DEFAULT 0 NOT NULL`. Ensuite viennent les trois privilèges (Q7) et un historique des changements de
  seuil (journal `logService.updateItem`, type existant ou nouveau).
- Fiche article d'un détail : champ « Seuil de suggestion de déconditionnement (unités détail) », affiché
  « 0 — Suggestion désactivée ». Il passe par l'API REST `PUT /api/v1/details/seuil/{detailId}`, avec contrôle du
  droit et des bornes. Pas par la JSP.
- Tests :
  - **cohérence** (`SeuilDetailCoherenceTest`, graine fixe, 10 000 cas) : refus du négatif, du décimal, du texte et de
    tout ce qui dépasse la borne ; 0 donne « désactivé » ;
  - **rapprochement** (e2e) : le seuil saisi sur la fiche est relu au même endroit, dans le panier, dans « Suggestion
    détail » et en base ;
  - **bilan** : changer un seuil n'écrit aucun mouvement et une seule ligne d'historique ;
  - **droits** : refus par appel direct sans `P_DETAIL_SEUIL`.

### Lot 2 : API de création en série, idempotente

- Méthode partagée tirée de `createProduitDetail`. La création individuelle l'appelle et rend exactement la même
  réponse ; son test de non-régression doit passer avant et après.
- `POST /api/v1/details/createur/controle` : panier entier, aucune écriture. Résultat par ligne : `pret`,
  `existant`, `detail_desactive`, `deja_detail` (la boîte est un détail), `cip_pris`, `contenance_invalide`,
  `prix_source_change`.
- `POST /api/v1/details/createur/creer` `{cle, lignes:[{boiteId, contenance, prixVente, seuil, pafBoiteVu,
  prixBoiteVu}]}` :
  - droit `P_DETAIL_CREER_SERIE`, contrôle complet de nouveau côté serveur ;
  - **clé d'idempotence** unique en base (`t_detail_creation_lot.cle`, index `UNIQUE`). Une clé déjà connue renvoie
    le résultat enregistré, sans rien recréer ;
  - une transaction ; tout ou rien (Q3) ; `@Version` de la boîte, plus un contrôle `bool_DECONDITIONNE_EXIST` relu
    dans la transaction. Deux utilisateurs sur la même boîte : l'un crée, l'autre reçoit « existant » ;
  - historique : lot (clé, utilisateur, date serveur, emplacement) et lignes (boîte, détail créé, contenance, PAF et
    prix source, PAF calculé, prix théorique, proposé et final, seuil, résultat, message).
- `GET /api/v1/details/createur/lot/{cle}` : retrouver le résultat après une coupure du réseau.
- Calculs dans une classe pure `CalculPrixDetail` (en `BigDecimal`) :
  `prixPropose = ceil(prixBoite / contenance / 5) × 5` ; `pafDetail = floor(pafBoite / contenance)` (Q1, décision du 04/12).
- Tests :
  - **cohérence** (`CalculPrixDetailCoherenceTest`, graine fixe, 50 000 cas) : le prix proposé est un multiple de 5,
    il est ≥ au quotient exact, l'écart est < 5, un multiple de 5 reste inchangé (cas 101 → 105, 103 → 105,
    105 → 105, 106 → 110) ; PAF = partie entière, `pafDet × c ≤ PAF boîte < (pafDet + 1) × c` (1 005 / 10 → 100) ; contenance ≤ 1 refusée ; aucun
    flottant ;
  - **rapprochement** (e2e) : pour chaque ligne, le CIP, le nom, la contenance (sur la boîte), le PAF, le prix et le
    seuil sont comparés entre le panier, le résultat, la « Liste des Produits détaillés », la fiche article,
    `t_famille`, `t_famille_grossiste` et l'historique du lot ;
  - **bilan avant / après** : exactement N fiches, N `t_famille_grossiste`, N `t_famille_stock` à 0, N
    `t_type_stock_famille` à 0 ; N boîtes avec `bool_DECONDITIONNE_EXIST = 1` ; **zéro** `hmvtproduit`,
    `t_mouvement`, `t_mouvement_snapshot` ou `t_deconditionnement` ; aucun stock existant modifié ;
  - **cas variés** : contenances différentes, 2, 10, 100, une ligne à 1 qui bloque tout, une boîte existante, une
    boîte au détail désactivé, une boîte qui est un détail, un CIP « D » pris, un prix boîte changé, la même clé
    rejouée, deux appels simultanés, un appel sans droit, un panier de 50 lignes (avec un délai plafonné) ;
  - nettoyage par marque `ZZE2E` : le test ne supprime que ce qu'il a créé.

### Lot 3 : onglet « Créateur massif »

- Recherche : CIP ou désignation, réutilisant la recherche produit existante. Seules les boîtes non détail sont
  ajoutables ; les autres sont présentées mais grisées, avec leur raison.
- Panier sur une seule page, sans pagination : colonnes du cahier (§3.2), unités dans les en-têtes, état par ligne.
- Parcours Entrée contenance → prix de vente ; Tab standard ; contenu sélectionné à l'entrée dans une cellule ;
  `completeEdit()` avant la création.
- Prix modifié à la main puis contenance changée : la cellule prend une marque « prix manuel, nouveau calcul : 110 F »
  et propose l'action « Appliquer » dans la ligne. Rien n'est remplacé en silence.
- Bouton « Créer les fiches détail » : contrôle par l'API, puis « Créer N fiches ? » dans le bouton, puis création.
  Clé générée une fois par panier et gardée jusqu'au succès.
- Tests :
  - **ergonomie** : 1280×600, panier de 30 lignes, défilement, Entrée sur plusieurs lignes, dernière Entrée qui ne
    crée rien, double clic ;
  - **délai d'affichage** plafonné : ouverture de l'onglet, contrôle, création ;
  - **rapprochement** (e2e) : il passe par le vrai chemin de l'écran (clics rejoués) et compare, ligne par ligne, ce
    qu'affiche l'écran avec la base.

### Lot 4 : onglet « Suggestion détail »

- Une requête SQL, paginée, sur l'emplacement de l'utilisateur : détails actifs, contenance de la boîte > 1, seuil
  > 0, stock détail ≤ seuil. Les incohérences sont listées dans un filtre « Anomalies » : contenance ≤ 1, boîte
  absente ou désactivée, stock négatif.
- Calcul dans une classe pure `SuggestionDeconditionnement` :
  `besoin = seuil − stock` ; `boitesNecessaires = ceil((besoin + 1) / contenance)` (Q12 : stock après > seuil) ;
  `boitesProposees = min(nécessaires, disponibles)` ; `stockApres = stock + proposées × contenance` ; alerte si
  `stockApres ≤ seuil` ou si aucune boîte n'est disponible.
- Tests :
  - **cohérence** (`SuggestionDeconditionnementCoherenceTest`, graine fixe, 50 000 cas) : proposées ≤ nécessaires,
    proposées ≤ disponibles, proposées ≥ 0 ; si disponibles ≥ nécessaires, alors `stockApres > seuil` et
    `stockApres − contenance ≤ seuil` (ni trop, ni trop peu) ; stock égal au seuil → 1 boîte ; seuil 0 → aucune
    ligne ; cas de référence 20/3/10/5 → 2 boîtes (23 unités), et 20/3/10/1 → 1 boîte (13 unités, alerte) ;
  - **rapprochement** : chaque colonne affichée est recalculée depuis la base ; écran, export et base sont comparés ;
  - **bilan** : afficher les suggestions n'écrit rien ;
  - **pagination** à 1280×600.

### Lot 5 : déconditionnement depuis les suggestions

- Bouton « Déconditionner » sur la ligne (Q4). Premier clic : « 2 boîtes → +20 u ? » dans le bouton ; second clic :
  exécution.
- `POST /api/v1/details/suggestions/deconditionner` `{cle, detailId, boites, stockBoiteVu, stockDetailVu}` :
  - droit `P_DETAIL_DECONDITIONNER` ;
  - clé d'idempotence (table de lot, ou colonne sur un journal dédié) ;
  - contrôles revus dans la transaction : relation, contenance > 1, stock disponible ≥ boîtes sur l'emplacement de
    l'utilisateur, stocks vus inchangés. Si un stock a changé : refus explicite « stock modifié, recalculez » ;
  - appel de `DeconditionService.deconditionner` (même valorisation, mêmes mouvements) ;
  - la réponse donne les stocks avant et après.
- Avant le lot : tests qui confirment ou écartent D1, D2 et D4 sur le chemin existant (Q11).
- Tests :
  - **bilan avant / après** : boîte −k, détail +k × contenance, sur le bon emplacement ; exactement 2
    `t_deconditionnement`, 2 `hmvtproduit` (`05`/`06`), `t_mouvement` et snapshot du jour mis à jour ; rien d'autre ;
  - **rapprochement** : la nouvelle ligne de l'onglet « Historique des déconditionnements » (boîtes, contenance, +N,
    stocks avant et après), le suivi des mouvements (stock initial + entrées − sorties = stock actuel), la fiche
    article et la base ;
  - **concurrence** : deux exécutions simultanées, une seule passe ; double clic ; la même clé rejouée ;
  - **cas variés** : 1 boîte, plusieurs boîtes, stock exactement suffisant, stock insuffisant (refus, rien
    d'écrit), contenance invalide (refus), absence du droit.

### Ordre conseillé

Lot 1, puis lot 2, puis lot 3 (premier livrable utile : la création en série), puis lot 4, puis lot 5. Les lots 1 et
2 n'ont pas d'écran visible en dehors du seuil sur la fiche. Le lot 4 peut partir en parallèle du lot 3 une fois le
lot 1 livré.

---

## 6. À retenir

- La création d'une fiche détail **n'écrit aucun stock** aujourd'hui, et rien ne change sur ce point.
- La création individuelle et les deux déconditionnements existants restent intacts : la série et les suggestions
  passent par les mêmes traitements, avec des contrôles ajoutés **devant** eux.
- Quatre points ne doivent pas être décidés en silence : l'arrondi du PAF (Q1), le multiple de 5 au prix saisi à la
  main (Q2), le lot tout ou rien (Q3) et les défauts suspectés du déconditionnement existant (D1 à D5, Q11).

## D3 : livré le 05/12 (option 2)

Décision de l'utilisateur : le mouvement d'entrée du détail compte des **unités**, pour les opérations à venir ; les
mouvements déjà écrits ne changent pas.

- **Défaut confirmé** sur l'ancien WAR (`test-deconditionnement-fiche-0512`, 13/21) : 3 boîtes de 8 donnaient un
  mouvement 05 de 3, l'écran « Suivi mouvement article » affichait « Qté.Décon » 3 pour un stock passé de 7 à 31, et
  début + entrées − sorties (7 + 3) ne valait pas la fin (31).
- **Correction** : une ligne dans `DeconditionServiceImpl.doDeconditionnementStock` (fiche article et onglet
  « Suggestion détail ») : `qteMvt` du mouvement 05 = boîtes × contenance. Le mouvement 06 de la boîte reste en boîtes.
- **Aucun repère de date nécessaire** : tous les lecteurs attendaient déjà des unités, car le déconditionnement
  automatique à la vente (`MvtProduitServiceImpl`) écrit des unités depuis toujours :
  - suivi des mouvements (`ProduitServiceImpl.suivitEclate…`) : somme des `qteMvt` 05 ;
  - mouchard de stock : affiche `qteMvt` tel quel ;
  - régularisations d'audit (`AuditRegularisationService`) : supposent déjà `qteFinale = qteDebut + qteMvt` ;
  - « Historique des déconditionnements » : lit le mouvement 06 de la boîte (boîtes), pas le 05 ; inchangé.
- **Passé** : les anciens déconditionnements manuels gardent leur mouvement 05 en boîtes. Le suivi d'une période
  antérieure au 05/12 les affiche donc toujours en boîtes, comme avant.
- **Tests** :
  - bilan : `commun-deconditionnement.attendu` attend le 05 en unités, pour les deux tests (fiche et onglet) ;
  - rapprochement : `test-deconditionnement-fiche-0512`, étape 8, écran « Suivi mouvement article » (ligne et détail
    du jour) pour la boîte et le détail de deux paires (3 boîtes de 8, 2 boîtes de 50) : « Qté.Décon » = variation du
    stock en base = somme des mouvements, et début + entrées − sorties = fin = stock en base ;
  - résultat : 13/21 sur l'ancien WAR, 21/21 sur le nouveau.

## Q5 : confirmé le 06/12 (option a)

Décision de l'utilisateur : un stock négatif est **signalé comme anomalie**, il ne compte jamais comme 0.

- **Code inchangé** : c'était déjà la proposition appliquée depuis le lot 4 (`SuggestionDeconditionnement.anomalie`).
  Un stock négatif du détail ou de la boîte donne une ligne de la liste « Anomalies », avec sa cause (« … négatif (n) :
  à régulariser »), sans proposition, et la ligne n'apparaît pas dans « Suggestions ».
- **Le déconditionnement lui-même** refuse déjà une boîte à stock insuffisant, donc négatif (`ControleDeconditionnement`,
  D1).
- **Tests** :
  - cohérence : `SuggestionDeconditionnementCoherenceTest` (détail à −2, boîte à −1, seuil 0 avec stock négatif) ;
  - écran : `test-suggestion-detail-0512`, cas G (détail à −2) et nouveau cas L (boîte à −1) : cause affichée, stock
    −1 affiché tel quel, aucune proposition, compteurs et rapprochement écran = base sur toutes les pages ;
  - essai sur un WAR modifié selon l'option b (négatif compté comme 0) : 20/25, la boîte à −1 devient « Aucune boîte
    disponible » et sort des anomalies ; sur le WAR de la branche : 25/25.

## Q9 : confirmé le 06/12 (option b)

Décision de l'utilisateur : en série (« Créateur massif »), le nom semblable n'est **pas contrôlé**.

- **Code inchangé** : c'était déjà la proposition appliquée depuis le lot 2. Le nom « X DET » est dérivé de la boîte
  et lui ressemble par construction ; le doublon réel reste bloqué par le contrôle du CIP « D » (états « existant » et
  « conflit de CIP », tout ou rien).
- **Création individuelle** (« Créer le détail » de la fiche article) : inchangée, et **sans** contrôle de nom
  semblable non plus. Le contrôle « Créer quand même ? » ne joue qu'à la création d'un article (`add.js`, mode
  `create`) ; « Créer le détail » passe par le mode `decondition`. Correction du 06/12 : la première version de cette
  note affirmait le contraire, Codex l'a relevé.
- **Tests** : `test-creation-serie-0412` (33/33) et `test-createur-massif-0512` (34/34), relancés le 06/12, créent
  des détails « X DET » sans état « semblable » et vérifient le refus d'un CIP « D » déjà pris.
