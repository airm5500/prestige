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

## Point 5 : règlement carnet dépôt, montant inhabituel (demande du 13/12)

Cas réel à ferke : DEPOT PHCIE KAGBOLO, 2 250 000 F saisis le 18/11 au lieu de 160 000 à 230 000 habituels. Le
règlement n'a jamais été corrigé, et le solde du dépôt reste faux.

**Règle retenue.** Elle a été vérifiée sur un an de règlements de ferke : 5 alertes sur 845, Kagbolo et 4 règlements
SUCAF légitimes.
- Le dépôt a au moins 3 règlements : alerte au-delà de 3 fois le plus gros des 20 derniers.
- Le dépôt en a moins de 3 : alerte à partir de la moitié du solde.

**Comportement à l'écran.**
- Un avis rouge s'affiche sous le montant.
- Le bouton devient « Confirmer X F » : c'est le second clic qui envoie, sans fenêtre surgissante.
- Si le montant est modifié, l'avis disparaît et le bouton redevient « Enregistrer ».
- Si le montant change pendant le contrôle, c'est le nouveau montant qui est contrôlé.
- Si le contrôle est indisponible, rien n'est envoyé automatiquement : une confirmation est demandée.

**Où la donnée apparaît.** Écran (avis, bouton), `reglement_carnet`, `t_mvt_caisse` (dossier dans
`str_NUM_PIECE_COMPTABLE`), solde du dépôt.

**Tests.**
- *Cohérence* : `MontantReglementCarnetCoherenceTest`, 20 000 cas, graine 20261213, plus les cas de ferke.
- *Écran, bilan et ergonomie* : `carnet-depot/test-reglement-montant-inhabituel-1312.js`, **14/14**.
  - Cas A : habituel.
  - Cas B : un zéro de trop, puis corrigé.
  - Cas D : montant changé pendant le contrôle.
  - Cas E : contrôle indisponible.
  - Cas C : gros versement confirmé.
  - Bilan : 3 règlements, 3 mouvements, solde.
  - Ergonomie à 1280 × 600, 1366 × 768 et 1920 × 1080.
- *Échecs sur l'ancien code* : B échouait (1 500 000 enregistré au premier clic). Après la première version, B (bouton)
  et D/E échouaient avant la correction issue de la relecture de Codex.

## Point 6 : caution, baisse par « Ajouter » avec un montant négatif (« test donc », 13/12)

**Ce qui n'est pas confirmé.** Le signe « - » est bien accepté par le champ.

**Défaut confirmé par le test.**
- La baisse modifiait la caution et l'historique.
- Puis la caisse refusait le mouvement (règle G2 : montant > 0).
- Résultat : caution baissée sans mouvement de caisse, et un message d'erreur affiché.

**Correction.**
- Le mouvement de caisse est fait d'abord, sous forme de sortie « Retrait de caution » (montant négatif, drapeau
  interne non désérialisable).
- S'il est refusé, la caution ne bouge pas.

## Contre-vérification Codex 3 (RETOUR_CODEX_3.md) : reconfirmation, point par point

1. **Montant changé pendant le contrôle, ou contrôle en échec, qui partait sans contrôle**
   - Avis de Codex : élevée.
   - Reconfirmation : confirmé, défaut introduit.
   - Test : cas D et E, en échec avant.
   - Correction : `demanderConfirmationMontant`.
2. **`addCaution` acceptait un montant négatif**
   - Avis de Codex : élevée.
   - Reconfirmation : confirmé. Une requête directe à -2 500 baissait la caution de 8 000 à 5 500.
   - Test : en échec avant.
   - Correction : refus si le montant est inférieur ou égal à 0.
3. **`supprimerCaution` ignorait le refus de la caisse**
   - Avis de Codex : élevée.
   - Reconfirmation : confirmé, défaut préexistant. Caisse fermée : la caution était supprimée sans trace.
   - Test : en échec avant.
   - Correction : sortie de caisse d'abord ; si elle est refusée, la caution est gardée. Avec la caisse ouverte : une
     sortie de -3 000.
4. **Anti-doublon de 15 s sur `ABS(montant)`**
   - Reconfirmation : non prouvé par un test d'écran. L'effet est un refus explicite, sans donnée fausse.
   - Non corrigé (suspecté).
5. **Bouton qui garde l'ancien montant après modification**
   - Reconfirmation : confirmé (cas B, en échec).
   - Correction : `PrestigeConfirmation.rendre`.
   - Restent non prouvés, donc non corrigés : l'avis qui reste après l'expiration de la confirmation (le clic suivant
     recontrôle), et le montant avec espaces (le champ numérique ne les laisse pas passer).
6. **Nettoyage du test de caution trop large**
   - Reconfirmation : fondé.
   - Correction : limité aux montants du scénario.
7. **Ticket Z et balance avec un retrait de caution**
   - Non couverts par un test. Restent à vérifier (suspectés).

## Non-régression (domain4, clementine), rejouée seule

| Test | Résultat |
|---|---|
| `test-carnet-depot-date-creation` | 13/13 |
| `test-ecran-gestion-caisse` | 16/16 |
| `test-caution-signe-moins-1312` | 8/8 |
| `test-caution-sous-zero` | 6/6, par `ouvrirEcran` ; le menu « Cautions » est absent pour l'utilisateur e2e de clementine |
| `test-mvt-caisse-modes-1312` et `test-ticket-mvt-caisse-delai-1311` | En échec, à cause de l'environnement : dans clementine, le type « Reglements 1/3 pay. » est désactivé, la liste n'a que 2 types et le test choisit le 3e. Les fichiers concernés n'ont pas été touchés. |
| `test-facturation-carnet-depot` | En échec dans sa propre préparation ou son nettoyage : clé étrangère `vente_reglement`. Préexistant, sans lien avec ce changement. |

Unitaires : 24 classes, 100 tests, 0 échec.

## Contre-vérification Codex 4 (RETOUR_CODEX_4.md)

Les corrections tiennent : contrôle en échec, versement négatif, suppression avec caisse fermée.

Restent des points faibles ou moyens, sans écriture fausse et non prouvés par un test. Ils ne sont pas corrigés :
- une ancienne minuterie de confirmation peut fermer une confirmation trop tôt ;
- l'avis reste affiché après l'expiration de la confirmation ;
- un montant décimal ou avec espaces est transmis brut au PUT ;
- l'anti-doublon de 15 s compare la valeur absolue ;
- le ticket Z et la balance n'ont pas été vérifiés à l'écran ;
- le nettoyage du test de caution peut encore toucher une opération concurrente de même montant.
