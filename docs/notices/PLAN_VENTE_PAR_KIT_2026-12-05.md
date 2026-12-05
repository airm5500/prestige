# Vente par kit : analyse et plan en lots (05/12/2026)

Un kit est un ensemble de produits vendus toujours ensemble, sous un nom et un code à scanner. Branche
`PRES-/vente-par-kit-0691f4`, partie de `integration/recette-2026-10-29`. Migration Flyway **V8.2.7**.

## Décisions

Décisions de l'utilisateur (05/12) :
- Paramètre `KEY_VENTE_PAR_KIT` : 0 = désactivée (défaut), 1 = activée.
- Un menu de gestion des kits : nom, code à scanner, composants et quantités. Création à la main ou à partir d'une
  paire « Achetés ensemble ». Le menu est déclaré dans `correctifs-affichage.js` ; le filtre de date est un champ
  période Du / Au.
- Kit seulement en vente **au comptant (type 1)** et **carnet (type 3)**, jamais en assurance (type 2) ni en dépôt
  (type 5). Le serveur refuse aussi, pas seulement l'écran.
- Retour et annulation : **kit entier** uniquement.
- Un état des ventes par kit, tracé dans le détail : qui, quand, quel kit, quelle version, quelles lignes, montants.

Recommandations appliquées (à confirmer ou changer par l'utilisateur) :
- **Kit virtuel** : il n'a pas de stock propre. La vente sort le stock de chaque composant. Disponibilité =
  min(stock du composant ÷ quantité).
- Scanner le kit porte chaque composant dans **la ligne de ce produit** (une seule ligne par produit), marquée du
  nom du kit. Le stock, la marge et les
  statistiques par produit restent justes.
- **Versions** : un kit déjà vendu ne se modifie pas. Une modification crée la version n + 1 et archive l'ancienne,
  qui reste lisible. Chaque vente garde la version vendue. Un kit vendu ne se supprime pas : il se désactive. Un kit
  jamais vendu se modifie sur place et peut être supprimé.
- **Kit « cassé » : impossible** (réponse de l'utilisateur, 05/12). Les lignes d'un kit sont verrouillées :
  ni quantité, ni prix, ni retrait d'une ligne seule. On change le **nombre de kits**, et toutes les lignes suivent.
  Retirer le kit retire toutes ses lignes, avec la confirmation dans le bouton. Le serveur refuse
  `update/item/vno` et `remove/vno/item` sur une ligne de kit.
- **Prix : somme des composants au prix de la fiche, sans promotion produit** (réponse de l'utilisateur, 05/12 ; un
  produit présent dans un kit de la vente est vendu au prix de la fiche, y compris ses boîtes hors kit). Texte d'origine : Chaque ligne est au prix de la fiche,
  promotions et remise de la vente comprises, comme une ligne ordinaire. Le prix est toujours relu par le serveur,
  jamais pris du poste. Un « prix de kit » avec remise répartie pourra faire l'objet d'un lot séparé.

## Analyse du code (points d'entrée touchés)

| Chemin | Code | Ce que le kit change |
|---|---|---|
| Ajout d'un article | `VenteCtr.onProduitSpecialKey` / `checkDouchette` → `vente/findone/{code}` ; `add/vno`, `add/assurance`, `add/item` → `SalesServiceImpl.createPreVente` / `addPreenregistrementItem` | Un code inconnu comme produit est cherché comme kit (paramètre à 1). La ligne libre ne fusionne plus avec une ligne de kit (`findItemByProduitAndVente` exclut les lignes de kit). Le contrôle de stock compte toutes les lignes du produit dans la vente. |
| Modifier / retirer une ligne | `update/item/vno` → `updateTPreenregistrementDetail` ; `remove/vno/item/{id}` → `controleRetraitLigne` | Refusés sur une ligne de kit. Nouveaux appels : changer le nombre de kits, retirer le kit. |
| Changement de type | `PUT modifiertypevente/{id}`, `transformerVente` | Passage en assurance ou en dépôt refusé si la vente porte un kit. |
| Clôture | `cloturer/vno` → `updateVenteClotureComptant` ; `cloturer/assurance` → `updateVenteClotureAssurance` (assurance et carnet) | Refus si la vente porte un kit et que le paramètre est à 0, si le kit est désactivé, si la vente est en assurance, ou si un kit est incomplet (lignes ≠ composants × nombre). La trace `kit_vente` passe à « vendu ». |
| Annulation | `{id}/annuler` → `annulerVente` (vente entière) | Les kits de la vente passent à « annulé », avec l'utilisateur, la date et la vente d'annulation. |
| Modification d'une vente close | `modifier-vente-terme/{id}` → `modificationVenteCloturee` (copie) + `createItemCopy`, clôture → `annulerVenteAnterieur` | La copie reçoit ses propres traces de kit ; les lignes restent verrouillées (kit entier). À la clôture de la copie, les kits d'origine passent à « remplacé ». |
| Retour carnet dépôt | `v2/retour-carnet-depot` | Retour par produit, sans lien avec les lignes de vente : non concerné. Noté comme limite. |
| « Achetés ensemble » | `AnalyseArticleServiceImpl.SQL_PAIRES` / `SQL_PAIRES_AUTOUR` | Les paires formées dans un même kit sont exclues : la vente par kit ne gonfle pas l'analyse. |

## Modèle (V8.2.7)

- `kit` : id, `code`, `libelle`, `version`, `kit_racine_id` (la v1 d'une lignée), `statut` (ACTIF, INACTIF, ARCHIVE),
  `code_actif` (= code quand le kit n'est pas archivé, sinon NULL ; unique), créé par / le, modifié par / le, origine
  (MAIN ou PAIRE), motif.
- `kit_composant` : kit, produit (`lg_FAMILLE_ID`), quantité (> 0), rang. Un produit apparaît une seule fois par kit.
- `kit_vente` : une ligne par kit et par vente. Elle porte la vente, la version du kit, le nombre, le montant, le
  statut (EN_COURS, VENDU, ANNULE, REMPLACE), qui l'a ajouté et quand, qui l'a vendu, annulé ou remplacé et quand,
  et la vente d'annulation ou de remplacement.
- `kit_vente_ligne` : part d'un kit dans la ligne d'un produit (la vente garde une seule ligne par produit).
- Paramètre `KEY_VENTE_PAR_KIT` (0), explication, droits `P_KIT_GERER` et `P_KIT_ETAT`, sous-menu `kitsmanager`.

## Lots

1. **Modèle, paramètre, API des kits** : migration, entités, `KitService` (création, versions, désactivation,
   suppression d'un kit jamais vendu, disponibilité), `v1/kits`. Test de cohérence des règles (versions,
   disponibilité) sur des milliers de cas tirés avec une graine fixe.
2. **Menu « Kits »** : liste, fiche (composants et quantités), création à la main ou depuis une paire « Achetés
   ensemble », versions archivées lisibles. Test d'écran et d'ergonomie à 1280 × 600, 1366 × 768 et 1920 × 1080.
3. **Vente par kit** : scan et saisie du code dans l'écran de vente (comptant et carnet), lignes marquées du
   kit, nombre de kits, retrait du kit entier. Contrôles serveur (paramètre, kit inactif, assurance, stock, prix
   relu, lignes verrouillées). Test d'écran qui échoue sur l'ancien code ; rapprochement écran / ticket / base ;
   bilan stock / mouvements / caisse.
4. **Annulation et modification : kit entier**. Traces de kit à l'annulation et à la modification d'une vente close.
   Test de bilan : l'annulation rend tout.
5. **État des ventes par kit** : écran (période Du / Au), détail des lignes, rapprochement avec la base et les
   tickets ; exclusion des kits dans « Achetés ensemble ».

## Suivi

- 05/12 : analyse et plan.
- 05/12, lot 1 : modèle, règles, API des kits ; test de cohérence (6 propriétés, 5000 cas).
- 05/12, lot 2 : menu « Kits » ; test d'écran 51/51.
- 05/12, lot 3 : vente par kit. **Changement de modèle** : la base impose une seule ligne par produit dans une vente
  (clé `un_vente_produit`, sur laquelle s'appuie beaucoup de code : stock, tickets, retours, statistiques). Le kit ne
  crée donc pas de ligne à part : la ligne du produit porte la quantité totale, et chaque kit y note sa part dans
  `kit_vente_ligne` (kit, ligne, produit, quantité, prix unitaire). Une ligne peut porter plusieurs kits et des boîtes
  hors kit. Règles : la quantité d'une ligne ne descend pas sous la part de ses kits ; son prix reste celui de la
  fiche, sans promotion produit (un produit présent dans un kit de la vente est vendu au prix de la fiche, y compris
  ses boîtes hors kit) ; une ligne qui porte un kit ne se retire pas seule (✕ de la pastille du kit, confirmé dans la
  pastille). Écran : pastille par kit sur la ligne (nom, − nombre +, ✕). Serveur : paramètre, kit actif, comptant ou
  carnet (assurance, dépôt et proforma refusés, changement de type refusé), nombre 1 à 999, stock, prix relu, clôture
  refusée si un kit est incomplet ou désactivé. Test d'écran `kit/test-vente-kit-0512.js` 32/32 ; test de cohérence
  `ligneUniqueParProduit` (5000 ventes tirées).
- 05/12, lot 4 : annulation et modification d'une vente avec kit, toujours kit entier. Annulation (« Ventes
  terminées ») : stock rendu en entier, `kit_vente` passe ANNULE (qui, quand, vente d'annulation), les parts restent
  sur la vente d'origine comme trace, aucun kit sur la vente négative. Modification : la copie reprend chaque kit
  (EN_COURS, origine = kit vendu) avec ses parts ; à la clôture de la copie, le kit d'origine passe REMPLACE (qui,
  quand, par quelle copie). Correctif : un kit désactivé après la vente ne bloque plus la clôture de la copie (le kit
  repris garde son origine) ; son nombre peut baisser ou le kit être retiré, jamais augmenter (refus serveur, motif
  affiché). Test d'écran `kit/test-annulation-kit-0512.js` 20/20 (17/20 sur le code du lot 3 : « + » accepté sur un
  kit désactivé) ; `kit/test-vente-kit-0512.js` 32/32 (aides communes déplacées dans `kit/vente-kit.js`).
- 05/12, lot 5 : état des ventes par kit, onglet « État des ventes » du menu Kits (droit P_SM_KITS, lecture seule,
  API `GET v1/kits/ventes` et `GET v1/kits/ventes/{id}`). Période Du / Au (champ unique, date de vente ou d'ajout
  pour un kit en cours), filtre d'état (par défaut vendus, annulés, remplacés ; En cours ; Tous), recherche (kit,
  référence, ticket), 50 kits par page. Chaque ligne : date, vente, ticket, type (comptant, carnet), kit, nom,
  version, nombre, montant, état, vendu par, annulé ou remplacé par et quand, vente liée (annulation, copie) ou vente
  d'origine. Totaux de la période : kits vendus, ventes, montant, annulés, remplacés. Au clic, le détail : parts du
  kit dans chaque ligne (produit, quantité, prix unitaire, montant) et quantité totale de la ligne. « Achetés
  ensemble » : deux produits d'un même kit vendu ne forment plus une paire sur ce ticket. Correctif d'affichage :
  montants du menu Kits séparés par une espace (« 66 230 ») quelle que soit la langue du poste (« 66.230 » avant).
  Test d'écran `kit/test-etat-ventes-kit-0512.js` 37/37 (échoue sur le code du lot 4 : pas d'onglet) ;
  non-régression : menu Kits 51/51, analyse article 28/28, annulation 20/20, cohérence 7/7, AnalyseArticleTest 9/9.
- 05/12, réponses de l'utilisateur : kit « cassé » impossible (confirmé) ; prix = somme des prix de la fiche, sans
  promotion produit, y compris pour les boîtes hors kit d'un produit présent dans un kit (confirmé) ; retour en carnet
  dépôt produit par produit, sans lien avec les kits (accepté) ; refus du « + » sur un kit désactivé affiché dans une
  fenêtre d'information « Kit » (accepté).
