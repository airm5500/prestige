# Cahier de recette du validateur de production (campagne rapide)

> **CAMPAGNE RAPIDE (livraison urgente) : 26 tests d'ecran critiques, tests unitaires et balayage d'ergonomie. Ce n'est PAS la campagne complete : les modules marques « non joue en mode rapide » n'ont pas ete verifies ; la campagne complete reste a jouer la nuit.**

| Rubrique | Valeur |
|---|---|
| Version testee | PRES-/validateur-ergonomie-1412, f80b9edc4 Balayage d'ergonomie : ecran-grille, periode elargie sur grille vide, boutons desactives ignores, page plus haute que la fenetre, libelles a double espace ; consignes Codex |
| Base | clementine (Flyway 8.5.9, depot 8.5.9) |
| Prestige | http://localhost:11090/prestige |
| Mode | **rapide** |
| Debut de la campagne | 2026-12-14 04:02:59 |
| Fin | 2026-12-14T08:04:52.510Z |
| Duree reelle | 4 h 01 min |
| Decision | **Rouge** : Au moins un echec critique (argent, stock ou droits) : pas de passage en production avant correction. |

Lecture : chaque ligne PASS ou FAIL est un cas. Le libelle donne la donnee et le resultat attendu ; la preuve (valeurs relues en base, a l'ecran, sur le ticket ou le PDF) est entre crochets. Chaque test en echec porte son classement : **confirme** (prouve par un test qui echoue ou reproduit par Codex), **suspecte**, **precondition** (donnee ou reglage absent de l'environnement) ou **defaut du test**. Le journal complet de chaque test permet de le rejouer.

## Campagne : Ventes

### Vente au comptant : Vert

Risques couverts : Montant encaisse faux, stock sorti deux fois, vente close modifiable, annulation qui recredite deux fois.

#### `ligne-comptant/test-bilan-ligne-comptant.js`

Nature : ecran ; familles : bilan, rapprochement ; critique.

Resultat : **PASS**, bilan 23/23 OK, 114 s, le 2026-12-14 04:32.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | A. Préparation : deux organismes, lignes 2 × P1, 3 × P2 (cochée), 1 × P3 (cochée)  [e986d4a5-9f0f-4c9f-8bb2-035bbc54e48d] |
| 2 | PASS | A. Écran : part des organismes plafonnée (RO au plafond par vente 1500), DONT COMPTANT = lignes cochées, net = part client + comptant  [{"net":{"visible":true,"valeur":18875},"tp":{"visible":true,"valeur":1500},"comptant":{"visible":true,"valeur":11645},"partClient":{"visible":true,"valeur":7230},"montantNet":18875,"montantTp":1500,"montantComptant":11645,"montantPartClient":7230,"montant":20375,"remise":0} base 8730] |
| 3 | PASS | A. Clôture : deux ventes  [{"msg":"Opération effectuée avec success","ref":"e986d4a5-9f0f-4c9f-8bb2-035bbc54e48d","success":true,"refVente":"261214_00001","venteLiee":"ac0262c3-a337-4740-83c5-31410cdd7750","refVenteLiee":"26121] |
| 4 | PASS | A. Stock : P1 −2, P2 −3, P3 −1, P4 inchangé, chaque produit sorti une seule fois  [50/50/50/50 -> 48/47/49/50] |
| 5 | PASS | A. Mouvements de stock : un par ligne, sur la bonne vente (P1 sur l'assurance, P2 et P3 sur le comptant)  [16512135288721870227/2/02 \|\| 16512140355683664664/1/02 ; 16512217589742431644/3/02] |
| 6 | PASS | A. Lignes tiers-payant : RO au plafond (1500), RC jamais négative, aucune sur la vente comptant, somme des deux = part affichée à l'écran  [ZZAUDIT-TP-BRO/70/1500/is_Closed/unpaid RC 0] |
| 7 | PASS | A. Caisse : un mouvement par vente, montant payé = part client / comptant, crédit = parts des organismes sur l'assurance  [1/8730/8730/1500/7230/7230/7230/0/0/1 \|\| 0/11645/11645/0/11645/11645/11645/0/0/1] |
| 8 | PASS | A. Recettes et règlements : une recette et un règlement par vente, aux mêmes montants  [7230/VO \| 11645/VNO \| 1/7230/7230/7230 \| 1/11645/11645/11645] |
| 9 | PASS | A. Ticket assurance : une seule ligne (P1 × 2), rien sous la ligne (point 5.2) ; bloc de chaque organisme = sa part en base (plafond compris)  [[{"designation":"AC NET LOT MEDICALE","quantite":2,"pu":4365,"montant":8730,"credits":[],"section":0}] blocs {"Caisse : E.E2E":"Vendeur : E.E2E","Matricule assuré":"ZZAUDIT-BILA","Bénéficiaire":"ESSAI ZZAUDIT BILA","Bon N°":"ZZAUDIT-BON-A1","Part du client":"7 230 F CFA","ZZAUDIT-TP-BRO [70%]":"1 500 F CFA","1 ligne · 2 articles":"TOTAL : 8 730 F CFA","Règlement":"Especes","Réglé":"7 230 F CFA","Vente liée":"n° 3042809151","NET À PAYER":"7 230 F CFA"} base RO 1500 RC 0] |
| 10 | PASS | A. Annulation de la vente comptant : P2 +3 et P3 +1 reviennent, P1 reste sorti ; la vente assurance ne bouge pas (close, non annulée, mêmes lignes tiers-payant)  [48/50/50/50 {"statut":"is_Closed","annulee":false,"prix":8730,"remise":0,"partClient":7230,"liee":"ac0262c3-a337-4740-83c5-31410cdd7750","type":"VO","typeId":"2","ref":"261214_00001","client":"ZZAUDIT-CL-BILA","tva":0,"account":8730,"statutVente":"Non_Differe"}] |
| 11 | PASS | A. Annulation de la vente assurance : P1 +2 revient, tout le stock est rendu ; la vente comptant déjà annulée ne bouge pas  [50/50/50/50 {"statut":"is_Closed","annulee":true,"prix":8730,"remise":0,"partClient":7230,"liee":"ac0262c3-a337-4740-83c5-31410cdd7750","type":"VO","typeId":"2","ref":"261214_00001","client":"ZZAUDIT-CL-BILA","tva":0,"account":8730,"statutVente":"Non_Differe"}] |
| 12 | PASS | B. Préparation : vente assurance différée, P1 assurance, P4 cochée  [{"net":{"visible":true,"valeur":3030},"tp":{"visible":true,"valeur":3055},"comptant":{"visible":true,"valeur":1720},"partClient":{"visible":true,"valeur":1310},"montantNet":3030,"montantTp":3055,"montantComptant":1720,"montantPartClient":1310,"montant":6085,"remise":0}] |
| 13 | PASS | B. Clôture en différé : deux ventes  [{"msg":"Opération effectuée avec success","ref":"2eec3b42-ed37-4d91-9504-8d2849b0d7aa","success":true,"refVente":"261214_00005","venteLiee":"4f0a7a65-19f9-463e-ac8c-0eaf32487055","refVenteLiee":"26121] |
| 14 | PASS | B. Dettes : la vente assurance porte la part client, la vente comptant porte le comptant, rien de payé  [1310/1310/is_Closed \|\| 1720/1720/is_Closed] |
| 15 | PASS | B. Solde du client = somme des deux dettes = net affiché (à l'arrondi près), même solde en base  [3030 / net 3030] |
| 16 | PASS | B. Rien d'encaissé (recettes nulles), mouvements de caisse à 0 payé, reste dû = dette  [1/4365/4365/3055/0/0/0/0/1310/1 \|\| 0/1720/1720/0/0/0/0/0/1720/1 Differe] |
| 17 | PASS | B. Stock : P1 −1 et P4 −1, une fois  [50/50/50/50 -> 49/50/50/49] |
| 18 | PASS | C. Préparation : organisme à 100 %, P2 assurance, P3 cochée : part client 0, net = comptant seul  [{"net":{"visible":true,"valeur":3050},"tp":{"visible":true,"valeur":2865},"comptant":{"visible":true,"valeur":3050},"partClient":{"visible":true,"valeur":0},"montantNet":3050,"montantTp":2865,"montantComptant":3050,"montantPartClient":0,"montant":5915,"remise":0}] |
| 19 | PASS | C. Clôture : deux ventes  [{"msg":"Opération effectuée avec success","ref":"de5d1c72-d099-4189-821f-33820d95166e","success":true,"refVente":"261214_00007","venteLiee":"ce7b127e-7fb6-460b-bce1-a4f83e784f55","refVenteLiee":"26121] |
| 20 | PASS | C. La vente assurance n'encaisse rien (part client 0, payé 0), la vente comptant encaisse le comptant  [1/2865/2865/2865/0/0/0/0/0/1 \|\| 0/3050/3050/0/3050/3050/3050/0/0/1 \| 0/VO \| 3050/VNO] |
| 21 | PASS | C. Stock : P2 −1 et P3 −1, une fois  [49/50/50/49 -> 49/49/49/49] |
| 22 | PASS | Aucune erreur JavaScript  [] |
| 23 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `audits/repro-vente-comptant.js`

Nature : api ; familles : non-regression, rude ; critique.

Resultat : **PASS**, bilan 17/17 OK, 21 s, le 2026-12-14 04:43.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | VC-01 précondition : vente comptant de 2 boîtes encaissée  [2ef7cc5a-5c5f-4893-b891-42632c49854e] |
| 2 | PASS | VC-01 attendu : modifier la quantité d'une ligne d'une vente encaissée est refusé, ligne inchangée (2 boîtes)  [réponse {"msg":"Cette vente (N° 261214_00009) a été clôturée le 14/12/2026 04:43 : elle ne peut plus être modifiée ici. Pour retirer un produit, passez par « Ventes ter ; ligne après = qté\|montant 2\|2400 ; vente {"statut":"is_Closed","annulee":false,"prix":2400,"remise":0,"partClient":0,"tva":0,"client":"NULL"} ; stock 98] |
| 3 | PASS | VC-02 attendu : « Terminer la prévente » sur une vente encaissée est refusé, statut is_Closed conservé  [réponse {"msg":"Cette vente (N° 261214_00010) a été clôturée le 14/12/2026 04:43 : elle ne peut plus être modifiée ici. Pour ret ; statut après is_Closed ; transactions de caisse 1] |
| 4 | PASS | VC-04 précondition : modification ouverte (copie en cours)  [{"msg":"Opération effectuée avec success","data":{"lgPREENREGISTREMENTID":"fec011a2-741c-4705-a011-678b8124a467","intPRICE":1200,"intPRICEREMISE":0,"strREF":"26] |
| 5 | PASS | VC-04 attendu : annuler la vente pendant sa modification est refusé, ou la clôture de la copie ne la réannule pas (une seule annulation ; stock = stock de départ − 1 car la copie est vendue)  [annulation {"msg":"Cette vente est en cours de modification : terminez ou abandonnez la mod ; clôture copie {"s":true,"m":"Opération effectuée avec success"} ; annulations de l'origine 1 ; stock départ 97 → fin 96 ; somme caisse origine+copie+annulations 1200 (attendu 1200)] |
| 6 | PASS | VC-08 précondition : vente encaissée rattachée au client d'essai  [{"statut":"is_Closed","annulee":false,"prix":1200,"remise":0,"partClient":0,"tva":0,"client":"ZZAUDIT-CL-VC08"}] |
| 7 | PASS | VC-08 attendu : changer le client d'une vente encaissée (identifiant inconnu) est refusé, client conservé  [réponse {"msg":"Cette vente (N° 261214_00013) a été clôturée le 14/12/2026 04:43 : elle ne peut plus être modifiée ici. Pour ret ; client après ZZAUDIT-CL-VC08] |
| 8 | PASS | VC-09 précondition : deux ventes en cours de 1 boîte chacune, stock 1, FORCER_STOCK_VENTE = 0  [20a475d2-02b2-468a-b604-1722bf8bea78 / 6e5ee65f-0eaa-4654-aaf6-9f2f03e1b0ba] |
| 9 | PASS | VC-09 attendu : la seconde validation est refusée, le stock ne passe pas sous zéro  [clôture 1 true ; clôture 2 {"s":false,"m":"Impossible de valider la vente : stock insuffisant pour 23 FAMOS ROSE 200ML (une autre vente l'a peut-être pris entre-temps). Veuillez modifier la vente."} ; stock final 0] |
| 10 | PASS | VC-11 précondition : lot A (péremption proche) épuisé, lot B à 5 ; la vente de 2 boîtes sort du lot B  [ZZAUDIT-LOT-A=0,ZZAUDIT-LOT-B=3] |
| 11 | PASS | VC-11 attendu : l'annulation rend les 2 boîtes au lot B d'où elles sont sorties (A=0, B=5)  [annulation true ; lots après annulation ZZAUDIT-LOT-A=0,ZZAUDIT-LOT-B=5] |
| 12 | PASS | VC-12 attendu : toutes les écritures de la modification d'une vente d'hier portent la même date  [clôture copie true ; transaction de la copie 2026-12-13 ; contre-passation 2026-12-13,2026-12-13 ; recette de la copie 2026-12-13 ; mouvement de stock de la copie 2026-12-13 ; mouvement de stock de l'annulation 2026-12-13,2026-12-13 ; aujourd'hui 2026-12-14] |
| 13 | PASS | VC-14 attendu : une clôture qui déclare 1 F payé pour une vente de 2400 F est refusée  [clôture {"s":false,"m":"Le montant réglé (1 F) est inférieur au net de la vente (2400 F) : vérifiez les montants saisis, ou choisissez le règlement en différé."} ; transaction montant\|net\|payé\|réglé  ; recette aucune] |
| 14 | PASS | N1 attendu : une annulation qui échoue (produit sans ligne de stock dans l'emplacement) ne laisse aucune écriture  [réponse {"msg":"Annulation impossible : le produit 23 FAMOS ROSE 200ML n'a pas de ligne de stock dans l'emplacement de la vente. ; vente annulée ? false ; copies d'annulation 0 ; contre-passations 0] |
| 15 | PASS | N2 attendu : ouvrir la modification d'une vente annulée est refusé  [réponse {"msg":"Seule une vente terminée et non annulée peut être modifiée : actualisez la liste des ventes.","success":false,"http":200} ; vente renvoyée comme « copie » : statut\|copy\|prix\|annule -] |
| 16 | PASS | Aucune erreur JavaScript  [] |
| 17 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `retours/test-annulation-vente-double.js`

Nature : api ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 11/11 OK, 6 s, le 2026-12-14 04:43.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : vente de 2 boîtes clôturée, stock 100 → 98  [98] |
| 2 | PASS | Première annulation : acceptée, stock rendu (98 → 100), une copie d'annulation  [{"msg":"L'opération effectuée avec success","ref":"cb8f6529-f2a8-4098-8946-ad35c583af03","success":true,"http":200} stock 100] |
| 3 | PASS | Seconde annulation : refusée (code ETAT, « déjà annulée »), stock et copies inchangés  [{"msg":"Vente déjà annulée le 14/12/2026 04:43 : rien n'a été refait.","code":"ETAT","success":false,"http":200} stock 100 copies 1] |
| 4 | PASS | La copie d'annulation (montants négatifs) ne s'annule pas  [{"msg":"Cette vente est l'annulation d'une autre vente : elle ne s'annule pas.","code":"ETAT","success":false,"http":200}] |
| 5 | PASS | Deux annulations simultanées : une seule passe, stock rendu une fois (97 → 100)  [[true,null,false,"ETAT"] stock 100 copies 1] |
| 6 | PASS | POST vente/{id}/annuler : annulée (annulee:true, date), stock rendu  [{"msg":"L'opération effectuée avec success","ref":"85973bb0-ebeb-4c4a-8991-a8acf52dd7c7","success":true,"venteId":"98a38e92-2df9-49c8-897d-94dde7b6ad2c","dtAnnu] |
| 7 | PASS | Même X-Client-Ref rejoué : même réponse, rien refait  [{"msg":"L'opération effectuée avec success","ref":"85973bb0-ebeb-4c4a-8991-a8acf52dd7c7","success":true,"venteId":"98a38e92-2df9-49c8-897d-94dde7b6ad2c","dtAnnu] |
| 8 | PASS | Autre X-Client-Ref sur une vente annulée : code ETAT  [{"msg":"Vente déjà annulée le 14/12/2026 04:43 : rien n'a été refait.","code":"ETAT","success":false,"http":200}] |
| 9 | PASS | GET sur la route POST : refusée (405), rien annulé  [405] |
| 10 | PASS | Aucune erreur JavaScript |
| 11 | PASS | Jeu d'essai retiré, stock remis |

#### `vente/test-numerotation-ventes.js`

Nature : api ; familles : non-regression ; non critique.

Resultat : **PASS**, bilan 13/13 OK, 46 s, le 2026-12-14 04:44.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : un article simple en stock  [1195081] |
| 2 | PASS | 1re vente terminée, numérotée du jour  [261214_00027 Opération effectuée avec success] |
| 3 | PASS | Proforma : le client est choisi  [ZZNUMEROTATION] |
| 4 | PASS | Proforma créée, avec son numéro  [261214_00001] |
| 5 | PASS | Après la proforma, la vente suivante continue la suite (pas de retour à 1)  [avant 27, après 28] |
| 6 | PASS | Vente en dépôt : le dépôt est choisi dans la liste  [DEPOT E2E NUMEROTATION - E2E] |
| 7 | PASS | Vente en dépôt terminée, sur le dépôt  [261214_00029 Opération effectuée avec success] |
| 8 | PASS | La vente du dépôt prend le numéro suivant de la journée  [avant 28, dépôt 29] |
| 9 | PASS | Après la vente en dépôt, la vente d'officine continue la suite  [dépôt 29, après 30] |
| 10 | PASS | Aucun de ces numéros n'est déjà porté par une autre vente du jour  [261214_00027 261214_00028 261214_00029 261214_00030 ; autres 0] |
| 11 | PASS | Le compteur des ventes de l'officine est resté sur l'officine  [1/0:30,1/1:1] |
| 12 | PASS | Aucune erreur JavaScript  [] |
| 13 | PASS | Données d'essai retirées, stock remis |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| CreditLigneCoherenceTest | PASS | 5/5 |
| LigneComptantCoherenceTest | PASS | 7/7 |
| LigneComptantProtectionCoherenceTest | PASS | 2/2 |
| ClotureVenteIdempotenceTest | PASS | 3/3 |
| AnnulationSansSortieStockTest | PASS | 8/8 |
| ControleVenteModifiableTest | PASS | 2/2 |
| RetraitLigneVenteTest | PASS | 2/2 |
| TicketVenteModifieeCoherenceTest | PASS | 2/2 |

### Vente assurance (tiers payant) : Rouge

Risques couverts : Part organisme / part client fausse, ticket different de la base, plafond ignore, second organisme mal modifie.

Points :
- ligne-comptant/test-rapprochement-ligne-comptant.js : 20/21 — 1 constat(s) reproduit(s) ou precondition(s) en echec ; Ticket assurance : bloc client = part de l'organisme en base, net imprimé = part client affichée, aucune ligne de la vente comptant, renvoi « Vente liée » à sa référence  [bloc 8025 net 3270 {"Caisse 

#### `ligne-comptant/test-rapprochement-ligne-comptant.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **FAIL**, bilan 20/21 — 1 constat(s) reproduit(s) ou precondition(s) en echec, 37 s, le 2026-12-14 05:24.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préparation : vente assurance à trois lignes (quantités 2, 1, 3), remise 5 %, deuxième ligne cochée  [f67d0fc8-706a-4128-8fd2-10791c7e6173 16512115114946936864/3/8505/127/0/is_Process ; 16512122404763287778/1/2095/104/1/is_Process ; 16518123279232938806/2/2960/44/0/is_Process] |
| 2 | PASS | Écran : quantités 2, 1, 3, montant = quantité × prix sur chaque ligne, seule la deuxième cochée  [[{"comptant":false,"promotion":false,"fondJaune":false,"pastille":false,"detailId":"a9d013a3-6fc5-415f-84ce-8c7124f9c459","pu":1480,"montant":2960},{"comptant":true,"promotion":false,"fondJaune":true,"pastille":true,"detailId":"2ec9e0ba-d6be-45b3-b677-94927df453d2","pu":2095,"montant":2095},{"comptant":false,"promotion":false,"fondJaune":false,"pastille":false,"detailId":"d2e2391d-e6e2-4bc6-b0fc-06b9b9afcbc4","pu":2835,"montant":8505}]] |
| 3 | PASS | Écran : DONT COMPTANT = ligne cochée − 5 % arrondi à 5, DONT PART CLIENT = net − comptant, net = part client + comptant  [{"net":{"visible":true,"valeur":5260},"tp":{"visible":true,"valeur":8025},"comptant":{"visible":true,"valeur":1995},"partClient":{"visible":true,"valeur":3265},"montantNet":5260,"montantTp":8025,"montantComptant":1995,"montantPartClient":3265,"montant":13560,"remise":275} attendu comptant 1995] |
| 4 | PASS | TERMINER LA VENTE : succès, vente liée  [{"msg":"Opération effectuée avec success","ref":"f67d0fc8-706a-4128-8fd2-10791c7e6173","success":true,"refVente":"261214_00033","venteLiee":"73f8a6bf-2c8a-450c-8582-a06b1f9d8379","refVenteLiee":"261214_00034","copy":false,"partClient":3265,"montantCo] |
| 5 | PASS | Base = écran : vente assurance = lignes 1 et 3 (2 × prix, 3 × prix), vente comptant = ligne 2 (1 × prix)  [16518123279232938806/2/1480/2960,16512115114946936864/3/2835/8505 \|\| 16512122404763287778/1/2095/2095] |
| 6 | PASS | Base = écran : part de l’organisme ; net = part assurance + comptant en base arrondis ; comptant arrondi ; part client = net − comptant  [{"partTpBase":8025,"vo":{"statut":"is_Closed","annulee":false,"prix":11465,"remise":171,"partClient":3269,"liee":"73f8a6bf-2c8a-450c-8582-a06b1f9d8379","type":"VO","typeId":"2","ref":"261214_00033","client":"ZZAUDIT-CL-RAPL","tva":0,"account":11465,"statutVente":"Non_Differe"},"vno":{"statut":"is_Closed","annulee":false,"prix":2095,"remise":104,"partClient":1991,"liee":"f67d0fc8-706a-4128-8fd2-10791c7e6173","type":"VNO","typeId":"1","ref":"261214_00034","client":"ZZAUDIT-CL-RAPL","tva":0,"accoun] |
| 7 | PASS | Base : mouvement de caisse de chaque vente = part client / comptant affichés (montant payé)  [1/11465/11294/8025/3265/3265/3265/171/0/1 \|\| 0/2095/1991/0/1995/1991/1995/104/0/1] |
| 8 | PASS | Ticket assurance relu par l'aperçu (modèle VENTE_ASSURANCE)  [{"tickets":[{"blocs":[{"elements":[{"a":"PHCIE STE CLEMENTINE","b":"","c":"","d":"","genre":"TEXTE","style":"NOM"}],"id":"ENTETE"},{"elements":[{"a":"0152799390-2723492384 \| ABJ","b":"","c":"","d":"",] |
| 9 | PASS | Ticket assurance = base : deux lignes (1 et 3) avec leurs quantités et montants, la ligne cochée absente  [[{"designation":"ABAISSE LANGUE BOIS AD B/100","quantite":2,"pu":1480,"montant":2960,"credits":[],"section":0},{"designation":"AC NET LOT FLORALE F/125ML","quantite":3,"pu":2835,"montant":8505,"credits":[],"section":0}]] |
| 10 | PASS | Ticket assurance (point 5.2) : aucune ligne « Taux » ni « P[…] » sous les lignes au taux de l'assurance ; somme des parts (base × 70 %) = part de l'organisme en base (±2 F)  [[[],[]] parts 2072,5954 / base 8025] |
| 11 | **FAIL** | Ticket assurance : bloc client = part de l'organisme en base, net imprimé = part client affichée, aucune ligne de la vente comptant, renvoi « Vente liée » à sa référence  [bloc 8025 net 3270 {"Caisse : E.E2E":"Vendeur : E.E2E","Matricule assuré":"ZZAUDIT-RAPL","Bénéficiaire":"ESSAI ZZAUDIT RAPL","Bon N°":"ZZAUDIT-BON-RL","Part du client":"3 270 F CFA","ZZAUDIT-TP-RL [70%]":"8 025 F CFA","2 lignes · 5 articles":"TOTAL : 11 465 F CFA","Total":"11 465 F CFA","*":"− 171 F CFA","Règlement":"Especes","Réglé":"3 270 F CFA","Vente liée":"n° 2353516610","NET À PAYER":"3 270 F CFA"}] |
| 12 | PASS | Ticket client combiné relu par l'aperçu (modèle VENTE_MIXTE)  [{"tickets":[{"blocs":[{"elements":[{"a":"PHCIE STE CLEMENTINE","b":"","c":"","d":"","genre":"TEXTE","style":"NOM"}],"id":"ENTETE"},{"elements":[{"a":"0152799390-2723492384 \| ABJ","b":"","c":"","d":"",] |
| 13 | PASS | Ticket combiné : deux sections titrées par les deux références (assurance puis comptant)  [["VENTE ASSURANCE — 2353193390","VENTE AU COMPTANT — 2353516610"]] |
| 14 | PASS | Ticket combiné = base : section assurance = lignes 1 et 3, section comptant = ligne 2, mêmes quantités et montants  [[{"designation":"ABAISSE LANGUE BOIS AD B/100","quantite":2,"pu":1480,"montant":2960,"credits":[],"section":1},{"designation":"AC NET LOT FLORALE F/125ML","quantite":3,"pu":2835,"montant":8505,"credits":[],"section":1},{"designation":"ABZ 400MG CPR B/3","quantite":1,"pu":2095,"montant":2095,"credits":[],"section":2}]] |
| 15 | PASS | Ticket combiné = écran : Part du client, Comptant, TTC des deux ventes et NET = rail affiché avant la clôture  [{"tot":{"*Crédit*":11465,"ZZAUDIT-TP-RL [70%]":8025,"(-) Remise":104,"Part du client":3265,"*Comptant*":1995},"cleTtc":"Total des deux ventes","ttc":13560,"net":5260,"rail":{"net":{"visible":true,"valeur":5260},"tp":{"visible":true,"valeur":8025},"comptant":{"visible":true,"valeur":1995},"partClient":{"visible":true,"valeur":3265},"montantNet":5260,"montantTp":8025,"montantComptant":1995,"montantPartClient":3265,"montant":13560,"remise":275}}] |
| 16 | PASS | Ticket combiné (point 5.2) : rien sous les lignes assurance au taux de l'assurance, comme le ticket assurance ; organisme et remises dans les totaux  [{"*Crédit*":11465,"ZZAUDIT-TP-RL [70%]":8025,"(-) Remise":104,"Part du client":3265,"*Comptant*":1995}] |
| 17 | PASS | Ticket combiné : ligne « *Crédit* » = total assurance en base (vente VO) = somme des lignes assurance du ticket, 1re ligne après les produits, avant l'organisme  [{"totaux":[{"paire":"*Crédit*","valeur":11465,"section":1,"style":"GRAS"},{"paire":"ZZAUDIT-TP-RL [70%]","valeur":8025,"section":1,"style":"NORMAL"},{"paire":"(-) Remise","valeur":171,"section":1,"style":"NORMAL"},{"paire":"Part du client","valeur":3265,"section":1,"style":"NORMAL"},{"paire":"(-) Remise","valeur":104,"section":2,"style":"NORMAL"},{"paire":"*Comptant*","valeur":1995,"section":2,"style":"GRAS"}],"voPrix":11465,"totalAssurance":11465}] |
| 18 | PASS | Ticket combiné : « *Crédit* » et « *Comptant* » en gras, une fois chacun ; organisme, remises et part du client sans gras  [[{"paire":"*Crédit*","valeur":11465,"section":1,"style":"GRAS"},{"paire":"ZZAUDIT-TP-RL [70%]","valeur":8025,"section":1,"style":"NORMAL"},{"paire":"(-) Remise","valeur":171,"section":1,"style":"NORMAL"},{"paire":"Part du client","valeur":3265,"section":1,"style":"NORMAL"},{"paire":"(-) Remise","valeur":104,"section":2,"style":"NORMAL"},{"paire":"*Comptant*","valeur":1995,"section":2,"style":"GRAS"}]] |
| 19 | PASS | Détail de vente : la vente assurance renvoie à la vente comptant (id et référence) et réciproquement  [{"vo":["73f8a6bf-2c8a-450c-8582-a06b1f9d8379","261214_00034"],"vno":["f67d0fc8-706a-4128-8fd2-10791c7e6173","261214_00033",2095]}] |
| 20 | PASS | Aucune erreur JavaScript  [] |
| 21 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `audits/repro-vente-assurance.js`

Nature : api ; familles : non-regression, rude ; critique.

Resultat : **PASS**, bilan 17/17 OK, 26 s, le 2026-12-14 05:24.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | CR-01 précondition : vente assurance encaissée, encours organisme et client = part tiers payant (2436)  [encours organisme\|client 2436\|2436 ; net 610] |
| 2 | PASS | CR-01 attendu : après annulation, l'encours revient à 0  [annulation true ; encours organisme 2436 → 0 ; encours client 2436 → 0] |
| 3 | PASS | CR-02 précondition : modification ouverte  [a54ebff3-73e2-498e-a1e3-3da90ccecaa8] |
| 4 | PASS | CR-02 attendu : modification sans changement → encours = une seule part (2436)  [clôture copie {"s":true,"m":"Opération effectuée avec success"} ; encours organisme 2436 ; encours client 2436] |
| 5 | PASS | CR-03 attendu : clôture refusée (bon déjà utilisé) → aucun encours modifié, aucune ligne tiers payant close  [clôture {"s":false,"m":"Le numéro de   ZZAUDIT-DOUBLON  est déjà utilisé par l'assureur :: ZZAUDIT-TP-CR03B"} ; encours A 1523 → 1523 ; encours B 914 → 914 ; vente is_Process ; lignes ZZAUDIT-TP-CR03A/50/1523/is_Process/unpaid ; ZZAUDIT-TP-CR03B/30/914/is_Process/unpaid] |
| 6 | PASS | CR-03 attendu : un second essai identique ne recompte rien  [second essai false ; encours A 1523 → 1523] |
| 7 | PASS | CR-04 attendu : 3 paires de clôtures simultanées sur le même organisme → encours = somme des parts  [clôtures réussies 6/6 ; somme des parts 14616 ; encours organisme 14616 ; encours client 14616] |
| 8 | PASS | CR-07 attendu : une part de 1 F et un taux de 1 % renvoyés par le poste (calcul serveur : 80 %) sont refusés, ou ignorés au profit du calcul serveur  [clôture true ; part calculée [] ; ligne enregistrée ZZAUDIT-TP-CR07/80/2436/is_Closed/unpaid ; encours organisme 2436] |
| 9 | PASS | CR-09 attendu : ajouter un tiers payant à 250 % est refusé  [réponse {"msg":"Le taux du tiers payant doit être compris entre 0 et 100 %.","success":false,"http":200} ; lignes ZZAUDIT-TP-CR09A/70/0/is_Process/unpaid] |
| 10 | PASS | CR-10 attendu : retirer le tiers payant d'une vente assurance encaissée est refusé, la ligne reste facturable  [réponse {"msg":"Cette vente (N° 261214_00047) a été clôturée le 14/12/2026 05:24 : elle ne peut plus être mo ; lignes avant ZZAUDIT-TP-CR10/80/2436/is_Closed/unpaid ; après ZZAUDIT-TP-CR10/80/2436/is_Closed/unpaid] |
| 11 | PASS | CA-03 précondition : la vente du tiers payant exclu a sa ligne vente_exclu |
| 12 | PASS | CA-03 attendu : aucune des 8 ventes ordinaires suivantes n'a de ligne « vente exclue »  [0 vente(s) ordinaire(s) enregistrée(s) comme exclues, au nom de -] |
| 13 | PASS | CA-03 remise en état : une vente ordinaire après une vente « dépôt » n'est plus enregistrée comme exclue |
| 14 | PASS | CA-09 attendu : la part passe de l'organisme A à l'organisme B (encours A 2436 → 0, B 0 → 2436)  [réponse {"msg":"Opération effectuée avec succèss","success":true,"refId":"8cc798e6-0d39-4513-a452-a87c6d7c87 ; encours A 0 ; encours B 2436 ; lignes ZZAUDIT-TP-CA09B/80/2436/is_Closed/unpaid] |
| 15 | PASS | N5 attendu : changer le tiers payant d'une vente déjà facturée (ligne « charged ») est refusé, la ligne facturée reste  [réponse {"msg":"Cette vente a déjà été facturée à l'organisme : son client ou ses tiers payants ne se modifi ; ligne facturée encore présente ? 1 ; lignes de la vente ZZAUDIT-TP-CA09A/80/2436/is_Closed/charged] |
| 16 | PASS | Aucune erreur JavaScript  [] |
| 17 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `vente/test-deuxieme-assurance.js`

Nature : api ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 14/14 PASS, 6 s, le 2026-12-14 05:33.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | client de test cree avec deux assurances  [{"data":{"strCODEPOSTAL":"","strLASTNAME":"E2E-P11","lgTIERSPAYANTID":"16101211948553633347","fullName":"CLIENT E2E-P11","preenregistrementstp":[],"lgCLIENTID":"40662945-44dd-416c-917e-69e843e8ccae","forcerCreation":false,"lgCATEGORIEAYANTDROITID":"5] |
| 2 | PASS | deux liens client / assurance en base  [[["86fba644-38f3-46cc-aeb4-bc56ebc6adc5","16101211948553633347","1"],["2a406ef2-dc26-4b91-9f5c-68b4865f8796","16101488149254872896","2"]]] |
| 3 | PASS | ayant droit du client de test present  [40662945-44dd-416c-917e-69e843e8ccae] |
| 4 | PASS | vente assurance de test posee avec deux lignes tiers payant |
| 5 | PASS | la modification est acceptee  [{"msg":"Opération effectuée avec succèss","success":true,"refId":"E2E-P11-V"}] |
| 6 | PASS | la vente porte toujours deux tiers payants  [[["86fba644-38f3-46cc-aeb4-bc56ebc6adc5","16101211948553633347","70","BON-PRINCIPAL"],["e1b739e9-b69d-4ff7-86c6-a69c6b7f4574","16101712341369658966","20","BON-SECOND"]]] |
| 7 | PASS | la premiere assurance est intacte  [attendu 16101211948553633347 a 70%] |
| 8 | PASS | la deuxieme assurance est bien la nouvelle  [attendu 16101712341369658966 a 20%] |
| 9 | PASS | l ancienne deuxieme assurance ne figure plus sur la vente  [TP2=16101488149254872896] |
| 10 | PASS | la reference de bon de la vente n est pas ecrasee par celle de la seconde assurance  [avant=BON-PRINCIPAL apres=BON-PRINCIPAL] |
| 11 | PASS | une vente sans ayant droit peut etre modifiee  [{"msg":"Opération effectuée avec succèss","success":true,"refId":"E2E-P11-V"}] |
| 12 | PASS | une modification impossible est refusee  [{"msg":"l'opération a échoué","success":false}] |
| 13 | PASS | un echec ne laisse pas la vente a moitie modifiee  [avant=86fba644-38f3-46cc-aeb4-bc56ebc6adc5:70:1,2a406ef2-dc26-4b91-9f5c-68b4865f8796:20:2 apres=86fba644-38f3-46cc-aeb4-bc56ebc6adc5:70:1,2a406ef2-dc26-4b91-9f5c-68b4865f8796:20:2] |
| 14 | PASS | aucune erreur JavaScript |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| BaseParTiersPayantCoherenceTest | PASS | 6/6 |
| PartsParModeCoherenceTest | PASS | 3/3 |
| TicketCombineCreditCoherenceTest | PASS | 1/1 |

### Vente carnet (depot) et retours carnet : Rouge

Risques couverts : Solde du carnet faux, retour carnet qui ne rend pas le stock, facturation du carnet differente des ventes.

Points :
- audits/repro-carnet.js : 6/10 — 4 constat(s) reproduit(s) ou precondition(s) en echec ; CA-06 précondition : solde du carnet dépôt d'essai = 5 000  [0] ; CA-07 précondition : retour carnet de 2 boîtes créé (stock 100)  [{"msg":"Une erreur interne est survenue. Le support a été notifié.","success":false,"total":0,"http":500}] ; CA-12 attendu : le détail du retour (une entrée en stock) note stock final = stock initial + 2  [stock initial  ; stock final noté undefined ; quantité undefined]
- carnet-depot/test-facturation-carnet-depot.js : interrompu (pas de bilan (code 1))
- aucun test d'ecran n'a abouti

#### `audits/repro-carnet.js`

Nature : api ; familles : non-regression, bilan ; critique.

Resultat : **FAIL**, bilan 6/10 — 4 constat(s) reproduit(s) ou precondition(s) en echec, 6 s, le 2026-12-14 06:15.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | **FAIL** | CA-06 précondition : solde du carnet dépôt d'essai = 5 000  [0] |
| 2 | PASS | CA-06 attendu : un règlement de carnet dépôt de −1 000 F est refusé, solde inchangé  [réponse {"msg":"Le montant du règlement doit être supérieur à zéro (montant négatif ou nul refusé).","success":false,"http":200} ; solde 0 → 0] |
| 3 | **FAIL** | CA-07 précondition : retour carnet de 2 boîtes créé (stock 100)  [{"msg":"Une erreur interne est survenue. Le support a été notifié.","success":false,"total":0,"http":500}] |
| 4 | **FAIL** | CA-12 attendu : le détail du retour (une entrée en stock) note stock final = stock initial + 2  [stock initial  ; stock final noté undefined ; quantité undefined] |
| 5 | PASS | CA-07 attendu : clôturer deux fois le même retour ne recompte ni le stock ni le solde  [clôtures undefined/undefined ; stock 100 → 100 → 100 ; solde 0 → 0 → 0] |
| 6 | **FAIL** | CA-12 attendu : l'historique de stock du retour enchaîne (début + quantité = fin) et n'est écrit qu'une fois  [mouvements : aucun] |
| 7 | PASS | CA-08 attendu : un retour de −3 boîtes est refusé  [réponse {"msg":"La quantité retournée doit être supérieure à zéro.","success":false,"http":200} ; stock 100 → 100] |
| 8 | PASS | CA-15 attendu : un retour sans motif est refusé avec un message (pas une erreur 500)  [HTTP 200 ; {"msg":"Choisissez le motif du retour.","success":false,"http":200}] |
| 9 | PASS | Aucune erreur JavaScript  [] |
| 10 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `carnet-depot/test-facturation-carnet-depot.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **FAIL**, bilan pas de bilan (code 1), 1 s, le 2026-12-14 06:15. Erreur : ERROR 1451 (23000) at line 1: Cannot delete or update a parent row: a foreign key constraint fails (`clementine`.`vente_reglement`, CONSTRAINT `FKk4o86jltu2s1xwnuoau226f61` FOREIGN KEY (`vente_id`) REFERENCES `t_preenregistrement` (`lg_PREENREGISTREMENT_ID`)) \| node:internal/errors:983 \|   const err = new Error(message);

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| ReglementCarnetDepotControleTest | PASS | 2/2 |

### Caisse, billettage, ticket Z : Rouge

Risques couverts : Ecart de caisse faux, billettage mal corrige, ticket Z different de la base, paiement mixte compte en especes.

Points :
- caisse/test-correction-billetage-0312.js : 37/38 — 1 échec(s) ; Ticket Z du 2024-11-23 identique avant et après les 3 corrections  [{} / {}]
- plan0512/test-ticketz-balance-especes-0512.js : 24/29 — 5 en échec ; Jeu varié : le jour d'essai a des ventes de produits hors chiffre d'affaires (sinon le contrôle ne prouve rien)  [0] ; Rapprochement : CA du Z = CA de la balance (même jour)  [8009213 / 8022341] ; Z : ligne « VENTES HORS CHIFFRE D'AFFAIRES » = base, juste après le CA  [[["CHIFFRE D'AFFAIRES TOTAL GLOBAL","8 009 213"],["TOTAL ESP","5 380 795"],["TOTAL OM","314 350"]]]

#### `caisse/test-correction-billetage-0312.js`

Nature : ecran ; familles : bilan, rapprochement ; critique.

Resultat : **FAIL**, bilan 37/38 — 1 échec(s), 56 s, le 2026-12-14 06:35.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : aucune caisse le 2024-11-23, compte e2e et son profil trouvés  [90000000000000000001 / 52141734344386747478] |
| 2 | PASS | Grille avant correction : A billetage 186 350, écart -1 000, pas de badge  [{"billetage":186350,"ecart":-1000,"corrections":0,"texte":"[nom masque] 0 187.350 0 187.350 186.350 -1000 0 23/11/2024 08:00 23/11/2024 19:00 Fermée ","badge":false}] |
| 3 | PASS | Sans le droit : « Voir le billetage » montre la version de clôture (coupures, total, écart), sans formulaire ni bouton de correction  [{"resume":"Attendu : 187.350 Billetage : 186.350 Écart : -1000 Corrections : 0 / 3","versions":[{"numero":0,"date":"23/11/2024 19:00","auteur":"[nom masque]","commentaire":"Billetage de la clôture","dixMille":12,"cinqMille":9,"deuxMille":7,"mille":4,"cinqCent":3,"autre":1850,"total":186350,"ecart":-1000}],"formulaire":false,"bouton":false,"texteBouton":"Corriger le billetage","message":""}] |
| 4 | PASS | Sans le droit : une correction envoyée quand même est refusée par le serveur, rien n'est écrit  [{"msg":"Vous n'avez pas le droit de corriger un billetage.","success":false}] |
| 5 | PASS | Avec le droit : formulaire prérempli avec le billetage actuel, bouton « Corriger le billetage »  [{"resume":"Attendu : 187.350 Billetage : 186.350 Écart : -1000 Corrections : 0 / 3","versions":[{"numero":0,"date":"23/11/2024 19:00","auteur":"[nom masque]","commentaire":"Billetage de la clôture","dixMille":12,"cinqMille":9,"deuxMille":7,"mille":4,"cinqCent":3,"autre":1850,"total":186350,"ecart":-100] |
| 6 | PASS | Commentaire vide : refus affiché dans la fenêtre, aucune fenêtre surgissante, rien d'écrit  [Le commentaire est obligatoire : indiquez la raison de la correction.] |
| 7 | PASS | Correction 1 : nouveau total et nouvel écart calculés dans la fenêtre pendant la saisie  [Nouveau total : 177.750   Nouvel écart : -9600] |
| 8 | PASS | Correction 1 : 1er clic = confirmation dans le bouton (montants avant → après), rien d'écrit, aucune fenêtre  [Confirmer : billetage 186.350 → 177.750, écart -1000 → -9600] |
| 9 | PASS | Correction 1 : enregistrée ; base = fenêtre (billetage 177750, écart -9600, coupures)  [base 177750,-9600,11,9,7,4,7,1250 ; fenêtre {"numero":1,"date":"14/12/2026 06:35","auteur":"[nom masque]","commentaire":"Recomptage : un billet de 10 000 compté deux fois","dixMille":11,"cinqMille":9,"deuxMille":7,"mille":4,"cinqCent":7,"autre":1250,"total":177750,"ecart":-9600} ; Attendu : 187.350 Billetage : 177.750 Écart : -9600 modifié Corrections : 1 / 3] |
| 10 | PASS | Correction 1 : trace complète (qui, quand, commentaire, avant = version précédente, après, attendu, écarts)  [90000000000000000001\|Recomptage : un billet de 10 000 compté deux fois\|12\|9\|7\|4\|3\|1850\|186350\|11\|9\|7\|4\|7\|1250\|177750\|187350\|-1000\|-9600\|1] |
| 11 | PASS | Correction 1 : grille = base (billetage, écart), badge « modifié » (1 correction(s))  [{"billetage":177750,"ecart":-9600,"corrections":1,"texte":"[nom masque] 0 187.350 0 187.350 modifié177.750 -9600 0 23/11/2024 08:00 23/11/2024 19:00 Fermée ","badge":true}] |
| 12 | PASS | Correction 2 : nouveau total et nouvel écart calculés dans la fenêtre pendant la saisie  [Nouveau total : 168.750   Nouvel écart : -18600] |
| 13 | PASS | Correction 2 : 1er clic = confirmation dans le bouton (montants avant → après), rien d'écrit, aucune fenêtre  [Confirmer : billetage 177.750 → 168.750, écart -9600 → -18600] |
| 14 | PASS | Correction 2 : enregistrée ; base = fenêtre (billetage 168750, écart -18600, coupures)  [base 168750,-18600,11,10,0,4,7,1250 ; fenêtre {"numero":2,"date":"14/12/2026 06:35","auteur":"[nom masque]","commentaire":"Billets de 2 000 rangés avec les 5 000","dixMille":11,"cinqMille":10,"deuxMille":0,"mille":4,"cinqCent":7,"autre":1250,"total":168750,"ecart":-18600} ; Attendu : 187.350 Billetage : 168.750 Écart : -18600 modifié Corrections : 2 / 3] |
| 15 | PASS | Correction 2 : trace complète (qui, quand, commentaire, avant = version précédente, après, attendu, écarts)  [90000000000000000001\|Billets de 2 000 rangés avec les 5 000\|11\|9\|7\|4\|7\|1250\|177750\|11\|10\|0\|4\|7\|1250\|168750\|187350\|-9600\|-18600\|1] |
| 16 | PASS | Correction 2 : grille = base (billetage, écart), badge « modifié » (2 correction(s))  [{"billetage":168750,"ecart":-18600,"corrections":2,"texte":"[nom masque] 0 187.350 0 187.350 modifié168.750 -18600 0 23/11/2024 08:00 23/11/2024 19:00 Fermée ","badge":true}] |
| 17 | PASS | Correction 3 : nouveau total et nouvel écart calculés dans la fenêtre pendant la saisie  [Nouveau total : 183.500   Nouvel écart : -3850] |
| 18 | PASS | Correction 3 : 1er clic = confirmation dans le bouton (montants avant → après), rien d'écrit, aucune fenêtre  [Confirmer : billetage 168.750 → 183.500, écart -18600 → -3850] |
| 19 | PASS | Correction 3 : enregistrée ; base = fenêtre (billetage 183500, écart -3850, coupures)  [base 183500,-3850,13,10,0,0,7,0 ; fenêtre {"numero":3,"date":"14/12/2026 06:35","auteur":"[nom masque]","commentaire":"Coffre recompté avec le pharmacien","dixMille":13,"cinqMille":10,"deuxMille":0,"mille":0,"cinqCent":7,"autre":0,"total":183500,"ecart":-3850} ; Attendu : 187.350 Billetage : 183.500 Écart : -3850 modifié Corrections : 3 / 3] |
| 20 | PASS | Correction 3 : trace complète (qui, quand, commentaire, avant = version précédente, après, attendu, écarts)  [90000000000000000001\|Coffre recompté avec le pharmacien\|11\|10\|0\|4\|7\|1250\|168750\|13\|10\|0\|0\|7\|0\|183500\|187350\|-18600\|-3850\|1] |
| 21 | PASS | Correction 3 : grille = base (billetage, écart), badge « modifié » (3 correction(s))  [{"billetage":183500,"ecart":-3850,"corrections":3,"texte":"[nom masque] 0 187.350 0 187.350 modifié183.500 -3850 0 23/11/2024 08:00 23/11/2024 19:00 Fermée ","badge":true}] |
| 22 | PASS | Après 3 corrections : 4 versions affichées (clôture + 3), plus de formulaire ni de bouton de correction  [[[0,186350,-1000],[1,177750,-9600],[2,168750,-18600],[3,183500,-3850]]] |
| 23 | PASS | 4e correction envoyée quand même : refusée (3 au plus), billetage inchangé  [{"msg":"Ce billetage a déjà été corrigé 3 fois : plus aucune correction possible.","success":false}] |
| 24 | PASS | Caisse B jamais corrigée : pas de badge, écart 0  [{"billetage":50000,"ecart":0,"corrections":0,"texte":"[nom masque] 0 50.000 0 50.000 50.000 0 0 23/11/2024 08:00 23/11/2024 19:00 Fermée ","badge":false}] |
| 25 | PASS | Relevé PDF de la Gestion de caisse : billetage corrigé (183 500) et écart recalculé (-3 850) de A, comme la grille et la base  [[nom masque]                                   0           187 350            187 350            183 500       -3 850           0] |
| 26 | **FAIL** | Ticket Z du 2024-11-23 identique avant et après les 3 corrections  [{} / {}] |
| 27 | PASS | Journal : une ligne par correction (3)  [3] |
| 28 | PASS | Bilan : aucun mouvement de caisse, transaction, recette, résumé de caisse, billetage ou coupure en plus ; solde du soir, statut et date de A inchangés ; caisse B et soldes des caisses inchangés  [avant 770\|90564\|87073\|657\|652\|652\|0/187350/is_Process/2024-11-23 19:00:00\|50000/is_Process\|50000.00/5/0/0/0/0/0\|12\|6802961.00 / après 770\|90564\|87073\|657\|652\|652\|0/187350/is_Process/2024-11-23 19:00:00\|50000/is_Process\|50000.00/5/0/0/0/0/0\|12\|6802961.00 (écarts : )] |
| 29 | PASS | 1280×600 : grille défilée jusqu'à sa dernière ligne, pagination visible  [{"derniere":true,"pagination":true}] |
| 30 | PASS | 1280×600 : fenêtre du billetage dans l'écran, ses 4 versions affichées, bouton « Fermer » visible et non recouvert  [{"dedans":true,"fermer":true,"lignes":4}] |
| 31 | PASS | 1366×768 : grille défilée jusqu'à sa dernière ligne, pagination visible  [{"derniere":true,"pagination":true}] |
| 32 | PASS | 1366×768 : fenêtre du billetage dans l'écran, ses 4 versions affichées, bouton « Fermer » visible et non recouvert  [{"dedans":true,"fermer":true,"lignes":4}] |
| 33 | PASS | 1920×1080 : grille défilée jusqu'à sa dernière ligne, pagination visible  [{"derniere":true,"pagination":true}] |
| 34 | PASS | 1920×1080 : fenêtre du billetage dans l'écran, ses 4 versions affichées, bouton « Fermer » visible et non recouvert  [{"dedans":true,"fermer":true,"lignes":4}] |
| 35 | PASS | 1280×600 : formulaire de correction (caisse B) : coupures, commentaire, « Corriger le billetage » et « Fermer » visibles et non recouverts  [{"corriger":true,"fermer":true,"commentaire":true,"champs":true}] |
| 36 | PASS | Caisse B : simple consultation, toujours aucune correction |
| 37 | PASS | Aucune erreur JavaScript  [] |
| 38 | PASS | Jeu d'essai retiré (caisses, billetages, corrections, droit temporaire, journal) |

#### `audits/test-ecran-gestion-caisse.js`

Nature : ecran ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 16/16 OK, 37 s, le 2026-12-14 06:36.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : le compte e2e n'a ni caisse ouverte ou à valider, ni fond en attente, ni caisse  [0 0 0] |
| 2 | PASS | G5 : fond de -500 : signe refusé à la saisie ou fond refusé, aucune caisse ouverte  [-500 \| <ul class="x-list-plain"><li role="alert">Montant en francs entiers, sans virgule ni décimale</li><li role="alert">La valeur de ce champ ne peut être n&eacute;gative</li></ul> \|  \| ] |
| 3 | PASS | G5 : ouverture avec un fond de 0 (usage de l'officine) : caisse ouverte  [MessageConfirmation de l'impression du ticketOKOuiNonAnnuler \| 79541b5e-dd9d-42b7-8331-adf72fd69b6f 0] |
| 4 | PASS | G2 : sortie de caisse de 0 refusée, rien d'enregistré  [Mouvement de caisseLe montant doit être supérieur à 0.OKOuiNonAnnuler \| mouvements ] |
| 5 | PASS | G2 : double clic sur « Enregistrer » : un seul mouvement, sortie enregistrée en négatif  [-2000.000] |
| 6 | PASS | G2 : bilan de la sortie : un seul mouvement de transaction, de 2 000  [1 2000] |
| 7 | PASS | G1 : billetage trop grand (14 333 284 236) refusé avec un message, aucun billetage, caisse toujours ouverte  [1433328 \| Clôture de caisseBilletage invalide : le total dépasse ce que la caisse peut enregistrer. Vérifiez les nombres de billets saisisOKOuiNonAnnuler \| 0 is_Using] |
| 8 | PASS | G1 : VALIDER dans deux onglets en même temps : un seul billetage (52 000), caisse fermée  [1 52000 is_Process] |
| 9 | PASS | G1 : l'autre onglet affiche le refus  [INFOOpération effectuée avec succèsOKOuiNonAnnuler \| Clôture de caisseImpossible de cloturer cette caisse [79541b5e-dd9d-42b7-8331-adf72fd69b6f]. Elle est déjà ferméeOKOuiNonAnnuler] |
| 10 | PASS | G1 : total du billetage = somme des coupures  [52000 52000] |
| 11 | PASS | G3 : avant validation, la clôture de la caisse est listée avec l'icône de validation |
| 12 | PASS | Rapprochement « Gestion Caisse » : fond, billetage, solde et écart affichés = base (fond 0, billetage 52 000)  [écran 0 52000 -2000 50000 \| base 0 52000 -2000 50000] |
| 13 | PASS | Bilan de la clôture : un seul détail de coupures (5 × 10 000, 2 × 1 000)  [1 5 2] |
| 14 | PASS | G3 : clôture validée : l'icône « Annuler la clôture » n'est plus proposée, le billetage reste  [is_Closed] |
| 15 | PASS | Aucune erreur JavaScript  [] |
| 16 | PASS | Données d'essai retirées |

#### `caisse/test-ticketz.js`

Nature : ecran ; familles : rapprochement, delai ; critique.

Resultat : **PASS**, bilan 18/18 OK, 13 s, le 2026-12-14 06:42.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Connexion du compte d'essai  [{"lg_EMPLACEMENT_ID":"1","privileges":[{"name":"canUpdatePrice","value":true},{"] |
| 2 | PASS | Ticket Z sur 24 jours (ALL) : recapitulatif rendu  [8 caissiers] |
| 3 | PASS | Ticket Z sur 24 jours (ALL) en moins de 5 s  [765 ms] |
| 4 | PASS | Ticket Z sur 24 jours (VENTE) : recapitulatif rendu  [8 caissiers] |
| 5 | PASS | Ticket Z sur 24 jours (VENTE) en moins de 5 s  [365 ms] |
| 6 | PASS | Tableau de bord : composant ExtJS, aucun iframe (paramètre sur ANCIEN)  [{"tableau":1,"iframes":0}] |
| 7 | PASS | Ticket Z : ouvert par le menu, sans iframe |
| 8 | PASS | Ticket Z : chargé à l'ouverture sur la journée (00:00 - 23:59, tous)  [{"description":"ALL","userId":"ALL","dtStart":"2026-12-14","hrStart":"00:00","dtEnd":"2026-12-14","hrEnd":"23:59"}] |
| 9 | PASS | Un jour récent a un Ticket Z  [2026-12-08] |
| 10 | PASS | Ticket Z de la veille : une carte par caissier + le total général, montants de l'API  [6 cartes / 6] |
| 11 | PASS | Couleurs : en-têtes des récapitulatifs colorés, deux caissiers voisins de couleurs différentes, total général coloré  [{"entetes":["rgb(31, 111, 178)","rgb(22, 133, 107)","rgb(142, 68, 173)","rgb(192, 97, 43)","rgb(44, 122, 155)"],"total":"rgb(31, 58, 95)","ligneTotal":"rgb(232, 245, 238)","totalTexte":"rgb(31, 58, 95)"}] |
| 12 | PASS | « Ventes uniquement » relance la recherche avec ce filtre  [{"description":"VENTE","userId":"ALL","dtStart":"2026-12-08","hrStart":"00:00","dtEnd":"2026-12-08","hrEnd":"23:59"}] |
| 13 | PASS | « Envoyer SMS » et « Imprimer » : appel envoyé, état dans le bouton  [SMS envoyé / Envoyé à l'imprimante] |
| 14 | PASS | Les boutons reprennent leur libellé |
| 15 | PASS | Aperçu : période, filtre et récapitulatif  [Imprimer Fermer |
| 16 | PASS | Retour au tableau de bord après le Ticket Z : toute la largeur  [{"corps":1567,"tableau":1551}] |
| 17 | PASS | Aucune boîte de dialogue  [] |
| 18 | PASS | Paramètre du tableau de bord remis |

#### `plan0512/test-ticketz-balance-especes-0512.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **FAIL**, bilan 24/29 — 5 en échec, 45 s, le 2026-12-14 06:56.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : jour d'essai passé avec ventes comptant et crédit (2026-08-23) |
| 2 | PASS | Z : libellés « Espèce(COMPT/CRED) » et « Crédit(ASS/CARN) », plus de « Espèce(vno/vo) » ni « Crédit(vno/vo) »  [Espèce(COMPT/CRED) ; Crédit(ASS/CARN) ; WAVE (vno/vo) ; Espèce(COMPT/CRED) ; Espèce(COMPT/CRED) ; Crédit(ASS/CARN)] |
| 3 | PASS | Z : « CHIFFRE D'AFFAIRES TOTAL GLOBAL » en tête des totaux, = base (net TTC des ventes du jour, sans les produits hors CA)  [{"ecran":8009213,"base":8009213}] |
| 4 | PASS | Z : chiffre d'affaires global inchangé par les mouvements de caisse (bilan)  [8009213 / 8009213] |
| 5 | **FAIL** | Jeu varié : le jour d'essai a des ventes de produits hors chiffre d'affaires (sinon le contrôle ne prouve rien)  [0] |
| 6 | **FAIL** | Rapprochement : CA du Z = CA de la balance (même jour)  [8009213 / 8022341] |
| 7 | **FAIL** | Z : ligne « VENTES HORS CHIFFRE D'AFFAIRES » = base, juste après le CA  [[["CHIFFRE D'AFFAIRES TOTAL GLOBAL","8 009 213"],["TOTAL ESP","5 380 795"],["TOTAL OM","314 350"]]] |
| 8 | PASS | Z caisse d'essai : solde ticket monnaie = 450 + 300 - 200 = 550  [[["Espèce Entrée","700"],["Espèce Règlement","2 500"],["Espèce Sortie","-1 000"],["Monnaie conservée (ticket)","750"],["Ticket monnaie remboursé","-200"],["Total espèce hors ticket monnaie","2 200"],["Solde ticket monnaie","550"],["POINT CAISSIÈRE RÉEL","2 750"],["Total Regl Ch","7 000"]]] |
| 9 | PASS | Z caisse d'essai : point caissière réel = espèces hors ticket monnaie + solde  [2200 + 550 = 2750] |
| 10 | PASS | Z caisse d'essai (bilan) : point réel = total espèce d'avant + 2 750 ; hors ticket monnaie = avant + 2 200  [0 -> 2200 / 2750] |
| 11 | PASS | Z caisse d'essai : lignes du ticket monnaie à part (gardée 750, remboursée -200)  [[["Monnaie conservée (ticket)","750"],["Ticket monnaie remboursé","-200"],["Total espèce hors ticket monnaie","2 200"],["Solde ticket monnaie","550"]]] |
| 12 | PASS | Z (bilan) : cartes des autres caissiers inchangées  [11 caissier(s)] |
| 13 | PASS | Z : TOTAL ESP = somme des points caissière (ou total espèce) des caisses  [5380795 / 5380795] |
| 14 | PASS | Z (bilan) : TOTAL ESP +2 750, TOTAL CH +7 000  [5378045 -> 5380795 ; CH null -> 7000] |
| 15 | PASS | Z : TOTAL MONNAIES DUES = base (750) et TOTAL MONNAIES REMBOURSÉES = base (200)  [{"dues":750,"remb":200,"lignes":[["TOTAL CRÉDIT(ASS/CARN)","245 544"],["TOTAL MONNAIES DUES (TICKET)","750"],["TOTAL MONNAIES REMBOURSÉES","200"]]}] |
| 16 | PASS | Z : totaux sans ticket monnaie avant le jeu (pas de ligne de monnaies)  [["CHIFFRE D'AFFAIRES TOTAL GLOBAL","TOTAL ESP","TOTAL OM","TOTAL WAVE","TOTAL CB","TOTAL CRÉDIT(ASS/CARN)"]] |
| 17 | PASS | Z : écran = réponse du serveur (totaux)  [] |
| 18 | **FAIL** | Balance : total espèces = espèces des ventes + espèces hors CA + espèces des mouvements (base)  [{"mouvements":2750,"montant":5380795,"ventes":5378045,"horsCa":0} base mvts 2750 hors CA 0] |
| 19 | PASS | Balance (bilan) : total espèces +2 750 (le chèque n'y entre pas)  [5378045 -> 5380795] |
| 20 | PASS | Balance écran : ligne « TOTAL ESPÈCES (ventes + mouvements) » et tuile « Total espèces » = réponse  [{"ligne":"5.380.795","libelle":"TOTAL ESPÈCES (ventes + mouvements)","kpi":"5.380.795","horsCa":null}] |
| 21 | PASS | Rapprochement : TOTAL ESP du Z = TOTAL ESPÈCES de la balance (même jour)  [5380795 / 5380795] |
| 22 | PASS | Balance écran : ligne « dont espèces hors chiffre d'affaires » = réponse = base  [{"ligne":"5.380.795","libelle":"TOTAL ESPÈCES (ventes + mouvements)","kpi":"5.380.795","horsCa":null}] |
| 23 | PASS | Rapprochement : variation du total espèces identique au Z et à la balance (+2 750 des deux côtés)  [2750 / 2750] |
| 24 | PASS | PDF de la balance : ligne « TOTAL ESPÈCES (ventes + mouvements) » et « Total espèces » du résumé = écran  [{"lPdf":"TOTAL ESPÈCES (ventes + mouvements)                                  5 380 795","kPdf":"Total espèces                                      5 380 795                    Ratio V/A                                                              2.04","attendu":"5 380 795"}] |
| 25 | **FAIL** | PDF de la balance : ligne « dont espèces hors chiffre d'affaires » = base  [ / 0] |
| 26 | PASS | Ergonomie 1 280 × 600 : aucune carte du Z ne déborde  [] |
| 27 | PASS | Délais : Z et balance affichés sous 15 s  [898 / 117 ms] |
| 28 | PASS | Aucune erreur JavaScript  [] |
| 29 | PASS | Jeu d'essai retiré |

#### `caisse/test-liste-caisse-export-1911.js`

Nature : ecran ; familles : rapprochement ; non critique.

Resultat : **PASS**, bilan 63/63 OK, 58 s, le 2026-12-14 06:57.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu A : bouton « Exporter » (Excel, CSV) présent |
| 2 | PASS | Jeu A : écran parcouru en entier (65 page(s)), total = base  [1155 lignes / total 1155 / base 1155] |
| 3 | PASS | Jeu A, Excel : fichier en moins de 10000 ms  [2586 ms] |
| 4 | PASS | Jeu A, Excel : nom du fichier  [liste_caisse_2026-10-27_2026-10-29.xlsx] |
| 5 | PASS | Jeu A, Excel : titre et critères (période, heures)  [LISTE DE CAISSE         \| Période : du 27/10/2026 00:00 au 29/10/2026 23:59         \|         ] |
| 6 | PASS | Jeu A, Excel : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 7 | PASS | Jeu A, Excel : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",32400],["Especes",3924545],["ORANGE",242160],["WAVE",1711393]] / [["Carte Bancaire",32400],["Especes",3924545],["ORANGE",242160],["WAVE",1711393]]] |
| 8 | PASS | Jeu A, Excel : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [1155 / 1155 ] |
| 9 | PASS | Jeu A, CSV : fichier en moins de 10000 ms  [198 ms] |
| 10 | PASS | Jeu A, CSV : nom du fichier  [liste_caisse_2026-10-27_2026-10-29.csv] |
| 11 | PASS | Jeu A, CSV : en-tête du CSV  [Ligne;Type mouvement;Référence;Opérateur;Client;Date;Heure;Montant;Règlements] |
| 12 | PASS | Jeu A : CSV = Excel, cellule par cellule  [1159 / 1159] |
| 13 | PASS | Jeu A, CSV : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 14 | PASS | Jeu A, CSV : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",32400],["Especes",3924545],["ORANGE",242160],["WAVE",1711393]] / [["Carte Bancaire",32400],["Especes",3924545],["ORANGE",242160],["WAVE",1711393]]] |
| 15 | PASS | Jeu A, CSV : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [1155 / 1155 ] |
| 16 | PASS | Jeu B : bouton « Exporter » (Excel, CSV) présent |
| 17 | PASS | Jeu B : écran parcouru en entier (6 page(s)), total = base  [99 lignes / total 99 / base 99] |
| 18 | PASS | Jeu B, Excel : fichier en moins de 10000 ms  [321 ms] |
| 19 | PASS | Jeu B, Excel : nom du fichier  [liste_caisse_2026-09-12_2026-09-12.xlsx] |
| 20 | PASS | Jeu B, Excel : titre et critères (période, heures)  [LISTE DE CAISSE         \| Période : du 12/09/2026 08:00 au 12/09/2026 11:30         \|         ] |
| 21 | PASS | Jeu B, Excel : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 22 | PASS | Jeu B, Excel : totaux par mode de règlement = barre du bas de l'écran  [[["Especes",271540],["ORANGE",34455],["WAVE",110905]] / [["Especes",271540],["ORANGE",34455],["WAVE",110905]]] |
| 23 | PASS | Jeu B, Excel : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [99 / 99 ] |
| 24 | PASS | Jeu B, CSV : fichier en moins de 10000 ms  [154 ms] |
| 25 | PASS | Jeu B, CSV : nom du fichier  [liste_caisse_2026-09-12_2026-09-12.csv] |
| 26 | PASS | Jeu B, CSV : en-tête du CSV  [Ligne;Type mouvement;Référence;Opérateur;Client;Date;Heure;Montant;Règlements] |
| 27 | PASS | Jeu B : CSV = Excel, cellule par cellule  [102 / 102] |
| 28 | PASS | Jeu B, CSV : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 29 | PASS | Jeu B, CSV : totaux par mode de règlement = barre du bas de l'écran  [[["Especes",271540],["ORANGE",34455],["WAVE",110905]] / [["Especes",271540],["ORANGE",34455],["WAVE",110905]]] |
| 30 | PASS | Jeu B, CSV : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [99 / 99 ] |
| 31 | PASS | Jeu C : bouton « Exporter » (Excel, CSV) présent |
| 32 | PASS | Jeu C : écran parcouru en entier (2 page(s)), total = base  [28 lignes / total 28 / base 28] |
| 33 | PASS | Jeu C, Excel : fichier en moins de 10000 ms  [283 ms] |
| 34 | PASS | Jeu C, Excel : nom du fichier  [visualisation_caisse_2026-09-01_2026-09-30.xlsx] |
| 35 | PASS | Jeu C, Excel : titre et critères (période, heures, type de règlement)  [VISUALISATION DE LA CAISSE         \| Période : du 01/09/2026 00:00 au 30/09/2026 23:59         \| Type de règlement : Carte Bancaire         \|         ] |
| 36 | PASS | Jeu C, Excel : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 37 | PASS | Jeu C, Excel : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",400015],["Especes",0]] / [["Carte Bancaire",400015],["Especes",0]]] |
| 38 | PASS | Jeu C, Excel : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [28 / 28 ] |
| 39 | PASS | Jeu C, CSV : fichier en moins de 10000 ms  [156 ms] |
| 40 | PASS | Jeu C, CSV : nom du fichier  [visualisation_caisse_2026-09-01_2026-09-30.csv] |
| 41 | PASS | Jeu C, CSV : en-tête du CSV  [Ligne;Type mouvement;Référence;Opérateur;Client;Date;Heure;Montant;Règlements] |
| 42 | PASS | Jeu C : CSV = Excel, cellule par cellule  [30 / 30] |
| 43 | PASS | Jeu C, CSV : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 44 | PASS | Jeu C, CSV : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",400015],["Especes",0]] / [["Carte Bancaire",400015],["Especes",0]]] |
| 45 | PASS | Jeu C, CSV : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [28 / 28 ] |
| 46 | PASS | Jeu D : bouton « Exporter » (Excel, CSV) présent |
| 47 | PASS | Jeu D : écran parcouru (première page), total = base  [18 lignes / total 9877 / base 9877] |
| 48 | PASS | Jeu D, Excel : fichier en moins de 10000 ms  [2527 ms] |
| 49 | PASS | Jeu D, Excel : nom du fichier  [liste_caisse_2026-09-01_2026-09-30.xlsx] |
| 50 | PASS | Jeu D, Excel : titre et critères (période, heures)  [LISTE DE CAISSE         \| Période : du 01/09/2026 00:00 au 30/09/2026 23:59         \|         ] |
| 51 | PASS | Jeu D, Excel : rapprochement export / écran (première page), mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 52 | PASS | Jeu D, Excel : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",400015],["DJAMO",100],["Especes",37698653],["MTN",2255],["ORANGE",1575611],["Virement",8545],["WAVE",13849675]] / [["Carte Bancaire",400015],["DJAMO",100],["Especes",37698653],["MTN",2255],["ORANGE",1575611],["Virement",8545],["WAVE",13849675]]] |
| 53 | PASS | Jeu D, Excel : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [9877 / 9877 ] |
| 54 | PASS | Jeu D, CSV : fichier en moins de 10000 ms  [491 ms] |
| 55 | PASS | Jeu D, CSV : nom du fichier  [liste_caisse_2026-09-01_2026-09-30.csv] |
| 56 | PASS | Jeu D, CSV : en-tête du CSV  [Ligne;Type mouvement;Référence;Opérateur;Client;Date;Heure;Montant;Règlements] |
| 57 | PASS | Jeu D : CSV = Excel, cellule par cellule  [9884 / 9884] |
| 58 | PASS | Jeu D, CSV : rapprochement export / écran (première page), mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 59 | PASS | Jeu D, CSV : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",400015],["DJAMO",100],["Especes",37698653],["MTN",2255],["ORANGE",1575611],["Virement",8545],["WAVE",13849675]] / [["Carte Bancaire",400015],["DJAMO",100],["Especes",37698653],["MTN",2255],["ORANGE",1575611],["Virement",8545],["WAVE",13849675]]] |
| 60 | PASS | Jeu D, CSV : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [9877 / 9877 ] |
| 61 | PASS | Bilan : rien n'est écrit en base (mouvements, ventes, règlements, journal, paramètres) |
| 62 | PASS | Aucune fenêtre surgissante  [] |
| 63 | PASS | Aucune erreur JavaScript  [] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| BilletageCoherenceTest | PASS | 3/3 |
| CorrectionBilletageCoherenceTest | PASS | 3/3 |
| TicketZCalculsCoherenceTest | PASS | 3/3 |
| SoldeCaisseRecetteTest | PASS | 3/3 |
| BalanceTotalEspecesCoherenceTest | PASS | 1/1 |

### Remise a la caisse et promotions : Non joue (mode rapide)

Risques couverts : Remise appliquee deux fois, remise en assurance, mouvement de caisse sans la remise.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| RemiseAppliqueeCoherenceTest | PASS | 1/1 |
| PromotionLigneCoherenceTest | PASS | 8/8 |

### Ventes de kits : Non joue (mode rapide)

Risques couverts : Composants du kit mal sortis du stock, annulation qui ne rend pas le kit entier, etat des ventes par kit faux.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| KitReglesCoherenceTest | PASS | 7/7 |

### Lecture GS1 et controle des peremptions a la vente : Non joue (mode rapide)

Risques couverts : Lot ou date de peremption mal lus, boite perimee vendue, etiquette scannee sans separateur mal interpretee.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| Gs1Test | PASS | 15/15 |
| Gs1ChampsInconnusTest | PASS | 2/2 |
| LectureGs1ControleLotTest | PASS | 5/5 |

### Deconditionnement (a la vente et depuis la fiche article) : Vert

Risques couverts : Boites ouvertes en trop, stock detail faux, historique des mouvements gonfle.

#### `validateur/test-deconditionnement-fiche.js`

Nature : ecran ; familles : bilan, rude ; critique.

Resultat : **PASS**, bilan 35/35 OK, 59 s, le 2026-12-14 07:04.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : une boîte de 50 détails et son détail, sans mouvement du jour  [8452606 -> 8452606D] |
| 2 | PASS | Menu de la fiche article présent  [["GESTION DU STOCK","Fiche Article"]] |
| 3 | PASS | D1. 1 boîte(s) (5 en stock) : stock boîte 5 → 4, détail 2 → 52  [boîte 5 → 4, détail 2 → 52 ; HTTP 200 ; « Le produit a été détaillé : 1 boîte(s) → +50 unité(s). » ; par menu] |
| 4 | PASS | D1. Mouvement boîte : un seul 06 (06/1/5/4)  [06/1/5/4] |
| 5 | PASS | D1. Mouvement détail : un seul 05 de 1 × 50 = 50 (05/50/2/52)  [05/50/2/52] |
| 6 | PASS | D1. Deux lignes de déconditionnement (boîte 1, détail 50), rien d'autre  [boite:1 ; detail:50] |
| 7 | PASS | D2. 3 boîte(s) (4 en stock) : stock boîte 4 → 1, détail 52 → 202  [boîte 4 → 1, détail 52 → 202 ; HTTP 200 ; « Le produit a été détaillé : 3 boîte(s) → +150 unité(s). » ; par menu] |
| 8 | PASS | D2. Mouvement boîte : un seul 06 (06/3/4/1)  [06/3/4/1] |
| 9 | PASS | D2. Mouvement détail : un seul 05 de 3 × 50 = 150 (05/150/52/202)  [05/150/52/202] |
| 10 | PASS | D2. Deux lignes de déconditionnement (boîte 3, détail 150), rien d'autre  [boite:3 ; detail:150] |
| 11 | PASS | D3. quantité 0 : rien n'est écrit (stocks, mouvements, déconditionnements)  [boîte 1 → 1, détail 202 → 202 ; aucun ; aucun ; aucun] |
| 12 | PASS | D3. quantité 0 : refus annoncé (jamais « détaillé »)  [« Nombre de boîtes invalide (0) : il faut au moins une boîte. » ; HTTP 200 {"msg":"Nombre de boîtes invalide (0) : il faut au moins une boîte.","success":false}] |
| 13 | PASS | D4. lettres « abc » : rien n'est écrit (stocks, mouvements, déconditionnements)  [boîte 1 → 1, détail 202 → 202 ; aucun ; aucun ; aucun] |
| 14 | PASS | D4. lettres « abc » : refus annoncé (jamais « détaillé »)  [« L&#39;opération a échoué (400) : rien n&#39;a été déconditionné. » ; HTTP 400 {"msg":"Valeur saisie invalide pour « quantity » : un nombre entier est attendu.","success":false,"total":0}] |
| 15 | PASS | D5. 5 boîtes pour 1 en stock : rien n'est écrit (stocks, mouvements, déconditionnements)  [boîte 1 → 1, détail 202 → 202 ; aucun ; aucun ; aucun] |
| 16 | PASS | D5. 5 boîtes pour 1 en stock : refus annoncé (jamais « détaillé »)  [« Stock de la boîte insuffisant : 1 disponible(s), 5 demandée(s). Rien n&#39;a été déconditionné. » ; HTTP 200 {"msg":"Stock de la boîte insuffisant : 1 disponible(s), 5 demandée(s). Rien n'a été déconditionné.","success":false}] |
| 17 | PASS | D5. Stock jamais négatif  [1 / 202] |
| 18 | PASS | D6. 1 boîte(s) (1 en stock) : stock boîte 1 → 0, détail 202 → 252  [boîte 1 → 0, détail 202 → 252 ; HTTP 200 ; « Le produit a été détaillé : 1 boîte(s) → +50 unité(s). » ; par menu] |
| 19 | PASS | D6. Mouvement boîte : un seul 06 (06/1/1/0)  [06/1/1/0] |
| 20 | PASS | D6. Mouvement détail : un seul 05 de 1 × 50 = 50 (05/50/202/252)  [05/50/202/252] |
| 21 | PASS | D6. Deux lignes de déconditionnement (boîte 1, détail 50), rien d'autre  [boite:1 ; detail:50] |
| 22 | PASS | R1. Fiche article, ligne de la boîte : stock affiché = base  [{"valeur":0,"texte":"0RAY 0"} base 0] |
| 23 | PASS | R2. Fiche article, ligne du détail : stock affiché = base  [{"valeur":252,"texte":"252RAY 252"} base 252] |
| 24 | PASS | R3. Suivi de la boîte (jour) : stock final = base, « Décond Boite CH » = boîtes déconditionnées (5)  [{"lignes":[{"date":"14/12/2026","debut":5,"fin":0,"decSortant":5,"decEntrant":0}],"decondSortant":5,"decondEntrant":0,"id":"window-1227"} base 0] |
| 25 | PASS | R4. Suivi de la boîte : stock de début du jour = 5 (avant le test)  [[{"date":"14/12/2026","debut":5,"fin":0,"decSortant":5,"decEntrant":0}]] |
| 26 | PASS | R5. Suivi du détail (jour) : stock final = base, « Décond. Detail » = détails entrés (250)  [{"lignes":[{"date":"14/12/2026","debut":2,"fin":252,"decSortant":0,"decEntrant":250}],"decondSortant":0,"decondEntrant":250,"id":"window-1286"} base 252] |
| 27 | PASS | R6. Suivi du détail : stock de début du jour = 2 (avant le test)  [[{"date":"14/12/2026","debut":2,"fin":252,"decSortant":0,"decEntrant":250}]] |
| 28 | PASS | Sens des mouvements (donnees neuves) : La periode contient des mouvements de stock a juger  [05=3 06=3] |
| 29 | PASS | Sens des mouvements (donnees neuves) : Tous les sens joues par le test sont en base (05, 06)  [05=3 06=3] |
| 30 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 05 : fin = debut + \|quantite\| sur 3 mouvement(s)  [3 conformes] |
| 31 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 06 : fin = debut - \|quantite\| sur 3 mouvement(s)  [3 conformes] |
| 32 | PASS | Sens des mouvements (donnees neuves) : Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (6 mouvements)  [aucune rupture] |
| 33 | PASS | Sens des mouvements (donnees neuves) : Aucun stock negatif parmi les produits mouvementes  [0 ] |
| 34 | PASS | Aucune erreur JavaScript  [] |
| 35 | PASS | Données d'essai retirées, stocks et réglage remis  [0\|0 / 0\|0 ; 80\|80 / 80\|80] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| DeconditionnementCalculTest | PASS | 7/7 |
| DeconditionnementCoherenceTest | PASS | 2/2 |

### Ventes avec operateurs et statistiques par operateur : Non joue (mode rapide)

Risques couverts : Vente attribuee au mauvais vendeur ou caissier, statistiques par operateur differentes de la base.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| IndicateursEquipeCoherenceTest | PASS | 2/2 |
| VitesseCaissieresCoherenceTest | PASS | 2/2 |
| MotifVenteParCaissierCoherenceTest | PASS | 1/1 |

### Failles et usages malicieux a la caisse : Vert

Risques couverts : Double encaissement, stock negatif, vente close par un profil non autorise, saisie absurde acceptee.

#### `securite/test-cloture-vente-profil-prevente.js`

Nature : api ; familles : rude ; critique.

Resultat : **PASS**, bilan 13/13 OK, 30 s, le 2026-12-14 07:18.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : rôle « Vendeur » sans le menu Ventes, article en stock |
| 2 | PASS | Onglet admin : vente commencée (un article)  [d093f31e-b3e0-406e-908f-c305773c3a85] |
| 3 | PASS | Onglet 2 : profil prévente connecté, sans le menu Ventes |
| 4 | PASS | Onglet admin : « Changement de compte » annoncé dans la page (la page se recharge au nom du compte connecté)  [⚠Changement de compteUn autre compte (e2e-stagiaire) s'est connecté sur ce navigateur. Rien n'a été enregistré : la page se recharge au nom de ce compte.] |
| 5 | PASS | Onglet admin après la connexion du profil prévente : la vente n'est PAS terminée au nom de ce profil  [is_Process\|e2e\|e2e] |
| 6 | PASS | Clôture rejouée depuis la session du profil prévente : refusée (403), vente non terminée  [403 {"msg":"Droit manquant : Terminer une vente (menu « Ventes »)","success":false,"interdit":true} → is_Process] |
| 7 | PASS | Application mobile, profil prévente — paiement mobile money avec clôture : refusée (403), vente non terminée  [403 {"msg":"Droit manquant : Terminer une vente (menu « Ventes ») ou Clôturer une vente payée par mobile money (borne)","success":false,"interdit":true} → is_Process] |
| 8 | PASS | Application mobile, profil prévente — clôture de vente en dépôt (v1) : refusée (403), vente non terminée  [403 {"msg":"Droit manquant : Terminer une vente en dépôt (menu « Vente dépôt »)","success":false,"interdit":true} → is_Process] |
| 9 | PASS | Application mobile, profil prévente — clôture de vente en dépôt agréé (v1) : refusée (403), vente non terminée  [403 {"msg":"Droit manquant : Terminer une vente en dépôt (menu « Vente dépôt »)","success":false,"interdit":true} → is_Process] |
| 10 | PASS | Application mobile, profil prévente — clôture de vente en dépôt (v2) : refusée (403), vente non terminée  [403 {"msg":"Droit manquant : Terminer une vente en dépôt (menu « Vente dépôt »)","success":false,"interdit":true} → is_Process] |
| 11 | PASS | Application mobile, profil prévente — clôture comptant (v2) : refusée (403), vente non terminée  [403 {"msg":"Droit manquant : Terminer une vente (menu « Ventes »)","success":false,"interdit":true} → is_Process] |
| 12 | PASS | Non-régression : admin seul termine sa vente normalement (caissier = admin)  [is_Closed\|e2e] |
| 13 | PASS | Données d'essai retirées, stock remis |

## Campagne : Fiche article

### Consultation de la fiche article : Non joue (mode rapide)

Risques couverts : Fiche qui ne s'ouvre pas, stock affiche faux, historique absent ou faux.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| FicheProduitCoherenceTest | PASS | 1/1 |
| HistoriqueFicheCoherenceTest | PASS | 4/4 |

### Stock de la fiche apres chaque type de mouvement (nouvelle officine simulee) : Vert

Risques couverts : Stock final different de stock initial + entrees - sorties, mouvement dans le mauvais sens. Nouvelle officine : articles neufs a stock 0, livraisons par l'ecran, jours d'activite tires au hasard (graine fixe), grand livre attendu compare a la base, aux mouvements, a la fiche et a la caisse.

#### `ui-suivi-mvt-article.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 5/5 assertions OK, 7 s, le 2026-12-14 07:18.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | ecran suivi mouvement article ouvert |
| 2 | PASS | produit trouve dans la grille principale |
| 3 | PASS | fiche detail chargee (3 journees)  [[{"date":"19/08/2038","init":18,"vente":7,"decon":0,"stock":11},{"date":"20/08/2038","init":11,"vente":12,"decon":100,"stock":99},{"date":"21/08/2038","init":99] |
| 4 | PASS | 20/08 affiche Stock=99 (204 en base neutralise)  [{"date":"20/08/2038","init":11,"vente":12,"decon":100,"stock":99}] |
| 5 | PASS | 21/08 chaine coherente (init=99, stock=92)  [{"date":"21/08/2038","init":99,"vente":7,"decon":0,"stock":92}] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| ArticleMvtSqlTest | PASS | 12/12 |
| EspaceProduitStockTest | PASS | 3/3 |
| EvolutionStockMoisTest | PASS | 3/3 |
| DepotStockSqlTest | PASS | 21/21 |

### Suivi du stock des kits : Non joue (mode rapide)

Risques couverts : Stock disponible d'un kit faux, kit vendu sans stock de composant.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| KitReglesCoherenceTest | PASS | 7/7 |

### Suivi des peremptions et des lots : Non joue (mode rapide)

Risques couverts : Quantite restante d'un lot fausse, lot perime non signale.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| PeremptionProcheCoherenceTest | PASS | 2/2 |
| PeremptionProduitsCoherenceTest | PASS | 2/2 |
| PeremptionSaisieCoherenceTest | PASS | 5/5 |
| TraceLotCoherenceTest | PASS | 4/4 |

### Saisie et modification de la fiche article : Non joue (mode rapide)

Risques couverts : Doublon d'article cree, modification sans trace, creation rapide incomplete.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| ModificationFicheCoherenceTest | PASS | 4/4 |
| ArticleSemblableCoherenceTest | PASS | 3/3 |

## Campagne : Commandes

### Commandes a envoyer : Non joue (mode rapide)

Risques couverts : Commande incomplete, quantite perdue, detail qui ne s'affiche plus.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| FormatCommandeCoherenceTest | PASS | 3/3 |
| LotsCommandeCoherenceTest | PASS | 2/2 |
| SeuilReapproCoherenceTest | PASS | 2/2 |

### Reception (bon de livraison) et entree en stock : Vert

Risques couverts : Stock entre deux fois, lots cumules, montant TTC du BL faux, double clic qui cree deux BL.

#### `audits/test-ecran-stock-entree-bl.js`

Nature : ecran ; familles : bilan, non-regression ; critique.

Resultat : **PASS**, bilan 14/14 OK, 27 s, le 2026-12-14 07:19.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit sans contrôle de péremption, deux grossistes  [16101516412113447093 51217123424022365243 51217123167082947316] |
| 2 | PASS | EN-06 : PMP après réception = ancien stock à l'ancien PMP + 10 au prix d'achat  [avant 14216, stock 3, obtenu 8748, attendu 8748] |
| 3 | PASS | EN-01 : BL entré en stock  [] |
| 4 | PASS | EN-01 : chaque lot garde sa propre quantité (5/3/2, et non le cumul 5/8/10)  [5/3/2] |
| 5 | PASS | EN-02 : BL du grossiste 2 supprimé |
| 6 | PASS | EN-02 : les lots du BL du grossiste 1 (même n°) restent  [3 lot(s) sur 3] |
| 7 | PASS | EN-02 : entrer le BL du grossiste 2 ne réécrit pas les lots du grossiste 1 (restes 1/3/2)  [1/3/2 ] |
| 8 | PASS | EN-02 : le BL du grossiste 2 entre ses propres 5 boîtes  [13 -> 18] |
| 9 | PASS | EN-03 : BL créé depuis un BLV : la ligne sans lot entre les 8 livrées, pas les 10 commandées  [18 -> 26 ] |
| 10 | PASS | EN-03 : quantité reçue et reliquat du BLV gardés (8/2)  [8/2] |
| 11 | PASS | EN-04 : premier poste : BL créé  [{"msg":"Opération effectuée avec success","nb":0,"data":[],"success":true,"count":1}] |
| 12 | PASS | EN-04 : second poste, même commande : refusé, un seul BL pour la commande  [1 BL ; {"msg":"Le bon de livraison de cette commande a déjà été créé (BL E2EA06D38176).","success":false}] |
| 13 | PASS | Aucune erreur JavaScript  [] |
| 14 | PASS | Données d'essai retirées, produit remis à l'identique  [3 / 3] |

#### `commande/test-creation-bl-0312.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 38/38 contrôles réussis, 22 s, le 2026-12-14 07:19.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : 3 produits en stock  [3] |
| 2 | PASS | 1366×768 : fenêtre entière dans l'écran, champ TTC en bas, visible  [{"entiere":true,"boutons":[{"t":"Enregistrer","dedans":true,"libre":true},{"t":"Annuler","dedans":true,"libre":true}],"ttcEnBas":true,"ttcVisible":true,"modale":true}] |
| 3 | PASS | 1366×768 : boutons « Enregistrer » et « Annuler » visibles et non recouverts  [[{"t":"Enregistrer","dedans":true,"libre":true},{"t":"Annuler","dedans":true,"libre":true}]] |
| 4 | PASS | 1366×768 : 9a, fenêtre modale (l'écran de commande dessous ne reçoit plus le clic)  [{"entiere":true,"boutons":[{"t":"Enregistrer","dedans":true,"libre":true},{"t":"Annuler","dedans":true,"libre":true}],"ttcEnBas":true,"ttcVisible":true,"modale":true}] |
| 5 | PASS | 1920×1080 : fenêtre entière dans l'écran, champ TTC en bas, visible  [{"entiere":true,"boutons":[{"t":"Enregistrer","dedans":true,"libre":true},{"t":"Annuler","dedans":true,"libre":true}],"ttcEnBas":true,"ttcVisible":true,"modale":true}] |
| 6 | PASS | 1920×1080 : boutons « Enregistrer » et « Annuler » visibles et non recouverts  [[{"t":"Enregistrer","dedans":true,"libre":true},{"t":"Annuler","dedans":true,"libre":true}]] |
| 7 | PASS | 1920×1080 : 9a, fenêtre modale (l'écran de commande dessous ne reçoit plus le clic)  [{"entiere":true,"boutons":[{"t":"Enregistrer","dedans":true,"libre":true},{"t":"Annuler","dedans":true,"libre":true}],"ttcEnBas":true,"ttcVisible":true,"modale":true}] |
| 8 | PASS | 1280×600 : fenêtre entière dans l'écran, champ TTC en bas, visible  [{"entiere":true,"boutons":[{"t":"Enregistrer","dedans":true,"libre":true},{"t":"Annuler","dedans":true,"libre":true}],"ttcEnBas":true,"ttcVisible":true,"modale":true}] |
| 9 | PASS | 1280×600 : boutons « Enregistrer » et « Annuler » visibles et non recouverts  [[{"t":"Enregistrer","dedans":true,"libre":true},{"t":"Annuler","dedans":true,"libre":true}]] |
| 10 | PASS | 1280×600 : 9a, fenêtre modale (l'écran de commande dessous ne reçoit plus le clic)  [{"entiere":true,"boutons":[{"t":"Enregistrer","dedans":true,"libre":true},{"t":"Annuler","dedans":true,"libre":true}],"ttcEnBas":true,"ttcVisible":true,"modale":true}] |
| 11 | PASS | 9a. Un clic sur l'écran du dessous n'ouvre rien et ne ferme pas la fenêtre |
| 12 | PASS | 9c. Curseur dans « NUMERO BL » à l'ouverture  [str_REF_LIVRAISON-inputEl] |
| 13 | PASS | 9c. Date du BL vide à l'ouverture  [{"date":null,"brut":"","ttc":"0 F CFA","couleur":"rgb(11, 79, 179)"}] |
| 14 | PASS | 9c. Champ « Montant TTC » bleu, à 0 F CFA à l'ouverture  [{"date":null,"brut":"","ttc":"0 F CFA","couleur":"rgb(11, 79, 179)"}] |
| 15 | PASS | 9c. Entrée : numéro → séquence → date → montant HT  [str_SEQ_CLIENT-inputEl → dt_DATE_LIVRAISON-inputEl → int_MHT-inputEl] |
| 16 | PASS | 9c. TTC affiché pour HT « 0 » et TVA «  »  [0 F CFA] |
| 17 | PASS | 9c. TTC affiché pour HT « 1250.5 » et TVA « 112.55 »  [1 364 F CFA] |
| 18 | PASS | 9c. TTC affiché pour HT « 1250.49 » et TVA « 112.45 »  [1 362 F CFA] |
| 19 | PASS | 9c. TTC affiché pour HT « 1000000 » et TVA « 180000 »  [1 180 000 F CFA] |
| 20 | PASS | 9c. TTC affiché pour HT « 15. » et TVA « 0 »  [15 F CFA] |
| 21 | PASS | 9c. TTC affiché pour HT « 0.5 » et TVA « 0.4 »  [1 F CFA] |
| 22 | PASS | 9c. TTC affiché pour HT « 12.5.3 » et TVA « 1 »  [Montant HT ou TVA invalide] |
| 23 | PASS | 9c. Entrée : montant HT → montant TVA  [int_TVA-inputEl] |
| 24 | PASS | 9c. Champ bleu = HT + TVA saisis, arrondis au franc comme en base  [16 056 F CFA / HT 14730.40 TVA 1325.55 (machine )] |
| 25 | PASS | 9c. Entrée sur la TVA : le curseur passe au bouton « Enregistrer »  [button-1181] |
| 26 | PASS | 9c. Sans date : rien n'est envoyé, la date est signalée, la fenêtre reste  [{"err":"<ul class=\"x-list-plain\"><li role=\"alert\">La date du BL est obligatoire</li></ul>","fen":true,"msg":false}] |
| 27 | PASS | 9c. Sans date : le curseur va dans la date  [dt_DATE_LIVRAISON-inputEl] |
| 28 | PASS | Bilan intermédiaire : aucun BL créé sans date |
| 29 | PASS | 9c. Date saisie, Entrée jusqu'au bouton puis Entrée : le BL est créé  [int_MHT-inputEl {"msg":"Opération effectuée avec success","nb":0,"data":[],"success":true,"count":3}] |
| 30 | PASS | Rapprochement : champ bleu = int_HTTC en base = HT + TVA  [14730\|1326\|16056\|2026-12-14 / 16 056 F CFA] |
| 31 | PASS | Rapprochement : date saisie = date en base  [2026-12-14 / 2026-12-14] |
| 32 | PASS | Rapprochement : liste des BL (TTC, HT, TVA) = base = champ bleu  [{"ttc":"16.056","ht":"14.730","tva":"1.326","date":"14/12/2026"}] |
| 33 | PASS | Bilan : +1 BL, +3 lignes de BL ; aucun lot, aucune entrée d'entrepôt, aucun mouvement  [{"t_bon_livraison":1,"t_bon_livraison_detail":3,"t_lot":0,"t_warehouse":0,"hmvtproduit":0,"mvttransaction":0}] |
| 34 | PASS | Bilan : une ligne de BL par ligne de commande (quantités 1, 4, 12 ; prix d'achat)  [12324066741006222:1:2350,12521161661002607:4:1175,1314362766008162:12:640 / 12324066741006222:1:2350,12521161661002607:4:1175,1314362766008162:12:640] |
| 35 | PASS | Bilan : commande close, ses 3 lignes en entrée en stock |
| 36 | PASS | Bilan : stock des produits inchangé (le BL n'est pas encore entré)  [12324066741006222=7/7,12521161661002607=8/8,1314362766008162=80/80 / 12324066741006222=7/7,12521161661002607=8/8,1314362766008162=80/80] |
| 37 | PASS | Aucune erreur JavaScript, aucune fenêtre du navigateur  [] |
| 38 | PASS | Jeu d'essai retiré, stock inchangé |

#### `achats/test-annulation-bl-ressaisie.js`

Nature : ecran ; familles : bilan, rapprochement ; critique.

Resultat : **PASS**, bilan 37/37 OK, 44 s, le 2026-12-14 07:20.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : deux produits sans mouvement récent, avec grossiste  [16101455252642781650, 16101516412113447093] |
| 2 | PASS | Précondition : le compte d'essai a le droit « retour complet du BL » |
| 3 | PASS | A1 : entrée en stock acceptée  [ok] |
| 4 | PASS | A1 entré : stock = avant + quantités du bon (2 et 3)  [attendu 4/6, base 4/6] |
| 5 | PASS | A2 (numéro « R- ») : entrée en stock acceptée  [ok] |
| 6 | PASS | A2 entré : stock = avant + quantités du bon (2 et 3)  [attendu 6/9, base 6/9] |
| 7 | PASS | A1 : retour complet enregistré, sans message d'erreur  [ok] |
| 8 | PASS | A1 retourné : stock = avant − quantités du bon (2 et 3)  [attendu 4/6, base 4/6] |
| 9 | PASS | B1 : entrée en stock acceptée  [ok] |
| 10 | PASS | B1 entré : stock = avant + quantités du bon (2 et 3)  [attendu 6/9, base 6/9] |
| 11 | PASS | B1 : retour complet enregistré, sans message d'erreur  [ok] |
| 12 | PASS | B1 retourné : stock = avant − quantités du bon (2 et 3)  [attendu 4/6, base 4/6] |
| 13 | PASS | B2 (même numéro que B1 annulé, quantités 3 et 1) : entrée en stock acceptée  [ok] |
| 14 | PASS | B2 entré : stock = avant + quantités du bon (3 et 1)  [attendu 7/7, base 7/7] |
| 15 | PASS | Produit 1 : une entrée par bon entré (A1, A2, B1, B2) avec sa quantité  [[{"type":"01","qte":2,"deb":2,"fin":4,"pkey":"E2E-ABL-A1-1","empl":"1"},{"type":"01","qte":2,"deb":4,"fin":6,"pkey":"E2E-ABL-A2-1","empl":"1"},{"type":"01","qte":2,"deb":4,"fin":6,"pkey":"E2E-ABL-B1-1","empl":"1"},{"type":"01","qte":3,"deb":4,"fin":7,"pkey":"E2E-ABL-B2-1","empl":"1"}]] |
| 16 | PASS | Produit 1 : un retour fournisseur par bon annulé (A1, B1) avec la quantité reçue  [[{"type":"09","qte":2,"deb":6,"fin":4,"pkey":"0d2db40f-e59e-4608-9b78-2e61586edad0","empl":"1"},{"type":"09","qte":2,"deb":6,"fin":4,"pkey":"eea04100-79f0-4199-83e9-bb9d6e08666d","empl":"1"}]] |
| 17 | PASS | Produit 1 : chaîne des mouvements sans rupture, sur l'emplacement 1  [["2>4","4>6","6>4","4>6","6>4","4>7"]] |
| 18 | PASS | Produit 2 : une entrée par bon entré (A1, A2, B1, B2) avec sa quantité  [[{"type":"01","qte":3,"deb":3,"fin":6,"pkey":"E2E-ABL-A1-2","empl":"1"},{"type":"01","qte":3,"deb":6,"fin":9,"pkey":"E2E-ABL-A2-2","empl":"1"},{"type":"01","qte":3,"deb":6,"fin":9,"pkey":"E2E-ABL-B1-2","empl":"1"},{"type":"01","qte":1,"deb":6,"fin":7,"pkey":"E2E-ABL-B2-2","empl":"1"}]] |
| 19 | PASS | Produit 2 : un retour fournisseur par bon annulé (A1, B1) avec la quantité reçue  [[{"type":"09","qte":3,"deb":9,"fin":6,"pkey":"cba7c369-368b-4811-a7d3-484be050bd3b","empl":"1"},{"type":"09","qte":3,"deb":9,"fin":6,"pkey":"f4d15310-facc-4bf2-95a3-1436e152a681","empl":"1"}]] |
| 20 | PASS | Produit 2 : chaîne des mouvements sans rupture, sur l'emplacement 1  [["3>6","6>9","9>6","6>9","9>6","6>7"]] |
| 21 | PASS | Stock final = départ + A2 + B2 (le BL annulé et sa ressaisie ne comptent qu'une fois)  [7/7 pour 2/3] |
| 22 | PASS | A1 : un seul retour fournisseur, actif, lignes = quantités reçues  [1\|enable\|2,3] |
| 23 | PASS | A1 : une seule contre-passation, même numéro, montant opposé  [1 E2EABL787468\|delete\|-30976] |
| 24 | PASS | A1 : quantités retournées notées sur les lignes du bon |
| 25 | PASS | B1 : un seul retour fournisseur, actif, lignes = quantités reçues  [1\|enable\|2,3] |
| 26 | PASS | B1 : une seule contre-passation, même numéro, montant opposé  [1 E2EABS787468\|delete\|-30976] |
| 27 | PASS | B1 : quantités retournées notées sur les lignes du bon |
| 28 | PASS | Caisse : la ligne des bons annulés est retirée, celle des ressaisies est présente (une chacune)  [A1=0,A2=1,B1=0,B2=1] |
| 29 | PASS | Lots de A1 (annulé) hors service  [actifs  / hors service P1=2,P2=3] |
| 30 | PASS | Lots de A2 (ressaisie « R- ») actifs, quantités du bon  [P1=2,P2=3] |
| 31 | PASS | Numéro S : lots de B1 (annulé) hors service, lots de B2 actifs avec ses quantités (3 et 1)  [actifs P1=3,P2=1 / hors service P1=2,P2=3] |
| 32 | PASS | Suivi (produit 1) : la ligne du produit affiche les entrées et retours de la base  [{"rang":0,"entree":9,"retour":4} base 9/4] |
| 33 | PASS | Suivi (produit 1) : détail du jour = base (entrées, retours, stock de début et de fin)  [{"entree":9,"retour":4,"init":2,"fin":7,"fenetre":"window-2431"} base 9/4/2/7] |
| 34 | PASS | Suivi (produit 2) : la ligne du produit affiche les entrées et retours de la base  [{"rang":0,"entree":10,"retour":6} base 10/6] |
| 35 | PASS | Suivi (produit 2) : détail du jour = base (entrées, retours, stock de début et de fin)  [{"entree":10,"retour":6,"init":3,"fin":7,"fenetre":"window-2566"} base 10/6/3/7] |
| 36 | PASS | Aucune erreur JavaScript  [] |
| 37 | PASS | Données d'essai retirées, produits remis |

#### `retours/test-creer-bl-double-clic.js`

Nature : ecran ; familles : rude ; critique.

Resultat : **PASS**, bilan 17/17 OK, 19 s, le 2026-12-14 07:20.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | A. Détail, double clic sur « CREER BON DE LIVRAISON » : une seule fenêtre  [1 fenêtre(s)] |
| 2 | PASS | A. Double clic sur « Enregistrer » : une seule requête creerbl  [{"envois":1,"grise":true,"message":""}] |
| 3 | PASS | A. « Enregistrer » grisé pendant l'envoi  [{"envois":1,"grise":true,"message":""}] |
| 4 | PASS | A. Aucune erreur JavaScript  [] |
| 5 | PASS | A — bilan : un seul BL, avec la référence saisie  [1 BL] |
| 6 | PASS | A — bilan : une ligne de BL par ligne de commande, quantités 2 et 3  [11455093275007209:2,11577796943006516:3 / 11455093275007209:2,11577796943006516:3] |
| 7 | PASS | A — bilan : commande close, ses deux lignes en entrée en stock  [ENTREE_STOCK,ENTREE_STOCK] |
| 8 | PASS | A — bilan : stock des produits inchangé (le BL n'est pas encore entré)  [11455093275007209=6,11577796943006516=4 / 11455093275007209=6,11577796943006516=4] |
| 9 | PASS | B. Liste, double clic sur l'icône : une seule fenêtre  [1 fenêtre(s)] |
| 10 | PASS | B. Double clic sur « Enregistrer » : une seule requête creerbl  [{"envois":1,"grise":true,"message":""}] |
| 11 | PASS | B. Aucune erreur JavaScript  [] |
| 12 | PASS | B — bilan : un seul BL, avec la référence saisie  [1 BL] |
| 13 | PASS | B — bilan : une ligne de BL par ligne de commande, quantités 2 et 3  [11455093275007209:2,11577796943006516:3 / 11455093275007209:2,11577796943006516:3] |
| 14 | PASS | B — bilan : commande close, ses deux lignes en entrée en stock  [ENTREE_STOCK,ENTREE_STOCK] |
| 15 | PASS | B — bilan : stock des produits inchangé (le BL n'est pas encore entré)  [11455093275007209=6,11577796943006516=4 / 11455093275007209=6,11577796943006516=4] |
| 16 | PASS | Aucune fenêtre du navigateur  [] |
| 17 | PASS | Jeu d'essai retiré, stock inchangé |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| ReceptionBlCoherenceTest | PASS | 2/2 |
| ReceptionBoiteCoherenceTest | PASS | 4/4 |
| ReceptionEcartCoherenceTest | PASS | 4/4 |
| PmpReceptionTest | PASS | 4/4 |
| EntreeStockEnLotCoherenceTest | PASS | 4/4 |
| MontantsBlCoherenceTest | PASS | 7/7 |
| PrixLigneBlCoherenceTest | PASS | 2/2 |
| ModificationBlCoherenceTest | PASS | 3/3 |

### Ajustements de stock : Vert

Risques couverts : Ajustement applique deux fois, sortie hors des lots, stock negatif.

#### `retours/test-ajustement-integrite.js`

Nature : api ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 9/9 OK, 3 s, le 2026-12-14 07:20.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Clôture : +5 appliqué (50 → 55), emplacement ajusté indiqué  [{"emplacement":"OFFICINE","msg":"L'opération effectuée avec success","emplacementId":"1","zone":"RAYON","success":true,"http":200} stock 55] |
| 2 | PASS | Seconde clôture : refusée (code ETAT, « déjà clôturé »), stock inchangé (55)  [{"msg":"Ajustement déjà clôturé : le stock n'a pas été corrigé une seconde fois.","code":"ETAT","success":false,"http":200} stock 55] |
| 3 | PASS | Deux clôtures simultanées : une seule appliquée (55 → 58)  [[true,null,false,"ETAT"] stock 58] |
| 4 | PASS | Ajustement clôturé : lignes ni modifiées, ni ajoutées, ni supprimées (code ETAT)  [["ETAT","ETAT","ETAT"]] |
| 5 | PASS | Annulation d'un ajustement clôturé : refusée (code ETAT), ajustement et lignes toujours en base, stock inchangé  [{"msg":"Ajustement clôturé : il ne se supprime pas (le stock a déjà été corrigé). Utilisez « Annuler » dans la liste des ajustements : le stock sera rendu par u] |
| 6 | PASS | Annulation d'un ajustement en cours : acceptée comme avant, stock inchangé  [{"msg":"Opération effectuée avec success","success":true,"http":200}] |
| 7 | PASS | Création rejouée avec le même X-Client-Ref : un seul ajustement, même réponse  [[{"lgAJUSTEMENTID":"63852e6e-8146-4398-a524-089ae2ac3d7e"},{"lgAJUSTEMENTID":"63852e6e-8146-4398-a524-089ae2ac3d7e"}]] |
| 8 | PASS | Clôture rejouée avec le même X-Client-Ref : même réponse (succès), appliquée une fois (58 → 59)  [[true,true] stock 59] |
| 9 | PASS | Jeu d'essai retiré, stock remis |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| EcartsInventaireCoherenceTest | PASS | 4/4 |

### Retours fournisseurs : Non joue (mode rapide)

Risques couverts : Retour rattache au mauvais BL, stock negatif, retour qui ne sort pas des lots.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| TableauRetourFournisseurTest | PASS | 4/4 |
| RetourFournisseurAttenteTest | PASS | 2/2 |

### Saisie des perimes : Vert

Risques couverts : Perime saisi au-dela du stock, cloture en erreur, analyse differente de la saisie.

#### `audits/test-ecran-saisie-perimes.js`

Nature : ecran ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 11/11 OK, 14 s, le 2026-12-14 07:21.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit sans lot en stock ni saisie en cours  [1651204529482006269 8058855 YODAFAR 200MCG CP B/50] |
| 2 | PASS | PE-02 : la ligne saisie hier (lot E2EPE1, 1) est dans la saisie en cours  [E2EPE1:1] |
| 3 | PASS | PE-04 : la ligne saisie par l'utilisateur du dépôt n'est pas dans la saisie de l'officine  [E2EPE1:1] |
| 4 | PASS | PE-01 : 4 du lot E2EPE1 puis 4 du lot E2EPE2 acceptés  [{"success":true} {"success":true}] |
| 5 | PASS | PE-01 : 3 de plus du lot E2EPE1 (total 12 pour 10 en stock) : refusé  [{"success":false,"message":"Cette ligne existe déjà avec quantité <span style='font-weight:900;'>5</span>\n La somme des quantités saisies pour ce produit (tous lots : 12) est supérieure au stock (10) ; E2EPE1:5:pending E2EPE2:4:pending E2EPE9:2:pending] |
| 6 | PASS | PE-01 / PE-04 : après la clôture, le stock de l'officine = 10 - 9 = 1 (jamais négatif, rien du dépôt)  [stock 1 ; Nombre de produit retiré:2] |
| 7 | PASS | PE-03 : les lots saisis perdent les boîtes retirées (E2EPE1 5 → 0, E2EPE2 5 → 1)  [0/1] |
| 8 | PASS | PE-04 : la ligne du dépôt reste en attente  [E2EPE1:5:delete E2EPE2:4:delete E2EPE9:2:pending] |
| 9 | PASS | PE-01 : stock insuffisant à la clôture : la ligne n'est pas retirée, l'écran le dit (produit, lot, quantités)  [stock 1 ; Nombre de produit retiré:0 1 ligne(s) non retirée(s) ; elles restent dans la saisie en cours : - 8058855 YODAFAR 200MCG CP B/50 (lot E2EPE2) : 3 à retirer, 1 en stock (stock insuffisant)] |
| 10 | PASS | Aucune erreur JavaScript  [] |
| 11 | PASS | Données d'essai retirées, stock remis  [0 / 0] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| SaisiePerimesRechercheCoherenceTest | PASS | 2/2 |
| SaisiePerimeEchecMessageCoherenceTest | PASS | 1/1 |

### Failles et usages malicieux sur le stock : Vert

Risques couverts : Quantite negative ou absurde acceptee, retour ou perime plus grand que le stock, double validation.

#### `validateur/test-rudes-stock.js`

Nature : ecran ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 26/26 OK, 82 s, le 2026-12-14 07:22.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : huit produits distincts sans lot ni saisie en cours, un grossiste  [8076422 3160920711145 3000000186732 8428252 8470633 8549530 8011960 5202419] |
| 2 | PASS | A1. Ligne valable PC −3 (stock 10) ajoutée  [{"msg":"L'opération effectuée avec success","data":{"lgAJUSTEMENTID":"66b43bb7-fd00-4943-8b05-8f2fedea4c70"},"success":true} ; 16512045442297963543/-3/is_Process] |
| 3 | PASS | A2. Quantité 0 sur PC : aucun effet en base (ligne PC −3 inchangée, aucune autre ligne)  [requête aucune ; 16512045442297963543/-3/is_Process] |
| 4 | PASS | A3. Quantité 0 : refus annoncé à l'écran (message)  [message « Quantité invalide Saisissez une quantité entière différente de 0 : positive pour ajouter au stock, négative pour en retirer. OK » ; requête aucune] |
| 5 | PASS | A4. Lettres « abc » sur PC : aucun effet en base  [requête aucune ; 16512045442297963543/-3/is_Process] |
| 6 | PASS | A5. Lettres « abc » : refus annoncé à l'écran (message)  [message « Quantité invalide Saisissez une quantité entière différente de 0 : positive pour ajouter au stock, négative pour en retirer. OK » ; requête aucune] |
| 7 | PASS | A5b. « +2 » sur PE : quantité acceptée (ligne PE +2)  [message « » ; 16512045442297963543/-3/is_Process ; 16512045458324558554/2/is_Process] |
| 8 | PASS | A6b. PD −8 (stock 10) : ligne acceptée à la saisie  [{"msg":"L'opération effectuée avec success","data":{"lgAJUSTEMENTID":"66b43bb7-fd00-4943-8b05-8f2fedea4c70"},"success":t ; 16512045442297963543/-3/is_Process ; 16512045452435131506/-8/is_Process ; 16512045458324558554/2/is_Process] |
| 9 | PASS | A6. Stock inchangé avant la clôture  [10/10/10] |
| 10 | PASS | A7. Double clic sur « Clôturer » : une seule clôture envoyée (ou la seconde refusée), clôture acceptée  [PUT envoyés 1 ; {"emplacement":"OFFICINE","msg":"Cloture effectuee, mais 1 ligne(s) N'ONT PAS ete appliquees :<br>- 8011960 ALBACT 200MG CP B/10 : stock insuffisant (5 en stock, ajustement de -8)","emplacementId":"1"] |
| 11 | PASS | A8. PA −999999 (stock 10) : stock jamais négatif  [stock PA 10 → 10] |
| 12 | PASS | A9. PB −15 (stock 10) : stock jamais négatif  [stock PB 10 → 10] |
| 13 | PASS | A10. PA et PB refusés clairement (message à l'ajout ou à la clôture)  [ajout PA « Stock insuffisant Le stock de ce produit est de 10 : il ne permet pas de retirer 999999 unite(s). Corrigez la quantite avant d'ajouter le produit. OK » ; ajout PB « Stock insuffisant Le stock de ce produit est de 10 : il ne permet pas de retirer 15 unite(s). Corrigez la quantite avant d'ajouter le produit. OK » ; clôture « Cloture partielle Cloture effectuee, mais 1 ligne(s) N'ONT PAS e] |
| 14 | PASS | A10b. PD −8 saisi sur un stock de 10 tombé à 5 avant la clôture : stock jamais négatif, ligne refusée et nommée, aucun mouvement  [stock PD 10 → 5 → 5 ; aucun ; clôture « Cloture partielle Cloture effectuee, mais 1 ligne(s) N'ONT PAS ete appliquees : - 8011960 ALBACT 200MG CP B/10 : stock insuffisant (5 en stock, ajustement de -8) OK »] |
| 15 | PASS | A10c. BILAN PE : stock 10 → 12, un seul mouvement de +2  [stock PE 12 ; 08/2/10/12] |
| 16 | PASS | A11. BILAN PC : stock 10 → 7 (une seule application)  [stock PC 10 → 7] |
| 17 | PASS | A12. BILAN PC : un seul mouvement 07, −3, 10 → 7  [07/-3/10/7] |
| 18 | PASS | A13. BILAN PA / PB : aucun mouvement de stock  [PA aucun ; PB aucun] |
| 19 | PASS | A14. Un seul ajustement écrit pour l'écran  [enable/ZZRUDE-AJ] |
| 20 | PASS | B1. Retour PR ×5 pour 3 en stock (6 reçues au BL) : refusé, message clair  [{"msg":"Stock disponible insuffisant : 3 en stock, 5 à retourner.","success":false,"total":0} ; « Error Message Stock disponible insuffisant : 3 en stock, 5 à retourner. OK »] |
| 21 | PASS | B2. Retour PS ×8 pour 6 reçues au BL (20 en stock) : refusé, message clair  [{"msg":"Quantité à retourner (8) supérieure à la quantité reçue sur ce BL (6).","success":false,"total":0} ; « Error Message Quantité à retourner (8) supérieure à la quantité reçue sur ce BL (6). OK »] |
| 22 | PASS | B3. BILAN retours : aucun retour écrit, stocks inchangés (PR 3, PS 20), aucun mouvement  [retours 0 ; stocks 3/20 ; aucun ; aucun] |
| 23 | PASS | C1. 12 périmés saisis pour 10 en stock : refusé, message clair (supérieure au stock, stock 10)  [{"success":false,"message":"La quantité à retirer est supérieure à celle en stock<br> Vous pouvez faire un ajustement d ; « Infos La quantité à retirer est supérieure à celle en stock Vous pouvez faire un ajustement du stock Quantité en stock 10 OK »] |
| 24 | PASS | C2. BILAN périmés : aucune ligne de saisie, stock 10, aucun mouvement  [0 ligne(s) ; stock 10 ; aucun] |
| 25 | PASS | Aucune erreur JavaScript  [] |
| 26 | PASS | Données d'essai retirées, stocks remis  [0/0 0/0 -1/-1 0/0 0/0 0/0 1/1 0/0] |

## Campagne : Transverse

### Sens des mouvements de stock (donnees neuves, tous les sens) : Rouge

Risques couverts : Un destockage qui incremente, un stockage qui decremente, une chaine de mouvements rompue.

Points :
- validateur/invariants-base.js : 2/3 ECHEC ; La periode contient des mouvements de stock a juger  []

#### `validateur/invariants-base.js` (PORTEE=campagne)

Nature : base ; familles : coherence, bilan ; critique.

Resultat : **FAIL**, bilan 2/3 ECHEC, 1 s, le 2026-12-14 08:04.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | **FAIL** | La periode contient des mouvements de stock a juger  [] |
| 2 | PASS | Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (0 mouvements)  [aucune rupture] |
| 3 | PASS | Aucun stock negatif parmi les produits mouvementes  [0 ] |

### Activite globale d'une officine (plusieurs postes en meme temps) : Non joue (mode rapide)

Risques couverts : Erreur serveur ou blocage quand plusieurs caisses vendent les memes articles, ventes perdues.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

### Parcours de tous les ecrans du menu, erreurs JavaScript : Non joue (mode rapide)

Risques couverts : Ecran qui ne s'ouvre pas ou se dessine vide, erreur JavaScript, erreur serveur 500.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

### Balayage d'ergonomie de tous les menus (Firefox, 1280x600 et 1366x768) : Orange

Risques couverts : Bouton cache par une barre de defilement, icone rognee, defilement horizontal, ecran qui ne remplit pas sa zone au premier affichage, erreur JavaScript : defauts du 14/12 que la campagne ne voyait pas (Chromium sans fenetre ne dessine pas les barres de defilement).

Points :
- validateur/test-balayage-ergonomie.js : 193/323 ECHEC ; [firefox 1280x600] ACCUEIL (ouvert a la connexion, compte du test)  [Premier premier-affichage : ecran dashboard (depasse le bas de la fenetre de 95 px)] ; [firefox 1280x600] SERVICE CLIENT > Liste des ventes dépots  [Bouton bouton-cache : bouton « rechercher » (visible 0x15 sur 92x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actua ; [firefox 1280x600] SERVICE CLIENT > Attribution fonds de caisse  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton 

#### `validateur/test-balayage-ergonomie.js`

Nature : ecran ; familles : ergonomie, non-regression ; non critique.

Resultat : **FAIL**, bilan 193/323 ECHEC, 800 s, le 2026-12-14 07:59.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | **FAIL** | [firefox 1280x600] ACCUEIL (ouvert a la connexion, compte du test)  [Premier premier-affichage : ecran dashboard (depasse le bas de la fenetre de 95 px)] |
| 2 | **FAIL** | [firefox 1280x600] SERVICE CLIENT > Liste des ventes dépots  [Bouton bouton-cache : bouton « rechercher » (visible 0x15 sur 92x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran ventehistoriquedepotmanager (depasse le bas de la fenetre de 91 px) ; Defilement defilement-horizontal : barre d'outils top (contenu 1489 pour 1170)] |
| 3 | PASS | [firefox 1280x600] SERVICE CLIENT > Ouverture/clôture caisse |
| 4 | **FAIL** | [firefox 1280x600] SERVICE CLIENT > Attribution fonds de caisse  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran ouverturecaisseempmanager (depasse le bas de la fenetre de 121 px)] |
| 5 | PASS | [firefox 1280x600] SERVICE CLIENT > Pre-vente |
| 6 | PASS | [firefox 1280x600] SERVICE CLIENT > Ventes |
| 7 | PASS | [firefox 1280x600] SERVICE CLIENT > Vente dépôt |
| 8 | PASS | [firefox 1280x600] SERVICE CLIENT > Vente terminées |
| 9 | PASS | [firefox 1280x600] SERVICE CLIENT > Analyse Posologie |
| 10 | PASS | [firefox 1280x600] SERVICE CLIENT > Liste des ventes annulées |
| 11 | PASS | [firefox 1280x600] SERVICE CLIENT > Proforma |
| 12 | PASS | [firefox 1280x600] SERVICE CLIENT > Ordonnancier |
| 13 | PASS | [firefox 1280x600] SERVICE CLIENT > Rappels traitement |
| 14 | **FAIL** | [firefox 1280x600] SERVICE CLIENT > Liste des avoirs  [Defilement defilement-horizontal : barre d'outils top (contenu 1277 pour 1207)] |
| 15 | **FAIL** | [firefox 1280x600] SERVICE CLIENT > Suivi dossier client  [Bouton bouton-cache : bouton « Rechercher » (visible 27x32 sur 124x32, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Exporter Excel » (visible 80x32 sur 144x32) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : barre d'outils top (contenu 1299 pour 1235)] |
| 16 | PASS | [firefox 1280x600] SERVICE CLIENT > Historique ordonnancier |
| 17 | PASS | [firefox 1280x600] SERVICE CLIENT > Points fidélité |
| 18 | PASS | [firefox 1280x600] SERVICE CLIENT > Ventes en cours de saisie et saisies interrompues |
| 19 | **FAIL** | [firefox 1280x600] SERVICE CLIENT > Contre-indications  [Bouton bouton-cache : bouton « Nouvelle règle » (visible 0x12 sur 93x24, centre designe : form-2963_header) ; Defilement defilement-horizontal : barre d'outils top (contenu 934 pour 704)] |
| 20 | **FAIL** | [firefox 1280x600] SERVICE CLIENT > Journal des ventes en saisie  [Bouton bouton-cache : bouton « Rechercher » (visible 94x12 sur 94x24, centre designe : toolbar-3023-innerCt) ; Bouton bouton-cache : bouton « Contrôle complet » (visible 109x12 sur 109x24, centre designe : toolbar-3023-innerCt) ; Bouton bouton-cache : bouton « Imprimer » (visible 84x12 sur 84x24, centre designe : toolbar-3023-innerCt) ; Bouton bouton-cache : bouton « Export CSV » (visible 85x12 sur 92x24, centre designe : toolbar-3023-innerCt) ; Bouton bouton-cache : bouton « Créer un inventaire » (visible 0x12 sur 120x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : barre d'outils jsvBarre (contenu 1352 pour 1217)] |
| 21 | PASS | [firefox 1280x600] SERVICE CLIENT > Produits rétirés et ventes abandonnées |
| 22 | **FAIL** | [firefox 1280x600] SERVICE CLIENT > Interactions  [Bouton bouton-cache : bouton « Nouveau couple » (visible 35x12 sur 103x24, centre designe : interactionsmedicaments-3133-innerCt) ; Defilement defilement-horizontal : barre d'outils top (contenu 772 pour 704)] |
| 23 | PASS | [firefox 1280x600] GESTION COURANTE > Liste des Bons par Organisme |
| 24 | PASS | [firefox 1280x600] GESTION COURANTE > Ticket Z |
| 25 | PASS | [firefox 1280x600] GESTION COURANTE > Mouvements de Caisse |
| 26 | **FAIL** | [firefox 1280x600] GESTION COURANTE > Visualisation de la caisse  [Bouton bouton-cache : bouton « rechercher » (visible 92x12 sur 92x24, centre designe : toolbar-3408-innerCt) ; Bouton bouton-cache : bouton « Exporter » (visible 0x12 sur 101x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : barre d'outils top (contenu 1314 pour 1207)] |
| 27 | **FAIL** | [firefox 1280x600] GESTION COURANTE > Liste de Caisse  [Bouton bouton-cache : bouton « rechercher » (visible 92x12 sur 92x24, centre designe : toolbar-3468-innerCt) ; Bouton bouton-cache : bouton « imprimer » (visible 19x12 sur 83x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Exporter » (visible 0x12 sur 101x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : barre d'outils top (contenu 1380 pour 1207)] |
| 28 | PASS | [firefox 1280x600] GESTION COURANTE > Gestion Caisse |
| 29 | PASS | [firefox 1280x600] GESTION COURANTE > Balance Vente/Caisse2 |
| 30 | **FAIL** | [firefox 1280x600] GESTION COURANTE > Liste des bons  [Icone icone-rognee : icone « Voir le detail des produits » (grille facturesubrogatoire) (visible 15x24 sur 24x24)] |
| 31 | **FAIL** | [firefox 1280x600] GESTION COURANTE > Liste des articles vendus récap  [Icone icone-rognee : icone « Voir le detail des produits » (grille articlevendurecapitulatif) (visible 16x24 sur 24x24) ; Defilement defilement-horizontal : barre d'outils top (contenu 1219 pour 1207)] |
| 32 | PASS | [firefox 1280x600] GESTION COURANTE > Liste des articles vendus |
| 33 | PASS | [firefox 1280x600] FACTURATION > Liste des Différés Client |
| 34 | PASS | [firefox 1280x600] FACTURATION > Gestion des différés |
| 35 | **FAIL** | [firefox 1280x600] FACTURATION > Factures  [Icone icone-rognee : icone « Régler Facture » (grille facturemanager) (visible 15x24 sur 24x24)] |
| 36 | **FAIL** | [firefox 1280x600] FACTURATION > Liste des Reglements  [Icone icone-rognee : icone « Re-imprimer le ticket » (grille reglementmanager) (visible 15x24 sur 24x24)] |
| 37 | PASS | [firefox 1280x600] FACTURATION > Liste des dossiers en attente de facturation |
| 38 | PASS | [firefox 1280x600] FACTURATION > Le récapitulatif par compte organisme |
| 39 | **FAIL** | [firefox 1280x600] FACTURATION > Factures Compagnies Ass  [Icone icone-rognee : icone « Supprimer  » (grille groupeInvoices) (visible 15x24 sur 24x24)] |
| 40 | PASS | [firefox 1280x600] FACTURATION > Factures provisoires |
| 41 | PASS | [firefox 1280x600] FACTURATION > En-tête des factures |
| 42 | **FAIL** | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Emplacements/Depot  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran emplacement (depasse le bas de la fenetre de 121 px)] |
| 43 | PASS | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Liste des clients désactivés |
| 44 | **FAIL** | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Balance agée détaillée  [Icone icone-rognee : icone « Mettre un dossier de ce tiers payant en litige » (grille balanceagee_detail) (visible 15x24 sur 24x24)] |
| 45 | PASS | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Liste des tiers payants désactivés |
| 46 | **FAIL** | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Groupe et Compagnie d'Ass  [Icone icone-rognee : icone « Supprimer » (grille groupetierspayant) (visible 15x24 sur 24x24)] |
| 47 | PASS | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Balance agée récapitulatif |
| 48 | **FAIL** | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Grille de Remise  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran grilleremisemanager (depasse le bas de la fenetre de 101 px)] |
| 49 | **FAIL** | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Tiers-payants  [Bouton bouton-cache : bouton « Cr er » (visible 62x12 sur 62x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « rechercher » (visible 92x12 sur 92x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Imprimer » (visible 84x12 sur 84x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Importer » (visible 81x12 sur 81x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Exporter CSV » (visible 104x12 sur 104x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Exporter EXCEL » (visible 116x12 sur 116x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Verifier l'importation » (visible 54x12 sur 147x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Mise jour s lective » (visible 0x12 sur 144x24, centre designe : hors fenetre) ; Icone] |
| 50 | PASS | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Remises |
| 51 | **FAIL** | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Clients  [Icone icone-rognee : icone « Fiche client (allergies, mesures, consommation) » (grille Gestion des Clients) (visible 17x24 sur 24x24)] |
| 52 | PASS | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Depot carnet |
| 53 | **FAIL** | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Gestion depots extensions  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « TERMINER LA VENTE » (visible 374x0 sur 374x42, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « METTRE EN ATTENTE » (visible 374x0 sur 374x38, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « AFFICHER NET A PAYER » (visible 374x0 sur 374x38, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « RETOUR » (visible 374x0 sur 374x38, centre designe : hors fenetre)] |
| 54 | **FAIL** | [firefox 1280x600] GESTION DES TIERS-PAYANTS > Catégorie Client  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran categorymanager (depasse le bas de la fenetre de 101 px)] |
| 55 | PASS | [firefox 1280x600] MENU PHARMACIEN > Ventes modifiées |
| 56 | PASS | [firefox 1280x600] MENU PHARMACIEN > Fichier Journal |
| 57 | **FAIL** | [firefox 1280x600] MENU PHARMACIEN > Articles en sur-stock  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran SurStock (depasse le bas de la fenetre de 91 px)] |
| 58 | PASS | [firefox 1280x600] MENU PHARMACIEN > Synchronisations des terminaux |
| 59 | **FAIL** | [firefox 1280x600] MENU PHARMACIEN > Chiffre d'affaires par grossiste  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran statistiqueProvider (depasse le bas de la fenetre de 91 px)] |
| 60 | **FAIL** | [firefox 1280x600] MENU PHARMACIEN > Chiffre d'affaires par emplacement  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran statistiqueRayons (depasse le bas de la fenetre de 191 px)] |
| 61 | PASS | [firefox 1280x600] MENU PHARMACIEN > Mouchard prix de vente |
| 62 | PASS | [firefox 1280x600] MENU PHARMACIEN > Gestion des surstocks |
| 63 | PASS | [firefox 1280x600] GESTION DES COMMANDES > Suggestion de reappro. |
| 64 | **FAIL** | [firefox 1280x600] GESTION DES COMMANDES > Prévisions  [Bouton bouton-cache : bouton « Valeurs par défaut » (visible 129x0 sur 129x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Enregistrer » (visible 100x0 sur 100x24, centre designe : hors fenetre)] |
| 65 | **FAIL** | [firefox 1280x600] GESTION DES COMMANDES > Tableau de bord commande  [Defilement defilement-horizontal : zone de contenu (largeur 1267 pour 1247) ; Premier premier-affichage : ecran tableaubordcommande (ecran plus petit que sa zone alors que son contenu ne tient pas (contenu qui defile) : 1247x123 dans une zone de 1247x499)] |
| 66 | PASS | [firefox 1280x600] GESTION DES COMMANDES > Pré-saisie des BL |
| 67 | **FAIL** | [firefox 1280x600] GESTION DES COMMANDES > Commande en cours  [Icone icone-rognee : icone « ENVOI PAR PHARMAML » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Créer le bon de livraisson » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Imprimer » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Importer la reponse du grossiste » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Réconcilier les produits non reconnus » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Generer le fichier CSV de la commande » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre ] |
| 68 | PASS | [firefox 1280x600] GESTION DES COMMANDES > Péremptions courtes |
| 69 | PASS | [firefox 1280x600] GESTION DES COMMANDES > Extranets grossistes |
| 70 | PASS | [firefox 1280x600] GESTION DES COMMANDES > Gestion des entrées |
| 71 | PASS | [firefox 1280x600] GESTION DES COMMANDES > Correspondance grossistes |
| 72 | PASS | [firefox 1280x600] GESTION DES COMMANDES > Pointer BL et avoirs |
| 73 | **FAIL** | [firefox 1280x600] GESTION DES COMMANDES > Etat de contrôle Achats  [Icone icone-rognee : icone « Reediter les etiquettes de cette entree en stock » (grille Etat de controle des achats) (visible 1x24 sur 24x24, centre designe : gridview-8191)] |
| 74 | **FAIL** | [firefox 1280x600] GESTION DES COMMANDES > Retour fournisseur  [Icone icone-rognee : icone « action » (grille Liste des retours fournisseurs) (visible 13x16 sur 16x16) ; Icone icone-rognee : icone « Imprimer le retour » (grille Liste des retours fournisseurs) (visible 0x24 sur 24x24, centre designe : retoursfournisseur-8423-body)] |
| 75 | PASS | [firefox 1280x600] GESTION DES COMMANDES > Liste des Lots |
| 76 | **FAIL** | [firefox 1280x600] GESTION DES COMMANDES > Unites Gratuites  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre)] |
| 77 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Gestion des doublons  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran doublons (depasse le bas de la fenetre de 101 px)] |
| 78 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Retour dépot  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran retourdepot (depasse le bas de la fenetre de 101 px)] |
| 79 | PASS | [firefox 1280x600] GESTION DU STOCK > Fiche Article |
| 80 | PASS | [firefox 1280x600] GESTION DU STOCK > Produits par code géo |
| 81 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Liste Articles Désactivés  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran familledisablemanager (depasse le bas de la fenetre de 280 px)] |
| 82 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Suivi mouvement article2  [Bouton bouton-cache : bouton « rechercher » (visible 92x12 sur 92x24, centre designe : toolbar-9089-innerCt) ; Bouton bouton-cache : bouton « imprimer » (visible 55x12 sur 83x24, centre designe : toolbar-9089-innerCt) ; Defilement defilement-horizontal : barre d'outils top (contenu 1235 pour 1207)] |
| 83 | PASS | [firefox 1280x600] GESTION DU STOCK > Suivi mouvement article |
| 84 | PASS | [firefox 1280x600] GESTION DU STOCK > Evaluation des ventes |
| 85 | PASS | [firefox 1280x600] GESTION DU STOCK > Articles invendus |
| 86 | PASS | [firefox 1280x600] GESTION DU STOCK > Etat de stock |
| 87 | PASS | [firefox 1280x600] GESTION DU STOCK > LISTE DES PRODUITS ANNULES EN INVENTAIRE |
| 88 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Travaux d'Inventaire  [Bouton bouton-cache : bouton « Cr er inventaire » (visible 121x12 sur 121x24, centre designe : toolbar-9586-innerCt) ; Bouton bouton-cache : bouton « Cr er inventaire unitaire » (visible 167x12 sur 167x24, centre designe : toolbar-9586-innerCt) ; Bouton bouton-cache : bouton « Importer CSV inventaire » (visible 164x12 sur 164x24, centre designe : toolbar-9586-innerCt) ; Bouton bouton-cache : bouton « Effacer » (visible 53x12 sur 53x24, centre designe : toolbar-9586-innerCt) ; Defilement defilement-horizontal : barre d'outils top (contenu 1252 pour 1207)] |
| 89 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Comparaison stock article  [Icone icone-rognee : icone « Detail sur l'article » (grille gridpanel) (visible 17x24 sur 24x24)] |
| 90 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Ajustement du Stock  [Bouton bouton-cache : bouton « Ajustement rayon » (visible 130x15 sur 130x24) ; Bouton bouton-cache : bouton « Ajustement reserve » (visible 139x15 sur 139x24) ; Bouton bouton-cache : bouton « rechercher » (visible 92x15 sur 92x24) ; Bouton bouton-cache : bouton « Imprimer » (visible 58x15 sur 84x24) ; Bouton bouton-cache : bouton « CSV » (visible 0x15 sur 53x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Excel » (visible 0x15 sur 60x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Suggestion » (visible 0x15 sur 93x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Inventaire » (visible 0x15 sur 88x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : barre d'outils top (contenu 1575 pour 1207)] |
| 91 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Gestion des périmés  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran perime (depasse le bas de la fenetre de 101 px)] |
| 92 | PASS | [firefox 1280x600] GESTION DU STOCK > Saisie de produits périmés |
| 93 | PASS | [firefox 1280x600] GESTION DU STOCK > Recherche produits perimes |
| 94 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Périmés rétirés du stock  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran perimeremovetostock (depasse le bas de la fenetre de 101 px)] |
| 95 | PASS | [firefox 1280x600] GESTION DU STOCK > Étiquettage Pro |
| 96 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Gestion étiquette  [Icone icone-rognee : icone « Supprimer une etiquette » (grille etiquette) (visible 16x24 sur 24x24)] |
| 97 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Gestion des réserves  [Bouton bouton-cache : bouton « rechercher » (visible 74x12 sur 74x24, centre designe : toolbar-10548-innerCt) ; Bouton bouton-cache : bouton « Suggestions de reappro de la reserve » (visible 219x12 sur 219x24, centre designe : toolbar-10548-innerCt) ; Bouton bouton-cache : bouton « Suggestions de reappro du rayon » (visible 197x12 sur 197x24, centre designe : toolbar-10548-innerCt) ; Bouton bouton-cache : bouton « Suggestion sur tout le resultat » (visible 180x12 sur 180x24, centre designe : toolbar-10548-innerCt) ; Bouton bouton-cache : bouton « Suggestion sur la selection » (visible 161x12 sur 161x24, centre designe : toolbar-10548-innerCt) ; Bouton bouton-cache : bouton « Tout decocher » (visible 92x12 sur 92x24, centre designe : toolbar-10548-innerCt) ; Defilement defilement-horizontal : barre d'outils top (contenu 1198 pour 1185)] |
| 98 | PASS | [firefox 1280x600] GESTION DU STOCK > Valorisation du stock |
| 99 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Gerer Code Gestion  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran codegestionmanager (depasse le bas de la fenetre de 101 px)] |
| 100 | **FAIL** | [firefox 1280x600] GESTION DU STOCK > Optimisation quantite  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran optimisationquantitemanager (depasse le bas de la fenetre de 101 px)] |
| 101 | PASS | [firefox 1280x600] GESTION DU STOCK > Suivi mouvement article complet |
| 102 | PASS | [firefox 1280x600] GESTION DU STOCK > Evolution Stock |
| 103 | PASS | [firefox 1280x600] GESTION DES FICHIERS > Identification Pharmacie |
| 104 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Paramétrage général  [Icone icone-rognee : icone « Editer une parametre » (grille parametermanager) (visible 15x24 sur 24x24)] |
| 105 | PASS | [firefox 1280x600] GESTION DES FICHIERS > Menu personnel |
| 106 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Emplacement  [Icone icone-rognee : icone « Désactiver / Réactiver cet emplacement » (grille zonegeographiquemanager) (visible 15x24 sur 24x24)] |
| 107 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Gerer medecin  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran medecinmanager (depasse le bas de la fenetre de 101 px)] |
| 108 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Gerer les DCI  [Icone icone-rognee : icone « Delete Plant » (grille Gestion DCI) (visible 17x24 sur 24x24)] |
| 109 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Gerer Ville  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Supprimer une ville » (grille Gestion des Villes) (visible 15x24 sur 24x24) ; Premier premier-affichage : ecran villemanager (depasse le bas de la fenetre de 101 px)] |
| 110 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Groupe famille  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran groupefamillemanager (depasse le bas de la fenetre de 101 px)] |
| 111 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Gerer workflow remise  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Modifier » (grille Gestion des Work flow remise articles) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Supprimer » (grille Gestion des Work flow remise articles) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran workflowremisearticlemanager (depasse le bas de la fenetre de 101 px) ; Defilement defilement-horizontal : zone de contenu (largeur 1383 pour 1247)] |
| 112 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Gerer Famille  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Supprimer » (grille Gestion des Familles) (visible 15x24 sur 24x24) ; Premier premier-affichage : ecran famillearticlemanager (depasse le bas de la fenetre de 101 px)] |
| 113 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Gerer Motif Retour  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Supprimer » (grille Gestion des motifs - retours fournisseurs) (visible 15x24 sur 24x24) ; Premier premier-affichage : ecran motifretourmanager (depasse le bas de la fenetre de 101 px)] |
| 114 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Gerer Ayant Droit  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Désactiver / Réactiver cet ayant droit » (grille Gestion des Ayants droits) (visible 15x24 sur 24x24) ; Premier premier-affichage : ecran ayantdroitmanager (depasse le bas de la fenetre de 101 px)] |
| 115 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Groupe grossistes  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran groupegrossistes (depasse le bas de la fenetre de 91 px)] |
| 116 | **FAIL** | [firefox 1280x600] GESTION DES FICHIERS > Gerer Grossistes  [Icone icone-rognee : icone « Detail Grossiste » (grille Gestion des Grossistes) (visible 16x24 sur 24x24) ; Icone icone-rognee : icone « Modifier » (grille Gestion des Grossistes) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Désactiver / Réactiver ce grossiste » (grille Gestion des Grossistes) (visible 0x24 sur 24x24, centre designe : hors fenetre)] |
| 117 | PASS | [firefox 1280x600] GESTION DES FICHIERS > Modèles de ticket |
| 118 | **FAIL** | [firefox 1280x600] RETROCESSION > Retrocession  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran retrocessionmanager (depasse le bas de la fenetre de 121 px)] |
| 119 | **FAIL** | [firefox 1280x600] RETROCESSION > Gestion des confrères  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran confreremanager (depasse le bas de la fenetre de 121 px)] |
| 120 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Rapport de Gestion2  [Premier premier-affichage : ecran managementreport (depasse le bas de la fenetre de 21 px) ; Defilement defilement-horizontal : zone de contenu (largeur 1297 pour 1247)] |
| 121 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Pilotage de l'officine  [Bouton bouton-cache : onglet « Achats / Ventes » (visible 81x33 sur 148x33) ; Bouton bouton-cache : onglet « À suivre » (visible 0x33 sur 100x33, centre designe : hors fenetre) ; Bouton bouton-cache : onglet « Rentabilité » (visible 0x33 sur 118x33, centre designe : hors fenetre)] |
| 122 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Rapport de Gestion  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran RapportGestions (depasse le bas de la fenetre de 91 px)] |
| 123 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > PRESENTATION COMPTE D'EXPLOITATION  [Defilement defilement-horizontal : zone de contenu (largeur 1359 pour 1247)] |
| 124 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Chiffre d'Affaires 20/80  [Bouton bouton-cache : bouton « rechercher » (visible 57x12 sur 92x24, centre designe : toolbar-12970-innerCt) ; Bouton bouton-cache : bouton « suggestion » (visible 0x12 sur 92x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : barre d'outils top (contenu 1342 pour 1207)] |
| 125 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Activité des équipes |
| 126 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Fréquentation officine |
| 127 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Statistiques sur les unités vendues  [Bouton bouton-cache : bouton « rechercher » (visible 68x12 sur 92x24, centre designe : toolbar-13333-innerCt) ; Bouton bouton-cache : bouton « imprimer » (visible 0x12 sur 83x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran statistiqueuniteventemanager (depasse le bas de la fenetre de 91 px) ; Defilement defilement-horizontal : barre d'outils top (contenu 1305 pour 1182)] |
| 128 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Tableau bord pharmacien |
| 129 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Statistiques des ventes |
| 130 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Statistiques rupture stock |
| 131 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Comparaison chiffre d'affaire des familles |
| 132 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Activité opérateurs |
| 133 | PASS | [firefox 1280x600] ANALYSE DE GESTION > BFR |
| 134 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Suivi remise |
| 135 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > STATISTIQUE ANNUEL CA  [Premier premier-affichage : ecran caannuel (depasse le bas de la fenetre de 121 px)] |
| 136 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > STATISTIQUE ANNUEL DES ACHATS  [Premier premier-affichage : ecran achatannuel (depasse le bas de la fenetre de 121 px)] |
| 137 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Statistique sur TVA2 |
| 138 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Statistiques sur TVA |
| 139 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Evolution mensuelle ventes Client  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran venteavoirclientkmanager (depasse le bas de la fenetre de 91 px)] |
| 140 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Achats Mensuels Produits  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran achatproduitManager (depasse le bas de la fenetre de 91 px)] |
| 141 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Achats Mensuels Fournisseurs  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Voir graphe » (grille achatfour-grid) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran achatfourManager (depasse le bas de la fenetre de 91 px)] |
| 142 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Evolution mensuelle ventes Société  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Voir graphe » (grille ventesociete-grid) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran ventesocieteManager (depasse le bas de la fenetre de 91 px)] |
| 143 | PASS | [firefox 1280x600] ANALYSE DE GESTION > Analyse article |
| 144 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Classification ABC des produits  [Bouton bouton-cache : bouton « Rechercher » (visible 94x12 sur 94x24, centre designe : toolbar-15745-innerCt) ; Bouton bouton-cache : bouton « Recalculer classification » (visible 163x12 sur 163x24, centre designe : toolbar-15745-innerCt) ; Bouton bouton-cache : bouton « Appliquer aux fiches » (visible 144x12 sur 144x24, centre designe : toolbar-15745-innerCt) ; Bouton bouton-cache : bouton « Courbe évolution » (visible 127x12 sur 127x24, centre designe : toolbar-15745-innerCt) ; Bouton bouton-cache : bouton « Paramétrer les classes » (visible 103x12 sur 155x24, centre designe : toolbar-15745-innerCt) ; Defilement defilement-horizontal : barre d'outils top (contenu 1259 pour 1207)] |
| 145 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Gestion des gardes  [Bouton bouton-cache : bouton « Effacer les filtres » (visible 118x0 sur 118x24, centre designe : hors fenetre)] |
| 146 | **FAIL** | [firefox 1280x600] ANALYSE DE GESTION > Feuille de match  [Bouton bouton-cache : bouton « Rechercher » (visible 94x12 sur 94x24, centre designe : toolbar-16093-innerCt) ; Bouton bouton-cache : bouton « Imprimer » (visible 107x12 sur 107x24, centre designe : toolbar-16093-innerCt) ; Bouton bouton-cache : bouton « Exporter » (visible 103x12 sur 103x24, centre designe : toolbar-16093-innerCt) ; Bouton bouton-cache : bouton « Créer suggestion » (visible 148x12 sur 148x24, centre designe : toolbar-16093-innerCt) ; Bouton bouton-cache : bouton « Créer inventaire » (visible 67x12 sur 121x24, centre designe : toolbar-16093-innerCt) ; Defilement defilement-horizontal : barre d'outils top (contenu 1261 pour 1207)] |
| 147 | **FAIL** | [firefox 1280x600] NOTIFICATIONS > Gestion des Sms  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran outboudmessagemanager (depasse le bas de la fenetre de 101 px)] |
| 148 | **FAIL** | [firefox 1280x600] NOTIFICATIONS > Model Notification  [Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Modifier » (grille Gestion Model de notification) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Executer la commande » (grille Gestion Model de notification) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran alerteventmanager (depasse le bas de la fenetre de 101 px) ; Defilement defilement-horizontal : zone de contenu (largeur 1383 pour 1247)] |
| 149 | **FAIL** | [firefox 1280x600] GESTION DES UTILISATEURS > Mon compte  [Bouton bouton-cache : bouton « Enregistrer le code PIN » (visible 190x0 sur 190x24, centre designe : hors fenetre)] |
| 150 | **FAIL** | [firefox 1280x600] GESTION DES UTILISATEURS > Utilisateurs  [Icone icone-rognee : icone « Désactiver / Réactiver cet utilisateur » (grille usermanager) (visible 15x24 sur 24x24)] |
| 151 | **FAIL** | [firefox 1280x600] GESTION DES UTILISATEURS > Privileges  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Delete Plant » (grille Gestion Privilege) (visible 15x24 sur 24x24) ; Premier premier-affichage : ecran privilegemanager (depasse le bas de la fenetre de 121 px)] |
| 152 | **FAIL** | [firefox 1280x600] GESTION DES UTILISATEURS > Gestion de profils  [Icone icone-rognee : icone « Désactiver / Réactiver ce profil » (grille rolemanager) (visible 15x24 sur 24x24)] |
| 153 | **FAIL** | [firefox 1280x600] CAMPAGNES SMS / WHATSAPP > Campagnes  [Bouton bouton-cache : onglet « Journal » (visible 37x33 sur 94x33, centre designe : tabbar-16345-after-scroller) ; Bouton bouton-cache : onglet « Paramètres » (visible 0x33 sur 122x33, centre designe : hors fenetre)] |
| 154 | **FAIL** | [firefox 1280x600] CAMPAGNES SMS / WHATSAPP > Comptes WhatsApp  [Bouton bouton-cache : bouton « Appliquer » (visible 77x0 sur 77x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Envoyer un essai » (visible 119x0 sur 119x24, centre designe : hors fenetre)] |
| 155 | PASS | [firefox 1280x600] CAMPAGNES SMS / WHATSAPP > Discussions WhatsApp |
| 156 | PASS | [firefox 1280x600] CAMPAGNES SMS / WHATSAPP > Journal des messages |
| 157 | **FAIL** | [firefox 1280x600] RESSOURCES HUMAINES > Ressources humaines  [Bouton bouton-cache : onglet « Bornes de pointage » (visible 103x33 sur 153x33)] |
| 158 | PASS | [firefox 1280x600] AVIS CLIENTS > Avis clients |
| 159 | PASS | [firefox 1280x600] CENTRE DE SUPPORT > Me contacter |
| 160 | **FAIL** | [firefox 1366x768] ACCUEIL (ouvert a la connexion, compte du test)  [Premier premier-affichage : ecran dashboard (depasse le bas de la fenetre de 95 px)] |
| 161 | **FAIL** | [firefox 1366x768] SERVICE CLIENT > Liste des ventes dépots  [Bouton bouton-cache : bouton « rechercher » (visible 0x15 sur 92x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : barre d'outils top (contenu 1489 pour 1253)] |
| 162 | PASS | [firefox 1366x768] SERVICE CLIENT > Ouverture/clôture caisse |
| 163 | PASS | [firefox 1366x768] SERVICE CLIENT > Attribution fonds de caisse |
| 164 | PASS | [firefox 1366x768] SERVICE CLIENT > Pre-vente |
| 165 | PASS | [firefox 1366x768] SERVICE CLIENT > Ventes |
| 166 | PASS | [firefox 1366x768] SERVICE CLIENT > Vente dépôt |
| 167 | PASS | [firefox 1366x768] SERVICE CLIENT > Vente terminées |
| 168 | PASS | [firefox 1366x768] SERVICE CLIENT > Analyse Posologie |
| 169 | PASS | [firefox 1366x768] SERVICE CLIENT > Liste des ventes annulées |
| 170 | PASS | [firefox 1366x768] SERVICE CLIENT > Proforma |
| 171 | PASS | [firefox 1366x768] SERVICE CLIENT > Ordonnancier |
| 172 | PASS | [firefox 1366x768] SERVICE CLIENT > Rappels traitement |
| 173 | PASS | [firefox 1366x768] SERVICE CLIENT > Liste des avoirs |
| 174 | **FAIL** | [firefox 1366x768] SERVICE CLIENT > Suivi dossier client  [Bouton bouton-cache : bouton « Rechercher » (visible 113x32 sur 124x32)] |
| 175 | PASS | [firefox 1366x768] SERVICE CLIENT > Historique ordonnancier |
| 176 | PASS | [firefox 1366x768] SERVICE CLIENT > Points fidélité |
| 177 | PASS | [firefox 1366x768] SERVICE CLIENT > Ventes en cours de saisie et saisies interrompues |
| 178 | **FAIL** | [firefox 1366x768] SERVICE CLIENT > Contre-indications  [Bouton bouton-cache : bouton « Nouvelle règle » (visible 0x12 sur 93x24, centre designe : form-2963_header) ; Defilement defilement-horizontal : barre d'outils top (contenu 934 pour 755)] |
| 179 | **FAIL** | [firefox 1366x768] SERVICE CLIENT > Journal des ventes en saisie  [Bouton bouton-cache : bouton « Rechercher » (visible 94x12 sur 94x24, centre designe : toolbar-3023-innerCt) ; Bouton bouton-cache : bouton « Contrôle complet » (visible 109x12 sur 109x24, centre designe : toolbar-3023-innerCt) ; Bouton bouton-cache : bouton « Imprimer » (visible 84x12 sur 84x24, centre designe : toolbar-3023-innerCt) ; Bouton bouton-cache : bouton « Export CSV » (visible 92x12 sur 92x24, centre designe : toolbar-3023-innerCt) ; Bouton bouton-cache : bouton « Créer un inventaire » (visible 71x12 sur 120x24, centre designe : toolbar-3023-innerCt) ; Defilement defilement-horizontal : barre d'outils jsvBarre (contenu 1352 pour 1303)] |
| 180 | PASS | [firefox 1366x768] SERVICE CLIENT > Produits rétirés et ventes abandonnées |
| 181 | **FAIL** | [firefox 1366x768] SERVICE CLIENT > Interactions  [Bouton bouton-cache : bouton « Nouveau couple » (visible 86x12 sur 103x24, centre designe : toolbar-3145-innerCt) ; Defilement defilement-horizontal : barre d'outils top (contenu 772 pour 755)] |
| 182 | PASS | [firefox 1366x768] GESTION COURANTE > Liste des Bons par Organisme |
| 183 | PASS | [firefox 1366x768] GESTION COURANTE > Ticket Z |
| 184 | PASS | [firefox 1366x768] GESTION COURANTE > Mouvements de Caisse |
| 185 | **FAIL** | [firefox 1366x768] GESTION COURANTE > Visualisation de la caisse  [Bouton bouton-cache : bouton « rechercher » (visible 92x12 sur 92x24, centre designe : toolbar-3408-innerCt) ; Bouton bouton-cache : bouton « Exporter » (visible 39x12 sur 101x24, centre designe : visualisercaissemanager-3381) ; Defilement defilement-horizontal : barre d'outils top (contenu 1355 pour 1293)] |
| 186 | **FAIL** | [firefox 1366x768] GESTION COURANTE > Liste de Caisse  [Bouton bouton-cache : bouton « rechercher » (visible 92x12 sur 92x24, centre designe : toolbar-3468-innerCt) ; Bouton bouton-cache : bouton « imprimer » (visible 82x12 sur 83x24, centre designe : toolbar-3468-innerCt) ; Bouton bouton-cache : bouton « Exporter » (visible 0x12 sur 101x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : barre d'outils top (contenu 1403 pour 1293)] |
| 187 | PASS | [firefox 1366x768] GESTION COURANTE > Gestion Caisse |
| 188 | PASS | [firefox 1366x768] GESTION COURANTE > Balance Vente/Caisse2 |
| 189 | **FAIL** | [firefox 1366x768] GESTION COURANTE > Liste des bons  [Icone icone-rognee : icone « Voir le detail des produits » (grille facturesubrogatoire) (visible 15x24 sur 24x24)] |
| 190 | **FAIL** | [firefox 1366x768] GESTION COURANTE > Liste des articles vendus récap  [Icone icone-rognee : icone « Voir le detail des produits » (grille articlevendurecapitulatif) (visible 16x24 sur 24x24)] |
| 191 | PASS | [firefox 1366x768] GESTION COURANTE > Liste des articles vendus |
| 192 | PASS | [firefox 1366x768] FACTURATION > Liste des Différés Client |
| 193 | PASS | [firefox 1366x768] FACTURATION > Gestion des différés |
| 194 | **FAIL** | [firefox 1366x768] FACTURATION > Factures  [Icone icone-rognee : icone « Régler Facture » (grille facturemanager) (visible 15x24 sur 24x24)] |
| 195 | **FAIL** | [firefox 1366x768] FACTURATION > Liste des Reglements  [Icone icone-rognee : icone « Re-imprimer le ticket » (grille reglementmanager) (visible 15x24 sur 24x24)] |
| 196 | PASS | [firefox 1366x768] FACTURATION > Liste des dossiers en attente de facturation |
| 197 | PASS | [firefox 1366x768] FACTURATION > Le récapitulatif par compte organisme |
| 198 | PASS | [firefox 1366x768] FACTURATION > Factures Compagnies Ass |
| 199 | PASS | [firefox 1366x768] FACTURATION > Factures provisoires |
| 200 | PASS | [firefox 1366x768] FACTURATION > En-tête des factures |
| 201 | PASS | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Emplacements/Depot |
| 202 | PASS | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Liste des clients désactivés |
| 203 | **FAIL** | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Balance agée détaillée  [Icone icone-rognee : icone « Mettre un dossier de ce tiers payant en litige » (grille balanceagee_detail) (visible 15x24 sur 24x24)] |
| 204 | PASS | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Liste des tiers payants désactivés |
| 205 | PASS | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Groupe et Compagnie d'Ass |
| 206 | PASS | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Balance agée récapitulatif |
| 207 | PASS | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Grille de Remise |
| 208 | **FAIL** | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Tiers-payants  [Bouton bouton-cache : bouton « Cr er » (visible 62x12 sur 62x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « rechercher » (visible 92x12 sur 92x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Imprimer » (visible 84x12 sur 84x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Importer » (visible 81x12 sur 81x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Exporter CSV » (visible 104x12 sur 104x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Exporter EXCEL » (visible 116x12 sur 116x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Verifier l'importation » (visible 140x12 sur 147x24, centre designe : toolbar-5052-innerCt) ; Bouton bouton-cache : bouton « Mise jour s lective » (visible 0x12 sur 144x24, centre designe : hors fenetre] |
| 209 | PASS | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Remises |
| 210 | **FAIL** | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Clients  [Icone icone-rognee : icone « Fiche client (allergies, mesures, consommation) » (grille Gestion des Clients) (visible 17x24 sur 24x24)] |
| 211 | PASS | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Depot carnet |
| 212 | **FAIL** | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Gestion depots extensions  [Bouton bouton-cache : bouton « AFFICHER NET A PAYER » (visible 374x22 sur 374x38) ; Bouton bouton-cache : bouton « RETOUR » (visible 374x0 sur 374x38, centre designe : hors fenetre)] |
| 213 | PASS | [firefox 1366x768] GESTION DES TIERS-PAYANTS > Catégorie Client |
| 214 | PASS | [firefox 1366x768] MENU PHARMACIEN > Ventes modifiées |
| 215 | PASS | [firefox 1366x768] MENU PHARMACIEN > Fichier Journal |
| 216 | PASS | [firefox 1366x768] MENU PHARMACIEN > Articles en sur-stock |
| 217 | PASS | [firefox 1366x768] MENU PHARMACIEN > Synchronisations des terminaux |
| 218 | PASS | [firefox 1366x768] MENU PHARMACIEN > Chiffre d'affaires par grossiste |
| 219 | **FAIL** | [firefox 1366x768] MENU PHARMACIEN > Chiffre d'affaires par emplacement  [Premier premier-affichage : ecran statistiqueRayons (depasse le bas de la fenetre de 23 px)] |
| 220 | PASS | [firefox 1366x768] MENU PHARMACIEN > Mouchard prix de vente |
| 221 | PASS | [firefox 1366x768] MENU PHARMACIEN > Gestion des surstocks |
| 222 | PASS | [firefox 1366x768] GESTION DES COMMANDES > Suggestion de reappro. |
| 223 | **FAIL** | [firefox 1366x768] GESTION DES COMMANDES > Prévisions  [Bouton bouton-cache : bouton « Valeurs par défaut » (visible 129x0 sur 129x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Enregistrer » (visible 100x0 sur 100x24, centre designe : hors fenetre)] |
| 224 | **FAIL** | [firefox 1366x768] GESTION DES COMMANDES > Tableau de bord commande  [Defilement defilement-horizontal : zone de contenu (largeur 1353 pour 1333) ; Premier premier-affichage : ecran tableaubordcommande (ecran plus petit que sa zone alors que son contenu ne tient pas (contenu qui defile) : 1333x123 dans une zone de 1333x667)] |
| 225 | PASS | [firefox 1366x768] GESTION DES COMMANDES > Pré-saisie des BL |
| 226 | **FAIL** | [firefox 1366x768] GESTION DES COMMANDES > Commande en cours  [Icone icone-rognee : icone « ENVOI PAR PHARMAML » (grille Liste des commandes en cours) (visible 8x24 sur 24x24, centre designe : commandesencours-6426-body) ; Icone icone-rognee : icone « Créer le bon de livraisson » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Imprimer » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Importer la reponse du grossiste » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Réconcilier les produits non reconnus » (grille Liste des commandes en cours) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Generer le fichier CSV de la commande » (grille Liste des commandes en cours) (visible 0x24 sur ] |
| 227 | PASS | [firefox 1366x768] GESTION DES COMMANDES > Péremptions courtes |
| 228 | PASS | [firefox 1366x768] GESTION DES COMMANDES > Extranets grossistes |
| 229 | PASS | [firefox 1366x768] GESTION DES COMMANDES > Gestion des entrées |
| 230 | PASS | [firefox 1366x768] GESTION DES COMMANDES > Correspondance grossistes |
| 231 | PASS | [firefox 1366x768] GESTION DES COMMANDES > Pointer BL et avoirs |
| 232 | **FAIL** | [firefox 1366x768] GESTION DES COMMANDES > Etat de contrôle Achats  [Icone icone-rognee : icone « Reediter les etiquettes de cette entree en stock » (grille Etat de controle des achats) (visible 17x24 sur 24x24)] |
| 233 | **FAIL** | [firefox 1366x768] GESTION DES COMMANDES > Retour fournisseur  [Icone icone-rognee : icone « action » (grille Liste des retours fournisseurs) (visible 13x16 sur 16x16) ; Icone icone-rognee : icone « Imprimer le retour » (grille Liste des retours fournisseurs) (visible 0x24 sur 24x24, centre designe : retoursfournisseur-8423-body)] |
| 234 | PASS | [firefox 1366x768] GESTION DES COMMANDES > Liste des Lots |
| 235 | PASS | [firefox 1366x768] GESTION DES COMMANDES > Unites Gratuites |
| 236 | PASS | [firefox 1366x768] GESTION DU STOCK > Gestion des doublons |
| 237 | PASS | [firefox 1366x768] GESTION DU STOCK > Retour dépot |
| 238 | PASS | [firefox 1366x768] GESTION DU STOCK > Fiche Article |
| 239 | PASS | [firefox 1366x768] GESTION DU STOCK > Produits par code géo |
| 240 | **FAIL** | [firefox 1366x768] GESTION DU STOCK > Liste Articles Désactivés  [Bouton bouton-cache : bouton « Page suivante » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Derni re page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Actualiser la page » (visible 24x0 sur 24x24, centre designe : hors fenetre) ; Premier premier-affichage : ecran familledisablemanager (depasse le bas de la fenetre de 141 px)] |
| 241 | PASS | [firefox 1366x768] GESTION DU STOCK > Suivi mouvement article2 |
| 242 | PASS | [firefox 1366x768] GESTION DU STOCK > Suivi mouvement article |
| 243 | PASS | [firefox 1366x768] GESTION DU STOCK > Evaluation des ventes |
| 244 | PASS | [firefox 1366x768] GESTION DU STOCK > Articles invendus |
| 245 | PASS | [firefox 1366x768] GESTION DU STOCK > Etat de stock |
| 246 | PASS | [firefox 1366x768] GESTION DU STOCK > LISTE DES PRODUITS ANNULES EN INVENTAIRE |
| 247 | PASS | [firefox 1366x768] GESTION DU STOCK > Travaux d'Inventaire |
| 248 | **FAIL** | [firefox 1366x768] GESTION DU STOCK > Comparaison stock article  [Icone icone-rognee : icone « Detail sur l'article » (grille gridpanel) (visible 17x24 sur 24x24)] |
| 249 | **FAIL** | [firefox 1366x768] GESTION DU STOCK > Ajustement du Stock  [Bouton bouton-cache : bouton « Ajustement rayon » (visible 130x15 sur 130x24) ; Bouton bouton-cache : bouton « Ajustement reserve » (visible 139x15 sur 139x24) ; Bouton bouton-cache : bouton « rechercher » (visible 92x15 sur 92x24) ; Bouton bouton-cache : bouton « Imprimer » (visible 84x15 sur 84x24) ; Bouton bouton-cache : bouton « CSV » (visible 44x15 sur 53x24) ; Bouton bouton-cache : bouton « Excel » (visible 0x15 sur 60x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Suggestion » (visible 0x15 sur 93x24, centre designe : hors fenetre) ; Bouton bouton-cache : bouton « Inventaire » (visible 0x15 sur 88x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : barre d'outils top (contenu 1575 pour 1293)] |
| 250 | PASS | [firefox 1366x768] GESTION DU STOCK > Gestion des périmés |
| 251 | PASS | [firefox 1366x768] GESTION DU STOCK > Saisie de produits périmés |
| 252 | PASS | [firefox 1366x768] GESTION DU STOCK > Recherche produits perimes |
| 253 | PASS | [firefox 1366x768] GESTION DU STOCK > Périmés rétirés du stock |
| 254 | PASS | [firefox 1366x768] GESTION DU STOCK > Étiquettage Pro |
| 255 | **FAIL** | [firefox 1366x768] GESTION DU STOCK > Gestion étiquette  [Icone icone-rognee : icone « Supprimer une etiquette » (grille etiquette) (visible 16x24 sur 24x24)] |
| 256 | PASS | [firefox 1366x768] GESTION DU STOCK > Gestion des réserves |
| 257 | PASS | [firefox 1366x768] GESTION DU STOCK > Valorisation du stock |
| 258 | PASS | [firefox 1366x768] GESTION DU STOCK > Gerer Code Gestion |
| 259 | PASS | [firefox 1366x768] GESTION DU STOCK > Optimisation quantite |
| 260 | PASS | [firefox 1366x768] GESTION DU STOCK > Suivi mouvement article complet |
| 261 | PASS | [firefox 1366x768] GESTION DU STOCK > Evolution Stock |
| 262 | PASS | [firefox 1366x768] GESTION DES FICHIERS > Identification Pharmacie |
| 263 | **FAIL** | [firefox 1366x768] GESTION DES FICHIERS > Paramétrage général  [Icone icone-rognee : icone « Editer une parametre » (grille parametermanager) (visible 15x24 sur 24x24)] |
| 264 | PASS | [firefox 1366x768] GESTION DES FICHIERS > Menu personnel |
| 265 | **FAIL** | [firefox 1366x768] GESTION DES FICHIERS > Emplacement  [Icone icone-rognee : icone « Désactiver / Réactiver cet emplacement » (grille zonegeographiquemanager) (visible 15x24 sur 24x24)] |
| 266 | PASS | [firefox 1366x768] GESTION DES FICHIERS > Gerer medecin |
| 267 | **FAIL** | [firefox 1366x768] GESTION DES FICHIERS > Gerer les DCI  [Icone icone-rognee : icone « Delete Plant » (grille Gestion DCI) (visible 17x24 sur 24x24)] |
| 268 | **FAIL** | [firefox 1366x768] GESTION DES FICHIERS > Gerer Ville  [Icone icone-rognee : icone « Supprimer une ville » (grille Gestion des Villes) (visible 15x24 sur 24x24)] |
| 269 | PASS | [firefox 1366x768] GESTION DES FICHIERS > Groupe famille |
| 270 | **FAIL** | [firefox 1366x768] GESTION DES FICHIERS > Gerer workflow remise  [Icone icone-rognee : icone « Modifier » (grille Gestion des Work flow remise articles) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Supprimer » (grille Gestion des Work flow remise articles) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : zone de contenu (largeur 1511 pour 1333)] |
| 271 | **FAIL** | [firefox 1366x768] GESTION DES FICHIERS > Gerer Famille  [Icone icone-rognee : icone « Supprimer » (grille Gestion des Familles) (visible 15x24 sur 24x24)] |
| 272 | **FAIL** | [firefox 1366x768] GESTION DES FICHIERS > Gerer Motif Retour  [Icone icone-rognee : icone « Supprimer » (grille Gestion des motifs - retours fournisseurs) (visible 15x24 sur 24x24)] |
| 273 | **FAIL** | [firefox 1366x768] GESTION DES FICHIERS > Gerer Ayant Droit  [Icone icone-rognee : icone « Désactiver / Réactiver cet ayant droit » (grille Gestion des Ayants droits) (visible 15x24 sur 24x24)] |
| 274 | PASS | [firefox 1366x768] GESTION DES FICHIERS > Groupe grossistes |
| 275 | PASS | [firefox 1366x768] GESTION DES FICHIERS > Gerer Grossistes |
| 276 | PASS | [firefox 1366x768] GESTION DES FICHIERS > Modèles de ticket |
| 277 | PASS | [firefox 1366x768] RETROCESSION > Retrocession |
| 278 | PASS | [firefox 1366x768] RETROCESSION > Gestion des confrères |
| 279 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Rapport de Gestion2 |
| 280 | **FAIL** | [firefox 1366x768] ANALYSE DE GESTION > Pilotage de l'officine  [Bouton bouton-cache : onglet « À suivre » (visible 15x33 sur 100x33, centre designe : tabbar-12455) ; Bouton bouton-cache : onglet « Rentabilité » (visible 0x33 sur 118x33, centre designe : hors fenetre)] |
| 281 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Rapport de Gestion |
| 282 | PASS | [firefox 1366x768] ANALYSE DE GESTION > PRESENTATION COMPTE D'EXPLOITATION |
| 283 | **FAIL** | [firefox 1366x768] ANALYSE DE GESTION > Chiffre d'Affaires 20/80  [Bouton bouton-cache : bouton « rechercher » (visible 92x12 sur 92x24, centre designe : toolbar-12970-innerCt) ; Bouton bouton-cache : bouton « suggestion » (visible 43x12 sur 92x24, centre designe : vingtquatrevingt-12942) ; Defilement defilement-horizontal : barre d'outils top (contenu 1342 pour 1293)] |
| 284 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Activité des équipes |
| 285 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Fréquentation officine |
| 286 | **FAIL** | [firefox 1366x768] ANALYSE DE GESTION > Statistiques sur les unités vendues  [Bouton bouton-cache : bouton « rechercher » (visible 92x12 sur 92x24, centre designe : toolbar-13333-innerCt) ; Bouton bouton-cache : bouton « imprimer » (visible 46x12 sur 83x24, centre designe : toolbar-13333-innerCt) ; Defilement defilement-horizontal : barre d'outils top (contenu 1303 pour 1266)] |
| 287 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Tableau bord pharmacien |
| 288 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Statistiques des ventes |
| 289 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Statistiques rupture stock |
| 290 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Comparaison chiffre d'affaire des familles |
| 291 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Activité opérateurs |
| 292 | PASS | [firefox 1366x768] ANALYSE DE GESTION > BFR |
| 293 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Suivi remise |
| 294 | **FAIL** | [firefox 1366x768] ANALYSE DE GESTION > STATISTIQUE ANNUEL CA  [Premier premier-affichage : ecran caannuel (depasse le bas de la fenetre de 121 px)] |
| 295 | **FAIL** | [firefox 1366x768] ANALYSE DE GESTION > STATISTIQUE ANNUEL DES ACHATS  [Premier premier-affichage : ecran achatannuel (depasse le bas de la fenetre de 121 px)] |
| 296 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Statistique sur TVA2 |
| 297 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Statistiques sur TVA |
| 298 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Evolution mensuelle ventes Client |
| 299 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Achats Mensuels Produits |
| 300 | **FAIL** | [firefox 1366x768] ANALYSE DE GESTION > Achats Mensuels Fournisseurs  [Icone icone-rognee : icone « Voir graphe » (grille achatfour-grid) (visible 0x24 sur 24x24, centre designe : hors fenetre)] |
| 301 | **FAIL** | [firefox 1366x768] ANALYSE DE GESTION > Evolution mensuelle ventes Société  [Icone icone-rognee : icone « Voir graphe » (grille ventesociete-grid) (visible 0x24 sur 24x24, centre designe : hors fenetre)] |
| 302 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Analyse article |
| 303 | **FAIL** | [firefox 1366x768] ANALYSE DE GESTION > Classification ABC des produits  [Bouton bouton-cache : bouton « Rechercher » (visible 94x12 sur 94x24, centre designe : toolbar-15745-innerCt) ; Bouton bouton-cache : bouton « Recalculer classification » (visible 163x12 sur 163x24, centre designe : toolbar-15745-innerCt) ; Bouton bouton-cache : bouton « Appliquer aux fiches » (visible 144x12 sur 144x24, centre designe : toolbar-15745-innerCt) ; Bouton bouton-cache : bouton « Courbe évolution » (visible 127x12 sur 127x24, centre designe : toolbar-15745-innerCt) ; Bouton bouton-cache : bouton « Paramétrer les classes » (visible 133x12 sur 155x24, centre designe : toolbar-15745-innerCt) ; Defilement defilement-horizontal : barre d'outils top (contenu 1315 pour 1293)] |
| 304 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Gestion des gardes |
| 305 | PASS | [firefox 1366x768] ANALYSE DE GESTION > Feuille de match |
| 306 | PASS | [firefox 1366x768] NOTIFICATIONS > Gestion des Sms |
| 307 | **FAIL** | [firefox 1366x768] NOTIFICATIONS > Model Notification  [Icone icone-rognee : icone « Modifier » (grille Gestion Model de notification) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Icone icone-rognee : icone « Executer la commande » (grille Gestion Model de notification) (visible 0x24 sur 24x24, centre designe : hors fenetre) ; Defilement defilement-horizontal : zone de contenu (largeur 1511 pour 1333)] |
| 308 | PASS | [firefox 1366x768] GESTION DES UTILISATEURS > Mon compte |
| 309 | PASS | [firefox 1366x768] GESTION DES UTILISATEURS > Utilisateurs |
| 310 | **FAIL** | [firefox 1366x768] GESTION DES UTILISATEURS > Privileges  [Icone icone-rognee : icone « Delete Plant » (grille Gestion Privilege) (visible 15x24 sur 24x24)] |
| 311 | PASS | [firefox 1366x768] GESTION DES UTILISATEURS > Gestion de profils |
| 312 | **FAIL** | [firefox 1366x768] CAMPAGNES SMS / WHATSAPP > Campagnes  [Bouton bouton-cache : onglet « Paramètres » (visible 25x33 sur 122x33, centre designe : tabbar-16345)] |
| 313 | PASS | [firefox 1366x768] CAMPAGNES SMS / WHATSAPP > Comptes WhatsApp |
| 314 | PASS | [firefox 1366x768] CAMPAGNES SMS / WHATSAPP > Discussions WhatsApp |
| 315 | PASS | [firefox 1366x768] CAMPAGNES SMS / WHATSAPP > Journal des messages |
| 316 | PASS | [firefox 1366x768] RESSOURCES HUMAINES > Ressources humaines |
| 317 | PASS | [firefox 1366x768] AVIS CLIENTS > Avis clients |
| 318 | PASS | [firefox 1366x768] CENTRE DE SUPPORT > Me contacter |
| 319 | PASS | [firefox 1280x600] ACCUEIL (profil charge de commande) |
| 320 | **FAIL** | [firefox 1280x600] BULLE DE L'ACCUEIL > Tableau de bord commande (profil charge de commande, tableaubordcommande)  [Premier premier-affichage : ecran tableaubordcommande (depasse le bas de la fenetre de 1416 px) ; Defilement defilement-horizontal : zone de contenu (largeur 1267 pour 1247)] |
| 321 | PASS | [firefox 1366x768] ACCUEIL (profil charge de commande) |
| 322 | **FAIL** | [firefox 1366x768] BULLE DE L'ACCUEIL > Tableau de bord commande (profil charge de commande, tableaubordcommande)  [Premier premier-affichage : ecran tableaubordcommande (depasse le bas de la fenetre de 1332 px) ; Defilement defilement-horizontal : zone de contenu (largeur 1353 pour 1333)] |
| 323 | PASS | Bilan : compte d'essai ZZE2E-ERGO retire (utilisateur, role, sessions, journaux, preferences)  [0 ligne(s) restante(s)] |

### Delais d'affichage (connexion, deconnexion, menus, recherches courte et longue) : Non joue (mode rapide)

Risques couverts : Attente trop longue au comptoir : connexion, ouverture d'un menu, recherche sur une longue periode.

Points :
- tests d'ecran non joues en mode rapide (campagne complete la nuit)

