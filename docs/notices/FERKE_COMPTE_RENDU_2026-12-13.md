# Ferke : compte rendu du 13/12 (mise en place de la réserve, export des emplacements, chiffres des menus, TVA 8 %)

Branche `PRES-/ferke-data-2ef7cb`, partie de `origin/integration/recette-2026-10-29`. Rien n'est fusionné : la session
principale fusionne après la campagne du validateur. Tests joués sur **domain4** (base `clementine`, copie d'officine),
jamais sous le verrou global ; aucune écriture à ferke.

## 1. Mise en place de la réserve (fiches R / RV)

**Décisions de l'utilisateur (13/12)** : le stock de la fiche R est **ajouté** à la réserve du principal ; les deux
sortes de fiches sont reprises (CIP en R…, nom en RV …) ; l'inventaire est clôturé d'abord, puis l'utilisateur fait
lui-même l'import réel à ferke.

**Parcours** (Gestion des réserves, onglet MAJ RAPIDES, bouton « Mise en place (import) ») :
1. import d'un CSV ou d'un Excel (par exemple l'export d'un emplacement) : chaque ligne est reconnue par l'ID ou le CIP ;
   les lignes écartées sont listées avec leur raison (stock 0, pas une fiche R, introuvable, en double, déjà dans une
   mise en place en cours) ;
2. principal trouvé par le CIP sans le R, le CIP sans le dernier chiffre, le code grossiste ou le même nom ; « à
   confirmer » (✓ dans la grille) si plusieurs candidats, noms différents, principal désactivé, ou stock du fichier ≠
   stock en base (le stock en base est repris) ; « choisir le produit » par recherche quand il n'y en a aucun ;
3. « Valider les lignes prêtes (N) », confirmation dans le bouton : par ligne, la réserve du principal reçoit le stock de
   la fiche R (rayon inchangé), la fiche R passe à 0 par un ajustement ; une ligne dont le stock a changé depuis
   l'affichage est refusée avec sa raison et reprend le stock actuel ;
4. rapport Excel ; « Désactiver les fiches R (N) » (fiches à 0 seulement) ; « Terminer » ; annulation depuis la liste
   (tout est rendu, fiches R réactivées) ; « Abandonner » pour une mise en place importée par erreur.

**Endroits où la donnée apparaît, et test de rapprochement** — `stock/test-reserve-mise-en-place-1312.js` (43/43) :
écran de la mise en place = base ligne par ligne (fiche R, stocks, principal, rayon, réserve avant / après, total) ;
rapport Excel = base ligne par ligne ; liste des MAJ (colonne Type) ; suivi des mouvements (hmvtproduit) ; historique
de la réserve (t_mouvement_reserve).

**Règles de calcul, et test de cohérence** — `MiseEnPlaceReserveCoherenceTest` (20 000 cas, graine 20261213, 4/4) :
total conservé (fiche R + principal), jamais de stock négatif, rayon du principal inchangé, refus sans aucun
déplacement, candidats de CIP, fiabilité.

**Traces attendues, et test de bilan** (même test e2e, sections 5, 6, 9) : exactement un mouvement de réserve
(AJUSTEMENT, origine MAJ_RAPIDE, motif « Mise en place de la réserve », opérateur) par principal, un ajustement et un
mouvement général 07 négatif par fiche R, rien d'autre ; lot numéroté sorti puis rendu ; à l'annulation, les mouvements
inverses (réserve, ajustement positif, 08) et rien d'autre, codes grossiste et stocks remis à leur statut d'avant ;
fiche R retirée et principal désactivé intacts.

**Écran touché, et test d'ergonomie de l'écran complet** (section 10) : 45 lignes à 1280×600, 1366×768, 1920×1080 :
molette jusqu'à la dernière ligne, boutons Terminer, Rapport, Retour, Valider visibles et non recouverts ; aucune
fenêtre surgissante.

**Cas variés** : principal sans ligne de réserve, à réserve 0, désactivé ; correspondance sûre, à confirmer, choisie,
sans principal ; stock du fichier différent ; stock changé entre l'affichage et la validation ; fiche à 0 ; fiche en
double ; produit introuvable ; produit qui n'est pas une fiche R ; quantités différentes d'une ligne à l'autre.

**Défauts trouvés par le test d'écran et corrigés** (le test échouait, puis passe) :
- détail : deux colonnes de même nom dans une requête native (`int_CIP`, `str_NAME`) → erreur interne à l'ouverture ;
  le même défaut touchait le détail des **MAJ rapides habituelles** (`MajRapideDocuments`), modifié par cette branche :
  corrigé par des alias ;
- `bool_CONFIRME` (tinyint) lu comme booléen → erreur au détail et à chaque validation : lecture tolérante ;
- produit principal choisi dans la liste : le choix n'était enregistré qu'en quittant la cellule ; il l'est dès la
  sélection.

**Non-régression** : `test-reserve-maj-rapide-0812` 26/26, `test-reserve-maj-rapide-retours-1112` 52/52,
`test-reserve-maj-rapides-enregistrees-1112` 51/51 ; unitaires MajRapide*, Reserve*, StockReserveTri,
PropositionReserveCalcul au vert.

**Migrations** : `V8.5.7__mise_en_place_reserve.sql` et `V8.5.8__mise_en_place_reserve_etat_source.sql` (appliquées à
clementine par le déploiement).

## 2. Export des produits d'un emplacement

Menu Emplacements, deux icônes par ligne : CSV (feuille lignée) et Excel (feuille barrée). Une ligne par produit actif :
ID, CIP (sans tabulation), désignation, code et libellé de l'emplacement, stock rayon, stock réserve, prix de vente.

Test `stock/test-export-produits-emplacement-1312.js` (8/8) : CSV = base et Excel = base, ligne par ligne ; désignation
avec « ; » et guillemets en une seule cellule ; produit désactivé exclu ; réserve absente, à 0 et positive ; ergonomie à
1280×600 : deux icônes différentes, entières dans leur cellule, chacune reçoit le clic. Défaut corrigé par ce test : le
thème donnait la même icône aux deux exports (colonne aussi trop étroite pour deux icônes).

## 3. Chiffres des menus

| Chiffre | Défaut | Preuve | Correction |
|---|---|---|---|
| Tableau de bord, « Entrés il y a plus d'un mois, jamais vendus depuis » | une vente annulée ou en attente faisait sortir le produit des dormants | `pilotage/test-chiffres-menus-1312.js` : écran 944 / 1 585 contre base 946 / 1 583 | seules les ventes clôturées non annulées comptent (règle des Articles dormants et du Pilotage) |
| Pilotage, « En stock sans prix » | un article sans aucun des deux prix comptait deux fois | même test : écran 3, base 2 | colonne `sansPrix` (prix d'achat OU de vente nul), article compté une fois |

Après correction : 6/6. Unitaires Pilotage* et TableauBord* au vert.

**Examinés, non corrigés** :
- « Vendus sous le prix d'achat » limité à 15 : la tuile l'annonce (« 15 au plus ») ; pas un défaut.
- **Question posée à l'utilisateur** : plusieurs compteurs du Pilotage (ruptures, sous le seuil, sans seuil, négatifs,
  dormants) comptent aussi les produits désactivés, alors que la valeur du stock ne prend que les actifs. Rien changé
  sans son accord.
- BFR « carnets » (montant très élevé) et écart ruptures 413 / 417 (déconditionnés) : à éclaircir, aucun défaut prouvé.

## 4. Produits à 8 %

`livrables-ferke/ferke-produits-tva-8.csv` (hors dépôt).

## 5. Contre-vérification par Codex

Consignes et retour : `codex-ferke-data-1312/CONSIGNES_CODEX.md`, `RETOUR_CODEX.md`. Codex a travaillé **en lecture
seule** : le lancement avec accès complet (pour qu'il rejoue lui-même les tests d'écran) a été refusé par le contrôle
des permissions du poste ; il a relu le code et les tests, sans rien exécuter. **À faire par l'utilisateur ou la
session principale si exigé : autoriser une contre-vérification où Codex rejoue les tests.**

Avis de Codex : défavorable en l'état sur la mise en place. Reconfirmation point par point :

| Point de Codex | Reconfirmation (code relu) | Test | Correction |
|---|---|---|---|
| Annulation : les lots de la fiche R ne sont pas recrédités (élevée, introduit) | confirmé : `sortirLots` à la validation, rien à l'annulation | e2e : lot de R1 7 → 0 → 7 | boîtes rendues aux lots (même règle que les autres annulations, `RegleAnnulationStock.remiseAuxLots`) |
| Désactivation : contrôle du seul magasin courant, alors que le produit est désactivé dans tous (élevée, introduit) | confirmé : `desactiverProduitDesactive` désactive toutes les lignes de stock ; ferke n'a qu'un magasin, mais le code sert partout | e2e : R3 à 5 dans un second magasin : désactivée avant (échec reproduit), refusée après ; à 0, désactivée | stock contrôlé dans tous les magasins, lignes verrouillées (FOR UPDATE) |
| Annulation : réactive tout, même ce qui était inactif avant ; verrous dans le désordre (élevée, introduit) | confirmé ; à ferke, 400 fiches R ont au moins un code grossiste déjà inactif | e2e : code actif et code inactif sur R2 : après annulation, seul l'actif revient | relevé des actifs à la désactivation (V8.5.8 `str_SOURCE_ACTIFS`), seuls ceux-là réactivés, et seulement si cette mise en place a désactivé la fiche ; lignes de stock verrouillées d'abord, dans l'ordre des identifiants |
| Fichier tronqué sans le dire au-delà de 20 000 lignes (moyenne, introduit) | confirmé (`LecteurTableau.MAX_LIGNES`) | e2e : 20 003 lignes, fiche éligible après la limite : refusé avec la raison, rien créé | import refusé « Fichier trop long… Découpez-le » |
| Service produit : exception avalée après les mises à jour (moyenne, préexistant) | code préexistant, aucun cas reproduit | — | non corrigé (aucun test qui échoue) ; suspecté |
| Deux imports simultanés de la même fiche R (moyenne, introduit) | possible en théorie ; la validation verrouille le stock et compare la valeur vue, donc pas de double transfert | — | non corrigé, suspecté ; à traiter si l'import réel se fait à plusieurs |
| Dormants : vente d'un autre magasin, date de création du détail (moyenne, préexistant) | ferke et clementine n'ont qu'un magasin ; règle de date inchangée | — | non corrigé, suspecté |
| Remarques sur les tests (valorisation comparée arrondie, colonnes Excel au-delà de 8, routes MAJ habituelles face à une ligne de mise en place, lecture réelle par `LecteurTableau`) | justes ; aucun défaut prouvé | — | pistes d'amélioration des tests, notées |

**Rejeu des tests après correction** : le test d'écran passait tous les nouveaux contrôles (43 contrôles), mais deux
passages ont eu chacun un écart sur un contrôle global de la base (« rien d'autre touché ») pendant que la session
principale tenait le verrou global pour une mesure de temps : ces tests n'auraient pas dû tourner (faute de ma part,
signalée à la session principale ; sa mesure n'avait en fait pas commencé). Le test relit désormais un écart avant de
le retenir (un écart réel persiste, une lecture passagère est comptée et affichée).

**Rejeu seul, hors verrou global, après correction** (domain4, clementine, verrou de domaine posé puis levé) :
`test-reserve-mise-en-place-1312` 43/43 (0 lecture passagère) ; `test-export-produits-emplacement-1312` 8/8 ;
`test-chiffres-menus-1312` 6/6 ; non-régression `test-reserve-maj-rapide-0812` 26/26,
`test-reserve-maj-rapide-retours-1112` 52/52, `test-reserve-maj-rapides-enregistrees-1112` 51/51 ; unitaires
MajRapide*, MiseEnPlace*, Pilotage*, TableauBord*, Reserve* : 21 classes, 87 tests, 0 échec.

**Migrations** : V8.5.7 et **V8.5.8** (nouvelle, `str_SOURCE_ACTIFS`) ; aucune autre branche distante ne porte de V8.5.8.

## Point 4 : Pilotage, compteurs sur les seuls produits actifs (décision de l'utilisateur, 13/12)

Réponse de l'utilisateur : « Oui, actifs seuls ». Dans le Pilotage, ruptures, sous le seuil, sans seuil, stock négatif
et stock dormant ne comptent plus que les produits actifs (`t_famille.str_STATUT = 'enable'`), comme la valeur du stock.

**Correction (commit 5a157e3dd, puis compléments de test)**
- `PilotageSql.etatStock` : filtre sur ruptures, négatifs, sous le seuil et sans seuil ; nouvelle colonne `lignesActives`.
- `PilotageService` : pourcentage des ruptures calculé sur `lignesActives` ; listes `produitsStock` (clic sur une tuile)
  filtrées de la même façon.
- `PilotageSql.stockDormant` : produits actifs seulement.
- `PilotageSql.anomaliesReferentiel` : « En stock sans seuil » filtré. « Sans prix » et « sans rayon » ne changent pas :
  la décision ne les couvrait pas.

**Endroits où la donnée apparaît, et test de rapprochement** : `pilotage/test-chiffres-menus-1312.js`, section 3. Il
compare la base, la réponse REST et l'écran pour :
- l'onglet Stock (tuiles, sous-titres « sans seuil », « % du stock » et dormant) ;
- l'onglet Exploitation (négatifs, en stock sans seuil) ;
- les quatre listes des tuiles (même total, aucun produit désactivé) ;
- la liste des ruptures ouverte au clic.

**Jeu d'essai** :
- 5 produits désactivés : rupture, négatif, sous le seuil, sans seuil à 0, sans seuil vide (NULL) ;
- 3 produits actifs : rupture, sans seuil à 0, sans seuil NULL ;
- tous restent dormants (400 jours sans vente) ;
- le test vérifie d'abord que, sans le filtre, chaque compteur et le pourcentage changeraient (45,1 % contre 42,9 %).

**Résultats**

| Essai | Résultat |
|---|---|
| Test sur le code d'avant | 5 échecs (réponse 5091 / 375 / 1537 / 1192 contre 4809 / 261 / 1498 / 1120 en base) |
| Même test après correction | **13/13** |
| `test-pilotage-stock-qualite` | 3 échecs : le test posait l'ancienne règle (« les compteurs portent sur tout le stock ») ; attendu aligné sur la décision, **28/28** |
| `test-pilotage-coherence` | 12/12 |
| `test-pilotage-integrite` | 7/7 |
| `test-asuivre-controle-1311` | vert |
| `test-pilotage-petits-ecrans-0911` (ergonomie aux trois tailles d'écran) | 301/301 |
| Unitaires Pilotage* et TableauBord* | 12 classes, 53 tests, 0 échec |

`test-pilotage-besoins-1110-b` donne 33/35. Ses deux échecs ne viennent pas de cette modification, qui ne touche que les
compteurs de stock :
- l'un porte sur l'évolution du CA (`aDate`) ;
- l'autre sur les fonds de couleur des tuiles du tableau de bord.

| Avis de Codex (`RETOUR_CODEX_2.md`, lecture seule) | Reconfirmation | Suite |
|---|---|---|
| Filtre cohérent entre tuiles et listes, aucun oubli (tableau de bord, À suivre et Prévision filtraient déjà les actifs ; PDF et Excel reprennent les mêmes données) | Confirmé à la relecture | — |
| Le pourcentage des ruptures (nouveau dénominateur) n'est pas vérifié | Exact | Assertion ajoutée : réponse et écran = ruptures ÷ lignes actives ; 13/13 |
| Pas de seuil NULL dans le jeu | Exact | Z12 (désactivé) et Z13 (actif) ajoutés |
| Seule la liste des ruptures est ouverte par un clic, les autres par l'API | Exact, faible | Laissé : mêmes requêtes que la liste cliquée |
| PDF : le dormant reste à 12 mois quand l'écran affiche 3 mois | Préexistant, suspecté (aucun test) | Signalé comme suite, non corrigé |
| « Produits vendus en rupture » (À suivre) inclut les négatifs et les produits sans ligne de stock | Préexistant, suspecté | Signalé comme suite, non corrigé |
