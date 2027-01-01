# Fusion de produits

Demande du 13/12/2026, à partir d'un cas de la pharmacie ferke : le code 9994499 (SIVODERM SAV GOMMANT 230GR) est porté
par deux fiches actives, l'une créée le 29/05/2026 avec un espace devant le code (stock 3), l'autre créée le 16/11/2026
(stock 2). La base n'a pas d'index unique sur `int_CIP` : 7 fiches ont un espace devant leur code, et 8 autres codes sont
en double.

La fusion **absorbe** une fiche *source* dans une fiche *cible*. La source est désactivée, jamais supprimée. Le stock, les
lots et les codes passent sur la cible. L'historique reste sur la fiche où il a eu lieu.

## Droit, écran, API

- Droit : `P_FUSION_PRODUIT` (« Fusionner des produits »). La migration le donne au rôle du compte admin et aux rôles
  qui ont déjà le droit de désactiver un article (`ACTION_DESACTIVE_PRODUIT`).
- Menu : « Fusion de produits » dans GESTION DE STOCK (xtype `fusionproduits`), déclaré dans
  `correctifs-affichage.js`. Sur la fiche article, l'action « Fusionner avec… » ouvre le même écran, avec la ligne
  choisie comme cible.
- API : `v1/fusion-produit` (`FusionProduitRessource`, `FusionProduitService`). Aucune JSP.
  - `GET droits` ; `GET fiche/{id}` (fiche complète d'un côté) ; `GET recherche?q=`
  - `POST apercu` {cibleId, sourceId, prix?, tva?} : refus ou aperçu chiffré, sans rien écrire
  - `POST executer` (même corps) ; `POST annuler/{fusionId}`
  - `GET historique/{produitId}` : fusions où la fiche est cible ou source
- Écran : étape 1, les deux fiches côte à côte (code, nom, prix, TVA, stock par emplacement, réserve, lots, codes
  grossistes, nombre de ventes, dernière vente). Étape 2, l'aperçu chiffré. Le bouton « Fusionner » demande un second
  clic (« Confirmer la fusion »), sans fenêtre surgissante.

## Refus préalables (rien n'est écrit)

| Refus | Contrôle |
|---|---|
| Source = cible | identifiants égaux |
| Fiche déjà fusionnée | source ou cible désactivée, ou source d'une fusion active (`t_fusion_produit.etat = 'FAITE'`) |
| Inventaire en cours | ligne `t_inventaire_famille` d'un inventaire dont `str_STATUT <> 'is_Closed'`, sur l'une des deux fiches |
| Vente en attente (source) | ligne `t_preenregistrement_detail` d'une vente `is_Process` ou `pending` |
| Commande ouverte (source) | ligne `t_order_detail` d'une commande `str_STATUT <> 'is_Closed'` |
| BL non clôturé (source) | ligne `t_bon_livraison_detail` d'un BL `str_STATUT <> 'is_Closed'` (hors BL annulés `disable`) |
| Retour fournisseur en cours (source) | ligne `t_retour_fournisseur_detail` d'un retour `is_Process` |
| Ajustement en cours (source) | ligne `t_ajustement_detail` d'un ajustement `is_Process` |
| Stock négatif | une ligne `t_famille_stock` négative, sur l'une des deux fiches |
| Fiche détail ou parent de détail | `bool_DECONDITIONNE = 1` ou `bool_DECONDITIONNE_EXIST = 1` sur l'une des deux (le lien boîte/détail ne se fusionne pas) |
| Prix ou TVA différents | prix de vente, prix d'achat ou code TVA différents : l'aperçu les montre et l'exécution exige les valeurs choisies |

## Tables qui portent le produit : décision

Relevé fait dans les entités (`src/main/java/dal`) et dans la base (`information_schema`, colonnes
`lg_FAMILLE_ID`, `produit_id`, `famille`).

### Transférées

| Table | Traitement |
|---|---|
| `t_famille_stock` | Par emplacement : sortie de la quantité sur la source (stock à 0), entrée sur la cible. Deux mouvements `hmvtproduit` par emplacement non nul : `15` FUSION SORTIE (source) et `16` FUSION ENTREE (cible), même quantité, même date, même utilisateur, `pkey` = identifiant de la fusion. Ligne de stock de la cible créée si absente. |
| `t_type_stock_famille` (réserve, type 2) | La part réserve de la source s'ajoute à celle de la cible ; celle de la source passe à 0. Quantités gardées dans la trace. |
| `t_lot` | Lots de la source rattachés à la cible. Même numéro de lot déjà sur la cible : quantités additionnées sur le lot de la cible, le lot de la source passe à 0 et reste sur la source. Chaque lot est noté dans la trace. |
| `t_famille_grossiste` | Règle « code grossiste » : autre grossiste, la ligne de la source passe sur la cible ; même grossiste, la ligne de la cible reste la seule active, son code est gardé (repris de la source s'il était vide) ; la ligne de la source est désactivée. Espaces retirés des codes déplacés. |
| `t_famille.int_CIP` / `int_EAN13` | Code de la source (sans espaces) différent de celui de la cible : il devient code secondaire `int_CIP2` de la cible (si vide) et est noté dans la trace. EAN de la source repris si la cible n'en a pas. Code de la source débarrassé de ses espaces. |
| `t_famille` (prix, TVA) | Valeurs choisies par l'utilisateur appliquées à la cible. |

### Laissées telles quelles (historique)

`hmvtproduit` (mouvements passés), `t_preenregistrement_detail` (ventes), `t_bon_livraison_detail`, `t_order_detail`,
`t_retour_fournisseur_detail`, `t_ajustement_detail`, `t_inventaire_famille`, `t_famille_history`, `t_mouvement`,
`t_mouvementprice`, `t_mouvement_reserve`, `t_mouvement_snapshot`, `t_deconditionnement`, `t_etiquette`,
`t_snapshot_famillesell`, `t_snap_shop_*`, `stock_snapshot*`, `t_stock_snapshot`, `t_warehouse`, `t_warehousedetail`,
`t_retrocession_detail`, `t_retourdepotdetail`, `retour_carnet_detail`, `t_vente_ratee`, `vente_modifiee_ligne`,
`vente_suppression`, `kit_vente_ligne`, `t_promotion_history`, `t_rupture_history`, `prix_reference_journal`,
`prix_reference_vente`, `t_famille_classe_abc_histo`, `t_suggestion_ligne_retiree`, `t_anomalie_employe`,
`ligne_import_grossiste`, `t_ordonnance_client_detail`, tables `t_pharmaml_*`, `t_reception_*`,
`t_etiquette_type_journal`, `t_dci_maj_*`, `t_evaluationoffreprix`, `t_sous_seuil_report`,
`mobile_ordonnance_correction`, `extranet_nouveau_produit_agence`, `correspondance_grossiste`, `prix_grossiste`.

Ces lignes restent sur la fiche où l'opération a eu lieu. Les statistiques de la cible peuvent les inclure par la case
« Inclure les fiches fusionnées ».

### Rattachements de paramétrage laissés sur la source (désactivée)

`t_famille_zonegeo`, `t_famille_dci`, `t_famille_image`, `t_monographie_produit`, `t_promotion_product`, `kit_composant`,
`prix_reference`, `prix_reference_saisie`, `t_prevision_produit`, `t_suggestion_order_details`,
`t_suggestion_reserve_detail`, `t_famille_stockretrocession`, `t_disponibilite_produit`, `t_liste_reserve_refus`,
`t_contre_indication_levee`, `t_interaction_proposition_dci`, `t_rappel_habitude`, `t_etiquette_code`,
`maj_rapide_reserve_ligne`, `t_detail_creation_ligne`, `t_deconditionnement_operation`.

La cible garde son propre paramétrage. La source désactivée ne sort plus dans les suggestions ni dans les ventes. Une
suggestion de commande non envoyée qui porte la source est signalée dans l'aperçu (nombre de lignes), pas modifiée.

### Bloquantes

Les documents en cours listés dans « Refus préalables ».

## Traces

- `t_fusion_produit` : id, source, cible, date, utilisateur, état (`FAITE`, `ANNULEE`), prix et TVA avant / choisis,
  codes source et cible, date et utilisateur d'annulation.
- `t_fusion_produit_ligne` : une ligne par élément déplacé (`STOCK` par emplacement, `RESERVE`, `LOT`, `CODE_GROSSISTE`,
  `CODE_SECONDAIRE`, `EAN`), avec quantité ou ancienne valeur, pour l'annulation et l'affichage.
- Mention sur la source : `str_DESCRIPTION` = « Fusionnée dans <code cible> le <date> par <utilisateur> » (60
  caractères au plus), statut `disable`.
- Journal des événements : type `FUSION_PRODUIT` (fusion et annulation).
- Lecteurs : fiche cible (historique des fusions), fiche source (bandeau et lien vers la cible), suivi des mouvements
  (colonnes « Fusion + » et « Fusion − »), journal des événements, case « Inclure les fiches fusionnées » des
  statistiques de la fiche.

## Annulation

Possible seulement tant que rien n'a bougé sur la cible depuis la fusion : aucun mouvement `hmvtproduit` sur la cible
après ceux de la fusion, et stock de chaque emplacement égal à celui laissé par la fusion. Elle écrit les mouvements
inverses `17` ANNULATION FUSION ENTREE (sortie sur la cible) et `18` ANNULATION FUSION SORTIE (entrée sur la source),
rend lots, réserve, codes, prix, TVA et statut, et passe la fusion à `ANNULEE`.

## Suivi des mouvements

`stock initial + entrées − sorties = stock actuel` reste juste sur chaque fiche : la sortie de la source et l'entrée de la
cible sont des mouvements ordinaires de `hmvtproduit`, quantité positive, `qteDebut` et `qteFinale` renseignés. Les
écrans de suivi lisent les types 15 à 18 dans deux colonnes « Fusion + » (16, 18) et « Fusion − » (15, 17).

## Suivi jour par jour : lecture par emplacement

Le stock initial et le stock final du jour du suivi des mouvements sont lus sur l'emplacement affiché (ils l'étaient
tous emplacements confondus : défaut préexistant, révélé par un dépôt, prouvé par `test-fusion-produits-1312`).

## Cas réel de ferke

`test-fusion-cas-ferke-1312` lit ferke (SELECT seulement) et reproduit sur la base d'essai les deux fiches du code
9994499 : fiche du 16/11 gardée, fiche du 29/05 absorbée. Résultat : 5 en stock sur la fiche gardée, prix 1020 / 689,
fiche absorbée désactivée avec son code nettoyé, 4 lots rattachés, annulation complète.

## Compte rendu (13/12)

- **Où la donnée apparaît, et rapprochement** : stock par emplacement, réserve, lots, codes, prix ; présents sur
  l'écran de fusion (côte à côte, aperçu, historique), la fiche article (historique, bandeau, ventes par mois), le suivi
  des mouvements (Fusion + / Fusion −), le journal et la base. Comparés par `test-fusion-produits-1312` (53/53) et
  `test-fusion-cas-ferke-1312` (18/18).
- **Calculs, et cohérence** : transfert (source → 0, cible + quantité), lots, règle des codes, mention, ventes
  additionnées. Vérifiés par `FusionPlanCoherenceTest` (8 000 cas, graine fixe) et `VentesFusionneesCoherenceTest`.
- **Traces, et bilan** : 2 mouvements par emplacement (15 et 16), 1 fusion, 2 lignes de journal, rien d'autre ; à
  l'annulation, mouvements 17 et 18 et retour exact. Vérifiés par `test-fusion-produits-1312`.
- **Cas variés** : deux emplacements, réserve, lots additionnés ou rattachés, deux grossistes, codes avec espaces,
  prix différents, refus (inventaire, stock négatif, commande, même fiche, kit, fiche déjà fusionnée), annulation
  refusée puis acceptée, sans droit, fusion en chaîne, UG, lots de péremption différente, cas réel de ferke.
- Suite unitaire complète : 3 442 tests, 0 échec.

### Retour de Codex (`codex-fusion-produits-1312/RETOUR_CODEX.md`)

| Point | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 2 UG | laissées sur la source | confirmé, introduit | `test-fusion-codex-1312` échoue | UG transférées et rendues |
| 3 lots | péremption écrasée | confirmé, introduit | idem | numéro + péremption |
| 4 annulation | écrase les saisies postérieures | confirmé, introduit | idem | annulation refusée |
| 5 codes | ordre de restitution | confirmé, introduit | idem | valeur d'avant la fusion |
| 8 kit | composant perdu | confirmé, introduit | idem | refus |
| 13 ventes | un seul niveau | confirmé, introduit | idem | parcours en chaîne |
| 9 suivi complet | colonnes 15 à 18 absentes | probable à la lecture, pas encore prouvé | à écrire | en attente |
| 10 réserve à une date | fusion absente de `t_mouvement_reserve` | probable à la lecture, pas encore prouvé | à écrire | en attente |
| 6 panier concurrent | course possible | suspecté (concurrence) | non prouvé | aucune |
| 7 ordre des verrous réserve | interblocage possible | suspecté | non prouvé | aucune |
| 11 tri à la seconde | préexistant | suspecté | non prouvé | aucune |
| 12 rupture au tableau de bord | préexistant (filtre de statut) | suspecté | non prouvé | aucune |
| 14 droits | conformes | — | `test-fusion-produits-1312` étape 8 | — |

Au passage : l'historique des fusions gardait une sélection périmée après rechargement (bouton d'annulation resté
grisé), prouvé par `test-fusion-codex-1312` et corrigé.

### Points 9 et 10 (second passage)

- **Point 9** corrigé : colonnes Fusion + / Fusion − dans la grille du suivi complet, le détail jour par jour (et le
  calcul du stock de fin au survol), l'Excel, le PDF de la liste et la fiche PDF.
- **Point 10** corrigé : la réserve transférée par une fusion ou son annulation est tracée dans `t_mouvement_reserve`
  (ajustement d'origine `FUSION`) ; l'écran des réserves refuse de l'annuler seule.
- Test : `test-fusion-suivi-complet-1312`, 7/17 sur l'ancien code, 23/23 après, ergonomie comprise à 1280 × 600,
  1366 × 768 et 1920 × 1080. Non-régression : `test-fusion-produits-1312` 53/53, `test-fusion-codex-1312` 18/18,
  cas de ferke 18/18. Suite unitaire : 3 442 tests, 0 échec.
- Les en-têtes déjà présents du détail jour par jour (« STOCK RAYON », « AJUSTÉE »…) sont coupés à toutes les tailles :
  défaut préexistant, constaté sur l'ancien code, non corrigé ici.

Retour de Codex (`codex-fusion-produits-1312/RETOUR_CODEX_2.md`) :

| Point | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 tri à la seconde | ambigu, préexistant | suspecté, préexistant | non prouvé | aucune |
| 2 statuts Annulé / Annulation | mouvements de fusion classés « Normal » | probable, gravité faible (affichage) | non prouvé | aucune |
| 3 fusions antérieures au commit | trou d'historique | écarté : la fonction n'a jamais été livrée, aucune fusion n'existe avant ce commit | — | aucune |
| 4 point 9 | valeurs et alignement cohérents | confirmé | `test-fusion-suivi-complet-1312` | — |
| 5 point 10 | aucun chemin indu | confirmé | idem | — |

## Remise a jour sur la version du 30/12 (rattrapage d'UG), branche PRES-/fusion-article-3112

- Types de mouvement de la fusion : 16 FUSION SORTIE, 17 FUSION ENTREE, 18 ANNULATION FUSION ENTREE, 19 ANNULATION
  FUSION SORTIE (le 15 est « UG RATTRAPEE »). Migration V9.2.4 (ex-V8.6.1), avec reprise des bases d'essai de la
  premiere version (mouvements decales, 15 rendu a UG RATTRAPEE).
- Tables liees au produit depuis le 13/12 :

| Table | Decision |
|---|---|
| t_ug_rattrapage | refus si un rattrapage non annule porte la fiche a absorber ; apres fusion, rattrapage sur un ancien BL de la fiche absorbee refuse ; cote fiche gardee : rien (la fusion ne change pas le prix moyen) |
| t_bl_non_facture, t_bl_non_facture_operation | refus si des boites entrees (quantite_entree) attendent facture ou reprise ; apres fusion, annulation d'une facture de la fiche absorbee refusee |
| maj_rapide_reserve_ligne | refus si une ligne a valider porte la fiche (produit ou fiche source) |
| t_suggestion_reserve(_detail) | refus si une ligne PROPOSEE, MODIFIEE ou ECHEC d'une suggestion a traiter ou en cours porte la fiche |
| t_retour_fournisseur_detail (reserve) | deja couvert : retour en cours refuse |
| t_tache_interne, t_prix_vente_non_reporte, t_desactivation_invendus_produit, t_constat_livraison_ligne, t_reception_reservation, t_reception_explication, t_bl_tva_controle, t_historique_externe, ligne_import_grossiste, t_suggestion_reserve_tentative | historique : reste a la fiche absorbee |

- Test : `test-fusion-tables-3112` (13/20 sur l'ancien code ; avec les cas du retour de Codex 4 : 22/28 avant
  correction, 28/28 apres). Non-regression : fusion 53/53, 18/18, 23/23, 15/15, ferke 18/18 ; rattrapage d'UG 67/67 et
  20/20 ; livre non facture (annulation) 23/23 ; reserve 26/26 et 27/27 ; unitaires 25/25.

### Retour de Codex 4 et reconfirmation

| Point | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1 rattrapage sur fiche absorbee | confirme | introduit par la fusion : `rattraperLigne` ne regarde pas la fiche ; 2 boites recreees sur la fiche absorbee | cas 9 (echoue avant) | refus si fiche absorbee (`FusionProduitService.ficheAbsorbee`) |
| 2 faux refus livre non facture | confirme | le reste se compte sur `quantite_entree` (`LivreNonFactureService.attente`) | cas 7 | condition sur `quantite_entree` |
| 3 faux refus suggestion | confirme | lignes terminees comptees | cas 8 | etat de la ligne PROPOSEE, MODIFIEE, ECHEC |
| 4 facture annulee apres absorption | confirme | annulation acceptee, quantites rouvertes sur la fiche absorbee | cas 10 | annulation refusee |
| 5 meme seconde dans le rejeu | suspecte | non prouve | aucun | aucune |
| 6, 8, 9, 10 | ecartes | d'accord | - | - |
| 7 migration interrompue | confirme par Codex | ecarte : les UPDATE suivent la derniere instruction DDL et Flyway les joue dans une transaction ; une interruption les annule ensemble | aucun | aucune |
| 11 tables d'historique | suspecte | non prouve | aucun | aucune |
| 12 couverture | confirme | cas 7 a 10 ajoutes | - | - |
| 13 tests non rejoues par Codex | limite | rejoues ici | - | - |

## Retour de Codex 5 (lot fusion du 31/12, PRES-/lot-fusion-3112)

Test `stock/test-fusion-codex5-3112.js` (marque ZZE2E-FC5, providence / domain7) : 10/24 sur l'ancien code (56f8b3998),
24/24 après correction (246f92727) ; avec le cas ajouté après Codex 6 : 24/25 avant, 25/25 après (31e4e671a).

| Point | Avis de Codex 5 | Reconfirmation | Test (avant → après) | Correction |
|---|---|---|---|---|
| 6 | Confirmé : annulation complète d'un ancien BL d'une fiche absorbée | Reproduit : la fiche absorbée passe à −10, BL supprimé | Cas A : 4 échecs → 0 | Refus avant toute écriture (`blAvecFicheAbsorbee`), bouton grisé dans l'état de contrôle avec le CIP. Le retour partiel était déjà refusé (stock 0) : pas de changement |
| 9 | Confirmé : clôture v2 qui repose le stock final saisi | Reproduit, sans fusion (+2 sur 10 vendu à 7 : 12 au lieu de 9 ; −8 sur 5 : 2 au lieu d'un refus) et avec fusion (12 au lieu de 17) | Cas B : 4 → 0 | v2 suit la règle de v1 : stock courant + quantité, ligne négative refusée et nommée ; même format de réponse |
| 18 | Confirmé sous condition : index unique sur `pkey` (capitale) | Reproduit sur providence avec l'index posé le temps du test : « La fusion n'a pas pu être enregistrée » | Cas C : 3 → 0 | `pkey` = fusion-type-emplacement ; l'annulation lit aussi l'ancien format |
| 14 | Confirmé : emplacement non exigé côté serveur | Reproduit avec un compte déplacé dans un dépôt d'essai : aperçu, fusion et annulation acceptés | Cas D : 4 → 0 | Refus explicite « depuis l'officine » sur les trois appels |
| 12 | Suspecté | Prouvé en base (deux sessions, REPEATABLE-READ, ordre du rattrapage d'UG : lecture ordinaire, attente du verrou de la fiche, recherche de la fusion) : fusion validée pendant l'attente non vue (0), vue en lecture verrouillante (1). Pas de test d'écran (concurrence) | essai en base | `ficheAbsorbee` en LOCK IN SHARE MODE |
| 7 | Suspecté | Non prouvé : ce poste est en mode de réapprovisionnement « semois » et sa gestion est inactive, le recalcul ne passe pas par `StockReapproServiceImpl`. Même schéma lu dans `SemoisService` (ventes jointes à une fiche active) | — | Aucune |

### Relectures de Codex 6 et 7 (`CONSIGNES_CODEX_6.md`, `CONSIGNES_CODEX_7.md`)

Avis favorable sur les cinq corrections. Points nouveaux :

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| Ajustement de la réserve (saisi en v1) clôturé par v2 | Confirmé, préexistant | Reproduit : rayon 10 → 5, réserve intacte | v2 refuse la zone RESERVE (code ZONE), rien n'est écrit ; cas B du test |
| Interblocage annulation de fusion / rattrapage d'UG ou annulation de facture | Suspecté, introduit par la lecture verrouillante | Reproduit en base (deux sessions) : erreur 1213 sur l'annulation | Annulation : fiches verrouillées avant la fusion, identifiants lus dans une transaction à part ; essai en base rejoué sans interblocage ; tests d'annulation au vert |
| Fusion concurrente pendant l'annulation complète d'un BL | Suspecté | Non prouvé | Aucune |
| Vente validée pendant l'attente du verrou du stock à l'annulation d'une fusion (lecture ordinaire de la fiche avant le verrou des stocks) | Suspecté (Codex 7) | Ordre déjà présent avant ce lot ; non prouvé | Aucune |
| Stock introuvable à la clôture v2 (exception, clôture annulée) | Confirmé par lecture, préexistant | Non rejoué | Aucune |
| Plusieurs fiches absorbées sur un BL, fusion annulée, produit jamais fusionné, double clôture | Écartés | — | — |

Points non traités : 7 (réapprovisionnement, voir plus haut), 11 (entrée en stock suspendue pendant une annulation :
pas rejouable simplement), 13, 15, 17 et 19 (écartés par la session principale).

Non-régression sur le WAR corrigé (domain7 / providence) : fusion 53/53, 18/18, 23/23, 15/15, 18/18, 28/28 ; rattrapage
d'UG 67/67 ; livré non facturé, annulation 23/23 ; annulation de BL avec retour 35/35 ; état de contrôle 14/14 ;
ajustements 9/9 et 12/12 ; droits serveur 26/26. `achats/test-annulation-bl-ressaisie` : 32/33 sur le nouveau WAR comme
sur l'ancien (attente de l'écran « Suivi mouvement article »), préexistant.

## Relecture du lot entier (RETOUR_CODEX_2 du lot fusion, 31/12)

| Point | Reconfirmation | Test (ancien code 0101323cc → corrigé) | Correction |
|---|---|---|---|
| 1. État de contrôle par grossiste (`EtatControleAchatService.lister`) | Reproduit : `RETURN_FULL_BL` vrai pour un BL portant une fiche absorbée | `test-fusion-codex5-3112` : 2 échecs → 0 (même motif à l'écran et au serveur) | Même refus que l'état de contrôle ; champ `refusAnnulation` dans la réponse |
| 2. Fusion validée pendant une annulation complète de BL | Reproduit (session externe qui tient le stock de C) : fusion et annulation réussissent toutes les deux, BL supprimé, stock 19 au lieu de 5 (A 0, B 15, C 4) | `test-fusion-annulation-bl-concurrente-3112` : 4/6 → 7/7 (avec la condition « l'annulation attend un verrou ») | Fiches du BL verrouillées (triées), puis fusion cherchée en lecture verrouillante, avant toute écriture ; ordre BL, lignes, fiches, fusion, stocks |
| 3. Clôture v2 dont toutes les lignes sont refusées | Reproduit : succès annoncé, ajustement clôturé | `test-fusion-codex5-3112` : 1 échec → 0 ; refus partiel inchangé (cas ajouté) | Échec (code REFUS, liste dans msg), ajustement laissé ouvert, aucune notification ; v1 inchangé |

Relecture Codex 8 (`CONSIGNES_CODEX_8.md`) : trois corrections confirmées. Défauts du test concurrent corrigés (nettoyage
qui retirait l'index de l'autre test, attente du verrou non prouvée, `code` non vérifié). Suspecté, non prouvé, non
corrigé : lecture périmée du stock de la fiche gardée quand une fusion lui ajoute des boîtes pendant l'annulation d'un de
ses BL (Codex attend un conflit de version, donc un échec sans dégât) ; même question pour une vente concurrente.
Non-régression sur le WAR corrigé : fusion 53/53, 18/18, 15/15, 18/18, 23/23, 28/28 ; annulation de BL avec retour 35/35 ;
états de contrôle 14/14 et 31/31 ; ajustements 9/9 et 12/12 ; rattrapage d'UG 67/67.
