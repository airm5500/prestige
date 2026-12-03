# Ticket monnaie : analyse du code existant et faisabilité (02/12/2026)

Source : cahier des charges « Ticket monnaie », version consolidée du 01/12/2026.

Base analysée : `origin/integration/recette-2026-10-29`, tête `b3e3fcfc5`, branche `PRES-/ticket-monnaie`.

**Analyse seulement : aucun code n'est écrit.** Les numéros de ligne renvoient à `src/main/java` (Java) ou à
`src/main/webapp/general/app` (écran).

> **Décision de l'utilisateur (02/12) : espèces seules.**
> - **Création.** Le ticket monnaie ne concerne que les ventes réglées **exclusivement en espèces** :
>   - vente au comptant en mode Espèces, sans second mode ;
>   - vente assurance dont la part client est payée uniquement en espèces (y compris la vente comptant liée).
>
>   Jamais de ticket sur une vente mixte (espèces + mobile), ni sur un chèque, une carte, un virement ou un différé.
> - **Utilisation en règlement** (décision du 02/12 : « espèces ou un autre mode, si aucune régression attendue » ; confirmée le 03/12 après
>   exposé du risque sur les modes carte, chèque, virement et mobile) :
>   - autorisé : ticket seul ; ticket + espèces ; ticket + **un** autre mode (mobile money, carte, chèque, virement),
>     ce second mode valant alors net − ticket ;
>   - exclu, parce qu'une régression serait à craindre :
>     - **trois modes** (ticket + espèces + mobile) : `vente_reglement` refuse plus de deux lignes, et lever cette limite
>       toucherait toutes les ventes et tous les lecteurs ;
>     - **différé** : dette de sens inverse, qui fausserait l'encours et les relevés du client ;
>     - **devise** (mode 5), déjà écartée des listes de second mode ;
>     - **paiement mobile déjà enregistré** pour la vente (table `paiement_mobile`, payé depuis l'application) : son
>       montant est fixé chez l'opérateur, et `ClotureComptoir.refus` (contrôle de clôture au comptoir) le compare aux
>       règlements ; le bouton « Utiliser » est alors grisé.
>   - Points sous surveillance de non-régression : les modes 2, 3 et 6 forcent aujourd'hui le reçu au net (VenteCtr
>     l.2745) et le mobile fige son montant au net (`handleMobileMoney`). Avec un ticket, ils doivent valoir net −
>     ticket, **uniquement quand une ligne ticket est présente** ; sans ticket, le code reste inchangé, prouvé par les
>     tests de non-régression des modes (`lot4/test-recap-caisse-modes.js`, tests de paiement mobile).
> - Conséquences : C10 et D12 disparaissent, C11 est remplacé par cette règle, D13 est tranché (assurance incluse,
>   part espèces seulement). Le serveur **refuse** tout ticket demandé hors de ce cadre, même par appel direct.

---

## 1. Résumé

- **Faisable sans régression**, à une condition : la monnaie conservée doit entrer dans la caisse **par un mouvement
  distinct**, et non en gonflant le payé de la vente.
  - Aujourd'hui, la vente n'enregistre que le payé, c'est-à-dire reçu moins rendu (§2.2).
  - Si l'on y ajoutait la monnaie conservée, le CA, la recette (`t_recettes`) et le Z seraient faussés d'un coup.
- **Aucun mécanisme existant ne fait déjà ce travail.** Le différé est une dette du client envers l'officine, donc de
  sens inverse. L'« avoir » de vente désigne des produits non servis. La caution appartient au tiers payant.
  - Le modèle le plus proche est le **paiement en points fidélité** : un solde client, utilisé comme mode de règlement,
    débité dans la transaction de clôture.
  - Pour le remboursement hors vente, le modèle le plus proche est le **règlement fournisseur en espèces** : une
    sortie de caisse par `createMvt`, liée à l'opération.
- **Fluidité** : la vente ordinaire ne change pas.
  - Aucune requête n'est ajoutée à l'ajout de ligne, ni à la clôture sans ticket.
  - Le solde du client peut revenir dans la réponse de la requête qui associe déjà le client (`vente/update/client`).
- **Risque principal** : les **six lecteurs** des espèces et des modes de règlement. Ils ne calculent pas les espèces
  de la même façon, et chacun doit connaître les deux nouveaux mouvements et le nouveau mode (§3).
- **Deux règles du cahier contredisent le code actuel** et doivent être tranchées avant le lot Z (§4) :
  - le Z serait « par session » : aujourd'hui, c'est une fenêtre date-heure libre ;
  - le Z serait « figé » : aujourd'hui, il est recalculé à chaque fois.
- Le découpage proposé compte **10 lots** (0 à 7, plus 3b et 5b), du modèle aux annulations (§6). Le lot 0 prépare les tests de garde.

---

## 2. Ce qui existe aujourd'hui

### 2.1 Écran de vente (`controller/VenteCtr.js`, `view/vente/VenteVNO.js`)

- Champs de la zone de règlement :
  - `montantRecu` (« MONTANT RECU », VenteVNO l.1277) ;
  - `montantRemis` (« MONNAIE: », l.1343) ;
  - `dernierMonnaie` (l.1365) ;
  - `btnCloture` « TERMINER LA VENTE » (l.1386) ;
  - `btnClientComptant` « ASSOCIER UN CLIENT » (l.1206).
- Calcul de la monnaie : `montantRecuHandler`, VenteCtr l.3348-3363, `monnaie = reçu − net` si positif.
  - Un seuil d'alerte existe : `maxChangeAllowed: 9500` (l.76, contrôles l.3260 et l.7588).
- Clôture comptant : `onbtncloturerVnoComptant` (l.2614), qui appelle `closeVenteVno` (l.2800) et envoie
  `POST vente/cloturer/vno` (l.2842).
  - Calcul : `montantRemis = max(0, reçu − net)`, puis `montantPaye = reçu − montantRemis` (l.2749-2751).
  - Pour les modes 2, 3 et 6, le reçu est forcé au net (l.2745).
- Clôture assurance : `onbtncloturerAssurance` (l.7666) envoie `vente/cloturer/assurance`.
- Réponse perdue : `apresEchecCloture` (l.7407) interroge `GET vente/statut/{id}` avant de réessayer. C'est déjà le
  comportement demandé au §14 du cahier.
- Choix du client : `updateClientStandard`, l.3930, appelle `POST vente/update/client` (l.3968).
- Second mode de règlement : fenêtre `ReglementGrid`, alimentée par `type-reglements/list/sans-espece`.
  - `buildModeReglements` (l.10041) n'envoie jamais plus de deux lignes.

### 2.2 Clôture côté serveur (`rest/service/impl/SalesServiceImpl.java`)

- `updateVenteClotureComptant` (l.3746-3949) s'exécute dans une seule transaction JTA. `annulerClotureIncomplete`
  annule tout en cas d'erreur.
- Garde contre la double clôture :
  - `SELECT … FOR UPDATE` sur la vente ;
  - `is_Closed` déjà posé et même caissier : succès rendu sans rien rejouer ;
  - index unique sur `mvttransaction.pkey`.
- Écritures :

  | Table | Contenu |
  |---|---|
  | `t_recettes` | `int_AMOUNT = montantPaye` |
  | `mvttransaction` | `montantVerse` = reçu ; `montantPaye` = reçu − rendu ; `montantRegle` = min(net, reçu), l.215-262 |
  | `vente_reglement` | `montant` = payé, `montant_attentu`, `montant_verse` ; deux lignes au plus, sinon exception |

- **La monnaie rendue n'est stockée nulle part.**
  - `montantRemis` n'est utilisé que par l'afficheur client (l.3925).
  - On la retrouve par `montantVerse − montantPaye`, en particulier à la **réimpression** du ticket
    (`GenerateTicketServiceImpl` l.1611-1615, `TicketDTO.montantRendu`).
- **La clôture n'écrit pas dans `t_mvt_caisse`.**
- Contrôle des montants (VC-14 de `MECANISMES_CODE_VENTE_COMPTANT.md`) : le net, le payé et les règlements envoyés
  par le poste sont repris tels quels, avec seulement un contrôle « absent ou négatif ».

### 2.3 Les espèces attendues : trois calculs différents

| Lecteur | Source des espèces d'une vente | Mouvements hors vente |
|---|---|---|
| Clôture de caisse / billetage (`BilletageServiceImpl` `SOLDE_SQL`, `SOLDE_SQL_OTHERS` l.79-81) | `SUM(vente_reglement.montant)` du mode 1, ventes du caissier depuis l'ouverture | `SUM(t_mvt_caisse.int_AMOUNT)` de mode espèces, **tous types sauf 1** |
| Ticket Z (`GenerateTicketServiceImpl` l.3228-3245, 3530) | `mvttransaction.montantRegle`, ou `vente_reglement` si plusieurs règlements | `mvttransaction` ENTREE / SORTIE, **seulement si Type = « ALL »** |
| Balance vente caisse (`BalanceServiceImpl` l.946-967, 1824-1874) | `vente_reglement.montant_attentu` par mode | `switch` sur les types 1, 2, 3, 4, 5 ; **tout autre type est ignoré** (`default: break`) |

À ces trois calculs s'ajoutent d'autres lecteurs :
- gestion de caisse : `findAllMvtCaisse` (l.580-612), avec une liste fermée des types 1, 5, 4, 3, 2 et 10 ;
- récapitulatif recette (`StatCaisseRecetteServiceImpl`) ;
- journal de caisse (`TypesJournalCaisse`, filtre par libellé) ;
- récapitulatif des modes (`lot4/test-recap-caisse-modes.js`).

**Conséquence.** Le cahier met en garde contre ce point (§11, encadré « ATTENTION »). Le code actuel compte les
espèces **réellement conservées pour la vente**, c'est-à-dire le payé, et non le versé. Il **ne voit donc pas** la
monnaie gardée pour un ticket :
- il faut l'ajouter par un mouvement ;
- et ce mouvement doit être lu partout, une seule fois.

### 2.4 Mouvements de caisse hors vente

- `CaisseServiceImpl.createMvt` (l.782-882) :
  - caisse ouverte obligatoire ;
  - verrou `PESSIMISTIC_WRITE` sur le résumé de caisse ;
  - refus d'un doublon dans les 15 s ;
  - écritures : `t_mvt_caisse`, `t_reglement` et `mvttransaction` ENTREE ou SORTIE (`pkey` = identifiant du mouvement).
- Le règlement fournisseur en espèces (`ReglementFournisseurServiceImpl` l.434-455, 494-503, 632-635) réutilise ce
  mécanisme :
  - il garde `mvt_caisse_id` ;
  - il annule par une entrée inverse ;
  - test : `achats/test-reglements-fournisseurs-1911.js`.
- **Types de mouvement de caisse : table `t_type_mvt_caisse` lue sur la base `capitale`** (lecture seule, 02/12 ;
  données du 03/01/2024 au 02/12/2026). `laborex_v1_db` donne exactement la même table.
  Les types 1 à 9 ne sont insérés par aucune migration du dépôt ; ils viennent du schéma d'origine.

  | Id | Libellé | Statut | Code comptable | Catégorie |
  |---|---|---|---|---|
  | 1 | Fonds de caisse | enable | 10800000000 | 2 (sortie) |
  | 2 | Reglements differes | enable | 41800000000 | 1 (entrée) |
  | 3 | Reglements 1/3 pay. | enable | 46700000000 | 1 |
  | 4 | Sorties de caisse | enable | 52000000000 | 2 |
  | 5 | Entrees de caisse | enable | 52100000000 | 1 |
  | 6 | Acomptes | enable | 58000000000 | 2 |
  | 7 | Avoirs clients | enable | 60010000000 | 2 |
  | 8 | ventes ordonnancees | enable | 70710000000 | 0 (vente) |
  | 9 | ventes N.O. | enable | 70720000000 | 0 |
  | 10 | Versement caution | hidden | (vide) | 1 |

  - Les types **6 « Acomptes » et 7 « Avoirs clients »** existent en base, mais aucun code ne les utilise et aucun
    mouvement ne les porte. **Ne pas les réutiliser** pour le ticket monnaie : leur sens comptable n'est pas établi, et
    « Avoirs clients » prêterait à confusion (§2.5).
  - **Identifiants libres : 11 et 12.** Les identifiants sont des chaînes ; il n'y en a aucune non numérique.
  - Usage réel sur `capitale` (3 ans) :
    - `t_mvt_caisse` ne contient que des fonds de caisse (type 1 : 3 026, dont 2 non nuls) et des règlements tiers
      payant (type 3 : 1 370) ;
    - **aucune entrée ni sortie manuelle (types 4 et 5), aucun règlement de différé (type 2)** ;
    - même constat dans `mvttransaction`.
  - Conséquence : les chemins de lecture des entrées et sorties dans le Z, la balance et la gestion de caisse ne sont
    **jamais exercés par cette officine**. Le lot 0 doit les caractériser par des mouvements de test, pas seulement par
    les données existantes.
- **Modes de règlement (`t_type_reglement`, `t_mode_reglement`) lus sur `capitale`** : types 1 à 10, 19 (Djamo),
  20 (Points fidélité, désactivé), 70 et 80 (désactivés) ; les modes ont d'autres numéros (Wave : type 10, mode 11).
  Identifiant libre proposé pour « Ticket monnaie » : **21**, en type et en mode. Aucun paramètre `t_parameters` ne
  contient déjà « MONNAIE ».

### 2.4 bis Volumes réels sur `capitale` (ventes depuis le 01/01/2024, lecture seule, agrégats seulement)

| Constat | Valeur | Conséquence pour le ticket monnaie |
|---|---|---|
| Ventes comptant | 418 706 | — |
| dont avec monnaie rendue (versé > payé) | 309 826 (74 %) | Le volet « Monnaie manquante… » concerne potentiellement 3 ventes sur 4 : le parcours ordinaire ne doit rien perdre en vitesse |
| Monnaie rendue : jusqu'à 1 000 F | 130 700 | Cas typique des tickets monnaie |
| Monnaie rendue : 1 001 à 5 000 F | 147 687 | |
| Monnaie rendue : plus de 5 000 F | 71 419 | |
| Monnaie au-dessus du seuil d'alerte de 9 500 F | 1 032 | |
| Monnaie au-dessus de 100 000 F | 385 | **Erreurs de frappe du montant reçu** |
| Monnaie au-dessus de 1 000 000 F | 362 | Maximum : 2 008 005 347 F |
| Ventes à deux règlements | 30 536 (6 %) | Espèces + Wave : 26 504 ; espèces + Orange : 3 600. **Exclues du ticket monnaie** (décision du 02/12) |
| dont espèces avec monnaie | 162 | Pas de ticket possible : la monnaie se rend comme aujourd'hui |
| Ventes payées en points fidélité (mode 20) | 0 | Le précédent technique (D11) n'a **jamais servi en officine** : ses tests (`test-paiement-points.js`) sont la seule preuve |
| Différés (`t_preenregistrement_compte_client`) | 0 | Le différé n'est pas utilisé par cette officine |

**Fait nouveau, important.** Aujourd'hui, un montant reçu tapé de travers (code-barres scanné dans le champ, zéros en
trop) est sans conséquence, car la monnaie n'est stockée nulle part. **Avec le ticket monnaie, la même erreur créerait
une dette de plusieurs millions**, par exemple avec « Tout conserver en ticket ». Il faut donc :
- un **plafond serveur obligatoire** du ticket créé sans approbation (D2 n'est plus facultatif) ;
- un refus du montant reçu manifestement aberrant sur le chemin avec ticket (par exemple, au-delà du net + la plus
  grosse coupure, valeur à fixer) ;
- un test de cohérence et un test d'écran sur ces cas (lot 3).

### 2.5 Mécanismes à ne pas confondre

| Mécanisme | Sens de la dette | Tables | Rapport avec le ticket monnaie |
|---|---|---|---|
| Différé (mode 4) | le client doit à l'officine | `t_preenregistrement_compte_client`, règlement par `reglerDiffereV2` (mouvement de type 2) | **Inverse.** Ne pas le réutiliser : il sert à l'encours client, aux relevés et aux plafonds |
| « Avoir » de vente | produits non servis, à livrer | `b_IS_AVOIR`, `int_AVOIR` | Aucun : ce n'est pas une somme due |
| Caution | prépayé du tiers payant | `caution`, `caution_historique`, mouvement de type 10 | Aucun : appartient à un organisme |
| Points fidélité (mode 20) | l'officine doit des points au client | `t_fidelite_mouvement`, `FideliteService.payerVente` | **Modèle technique** pour l'utilisation en vente : solde, débit dans la transaction de clôture, refus qui annule la clôture |
| `t_cash_transaction.int_AMOUNT_REMIS` | ancien modèle | `TCashTransaction` | Ne pas réactiver |

Il n'existe ni avoir de retour client monétaire, ni porte-monnaie, ni colonne « monnaie rendue ».

### 2.6 Impression, menus, droits, paramètres

- **Tickets.** Ils sont dessinés en Java2D (`RenduTicket`, `TicketDocument`) et les modèles sont paramétrables
  (`ModeleTicket`).
  - Pour ajouter une ligne au récapitulatif : chaîne `"Libellé;valeur;unité;gras"`, reprise par
    `ConversionTicket.sousTotaux`.
  - La réimpression existe. **Aucune mention « DUPLICATA » n'existe.**
- **Menus.**
  - En base : `t_privilege`, `t_role_privelege` et `t_sous_menu` par migration (exemple
    `V7.6.41.1511__menu_caisse_ouverture_cloture.sql`).
  - À l'écran : xtype déclaré dans `correctifs-affichage.js` (`ECRANS_COLLES` l.929-1039).
- **Droits.** `rest/Droits.refus(request, libellé, "P_…")` répond 401 ou 403.
  - `caisse/addmvtCaisse` ne vérifie aucun privilège.
- **Paramètres.** `t_parameters`, lus par `em.find(TParameters.class, key)` ou `ParametreServiceImpl`.
  - Attention : `isEnable(key)` répond **vrai en cas d'erreur**. Le cahier exige « absent ou invalide = interdit »
    (§3), donc ce paramètre ne doit pas être lu par `isEnable`.
- **Flyway.** La dernière migration est `V8.0.1`. La suivante sera `V8.0.2`.

---

## 3. Avis sur la faisabilité

### 3.1 Sans régression : les points d'intégration risqués

**R1. Espèces de la caisse (risque élevé).**
- Exemple du cahier : vente 7 650, reçu 10 000, remis 1 000.
  - La vente enregistre payé 7 650 et versé 10 000.
  - Il faut une **entrée de caisse « Monnaie conservée (ticket monnaie) » de 1 350**, en mode espèces, dans la même
    transaction que la clôture.
- Ce mouvement :
  - est compté automatiquement par le billetage (`SOLDE_SQL_OTHERS`, tous types sauf 1) ;
  - n'apparaît au Z qu'en mode « ALL », et mélangé aux entrées ordinaires ;
  - est **ignoré** par la balance (`default`) ;
  - est absent de la gestion de caisse (liste fermée de types).
- Chaque lecteur doit donc recevoir une rubrique séparée. Ces modifications sont faites **avant** la première
  écriture : lecteurs au lot 2, création au lot 3. Elles sont protégées par des tests de garde qui figent les chiffres actuels (lot 0).
- Même chose, en sens inverse, pour la **sortie « Remboursement ticket monnaie »**.

**R2. CA et recette.**
- Le CA de la balance vient des lignes de vente : il ne bouge pas, ni à la création, ni au remboursement.
- Pour une vente réglée en partie par ticket (lot 6), le CA reste 5 000. La question est la **recette**
  (`t_recettes = montantPaye`) : vaut-elle 5 000 ou 3 650 ?
- **Précédent relu : les points fidélité.** Le mode 20 passe par le « second mode » de l'écran.
  - `onbtncloturerVnoComptant` ajoute le second mode au reçu (`montantRecu += montantExtra`, VenteCtr l.2680). Le
    payé vaut donc reçu + points − rendu, c'est-à-dire **le net entier**.
  - Conséquence : `t_recettes` et `mvttransaction.montantPaye` valent **5 000**, comme le CA.
  - `buildModeReglements` (l.10041-10080) écrit deux lignes `vente_reglement` : points au montant utilisé, espèces à
    `min(reçu, net − points)`, avec le versé réel dans `montant_verse`.
  - Le billetage ne compte que la ligne espèces (mode 1) : **3 650**. La balance range le mode 20 dans sa colonne
    `montantPointsFidelite`. Le récapitulatif recette a une colonne « Pts fidélité » (test
    `retours/test-paiement-points.js`).
- **Proposition (D11)** : suivre exactement ce précédent. Recette 5 000, ticket 1 350 dans une colonne « Ticket
  monnaie » de la balance et du récapitulatif recette, espèces 3 650. Le ticket utilise donc l'emplacement du second
  mode, ce qui convient à la décision du 02/12 : ticket + espèces, jamais un troisième mode.

**R3. Mode de règlement « Ticket monnaie » dans les listes génériques (risque élevé).**
- `findAllWithoutEspece` exclut seulement les modes 1, 4 et 5 (`TypeReglementServiceImpl` l.57-60).
- Un nouveau type `t_type_reglement` apparaîtrait donc dans la fenêtre « autre mode de règlement » et dans le combo
  des modes : **un caissier pourrait choisir « Ticket monnaie » sans qu'aucun ticket soit débité.**
- Il faut :
  - une catégorie dédiée, exclue de toutes les listes génériques ;
  - un refus côté serveur de ce mode s'il n'est pas accompagné de l'identifiant d'un ticket valide.
- Dans la balance, un mode inconnu tombe dans « autre mobile » : il faut y ajouter un `case`.

**R4. Monnaie à la réimpression.**
- La réimpression calcule la monnaie par `versé − payé`. Pour la vente de l'exemple, elle imprimerait **2 350** alors
  que le client n'a reçu que 1 000.
- La réimpression doit lire le ticket monnaie lié et imprimer « remise 1 000, restant due 1 350, ticket n° … ».
- Le test `retours/test-monnaie-vente-liee-0811.js` doit rester à 30/30.

**R5. Annulation de vente.**
- `annulerVente` (l.796-947) inverse la transaction, `vente_reglement` (sans recopier `montant_verse`) et la recette,
  mais **pas `t_mvt_caisse`**.
- Pour une vente qui a créé un ticket :
  - il faut contre-passer l'entrée de 1 350 **uniquement si le ticket est intact** ;
  - sinon, il faut bloquer, comme le blocage existant `montantRegleDiffere > 0`, avec son message.
- Pour une vente réglée par ticket : il faut recréditer le ticket d'origine dans la transaction d'annulation.
- Point existant à noter :
  - une annulation le même jour passe la transaction d'origine en `checked = false` ;
  - un Z recalculé change donc après une annulation.
  - Cela contredit l'idée d'un Z figé (§4).

**R6. Concurrence entre caisses.**
- Le solde du ticket est verrouillé (`FOR UPDATE`) dans la transaction qui le débite : clôture, remboursement ou
  correction.
- Le solde est mis à jour dans cette même transaction, et refusé s'il devient négatif.
- Si plusieurs tickets sont débités, ils sont verrouillés par identifiant croissant, pour éviter les interblocages.
- La clôture verrouille déjà la vente ; l'ordre est donc toujours vente, puis tickets.

**R7. Idempotence.**
- Création : un **index unique** sur la vente d'origine (un seul ticket par vente). Le rejeu de clôture est déjà
  idempotent (`is_Closed`).
- Remboursement et correction : en-tête `X-Client-Ref` (déjà utilisé par `vente/{id}/annuler`), avec un index unique
  sur la clé d'idempotence du mouvement.
- Réponse perdue : le motif de `apresEchecCloture` est réutilisé, avec une recherche par clé avant de réessayer.

**R8. Montants envoyés par le poste (VC-14).**
- Le ticket doit être calculé côté serveur. Or le serveur reprend aujourd'hui le net envoyé par le poste.
- Pour la vente avec ticket seulement, le serveur doit **recalculer la part payable par le client** à partir des
  lignes, puis en déduire la monnaie due et le ticket.
- Cette correction est limitée au nouveau chemin, pour ne rien changer à la vente ordinaire.

**R9. Vente assurance et vente liée.**
- La monnaie d'une opération liée est calculée sur le total : part client VO + comptant VNO
  (`MonnaieVenteLiee`, décision du 08/11).
- Le ticket doit être **unique pour l'opération**, rattaché à la vente assurance, et calculé avec la même fonction.
- Je propose de commencer par le comptant seul (lot 3), puis de traiter l'assurance et la vente liée dans un lot
  séparé (lot 3b).

**R10. Procédure JACC.** Tout nouvel EJB, ou toute signature d'EJB changée, impose undeploy, suppression de
`generated/policy/prestige`, puis deploy. Chaque lot qui touche un EJB le note dans sa notice de mise en officine.

**R11. Application mobile.** Elle appelle `cloturer/vno` sans le nouveau champ. Son comportement doit rester
identique ; un test de non-régression le vérifie, avec un corps sans le champ.

### 3.2 Fluidité

- **Vente ordinaire : zéro requête ajoutée.**
  - Le bouton « Monnaie manquante… » n'apparaît que lorsque la monnaie due est positive. Son état se calcule à
    l'écran, sans appel au serveur.
  - La clôture garde la même URL. Un champ facultatif `monnaieRemiseEffective` est ajouté au corps : absent, la clôture
    fait exactement ce qu'elle fait aujourd'hui.
- **Clôture avec ticket :**
  - trois insertions dans la même transaction : ticket, mouvement de ticket, mouvement de caisse ;
  - pas d'aller-retour en plus ;
  - le second justificatif est produit par la même requête d'impression que le ticket de vente.
- **Sélection du client :**
  - le solde « Monnaie disponible » revient dans la réponse de `vente/update/client` ;
  - une seule lecture indexée (`client_id`, solde > 0), sans nouvelle requête depuis l'écran.
- **Mesures à tenir**, avec le test `vente/test-vente-delais-ajout-cloture-0212.js` : environ 0,2 s par ajout et
  0,5 s par clôture aujourd'hui. Chaque lot qui touche la vente rejoue ce test avant et après, et le complète par un
  cas « clôture avec ticket » qui a son propre plafond.

### 3.3 Ergonomie

- **« Monnaie manquante… » sans fenêtre surgissante.**
  - Le « petit panneau » du cahier devient un **volet intégré** à la zone de règlement, qui se déplie sous le champ
    « MONNAIE ».
  - Il contient :
    - la monnaie due (lecture seule) ;
    - le champ « Remis au client » ;
    - un lien « Tout conserver en ticket » ;
    - le ticket calculé en direct.
  - Le bouton « TERMINER LA VENTE » change de libellé : « Valider vente + ticket 1 350 F ». La confirmation est donc
    dans le bouton, conformément à CLAUDE.md.
  - Échap ou « Annuler » replient le volet, et la vente redevient ordinaire.
- **Bandeau « Monnaie disponible : 1 350 F — Utiliser ».**
  - Une ligne discrète sous le client, sans fenêtre.
  - « Utiliser » ajoute une ligne de règlement « Ticket monnaie », avec un montant modifiable et une croix pour la
    retirer.
  - Avec le paramètre à 0 : le bandeau reste affiché, le bouton est grisé et une infobulle en donne la raison.
- **Raccourcis clavier.** La vente se fait au clavier. Il faut un raccourci pour ouvrir le volet, et les touches Tab
  et Entrée doivent passer dans l'ordre : remis, puis valider. L'ergonomie est testée (lot 3).
- **Seuil existant.** Le contrôle « monnaie élevée » (`maxChangeAllowed` 9 500) s'applique aujourd'hui à la monnaie
  due. Avec un ticket, il doit porter sur la **monnaie réellement remise**. Sinon, une vente qui conserve toute la
  monnaie serait alertée à tort.
- **`dernierMonnaie`** affiche désormais la monnaie remise et le numéro du ticket créé.

---

## 4. Contradictions avec le code actuel ou les règles du projet

| # | Cahier | Code ou règle | Proposition |
|---|---|---|---|
| C1 | « Petit panneau » pour la monnaie manquante (§4) | CLAUDE.md : aucune fenêtre surgissante pour une modification | Volet intégré, confirmation dans le bouton (§3.3) |
| C2 | Z « de la session clôturée » (§10) | Le Z est une **fenêtre date-heure libre**, choisie à l'écran (`updateParameters` l.3005), sans lien avec `t_resume_caisse` | Rubrique « Tickets monnaie » bornée par la même fenêtre que le reste du Z, et contrôle séparé « par session » dans la clôture de caisse (billetage). **Tranché le 03/12 (D10) : fenêtre libre conservée** |
| C3 | « Réimpression d'un Z clôturé avec les mêmes montants » (§10) | **Aucun Z n'est conservé** ; il est recalculé, et une annulation le jour même change les chiffres passés (`checked = false`) | Soit figer le Z à la clôture de caisse (nouvelle table, chantier à part), soit garantir que les mouvements de ticket ne sont jamais réécrits (contre-passation datée du jour). La seconde suffit pour la rubrique ticket ; la première est hors périmètre. **Tranché le 03/12 (D10) : pas de Z figé, contre-passations datées du jour** |
| C4 | « Balance caisse et Z : mêmes bornes de session » (§10) | Balance bornée par `p.dt_UPDATED` (jour), Z par `createdAt` (heure), billetage par `t_resume_caisse.dt_CREATED` → maintenant. Écart G6 connu : 424 ventes antidatées | Les mouvements de ticket portent une seule date serveur. Le rapprochement ticket est fait sur cette date ; l'écart G6 reste hors périmètre |
| C5 | Paramètre « absent ou invalide = interdit » (§3) | `ParametreServiceImpl.isEnable` vaut **vrai en cas d'erreur** | Lecture stricte dédiée : seule la valeur `"1"` autorise |
| C6 | Historique des modifications du paramètre (§3) | `t_parameters` n'a pas d'historique | Journal `TypeLog` à chaque modification de cette clé, avec ancienne et nouvelle valeur |
| C7 | Filtre « client et téléphone » (§8, §13) | CLAUDE.md : ne pas lire les colonnes nominatives sans accord | Le menu affiche le client par son identifiant de fiche. Le nom et le téléphone seulement avec un privilège dédié, après accord (D9) |
| C8 | Code de confirmation sur le téléphone (§13) | Envoi SMS/WhatsApp existant (Z) ; jetons WhatsApp côté serveur uniquement ; ne jamais journaliser le contenu | Faisable plus tard ; non proposé dans les premiers lots (D1) |
| C9 | « Réservation temporaire » (§6) | Les points fidélité se débitent à la clôture, sans réservation | Pas de réservation : débit sous verrou à la clôture, refus clair si le solde a baissé entre-temps, et la vente reste en cours (D8) |
| C10 | « Règlements mixtes selon les capacités du paiement » (§6) | `vente_reglement` : deux lignes au plus | **Réglé par la décision du 02/12** : ticket + un seul autre mode (espèces, mobile, carte, chèque ou virement), ce qui tient dans deux lignes ; trois modes exclus |
| C11 | Création « fondée sur les espèces reçues » (§4) | Les modes 2, 3 et 6 forcent le reçu au net ; le second mode mobile existe | **Réglé par la décision du 02/12** : création seulement si le mode est Espèces et qu'il n'y a pas de second mode ; le serveur le vérifie sur `typeRegleId` et `reglements` |
| C12 | « Comptes nominatifs, pas de compte partagé » (§13) | Organisation de l'officine, hors code | À rappeler dans le guide caissier |

---

## 5. Décisions à faire trancher par l'utilisateur

Section 17 du cahier, avec une proposition prudente pour chaque point. **Le 03/12, l'utilisateur a validé toutes les
propositions** (D1, D3 à D9, D11, D14) ; D2, D10, D12 et D13 avaient été tranchées à part (voir chaque ligne).

| # | Décision | Proposition prudente |
|---|---|---|
| D1 | Confirmation du bénéficiaire | **Validé le 03/12.** Pas de code par téléphone au départ. Utilisation seulement sur un ticket rattaché au client sélectionné, et contrôle visuel du ticket papier (numéro saisi ou scanné) |
| D2 | Plafonds avec autorisation d'un responsable | **Obligatoire** (§2.4 bis : 362 monnaies de plus d'un million, par erreur de frappe). Création au-delà de X F, remboursement au-delà de Y F : bouton « Approuver » d'un responsable, avec son compte. Plafond de création fixé le 02/12 à 1 000 F (§5 bis) |
| D3 | Moyens de remboursement | **Validé le 03/12.** Espèces seules |
| D4 | Entre établissements | **Validé le 03/12.** Non : même emplacement (`lg_EMPLACEMENT_ID`) |
| D5 | Rattachement d'un ticket anonyme | **Validé le 03/12.** Privilège responsable, motif obligatoire, historique ; jamais par le caissier seul |
| D6 | Retours partiels | **Validé le 03/12.** Pas de retour partiel touchant un ticket au premier palier : annulation totale seulement, sinon blocage avec régularisation responsable |
| D7 | Conservation et expiration | **Validé le 03/12.** Pas d'expiration automatique ; conservation sans limite |
| D8 | Réservation | **Validé le 03/12.** Aucune ; débit à la clôture (C9) |
| D9 | Données personnelles | **Validé le 03/12.** Identifiant de fiche par défaut ; nom et téléphone avec un privilège |
| D10 | Z par session ou par fenêtre, Z figé | **Décidé le 03/12 : fenêtre date-heure libre conservée**, contre-passations datées du jour, pas de Z figé dans ce chantier (C2, C3) |
| D11 | Recette d'une vente réglée par ticket | **Validé le 03/12.** Comme les points fidélité (relu, R2) : recette = net (5 000), colonne « Ticket monnaie » à part, espèces 3 650 ; CA = 5 000 |
| D12 | Règlement à trois modes | **Sans objet** (décision du 02/12) |
| D13 | Ticket sur vente assurance ou liée | **Tranché le 02/12** : oui, sur la part client payée uniquement en espèces ; lot 3b, après le comptant |
| D14 | Paramètre d'activation de la création | **Validé le 03/12.** Le cahier ne règle que l'utilisation. Proposition : un second paramètre `KEY_TICKET_MONNAIE_CREATION_ACTIF`, à 0 par défaut, pour livrer sans rien activer en officine |

### 5 bis. Contrôle contre les malversations (demande de l'utilisateur, 02/12)

**Plafond du ticket monnaie (exigence, plus une option).**
- Paramètre `KEY_TICKET_MONNAIE_PLAFOND` en FCFA entiers. Absent, invalide ou à 0 : **aucune création** de ticket
  (jamais « sans limite » par défaut). Valeur retenue : 1 000 F (ci-dessous).
- Contrôle **côté serveur**, à la clôture, même par appel direct.
- Au-delà du plafond : le caissier ne peut pas valider seul. Un responsable approuve avec **son propre compte**, dans
  le volet lui-même (identifiant et mot de passe du responsable, bouton « Approuver »), sans fenêtre surgissante.
  L'approbateur est enregistré sur le mouvement ; son mot de passe n'est jamais journalisé.
- **Ordre de grandeur (remarque de l'utilisateur, 02/12)** : une caissière ne garde pas les grosses coupures ; le
  ticket ne couvre que la **petite monnaie qui manque**, c'est-à-dire les pièces. Dans la monnaie due, la part en
  billets (1 000, 2 000, 5 000) se rend toujours ; seule la part inférieure à 1 000 F, et le plus souvent à 500 F,
  peut manquer. Exemple du cahier : 2 350 F dus = 2 000 F en billets + 350 F en pièces.
- **Décision de l'utilisateur (02/12) : plafond de 1 000 F par ticket.** Un ticket jusqu'à 1 000 F inclus se valide
  par le caissier seul ; au-delà, l'approbation d'un responsable est obligatoire. La migration `V8.0.2` pose
  `KEY_TICKET_MONNAIE_PLAFOND = 1000` ; la création reste fermée par `KEY_TICKET_MONNAIE_CREATION_ACTIF = 0` (D14)
  tant que l'officine ne l'active pas. L'exemple chiffré du cahier (ticket de 1 350 F) dépasse donc ce plafond :
  c'est voulu, puisque 1 000 F au moins se rendent en billet. Les tests utilisent des cas sous le plafond (350 F,
  1 000 F tout juste) et au-dessus (1 005 F, 1 350 F).
- **Plafond cumulé par session de caisse (retenu le 03/12)** : somme des tickets créés par un caissier entre
  l'ouverture et la fermeture de sa caisse ; au-delà, même approbation par un responsable, dans le volet.
  - Paramètre `KEY_TICKET_MONNAIE_PLAFOND_SESSION`, en FCFA entiers. Absent, invalide ou à 0 : aucune création
    (même règle que le plafond par ticket). Contrôle serveur, sous verrou, à la clôture de la vente.
  - Mesure sur capitale (lecture seule, depuis le 01/01/2024, ventes comptant espèces seules, monnaie de 1 000 F au
    plus ; session approchée par caissier × jour) : 2 210 sessions, en moyenne 55 rendus de monnaie pour
    19 745 F par session ; 211 sessions sous 5 000 F, 277 de 5 001 à 10 000 F, 767 de 10 001 à 20 000 F, 924 de
    20 001 à 50 000 F, 31 au-delà (maximum 75 570 F). Ce total est un majorant : un ticket n'est créé que si la
    pièce manque.
  - Seuil proposé : **5 000 F** par session, soit environ le quart de la monnaie rendue un jour moyen. Valeur à
    confirmer par l'utilisateur.
  - Tests : cumul sous le seuil, seuil tout juste, dépassement par le ticket qui franchit le seuil (approbation
    exigée), deux caisses ouvertes par deux caissiers (cumuls séparés), nouvelle session (cumul remis à zéro),
    ticket annulé dans la session (retiré du cumul), appel direct au serveur sans approbation (refus).

**Inventaire des tickets en cours, validé par le contrôleur** (choix de l'utilisateur, 02/12) :
- **Inventaire des tickets monnaie** : à une date donnée, liste de tous les tickets ouverts (non soldés) avec leur
  solde, et total de l'encours. Le total doit égaler : tickets créés − utilisés − remboursés ± corrections (rapprochement
  de la dette du cahier, §11).
- Le contrôleur (privilège dédié, compte nominatif) **valide** l'inventaire : date, heure, son identifiant, total
  constaté. Une fois validé, l'inventaire est figé (nouvelle table) et réimprimable à l'identique ; un inventaire
  suivant repart de celui-ci.
- Les **anomalies** ressortent avant validation : tickets créés au-dessus du plafond, tickets approuvés, caissiers dont
  le montant ou le nombre de tickets sort de l'ordinaire, tickets créés puis remboursés très vite, annulations de vente
  ayant créé un ticket. Ce sont des alertes, pas des preuves de fraude (§13 du cahier).
- Écarté le 02/12 : le comptage de la petite monnaie disponible à la clôture de caisse n'est pas demandé.

---

## 6. Découpage en lots

Règles communes à tous les lots :
- chaque test échoue d'abord sur l'ancien code ;
- les tests d'écran se jouent un par un, sur `laborex_v1_db` ;
- les données de test portent la marque `ZZE2E` et sont retirées par cette marque ;
- toute donnée écrite a un lecteur et un test qui la relit.

### Lot 0 : garde de non-régression (aucune fonctionnalité)

- **Contenu.** Tests de caractérisation qui figent, sur une journée de test reproductible, les chiffres actuels :
  - espèces du billetage ;
  - Z (modes « ALL » et ventes) ;
  - balance ;
  - gestion de caisse ;
  - récapitulatif recette ;
  - ticket réimprimé.
- **Rapprochement.** Une vente ordinaire avec monnaie rendue (10 000 pour 7 650), et l'affichage de l'écran comparé au
  ticket, à la réimpression, à la base, au Z, à la balance et au billetage.
- **Bilan.** Un seul `mvttransaction`, un seul `vente_reglement`, une seule recette, aucun `t_mvt_caisse`.
- **Délais.** Le test `test-vente-delais-ajout-cloture-0212.js` sert de référence chiffrée.

### Lot 1 : modèle et migration `V8.0.2`

- **Contenu.**
  - Tables :
    - `ticket_monnaie` : numéro public unique, vente d'origine (unique), montants reçu, dû, remis et initial, solde,
      client facultatif, emplacement, caisse (`t_resume_caisse`), créateur, état, `@Version` ;
    - `ticket_monnaie_mouvement` : type CREATION, UTILISATION, REMBOURSEMENT, CORRECTION ou ANNULATION ; montant
      entier ; sens ; solde avant et après ; vente ou mouvement de caisse lié ; mouvement d'origine ; clé
      d'idempotence unique ; date serveur ; utilisateur, poste, session ; motif ; approbateur ;
    - `ticket_monnaie_rattachement` ;
    - `ticket_monnaie_impression`.
  - Deux types `t_type_mvt_caisse`, identifiants libres sur la copie (§2.4), codes comptables à faire choisir :
    - 11 « Monnaie conservée (ticket monnaie) », catégorie 1 (entrée) ;
    - 12 « Remboursement ticket monnaie », catégorie 2 (sortie).
  - Un `t_type_reglement` et un `t_mode_reglement` 21 « Ticket monnaie », de catégorie dédiée `TICKET_MONNAIE`,
    exclus des listes génériques.
  - Les insertions se font par `INSERT IGNORE`, puis un contrôle : si l'identifiant existe déjà en officine avec un
    autre libellé, la migration échoue au lieu d'écraser.
  - Les paramètres (D14), à 0, et `KEY_TICKET_MONNAIE_PLAFOND` (§5 bis) : absent ou 0 = aucune création.
  - Les privilèges : consulter, utiliser, rembourser, corriger, rattacher, paramétrer.
  - Classe pure de règles (calcul du ticket, transitions de solde) **sans écran**.
- **Cohérence.** `TicketMonnaieReglesCoherenceTest`, avec 10 000 cas tirés au hasard et une graine fixe. Règles
  vérifiées :
  - ticket = dû − remis ;
  - 0 < ticket ≤ dû ;
  - remis ≤ dû ;
  - jamais de négatif ;
  - solde après = solde avant ± montant ;
  - solde = initial − utilisations − remboursements ± corrections ;
  - entiers seulement.
  - Cas : dû 0, remis = dû, tout conservé, montants au franc près, gros montants.
- **Migration.** Test qui rejoue `V8.0.2` sur une base vide et sur la copie : listes génériques des modes inchangées
  (le mode Ticket est absent), paramètres à 0.

### Lot 2 : lecteurs avant écrivains (Z, balance, billetage, gestion de caisse)

- **Contenu.**
  - Rubrique « Tickets monnaie » séparée dans :
    - le Z, en mode « ALL » **et** en mode ventes, avec : créés, remis hors vente, utilisés en règlement, corrections ;
    - la balance (`case` pour les deux nouveaux types et pour le mode) ;
    - la gestion de caisse ;
    - le journal de caisse ;
    - le récapitulatif recette.
  - Le billetage compte déjà les nouveaux types ; on vérifie qu'il ne les compte qu'une fois.
  - Le Z indique si le nombre compte des **mouvements** (proposition) ou des tickets.
- **Rapprochement.** Mouvements insérés par le service de mouvements du lot 1 (sans écran), avec des montants différents (entrée 1 350, sortie
  500, sortie 850), puis comparés ligne à ligne entre :
  - le Z ;
  - la balance ;
  - la gestion de caisse ;
  - le billetage ;
  - la base.
- **Cohérence.** Espèces attendues = fond + espèces des ventes + monnaie conservée − remboursements ± autres. Elle est
  vérifiée sur des journées tirées au hasard, avec une graine fixe.
- **Bilan.** Sans ticket, les chiffres du lot 0 sont identiques au franc près.

### Lot 3 : création à la clôture comptant (écran de vente)

- **Contenu.**
  - Champ facultatif `monnaieRemiseEffective` dans `cloturer/vno` ;
  - recalcul serveur de la part client (R8) ;
  - dans la même transaction : ticket, mouvement CREATION, et entrée de caisse par `createMvt` (sans l'anti-doublon
    de 15 s, remplacé par l'unicité sur la vente d'origine) ;
  - rattachement automatique si un client est sélectionné ;
  - volet « Monnaie manquante… », bouton « Valider vente + ticket » ;
  - impression des deux justificatifs : ticket de vente avec les lignes « Espèces reçues », « Monnaie remise »,
    « Monnaie restant due » et « Ticket n° » ; ticket monnaie avec numéro, code-barres, mention « Monnaie restant due —
    ce document n'est pas une facture » ;
  - réimpression avec « DUPLICATA » et lecture en base (R4) ;
  - garde d'annulation (R5) : contre-passation si le ticket est intact, blocage sinon.
- **Rapprochement (e2e, vrai chemin de l'écran).** Écran (dû, remis, ticket) = ticket de vente = ticket monnaie =
  réimpression = base (`ticket_monnaie`, mouvement, `t_mvt_caisse`, `mvttransaction`, `vente_reglement`, `t_recettes`)
  = Z = balance = billetage. Cas :
  - exemple du cahier (7 650 / 10 000 / 1 000 / 1 350) ;
  - tout conservé ;
  - remis = dû (pas de ticket) ;
  - quantité supérieure à 1 ;
  - client identifié et anonyme ;
  - **refus** : mode autre qu'Espèces, second mode mobile, différé (à l'écran, le bouton « Monnaie manquante… »
    n'apparaît pas ; par appel direct, le serveur refuse et la vente n'est pas enregistrée).
- **Cohérence.** Fonction de calcul partagée entre l'écran (affichage) et le serveur : mêmes résultats sur des
  milliers de cas.
- **Bilan.**
  - Une vente avec ticket ajoute exactement : un ticket, un mouvement de ticket, un `t_mvt_caisse`, un
    `mvttransaction` ENTREE.
  - Rien d'autre ; la recette reste égale au payé.
  - Double clic et rejeu : rien de plus.
  - Panne d'impression : rien de plus.
- **Délais.**
  - Test 0212 inchangé : la vente ordinaire n'est pas plus lente.
  - Nouveau plafond pour la clôture avec ticket et pour l'impression des deux justificatifs.
- **Ergonomie.** Clavier seul (raccourci, Tab, Entrée), volet replié par Échap, pas de fenêtre, à 1 280 × 600.
- **Non-régression.**
  - `test-monnaie-vente-liee-0811.js`, `test-rapprochement-ticket.js`, `test-ticket-differe.js` ;
  - les tests de ligne comptant ;
  - application mobile (corps sans le nouveau champ).

### Lot 3b : vente assurance et vente liée

- **Contenu.**
  - Même mécanisme sur `cloturer/assurance` ;
  - un seul ticket par opération, calculé par la fonction de `MonnaieVenteLiee` ;
  - porté sur le ticket client combiné seulement.
- **Tests.**
  - Ceux du lot 3, sur une opération liée (lignes cochées « C »), avec une part client payée en espèces.
  - Refus : part client à 0 (rien à payer, pas de monnaie), part client réglée autrement qu'en espèces seules.
  - `test-monnaie-vente-liee-0811.js` étendu.

### Lot 4 : remboursement hors vente

- **Contenu.**
  - `POST v1/tickets-monnaie/{numero}/remboursements` avec `X-Client-Ref` et un privilège ;
  - verrou sur le ticket ;
  - caisse ouverte de l'opérateur ;
  - mouvement REMBOURSEMENT et sortie de caisse dans la même transaction, imputés à la session de l'opérateur ;
  - justificatif avec le nouveau solde ;
  - recherche du résultat par clé quand la réponse s'est perdue.
- **Rapprochement.** Écran = justificatif = base = Z de la caisse B = billetage de B. Le Z de la caisse A ne change pas.
- **Cohérence.** Suites tirées au hasard de remboursements partiels : le solde n'est jamais négatif, la somme des
  remboursements est au plus égale à l'initial.
- **Bilan.**
  - Exactement un mouvement de ticket, un `t_mvt_caisse` de sortie et un `mvttransaction` SORTIE.
  - Le CA ne change pas.
- **Concurrence.** Deux remboursements simultanés du même ticket depuis deux postes : un seul passe si le solde ne
  suffit pas aux deux.
- **Cas.**
  - Partiel puis total (cas 11 du cahier) ;
  - caisse B pour un ticket de A ;
  - droits insuffisants ;
  - appel direct à l'API ;
  - caisse fermée ;
  - montant 0 ou négatif ;
  - montant supérieur au solde.

### Lot 5 : menu « Tickets monnaie » et fiche client

- **Contenu.**
  - Écran ExtJS déclaré dans `correctifs-affichage.js`, menu par migration (`t_sous_menu`, privilège) ;
  - API REST uniquement, pas de JSP ;
  - liste, détail, historique, réimpression ;
  - filtres sur les **mouvements** : Tous, Règlement vente, Hors règlement vente ;
  - sélecteur de période « Du / Au » (règle des nouveaux menus), avec choix entre la date de création et la date de
    mouvement ;
  - onglet « Tickets monnaie » dans le détail client.
- **Rapprochement.**
  - Ticket de l'exemple du cahier (2 000 ; 800 utilisés ; 500 remis ; solde 700) présent dans les deux filtres, avec
    800 et 500, et un initial jamais sommé deux fois.
  - Liste = détail = fiche client = base.
- **Cohérence.** Totaux par filtre = somme de leurs mouvements, sur des jeux tirés au hasard.
- **Ergonomie et délais.**
  - Pagination et défilement à 1 280 × 600 ;
  - délai d'affichage avec plafond ;
  - réimpression avec plafond.

### Lot 5b : inventaire des tickets monnaie validé par le contrôleur (§5 bis)

- **Contenu.** Onglet « Inventaire » du menu Tickets monnaie : encours à une date, anomalies, bouton « Valider
  l'inventaire » (confirmation dans le bouton), inventaire figé en base et réimprimable, historique des inventaires.
- **Rapprochement.** Encours de l'inventaire = somme des soldes dans la liste = journal des mouvements = fiche des
  tickets en base ; inventaire réimprimé identique à l'inventaire validé, même après de nouveaux mouvements.
- **Cohérence.** Encours = créés − utilisés − remboursés ± corrections, sur des séquences tirées au hasard avec une
  graine fixe ; un inventaire validé ne change jamais.
- **Bilan.** La validation écrit exactement un inventaire et ses lignes, rien d'autre (ni caisse, ni solde de ticket).
- **Cas.** Droits insuffisants, double validation (un seul inventaire), inventaire vide, tickets soldés exclus,
  tickets au-dessus du plafond signalés.

### Lot 6 : utilisation en règlement de vente (derrière le paramètre)

- **Contenu.**
  - Bandeau « Monnaie disponible », dont le solde revient dans la réponse de `vente/update/client` ;
  - ligne de règlement « Ticket monnaie », avec montant modifiable et croix pour la retirer ;
  - changement de client : la ligne est retirée ;
  - côté serveur, à la clôture :
    - lecture stricte du paramètre ;
    - privilège ;
    - appartenance au client et à l'emplacement ;
    - verrous (R6) ;
    - mouvement UTILISATION par ticket ;
    - `vente_reglement` du mode dédié ;
    - refus du mode sans ticket (R3).
  - Impression du montant utilisé et du solde restant.
- **Rapprochement.**
  - Vente 5 000 réglée par 1 350 de ticket et 3 650 d'espèces : écran = ticket = base = Z (ligne « utilisé en
    règlement ») = balance (CA 5 000, espèces 3 650) = billetage (3 650).
- **Cohérence.**
  - Utilisé = min(solde, reste à payer) ;
  - somme des modes = net ;
  - CA indépendant du mode.
- **Bilan.** Un mouvement de ticket par ticket consommé, aucun mouvement de caisse pour la part ticket.
- **Cas.**
  - Paramètre à 0 et à 1 ;
  - utilisation partielle et totale ;
  - crédit supérieur à l'achat ;
  - plusieurs tickets ;
  - ticket seul ; ticket + espèces ; ticket + Wave ; ticket + carte ; ticket + chèque ; ticket + virement (le second mode vaut net − ticket, et le
    rapprochement Z / balance / billetage range chaque part dans son mode) ;
  - refus (écran et appel direct) : ticket + espèces + mobile, ticket + différé, ticket + devise, ticket sur une vente
    déjà payée par l'application mobile ;
  - non-régression des modes sans ticket : carte, chèque, virement et mobile restent figés au net, identiques au
    lot 0 ;
  - changement de client ;
  - ticket d'un autre client ;
  - paramètre désactivé pendant la vente ;
  - consommations concurrentes ;
  - réponse perdue.
- **Délais.**
  - Test 0212 inchangé ;
  - plafond de la sélection du client mesuré avant et après.

### Lot 7 : annulations, corrections, rattachement

- **Contenu.**
  - Annulation d'une vente réglée par ticket : les tickets d'origine sont recrédités dans la transaction d'annulation.
  - Annulation d'une vente qui a créé un ticket déjà consommé : blocage avec message.
  - Corrections responsables par contre-mouvements avec référence à l'opération d'origine, jamais rétroactives.
  - Rattachement d'un ticket anonyme (D5).
  - Blocage temporaire d'un ticket contesté.
- **Rapprochement.**
  - Après annulation, la base, le Z du jour (contre-passation) et le menu Tickets monnaie se correspondent.
  - Le Z de la session d'origine n'est pas modifié par les mouvements du ticket.
- **Cohérence.**
  - Rapprochement de la dette : dette finale = initiale + créés − utilisés − remboursés ± corrections.
  - Vérifié sur des séquences tirées au hasard, avec une graine fixe.
- **Bilan.** Une annulation rend exactement ce qu'elle doit : solde, espèces, recette ; rien en double.
- **Cas.** Cas 19, 20, 24, 25 et 29 du cahier ; annulation le jour même et un autre jour ; passage de minuit.

### Ordre et livrables annexes

- Ordre proposé : 0 → 1 → 2 → 3 → 4 → 5 → 5b → 3b → 6 → 7. Le plafond est dans le lot 3 : aucun ticket sans plafond.
- La création (lot 3) et le remboursement (lot 4) suffisent à un premier usage en officine, avec le paramètre
  d'utilisation à 0.
- Guide caissier et procédures responsable : avec le lot 4 (premier usage), complétés au lot 7.

---

## 7. Couverture de la recette du cahier (§16)

| Cas du cahier | Lot |
|---|---|
| 1 | 0, 3 |
| 2, 3 | 3 |
| 4, 18 | 3 (réimpression), 5 |
| 5 à 10, 15, 17, 21 | 6 |
| 11, 13 | 4 |
| 12, 27 | 5 |
| 14, 16 | 3, 4, 6 (idempotence) |
| 19, 20, 24, 25, 29 | 7 |
| 22, 23 | 4, 6 |
| 26 | 2, 7 |
| 28, 30 | 1, 3, 4 |

---

## 8. Limites de cette analyse

- **Lecture du code, plus lecture seule des bases `capitale` (3 ans de données) et `laborex_v1_db`** : tables de
  types, de modes et de paramètres, comptages et agrégats de montants. Aucune colonne nominative n'a été lue. Aucun
  test n'a été joué : les défauts signalés ci-dessous sont « suspectés ».
- Les identifiants libres (11, 12, 21) valent pour ces deux bases. Une officine peut en avoir créé d'autres : d'où le
  contrôle dans la migration (lot 1).
- **Défauts suspectés en passant**, hors périmètre, non prouvés par un test :
  - le fond de caisse est enregistré en `SORTIE` positive (`CaisseServiceImpl` l.2411-2413), donc lu par la requête
    des sorties du Z. **Constaté en base** : les 3 026 fonds de caisse de `capitale` ont `typeTransaction = 4`
    (SORTIE) dans `mvttransaction` ;
  - signe des sorties dans `VentilationBalance` l.118, comparé à son test ;
  - `CautionTiersPayantServiceImpl.update` appelle `createMvt` avec un montant négatif, que `createMvt` refuse ;
  - `BilletageServiceImpl.buildDateParam` l.154 calcule la fin à partir de `dateStart`.
