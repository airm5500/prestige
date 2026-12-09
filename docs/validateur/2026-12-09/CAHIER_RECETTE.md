# Cahier de recette du validateur de production

| Rubrique | Valeur |
|---|---|
| Version testee | PRES-/cinq-besoins-0912, 50beef1b4 Merge remote-tracking branch 'origin/integration/recette-2026-10-29' into PRES-/cinq-besoins-0912 |
| Base | capitale_propre (Flyway 8.4.4, depot 8.4.4) |
| Prestige | http://localhost:18090/prestige |
| Debut de la campagne | 2026-12-09 15:23:00 |
| Fin | 2026-12-09T18:27:14.176Z |
| Decision | **Vert** : Aucun echec : passage en production possible. |

Lecture : chaque ligne PASS ou FAIL est un cas. Le libelle donne la donnee et le resultat attendu ; la preuve (valeurs relues en base, a l'ecran, sur le ticket ou le PDF) est entre crochets. Chaque test en echec porte son classement : **confirme** (prouve par un test qui echoue ou reproduit par Codex), **suspecte**, **precondition** (donnee ou reglage absent de l'environnement) ou **defaut du test**. Le journal complet de chaque test permet de le rejouer.

## Campagne : Ventes

### Vente au comptant : Vert

Risques couverts : Montant encaisse faux, stock sorti deux fois, vente close modifiable, annulation qui recredite deux fois.

#### `ligne-comptant/test-bilan-ligne-comptant.js`

Nature : ecran ; familles : bilan, rapprochement ; critique.

Resultat : **PASS**, bilan 23/23 OK, null s, le 2026-12-09 15:25.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | A. Préparation : deux organismes, lignes 2 × P1, 3 × P2 (cochée), 1 × P3 (cochée)  [41f367fe-756f-4630-b03e-74df44f68582] |
| 2 | PASS | A. Écran : part des organismes plafonnée (RO au plafond par vente 1500), DONT COMPTANT = lignes cochées, net = part client + comptant  [{"net":{"visible":true,"valeur":14865},"tp":{"visible":true,"valeur":1500},"comptant":{"visible":true,"valeur":8815},"partClient":{"visible":true,"valeur":6050},"montantNet":14865,"montantTp":1500,"montantComptant":8815,"montantPartClient":6050,"montant":16365,"remise":0} base 7550] |
| 3 | PASS | A. Clôture : deux ventes  [{"msg":"Opération effectuée avec success","ref":"41f367fe-756f-4630-b03e-74df44f68582","success":true,"refVente":"261209_00245","venteLiee":"2de9cf20-5485-4abd-bf8a-d73d0fe480dd","refVenteLiee":"26120] |
| 4 | PASS | A. Stock : P1 −2, P2 −3, P3 −1, P4 inchangé, chaque produit sorti une seule fois  [50/50/50/50 -> 48/47/49/50] |
| 5 | PASS | A. Mouvements de stock : un par ligne, sur la bonne vente (P1 sur l'assurance, P2 et P3 sur le comptant)  [15113128578459781782/2/02 \|\| 14124134668791316366/1/02 ; 14127583075636677644/3/02] |
| 6 | PASS | A. Lignes tiers-payant : RO au plafond (1500), RC jamais négative, aucune sur la vente comptant, somme des deux = part affichée à l'écran  [ZZAUDIT-TP-BRO/70/1500/is_Closed/unpaid RC 0] |
| 7 | PASS | A. Caisse : un mouvement par vente, montant payé = part client / comptant, crédit = parts des organismes sur l'assurance  [1/7550/7550/1500/6050/6050/6050/0/0/1 \|\| 0/8815/8815/0/8815/8815/8815/0/0/1] |
| 8 | PASS | A. Recettes et règlements : une recette et un règlement par vente, aux mêmes montants  [6050/VO \| 8815/VNO \| 1/6050/6050/6050 \| 1/8815/8815/8815] |
| 9 | PASS | A. Ticket assurance : une seule ligne (P1 × 2), rien sous la ligne (point 5.2) ; bloc de chaque organisme = sa part en base (plafond compris)  [[{"designation":"ACCU ANSWER LANCETTE B/100","quantite":2,"pu":3775,"montant":7550,"credits":[],"section":0}] blocs {"Caisse : E.E2E":"Vendeur : E.E2E","Matricule assuré":"ZZAUDIT-BILA","Bénéficiaire":"ESSAI ZZAUDIT BILA","Bon N°":"ZZAUDIT-BON-A1","Part du client":"6 050 F CFA","ZZAUDIT-TP-BRO [70%]":"1 500 F CFA","1 ligne · 2 articles":"TOTAL : 7 550 F CFA","Règlement":"Especes","Réglé":"6 050 F CFA","Vente liée":"n° 2338855252","NET À PAYER":"6 050 F CFA"} base RO 1500 RC 0] |
| 10 | PASS | A. Annulation de la vente comptant : P2 +3 et P3 +1 reviennent, P1 reste sorti ; la vente assurance ne bouge pas (close, non annulée, mêmes lignes tiers-payant)  [48/50/50/50 {"statut":"is_Closed","annulee":false,"prix":7550,"remise":0,"partClient":6050,"liee":"2de9cf20-5485-4abd-bf8a-d73d0fe480dd","type":"VO","typeId":"2","ref":"261209_00245","client":"ZZAUDIT-CL-BILA","tva":1152,"account":7550,"statutVente":"Non_Differe"}] |
| 11 | PASS | A. Annulation de la vente assurance : P1 +2 revient, tout le stock est rendu ; la vente comptant déjà annulée ne bouge pas  [50/50/50/50 {"statut":"is_Closed","annulee":true,"prix":7550,"remise":0,"partClient":6050,"liee":"2de9cf20-5485-4abd-bf8a-d73d0fe480dd","type":"VO","typeId":"2","ref":"261209_00245","client":"ZZAUDIT-CL-BILA","tva":1152,"account":7550,"statutVente":"Non_Differe"}] |
| 12 | PASS | B. Préparation : vente assurance différée, P1 assurance, P4 cochée  [{"net":{"visible":true,"valeur":2635},"tp":{"visible":true,"valeur":2642},"comptant":{"visible":true,"valeur":1500},"partClient":{"visible":true,"valeur":1135},"montantNet":2635,"montantTp":2642,"montantComptant":1500,"montantPartClient":1135,"montant":5275,"remise":0}] |
| 13 | PASS | B. Clôture en différé : deux ventes  [{"msg":"Opération effectuée avec success","ref":"266cf832-7c81-43d2-ad5c-e7d4f3ad7bea","success":true,"refVente":"261209_00249","venteLiee":"d1a47e73-4cab-4b30-9af1-a20eee7fd353","refVenteLiee":"26120] |
| 14 | PASS | B. Dettes : la vente assurance porte la part client, la vente comptant porte le comptant, rien de payé  [1133/1133/is_Closed \|\| 1500/1500/is_Closed] |
| 15 | PASS | B. Solde du client = somme des deux dettes = net affiché (à l'arrondi près), même solde en base  [2633 / net 2635] |
| 16 | PASS | B. Rien d'encaissé (recettes nulles), mouvements de caisse à 0 payé, reste dû = dette  [1/3775/3775/2642/0/0/0/0/1133/1 \|\| 0/1500/1500/0/0/0/0/0/1500/1 Differe] |
| 17 | PASS | B. Stock : P1 −1 et P4 −1, une fois  [50/50/50/50 -> 49/50/50/49] |
| 18 | PASS | C. Préparation : organisme à 100 %, P2 assurance, P3 cochée : part client 0, net = comptant seul  [{"net":{"visible":true,"valeur":1720},"tp":{"visible":true,"valeur":2365},"comptant":{"visible":true,"valeur":1720},"partClient":{"visible":true,"valeur":0},"montantNet":1720,"montantTp":2365,"montantComptant":1720,"montantPartClient":0,"montant":4085,"remise":0}] |
| 19 | PASS | C. Clôture : deux ventes  [{"msg":"Opération effectuée avec success","ref":"de87c55e-d088-4229-af38-a66acb60000d","success":true,"refVente":"261209_00251","venteLiee":"48f3b569-ef57-45c5-982b-385bc4a4cb67","refVenteLiee":"26120] |
| 20 | PASS | C. La vente assurance n'encaisse rien (part client 0, payé 0), la vente comptant encaisse le comptant  [1/2365/2365/2365/0/0/0/0/0/1 \|\| 0/1720/1720/0/1720/1720/1720/0/0/1 \| 0/VO \| 1720/VNO] |
| 21 | PASS | C. Stock : P2 −1 et P3 −1, une fois  [49/50/50/49 -> 49/49/49/49] |
| 22 | PASS | Aucune erreur JavaScript  [] |
| 23 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `audits/repro-vente-comptant.js`

Nature : api ; familles : non-regression, rude ; critique.

Resultat : **PASS**, bilan 17/17 OK, null s, le 2026-12-09 15:25.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | VC-01 précondition : vente comptant de 2 boîtes encaissée  [909f727a-a7fd-48d2-8223-f9001949b522] |
| 2 | PASS | VC-01 attendu : modifier la quantité d'une ligne d'une vente encaissée est refusé, ligne inchangée (2 boîtes)  [réponse {"msg":"Cette vente (N° 261209_00253) a été clôturée le 09/12/2026 15:25 : elle ne peut plus être modifiée ici. Pour retirer un produit, passez par « Ventes ter ; ligne après = qté\|montant 2\|6950 ; vente {"statut":"is_Closed","annulee":false,"prix":6950,"remise":0,"partClient":0,"tva":0,"client":"NULL"} ; stock 98] |
| 3 | PASS | VC-02 attendu : « Terminer la prévente » sur une vente encaissée est refusé, statut is_Closed conservé  [réponse {"msg":"Cette vente (N° 261209_00254) a été clôturée le 09/12/2026 15:25 : elle ne peut plus être modifiée ici. Pour ret ; statut après is_Closed ; transactions de caisse 1] |
| 4 | PASS | VC-04 précondition : modification ouverte (copie en cours)  [{"msg":"Opération effectuée avec success","data":{"lgPREENREGISTREMENTID":"44221da2-2af9-4b15-912d-820572158960","intPRICE":3475,"intPRICEREMISE":0,"strREF":"26] |
| 5 | PASS | VC-04 attendu : annuler la vente pendant sa modification est refusé, ou la clôture de la copie ne la réannule pas (une seule annulation ; stock = stock de départ − 1 car la copie est vendue)  [annulation {"msg":"Cette vente est en cours de modification : terminez ou abandonnez la mod ; clôture copie {"s":true,"m":"Opération effectuée avec success"} ; annulations de l'origine 1 ; stock départ 97 → fin 96 ; somme caisse origine+copie+annulations 3475 (attendu 3475)] |
| 6 | PASS | VC-08 précondition : vente encaissée rattachée au client d'essai  [{"statut":"is_Closed","annulee":false,"prix":3475,"remise":0,"partClient":0,"tva":0,"client":"ZZAUDIT-CL-VC08"}] |
| 7 | PASS | VC-08 attendu : changer le client d'une vente encaissée (identifiant inconnu) est refusé, client conservé  [réponse {"msg":"Cette vente (N° 261209_00257) a été clôturée le 09/12/2026 15:25 : elle ne peut plus être modifiée ici. Pour ret ; client après ZZAUDIT-CL-VC08] |
| 8 | PASS | VC-09 précondition : deux ventes en cours de 1 boîte chacune, stock 1, FORCER_STOCK_VENTE = 0  [df4b4c54-1f69-43b1-8096-11722cf83376 / 40a043e5-34d8-4178-8a0e-bdc0e0a6fc83] |
| 9 | PASS | VC-09 attendu : la seconde validation est refusée, le stock ne passe pas sous zéro  [clôture 1 true ; clôture 2 {"s":false,"m":"Impossible de valider la vente : stock insuffisant pour A CIN 500MG CPR PELL B/3 (une autre vente l'a peut-être pris entre-temps). Veuillez modifier la vente."} ; stock final 0] |
| 10 | PASS | VC-11 précondition : lot A (péremption proche) épuisé, lot B à 5 ; la vente de 2 boîtes sort du lot B  [ZZAUDIT-LOT-A=0,ZZAUDIT-LOT-B=3] |
| 11 | PASS | VC-11 attendu : l'annulation rend les 2 boîtes au lot B d'où elles sont sorties (A=0, B=5)  [annulation true ; lots après annulation ZZAUDIT-LOT-A=0,ZZAUDIT-LOT-B=5] |
| 12 | PASS | VC-12 attendu : toutes les écritures de la modification d'une vente d'hier portent la même date  [clôture copie true ; transaction de la copie 2026-12-08 ; contre-passation 2026-12-08,2026-12-08 ; recette de la copie 2026-12-08 ; mouvement de stock de la copie 2026-12-08 ; mouvement de stock de l'annulation 2026-12-08,2026-12-08 ; aujourd'hui 2026-12-09] |
| 13 | PASS | VC-14 attendu : une clôture qui déclare 1 F payé pour une vente de 6950 F est refusée  [clôture {"s":false,"m":"Le montant réglé (1 F) est inférieur au net de la vente (6950 F) : vérifiez les montants saisis, ou choisissez le règlement en différé."} ; transaction montant\|net\|payé\|réglé  ; recette aucune] |
| 14 | PASS | N1 attendu : une annulation qui échoue (produit sans ligne de stock dans l'emplacement) ne laisse aucune écriture  [réponse {"msg":"Annulation impossible : le produit A CIN 500MG CPR PELL B/3 n'a pas de ligne de stock dans l'emplacement de la v ; vente annulée ? false ; copies d'annulation 0 ; contre-passations 0] |
| 15 | PASS | N2 attendu : ouvrir la modification d'une vente annulée est refusé  [réponse {"msg":"Seule une vente terminée et non annulée peut être modifiée : actualisez la liste des ventes.","success":false,"http":200} ; vente renvoyée comme « copie » : statut\|copy\|prix\|annule -] |
| 16 | PASS | Aucune erreur JavaScript  [] |
| 17 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `retours/test-annulation-vente-double.js`

Nature : api ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 11/11 OK, null s, le 2026-12-09 15:26.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : vente de 2 boîtes clôturée, stock 100 → 98  [98] |
| 2 | PASS | Première annulation : acceptée, stock rendu (98 → 100), une copie d'annulation  [{"msg":"L'opération effectuée avec success","ref":"3be46967-0ef1-4ab2-90cf-5b7255ca484d","success":true,"http":200} stock 100] |
| 3 | PASS | Seconde annulation : refusée (code ETAT, « déjà annulée »), stock et copies inchangés  [{"msg":"Vente déjà annulée le 09/12/2026 15:26 : rien n'a été refait.","code":"ETAT","success":false,"http":200} stock 100 copies 1] |
| 4 | PASS | La copie d'annulation (montants négatifs) ne s'annule pas  [{"msg":"Cette vente est l'annulation d'une autre vente : elle ne s'annule pas.","code":"ETAT","success":false,"http":200}] |
| 5 | PASS | Deux annulations simultanées : une seule passe, stock rendu une fois (97 → 100)  [[true,null,false,"ETAT"] stock 100 copies 1] |
| 6 | PASS | POST vente/{id}/annuler : annulée (annulee:true, date), stock rendu  [{"msg":"L'opération effectuée avec success","ref":"397949f1-1ad5-4912-9451-c63352b71a50","success":true,"venteId":"16147abf-33cb-4aac-a53a-5b5fabee57da","dtAnnu] |
| 7 | PASS | Même X-Client-Ref rejoué : même réponse, rien refait  [{"msg":"L'opération effectuée avec success","ref":"397949f1-1ad5-4912-9451-c63352b71a50","success":true,"venteId":"16147abf-33cb-4aac-a53a-5b5fabee57da","dtAnnu] |
| 8 | PASS | Autre X-Client-Ref sur une vente annulée : code ETAT  [{"msg":"Vente déjà annulée le 09/12/2026 15:26 : rien n'a été refait.","code":"ETAT","success":false,"http":200}] |
| 9 | PASS | GET sur la route POST : refusée (405), rien annulé  [405] |
| 10 | PASS | Aucune erreur JavaScript |
| 11 | PASS | Jeu d'essai retiré, stock remis |

#### `vente/test-creation-vente-coherence-1911.js`

Nature : unite ; familles : coherence ; critique.

Resultat : **PASS**, bilan 16/16 OK, null s, le 2026-12-09 15:26.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | VenteCtr.js, mode actuel, comptant : 3000 saisies tirées au hasard (graine fixe), aucune règle enfreinte  [0 saisie(s) en écart : {}] |
| 2 | PASS | VenteCtr.js, mode actuel, assurance : 3000 saisies tirées au hasard (graine fixe), aucune règle enfreinte  [0 saisie(s) en écart : {}] |
| 3 | PASS | VenteCtr.js, mode simple, comptant : 3000 saisies tirées au hasard (graine fixe), aucune règle enfreinte  [0 saisie(s) en écart : {}] |
| 4 | PASS | VenteCtr.js, mode simple, assurance : 3000 saisies tirées au hasard (graine fixe), aucune règle enfreinte  [0 saisie(s) en écart : {}] |
| 5 | PASS | VenteCtr.js, mode mieux, comptant : 3000 saisies tirées au hasard (graine fixe), aucune règle enfreinte  [0 saisie(s) en écart : {}] |
| 6 | PASS | VenteCtr.js, mode mieux, assurance : 3000 saisies tirées au hasard (graine fixe), aucune règle enfreinte  [0 saisie(s) en écart : {}] |
| 7 | PASS | VenteEnDepotCtr.js, mode actuel, comptant : 3000 saisies tirées au hasard (graine fixe), aucune règle enfreinte  [0 saisie(s) en écart : {}] |
| 8 | PASS | VenteEnDepotCtr.js, mode actuel, assurance : 3000 saisies tirées au hasard (graine fixe), aucune règle enfreinte  [0 saisie(s) en écart : {}] |
| 9 | PASS | VenteCtr.js : double Entrée puis autre article pendant la création : une seule requête partie  [1] |
| 10 | PASS | VenteCtr.js : l'article en attente part ensuite sur add/item de la vente créée  [../api/v1/vente/add/item {"produitId":"B","qte":2,"venteId":"V1"}] |
| 11 | PASS | VenteCtr.js : après une coupure, le nouvel essai renvoie la même clé X-Client-Ref  [web-mxga6vq9-y4d29qbtgk] |
| 12 | PASS | VenteCtr.js : après un refus, une nouvelle clé |
| 13 | PASS | VenteEnDepotCtr.js : double Entrée puis autre article pendant la création : une seule requête partie  [1] |
| 14 | PASS | VenteEnDepotCtr.js : l'article en attente part ensuite sur add/item de la vente créée  [../api/v1/vente/add/item {"produitId":"B","qte":2,"venteId":"V1"}] |
| 15 | PASS | VenteEnDepotCtr.js : après une coupure, le nouvel essai renvoie la même clé X-Client-Ref  [web-mxga6vqe-4xno5dfa79] |
| 16 | PASS | VenteEnDepotCtr.js : après un refus, une nouvelle clé |

#### `vente/test-numerotation-ventes.js`

Nature : api ; familles : non-regression ; non critique.

Resultat : **PASS**, bilan 13/13 OK, null s, le 2026-12-09 15:27.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : un article simple en stock  [0203253] |
| 2 | PASS | 1re vente terminée, numérotée du jour  [261209_00271 Opération effectuée avec success] |
| 3 | PASS | Proforma : le client est choisi  [ZZNUMEROTATION] |
| 4 | PASS | Proforma créée, avec son numéro  [261209_00001] |
| 5 | PASS | Après la proforma, la vente suivante continue la suite (pas de retour à 1)  [avant 271, après 272] |
| 6 | PASS | Vente en dépôt : le dépôt est choisi dans la liste  [DEPOT E2E NUMEROTATION - E2E] |
| 7 | PASS | Vente en dépôt terminée, sur le dépôt  [261209_00273 Opération effectuée avec success] |
| 8 | PASS | La vente du dépôt prend le numéro suivant de la journée  [avant 272, dépôt 273] |
| 9 | PASS | Après la vente en dépôt, la vente d'officine continue la suite  [dépôt 273, après 274] |
| 10 | PASS | Aucun de ces numéros n'est déjà porté par une autre vente du jour  [261209_00271 261209_00272 261209_00273 261209_00274 ; autres 0] |
| 11 | PASS | Le compteur des ventes de l'officine est resté sur l'officine  [1/0:274,1/1:1] |
| 12 | PASS | Aucune erreur JavaScript  [] |
| 13 | PASS | Données d'essai retirées, stock remis |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| CreditLigneCoherenceTest | PASS | 5/5 |
| LigneComptantCoherenceTest | PASS | 6/6 |
| LigneComptantProtectionCoherenceTest | PASS | 2/2 |
| ClotureVenteIdempotenceTest | PASS | 3/3 |
| AnnulationSansSortieStockTest | PASS | 8/8 |
| ControleVenteModifiableTest | PASS | 2/2 |
| RetraitLigneVenteTest | PASS | 2/2 |
| TicketVenteModifieeCoherenceTest | PASS | 2/2 |

### Vente assurance (tiers payant) : Vert

Risques couverts : Part organisme / part client fausse, ticket different de la base, plafond ignore, second organisme mal modifie.

#### `ligne-comptant/test-rapprochement-ligne-comptant.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 21/21 OK, null s, le 2026-12-09 15:28.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préparation : vente assurance à trois lignes (quantités 2, 1, 3), remise 5 %, deuxième ligne cochée  [5fee4495-7729-4fe0-bfe5-1d062480b1b6 1412483588174736695/3/8595/128/0/is_Process ; 1412533955135151843/2/8730/130/0/is_Process ; 14127364049998242828/1/1310/65/1/is_Process] |
| 2 | PASS | Écran : quantités 2, 1, 3, montant = quantité × prix sur chaque ligne, seule la deuxième cochée  [[{"comptant":false,"promotion":false,"fondJaune":false,"pastille":false,"detailId":"d98bbbab-ee71-48dd-87b6-7b52a20cd180","pu":4365,"montant":8730},{"comptant":true,"promotion":false,"fondJaune":true,"pastille":true,"detailId":"cf11d0cb-1972-41d6-aa1e-d466eb22a6f9","pu":1310,"montant":1310},{"comptant":false,"promotion":false,"fondJaune":false,"pastille":false,"detailId":"21b718dc-6d6e-4bba-8eaa-8ba4dd8b51f8","pu":2865,"montant":8595}]] |
| 3 | PASS | Écran : DONT COMPTANT = ligne cochée − 5 % arrondi à 5, DONT PART CLIENT = net − comptant, net = part client + comptant  [{"net":{"visible":true,"valeur":6185},"tp":{"visible":true,"valeur":12127},"comptant":{"visible":true,"valeur":1245},"partClient":{"visible":true,"valeur":4940},"montantNet":6185,"montantTp":12127,"montantComptant":1245,"montantPartClient":4940,"montant":18635,"remise":323} attendu comptant 1245] |
| 4 | PASS | TERMINER LA VENTE : succès, vente liée  [{"msg":"Opération effectuée avec success","ref":"5fee4495-7729-4fe0-bfe5-1d062480b1b6","success":true,"refVente":"261209_00275","venteLiee":"862b9e62-cc80-4124-9559-3f5171ad9454","refVenteLiee":"261209_00276","copy":false,"partClient":4940,"montantCo] |
| 5 | PASS | Base = écran : vente assurance = lignes 1 et 3 (2 × prix, 3 × prix), vente comptant = ligne 2 (1 × prix)  [1412533955135151843/2/4365/8730,1412483588174736695/3/2865/8595 \|\| 14127364049998242828/1/1310/1310] |
| 6 | PASS | Base = écran : part de l’organisme ; net = part assurance + comptant en base arrondis ; comptant arrondi ; part client = net − comptant  [{"partTpBase":12127,"vo":{"statut":"is_Closed","annulee":false,"prix":17325,"remise":258,"partClient":4940,"liee":"862b9e62-cc80-4124-9559-3f5171ad9454","type":"VO","typeId":"2","ref":"261209_00275","client":"ZZAUDIT-CL-RAPL","tva":1332,"account":17325,"statutVente":"Non_Differe"},"vno":{"statut":"is_Closed","annulee":false,"prix":1310,"remise":65,"partClient":1245,"liee":"5fee4495-7729-4fe0-bfe5-1d062480b1b6","type":"VNO","typeId":"1","ref":"261209_00276","client":"ZZAUDIT-CL-RAPL","tva":200,"a] |
| 7 | PASS | Base : mouvement de caisse de chaque vente = part client / comptant affichés (montant payé)  [1/17325/17067/12127/4940/4940/4940/258/0/1 \|\| 0/1310/1245/0/1245/1245/1245/65/0/1] |
| 8 | PASS | Ticket assurance relu par l'aperçu (modèle VENTE_ASSURANCE)  [{"tickets":[{"blocs":[{"elements":[{"a":"GRANDE PHARMACIE DE LA CAPITALE","b":"","c":"","d":"","genre":"TEXTE","style":"NOM"}],"id":"ENTETE"},{"elements":[{"a":"2724361166-0101380849-0708123958 \| BP 7] |
| 9 | PASS | Ticket assurance = base : deux lignes (1 et 3) avec leurs quantités et montants, la ligne cochée absente  [[{"designation":"AC NET LOTION MEDICALE F/125ML","quantite":2,"pu":4365,"montant":8730,"credits":[],"section":0},{"designation":"ACARILBIAL SOL EXT F/200ML","quantite":3,"pu":2865,"montant":8595,"credits":[],"section":0}]] |
| 10 | PASS | Ticket assurance (point 5.2) : aucune ligne « Taux » ni « P[…] » sous les lignes au taux de l'assurance ; somme des parts (base × 70 %) = part de l'organisme en base (±2 F)  [[[],[]] parts 6111,6017 / base 12127] |
| 11 | PASS | Ticket assurance : bloc client = part de l'organisme en base, net imprimé = part client affichée, aucune ligne de la vente comptant, renvoi « Vente liée » à sa référence  [bloc 12127 net 4940 {"Caisse : E.E2E":"Vendeur : E.E2E","Matricule assuré":"ZZAUDIT-RAPL","Bénéficiaire":"ESSAI ZZAUDIT RAPL","Bon N°":"ZZAUDIT-BON-RL","Part du client":"4 940 F CFA","ZZAUDIT-TP-RL [70%]":"12 127 F CFA","2 lignes · 5 articles":"TOTAL : 17 325 F CFA","Total":"17 325 F CFA","*":"− 258 F CFA","Règlement":"Especes","Réglé":"4 940 F CFA","Vente liée":"n° 2843681297","NET À PAYER":"4 940 F CFA"}] |
| 12 | PASS | Ticket client combiné relu par l'aperçu (modèle VENTE_MIXTE)  [{"tickets":[{"blocs":[{"elements":[{"a":"GRANDE PHARMACIE DE LA CAPITALE","b":"","c":"","d":"","genre":"TEXTE","style":"NOM"}],"id":"ENTETE"},{"elements":[{"a":"2724361166-0101380849-0708123958 \| BP 7] |
| 13 | PASS | Ticket combiné : deux sections titrées par les deux références (assurance puis comptant)  [["VENTE ASSURANCE — 2842579381","VENTE AU COMPTANT — 2843681297"]] |
| 14 | PASS | Ticket combiné = base : section assurance = lignes 1 et 3, section comptant = ligne 2, mêmes quantités et montants  [[{"designation":"AC NET LOTION MEDICALE F/125ML","quantite":2,"pu":4365,"montant":8730,"credits":[],"section":1},{"designation":"ACARILBIAL SOL EXT F/200ML","quantite":3,"pu":2865,"montant":8595,"credits":[],"section":1},{"designation":"AC NET SAV MEDIC PAIN/250G","quantite":1,"pu":1310,"montant":1310,"credits":[],"section":2}]] |
| 15 | PASS | Ticket combiné = écran : Part du client, Comptant, TTC des deux ventes et NET = rail affiché avant la clôture  [{"tot":{"*Crédit*":17325,"ZZAUDIT-TP-RL [70%]":12127,"(-) Remise":65,"Part du client":4940,"*Comptant*":1245},"cleTtc":"Total des deux ventes","ttc":18635,"net":6185,"rail":{"net":{"visible":true,"valeur":6185},"tp":{"visible":true,"valeur":12127},"comptant":{"visible":true,"valeur":1245},"partClient":{"visible":true,"valeur":4940},"montantNet":6185,"montantTp":12127,"montantComptant":1245,"montantPartClient":4940,"montant":18635,"remise":323}}] |
| 16 | PASS | Ticket combiné (point 5.2) : rien sous les lignes assurance au taux de l'assurance, comme le ticket assurance ; organisme et remises dans les totaux  [{"*Crédit*":17325,"ZZAUDIT-TP-RL [70%]":12127,"(-) Remise":65,"Part du client":4940,"*Comptant*":1245}] |
| 17 | PASS | Ticket combiné : ligne « *Crédit* » = total assurance en base (vente VO) = somme des lignes assurance du ticket, 1re ligne après les produits, avant l'organisme  [{"totaux":[{"paire":"*Crédit*","valeur":17325,"section":1,"style":"GRAS"},{"paire":"ZZAUDIT-TP-RL [70%]","valeur":12127,"section":1,"style":"NORMAL"},{"paire":"(-) Remise","valeur":258,"section":1,"style":"NORMAL"},{"paire":"Part du client","valeur":4940,"section":1,"style":"NORMAL"},{"paire":"(-) Remise","valeur":65,"section":2,"style":"NORMAL"},{"paire":"*Comptant*","valeur":1245,"section":2,"style":"GRAS"}],"voPrix":17325,"totalAssurance":17325}] |
| 18 | PASS | Ticket combiné : « *Crédit* » et « *Comptant* » en gras, une fois chacun ; organisme, remises et part du client sans gras  [[{"paire":"*Crédit*","valeur":17325,"section":1,"style":"GRAS"},{"paire":"ZZAUDIT-TP-RL [70%]","valeur":12127,"section":1,"style":"NORMAL"},{"paire":"(-) Remise","valeur":258,"section":1,"style":"NORMAL"},{"paire":"Part du client","valeur":4940,"section":1,"style":"NORMAL"},{"paire":"(-) Remise","valeur":65,"section":2,"style":"NORMAL"},{"paire":"*Comptant*","valeur":1245,"section":2,"style":"GRAS"}]] |
| 19 | PASS | Détail de vente : la vente assurance renvoie à la vente comptant (id et référence) et réciproquement  [{"vo":["862b9e62-cc80-4124-9559-3f5171ad9454","261209_00276"],"vno":["5fee4495-7729-4fe0-bfe5-1d062480b1b6","261209_00275",1310]}] |
| 20 | PASS | Aucune erreur JavaScript  [] |
| 21 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `ligne-comptant/test-non-regression-cloture.js`

Nature : ecran ; familles : non-regression, bilan ; critique.

Resultat : **PASS**, bilan 11/11 OK, null s, le 2026-12-09 15:30.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Paramètre à 0 : clôture acceptée  [{"msg":"Opération effectuée avec success","ref":"74ebfb05-eb17-43f6-92bb-bcb2cadc2348","success":true,"copy":false,"http":200,"monnaieEcran":0,"bandeau":"","ticket":null}] |
| 2 | PASS | Paramètre à 1 sans coche : même net, même part tiers-payant, même remise  [{"net":{"visible":true,"valeur":1865},"tp":{"visible":true,"valeur":4581},"comptant":{"visible":false,"valeur":0},"partClient":{"visible":false,"valeur":1865},"montantNet":1865,"montantTp":4581,"montantComptant":0,"montantPartClient":1865,"montant":6545,"remise":97} / {"net":{"visible":true,"valeur":1865},"tp":{"visible":true,"valeur":4581},"comptant":{"visible":true,"valeur":0},"partClient":{"visible":true,"valeur":1865},"montantNet":1865,"montantTp":4581,"montantComptant":0,"montantPartClient"] |
| 3 | PASS | Paramètre à 1 sans coche : clôture acceptée, sans vente liée  [{"msg":"Opération effectuée avec success","ref":"452b5dd5-c2ad-45ea-97e6-867c913cb1cf","success":true,"copy":false,"http":200,"monnaieEcran":0,"bandeau":"","ticket":null}] |
| 4 | PASS | Lignes écrites identiques (vente, lignes, tiers-payant, mouvement, recettes, règlements, stock)  [{"prix":6545,"remise":97,"partClient":1867,"type":"VO","typeId":"2","tva":999,"account":6545,"statut":"is_Closed","statutVente":"Non_Differe","liee":null,"lignes":"14127364499234403425/1/3710/55/0/is_Closed ; 1412736472901721925/1/2835/42/0/is_Closed","tp":"TP/70/4581/is_Closed/unpaid","mouvements":"1/6545/6448/4581/1865/1865/1865/97/0/1","recettes":"1865/VO","reglements":"1/1865/1865/1865","stock":[49,49]} |
| 5 | PASS | Préparation : ligne cochée  [{"itemId":"0e0afc90-91a8-4e32-8393-e72abbfba423","success":true,"venteId":"ffb0c1a0-d173-46a3-978e-106acfa032cd","comptant":true,"http":200}] |
| 6 | PASS | Préparation : déclencheur d'échec posé sur la clôture de la vente comptant  [] |
| 7 | PASS | Clôture refusée (500)  [{"msg":"Une erreur interne est survenue. Le support a été notifié.","success":false,"total":0,"http":500,"monnaieEcran":0,"bandeau":"","ticket":null}] |
| 8 | PASS | La vente assurance reste en cours, avec ses deux lignes, sans vente liée  [{"statut":"is_Process","annulee":false,"prix":6545,"remise":196,"partClient":3752,"liee":null,"type":"VO","typeId":"2","ref":"261209_00337","client":"ZZAUDIT-CL-CPT5","tva":999,"account":6545,"statutVente":"Non_Differe"} 14127364499234403425/1/3710/55/0/is_Process ; 1412736472901721925/1/2835/141/1/is_Process] |
| 9 | PASS | Aucun mouvement de caisse, aucune recette, stock intact  [aucun 50/50] |
| 10 | PASS | Aucune vente comptant orpheline laissée en base  [0] |
| 11 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `audits/repro-vente-assurance.js`

Nature : api ; familles : non-regression, rude ; critique.

Resultat : **PASS**, bilan 17/17 OK, null s, le 2026-12-09 15:31.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | CR-01 précondition : vente assurance encaissée, encours organisme et client = part tiers payant (564)  [encours organisme\|client 564\|564 ; net 140] |
| 2 | PASS | CR-01 attendu : après annulation, l'encours revient à 0  [annulation true ; encours organisme 564 → 0 ; encours client 564 → 0] |
| 3 | PASS | CR-02 précondition : modification ouverte  [ffec5b18-c936-4381-b331-b1669b0b34b9] |
| 4 | PASS | CR-02 attendu : modification sans changement → encours = une seule part (564)  [clôture copie {"s":true,"m":"Opération effectuée avec success"} ; encours organisme 564 ; encours client 564] |
| 5 | PASS | CR-03 attendu : clôture refusée (bon déjà utilisé) → aucun encours modifié, aucune ligne tiers payant close  [clôture {"s":false,"m":"Le numéro de   ZZAUDIT-DOUBLON  est déjà utilisé par l'assureur :: ZZAUDIT-TP-CR03B"} ; encours A 353 → 353 ; encours B 212 → 212 ; vente is_Process ; lignes ZZAUDIT-TP-CR03A/50/353/is_Process/unpaid ; ZZAUDIT-TP-CR03B/30/212/is_Process/unpaid] |
| 6 | PASS | CR-03 attendu : un second essai identique ne recompte rien  [second essai false ; encours A 353 → 353] |
| 7 | PASS | CR-04 attendu : 3 paires de clôtures simultanées sur le même organisme → encours = somme des parts  [clôtures réussies 6/6 ; somme des parts 3384 ; encours organisme 3384 ; encours client 3384] |
| 8 | PASS | CR-07 attendu : une part de 1 F et un taux de 1 % renvoyés par le poste (calcul serveur : 80 %) sont refusés, ou ignorés au profit du calcul serveur  [clôture true ; part calculée [] ; ligne enregistrée ZZAUDIT-TP-CR07/80/564/is_Closed/unpaid ; encours organisme 564] |
| 9 | PASS | CR-09 attendu : ajouter un tiers payant à 250 % est refusé  [réponse {"msg":"Le taux du tiers payant doit être compris entre 0 et 100 %.","success":false,"http":200} ; lignes ZZAUDIT-TP-CR09A/70/0/is_Process/unpaid] |
| 10 | PASS | CR-10 attendu : retirer le tiers payant d'une vente assurance encaissée est refusé, la ligne reste facturable  [réponse {"msg":"Cette vente (N° 261209_00291) a été clôturée le 09/12/2026 15:30 : elle ne peut plus être mo ; lignes avant ZZAUDIT-TP-CR10/80/564/is_Closed/unpaid ; après ZZAUDIT-TP-CR10/80/564/is_Closed/unpaid] |
| 11 | PASS | CA-03 précondition : la vente du tiers payant exclu a sa ligne vente_exclu |
| 12 | PASS | CA-03 attendu : aucune des 8 ventes ordinaires suivantes n'a de ligne « vente exclue »  [0 vente(s) ordinaire(s) enregistrée(s) comme exclues, au nom de -] |
| 13 | PASS | CA-03 remise en état : une vente ordinaire après une vente « dépôt » n'est plus enregistrée comme exclue |
| 14 | PASS | CA-09 attendu : la part passe de l'organisme A à l'organisme B (encours A 564 → 0, B 0 → 564)  [réponse {"msg":"Opération effectuée avec succèss","success":true,"refId":"44227274-25c1-4cdf-abf4-c46dd5718a ; encours A 0 ; encours B 564 ; lignes ZZAUDIT-TP-CA09B/80/564/is_Closed/unpaid] |
| 15 | PASS | N5 attendu : changer le tiers payant d'une vente déjà facturée (ligne « charged ») est refusé, la ligne facturée reste  [réponse {"msg":"Cette vente a déjà été facturée à l'organisme : son client ou ses tiers payants ne se modifi ; ligne facturée encore présente ? 1 ; lignes de la vente ZZAUDIT-TP-CA09A/80/564/is_Closed/charged] |
| 16 | PASS | Aucune erreur JavaScript  [] |
| 17 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `vente/test-deuxieme-assurance.js`

Nature : api ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 14/14 PASS, null s, le 2026-12-09 15:31.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | client de test cree avec deux assurances  [{"data":{"strCODEPOSTAL":"","strLASTNAME":"E2E-P11","lgTIERSPAYANTID":"14101114831773262679","fullName":"CLIENT E2E-P11","preenregistrementstp":[],"lgCLIENTID":"2e4248fa-8b16-4cd3-9b25-6e1f92bc28f8","lgCATEGORIEAYANTDROITID":"555146116095894790","for] |
| 2 | PASS | deux liens client / assurance en base  [[["80f69bfa-9755-4194-892b-85e59e74fd95","14101114831773262679","1"],["8b743a25-c44e-4e39-a443-cc35b12a1d95","14101173521589189935","2"]]] |
| 3 | PASS | ayant droit du client de test present  [2e4248fa-8b16-4cd3-9b25-6e1f92bc28f8] |
| 4 | PASS | vente assurance de test posee avec deux lignes tiers payant |
| 5 | PASS | la modification est acceptee  [{"msg":"Opération effectuée avec succèss","success":true,"refId":"E2E-P11-V"}] |
| 6 | PASS | la vente porte toujours deux tiers payants  [[["80f69bfa-9755-4194-892b-85e59e74fd95","14101114831773262679","70","BON-PRINCIPAL"],["743e06a0-4d43-4717-84c1-ef5f728918b6","14101418243994597144","20","BON-SECOND"]]] |
| 7 | PASS | la premiere assurance est intacte  [attendu 14101114831773262679 a 70%] |
| 8 | PASS | la deuxieme assurance est bien la nouvelle  [attendu 14101418243994597144 a 20%] |
| 9 | PASS | l ancienne deuxieme assurance ne figure plus sur la vente  [TP2=14101173521589189935] |
| 10 | PASS | la reference de bon de la vente n est pas ecrasee par celle de la seconde assurance  [avant=BON-PRINCIPAL apres=BON-PRINCIPAL] |
| 11 | PASS | une vente sans ayant droit peut etre modifiee  [{"msg":"Opération effectuée avec succèss","success":true,"refId":"E2E-P11-V"}] |
| 12 | PASS | une modification impossible est refusee  [{"msg":"l'opération a échoué","success":false}] |
| 13 | PASS | un echec ne laisse pas la vente a moitie modifiee  [avant=80f69bfa-9755-4194-892b-85e59e74fd95:70:1,8b743a25-c44e-4e39-a443-cc35b12a1d95:20:2 apres=80f69bfa-9755-4194-892b-85e59e74fd95:70:1,8b743a25-c44e-4e39-a443-cc35b12a1d95:20:2] |
| 14 | PASS | aucune erreur JavaScript |

#### `retours/test-vente-assurance-enchainement.js`

Nature : ecran ; familles : ergonomie ; non critique.

Resultat : **PASS**, bilan 8/8 OK, null s, le 2026-12-09 15:31.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | ASSURANCE : client inconnu, « ajouter un nouveau client ? »  [INFOSVoulez-vous ajouter un nouveau client ?  OKOuiNonAnnuler] |
| 2 | PASS | ASSURANCE : le Taux accepte « 80 »  [80] |
| 3 | PASS | ASSURANCE : Entrée enchaîne strFIRSTNAME → strLASTNAME → strNUMEROSECURITESOCIAL → strTELEPHONE → strADRESSE → lgTIERSPAYANTID → intPOURCENTAGE → bouton  [strFIRSTNAME → strLASTNAME → strNUMEROSECURITESOCIAL → strTELEPHONE → strADRESSE → lgTIERSPAYANTID → intPOURCENTAGE → bouton] |
| 4 | PASS | CARNET : client inconnu, « ajouter un nouveau client ? »  [INFOSVoulez-vous ajouter un nouveau client ?  OKOuiNonAnnuler] |
| 5 | PASS | CARNET : le Taux accepte « 80 »  [80] |
| 6 | PASS | CARNET : Entrée enchaîne strFIRSTNAME → strLASTNAME → strNUMEROSECURITESOCIAL → strADRESSE → lgTIERSPAYANTID → intPOURCENTAGE → bouton  [strFIRSTNAME → strLASTNAME → strNUMEROSECURITESOCIAL → strADRESSE → lgTIERSPAYANTID → intPOURCENTAGE → bouton] |
| 7 | PASS | Annuler : aucun client créé |
| 8 | PASS | Aucune erreur JavaScript, aucune fenêtre du navigateur  [] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| BaseParTiersPayantCoherenceTest | PASS | 6/6 |
| PartsParModeCoherenceTest | PASS | 3/3 |
| TicketCombineCreditCoherenceTest | PASS | 1/1 |

### Vente carnet (depot) et retours carnet : Vert

Risques couverts : Solde du carnet faux, retour carnet qui ne rend pas le stock, facturation du carnet differente des ventes.

#### `audits/repro-carnet.js`

Nature : api ; familles : non-regression, bilan ; critique.

Resultat : **PASS**, bilan 10/10 OK, null s, le 2026-12-09 15:31.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | CA-06 précondition : solde du carnet dépôt d'essai = 5 000  [5000] |
| 2 | PASS | CA-06 attendu : un règlement de carnet dépôt de −1 000 F est refusé, solde inchangé  [réponse {"msg":"Le montant du règlement doit être supérieur à zéro (montant négatif ou nul refusé).","success":false,"http":200} ; solde 5000 → 5000] |
| 3 | PASS | CA-07 précondition : retour carnet de 2 boîtes créé (stock 100)  [{"data":{"id":8083},"success":true,"http":200}] |
| 4 | PASS | CA-12 attendu : le détail du retour (une entrée en stock) note stock final = stock initial + 2  [stock initial 100 ; stock final noté 102 ; quantité 2] |
| 5 | PASS | CA-07 attendu : clôturer deux fois le même retour ne recompte ni le stock ni le solde  [clôtures true/true ; stock 100 → 102 → 102 ; solde 5000 → 3290 → 3290] |
| 6 | PASS | CA-12 attendu : l'historique de stock du retour enchaîne (début + quantité = fin) et n'est écrit qu'une fois  [mouvements : 100+2=102] |
| 7 | PASS | CA-08 attendu : un retour de −3 boîtes est refusé  [réponse {"msg":"La quantité retournée doit être supérieure à zéro.","success":false,"http":200} ; stock 102 → 102] |
| 8 | PASS | CA-15 attendu : un retour sans motif est refusé avec un message (pas une erreur 500)  [HTTP 200 ; {"msg":"Choisissez le motif du retour.","success":false,"http":200}] |
| 9 | PASS | Aucune erreur JavaScript  [] |
| 10 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `ligne-comptant/test-promotion-et-carnet.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 10/10 OK, null s, le 2026-12-09 15:32.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préparation : vente assurance avec un article, colonne « C » visible  [281f2398-ee3a-4936-a887-2ccd7f1b575d] |
| 2 | PASS | Ligne rechargée : PROMOTION portée par la ligne, non cochée  [{"comptant":false,"promotion":true,"fondJaune":false,"pastille":false,"detailId":"0249dccc-deb5-4c95-acf4-78c7b6d3db6b","pu":1420,"montant":1420}] |
| 3 | PASS | Clic sur « C » d'une ligne en promotion : refus visible (bandeau), aucune requête, ligne non cochée  [Ligne en promotion : une ligne au comptant d'une vente assurance ne porte pas de promotion. \| {"comptant":false,"promotion":true,"fondJaune":false,"pastille":false,"detailId":"0249dccc-deb5-4c95-acf4-78c7b6d3db6b","pu":1420,"montant":1420} \| ] |
| 4 | PASS | PUT direct sur la ligne en promotion : refusé par le serveur  [{"http":200,"corps":{"msg":"Cette ligne est en promotion : une ligne au comptant d'une vente assurance ne porte pas de promotion.","success":false}}] |
| 5 | PASS | Sans promotion : le clic coche la ligne (PUT accepté, fond jaune, pastille)  [{"itemId":"0249dccc-deb5-4c95-acf4-78c7b6d3db6b","success":true,"venteId":"281f2398-ee3a-4936-a887-2ccd7f1b575d","comptant":true,"http":200} {"comptant":true,"promotion":false,"fondJaune":true,"pastille":true,"detailId":"0249dccc-deb5-4c95-acf4-78c7b6d3db6b","pu":1420,"montant":1420}] |
| 6 | PASS | Type Carnet : colonne « C » cachée, en-tête d'origine  [{"colonnes":[{"texte":"","largeur":34,"flex":null},{"texte":"C.CIP","largeur":140,"flex":null},{"texte":"DESIGNATION","largeur":494,"flex":2.5},{"texte":"QD","largeur":48,"flex":null},{"texte":"QS","largeur":48,"flex":null},{"texte":"P.U","largeur":80,"flex":null},{"texte":"MONTANT","largeur":90,"flex":null},{"texte":"","largeur":42,"flex":null}],"textes":",C.CIP,DESIGNATION,QD,QS,P.U,MONTANT,","colonneC":true,"colonneCVisible":false,"largeurC":0}] |
| 7 | PASS | Type Assurance : colonne « C » visible  [{"colonnes":[{"texte":"","largeur":34,"flex":null},{"texte":"C.CIP","largeur":140,"flex":null},{"texte":"DESIGNATION","largeur":454,"flex":2.5},{"texte":"QD","largeur":48,"flex":null},{"texte":"QS","largeur":48,"flex":null},{"texte":"P.U","largeur":80,"flex":null},{"texte":"MONTANT","largeur":90,"flex":null},{"texte":"C","largeur":40,"flex":null},{"texte":"","largeur":42,"flex":null}],"textes":",C.CIP,DESIGNATION,QD,QS,P.U,MONTANT,C,","colonneC":true,"colonneCVisible":true,"largeurC":40}] |
| 8 | PASS | Type Au comptant : colonne « C » cachée  [{"colonnes":[{"texte":"","largeur":34,"flex":null},{"texte":"C.CIP","largeur":140,"flex":null},{"texte":"DESIGNATION","largeur":494,"flex":2.5},{"texte":"QD","largeur":48,"flex":null},{"texte":"QS","largeur":48,"flex":null},{"texte":"P.U","largeur":80,"flex":null},{"texte":"MONTANT","largeur":90,"flex":null},{"texte":"","largeur":42,"flex":null}],"textes":",C.CIP,DESIGNATION,QD,QS,P.U,MONTANT,","colonneC":true,"colonneCVisible":false,"largeurC":0}] |
| 9 | PASS | Aucune erreur JavaScript  [] |
| 10 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `carnet-depot/test-facturation-carnet-depot.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 33/33 PASS, null s, le 2026-12-09 15:33.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | scenario A : la liste normale repond  [factures=1] |
| 2 | PASS | scenario A : aucune facture carnet depot dans la liste normale  [E2ECD-F-ORD-0] |
| 3 | PASS | scenario A : la facture provisoire du tiers payant ORDINAIRE y figure bien  [E2ECD-F-ORD-0] |
| 4 | PASS | scenario B : l onglet dedie repond  [total=3] |
| 5 | PASS | scenario B : les trois factures du carnet depot y figurent  [E2ECD-F-DEP-0,E2ECD-F-DEP-1,E2ECD-F-DEP-2] |
| 6 | PASS | scenario B : aucune facture de tiers payant ordinaire dans l onglet dedie  [E2ECD-F-DEP-0,E2ECD-F-DEP-1,E2ECD-F-DEP-2] |
| 7 | PASS | scenario B : provisoires ET definitives sont visibles cote depot  [la 0 est provisoire, la 1 est definitive] |
| 8 | PASS | scenario B : la ligne porte periode, nom, nombre de bons, montant et date  [{"template":false,"nbDossier":4,"strCODEFACTURE":"E2ECDD1","dblMONTANTRESTANT":0,"strCUSTOMER":"E2ECD-TP-DEPOT","lgFACTUREID":"E2ECD-F-DEP-1","strFULLNAME":"E2ECD CARNET DEPOT","periode":"DU 01/09/2024 AU 30/09/2024","dtFINFACTURE":"30/09/2024","strADRESSE":"YAMOUSSOUKRO","strCOD] |
| 9 | PASS | scenario B : le filtre tpid restreint bien a un carnet  [total=3] |
| 10 | PASS | scenario B : demander un tiers payant ORDINAIRE dans l onglet dedie ne rend rien  [total=0] |
| 11 | PASS | scenario C : l ecran normal ne propose pas les bons du carnet depot  [E2ECD TP ORDINAIRE] |
| 12 | PASS | scenario C : l ecran normal propose bien les bons du tiers payant ordinaire  [E2ECD TP ORDINAIRE] |
| 13 | PASS | scenario C : l ecran dedie propose les bons du carnet depot  [E2ECD CARNET DEPOT] |
| 14 | PASS | scenario C : l ecran dedie ne propose aucun bon de tiers payant ordinaire  [E2ECD CARNET DEPOT] |
| 15 | PASS | scenario C : le mode BONS applique lui aussi la separation  [E2ECD-B-DEP] |
| 16 | PASS | scenario C : en mode BONS, le circuit normal ignore le bon du depot  [E2ECD-B-ORD] |
| 17 | PASS | scenario G : le total annonce ne compte aucun tiers payant ordinaire  [annonce=3 reel=3] |
| 18 | PASS | scenario G : la premiere page rend le nombre demande  [page 1 = 2 lignes] |
| 19 | PASS | scenario G : les pages ne se recouvrent pas  [{"page1":["E2ECD-F-DEP-0","E2ECD-F-DEP-1"],"page2":["E2ECD-F-DEP-2"]}] |
| 20 | PASS | scenario F : un modele DETAIL_ARTICLE actif est configure  [modeles = 1] |
| 21 | PASS | scenario F : l impression detaillee aboutit et rend un PDF  [%PDF-1.5 %âãÏÓ 4 0 obj <</Filter/FlateDecode/Length 927>>stream x­W]râF~×)ú×ùoBh½Ê£"U©JQ¶ÖE ðØMr=Â^ÃGñ{yÄ2Ô¸Íèëþæîß~ j(o´ >~p½ (~Ü] |
| 22 | PASS | scenario F : le document annonce le detail des medicaments  [texte=3954] |
| 23 | PASS | scenario F : les medicaments sont regroupes par vente  [texte=3954] |
| 24 | PASS | scenario F : le document contient les medicaments de la vente  [cip cherches=8452598,8452598D texte=3954] |
| 25 | PASS | scenario F : le document porte un total general  [texte=3954] |
| 26 | PASS | l onglet FACTURES est present dans Gerer carnet depot  [["VENTES","REGLEMENTS","DEPENSES","PRODUITS","FACTURES"]] |
| 27 | PASS | l onglet porte les colonnes demandees  [["Période facturée","Dépôt / tiers-payant","N° facture","Nbre bons","Montant net","Date facture","Voir","Imprimer","Supprimer"]] |
| 28 | PASS | l onglet est rempli avec les factures carnet depot  [lignes=3] |
| 29 | PASS | le bouton « Créer une facture » est present |
| 30 | PASS | voir, imprimer et supprimer sur la ligne, suppression multiple en haut  [icones=3 bouton haut imprimer=false] |
| 31 | PASS | scenario D : l ecran de creation s ouvre en mode carnet depot  ["Facturation des carnets dépôt"] |
| 32 | PASS | scenario D : ses magasins transmettent carnetDepot au serveur  [[{"carnetDepot":true},{"carnetDepot":true},{"carnetDepot":true}]] |
| 33 | PASS | aucune erreur JavaScript |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| ReglementCarnetDepotControleTest | PASS | 2/2 |

### Caisse, billettage, ticket Z : Vert

Risques couverts : Ecart de caisse faux, billettage mal corrige, ticket Z different de la base, paiement mixte compte en especes.

#### `caisse/test-caisse-ouverture-cloture-1511.js`

Nature : ecran ; familles : ergonomie, bilan ; critique.

Resultat : **PASS**, bilan 16/16 OK, null s, le 2026-12-09 15:33.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Menu « Ouverture/clôture caisse » présent, les deux anciens masqués  [["caisseouverturecloture=true","ouverturecaissemanger=false","caissemanger=false"]] |
| 2 | PASS | Aucune fenêtre ouverte par la navigation  [] |
| 3 | PASS | Caisse fermée : ouverture active, clôture grisée, bandeau « fermée »  [{"ouverture":true,"cloture":false,"bandeau":"Caisse fermée : ouvrez-la à gauche.","fond":"","bouton":"Clôturer la caisse","titreO":"Ouverture de caisse","titreC":"Clôture de caisse"}] |
| 4 | PASS | Ergonomie : l'écran tient dans la largeur (1366 px), ouverture à gauche, clôture à droite, sans défilement horizontal  [{"defile":false,"droite":1366,"fenetre":1366,"gauche":310,"finCloture":1090,"cote":true}] |
| 5 | PASS | Fond de -500 : refusé dans le champ, aucune fenêtre, aucune caisse ouverte  [{"saisi":"-500","valide":false,"erreur":"<ul class=\"x-list-plain\"><li role=\"alert\">Montant en francs entiers, sans virgule ni décimale</li><li role=\"alert\">La valeur de ce champ ne peut être n&eacute;gative</li></ul>"}] |
| 6 | PASS | Saisie : le champ affiche le fond tapé  [15500] |
| 7 | PASS | Ouverture : la question d'impression du ticket est posée  [MessageConfirmation de l'impression du ticket  OKOuiNonAnnuler] |
| 8 | PASS | Caisse ouverte : ouverture grisée, clôture active, bandeau « ouverte »  [{"ouverture":false,"cloture":true,"bandeau":"Caisse ouverte depuis le 09/12/2026 15:33 : clôturez-la à droite.","fond":"15.500 CFA","bouton":"Clôturer la caisse","titreO":"Ouverture de caisse","titreC":"Clôture de caisse"}] |
| 9 | PASS | Bilan ouverture : un fond, un résumé en service (15 500), un mouvement « fond de caisse » de 15 500, une transaction, une trace  [{"fonds":"15500.000","resumes":"is_Using/15500","mvt":"1/15500.000","transactions":"15500","traces":1}] |
| 10 | PASS | Rapprochement : fond affiché = base (15500)  [15.500 CFA] |
| 11 | PASS | Premier clic : le bouton demande confirmation, aucune fenêtre  [{"e2":{"ouverture":false,"cloture":true,"bandeau":"Caisse ouverte depuis le 09/12/2026 15:33 : clôturez-la à droite.","fond":"15.500 CFA","bouton":"Confirmer la clôture ?","titreO":"Ouverture de caisse","titreC":"Clôture de caisse"},"fenetres":[],"message2":""}] |
| 12 | PASS | Sans second clic en 10 s : le bouton revient, rien n'est écrit  [Clôturer la caisse ; is_Using/15500] |
| 13 | PASS | Après la clôture : l'écran reste ouvert et relit son état (fermée, ouverture active, clôture grisée)  [{"ouverture":true,"cloture":false,"bandeau":"Caisse fermée : ouvrez-la à gauche.","fond":"","bouton":"Clôturer la caisse","titreO":"Ouverture de caisse","titreC":"Clôture de caisse"}] |
| 14 | PASS | Bilan clôture : le résumé passe à « is_Process », un billetage (1, 1, 0, 0, 1, 0), une trace, aucun autre mouvement  [{"resumes":"is_Process/15500","billetage":"1/1/0/0/1/0","mvts":1,"traces":1}] |
| 15 | PASS | Aucune erreur JavaScript  [] |
| 16 | PASS | Nettoyage : rien ne reste du test, la caisse mise de côté est rendue |

#### `caisse/test-correction-billetage-0312.js`

Nature : ecran ; familles : bilan, rapprochement ; critique.

Resultat : **PASS**, bilan 38/38 OK, null s, le 2026-12-09 15:34.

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
| 9 | PASS | Correction 1 : enregistrée ; base = fenêtre (billetage 177750, écart -9600, coupures)  [base 177750,-9600,11,9,7,4,7,1250 ; fenêtre {"numero":1,"date":"09/12/2026 15:33","auteur":"[nom masque]","commentaire":"Recomptage : un billet de 10 000 compté deux fois","dixMille":11,"cinqMille":9,"deuxMille":7,"mille":4,"cinqCent":7,"autre":1250,"total":177750,"ecart":-9600} ; Attendu : 187.350 Billetage : 177.750 Écart : -9600 modifié Corrections : 1 / 3] |
| 10 | PASS | Correction 1 : trace complète (qui, quand, commentaire, avant = version précédente, après, attendu, écarts)  [90000000000000000001\|Recomptage : un billet de 10 000 compté deux fois\|12\|9\|7\|4\|3\|1850\|186350\|11\|9\|7\|4\|7\|1250\|177750\|187350\|-1000\|-9600\|1] |
| 11 | PASS | Correction 1 : grille = base (billetage, écart), badge « modifié » (1 correction(s))  [{"billetage":177750,"ecart":-9600,"corrections":1,"texte":"[nom masque] 0 187.350 0 187.350 modifié177.750 -9600 0 23/11/2024 08:00 23/11/2024 19:00 Fermée ","badge":true}] |
| 12 | PASS | Correction 2 : nouveau total et nouvel écart calculés dans la fenêtre pendant la saisie  [Nouveau total : 168.750   Nouvel écart : -18600] |
| 13 | PASS | Correction 2 : 1er clic = confirmation dans le bouton (montants avant → après), rien d'écrit, aucune fenêtre  [Confirmer : billetage 177.750 → 168.750, écart -9600 → -18600] |
| 14 | PASS | Correction 2 : enregistrée ; base = fenêtre (billetage 168750, écart -18600, coupures)  [base 168750,-18600,11,10,0,4,7,1250 ; fenêtre {"numero":2,"date":"09/12/2026 15:33","auteur":"[nom masque]","commentaire":"Billets de 2 000 rangés avec les 5 000","dixMille":11,"cinqMille":10,"deuxMille":0,"mille":4,"cinqCent":7,"autre":1250,"total":168750,"ecart":-18600} ; Attendu : 187.350 Billetage : 168.750 Écart : -18600 modifié Corrections : 2 / 3] |
| 15 | PASS | Correction 2 : trace complète (qui, quand, commentaire, avant = version précédente, après, attendu, écarts)  [90000000000000000001\|Billets de 2 000 rangés avec les 5 000\|11\|9\|7\|4\|7\|1250\|177750\|11\|10\|0\|4\|7\|1250\|168750\|187350\|-9600\|-18600\|1] |
| 16 | PASS | Correction 2 : grille = base (billetage, écart), badge « modifié » (2 correction(s))  [{"billetage":168750,"ecart":-18600,"corrections":2,"texte":"[nom masque] 0 187.350 0 187.350 modifié168.750 -18600 0 23/11/2024 08:00 23/11/2024 19:00 Fermée ","badge":true}] |
| 17 | PASS | Correction 3 : nouveau total et nouvel écart calculés dans la fenêtre pendant la saisie  [Nouveau total : 183.500   Nouvel écart : -3850] |
| 18 | PASS | Correction 3 : 1er clic = confirmation dans le bouton (montants avant → après), rien d'écrit, aucune fenêtre  [Confirmer : billetage 168.750 → 183.500, écart -18600 → -3850] |
| 19 | PASS | Correction 3 : enregistrée ; base = fenêtre (billetage 183500, écart -3850, coupures)  [base 183500,-3850,13,10,0,0,7,0 ; fenêtre {"numero":3,"date":"09/12/2026 15:33","auteur":"[nom masque]","commentaire":"Coffre recompté avec le pharmacien","dixMille":13,"cinqMille":10,"deuxMille":0,"mille":0,"cinqCent":7,"autre":0,"total":183500,"ecart":-3850} ; Attendu : 187.350 Billetage : 183.500 Écart : -3850 modifié Corrections : 3 / 3] |
| 20 | PASS | Correction 3 : trace complète (qui, quand, commentaire, avant = version précédente, après, attendu, écarts)  [90000000000000000001\|Coffre recompté avec le pharmacien\|11\|10\|0\|4\|7\|1250\|168750\|13\|10\|0\|0\|7\|0\|183500\|187350\|-18600\|-3850\|1] |
| 21 | PASS | Correction 3 : grille = base (billetage, écart), badge « modifié » (3 correction(s))  [{"billetage":183500,"ecart":-3850,"corrections":3,"texte":"[nom masque] 0 187.350 0 187.350 modifié183.500 -3850 0 23/11/2024 08:00 23/11/2024 19:00 Fermée ","badge":true}] |
| 22 | PASS | Après 3 corrections : 4 versions affichées (clôture + 3), plus de formulaire ni de bouton de correction  [[[0,186350,-1000],[1,177750,-9600],[2,168750,-18600],[3,183500,-3850]]] |
| 23 | PASS | 4e correction envoyée quand même : refusée (3 au plus), billetage inchangé  [{"msg":"Ce billetage a déjà été corrigé 3 fois : plus aucune correction possible.","success":false}] |
| 24 | PASS | Caisse B jamais corrigée : pas de badge, écart 0  [{"billetage":50000,"ecart":0,"corrections":0,"texte":"[nom masque] 0 50.000 0 50.000 50.000 0 0 23/11/2024 08:00 23/11/2024 19:00 Fermée ","badge":false}] |
| 25 | PASS | Relevé PDF de la Gestion de caisse : billetage corrigé (183 500) et écart recalculé (-3 850) de A, comme la grille et la base  [[nom masque]                                         0          187 350          187 350           183 500        -3 850           0] |
| 26 | PASS | Ticket Z du 2024-11-23 identique avant et après les 3 corrections  [{"data":{"datas":[{"modePaymentAmounts":[{"modeLibelle":"Espèce(COMPT/CRED)","montant":"698 097"},{"modeLibelle":"Crédit(ASS/CARN)","montant":"123 937 / {"data":{"datas":[{"modePaymentAmounts":[{"modeLibelle":"Espèce(COMPT/CRED)","montant":"698 097"},{"modeLibelle":"Crédit(ASS/CARN)","montant":"123 937] |
| 27 | PASS | Journal : une ligne par correction (3)  [3] |
| 28 | PASS | Bilan : aucun mouvement de caisse, transaction, recette, résumé de caisse, billetage ou coupure en plus ; solde du soir, statut et date de A inchangés ; caisse B et soldes des caisses inchangés  [avant 4404\|524906\|502553\|3036\|3024\|3024\|0/187350/is_Process/2024-11-23 19:00:00\|50000/is_Process\|50000.00/5/0/0/0/0/0\|32\|6851017.00 / après 4404\|524906\|502553\|3036\|3024\|3024\|0/187350/is_Process/2024-11-23 19:00:00\|50000/is_Process\|50000.00/5/0/0/0/0/0\|32\|6851017.00 (écarts : )] |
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

Resultat : **PASS**, bilan 16/16 OK, null s, le 2026-12-09 15:34.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : le compte e2e n'a ni caisse ouverte ou à valider, ni fond en attente, ni caisse  [0 0 0] |
| 2 | PASS | G5 : fond de -500 : signe refusé à la saisie ou fond refusé, aucune caisse ouverte  [-500 \| <ul class="x-list-plain"><li role="alert">Montant en francs entiers, sans virgule ni décimale</li><li role="alert">La valeur de ce champ ne peut être n&eacute;gative</li></ul> \|  \| ] |
| 3 | PASS | G5 : ouverture avec un fond de 0 (usage de l'officine) : caisse ouverte  [MessageConfirmation de l'impression du ticketOKOuiNonAnnuler \| 4148f730-2b2a-4837-a468-1a12e9451d75 0] |
| 4 | PASS | G2 : sortie de caisse de 0 refusée, rien d'enregistré  [Mouvement de caisseLe montant doit être supérieur à 0.OKOuiNonAnnuler \| mouvements ] |
| 5 | PASS | G2 : double clic sur « Enregistrer » : un seul mouvement, sortie enregistrée en négatif  [-2000.000] |
| 6 | PASS | G2 : bilan de la sortie : un seul mouvement de transaction, de 2 000  [1 2000] |
| 7 | PASS | G1 : billetage trop grand (14 333 284 236) refusé avec un message, aucun billetage, caisse toujours ouverte  [1433328 \| Clôture de caisseBilletage invalide : le total dépasse ce que la caisse peut enregistrer. Vérifiez les nombres de billets saisisOKOuiNonAnnuler \| 0 is_Using] |
| 8 | PASS | G1 : VALIDER dans deux onglets en même temps : un seul billetage (52 000), caisse fermée  [1 52000 is_Process] |
| 9 | PASS | G1 : l'autre onglet affiche le refus  [INFOOpération effectuée avec succèsOKOuiNonAnnuler \| Clôture de caisseImpossible de cloturer cette caisse [4148f730-2b2a-4837-a468-1a12e9451d75]. Elle est déjà ferméeOKOuiNonAnnuler] |
| 10 | PASS | G1 : total du billetage = somme des coupures  [52000 52000] |
| 11 | PASS | G3 : avant validation, la clôture de la caisse est listée avec l'icône de validation |
| 12 | PASS | Rapprochement « Gestion Caisse » : fond, billetage, solde et écart affichés = base (fond 0, billetage 52 000)  [écran 0 52000 -2000 50000 \| base 0 52000 -2000 50000] |
| 13 | PASS | Bilan de la clôture : un seul détail de coupures (5 × 10 000, 2 × 1 000)  [1 5 2] |
| 14 | PASS | G3 : clôture validée : l'icône « Annuler la clôture » n'est plus proposée, le billetage reste  [is_Closed] |
| 15 | PASS | Aucune erreur JavaScript  [] |
| 16 | PASS | Données d'essai retirées |

#### `caisse/test-mvt-caisse.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 11/11 PASS, null s, le 2026-12-09 15:35.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | ecran mvtcaissemanager ouvert |
| 2 | PASS | le filtre Type ne propose que les trois types du journal  [["Entrees de caisse","Reglements 1/3 pay.","Sorties de caisse"]] |
| 3 | PASS | Tous les types envoie bien les trois types  [typeMvtId=5,3,4   (2 requetes observees)] |
| 4 | PASS | le formulaire ne propose que les trois types du journal  [["Entrees de caisse","Reglements 1/3 pay.","Sorties de caisse"]] |
| 5 | PASS | la date du mouvement est initialisee au jour  [true] |
| 6 | PASS | le mode de reglement est masque  [true] |
| 7 | PASS | le mode de reglement conserve sa valeur en arriere-plan  ["1"] |
| 8 | PASS | le montant est sur la meme ligne que le champ Especes  [{"memeLigne":true,"typeRegl":"Especes"}] |
| 9 | PASS | Tous les types ramene bien les trois natures de mouvement  [["Entrees de caisse","Reglements 1/3 pay.","Sorties de caisse"]] |
| 10 | PASS | un type choisi ne ramene que ce type  [["Entrees de caisse"]] |
| 11 | PASS | aucune erreur JavaScript |

#### `caisse/test-paiement-mixte-1911.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 13/13 OK, null s, le 2026-12-09 15:36.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : deux produits de prix différents, un client standard d'essai  [8521460 1310 8017371 2865] |
| 2 | PASS | Trois ventes terminées à l'écran (espèces + Wave, espèces, espèces + Orange)  [[[2620,875,2245,{"extra":"10","mobile":875},"Opération effectuée avec success "],[8595,0,8595,{"extra":null,"mobile":0},"Opération effectuée avec success "],[3930,3830,100,{"extra":"7","mobile":3830},"Opération effectuée avec success "]]] |
| 3 | PASS | V1 : écran (Wave saisi) = règlements : Wave 875, espèces 1745 (monnaie 500 rendue, non comptée)  [1:1745,10:875 {"extra":"10","mobile":875}] |
| 4 | PASS | V2 : un seul règlement espèces = net  [1:8595] |
| 5 | PASS | V3 : écran (Orange saisi) = règlements : Orange 3830, espèces 100  [1:100,7:3830] |
| 6 | PASS | Bilan : un mouvement par vente, mode espèces, montant = net (une seule ligne, détail dans les règlements)  [1:2620:1 \|\| 1:8595:1 \|\| 1:3930:1] |
| 7 | PASS | ERP ca-comptant : espèces + 10440 (parts espèces), mobile + 4705  [espèces +10440, mobile +4705 ; {"detailMobile":[],"montantCredit":0,"mvtDate":"20261209","remiseSurCA":0,"totCB":0,"totChq":0,"totEsp":150130,"totMobile":4705,"totPointsFidelite":0,"totTVA":4965,"totTicketMonnaie":0,"totVirement":0] |
| 8 | PASS | V1 et V2 annulées par « Annuler.Vente »  [200 200] |
| 9 | PASS | Bilan de l'annulation : un mouvement opposé de plus par vente, rien pour V3 |
| 10 | PASS | Écran Ventes annulées, « Total annulation » : + 10340 (espèces rendues), pas + 11215  [0 -> 10340] |
| 11 | PASS | Pilotage, tuile « Ventes annulées » : « dont … rendus en espèces » = parts espèces des annulations du jour (10340, ancienne lecture 11215)  [10340 ; écran 10340 ; {"reference":0,"libelleReference":"Période précédente de 1 jour(s) : du 08/12/2026 au 08/12/2026","valeur":2,"unite":"","libelle":"Ventes annulées","cle":"annulees","sousTitre":"11215 FCFA annulés, do] |
| 12 | PASS | Aucune erreur JavaScript  [] |
| 13 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `caisse/test-ticketz.js`

Nature : ecran ; familles : rapprochement, delai ; critique.

Resultat : **PASS**, bilan 18/18 OK, null s, le 2026-12-09 15:37.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Connexion du compte d'essai  [{"lg_EMPLACEMENT_ID":"1","privileges":[{"name":"canUpdatePrice","value":true},{"] |
| 2 | PASS | Ticket Z sur 24 jours (ALL) : recapitulatif rendu  [19 caissiers] |
| 3 | PASS | Ticket Z sur 24 jours (ALL) en moins de 5 s  [1458 ms] |
| 4 | PASS | Ticket Z sur 24 jours (VENTE) : recapitulatif rendu  [15 caissiers] |
| 5 | PASS | Ticket Z sur 24 jours (VENTE) en moins de 5 s  [487 ms] |
| 6 | PASS | Tableau de bord : composant ExtJS, aucun iframe (paramètre sur ANCIEN)  [{"tableau":1,"iframes":0}] |
| 7 | PASS | Ticket Z : ouvert par le menu, sans iframe |
| 8 | PASS | Ticket Z : chargé à l'ouverture sur la journée (00:00 - 23:59, tous)  [{"description":"ALL","userId":"ALL","dtStart":"2026-12-09","hrStart":"00:00","dtEnd":"2026-12-09","hrEnd":"23:59"}] |
| 9 | PASS | Un jour récent a un Ticket Z  [2026-12-08] |
| 10 | PASS | Ticket Z de la veille : une carte par caissier + le total général, montants de l'API  [4 cartes / 4] |
| 11 | PASS | Couleurs : en-têtes des récapitulatifs colorés, deux caissiers voisins de couleurs différentes, total général coloré  [{"entetes":["rgb(31, 111, 178)","rgb(22, 133, 107)","rgb(142, 68, 173)"],"total":"rgb(31, 58, 95)","ligneTotal":"rgb(232, 245, 238)","totalTexte":"rgb(31, 58, 95)"}] |
| 12 | PASS | « Ventes uniquement » relance la recherche avec ce filtre  [{"description":"VENTE","userId":"ALL","dtStart":"2026-12-08","hrStart":"00:00","dtEnd":"2026-12-08","hrEnd":"23:59"}] |
| 13 | PASS | « Envoyer SMS » et « Imprimer » : appel envoyé, état dans le bouton  [SMS envoyé / Envoyé à l'imprimante] |
| 14 | PASS | Les boutons reprennent leur libellé |
| 15 | PASS | Aperçu : période, filtre et récapitulatif  [Imprimer Fermer |
| 16 | PASS | Retour au tableau de bord après le Ticket Z : toute la largeur  [{"corps":1567,"tableau":1551}] |
| 17 | PASS | Aucune boîte de dialogue  [] |
| 18 | PASS | Paramètre du tableau de bord remis |

#### `plan0512/test-ticketz-balance-especes-0512.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 29/29 OK, null s, le 2026-12-09 15:37.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : jour d'essai passé avec ventes comptant et crédit (2026-11-16) |
| 2 | PASS | Z : libellés « Espèce(COMPT/CRED) » et « Crédit(ASS/CARN) », plus de « Espèce(vno/vo) » ni « Crédit(vno/vo) »  [Espèce(COMPT/CRED) ; Crédit(ASS/CARN) ; OM (vno/vo) ; WAVE (vno/vo) ; MTN (vno/vo) ; Crédit(ASS/CARN)] |
| 3 | PASS | Z : « CHIFFRE D'AFFAIRES TOTAL GLOBAL » en tête des totaux, = base (net TTC des ventes du jour, sans les produits hors CA)  [{"ecran":7875831,"base":7875831}] |
| 4 | PASS | Z : chiffre d'affaires global inchangé par les mouvements de caisse (bilan)  [7875831 / 7875831] |
| 5 | PASS | Jeu varié : le jour d'essai a des ventes de produits hors chiffre d'affaires (sinon le contrôle ne prouve rien)  [306500] |
| 6 | PASS | Rapprochement : CA du Z = CA de la balance (même jour)  [7875831 / 7875831] |
| 7 | PASS | Z : ligne « VENTES HORS CHIFFRE D'AFFAIRES » = base, juste après le CA  [[["CHIFFRE D'AFFAIRES TOTAL GLOBAL","7 875 831"],["VENTES HORS CHIFFRE D'AFFAIRES","306 500"],["TOTAL ESP","4 518 610"]]] |
| 8 | PASS | Z caisse d'essai : solde ticket monnaie = 450 + 300 - 200 = 550  [[["Espèce Entrée","700"],["Espèce Règlement","2 500"],["Espèce Sortie","-1 000"],["Monnaie conservée (ticket)","750"],["Ticket monnaie remboursé","-200"],["Total espèce hors ticket monnaie","2 200"],["Solde ticket monnaie","550"],["POINT CAISSIÈRE RÉEL","2 750"],["Total Regl Ch","7 000"]]] |
| 9 | PASS | Z caisse d'essai : point caissière réel = espèces hors ticket monnaie + solde  [2200 + 550 = 2750] |
| 10 | PASS | Z caisse d'essai (bilan) : point réel = total espèce d'avant + 2 750 ; hors ticket monnaie = avant + 2 200  [0 -> 2200 / 2750] |
| 11 | PASS | Z caisse d'essai : lignes du ticket monnaie à part (gardée 750, remboursée -200)  [[["Monnaie conservée (ticket)","750"],["Ticket monnaie remboursé","-200"],["Total espèce hors ticket monnaie","2 200"],["Solde ticket monnaie","550"]]] |
| 12 | PASS | Z (bilan) : cartes des autres caissiers inchangées  [12 caissier(s)] |
| 13 | PASS | Z : TOTAL ESP = somme des points caissière (ou total espèce) des caisses  [4518610 / 4518610] |
| 14 | PASS | Z (bilan) : TOTAL ESP +2 750, TOTAL CH +7 000  [4515860 -> 4518610 ; CH null -> 7000] |
| 15 | PASS | Z : TOTAL MONNAIES DUES = base (750) et TOTAL MONNAIES REMBOURSÉES = base (200)  [{"dues":750,"remb":200,"lignes":[["TOTAL CRÉDIT(ASS/CARN)","1 800 576"],["TOTAL MONNAIES DUES (TICKET)","750"],["TOTAL MONNAIES REMBOURSÉES","200"]]}] |
| 16 | PASS | Z : totaux sans ticket monnaie avant le jeu (pas de ligne de monnaies)  [["CHIFFRE D'AFFAIRES TOTAL GLOBAL","VENTES HORS CHIFFRE D'AFFAIRES","TOTAL ESP","TOTAL OM","TOTAL WAVE","TOTAL MTN","TOTAL CB","TOTAL CRÉDIT(ASS/CARN)"]] |
| 17 | PASS | Z : écran = réponse du serveur (totaux)  [] |
| 18 | PASS | Balance : total espèces = espèces des ventes + espèces hors CA + espèces des mouvements (base)  [{"mouvements":2750,"montant":4518610,"ventes":4372860,"horsCa":143000} base mvts 2750 hors CA 143000] |
| 19 | PASS | Balance (bilan) : total espèces +2 750 (le chèque n'y entre pas)  [4515860 -> 4518610] |
| 20 | PASS | Balance écran : ligne « TOTAL ESPÈCES (ventes + mouvements) » et tuile « Total espèces » = réponse  [{"ligne":"4.518.610","libelle":"TOTAL ESPÈCES (ventes + mouvements)","kpi":"4.518.610","horsCa":"143.000"}] |
| 21 | PASS | Rapprochement : TOTAL ESP du Z = TOTAL ESPÈCES de la balance (même jour)  [4518610 / 4518610] |
| 22 | PASS | Balance écran : ligne « dont espèces hors chiffre d'affaires » = réponse = base  [{"ligne":"4.518.610","libelle":"TOTAL ESPÈCES (ventes + mouvements)","kpi":"4.518.610","horsCa":"143.000"}] |
| 23 | PASS | Rapprochement : variation du total espèces identique au Z et à la balance (+2 750 des deux côtés)  [2750 / 2750] |
| 24 | PASS | PDF de la balance : ligne « TOTAL ESPÈCES (ventes + mouvements) » et « Total espèces » du résumé = écran  [{"lPdf":"TOTAL ESPÈCES (ventes + mouvements)                                                     4 518 610","kPdf":"Total espèces                                                     4 518 610                        Ratio V/A                                                           1.66","attendu":"4 518 610"}] |
| 25 | PASS | PDF de la balance : ligne « dont espèces hors chiffre d'affaires » = base  [dont espèces hors chiffre d'affaires                                                   143 000 / 143 000] |
| 26 | PASS | Ergonomie 1 280 × 600 : aucune carte du Z ne déborde  [] |
| 27 | PASS | Délais : Z et balance affichés sous 15 s  [922 / 142 ms] |
| 28 | PASS | Aucune erreur JavaScript  [] |
| 29 | PASS | Jeu d'essai retiré |

#### `caisse/test-liste-caisse-export-1911.js`

Nature : ecran ; familles : rapprochement ; non critique.

Resultat : **PASS**, bilan 63/63 OK, null s, le 2026-12-09 15:39.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu A : bouton « Exporter » (Excel, CSV) présent |
| 2 | PASS | Jeu A : écran parcouru en entier (139 page(s)), total = base  [2490 lignes / total 2490 / base 2490] |
| 3 | PASS | Jeu A, Excel : fichier en moins de 10000 ms  [2579 ms] |
| 4 | PASS | Jeu A, Excel : nom du fichier  [liste_caisse_2026-10-27_2026-10-29.xlsx] |
| 5 | PASS | Jeu A, Excel : titre et critères (période, heures)  [LISTE DE CAISSE         \| Période : du 27/10/2026 00:00 au 29/10/2026 23:59         \|         ] |
| 6 | PASS | Jeu A, Excel : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 7 | PASS | Jeu A, Excel : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",123800],["Especes",10738263],["MTN",5200],["ORANGE",573175],["WAVE",3703335],["Cheques",722285],["Annulation",-89995]] / [["Carte Bancaire",123800],["Especes",10738263],["MTN",5200],["ORANGE",573175],["WAVE",3703335],["Cheques",722285],["Annulation",-89995]]] |
| 8 | PASS | Jeu A, Excel : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [2490 / 2490 ] |
| 9 | PASS | Jeu A, CSV : fichier en moins de 10000 ms  [278 ms] |
| 10 | PASS | Jeu A, CSV : nom du fichier  [liste_caisse_2026-10-27_2026-10-29.csv] |
| 11 | PASS | Jeu A, CSV : en-tête du CSV  [Ligne;Type mouvement;Référence;Opérateur;Client;Date;Heure;Montant;Règlements] |
| 12 | PASS | Jeu A : CSV = Excel, cellule par cellule  [2497 / 2497] |
| 13 | PASS | Jeu A, CSV : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 14 | PASS | Jeu A, CSV : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",123800],["Especes",10738263],["MTN",5200],["ORANGE",573175],["WAVE",3703335],["Cheques",722285],["Annulation",-89995]] / [["Carte Bancaire",123800],["Especes",10738263],["MTN",5200],["ORANGE",573175],["WAVE",3703335],["Cheques",722285],["Annulation",-89995]]] |
| 15 | PASS | Jeu A, CSV : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [2490 / 2490 ] |
| 16 | PASS | Jeu B : bouton « Exporter » (Excel, CSV) présent |
| 17 | PASS | Jeu B : écran parcouru en entier (8 page(s)), total = base  [143 lignes / total 143 / base 143] |
| 18 | PASS | Jeu B, Excel : fichier en moins de 10000 ms  [272 ms] |
| 19 | PASS | Jeu B, Excel : nom du fichier  [liste_caisse_2026-09-12_2026-09-12.xlsx] |
| 20 | PASS | Jeu B, Excel : titre et critères (période, heures)  [LISTE DE CAISSE         \| Période : du 12/09/2026 08:00 au 12/09/2026 11:30         \|         ] |
| 21 | PASS | Jeu B, Excel : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 22 | PASS | Jeu B, Excel : totaux par mode de règlement = barre du bas de l'écran  [[["Especes",580086],["WAVE",167455]] / [["Especes",580086],["WAVE",167455]]] |
| 23 | PASS | Jeu B, Excel : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [143 / 143 ] |
| 24 | PASS | Jeu B, CSV : fichier en moins de 10000 ms  [164 ms] |
| 25 | PASS | Jeu B, CSV : nom du fichier  [liste_caisse_2026-09-12_2026-09-12.csv] |
| 26 | PASS | Jeu B, CSV : en-tête du CSV  [Ligne;Type mouvement;Référence;Opérateur;Client;Date;Heure;Montant;Règlements] |
| 27 | PASS | Jeu B : CSV = Excel, cellule par cellule  [145 / 145] |
| 28 | PASS | Jeu B, CSV : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 29 | PASS | Jeu B, CSV : totaux par mode de règlement = barre du bas de l'écran  [[["Especes",580086],["WAVE",167455]] / [["Especes",580086],["WAVE",167455]]] |
| 30 | PASS | Jeu B, CSV : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [143 / 143 ] |
| 31 | PASS | Jeu C : bouton « Exporter » (Excel, CSV) présent |
| 32 | PASS | Jeu C : écran parcouru en entier (3 page(s)), total = base  [42 lignes / total 42 / base 42] |
| 33 | PASS | Jeu C, Excel : fichier en moins de 10000 ms  [246 ms] |
| 34 | PASS | Jeu C, Excel : nom du fichier  [visualisation_caisse_2026-09-01_2026-09-30.xlsx] |
| 35 | PASS | Jeu C, Excel : titre et critères (période, heures, type de règlement)  [VISUALISATION DE LA CAISSE         \| Période : du 01/09/2026 00:00 au 30/09/2026 23:59         \| Type de règlement : Carte Bancaire         \|         ] |
| 36 | PASS | Jeu C, Excel : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 37 | PASS | Jeu C, Excel : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",1354200],["Especes",6800],["Annulation",-66345]] / [["Carte Bancaire",1354200],["Especes",6800],["Annulation",-66345]]] |
| 38 | PASS | Jeu C, Excel : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [42 / 42 ] |
| 39 | PASS | Jeu C, CSV : fichier en moins de 10000 ms  [159 ms] |
| 40 | PASS | Jeu C, CSV : nom du fichier  [visualisation_caisse_2026-09-01_2026-09-30.csv] |
| 41 | PASS | Jeu C, CSV : en-tête du CSV  [Ligne;Type mouvement;Référence;Opérateur;Client;Date;Heure;Montant;Règlements] |
| 42 | PASS | Jeu C : CSV = Excel, cellule par cellule  [45 / 45] |
| 43 | PASS | Jeu C, CSV : rapprochement export / écran, mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 44 | PASS | Jeu C, CSV : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",1354200],["Especes",6800],["Annulation",-66345]] / [["Carte Bancaire",1354200],["Especes",6800],["Annulation",-66345]]] |
| 45 | PASS | Jeu C, CSV : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [42 / 42 ] |
| 46 | PASS | Jeu D : bouton « Exporter » (Excel, CSV) présent |
| 47 | PASS | Jeu D : écran parcouru (première page), total = base  [18 lignes / total 20719 / base 20719] |
| 48 | PASS | Jeu D, Excel : fichier en moins de 10000 ms  [1363 ms] |
| 49 | PASS | Jeu D, Excel : nom du fichier  [liste_caisse_2026-09-01_2026-09-30.xlsx] |
| 50 | PASS | Jeu D, Excel : titre et critères (période, heures)  [LISTE DE CAISSE         \| Période : du 01/09/2026 00:00 au 30/09/2026 23:59         \|         ] |
| 51 | PASS | Jeu D, Excel : rapprochement export / écran (première page), mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 52 | PASS | Jeu D, Excel : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",1354200],["DJAMO",7565],["Especes",89458956],["MOOV",16345],["MTN",215555],["ORANGE",4830215],["Virement",60],["WAVE",27928443],["Annulation",-863335]] / [["Carte Bancaire",1354200],["DJAMO",7565],["Especes",89458956],["MOOV",16345],["MTN",215555],["ORANGE",4830215],["Virement",60],["WAVE",27928443],["Annulation",-863335]]] |
| 53 | PASS | Jeu D, Excel : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [20719 / 20719 ] |
| 54 | PASS | Jeu D, CSV : fichier en moins de 10000 ms  [859 ms] |
| 55 | PASS | Jeu D, CSV : nom du fichier  [liste_caisse_2026-09-01_2026-09-30.csv] |
| 56 | PASS | Jeu D, CSV : en-tête du CSV  [Ligne;Type mouvement;Référence;Opérateur;Client;Date;Heure;Montant;Règlements] |
| 57 | PASS | Jeu D : CSV = Excel, cellule par cellule  [20728 / 20728] |
| 58 | PASS | Jeu D, CSV : rapprochement export / écran (première page), mouvement par mouvement, dans l'ordre (type, référence, opérateur, date, heure, montant, règlements ; colonne Client non lue)  [] |
| 59 | PASS | Jeu D, CSV : totaux par mode de règlement = barre du bas de l'écran  [[["Carte Bancaire",1354200],["DJAMO",7565],["Especes",89458956],["MOOV",16345],["MTN",215555],["ORANGE",4830215],["Virement",60],["WAVE",27928443],["Annulation",-863335]] / [["Carte Bancaire",1354200],["DJAMO",7565],["Especes",89458956],["MOOV",16345],["MTN",215555],["ORANGE",4830215],["Virement",60],["WAVE",27928443],["Annulation",-863335]]] |
| 60 | PASS | Jeu D, CSV : rapprochement export / base (référence, montant), aucun mouvement perdu ni en double  [20719 / 20719 ] |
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

### Remise a la caisse et promotions : Vert

Risques couverts : Remise appliquee deux fois, remise en assurance, mouvement de caisse sans la remise.

#### `audits/repro-remise-caisse.js`

Nature : api ; familles : non-regression, bilan ; critique.

Resultat : **PASS**, bilan 8/8 OK, null s, le 2026-12-09 15:39.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | VC-05/07 précondition : remise de 10 % posée et appliquée (prix 3270 F, TVA 18 %)  [pose {"msg":"Opération effectuée avec success","data":{"montant":3270,"montantAccount ; net {"montant":3270,"montantAccount":0,"margeUg":0,"remise":325,"restructuring":false,"cmuAmount":0,"montantTva":499,"marge":198,"montantNet":2945,"montantTtcUg":0,"montantTvaUg":0,"montantTp":0,"tiersPay] |
| 2 | PASS | VC-05 attendu : TVA de la vente = somme des TVA des lignes  [clôture true ; TVA en-tête 499 ; somme des lignes 499 ; TVA du mouvement de caisse 499] |
| 3 | PASS | VC-07 attendu : la remise enregistrée est celle affichée et encaissée (prix − remise = net payé)  [remise affichée 325 ; net affiché 2945 ; remise enregistrée (vente) 325 ; prix − remise enregistrée 2945 ; transaction remise\|net\|payé 325\|2945\|2945] |
| 4 | PASS | VC-06 attendu : une vente encaissée au net sans remise n'enregistre pas de remise (remise de la vente = 0)  [net demandé sans remiseId 3270 (plein tarif 3270) ; clôture true ; remise enregistrée sur la vente 0 ; transaction montant\|remise\|payé 3270\|0\|3270] |
| 5 | PASS | VC-16 attendu : un mouvement de caisse saisi à la date d'hier porte la même date dans le mouvement, le règlement et la transaction  [{"msg":"Opération effectuée .","mvtId":"96352cad-c4a0-427c-a68f-42958c28911d","success":true,"http": ; mouvement 2026-12-08 \| règlement 2026-12-08 \| transaction 2026-12-08] |
| 6 | PASS | VC-16 attendu : un mouvement de caisse daté de demain est refusé  [{"msg":"La date du mouvement ne peut pas être dans le futur.","success":false,"http":200}] |
| 7 | PASS | Aucune erreur JavaScript  [] |
| 8 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `audits/test-ecran-promotion-vente.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 12/12 OK, null s, le 2026-12-09 15:40.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : un code remise article et trois produits  [E2E PR01 remise / 9091017 3000, 9091015 3000, 9091014 3000] |
| 2 | PASS | PRIX SPECIAL en cours : prix promotionnel décidé par le serveur, ligne marquée  [1 2900 2900 0 0 33 (public 3000)] |
| 3 | PASS | Promotion à venir : prix public  [1 3000 3000 0 0 NULL] |
| 4 | PASS | UNITES GRATUITES (1 offerte à partir de 2) : 3 boîtes, 2 payées  [3 3000 6000 1 0 35] |
| 5 | PASS | Grille : mention « PROMOTION 2+1 OFFERT(S) » (point 3.2)  [rechercher REMISE: TOTAL: 11.900 CFA C.CIP DESIGNATION QD QS P.U MONTANT 1 9091014 KLAMARE SAV N'GOH 200G PROMOTION 2+1 OFFERT(S) 3 3 3.000 6.000 2 9091015 KLAMARE SAV RAFET BLA 200G 1 1 3.000 3.000 3 9091017 KLAMARE SAV RENOUVEAU 200G PROMOTION 1 1 2.900 2.900 Page sur 1 nombre(s) de produit(s) : 5] |
| 6 | PASS | Total de la vente affiché  [11900 / 11900] |
| 7 | PASS | Remise client : rien sur les lignes en promotion, la remise sur la ligne sans promotion  [P=0 U=0 T=300] |
| 8 | PASS | Vente passée en assurance : prix public, plus de promotion ni d'unité offerte  [1 3000 3000 0 0 NULL \| 3 3000 9000 0 0 NULL] |
| 9 | PASS | Total rechargé à l'écran après le passage en assurance  [15000 / 15000] |
| 10 | PASS | Journal : une ligne « retirée d’une vente passée en assurance » par ligne en promotion (P, U), avec la vente, l’utilisateur et la mention d’avant  [30~9091017~261209_00402~90000000000000000001~PROMOTION#32~9091014~261209_00402~90000000000000000001~PROMOTION 2+1 OFFERT(S)] |
| 11 | PASS | Aucune erreur JavaScript  [] |
| 12 | PASS | Données d'essai retirées |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| RemiseAppliqueeCoherenceTest | PASS | 1/1 |
| PromotionLigneCoherenceTest | PASS | 8/8 |

### Ventes de kits : Vert

Risques couverts : Composants du kit mal sortis du stock, annulation qui ne rend pas le kit entier, etat des ventes par kit faux.

#### `kit/test-kits-menu-0512.js`

Nature : ecran ; familles : ergonomie ; critique.

Resultat : **PASS**, bilan 51/51 OK, null s, le 2026-12-09 15:41.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Menu « Kits » ouvert par le volet, « Nouveau kit » affiché (droit de gérer) |
| 2 | PASS | Fiche : deux produits, quantités 2 et 3, prix du kit = somme des prix × quantités  [{"code":"zzk-12543","libelle":"Kit essai 12543","prix":"16 715 F","etat":"Nouveau kit : code à scanner, nom, puis les produits et leur quantité par kit.","composants":"14124394415114775866x2;141271767176179738x3","versions":"","kit":null} attendu 16715] |
| 3 | PASS | « Enregistrer » : kit créé  [{"msg":"Kit créé.","success":true,"id":107}] |
| 4 | PASS | Base : kit v1 actif, code en majuscules réservé, origine MAIN  [107\|1\|ACTIF\|ZZK-12543\|Kit essai 12543\|MAIN] |
| 5 | PASS | Base : composants = fiche (produit × quantité)  [14124394415114775866x2;141271767176179738x3] |
| 6 | PASS | Liste = base = calcul : prix du kit, 13 disponibles (min(50/2, 40/3)), 0 vendu, 2 produits  [{"id":107,"racineId":107,"version":1,"code":"ZZK-12543","libelle":"Kit essai 12543","statut":"ACTIF","origine":"MAIN","nbComposants":2,"prixKit":16715,"disponible":13,"vendus":0,"creePar":"[nom masque]","creeLe":"09/12/2026 15:40","modifiePar":"","modifieLe":"","composants":[{"prixUnitaire":2575,"produitId":"14124394415114775866","libelle":"ACTINAC 100MG CPR B/10","actif":true,"cip":"8094880","stock":50,"quantite":2},{"prixUnitaire":3855,"produitId":"141271767176179738","libelle":"ACTINAC LP 200MG ] |
| 7 | PASS | Fiche rouverte : version 1, « Disponibles : 13 »  [ZZK-12543, version 1 : Actif. Créée le 09/12/2026 15:40 par [nom masque]. Disponibles : 13, vendus : 0] |
| 8 | PASS | Refus : code déjà pris par un autre kit  [{"msg":"Ce code est déjà celui d'un autre kit.","success":false}] |
| 9 | PASS | Refus : code d'un produit (CIP), il serait masqué à la vente  [{"msg":"Ce code est déjà celui d'un produit (ou le début de son code) : « ACTINAC 100MG CPR B/10 ». Choisissez un autre code, par exemple KIT-…","success":false}] |
| 10 | PASS | Refus : un seul produit en une boîte n'est pas un kit  [{"msg":"Un kit regroupe au moins deux boîtes (un seul produit en une boîte n'est pas un kit).","success":false}] |
| 11 | PASS | Refus : rien n'est écrit en base |
| 12 | PASS | Kit jamais vendu : modifié sur place (même id, version 1, quantité 4)  [{"msg":"Kit modifié.","success":true,"id":107} 107\|1\|ACTIF\|ZZK-12543\|Kit essai 12543\|MAIN 14124394415114775866x2;141271767176179738x4] |
| 13 | PASS | Kit jamais vendu : « Supprimer » proposé |
| 14 | PASS | Kit déjà vendu : « Supprimer » proposé (droit de modifier), état annonçant une nouvelle version  [ZZK-12543, version 1 : Actif. Créée le 09/12/2026 15:40 par [nom masque], modifiée le 09/12/2026 15:40. Disponibles : 10, vendus : 1. Déjà vendu : « Enregistrer » crée une nouvelle version.] |
| 15 | PASS | Premier clic : le bouton demande « Nouvelle version ? », rien n'est écrit  [Nouvelle version ?] |
| 16 | PASS | Second clic : version 2 créée (même code, actif), version 1 archivée (code libéré), composants recopiés  [{"msg":"Kit déjà vendu : version 2 créée, la version 1 est archivée et reste lisible.","success":true,"id":108,"version":2} 108\|2\|ACTIF\|ZZK-12543\|Kit essai 12543 v2\|MAIN / ARCHIVE\|NULL\|Kit essai 12543] |
| 17 | PASS | La vente déjà faite garde la version 1 |
| 18 | PASS | Fiche : version 2 ouverte, « Versions » liste v2 active et v1 archivée  ["2:ACTIF;1:ARCHIVE" ZZK-12543, version 2 : Actif. Créée le 09/12/2026 15:40 par [nom masque]. Disponibles : 10, vendus : 0. Déjà vendu : « Enregistrer » crée une nouvelle version.] |
| 19 | PASS | Version 1 lisible depuis « Versions » : ancien nom, lecture seule  [{"l":"Kit essai 12543","s":"ARCHIVE","lectureSeule":true}] |
| 20 | PASS | « Désactiver » : confirmation dans le bouton, puis kit désactivé (code toujours réservé)  [Désactiver ? 108\|2\|INACTIF\|ZZK-12543\|Kit essai 12543 v2\|MAIN] |
| 21 | PASS | « Activer » : kit réactivé en un clic  [108\|2\|ACTIF\|ZZK-12543\|Kit essai 12543 v2\|MAIN] |
| 22 | PASS | Kit à supprimer créé  [{"msg":"Kit créé.","success":true,"id":109}] |
| 23 | PASS | « Supprimer » confirmé dans le bouton : kit et composants retirés  [Supprimer ?] |
| 24 | PASS | « Créer le kit » sur une paire : fiche remplie des deux produits (1 + 1), onglet « Kits »  [{"code":"","libelle":"PHOSPHATINE LACTEE BISCUITE PDRE B/190G + PHOSPHATINE LACTEE FRUIT PDRE B/190G","prix":"2 710 F","etat":"Nouveau kit depuis « Achetés ensemble » : choisissez le code à scanner, vérifiez les quantités.","composants":"15121818633308707095x1;16112178152058818400x1","versions":"","kit":null}] |
| 25 | PASS | Kit depuis une paire enregistré, origine PAIRE  [{"msg":"Kit créé.","success":true,"id":110} 110\|1\|ACTIF\|ZZK-P12543\|PHOSPHATINE LACTEE BISCUITE PDRE B/190G + PHOSPHATINE LACTEE FRUIT PDRE B/190G\|PAIRE] |
| 26 | PASS | [1280x600] « Enregistrer » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[790,569,869,593]}] |
| 27 | PASS | [1280x600] « Désactiver » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[877,569,954,593]}] |
| 28 | PASS | [1280x600] « Fermer la fiche » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1170,569,1271,593]}] |
| 29 | PASS | [1280x600] « Nouveau kit » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1176,174,1261,198]}] |
| 30 | PASS | [1280x600] « Rechercher » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[416,174,513,198]}] |
| 31 | PASS | [1280x600] « Ajouter (produit) » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1214,347,1273,371]}] |
| 32 | PASS | [1280x600] grille des produits du kit d'au moins 2 lignes de haut  [91] |
| 33 | PASS | [1280x600] molette : la dernière ligne de la liste des kits est atteinte  [{"visible":true} lignes 2] |
| 34 | PASS | [1366x768] « Enregistrer » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[841,737,920,761]}] |
| 35 | PASS | [1366x768] « Désactiver » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[928,737,1005,761]}] |
| 36 | PASS | [1366x768] « Fermer la fiche » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1256,737,1357,761]}] |
| 37 | PASS | [1366x768] « Nouveau kit » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1262,174,1347,198]}] |
| 38 | PASS | [1366x768] « Rechercher » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[416,174,513,198]}] |
| 39 | PASS | [1366x768] « Ajouter (produit) » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1300,329,1359,353]}] |
| 40 | PASS | [1366x768] grille des produits du kit d'au moins 2 lignes de haut  [277] |
| 41 | PASS | [1366x768] molette : la dernière ligne de la liste des kits est atteinte  [{"visible":true} lignes 2] |
| 42 | PASS | [1920x1080] « Enregistrer » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1174,1049,1253,1073]}] |
| 43 | PASS | [1920x1080] « Désactiver » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1261,1049,1338,1073]}] |
| 44 | PASS | [1920x1080] « Fermer la fiche » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1810,1049,1911,1073]}] |
| 45 | PASS | [1920x1080] « Nouveau kit » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1816,174,1901,198]}] |
| 46 | PASS | [1920x1080] « Rechercher » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[416,174,513,198]}] |
| 47 | PASS | [1920x1080] « Ajouter (produit) » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[1854,329,1913,353]}] |
| 48 | PASS | [1920x1080] grille des produits du kit d'au moins 2 lignes de haut  [589] |
| 49 | PASS | [1920x1080] molette : la dernière ligne de la liste des kits est atteinte  [{"visible":true} lignes 2] |
| 50 | PASS | Aucune erreur JavaScript  [] |
| 51 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `kit/test-vente-kit-0512.js`

Nature : ecran ; familles : bilan, rude ; critique.

Resultat : **PASS**, bilan 32/32 OK, null s, le 2026-12-09 15:43.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préparation : deux kits créés  [{"msg":"Kit créé.","success":true,"id":111,"http":200}{"msg":"Kit créé.","success":true,"id":112,"http":200}] |
| 2 | PASS | A1. Code du kit tapé + Entrée : la vente est créée, une ligne par composant (QD 2 et 3), prix de la fiche, part du kit  [{"msg":"Kit « Kit essai un 80756 » ajouté.","lignes":{"total":2,"data":[{"lgFAMILLEID":"14128561265112798759","uniteGratuite":0,"montantNetHt":10551,"lgPREENREGISTREMENTID":"03c7316c-9827-451e-988f-9d [{"id":"4bbc6db9-80e3-4415-affe-20d3cd15cf76","produit":"14128561265112798759","cip":"8616077","qd":3,"pu":4150,"montant":12450,"kits":[{"id":"a5f459ae-86be-444a-a6b7-4eb43a585ac2","nombre":1,"quantite":3}],"partKits":3,"pastilles":["KIT Kit essai un 80756 − ×1 + ✕"],"retirer":false},{"id":"cc1c39e] |
| 3 | PASS | A1. Pastille « KIT … ×1 » sur chaque ligne  [KIT Kit essai un 80756 − ×1 + ✕ \| KIT Kit essai un 80756 − ×1 + ✕] |
| 4 | PASS | A1. Base = grille : lignes, parts du kit, kit_vente EN_COURS ×1  [14128561265112798759/3/4150/12450/ZZKV1-80756:3 ; 14128581099968132824/2/4765/9530/ZZKV1-80756:2 \|\| ZZKV1-80756/1/1/EN_COURS/0/-/-] |
| 5 | PASS | A2. Le même kit tapé de nouveau : 2 kits, QD 4 et 6, toujours deux lignes  [[{"id":"4bbc6db9-80e3-4415-affe-20d3cd15cf76","produit":"14128561265112798759","cip":"8616077","qd":6,"pu":4150,"montant":24900,"kits":[{"id":"a5f459ae-86be-444a-a6b7-4eb43a585ac2","nombre":2,"quantite":6}],"partKits":6,"pastilles":["KIT Kit essai un 80756 − ×2 + ✕"],"retirer":false},{"id":"cc1c39e0-17d0-4450-bd13-c5e589716e46","produit":"14128581099968132824","cip":"8616835","qd":4,"pu":4765,"montant":19060,"kits":[{"id":"a5f459ae-86be-444a-a6b7-4eb43a585ac2","nombre":2,"quantite":4}],"partKits] |
| 6 | PASS | A3. « − » puis « + » de la pastille : 1 kit (QD 3) puis 2 kits (QD 6)  [3 [{"id":"4bbc6db9-80e3-4415-affe-20d3cd15cf76","produit":"14128561265112798759","cip":"8616077","qd":6,"pu":4150,"montant":24900,"kits":[{"id":"a5f459ae-86be-444a-a6b7-4eb43a585ac2","nombre":2,"quantite":6}],"partKits":6,"pastilles":["KIT Kit essai un 80756 − ×2 + ✕"],"retirer":false},{"id":"cc1c39e0-17d0-4450-bd13-c5e589716e46","produit":"14128581099968132824","cip":"8616835","qd":4,"pu":4765,"montant":19060,"kits":[{"id":"a5f459ae-86be-444a-a6b7-4eb43a585ac2","nombre":2,"quantite":4}],"partKi] |
| 7 | PASS | A4. QD de la ligne P0 tapée à 3, sous la part du kit (4) : refus, ligne inchangée  [{"msg":"Ce produit fait partie d'un kit de la vente (4 boîtes) : sa quantité ne descend pas sous cette part et son prix reste celui de la fiche. Changez le nombre de kits, ou retirez le kit entier."," \| Message d'erreurCe produit fait partie d'un kit de la vente (4 boîtes) : sa quantité ne descend pas sous cette part et son prix reste celui de la fiche. Changez le nombre de kits, ou retirez le kit entier.  OKOuiNonAnnuler] |
| 8 | PASS | A5. P0 tapé seul : la même ligne passe à 5 (une ligne par produit), dont 4 du kit, montant au prix de la fiche  [{"msg":"Opération effectuée avec success","lignes":{"total":2,"data":[{"lgFAMILLEID":"14128581099968132824","uniteGratuite":0,"montantNetHt":20191,"lg 14128561265112798759/6/4150/24900/ZZKV1-80756:6 ; 14128581099968132824/5/4765/23825/ZZKV1-80756:4] |
| 9 | PASS | A6. K2 ajouté : P2 ×2 (nouvelle ligne), P0 passe à 6 et porte deux pastilles (K1 4, K2 1)  [14124175110654211288/2/3800/7600/ZZKV2-80756:2 ; 14128561265112798759/6/4150/24900/ZZKV1-80756:6 ; 14128581099968132824/6/4765/28590/ZZKV1-80756:4,ZZKV2-80756:1] |
| 10 | PASS | A7. « + » sur K2 refusé (stock de P2 : 3, 4 demandées) : message, K2 reste à 1, lignes inchangées  [{"msg":"Stock insuffisant pour « ACTOVZN KIT CPR B/4 » (4 boîtes demandées dans la vente) : impossible de forcer le stock, voir le gestionnaire.","success":false} \| KitStock insuffisant pour « ACTOVZN KIT CPR B/4 » (4 boîtes demandées dans la vente) : impossible de forcer le stock, voir le gestionnaire.  OKOuiNonAnnuler] |
| 11 | PASS | A8. Corbeille d'une ligne de kit : message, rien ne part  [0 \| « ACTOVZN KIT CPR B/4 » fait partie d’un kit : retirez le kit entier avec le ✕ de sa pastille.] |
| 12 | PASS | A8. ✕ de K2 : 1er clic « Retirer le kit ? » sans envoi, 2e clic : K2 retiré en entier (P2 retiré, P0 revient à 5)  [{"msg":"Kit « Kit essai deux 80756 » retiré de la vente.","lignes":{"total":2,"data":[{"lgFAMILLEID":"14128581099968132824","uniteGratuite":0,"montant [{"id":"cc1c39e0-17d0-4450-bd13-c5e589716e46","produit":"14128581099968132824","cip":"8616835","qd":5,"pu":4765,"montant":23825,"kits":[{"id":"a5f459ae-86be-444a-a6b7-4eb43a585ac2","nombre":2,"quantite":4}],"partKits":4,"pastilles":["KIT Kit essai un 80756 − ×2 + ✕"],"retirer":false},{"id":"4bbc6db9-80e3-4415-affe-20d3cd15cf76","produit":"14128561] |
| 13 | PASS | A9. « Assurance » refusé tant que la vente porte un kit (message), la vente reste au comptant  [MessageCette vente porte un kit : un kit se vend au comptant ou en carnet seulement, jamais en assurance. Retirez le kit avant de changer le type de vente.OKOuiNonAnnuler] |
| 14 | PASS | A10. Serveur : ligne de kit sous sa part, prix changé, retirée seule, kit en assurance, 0 kit, 1000 kits : tout refusé, base inchangée  [Ce produit fait partie d'un kit de la vente (4 boîtes) : sa  \| Ce produit fait partie d'un kit de la vente (4 boîtes) : sa  \| Ce produit fait partie d'un kit de la vente (4 boîtes) : sa  \| Un kit se vend au comptant ou en carnet seulement, jamais en \| Nombre de kits : de 1 à 999. \| Nombre de kits : de 1 à 999.] |
| 15 | PASS | A11. Rapprochement : total de la grille = base = 2 kits au prix de la fiche + P0 libre  [48725 / 48725] |
| 16 | PASS | A12. Clôture à l'écran acceptée  [{"msg":"Opération effectuée avec success","ref":"03c7316c-9827-451e-988f-9d29f341d6f2","success":true,"copy":false,"net":48725}] |
| 17 | PASS | A13. kit_vente VENDU, 2 kits, montant = somme de ses parts (quantité × prix), vendu par l'utilisateur, date posée  [ZZKV1-80756/1/2/VENDU/43960/90000000000000000001/date / attendu ZZKV1-80756/1/2/VENDU/43960/90000000000000000001/date] |
| 18 | PASS | A14. Bilan stock : P0 −5 (4 du kit + 1 libre), P1 −6, P2 inchangé (K2 retiré)  [50/40/3 -> 45/34/3] |
| 19 | PASS | A15. Bilan caisse : un mouvement, une recette, un règlement, au net  [0/48725/48725/0/48725/48725/48725/0/0/1 \| 48725/VNO \| 1/48725/48725/48725] |
| 20 | PASS | A16. Mouvements de stock : une sortie par ligne (2 lignes)  [14128561265112798759/6/02 ; 14128581099968132824/5/02] |
| 21 | PASS | A17. Rapprochement ticket : 2 articles, quantités 5 + 6, montant = base  [[{"designation":"ACTIVILONG SH LISSANT RICIN F/250ML","quantite":5,"pu":4765,"montant":23825,"credits":[],"section":0},{"designation":"ACTIVILONG SH RECONSTRUCTEUR NONI/250ML","quantite":6,"pu":4150,"montant":24900,"credits":[],"section":0}]] |
| 22 | PASS | B1. Carnet : kit ajouté (deux lignes portant le kit)  [{"msg":"Kit « Kit essai un 80756 » ajouté.","lignes":{"total":2,"data":[{"uniteGratuite":0,"promotionPalier":false,"prixHt":4039,"avoir":false,"couvertParReserve":false,"marge":0,"intQUANTITY":2,"moti] |
| 23 | PASS | B2. Carnet : clôture acceptée, kit VENDU ×1  [{"msg":"Opération effectuée avec success","ref":"97030b84-d480-4f35-9bc1-4c682a380a1f","success":true,"copy":false} \| ZZKV1-80756/1/1/VENDU/21980/90000000000000000001/date] |
| 24 | PASS | B3. Carnet : stock P0 −2, P1 −3  [45/34/3 -> 43/31/3] |
| 25 | PASS | C1. Assurance : « Kit non ajouté » (jamais en assurance), aucune vente ni ligne, aucune trace  [Kit non ajoutéUn kit se vend au comptant ou en carnet seulement, jamais en assurance.OKOuiNonAnnuler \| null] |
| 26 | PASS | D1. Kit dans la vente puis paramètre à 0 : clôture refusée (motif « désactivée »), vente en cours, stock intact  [{"msg":"La vente par kit est désactivée (paramètre KEY_VENTE_PAR_KIT) : retirez le kit de la vente.","success":false,"codeError":0,"net":21980}] |
| 27 | PASS | D2. Paramètre à 0 : le code du kit n'ajoute rien (comme un code inconnu), le serveur refuse kit/ajouter  [0 \| La vente par kit est désactivée (paramètre KEY_VENTE_PAR_KIT).] |
| 28 | PASS | E. 1280×600 : « + » de la pastille et « TERMINER LA VENTE » visibles et non recouverts  [{"recoit":true,"dedans":true} {"present":true,"dedans":true,"recoit":true,"b":[873,353,1247,395]}] |
| 29 | PASS | E. 1366×768 : « + » de la pastille et « TERMINER LA VENTE » visibles et non recouverts  [{"recoit":true,"dedans":true} {"present":true,"dedans":true,"recoit":true,"b":[958,488,1332,530]}] |
| 30 | PASS | E. 1920×1080 : « + » de la pastille et « TERMINER LA VENTE » visibles et non recouverts  [{"recoit":true,"dedans":true} {"present":true,"dedans":true,"recoit":true,"b":[1506,516,1880,558]}] |
| 31 | PASS | Aucune erreur JavaScript  [] |
| 32 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `kit/test-annulation-kit-0512.js`

Nature : ecran ; familles : bilan ; critique.

Resultat : **PASS**, bilan 20/20 OK, null s, le 2026-12-09 15:46.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préparation : kit créé  [{"msg":"Kit créé.","success":true,"id":113,"http":200}] |
| 2 | PASS | A0. Vente K1 ×2 + P0 hors kit close : stock P0 −5, P1 −6  [{"msg":"Opération effectuée avec success","ref":"693cd307-ebf1-44f2-8f73-ab49311252fd","success":true,"copy":false,"net":50045} 50/40 -> 45/34] |
| 3 | PASS | A1. Annulation par « Ventes terminées » : vente annulée, une vente d'annulation  [200 cf0ff223-e16e-48f6-9818-623ae9dd31be] |
| 4 | PASS | A2. BILAN stock : rendu en entier (P0 +5, P1 +6)  [45/34 -> 50/40] |
| 5 | PASS | A3. kit_vente ANNULE : qui, quand, vente d'annulation = la vente négative ; montant gardé (2 kits)  [beeba144-c519-4d1a-b103-59219ee1e380\|2\|ANNULE\|45910\|90000000000000000001\|date\|cf0ff223-e16e-48f6-9818-623ae9dd31be\|-] |
| 6 | PASS | A4. Parts du kit gardées sur la vente d'origine (trace), aucun kit sur la vente d'annulation  [1412651448168699574:4:4135 ; 16102231831691350867:6:4895 \|\| aucun] |
| 7 | PASS | A5. Lignes de la vente d'annulation = lignes d'origine en négatif  [1412651448168699574/-5/-20675 ; 16102231831691350867/-6/-29370 \|\| 1412651448168699574/-5/-20675 ; 16102231831691350867/-6/-29370] |
| 8 | PASS | B1. Copie de modification : le kit est repris (×2, EN_COURS, origine = kit vendu), parts sur ses lignes, pastille ×2  [52eff534-0837-4e0d-b378-aad0e2f31883\|2\|EN_COURS\|45910\|-\|-\|-\|397c4fac-b374-4bd2-ae03-6c91c0915281 \|\| 1412651448168699574:4:4135 ; 16102231831691350867:6:4895 \|\| [{"id":"a5bd654d-0397-41c0-86b6-81bf1df40247","produit":"16102231831691350867","cip":"8808090","qd":6,"pu":4895,"montant":29370,"kits":[{"id":"52eff534-0837-4e0d-b378-aad0e2f31883","nombre":2,"quantite":6}],"partKits":6,"pastilles":["KIT Kit annulation 95540 − ×2 + ✕"],"retirer":false},{"id":"bb1af5] |
| 9 | PASS | B2. « − » dans la copie : 1 kit (QD 2 et 3)  [{"msg":"Kit « Kit annulation 95540 » : 1 kits.","lignes":{"total":2,"data":[{"lgFAMILLEID":"16102231831691350867","uniteGratuite":0,"montantNetHt":124] |
| 10 | PASS | B3. Clôture de la copie acceptée  [{"msg":"Opération effectuée avec success","ref":"4ebf6ba6-4ba5-49a4-9544-ace4ab1b9b92","success":true,"copy":true,"net":22955}] |
| 11 | PASS | B4. Kit d'origine REMPLACE (qui, quand, par la copie) ; kit de la copie VENDU ×1, montant d'un kit, origine notée  [397c4fac-b374-4bd2-ae03-6c91c0915281\|2\|REMPLACE\|45910\|90000000000000000001\|date\|4ebf6ba6-4ba5-49a4-9544-ace4ab1b9b92\|- \|\| 52eff534-0837-4e0d-b378-aad0e2f31883\|1\|VENDU\|22955\|-\|-\|-\|397c4fac-b374-4bd2-ae03-6c91c0915281] |
| 12 | PASS | B5. BILAN stock : un seul kit sorti au final (P0 −2, P1 −3)  [50/40 -> 48/37] |
| 13 | PASS | C1. ✕ du kit dans la copie (confirmé dans la pastille) : kit retiré, reste P1 ×1 hors kit  [[{"id":"4df7ffe6-9e56-4a1e-8cd0-d30fb825642c","produit":"16102231831691350867","cip":"8808090","qd":1,"pu":4895,"montant":4895,"kits":[],"partKits":0,"pastilles":[],"retirer":false}]] |
| 14 | PASS | C2. Clôture : kit d'origine REMPLACE, aucun kit sur la copie, seule la boîte hors kit vendue  [{"msg":"Opération effectuée avec success","ref":"4474ef5a-f0cd-48a1-95ef-397c9aab4b68","success":true,"copy":true,"net":4895} e307cadd-d9c4-4927-bc6a-e55b941fe266\|1\|VENDU\|22955\|-\|-\|-\|- -> e307cadd-d9c4-4927-bc6a-e55b941fe266\|1\|REMPLACE\|22955\|90000000000000000001\|date\|4474ef5a-f0cd-48a1-95ef-397c9aab4b68\|-] |
| 15 | PASS | C3. BILAN stock : le kit rendu en entier, P1 −1  [48/37 -> 48/36] |
| 16 | PASS | D1. Kit desactive : la copie reprend le kit vendu, « + » refuse (kit desactive), QD inchangees  [{"msg":"Kit désactivé.","success":true,"http":200} {"msg":"Le kit « Kit annulation 95540 » est désactivé : son nombre ne peut que baisser.","success":false} alerte: Le kit « Kit annulation 95540 » est désactivé : son nombre ne peut que baisser.] |
| 17 | PASS | D2. « − » accepte et cloture acceptee malgre le kit desactive : kit VENDU x1, origine REMPLACE  [{"msg":"Kit « Kit annulation 95540 » : 1 kits.","lignes":{"total":2,"data":[{"lgFAMILLEID":"14126514 {"msg":"Opération effectuée avec success","ref":"26816ac2-4a60-4c8b-91ee-1559f1c0728e","success":true,"copy":true,"net":22955} 58d6a76e-5561-4e4f-a13c-7b3dce444baf\|1\|VENDU\|22955\|-\|-\|-\|03235854-2831-4158-9a0a-6b676ea1534d] |
| 18 | PASS | D3. BILAN stock : un kit sorti au final (P0 -2, P1 -3)  [48/36 -> 46/33] |
| 19 | PASS | Aucune erreur JavaScript  [] |
| 20 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `kit/test-etat-ventes-kit-0512.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 37/37 OK, null s, le 2026-12-09 15:49.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préparation : deux kits créés (prix différents, quantités 1, 2 et 3)  [[{"msg":"Kit créé.","success":true,"id":114,"http":200},{"msg":"Kit créé.","success":true,"id":115,"http":200}]] |
| 2 | PASS | Ventes faites à l'écran : V1, V2 et V6 closes, V3 carnet close, V4 annulée, V5 modifiée (copie à 2 kits close), V7 en cours  [[true,true,true,200,"bd457e03-b277-4d2c-a2a1-b1d85bebd522",true,true,true,"883849f5-b5f0-437b-b118-4a0b00e0896b"]] |
| 3 | PASS | E1. Par défaut (vendus, annulés, remplacés) : grille = base ligne par ligne (vente, type, kit, version, nombre, montant, état, qui, vente liée, origine, parts)  [335854f0-93a5-4c62-8a71-a8cfd0719baf\|261209_00324\|1\|ZZKE1-65609\|1\|2\|19430\|VENDU\|[nom masque]\|\|\|\|2\|10 ;; 46636f7b-591c-4cfe-9a76-1ff5adb95a91\|261209_00330\|1\|ZZKE1-65609\|1\|2\|19430\|VENDU\|[nom masque]\|\|\|261209_00329\|2\|10 ;; 7142ace8-fdd8-4379-8cbf-2e47c5acb388\|261209_00327\|1\|ZZKE2-65609\|1\|1\|6575\|ANNULE\|[nom masque]\|[nom masque]\|261209_00328\|\|2\|3 ;; 77997caa-2258-41ac-9cbd-f2e1290575c4\|261209_00329\|1\|ZZKE1-65609\|1\|1\|9715\|REMPLACE\|[nom masque]\|[nom masque]\|261209_00330\|\|2\|5 ;; 824e27f0-903f-426d-9a73-43acb1f13c0d\|26120] |
| 4 | PASS | E2. Calcul : nombres et montants (= nombre × prix des composants à la fiche) ; V1 K1 ×2, K2 ×1 ; V2 K2 ×3 ; V3 carnet K1 ×1 ; V4 K2 annulé ; V5 K1 remplacé, copie K1 ×2  [[["ZZKE1-65609","VENDU",2,19430,"Comptant","","261209_00329"],["ZZKE1-65609","REMPLACE",1,9715,"Comptant","261209_00330",""],["ZZKE2-65609","ANNULE",1,6575,"Comptant","261209_00328",""],["ZZKE1-65609","VENDU",1,9715,"Carnet","",""],["ZZKE2-65609","VENDU",3,19725,"Comptant","",""],["ZZKE1-65609","VENDU",2,19430,"Comptant","",""],["ZZKE2-65609","VENDU",1,6575,"Comptant","",""]]] |
| 5 | PASS | E3. Totaux de l'écran = somme de la base = calcul (9 kits vendus, 4 ventes, montant 5 × K1 + 4 × K2)  [Kits vendus : 9 sur 4 vente(s), montant 74 875 F · annulés : 1 · remplacés : 1 \|\| Kits vendus : 9 sur 4 vente(s), montant 74 875 F · annulés : 1 · remplacés : 1 \|\| base 9\|74875\|4] |
| 6 | PASS | E4. Détail (clic) de V1 K1 : parts = base = calcul (P0 4, P1 6 ; ligne P1 = 7 avec la part de K2) ; montant des parts = montant du kit  [14124341430640353614/6/2025/12150/7 ; 14126392492510242496/4/1820/7280/4 \|\| 14124341430640353614/6/2025/12150/7 ; 14126392492510242496/4/1820/7280/4 \|\| 14124341430640353614/6/2025/12150/7 ; 14126392492510242496/4/1820/7280/4 \|\| ZZKE1-65609 Kit etat un 65609, version 1 : 2 kit(s), vendu. Vente 261209_00324 (ticket 4638829906), Comptant. Ajouté par [nom masque] le 09/12/2026 15:46 ; vendu par [nom masque] le 09/12/2026 15:46. Montant des parts : 19 430 F.] |
| 7 | PASS | E5. Détail de V2 K2 ×3 : parts = base (P1 3, P2 6)  [14124341430640353614/3/2025/6075/3 ; 1412639267042218875/6/2275/13650/6 \|\| 14124341430640353614/3/2025/6075/3 ; 1412639267042218875/6/2275/13650/6] |
| 8 | PASS | E6. Ticket de V2 = parts du kit (quantités, prix) ; montant du ticket = montant du kit à l'état  [[{"designation":"ACURE 40MG/240MG ENF PDR SUSPBUV F/30ML","quantite":3,"pu":2025,"montant":6075,"credits":[],"section":0},{"designation":"ACURE 60MG/360MG CPR DISP B/6","quantite":6,"pu":2275,"montant":13650,"credits":[],"section":0}]] |
| 9 | PASS | E7. Ticket de V1 : chaque ligne porte au moins les parts de ses kits (P2 : 2 du kit + 1 hors kit = 3)  [[{"designation":"ACURE 40MG/240MG CPR DISP B/6","quantite":4,"pu":1820,"montant":7280,"credits":[],"section":0},{"designation":"ACURE 40MG/240MG ENF PDR SUSPBUV F/30ML","quantite":7,"pu":2025,"montant":14175,"credits":[],"section":0},{"designation":"ACURE 60MG/360MG CPR DISP B/6","quantite":3,"pu":2275,"montant":6825,"credits":[],"section":0}] {"1820":4,"2025":7,"2275":2}] |
| 10 | PASS | E8. Filtre « En cours » : seulement V7 (K1 ×1), = base  [8836f637-6de6-4f2f-98f1-442f56daa62c\|261209_00422\|1\|ZZKE1-65609\|1\|1\|0\|EN_COURS\|\|\|\|\|2\|5] |
| 11 | PASS | E9. Filtre « Annulés » : V4, vente liée = la vente d'annulation, qui = l'utilisateur  [7142ace8-fdd8-4379-8cbf-2e47c5acb388\|261209_00327\|1\|ZZKE2-65609\|1\|1\|6575\|ANNULE\|[nom masque]\|[nom masque]\|261209_00328\|\|2\|3] |
| 12 | PASS | E10. Filtre « Tous » : 8 kits = base  [8] |
| 13 | PASS | E11. « Achetés ensemble » : P0-P1 +1 (V6 seule, le kit K1 ne compte pas), P1-P2 +0 (K2), P0-P2 +1 (V1, kits différents)  [P0-P1 1, P1-P2 0, P0-P2 1 (paires 50 -> 52)] |
| 14 | PASS | Ergonomie : 118 kits sur la période (3 pages de 50)  [118] |
| 15 | PASS | [1280x600] « Rechercher » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[635,174,732,198]}] |
| 16 | PASS | [1280x600] « Filtre » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[299,174,449,198]}] |
| 17 | PASS | [1280x600] « Page suivante » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[223,422,247,446]}] |
| 18 | PASS | [1280x600] « Page précédente » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[75,422,99,446]}] |
| 19 | PASS | [1280x600] molette : la 50e ligne de la page est atteinte  [{"n":50,"visible":true}] |
| 20 | PASS | [1280x600] page suivante (2 : 50 kits) puis précédente (1 : 50 kits)  [2/50 1/50] |
| 21 | PASS | [1280x600] détail du kit : grille d'au moins 2 lignes de haut  [90] |
| 22 | PASS | [1366x768] « Rechercher » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[635,174,732,198]}] |
| 23 | PASS | [1366x768] « Filtre » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[299,174,449,198]}] |
| 24 | PASS | [1366x768] « Page suivante » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[223,523,247,547]}] |
| 25 | PASS | [1366x768] « Page précédente » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[75,523,99,547]}] |
| 26 | PASS | [1366x768] molette : la 50e ligne de la page est atteinte  [{"n":50,"visible":true}] |
| 27 | PASS | [1366x768] page suivante (2 : 50 kits) puis précédente (1 : 50 kits)  [2/50 1/50] |
| 28 | PASS | [1366x768] détail du kit : grille d'au moins 2 lignes de haut  [157] |
| 29 | PASS | [1920x1080] « Rechercher » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[635,174,732,198]}] |
| 30 | PASS | [1920x1080] « Filtre » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[299,174,449,198]}] |
| 31 | PASS | [1920x1080] « Page suivante » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[223,710,247,734]}] |
| 32 | PASS | [1920x1080] « Page précédente » visible, dans l'écran, non recouvert  [{"present":true,"dedans":true,"recoit":true,"b":[75,710,99,734]}] |
| 33 | PASS | [1920x1080] molette : la 50e ligne de la page est atteinte  [{"n":50,"visible":true}] |
| 34 | PASS | [1920x1080] page suivante (2 : 50 kits) puis précédente (1 : 50 kits)  [2/50 1/50] |
| 35 | PASS | [1920x1080] détail du kit : grille d'au moins 2 lignes de haut  [282] |
| 36 | PASS | Aucune erreur JavaScript  [] |
| 37 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| KitReglesCoherenceTest | PASS | 7/7 |

### Lecture GS1 et controle des peremptions a la vente : Vert

Risques couverts : Lot ou date de peremption mal lus, boite perimee vendue, etiquette scannee sans separateur mal interpretee.

#### `retours/test-gs1-controle-lot.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 25/25 OK, null s, le 2026-12-09 15:50.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit avec CIP et EAN-13 valable (8452598) |
| 2 | PASS | Paramètre KEY_VENTE_CONTROLE_LOT_GS1 créé par la migration, « A » par défaut  [A] |
| 3 | PASS | Précondition : Prestige sort le lot le plus proche (E2ELOT8, demain)  [{"date":"10/12/2026","lot":"E2ELOT8","qte":"20","success":true}] |
| 4 | PASS | A : boîte d'un autre lot → « Lot différent » (notification), produit ajouté, champ péremption vidé, aucun lot noté sur la ligne  [{"message":"","notif":"⚠Étiquette GS1Lot différent : boîte scannée lot E2ELOT7 - pér. 31/03/2027 ; Prestige sort lot E2ELOT8 - pér. 10/12/2026","boite":"","controle":"DIFFERENT","boiteCoupee":0,"champDeborde":false,"listeOuverte":false,"toasts":[{"texte":"⚠Étiquette GS1Lot différent : boîte scannée lot E2ELOT7 - pér. 31/03/2027 ; Prestige sort lot E2ELOT8 - pér. 10/12/2026","niveau":"alerte","droi] |
| 5 | PASS | A : le message tient sur une ligne (sans déborder), détail complet en notification orange à droite  [{"d":false,"t":[{"texte":"⚠Étiquette GS1Lot différent : boîte scannée lot E2ELOT7 - pér. 31/03/2027 ; Prestige sort lot E2ELOT8 - pér. 10/12/2026","niveau":"alerte","droite":16}]}] |
| 6 | PASS | A : à la clôture, Prestige sort SON lot (E2ELOT8 20→19), la boîte scannée E2ELOT7 reste à 5  [{"msg":"Opération effectuée avec success","ref":"7ae61795-8070-4dee-bd63-2f9fb28837be","success":tru lots=5/19] |
| 7 | PASS | B : « Lot différent … la vente sortira ce lot » (notification), champ péremption vidé  [⚠Étiquette GS1Lot différent : boîte scannée lot E2ELOT7 - pér. 31/03/2027 ; la vente sortira ce lot (au lieu du lot E2ELOT8 - pér. 10/12/2026) / ] |
| 8 | PASS | B : lot absent du stock → averti « inconnu du stock ; Prestige sortira le lot E2ELOT8 »  [⚠Étiquette GS1Lot différent : boîte scannée lot E2EINCONNU - pér. 31/12/2027, inconnu du stock ; Prestige sortira le lot E2ELOT8 - pér. 10/12/2026 / ] |
| 9 | PASS | B : 3 boîtes sur la même ligne, les deux E2ELOT7 notées (pas le lot inconnu)  [3\|E2ELOT7\|E2ELOT7] |
| 10 | PASS | B : à la clôture, 2 boîtes sortent de E2ELOT7 (5→3), la 3e du lot le plus proche (E2ELOT8 19→18)  [3/18] |
| 11 | PASS | B : bonne boîte → « Lot conforme », lot noté  [✔Étiquette GS1Lot conforme : lot E2ELOT8 - pér. 10/12/2026 /  1\|E2ELOT8] |
| 12 | PASS | B : ajout du même produit sans scan (CIP) : quantité 2, aucun lot ajouté  [2\|E2ELOT8] |
| 13 | PASS | B : clôture → E2ELOT8 (scanné) puis le plus proche (E2ELOT8) : 18→16  [3/16] |
| 14 | PASS | C : boîte d'un autre lot → refusée, message « prenez la boîte du lot E2ELOT8 », rien n'est ajouté  [{"message":"⛔ Boîte refusée : lot E2ELOT7 - pér. 31/03/2027 ; prenez la boîte du lot E2ELOT8 - pér. 10/12/2026","notif":"⛔Étiquette GS1Boîte refusée : lot E2ELOT7 - pér. 31/03/2027. Prenez la boîte du lot E2ELOT8 - pér. 10/12/2026 et scannez-la.","boite":"Ce n'est pas la boîte à sortir : lot E2ELOT7 - pér. 31/03/2027.Prenez la boîte du lot E2ELOT8 - pér. 10/12/2026 et scannez-la. Le produit n'est ] |
| 15 | PASS | C : boîte lisible en entier, liste des produits refermée, notification rouge à droite  [{"c":0,"l":false,"d":false,"t":[{"texte":"⛔Étiquette GS1Boîte refusée : lot E2ELOT7 - pér. 31/03/2027. Prenez la boîte du lot E2ELOT8 - pér. 10/12/2026 et scannez-la.","niveau":"erreur","droite":16}]}] |
| 16 | PASS | C : après « OK », le message rouge disparaît du champ, la recherche produit est vide et reprend le curseur  [{"champ":"","produit":"","focus":true}] |
| 17 | PASS | C : la bonne boîte → « Lot conforme », ajoutée  [{"message":"","notif":"✔Étiquette GS1Lot conforme : lot E2ELOT8 - pér. 10/12/2026","boite":"","controle":"CONFORME","boiteCoupee":0,"champDeborde":false,"listeOuverte":false,"toasts":[{"texte":"✔Étiquette GS1Lot conforme : lot E2ELOT8 - pér. 10/12/2026","niveau":"ok","droite":16},{"texte":"⛔Étiquette GS1Boîte refusée : lot E2ELOT7 - pér. 31/03/2027. Prenez la boîte du lot E2ELOT8 - pér. 10/12/2026] |
| 18 | PASS | C : clôture → lot le plus proche (E2ELOT8 16→15)  [3/15] |
| 19 | PASS | Valeur inconnue (« X ») : comme A, avertir sans bloquer ni noter  [ 1\|] |
| 20 | PASS | Valeur inconnue : clôture → lot le plus proche (E2ELOT8 15→14)  [3/14] |
| 21 | PASS | Mode A : un lot envoyé directement à l'API n'est pas noté  [1\|] |
| 22 | PASS | Mode A : clôture → lot le plus proche (E2ELOT8 14→13), E2ELOT7 inchangé  [3/13] |
| 23 | PASS | Lots réels du produit jamais touchés |
| 24 | PASS | Aucune erreur JavaScript |
| 25 | PASS | Remise en état : ventes, lots d'essai retirés ; stock et paramètres remis |

#### `retours/test-gs1-bascule.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 25/25 OK, null s, le 2026-12-09 15:51.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit avec CIP et EAN-13 valable (8452598) |
| 2 | PASS | Paramètre KEY_VENTE_CONTROLE_LOT_GS1 créé par la migration, « A » par défaut  [A] |
| 3 | PASS | Précondition : Prestige sort le lot le plus proche (E2ELOT8, demain)  [{"date":"10/12/2026","lot":"E2ELOT8","qte":"20","success":true}] |
| 4 | PASS | 0 : CIP (vente neuve) → produit ajouté  [1\|] |
| 5 | PASS | 0 : puis EAN-13 → quantité 2  [2\|] |
| 6 | PASS | 0 : étiquette 2D scannée → produit ajouté par son CIP (quantité 1)  [1\|] |
| 7 | PASS | 0 : aucune lecture GS1 : pas de contrôle du lot, aucune boîte de dialogue  [{"message":"","boite":""}] |
| 8 | PASS | 0 : alerte flottante « Étiquette 2D : CIP … lu »  [Étiquette 2D : CIP 8452598 lu (sans contrôle du lot)] |
| 9 | PASS | 0 : le curseur reste dans le champ produit (l'alerte ne prend pas la main) |
| 10 | PASS | 0 : l'alerte a disparu seule |
| 11 | PASS | 0 : autre lot du même produit → même ligne, quantité 2, rien noté  [2\|] |
| 12 | PASS | 0 : forme entre parenthèses → quantité 3  [3\|] |
| 13 | PASS | 0 : préfixe de lecteur « ]d2 » et séparateur <GS> → quantité 4  [4\|] |
| 14 | PASS | 0 : étiquette sans CIP (240) : l'EAN tiré du GTIN (01) → quantité 5  [5\|] |
| 15 | PASS | 0 : puis le CIP classique → quantité 6  [6\|] |
| 16 | PASS | 0 : clôture : 6 boîtes du lot le plus proche (20→14), aucun lot scanné noté  [{"msg":"Opération effectuée avec success","ref":"651a9dac-aeae-4cb9-9713-16d9f8376d19","success":tru lots=5/14] |
| 17 | PASS | 0 : même chose après un texte inconnu quelconque (« ZZQQXX999 » puis CIP)  [1\|] |
| 18 | PASS | 1 : ancien code-barres (CIP) → produit ajouté comme avant  [1\|] |
| 19 | PASS | 1 : CIP → aucun contrôle de lot (pas de « Lot conforme / différent »)  [{"message":"","boite":""}] |
| 20 | PASS | 1 : ancien code-barres (EAN-13) → quantité 2  [2\| {"message":"","boite":""}] |
| 21 | PASS | 1 : EAN-13 → aucun contrôle de lot  [{"message":"","boite":""}] |
| 22 | PASS | 1 : puis l'étiquette 2D du même produit → lue, « Lot conforme », quantité 3  [3\| {"message":"","boite":"","controle":"CONFORME"}] |
| 23 | PASS | 1 : vente mixte (CIP, EAN, 2D) clôturée, 3 boîtes du lot le plus proche (14→11)  [{"msg":"Opération effectuée avec success","ref":"dcac0475-eff7-44fb-b2e3-de2eabf786bb","success":true,"copy":false} lot8=11] |
| 24 | PASS | Aucune erreur JavaScript |
| 25 | PASS | Remise en état : ventes, lots d'essai retirés ; stock et paramètres remis |

#### `retours/test-gs1-peremption-lot-seul.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 6/6 OK, null s, le 2026-12-09 15:51.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Vente : le message dit ce que contient le code (péremption 01/01/2027, lot) et qu'il manque le produit  [Ce code contient la péremption 01/01/2027 et le lot 0102264447, mais il ne contient pas le produit. C'est le code-barres de la date et du lot : scannez le code du produit (code-barres EAN / CIP ou DataMatrix carré) sur la même boîte.] |
| 2 | PASS | Vente : aucune ligne ajoutée  [967077 / 967077] |
| 3 | PASS | Étiquetage Pro : péremption et lot affichés, alerte « ne contient pas le produit », pas de « Produit inconnu (CIP …) »  [Étiquette GS1 (QR / DataMatrix)Lot0102264447Péremption01/01/2027⚠ Ce code contient la péremption 01/01/2027 et le lot 0102264447, mais il ne contient pas le produit. C'est le code-barres de la date et du lot : scannez le code du produit (code-barres EAN / CIP ou DataMatrix carré) sur la même boîte.] |
| 4 | PASS | Étiquetage Pro : deux scans enchaînés lus en entier, champ vide ensuite  [Étiquette GS1 (QR / DataMatrix)Lot0102264447Péremption01/01/2027⚠ Ce code contient la péremption 01/01/2027 et le lot 0102264447, mais il ne contient pas le produit. C'est le code-barres de la date et \| champ=] |
| 5 | PASS | Aucune erreur JavaScript  [] |
| 6 | PASS | Paramètre remis, aucune vente créée |

#### `retours/test-gs1-separateur-perdu.js`

Nature : ecran ; familles : rude ; critique.

Resultat : **PASS**, bilan 8/8 OK, null s, le 2026-12-09 15:54.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit du banc à CIP de 7 chiffres en stock  [0203253] |
| 2 | PASS | Vente (lecture GS1 = 1) : étiquette Prestige sans séparateur -> produit ajouté  [{"n":1,"message":""}] |
| 3 | PASS | Vente (lecture GS1 = 1) : le même code avec séparateur passe toujours  [{"n":2,"message":""}] |
| 4 | PASS | Vente : un code « date + lot » sans CIP garde son message  [Étiquette GS1Ce code contient la péremption 01/01/2027 et le lot 12345678, mais il ne contient pas le produit. C'est le code-barres de la date et du lot : scannez le code du produit (code-barres EAN / CIP ou DataMatrix carré) sur la même boîte.  OKOuiNonAnnuler] |
| 5 | PASS | Vente (lecture GS1 = 0) : étiquette Prestige sans séparateur -> produit ajouté  [{"n":1,"message":""}] |
| 6 | PASS | Étiquetage Pro : produit de Prestige trouvé (CIP, lot 01, péremption), pas de « ne contient pas le produit »  [Étiquette GS1 (QR / DataMatrix)Lot01Péremption09/12/2027CIP0203253Dans PrestigeCITOLAIT SAVON — prix actuel 1.500✔ Aucune alerte] |
| 7 | PASS | Aucune erreur JavaScript  [] |
| 8 | PASS | Ventes d'essai retirées, paramètre remis  [a90f34f5-7ee5-4643-b62d-6ea51739896e,b474cb55-e51f-44dc-969f-adb55d4d8604] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| Gs1Test | PASS | 15/15 |
| Gs1ChampsInconnusTest | PASS | 2/2 |
| LectureGs1ControleLotTest | PASS | 5/5 |

### Deconditionnement (a la vente et depuis la fiche article) : Vert

Risques couverts : Boites ouvertes en trop, stock detail faux, historique des mouvements gonfle.

#### `vente/test-historique-deconditionnement.js`

Nature : api ; familles : bilan, rapprochement ; critique.

Resultat : **PASS**, bilan 15/15 OK, null s, le 2026-12-09 15:54.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : produit au détail (boîte de 14) et dépôt trouvés  [8452598D E2E-HDEC-DEPOT] |
| 2 | PASS | A. Vente au comptant de 3 (2 en rayon) validée  [{"msg":"Opération effectuée avec success","ref":"038c68cf-4de1-4f27-8831-37d769fbe50e","success":true,"copy":false}] |
| 3 | PASS | A. Boîte ouverte : déconditionnement 2 → 16  [{"t":"05","a":2,"m":14,"z":16}] |
| 4 | PASS | A. Ligne de vente : part du stock après ouverture (16 → 13)  [{"t":"02","a":16,"m":3,"z":13}] |
| 5 | PASS | A. Chaque ligne cohérente (avant − quantité = après, + pour le déconditionnement)  [[{"t":"02","a":16,"m":3,"z":13},{"t":"05","a":2,"m":14,"z":16}]] |
| 6 | PASS | A. Dernière ligne = stock réel du produit  [13 / 13] |
| 7 | PASS | A. Fiche des mouvements : stock d'ouverture du jour = 2 (avant ouverture de la boîte)  [{"qtyAjust":0,"produits":[],"qtyRetour":0,"qtyVente":3,"qtyDecondSortant":0,"ecartInventaire":0,"stockFinal":13,"qtyPerime":0,"qtyEntree":0,"qtyInv":0,"qtyDeconEntrant":14,"stockInit":2,"qtyRetourDepot":0,"currentStock":0,"qtyAjustSortie":0,"qtyMvt":0,"dateOperation":"2026-12-09","qtyAnnulation":0,"] |
| 8 | PASS | A. Fiche des mouvements : stock de fin du jour = 13  [13] |
| 9 | PASS | A. Boîte : 3 → 2  [[{"t":"06","a":3,"m":1,"z":2}]] |
| 10 | PASS | B. Vente au dépôt de 3 (2 en rayon) validée  [{"msg":"Opération effectuée avec success","ref":"efda7046-cf42-4357-9aff-2a5f16c1ce00","success":true}] |
| 11 | PASS | B. Officine : ligne de vente au dépôt part du stock après ouverture (16 → 13)  [[{"t":"05","a":2,"m":14,"z":16},{"t":"12","a":16,"m":3,"z":13}]] |
| 12 | PASS | B. Officine : dernière ligne = stock réel  [13 / 13] |
| 13 | PASS | B. Dépôt : entrée en stock en hausse (0 → 3)  [[{"t":"01","a":0,"m":3,"z":3}]] |
| 14 | PASS | B. Dépôt : dernière ligne = stock réel du dépôt  [3 / 3] |
| 15 | PASS | Données remises (stocks, compteurs, ventes, mouvements, dépôt d'essai) |

#### `validateur/test-deconditionnement-fiche.js`

Nature : ecran ; familles : bilan, rude ; critique.

Resultat : **PASS**, bilan 35/35 OK, null s, le 2026-12-09 15:55.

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
| 24 | PASS | R3. Suivi de la boîte (jour) : stock final = base, « Décond Boite CH » = boîtes déconditionnées (5)  [{"lignes":[{"date":"09/12/2026","debut":5,"fin":0,"decSortant":5,"decEntrant":0}],"decondSortant":5,"decondEntrant":0,"id":"window-1211"} base 0] |
| 25 | PASS | R4. Suivi de la boîte : stock de début du jour = 5 (avant le test)  [[{"date":"09/12/2026","debut":5,"fin":0,"decSortant":5,"decEntrant":0}]] |
| 26 | PASS | R5. Suivi du détail (jour) : stock final = base, « Décond. Detail » = détails entrés (250)  [{"lignes":[{"date":"09/12/2026","debut":2,"fin":252,"decSortant":0,"decEntrant":250}],"decondSortant":0,"decondEntrant":250,"id":"window-1270"} base 252] |
| 27 | PASS | R6. Suivi du détail : stock de début du jour = 2 (avant le test)  [[{"date":"09/12/2026","debut":2,"fin":252,"decSortant":0,"decEntrant":250}]] |
| 28 | PASS | Sens des mouvements (donnees neuves) : La periode contient des mouvements de stock a juger  [05=3 06=3] |
| 29 | PASS | Sens des mouvements (donnees neuves) : Tous les sens joues par le test sont en base (05, 06)  [05=3 06=3] |
| 30 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 05 : fin = debut + \|quantite\| sur 3 mouvement(s)  [3 conformes] |
| 31 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 06 : fin = debut - \|quantite\| sur 3 mouvement(s)  [3 conformes] |
| 32 | PASS | Sens des mouvements (donnees neuves) : Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (6 mouvements)  [aucune rupture] |
| 33 | PASS | Sens des mouvements (donnees neuves) : Aucun stock negatif parmi les produits mouvementes  [0 ] |
| 34 | PASS | Aucune erreur JavaScript  [] |
| 35 | PASS | Données d'essai retirées, stocks et réglage remis  [5\|5 / 5\|5 ; 2\|2 / 2\|2] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| DeconditionnementCalculTest | PASS | 7/7 |
| DeconditionnementCoherenceTest | PASS | 2/2 |

### Ventes avec operateurs et statistiques par operateur : Vert

Risques couverts : Vente attribuee au mauvais vendeur ou caissier, statistiques par operateur differentes de la base.

#### `journal/test-vente-vendeur-saisi.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 6/6 OK, null s, le 2026-12-09 15:55.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : un article en stock  [9999852] |
| 2 | PASS | Vendeur tapé sans choix (« ZZZ PERSONNE »), article ajouté : vente créée, sans message d'erreur  [db0b6dc0-cfc3-4ae2-8603-34a7a437b205 ;  ; ] |
| 3 | PASS | L'article est sur la vente  [1] |
| 4 | PASS | Vendeur enregistré = la caissière (comme à la clôture)  [e2e\|e2e] |
| 5 | PASS | Aucune erreur JavaScript  [] |
| 6 | PASS | Vente d'essai retirée, stock remis |

#### `validateur/test-vente-operateurs.js`

Nature : ecran ; familles : rapprochement, bilan ; critique.

Resultat : **PASS**, bilan 13/13 OK, null s, le 2026-12-09 15:57.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : 3 produits distincts, stock 50, prix différents  [8616350 à 3975 ; 8616835 à 4765 ; 8616077 à 4150] |
| 2 | PASS | Liste « Vendeur » de l'écran : au moins 3 vendeurs autres que le caissier connecté  [40 vendeurs ; retenus [nom masque], [nom masque], [nom masque]] |
| 3 | PASS | Vente de [nom masque] (2 × 3975) : close, vendeur = celui choisi dans la liste, caissier = compte connecté, montant = 7950  [statut is_Closed ; vendeur 14111258616328087429 (choisi « [nom masque] » 14111258616328087429, à la clôture 14111258616328087429) ; caissier 90000000000000000001 ; montant 7950 ; créée par 90000000000000000001 ; clôture succès] |
| 4 | PASS | Vente de [nom masque] (3 × 4765 + 2 × 4150) : close, vendeur = celui choisi dans la liste, caissier = compte connecté, montant = 22595  [statut is_Closed ; vendeur 15717204950408503046 (choisi « [nom masque] » 15717204950408503046, à la clôture 15717204950408503046) ; caissier 90000000000000000001 ; montant 22595 ; créée par 90000000000000000001 ; clôture succès] |
| 5 | PASS | Vente de [nom masque] (4 × 4150) : close, vendeur = celui choisi dans la liste, caissier = compte connecté, montant = 16600  [statut is_Closed ; vendeur 14111255964395287713 (choisi « [nom masque] » 14111255964395287713, à la clôture 14111255964395287713) ; caissier 90000000000000000001 ; montant 16600 ; créée par 90000000000000000001 ; clôture succès] |
| 6 | PASS | Bilan : stock de chaque produit = 50 − quantité vendue ; par vente : 1 mouvement de caisse, 1 recette, 1 mouvement de stock par ligne  [stocks 48,47,44 (vendu 2,3,6) ; caisse/recette/mvt stock 1/1/1 ; 1/1/2 ; 1/1/1] |
| 7 | PASS | Base avant / après, par opérateur : chaque vendeur +1 vente encaissée et +son montant ; le caissier +3 ventes et +le total  [[nom masque] 0/0/0 → 1/7950/1 ; [nom masque] 0/0/0 → 1/22595/2 ; [nom masque] 0/0/0 → 1/16600/1 ; caissier 0/0 → 3/47145] |
| 8 | PASS | Écran « Activité des équipes » > Analyses, période du jour : tableaux « Préventes par vendeur » et « Vitesse des caissières » affichés  [période demandée 2026-12-09 → 2026-12-09 ; lignes 3 / 1] |
| 9 | PASS | Rapprochement « Préventes par vendeur » de [nom masque] : écran (encaissées, CA, lignes) = base recalculée en SQL  [écran 1/7950/1 ; base 1/7950/1] |
| 10 | PASS | Rapprochement « Préventes par vendeur » de [nom masque] : écran (encaissées, CA, lignes) = base recalculée en SQL  [écran 1/22595/2 ; base 1/22595/2] |
| 11 | PASS | Rapprochement « Préventes par vendeur » de [nom masque] : écran (encaissées, CA, lignes) = base recalculée en SQL  [écran 1/16600/1 ; base 1/16600/1] |
| 12 | PASS | Rapprochement « Vitesse des caissières » du caissier connecté : écran (préventes encaissées, CA) = base recalculée en SQL  [écran 3/47145 ; base 3/47145] |
| 13 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| IndicateursEquipeCoherenceTest | PASS | 2/2 |
| VitesseCaissieresCoherenceTest | PASS | 2/2 |
| MotifVenteParCaissierCoherenceTest | PASS | 1/1 |

### Failles et usages malicieux a la caisse : Vert

Risques couverts : Double encaissement, stock negatif, vente close par un profil non autorise, saisie absurde acceptee.

#### `validateur/test-rudes-vente.js`

Nature : ecran ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 19/19 OK, null s, le 2026-12-09 16:00.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : 6 produits distincts, stocks forcés (50, et 1 pour le dernier article), FORCER_STOCK_VENTE = 0  [a=8004552 b=8435737 c=8085065 d=8097654 e=8454284 f=3282499] |
| 2 | PASS | a. Double clic rapide sur « TERMINER LA VENTE » (comptant, QD 2) : une seule vente close, un seul mouvement de caisse, une seule recette, un seul règlement, stock 50 → 48 une seule fois  [statut is_Closed, caisse 1, recettes 1, mvt stock 1, reglements 1, qte lignes [2] ; stock 48 ; requêtes de clôture parties 1 (réponses 200) ; messages : aucun] |
| 3 | PASS | b. QD « 0 » tapée dans la grille (stock 50, FORCER_STOCK_VENTE = 0) : refusée ou corrigée, aucune ligne à quantité ≤ 0 ni au-delà du stock, stock jamais négatif  [frappe gardée par le champ « 0 » ; envoyé rien ; réponse aucune ; grille 1 ; base qte [1] ; stock 50 ; message : aucun] |
| 4 | PASS | b. QD « -3 » tapée dans la grille (stock 50, FORCER_STOCK_VENTE = 0) : refusée ou corrigée, aucune ligne à quantité ≤ 0 ni au-delà du stock, stock jamais négatif  [frappe gardée par le champ « 3 » ; envoyé {"itemId":"51991446-8188-49f9-b2e1-64e9667bd227","itemPu":1750,"qte":3,"qteServie":3,"produitId":"14126194633954463738"} ; réponse acceptée ; grille 3 ; base qte [3] ; stock 50 ; message : aucun] |
| 5 | PASS | b. QD « abc » tapée dans la grille (stock 50, FORCER_STOCK_VENTE = 0) : refusée ou corrigée, aucune ligne à quantité ≤ 0 ni au-delà du stock, stock jamais négatif  [frappe gardée par le champ « 3 » ; envoyé {"itemId":"51991446-8188-49f9-b2e1-64e9667bd227","itemPu":1750,"qte":3,"qteServie":3,"produitId":"14126194633954463738"} ; réponse acceptée ; grille 3 ; base qte [3] ; stock 50 ; message : aucun] |
| 6 | PASS | b. QD « 100000 » tapée dans la grille (stock 50, FORCER_STOCK_VENTE = 0) : refusée ou corrigée, aucune ligne à quantité ≤ 0 ni au-delà du stock, stock jamais négatif  [frappe gardée par le champ « 100000 » ; envoyé {"itemId":"51991446-8188-49f9-b2e1-64e9667bd227","itemPu":1750,"qte":100000,"qteServie":100000,"produitId":"14126194633954463738"} ; réponse refusée : Impossible de forcer le stock « voir le gestionnaire » ; grille 3 ; base qte [3] ; stock 50 ; message : Message d'erreurImpossible de forcer le stock « voir le gestionnaire » OKOuiNonAnnuler] |
| 7 | PASS | b. QD « 0 » tapée dans le champ « QD: » de la saisie (stock 50) : aucune ligne ajoutée à quantité ≤ 0 ni au-delà du stock, stock jamais négatif  [requêtes d'ajout 0 ; base qte produit c [] ; stock 50 ; message : aucun] |
| 8 | PASS | b. QD « -3 » tapée dans le champ « QD: » de la saisie (stock 50) : aucune ligne ajoutée à quantité ≤ 0 ni au-delà du stock, stock jamais négatif  [requêtes d'ajout 0 ; base qte produit c [] ; stock 50 ; message : aucun] |
| 9 | PASS | b. QD « abc » tapée dans le champ « QD: » de la saisie (stock 50) : aucune ligne ajoutée à quantité ≤ 0 ni au-delà du stock, stock jamais négatif  [requêtes d'ajout 0 ; base qte produit c [] ; stock 50 ; message : aucun] |
| 10 | PASS | b. QD « 100000 » tapée dans le champ « QD: » de la saisie (stock 50) : aucune ligne ajoutée à quantité ≤ 0 ni au-delà du stock, stock jamais négatif  [requêtes d'ajout 0 ; base qte produit c [] ; stock 50 ; message : Message d'erreurImpossible de saisir une quantité supérieure à 1000 OKOuiNonAnnuler] |
| 11 | PASS | b. Après les saisies absurdes : aucun mouvement de stock, de caisse ni recette pour la vente en cours, stocks inchangés (50)  [statut is_Process, caisse 0, recettes 0, mvt stock 0, reglements 0, qte lignes [3] ; stocks 50 / 50] |
| 12 | PASS | c. Retour arrière du navigateur en pleine vente (QD 3) puis retour dans Prestige : aucune vente close fantôme, aucun mouvement de stock, de caisse ni recette, stock inchangé (50)  [statut is_Process, caisse 0, recettes 0, mvt stock 0, reglements 0, qte lignes [3] ; stock 50 ; ventes closes depuis le début 1 (attendu 1) ; /general/#cloturerventemanager → /general/ ; de retour dans l'application true ; dialogues aucun] |
| 13 | PASS | d. Onglet fermé juste après le clic sur « TERMINER LA VENTE » (QD 2) : vente entièrement close (1 caisse, 1 recette, stock 50 → 48) ou pas du tout (aucune trace)  [entièrement close : statut is_Closed, caisse 1, recettes 1, mvt stock 1, reglements 1, qte lignes [2] ; stock 48] |
| 14 | PASS | f. Vente (QD 3) abandonnée en quittant l'écran (« Abandonner la vente ») : aucune trace (vente non close, ni stock, ni caisse, ni recette), stock inchangé  [fenêtre de sortie true ; statut absente, caisse 0, recettes 0, mvt stock 0, reglements 0, qte lignes [] ; stock 50] |
| 15 | PASS | f. Vente (QD 4) mise en attente, rappelée par la liste « en attente », puis abandonnée : aucune trace, stock inchangé  [statut en attente is_Process ; fenêtre de sortie true ; statut absente, caisse 0, recettes 0, mvt stock 0, reglements 0, qte lignes [] ; stock 50] |
| 16 | PASS | e. Deux postes, dernier article (stock 1, FORCER_STOCK_VENTE = 0), « TERMINER LA VENTE » cliqué en même temps : au plus une vente close, stock jamais négatif, aucune trace partielle  [article ajouté sur les postes [1,1] ; ventes closes 1 ; stock 0 ; poste 1 : statut is_Process, caisse 0, recettes 0, mvt stock 0, reglements 0, qte lignes [1] ; poste 2 : statut is_Closed, caisse 1, recettes 1, mvt stock 1, reglements 1, qte lignes [1] ; réponses refus : Impossible de valider la vente : stock insuffisant pour ACRETIN 0,05% CR T/30G (une autre  / succès ; messages Message d'erreurImpossible de valider la vente : stock insuffisant pour ACRETIN 0,05% CR T/30G (une autre vente l'a p] |
| 17 | PASS | Bilan avant / après : ventes closes, mouvements de caisse, recettes et mouvements de stock créés = exactement ceux des clôtures abouties  [mesuré : closes 3, caisse 3, recettes 3, mvt stock 3 ; attendu : 3, 3, 3, 3] |
| 18 | PASS | Aucun stock négatif sur les produits du test  [48,50,50,50,0,48] |
| 19 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `securite/test-faille-droits.js`

Nature : api ; familles : rude ; critique.

Resultat : **PASS**, bilan 31/31 OK, null s, le 2026-12-09 16:00.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | NR-01 vendeur : renommer son profil « [nom masque]istrateur… » refusé (403), profil inchangé  [403 {"msg":"Droit manquant : Profils","success":false,"interdit":true} / E2E FLT vendeur] |
| 2 | PASS | NR-05 vendeur : s'accorder le menu Profils refusé  [403 {"msg":"Droit manquant : Profils","success":false,"interdit":true}] |
| 3 | PASS | NR-05 vendeur : créer ou dupliquer un profil refusé  [[403,403]] |
| 4 | PASS | NR-06 vendeur : réinitialiser le mot de passe d'un administrateur refusé  [403 {"msg":"Droit manquant : Réinitialiser le mot de passe d'un utilisateur","success":false,"interdit":true}] |
| 5 | PASS | NR-06 vendeur : créer un compte refusé  [403 {"msg":"Droit manquant : Utilisateurs","success":false,"interdit":true}] |
| 6 | PASS | NR-15 vendeur : même chose par l'ancienne JSP, refusé  [200 {"success":"0","errors_code":"0","errors":"Droit manquant : Utilisateurs"}] |
| 7 | PASS | NR-15 vendeur : renommer son profil par l'ancienne JSP, refusé  [200 {"success":"0","errors_code":"0","errors":"Reserve au super administrateur"}] |
| 8 | PASS | NR-09 vendeur : modifier un paramètre (réservé ou ordinaire) refusé  [[403,403]] |
| 9 | PASS | NR-15 vendeur : paramètre réservé par l'ancienne JSP, refusé  [200 {"success":"0","errors":"Droit manquant : Gestion des parametrages"}] |
| 10 | PASS | Régression : le réglage des écrans de stock (jours de stock) reste enregistrable par l'ancienne JSP  [200 {"success":"1","errors":"Operation effectu�e avec succes"}] |
| 11 | PASS | NR-12 vendeur : la valeur d'un secret ne sort pas (value et detail)  [[403,403]] |
| 12 | PASS | NR-13 vendeur : clé ordinaire lisible, « est-admin » répond (non)  [[{"data":"20","success":true,"total":1},{"authorize":false}]] |
| 13 | PASS | NR-14 sans session : 401  [[401,401]] |
| 14 | PASS | Gestionnaire : créer un compte au profil administrateur refusé  [200 {"success":"0","errors":"Ce profil ne peut être attribué que par un administrateur ou un pharmacien."}] |
| 15 | PASS | Gestionnaire : se donner le profil administrateur refusé  [200 {"success":"0","errors":"Ce profil ne peut être attribué que par un administrateur ou un pharmacien."}] |
| 16 | PASS | Gestionnaire : réinitialiser un mot de passe sans ce droit refusé  [403 {"msg":"Droit manquant : Réinitialiser le mot de passe d'un utilisateur","success":false,"interdit":true}] |
| 17 | PASS | Régression : le gestionnaire crée toujours un compte de profil ordinaire  [200 {"LG_USER_ID":"11129160419190245913","success":"1","errors":"Utilisateur N créé avec succès"}] |
| 18 | PASS | NR-03 administrateur : nom réservé « [nom masque]istrateur… » refusé  [200 {"success":"0","errors":"Ce libellé est réservé : seul le super administrateur peut le donner à un profil."}] |
| 19 | PASS | NR-07 administrateur : modifier un profil ordinaire accepté  [200 {"success":"1"}] |
| 20 | PASS | NR-07 administrateur : réinitialiser le mot de passe d'un vendeur accepté  [200 {"success":"1","errors":"Mot de passe réinitialisé avec succès"}] |
| 21 | PASS | NR-08 administrateur : mot de passe du super administrateur refusé (règle conservée)  [200 {"success":"0","errors":"Ce compte ne peut être géré que par le super administrateur."}] |
| 22 | PASS | NR-10 administrateur : modifier un paramètre réservé accepté  [200 {"success":"1","errors":"Operation effectuée avec succes"}] |
| 23 | PASS | NR-11 administrateur : accès de dépannage refusé  [403 {"msg":"Droit manquant : accès de dépannage (réservé au super administrateur)","success":false,"interdit":true}] |
| 24 | PASS | Écran des paramètres : la valeur du secret est masquée  [{"str_KEY":"E2E_FLT_SECRET","str_VALUE":"••••••••","str_DESCRIPTION":"essai faille","numerique":false,"str_STATUT":"enable","rubrique":"AUTRES","str_TYPE":"SYSTEME","rubriqueLibelle":"Système et diver] |
| 25 | PASS | Écran des paramètres : enregistrer la description sans retaper le secret le garde intact  [200 {"success":"1","errors":"Operation effectuée avec succes"}] |
| 26 | PASS | NR-16 administrateur : toujours reconnu administrateur  [{"authorize":true}] |
| 27 | PASS | NR-04 super administrateur : renommer un profil accepté  [200 {"success":"1"}] |
| 28 | PASS | NR-02/04 le vendeur reconnecté, profil renommé « [nom masque]istrateur… », n'a aucun droit de plus  [[{"authorize":false},403]] |
| 29 | PASS | NR-16 super administrateur : reconnu (il voit les droits de profil spécial)  [{"total":3,"results":[{"str_DESCRIPTION":"PROFIL SPECIAL - Administrateur (accorde les droits ADMIN, voit tous les parametres)","lg_PRIVELEGE_ID":"ddd9fe00-e861-11f1-9241-f4f19e27c26f","is_select":"fa] |
| 30 | PASS | NR-11 super administrateur : accès de dépannage modifiable, chaque changement journalisé  [{"ouvert":"1","nb":"0","nb2":"2"}] |
| 31 | PASS | Données d'essai retirées, accès de dépannage remis |

#### `securite/test-cloture-vente-profil-prevente.js`

Nature : api ; familles : rude ; critique.

Resultat : **PASS**, bilan 13/13 OK, null s, le 2026-12-09 16:01.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : rôle « Vendeur » sans le menu Ventes, article en stock |
| 2 | PASS | Onglet admin : vente commencée (un article)  [50e2b754-edc7-4b7e-a13b-1ced0489874f] |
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

#### `securite/test-vente-depot-cloture.js`

Nature : api ; familles : rude ; critique.

Resultat : **PASS**, bilan 16/16 OK, null s, le 2026-12-09 16:01.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Dépôt choisi  [DEPOT E2E CLOTURE (type 2)] |
| 2 | PASS | Article ajouté à la vente en dépôt  [636f2624-1832-45c4-9654-2ac0f75a6766] |
| 3 | PASS | « Terminer la vente » : vente en dépôt terminée par l'utilisateur connecté, aucun refus du serveur  [is_Closed\|e2e \| réponses 200 \| Impression du ticketVoulez-vous imprimer le ticket ?OKOuiNonAnnuler] |
| 4 | PASS | Sens des mouvements (donnees neuves) : La periode contient des mouvements de stock a juger  [01=1 12=1] |
| 5 | PASS | Sens des mouvements (donnees neuves) : Tous les sens joues par le test sont en base (12)  [01=1 12=1] |
| 6 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 01 : fin = debut + \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 7 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 12 : fin = debut - \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 8 | PASS | Sens des mouvements (donnees neuves) : Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (2 mouvements)  [aucune rupture] |
| 9 | PASS | Sens des mouvements (donnees neuves) : Ventes closes (1) : une et une seule transaction de caisse chacune  [0 en ecart ] |
| 10 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : montant de la transaction de caisse = prix de la vente  [0 en ecart ] |
| 11 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : prix de la vente = somme de ses lignes  [0 en ecart ] |
| 12 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : chaque ligne vendue a son mouvement de stock (vente) de la meme quantite  [0 en ecart ] |
| 13 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : somme des reglements = montant paye de la transaction de caisse  [0 en ecart ] |
| 14 | PASS | Sens des mouvements (donnees neuves) : Aucun stock negatif parmi les produits mouvementes  [0 ] |
| 15 | PASS | Aucune erreur JavaScript  [] |
| 16 | PASS | Vente retirée, stock remis |

#### `vente/test-prevente-interrompue-0112.js`

Nature : ecran ; familles : rude ; non critique.

Resultat : **PASS**, bilan 19/19 OK, null s, le 2026-12-09 16:04.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | 0. Poste 1 : P scannée et chargée (en cours)  [{"chargee":"18aa34e8-eba6-4853-a5dc-b12f09fe81d7","msg":"","statut":"261209_00454 chargée","grille":"2"} EN_COURS\|is_Process\|0] |
| 2 | PASS | 0. Poste 1 fermé : le serveur remet P « en attente » (jamais « interrompue »)  [EN_ATTENTE\|is_Process\|0] |
| 3 | PASS | 0. Journal : RETOUR_EN_ATTENTE admis, EN_COURS -> EN_ATTENTE, cause FERMETURE ou SIGNAL_PERDU ; chaîne intacte  [RETOUR_EN_ATTENTE\|EN_COURS\|EN_ATTENTE\|1\|SIGNAL_PERDU] |
| 4 | PASS | 0. Bilan : P inchangée (lignes, quantités, montant), verrou de rappel levé  [6680\|2] |
| 5 | PASS | 1. Poste 2 : scan de la référence de P (retournée en attente) -> P chargée  [{"chargee":"18aa34e8-eba6-4853-a5dc-b12f09fe81d7","msg":"","statut":"261209_00454 chargée","grille":"2"}] |
| 6 | PASS | 1. Rapprochement : quantités à l'écran = base  [2 / 6680\|2] |
| 7 | PASS | 1. P jamais abandonnée ni retirée  [EN_COURS\|is_Process\|0 6680\|2] |
| 8 | PASS | 2. Poste 2 : P remise en attente, scan de son QR -> chargée  [{"chargee":"18aa34e8-eba6-4853-a5dc-b12f09fe81d7","msg":"","statut":"18aa34e8-eba6-4853-a5dc-b12f09fe81d7 chargée","grille":"2"} EN_COURS\|is_Process\|0] |
| 9 | PASS | 4. Précondition : A ouverte et active sur le poste 3  [{"chargee":"4dcdb253-97a6-4811-b114-c702cdd4dc30","msg":"","statut":"261209_00455 chargée","grille":"3"}] |
| 10 | PASS | 4. Poste 2 : A, active ailleurs, non chargée ; message « en cours de saisie sur un poste », avec son numéro  [{"chargee":null,"msg":"","statut":"Vente 261209_00455 en cours de saisie sur un poste (RM) : elle n'est pas en attente.","grille":""}] |
| 11 | PASS | 4. Rien n'a changé pour A (toujours en cours sur le poste 3)  [EN_COURS\|is_Process\|0] |
| 12 | PASS | 5. Réseau coupé : A retourne en attente  [EN_ATTENTE\|is_Process\|0 RETOUR_EN_ATTENTE\|EN_COURS\|EN_ATTENTE\|1\|SIGNAL_PERDU] |
| 13 | PASS | 5. Réseau revenu : le poste 3 retrouve A à son signal suivant (en cours, même vente à l'écran)  [EN_COURS\|is_Process\|0 SIGNAL_RETROUVE\|EN_ATTENTE\|EN_COURS\|1\|-] |
| 14 | PASS | 6. Poste 4 : P rappelée  [{"chargee":"18aa34e8-eba6-4853-a5dc-b12f09fe81d7","msg":"","statut":"261209_00454 chargée","grille":"2"}] |
| 15 | PASS | 6. Onglet fermé : P retourne en attente tout de suite (cause FERMETURE), jamais « interrompue »  [EN_ATTENTE\|is_Process\|0 RETOUR_EN_ATTENTE\|EN_COURS\|EN_ATTENTE\|1\|FERMETURE] |
| 16 | PASS | Journal : chaîne intacte sur les lignes des ventes d'essai |
| 17 | PASS | Bilan : P et A remises en attente, montants et quantités inchangés  [EN_ATTENTE\|is_Process\|0 EN_ATTENTE\|is_Process\|0 6680\|2 4500\|3] |
| 18 | PASS | Aucune erreur JavaScript, aucune fenêtre du navigateur  [ ; ] |
| 19 | PASS | Préventes d'essai retirées |

## Campagne : Fiche article

### Consultation de la fiche article : Vert

Risques couverts : Fiche qui ne s'ouvre pas, stock affiche faux, historique absent ou faux.

#### `ui-fiche-article-refonte.js`

Nature : ecran ; familles : ergonomie, non-regression ; critique.

Resultat : **PASS**, bilan 40/40 PASS, null s, le 2026-12-09 16:05.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | ecran Gestion des Articles ouvert |
| 2 | PASS | colonne "Etat" presente (Etat.cmde renomme)  [lg_FAMILLE_ID \| État \| CIP \| Designation \| P.Vente \| P.Achat \| TVA \| Stock (RAY + RES) \| Seuil \| Qte.Reap \| Emplacement \| P \| O \| &#160; \| &#160; \| &#160; \| &#160; \| &#160;] |
| 3 | PASS | colonne "Stock (RAY + RES)" presente |
| 4 | PASS | anciennes colonnes RES / Stock total supprimees  [lg_FAMILLE_ID \| État \| CIP \| Designation \| P.Vente \| P.Achat \| TVA \| Stock (RAY + RES) \| Seuil \| Qte.Reap \| Emplacement \| P \| O \| &#160; \| &#160; \| &#160; \| &#160; \| &#160;] |
| 5 | PASS | colonnes conservees : CIP, Designation, P.Vente, P.Achat, Seuil, Qte.Reap, Emplacement  [lg_FAMILLE_ID \| État \| CIP \| Designation \| P.Vente \| P.Achat \| TVA \| Stock (RAY + RES) \| Seuil \| Qte.Reap \| Emplacement \| P \| O \| &#160; \| &#160; \| &#160; \| &#160; \| &#160;] |
| 6 | PASS | 4 icones d action + 1 menu = 5 colonnes d action (au lieu de 11)  [trouve 5] |
| 7 | PASS | filtre stock (operateur + quantite) dans la barre des filtres  [#str_TYPE_TRANSACTION,#tbseparator-1065,#lg_DCI_PRINCIPAL_ID,#tbseparator-1066,#rechecher,#button-1067,#lg_CODE_TVA_ID_FILTRE,#tbseparator-1068,#stock_operator,#stock_value,#tbseparator-1069,#tbsepara] |
| 8 | PASS | filtre rayon deplace dans la barre des actions  [Créer un Article#btn_add,#tbseparator-1049,Importation#btn_import_menu,#tbseparator-1053,Recalculer seuils#btn_recalc_seuils,#tbseparator-1054,MAJ SEUIL#btn_maj_seuil,#tbseparator-1055,MAJ SÉLECTIVE#b] |
| 9 | PASS | filtre TVA toujours present |
| 10 | PASS | bouton "Reinitialiser" present  [#str_TYPE_TRANSACTION,#tbseparator-1065,#lg_DCI_PRINCIPAL_ID,#tbseparator-1066,#rechecher,#button-1067,#lg_CODE_TVA_ID_FILTRE,#tbseparator-1068,#stock_operator,#stock_value,#tbseparator-1069,#tbsepara] |
| 11 | PASS | barre 1 ne contient plus les filtres (actions seules) |
| 12 | PASS | recherche : la grille se remplit |
| 13 | PASS | simple clic : selectionne sans ouvrir l apercu  [visible=false] |
| 14 | PASS | double clic : ouvre l apercu  [{"present":true,"visible":true,"points":26,"courbes":2,"legendes":2,"lignesLot":1,"aVente":true,"aEntree":true,"puces":4,"focus":"rechecher-inputEl"}] |
| 15 | PASS | deux courbes (sorties + achats) sur 13 mois  [courbes=2 points=26] |
| 16 | PASS | legende des deux couleurs  [legendes=2] |
| 17 | PASS | une seule peremption affichee  [lignes=1] |
| 18 | PASS | reperes : derniere vente et derniere entree  [{"present":true,"visible":true,"points":26,"courbes":2,"legendes":2,"lignesLot":1,"aVente":true,"aEntree":true,"puces":4,"focus":"rechecher-inputEl"}] |
| 19 | PASS | puces classe / TVA / contenance  [puces=4] |
| 20 | PASS | focus rendu au champ produit  [focus=rechecher-inputEl] |
| 21 | PASS | double clic sur la meme ligne : referme l apercu  [visible=false] |
| 22 | PASS | cellule stock : total affiche  [  0   RAY 0   ] |
| 23 | PASS | cellule stock : pastille RAY presente |
| 24 | PASS | cellule stock : info-bulle rayon + reserve |
| 25 | PASS | menu "..." s ouvre  [Historique de la fiche \| Détail sur l'article \| Voir les lots / péremptions \| Modifier la date de péremption \| Déconditionner l'article \| Gérer grossiste] |
| 26 | PASS | menu contient "Detail sur l article"  [Historique de la fiche \| Détail sur l'article \| Voir les lots / péremptions \| Modifier la date de péremption \| Déconditionner l'article \| Gérer grossiste] |
| 27 | PASS | menu contient "Voir les lots / peremptions" |
| 28 | PASS | menu contient "Modifier la date de peremption" |
| 29 | PASS | fiche detail ouverte (article 3000147) |
| 30 | PASS | sections existantes conservees (conso, commandes recues, ventes, grilles)  [{"conso":true,"cmde":true,"ventes":true,"gridConso":true,"gridStat":true,"peremption":true,"qtedetail":true,"ean13":true,"remise":true,"q1":true}] |
| 31 | PASS | champs existants conserves (peremption proche, contenance, EAN13, code remise, Q1)  [{"conso":true,"cmde":true,"ventes":true,"gridConso":true,"gridStat":true,"peremption":true,"qtedetail":true,"ean13":true,"remise":true,"q1":true}] |
| 32 | PASS | courbe des sorties retiree du detail (doublon avec le bandeau) |
| 33 | PASS | boutons de courbe par annee presents  [2024 \| 2025 \| 2026 \| Comparer les 3 dernières années \| Masquer] |
| 34 | PASS | bouton de comparaison present  [2024 \| 2025 \| 2026 \| Comparer les 3 dernières années \| Masquer] |
| 35 | PASS | bouton Masquer present |
| 36 | PASS | clic sur une annee : la courbe s affiche  [{"visible":true,"paths":2,"labels":24}] |
| 37 | PASS | comparaison : plusieurs courbes tracees  [{"visible":true,"courbes":3}] |
| 38 | PASS | bouton Masquer : retour au tableau seul |
| 39 | PASS | fiche detail : aucun defilement horizontal |
| 40 | PASS | aucune erreur JavaScript pendant le parcours |

#### `retours/test-fiche-article-0911.js`

Nature : ecran ; familles : ergonomie ; critique.

Resultat : **PASS**, bilan 21/21 OK, null s, le 2026-12-09 16:05.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Recherche tapée puis changement d'écran avant la fin de la frappe : aucune erreur JavaScript  [] |
| 2 | PASS | Masque orphelin abonné à la liste : la recherche tapée charge la liste sans erreur JavaScript  [] |
| 3 | PASS | Revenu sur la fiche article : la recherche par CIP trouve l'article  [["14126593875061859922"]] |
| 4 | PASS | 1366 x 768 : zone réserve dans PRIX & STOCK, juste sous « Code tableau » (ou sa zone « Ordonnancier »)  [{"dans":true,"ecart":5}] |
| 5 | PASS | 1366 x 768 : libellés « Quantité en réserve », « Contenance CH », « PSCODE »  [["Quantité en réserve","Contenance CH","PSCODE"]] |
| 6 | PASS | 1366 x 768 : une seule largeur de libellé dans les trois blocs  [[130]] |
| 7 | PASS | 1366 x 768 : aucun champ étiré (380 px au plus)  [] |
| 8 | PASS | 1366 x 768 : au moins 8 px entre deux listes déroulantes  [] |
| 9 | PASS | 1366 x 768 : rien ne déborde de son bloc, pas de défilement horizontal  [{"debord":[],"horizontal":false}] |
| 10 | PASS | 1366 x 768 : rapprochement fiche = base (CIP, désignation, prix d'achat, prix de vente, code tableau, PSCODE)  [{"fiche":["0009998","AARLOFLOX OZ 200MG/500MG CPR B/10","1824","2755","",""],"base":["0009998","AARLOFLOX OZ 200MG/500MG CPR B/10","1824","2755","",""]}] |
| 11 | PASS | 1366 x 768 : bilan, « Enregistrer » sans changement laisse la fiche identique en base  [{"avant":"0009998\|AARLOFLOX OZ 200MG/500MG CPR B/10\|1824\|2755\|\|\|AARLOFLOX OZ 200MG/500MG CPR B/10\|14521913258936373344\|51217123167082947316\|1\|0\|0\|\|\|enable","apres":"0009998\|AARLOFLOX OZ 200MG/500MG CPR B/10\|1824\|2755\|\|\|AARLOFLOX OZ 200MG/500MG CPR B/10\|14521913258936373344\|51217123167082947316\|1\|0\|0\|\|\|enable"}] |
| 12 | PASS | 1280 x 720 : zone réserve dans PRIX & STOCK, juste sous « Code tableau » (ou sa zone « Ordonnancier »)  [{"dans":true,"ecart":5}] |
| 13 | PASS | 1280 x 720 : libellés « Quantité en réserve », « Contenance CH », « PSCODE »  [["Quantité en réserve","Contenance CH","PSCODE"]] |
| 14 | PASS | 1280 x 720 : une seule largeur de libellé dans les trois blocs  [[130]] |
| 15 | PASS | 1280 x 720 : aucun champ étiré (380 px au plus)  [] |
| 16 | PASS | 1280 x 720 : au moins 8 px entre deux listes déroulantes  [] |
| 17 | PASS | 1280 x 720 : rien ne déborde de son bloc, pas de défilement horizontal  [{"debord":[],"horizontal":false}] |
| 18 | PASS | 1280 x 720 : rapprochement fiche = base (CIP, désignation, prix d'achat, prix de vente, code tableau, PSCODE)  [{"fiche":["0009998","AARLOFLOX OZ 200MG/500MG CPR B/10","1824","2755","",""],"base":["0009998","AARLOFLOX OZ 200MG/500MG CPR B/10","1824","2755","",""]}] |
| 19 | PASS | 1280 x 720 : bilan, « Enregistrer » sans changement laisse la fiche identique en base  [{"avant":"0009998\|AARLOFLOX OZ 200MG/500MG CPR B/10\|1824\|2755\|\|\|AARLOFLOX OZ 200MG/500MG CPR B/10\|14521913258936373344\|51217123167082947316\|1\|0\|0\|\|\|enable","apres":"0009998\|AARLOFLOX OZ 200MG/500MG CPR B/10\|1824\|2755\|\|\|AARLOFLOX OZ 200MG/500MG CPR B/10\|14521913258936373344\|51217123167082947316\|1\|0\|0\|\|\|enable"}] |
| 20 | PASS | Aucune erreur JavaScript  [] |
| 21 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `stock/test-fiche-article-lot9-2211.js`

Nature : ecran ; familles : ergonomie ; critique.

Resultat : **PASS**, bilan 20/20 OK, null s, le 2026-12-09 16:17.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | 1. Libellés des autorisations en base  [{"P_BTN_CREER_ARTICLE":"Autorisation de création article\|enable","P_BTN_RECALCULER_SEUILS":"Fiche article : recalculer seuils (remplacé par l'autorisation de mise à jour sur fiche article)\|disable","P_BTN_MAJ_SEUIL":"Autorisation de mise à jour sur fiche article\|enable","P_BTN_IMPORT_ARTICLE":"Autorisation d'importation fiche article\|enable"}] |
| 2 | PASS | 1. Le rôle de l'utilisateur d'essai a les trois autorisations au départ  [3] |
| 3 | PASS | 1. Sans les autorisations : les cinq boutons sont masqués  [] |
| 4 | PASS | 1. Sans l'autorisation de mise à jour : le serveur refuse le recalcul  [{"success":false,"message":"Vous n'avez pas le privilège requis pour cette opération"}] |
| 5 | PASS | Bilan droits : le rôle a retrouvé ses attributions |
| 6 | PASS | 1. Avec les autorisations : les cinq boutons sont visibles  [btn_recalc_seuils, btn_maj_seuil, btn_maj_selective, btn_import_menu, btn_add] |
| 7 | PASS | 2. Message de fin du recalcul affiché  [1] |
| 8 | PASS | 2. « OK » relit la liste : même recherche, même page  [http://localhost:18090/prestige/api/v1/produit-search/fiche?_dc=1796833054390&search_value=a&str_TYPE_TRANSACTION=&lg_DCI_ID=&lg_ZONE_GEO_ID=&stock_operator=&stock_value=&lg_CODE_TVA_ID=&page=2&start=20&limit=20] |
| 9 | PASS | 2. Seuils et quantités relus = base, ligne par ligne  [{"attendu":[{"id":"1412624156334045015","seuil":27,"qte":13},{"id":"14127364276210483988","seuil":15,"qte":7}],"ecran":[{"seuil":27,"qte":13},{"seuil":15,"qte":7}]}] |
| 10 | PASS | 3. Aperçu (double clic) 3517301 : « Créé le » = base (date et auteur)  [01/12/2026 12:31 par [nom masque] / attendu 01/12/2026 12:31 par [nom masque]] |
| 11 | PASS | 4. Aperçu 3517301 : 3 repères, chacun sur une ligne, sans texte coupé  [[{"l":"Dernière ventejama","h":15,"lh":18,"deborde":false},{"l":"Dern. entrée01/12/","h":15,"lh":18,"deborde":false},{"l":"Créé le01/12/2026 ","h":15,"lh":18,"deborde":false}]] |
| 12 | PASS | 3. Détail 3517301 : champ « Créé le » = date de création et auteur en base  [{"texte":"01/12/2026 12:31 par [nom masque]","label":"Créé le"} / 01/12/2026 12:31 [nom masque]] |
| 13 | PASS | 3. Aperçu (double clic) 8488082 : « Créé le » = base (date et auteur)  [13/05/2026 16:30 par [nom masque] / attendu 13/05/2026 16:30 par [nom masque]] |
| 14 | PASS | 4. Aperçu 8488082 : 3 repères, chacun sur une ligne, sans texte coupé  [[{"l":"Dernière vente01/1","h":15,"lh":18,"deborde":false},{"l":"Dern. entrée28/11/","h":15,"lh":18,"deborde":false},{"l":"Créé le13/05/2026 ","h":15,"lh":18,"deborde":false}]] |
| 15 | PASS | 3. Détail 8488082 : champ « Créé le » = date de création et auteur en base  [{"texte":"13/05/2026 16:30 par [nom masque]","label":"Créé le"} / 13/05/2026 16:30 [nom masque]] |
| 16 | PASS | 3. Aperçu (double clic) 8002364 : « Créé le » = base (date seule)  [05/04/2026 01:17 / attendu 05/04/2026 01:17] |
| 17 | PASS | 4. Aperçu 8002364 : 3 repères, chacun sur une ligne, sans texte coupé  [[{"l":"Dernière vente20/1","h":15,"lh":18,"deborde":false},{"l":"Dern. entrée13/10/","h":15,"lh":18,"deborde":false},{"l":"Créé le05/04/2026 ","h":15,"lh":18,"deborde":false}]] |
| 18 | PASS | 3. Détail 8002364 : champ « Créé le » = date de création en base  [{"texte":"05/04/2026 01:17","label":"Créé le"} / 05/04/2026 01:17 ] |
| 19 | PASS | Aucune erreur JavaScript  [] |
| 20 | PASS | Bilan : droits du rôle et seuils des articles revenus à leur état d'avant |

#### `stock/test-historique-fiche-0212.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 22/22 OK, null s, le 2026-12-09 16:17.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : deux utilisateurs nommés, une fiche modèle  [[nom masque] / [nom masque] / 14127364276210483988] |
| 2 | PASS | Jeu d'essai : fiche H et 5 lignes de journal (dont une hors produit)  [04/12/2026 10:52\|E2EHIS-J4, 29/11/2026 10:51\|E2EHIS-J3, 24/11/2026 10:53\|E2EHIS-J5, 19/11/2026 10:50\|E2EHIS-J2, 10/10/2026 10:49\|E2EHIS-J1] |
| 3 | PASS | 1. Icône « Historique de la fiche » sur la ligne, visible à 1280×600 sans défilement  [{"x":1215,"y":261.5,"width":18,"height":18}] |
| 4 | PASS | 2. Fenêtre modale (masque sur l'écran), titre = CIP et libellé, ouverte en moins de 15 s  [{"modal":true,"titre":"Historique de la fiche 9266022 E2E HISTORIQUE HOTEL","masque":true,"periode":" → 09/12/2026","boutons":true} ; 140 ms] |
| 5 | PASS | 2. Sélecteur de période unique, et boutons Imprimer, Excel, CSV  [{"modal":true,"titre":"Historique de la fiche 9266022 E2E HISTORIQUE HOTEL","masque":true,"periode":" → 09/12/2026","boutons":true}] |
| 6 | PASS | 2. Tout l'historique : 5 lignes (J1 à J4 et la création), J5 hors produit absente ; rapprochement écran = base  [[["04/12/2026 10:52","Réactivation","inconnu","Activation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["29/11/2026 10:51","Désactivation","[nom masque]","Désactivation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["19/11/2026 10:50","Prix de vente","[nom masque]","Prix de vente de E2E HISTORIQUE HOTEL passé de 1 250 à 1 300","cette fiche"],["10/10/2026 10:49","Modification de la fiche","[nom masque]","Prix de vente : 1 000 → 1 250 ; Libellé : ANCIEN NOM → E2E HISTORIQUE HOTEL","cette fiche"],["10/09/2026 16:17","Création","inconnu","Création de la fiche","cette fiche"]]] |
| 7 | PASS | 2. Rapprochement écran = API, ligne par ligne  [[["04/12/2026 10:52","Réactivation","inconnu","Activation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["29/11/2026 10:51","Désactivation","[nom masque]","Désactivation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["19/11/2026 10:50","Prix de vente","[nom masque]","Prix de vente de E2E HISTORIQUE HOTEL passé de 1 250 à 1 300","cette fiche"],["10/10/2026 10:49","Modification de la fiche","[nom masque]","Prix de vente : 1 000 → 1 250 ; Libellé : ANCIEN NOM → E2E HISTORIQUE HOTEL","cette fiche"],["10/09/2026 16:17","Création","inconnu","Création de la fiche","cette fiche"]]] |
| 8 | PASS | 3. Echap dans le champ période ferme le calendrier, pas la fenêtre |
| 9 | PASS | 3. Période 14/11/2026 → 01/12/2026 : J3 et J2 seulement  [[["29/11/2026 10:51","Désactivation","[nom masque]","Désactivation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["19/11/2026 10:50","Prix de vente","[nom masque]","Prix de vente de E2E HISTORIQUE HOTEL passé de 1 250 à 1 300","cette fiche"]]] |
| 10 | PASS | 3. Un seul jour (10/10/2026) : J1 seul, avec ses deux champs  [[["10/10/2026 10:49","Modification de la fiche","[nom masque]","Prix de vente : 1 000 → 1 250 ; Libellé : ANCIEN NOM → E2E HISTORIQUE HOTEL","cette fiche"]]] |
| 11 | PASS | 3. Période sans trace : grille vide, message « Aucune trace »  [[]] |
| 12 | PASS | 3. Période 30/09/2026 → aujourd'hui : J1 à J4, sans la création (90 jours)  [[["04/12/2026 10:52","Réactivation","inconnu","Activation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["29/11/2026 10:51","Désactivation","[nom masque]","Désactivation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["19/11/2026 10:50","Prix de vente","[nom masque]","Prix de vente de E2E HISTORIQUE HOTEL passé de 1 250 à 1 300","cette fiche"],["10/10/2026 10:49","Modification de la fiche","[nom masque]","Prix de vente : 1 000 → 1 250 ; Libellé : ANCIEN NOM → E2E HISTORIQUE HOTEL","cette fiche"]]] |
| 13 | PASS | 4. Imprimer : PDF de la période choisie, servi en moins de 15 s  [http://localhost:18090/prestige/api/v1/fichearticle/historique/E2EHIS-H/pdf?dtStart=2026-09-30&dtEnd=2026-12-09 ; 90 ms] |
| 14 | PASS | 4. Rapprochement PDF = écran : mêmes lignes dans le même ordre (date, action, auteur), titre, période, nombre de lignes  [04/12/2026 10:52          Réactivation               inconnu                        Activation du produit 9266022 E2E HISTORIQUE HOTEL                            cette fiche \| 29/11/2026 10:51          Désactivation              [nom masque]                      Désactivation du produit 9266022 E2E HISTORIQUE HOTEL                         cette fiche \| 19/11/2026 10:50          Prix de vente              [nom masque]   Prix de vente de E2E HISTORIQUE HOTEL passé de 1 250 à 1 300                  cette fiche \| 10/10/2026 10:49          Modification de la fiche   [nom masque]                      Prix de vente : 1 000 → 1 250 ; Libellé : ANCIEN NOM → E2E HISTORIQUE HOTEL   cette fich] |
| 15 | PASS | 5. Excel : téléchargé par le bouton (historique_fiche_9266022.xlsx), en-têtes Date, Action, Par, Détail, Fiche ; titre et période en tête  [["Historique de la fiche 9266022 E2E HISTORIQUE HOTEL","Du 30/09/2026 au 09/12/2026"] ; 183 ms] |
| 16 | PASS | 5. Rapprochement Excel = écran, cellule par cellule  [[["04/12/2026 10:52","Réactivation","inconnu","Activation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["29/11/2026 10:51","Désactivation","[nom masque]","Désactivation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["19/11/2026 10:50","Prix de vente","[nom masque]","Prix de vente de E2E HISTORIQUE HOTEL passé de 1 250 à 1 300","cette fiche"],["10/10/2026 10:49","Modification de la fiche","[nom masque]","Prix de vente : 1 000 → 1 250 ; Libellé : ANCIEN NOM → E2E HISTORIQUE HOTEL","cette fiche"]]] |
| 17 | PASS | 5. CSV : téléchargé par le bouton (historique_fiche_9266022.csv), UTF-8 avec BOM, séparateur « ; », en-têtes  [[["Historique de la fiche 9266022 E2E HISTORIQUE HOTEL"],["Du 30/09/2026 au 09/12/2026"],["Date","Action","Par","Détail","Fiche"]]] |
| 18 | PASS | 5. Rapprochement CSV = écran = Excel, cellule par cellule  [[["04/12/2026 10:52","Réactivation","inconnu","Activation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["29/11/2026 10:51","Désactivation","[nom masque]","Désactivation du produit 9266022 E2E HISTORIQUE HOTEL","cette fiche"],["19/11/2026 10:50","Prix de vente","[nom masque]","Prix de vente de E2E HISTORIQUE HOTEL passé de 1 250 à 1 300","cette fiche"],["10/10/2026 10:49","Modification de la fiche","[nom masque]","Prix de vente : 1 000 → 1 250 ; Libellé : ANCIEN NOM → E2E HISTORIQUE HOTEL","cette fiche"]]] |
| 19 | PASS | 6. Fenêtre de modification : plus d'onglet « Historique »  [{"grille":false,"onglets":false,"texte":[]}] |
| 20 | PASS | Bilan : aucune écriture au journal pendant le parcours (lecture seule)  [160822 → 160822] |
| 21 | PASS | Aucune erreur JavaScript  [] |
| 22 | PASS | Bilan : données d'essai retirées (fiche, tables liées, journal)  [0/0/0] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| FicheProduitCoherenceTest | PASS | 1/1 |
| HistoriqueFicheCoherenceTest | PASS | 3/3 |

### Stock de la fiche apres chaque type de mouvement (nouvelle officine simulee) : Vert

Risques couverts : Stock final different de stock initial + entrees - sorties, mouvement dans le mauvais sens. Nouvelle officine : articles neufs a stock 0, livraisons par l'ecran, jours d'activite tires au hasard (graine fixe), grand livre attendu compare a la base, aux mouvements, a la fiche et a la caisse.

#### `ui-suivi-mvt-article.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 5/5 assertions OK, null s, le 2026-12-09 16:18.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | ecran suivi mouvement article ouvert |
| 2 | PASS | produit trouve dans la grille principale |
| 3 | PASS | fiche detail chargee (3 journees)  [[{"date":"19/08/2038","init":18,"vente":7,"decon":0,"stock":11},{"date":"20/08/2038","init":11,"vente":12,"decon":100,"stock":99},{"date":"21/08/2038","init":99] |
| 4 | PASS | 20/08 affiche Stock=99 (204 en base neutralise)  [{"date":"20/08/2038","init":11,"vente":12,"decon":100,"stock":99}] |
| 5 | PASS | 21/08 chaine coherente (init=99, stock=92)  [{"date":"21/08/2038","init":99,"vente":7,"decon":0,"stock":92}] |

#### `validateur/test-nouvelle-officine.js`

Nature : ecran ; familles : bilan, rapprochement, coherence ; critique.

Resultat : **PASS**, bilan 74/74 OK, null s, le 2026-12-09 16:21.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Precondition : 12 articles modeles simples d'un meme grossiste  [12 modeles, grossiste 51217123167082947316] |
| 2 | PASS | Ouverture : 12 articles neufs a stock 0, avec leur fournisseur, sans aucun mouvement  [a stock 0 12, fournisseurs 12, mouvements 0 ; 9803707=6400 F 9868910=900 F 9810491=500 F 9854714=3800 F 9815666=6200 F 9867356=7800 F 9842752=4900 F 9867494=2500 F 9866472=2200 F 9821899=4400 F 9805524=6100 F 9884720=2100 F] |
| 3 | PASS | Livraison 1 entree en stock par l'ecran (BL de 12 lignes, 320 boites)  [statut is_Closed] |
| 4 | PASS | Jour 1, vente a l'ecran 1 (1 x 9868910) : close, montant = 900 F  [statut is_Closed, prix 900, cloture {"msg":"Opération effectuée avec success","ref":"4ebcd974-bd7c-4440-a88d-9a2ddb08a70d","success":true,"copy":false,"net"] |
| 5 | PASS | Jour 2, vente a l'ecran 2 (3 x 9821899, 2 x 9842752) : close, montant = 23000 F  [statut is_Closed, prix 23000, cloture {"msg":"Opération effectuée avec success","ref":"1f31a489-f4e7-4f08-93ed-2625837c043f","success":true,"copy":false,"net"] |
| 6 | PASS | Jour 3, vente a l'ecran 3 (3 x 9868910, 3 x 9884720) : close, montant = 9000 F  [statut is_Closed, prix 9000, cloture {"msg":"Opération effectuée avec success","ref":"8c999019-aa1b-4c31-9bb4-f7e963fcd43d","success":true,"copy":false,"net"] |
| 7 | PASS | Livraison 2 entree en stock par l'ecran (BL de 12 lignes, 296 boites)  [statut is_Closed] |
| 8 | PASS | Jour 4, vente a l'ecran 4 (3 x 9866472, 3 x 9805524, 2 x 9854714) : close, montant = 32500 F  [statut is_Closed, prix 32500, cloture {"msg":"Opération effectuée avec success","ref":"f1ba71cc-4143-44d4-a6ec-0488774c2c10","success":true,"copy":false,"net"] |
| 9 | PASS | Ajustement positif de 3 sur 9805524 accepte  [{"emplacement":"OFFICINE","msg":"L'opération effectuée avec success","emplacementId":"1","zone":"RAYON","success":true,"http":200}] |
| 10 | PASS | Ajustement negatif de 1 sur 9884720 accepte  [{"emplacement":"OFFICINE","msg":"L'opération effectuée avec success","emplacementId":"1","zone":"RAYON","success":true,"http":200}] |
| 11 | PASS | Retour fournisseur de 2 boite(s) de 9866472 valide  [{"msg":"Opération effectuée avec success","success":true,"http":200}] |
| 12 | PASS | Stock de 9803707 en base = grand livre (39)  [base 39] |
| 13 | PASS | Mouvements de 9803707 : nombre et quantite par type = grand livre  [attendu 01:2x48 02:5x9 ; base 01:2x48 02:5x9] |
| 14 | PASS | Chaine des mouvements de 9803707 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>16 16>14 14>46 46>44 44>42 42>40 40>39] |
| 15 | PASS | Stock de 9868910 en base = grand livre (34)  [base 34] |
| 16 | PASS | Mouvements de 9868910 : nombre et quantite par type = grand livre  [attendu 01:2x53 02:10x19 ; base 01:2x53 02:10x19] |
| 17 | PASS | Chaine des mouvements de 9868910 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>34 34>33 33>32 32>31 31>29 29>26 26>23 23>20 20>39 39>37 37>36 36>34] |
| 18 | PASS | Stock de 9810491 en base = grand livre (44)  [base 44] |
| 19 | PASS | Mouvements de 9810491 : nombre et quantite par type = grand livre  [attendu 01:2x55 02:6x15 03:2x4 ; base 01:2x55 02:6x15 03:2x4] |
| 20 | PASS | Chaine des mouvements de 9810491 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>39 39>36 36>33 33>36 36>35 35>36 36>52 52>49 49>46 46>44] |
| 21 | PASS | Stock de 9854714 en base = grand livre (32)  [base 32] |
| 22 | PASS | Mouvements de 9854714 : nombre et quantite par type = grand livre  [attendu 01:2x42 02:4x10 ; base 01:2x42 02:4x10] |
| 23 | PASS | Chaine des mouvements de 9854714 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>21 21>18 18>15 15>36 36>34 34>32] |
| 24 | PASS | Stock de 9815666 en base = grand livre (64)  [base 64] |
| 25 | PASS | Mouvements de 9815666 : nombre et quantite par type = grand livre  [attendu 01:2x69 02:4x7 03:1x2 ; base 01:2x69 02:4x7 03:1x2] |
| 26 | PASS | Chaine des mouvements de 9815666 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>33 33>31 31>30 30>66 66>65 65>62 62>64] |
| 27 | PASS | Stock de 9867356 en base = grand livre (21)  [base 21] |
| 28 | PASS | Mouvements de 9867356 : nombre et quantite par type = grand livre  [attendu 01:2x31 02:7x13 03:1x3 ; base 01:2x31 02:7x13 03:1x3] |
| 29 | PASS | Chaine des mouvements de 9867356 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>15 15>13 13>10 10>13 13>11 11>10 10>26 26>25 25>24 24>21] |
| 30 | PASS | Stock de 9842752 en base = grand livre (44)  [base 44] |
| 31 | PASS | Mouvements de 9842752 : nombre et quantite par type = grand livre  [attendu 01:2x52 02:6x11 03:1x3 ; base 01:2x52 02:6x11 03:1x3] |
| 32 | PASS | Chaine des mouvements de 9842752 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>27 27>26 26>23 23>21 21>20 20>17 17>42 42>41 41>44] |
| 33 | PASS | Stock de 9867494 en base = grand livre (55)  [base 55] |
| 34 | PASS | Mouvements de 9867494 : nombre et quantite par type = grand livre  [attendu 01:2x69 02:7x14 ; base 01:2x69 02:7x14] |
| 35 | PASS | Chaine des mouvements de 9867494 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>37 37>34 34>33 33>32 32>30 30>62 62>61 61>58 58>55] |
| 36 | PASS | Stock de 9866472 en base = grand livre (35)  [base 35] |
| 37 | PASS | Mouvements de 9866472 : nombre et quantite par type = grand livre  [attendu 01:2x54 02:8x19 03:1x2 09:1x2 ; base 01:2x54 02:8x19 03:1x2 09:1x2] |
| 38 | PASS | Chaine des mouvements de 9866472 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>30 30>28 28>27 27>25 25>22 22>46 46>43 43>40 40>42 42>39 39>37 37>35] |
| 39 | PASS | Stock de 9821899 en base = grand livre (43)  [base 43] |
| 40 | PASS | Mouvements de 9821899 : nombre et quantite par type = grand livre  [attendu 01:2x49 02:4x9 03:1x3 ; base 01:2x49 02:4x9 03:1x3] |
| 41 | PASS | Chaine des mouvements de 9821899 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>30 30>27 27>25 25>22 22>21 21>40 40>43] |
| 42 | PASS | Stock de 9805524 en base = grand livre (27)  [base 27] |
| 43 | PASS | Mouvements de 9805524 : nombre et quantite par type = grand livre  [attendu 01:2x36 02:8x16 03:2x4 08:1x3 ; base 01:2x36 02:8x16 03:2x4 08:1x3] |
| 44 | PASS | Chaine des mouvements de 9805524 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>15 15>14 14>11 11>10 10>7 7>8 8>7 7>28 28>25 25>24 24>27 27>24 24>27] |
| 45 | PASS | Stock de 9884720 en base = grand livre (42)  [base 42] |
| 46 | PASS | Mouvements de 9884720 : nombre et quantite par type = grand livre  [attendu 01:2x58 02:8x17 03:1x2 07:1x1 ; base 01:2x58 02:8x17 03:1x2 07:1x1] |
| 47 | PASS | Chaine des mouvements de 9884720 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>23 23>22 22>20 20>22 22>19 19>16 16>51 51>50 50>48 48>46 46>43 43>42] |
| 48 | PASS | Sens des mouvements (donnees neuves) : La periode contient des mouvements de stock a juger  [01=24 02=77 03=10 07=1 08=1 09=1] |
| 49 | PASS | Sens des mouvements (donnees neuves) : Tous les sens joues par le test sont en base (01, 02, 03, 07, 08, 09)  [01=24 02=77 03=10 07=1 08=1 09=1] |
| 50 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 01 : fin = debut + \|quantite\| sur 24 mouvement(s)  [24 conformes] |
| 51 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 03 : fin = debut + \|quantite\| sur 10 mouvement(s)  [10 conformes] |
| 52 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 08 : fin = debut + \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 53 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 02 : fin = debut - \|quantite\| sur 77 mouvement(s)  [77 conformes] |
| 54 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 07 : fin = debut - \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 55 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 09 : fin = debut - \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 56 | PASS | Sens des mouvements (donnees neuves) : Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (114 mouvements)  [aucune rupture] |
| 57 | PASS | Sens des mouvements (donnees neuves) : Ventes closes (40) : une et une seule transaction de caisse chacune  [0 en ecart ] |
| 58 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : montant de la transaction de caisse = prix de la vente  [0 en ecart ] |
| 59 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : prix de la vente = somme de ses lignes  [0 en ecart ] |
| 60 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : chaque ligne vendue a son mouvement de stock (vente) de la meme quantite  [0 en ecart ] |
| 61 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : somme des reglements = montant paye de la transaction de caisse  [0 en ecart ] |
| 62 | PASS | Sens des mouvements (donnees neuves) : Aucun stock negatif parmi les produits mouvementes  [0 ] |
| 63 | PASS | Fiche article a l'ecran, 9803707 : stock affiche = grand livre (39)  [stock de la ligne 39 ; ligne «  9803707 ZZNO085180 ARTICLE 01 6.400 4.480 0 39RAY 39 0 0 COMPRIMES  »] |
| 64 | PASS | Fiche article a l'ecran, 9842752 : stock affiche = grand livre (44)  [stock de la ligne 44 ; ligne «  9842752 ZZNO085180 ARTICLE 07 (C) 4.900 3.430 0 44RAY 44 1 1 SIROPS ANTIANEMIQUES  »] |
| 65 | PASS | Fiche article a l'ecran, 9884720 : stock affiche = grand livre (42)  [stock de la ligne 42 ; ligne «  9884720 ZZNO085180 ARTICLE 12 (B) 2.100 1.470 0 42RAY 42 5 3 SOLUTIONS EXTERNES  »] |
| 66 | PASS | Caisse : chaque vente (35) a une seule transaction, de son montant  [total 469900 F] |
| 67 | PASS | Vendeur 11106152657364136890 : ses 13 ventes au comptant portent son nom  [13 / 13] |
| 68 | PASS | Vendeur 11106142474297439593 : ses 9 ventes au comptant portent son nom  [9 / 9] |
| 69 | PASS | Vendeur 11106159557277026375 : ses 7 ventes au comptant portent son nom  [7 / 7] |
| 70 | PASS | Ventes assurance (7) : part du tiers payant = 70 % de la base, part client = reste  [18600=13020+5580 4900=3430+1470 23100=16170+6930 4300=3010+1290 14000=9800+4200 13800=9660+4140 7600=5320+2280] |
| 71 | PASS | Activite simulee  [40 ventes (4 a l'ecran, 7 assurance), 5 annulees, 2 livraisons, en 132 s] |
| 72 | PASS | Aucune erreur JavaScript  [] |
| 73 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |
| 74 | PASS | Nouvelle officine retiree (articles, livraisons, lots, mouvements, retours, perimes, ajustements) |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| ArticleMvtSqlTest | PASS | 12/12 |
| EspaceProduitStockTest | PASS | 3/3 |
| EvolutionStockMoisTest | PASS | 3/3 |
| DepotStockSqlTest | PASS | 21/21 |

### Suivi du stock des kits : Vert

Risques couverts : Stock disponible d'un kit faux, kit vendu sans stock de composant.

#### `validateur/test-stock-kit.js`

Nature : ecran ; familles : bilan, rapprochement ; critique.

Resultat : **PASS**, bilan 19/19 OK, null s, le 2026-12-09 16:22.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préparation : kit P0 × 2 + P1 × 3 créé, stocks 17 et 20  [{"msg":"Kit créé.","success":true,"id":116,"http":200} 17/20] |
| 2 | PASS | K1. Menu « Kits » : « Disponibles » de la liste et de la fiche = calcul min(stock / quantité) = 6  [{"disponible":6,"vendus":0,"donnee":6,"noeud":"gridview-1315-record-116"} ; fiche « ZZKS-83010, version 1 : Actif. Créée le 09/12/2026 16:21 par [nom masque]. Disponibles : 6, vendus : 0 » ; stocks 17/20] |
| 3 | PASS | K1. Menu « Kits » : « Vendus » = 0  [0] |
| 4 | PASS | K2. Code du kit tapé deux fois : deux lignes, QD 4 (P0) et 6 (P1)  [["377572:6","291583:4"]] |
| 5 | PASS | K3. Clôture au comptant à l'écran acceptée  [{"msg":"Opération effectuée avec success","ref":"9694ea71-c776-400f-ab0d-91862481e010","success":true,"copy":false,"net":20950}] |
| 6 | PASS | K4. BILAN stock : P0 17 → 13 (−2 × 2), P1 20 → 14 (−3 × 2)  [13/14] |
| 7 | PASS | K5. Mouvements : une vente (02) par composant, quantité et avant / après justes  [141243497728291583/02/4/17/13 ; 1412631718218377572/02/6/20/14 \|\| attendu 141243497728291583/02/4/17/13 ; 1412631718218377572/02/6/20/14] |
| 8 | PASS | K6. Rien d'autre sur ces produits (2 mouvements en tout)  [2] |
| 9 | PASS | K7. kit_vente : VENDU × 2  [2/VENDU] |
| 10 | PASS | K8. Menu « Kits » : « Disponibles » de la liste et de la fiche = calcul min(stock / quantité) = 4  [{"disponible":4,"vendus":2,"donnee":4,"noeud":"gridview-1720-record-116"} ; fiche « ZZKS-83010, version 1 : Actif. Créée le 09/12/2026 16:21 par [nom masque]. Disponibles : 4, vendus : 2 » ; stocks 13/14] |
| 11 | PASS | K8. Menu « Kits » : « Vendus » = 2  [2] |
| 12 | PASS | K9. Annulation par « Ventes terminées » : vente annulée, une vente d'annulation  [200 d937a840-8f14-40a9-b85c-4135ba83d60a] |
| 13 | PASS | K10. BILAN annulation : tout est rendu (P0 17, P1 20)  [17/20] |
| 14 | PASS | K11. Mouvements : une annulation (03) par composant (P0 13 → 17, P1 14 → 20), rien d'autre  [141243497728291583/03/-4/13/17 ; 1412631718218377572/03/-6/14/20 ; total 2] |
| 15 | PASS | K12. kit_vente : ANNULE  [2/ANNULE] |
| 16 | PASS | K13. Menu « Kits » : « Disponibles » de la liste et de la fiche = calcul min(stock / quantité) = 6  [{"disponible":6,"vendus":0,"donnee":6,"noeud":"gridview-1966-record-116"} ; fiche « ZZKS-83010, version 1 : Actif. Créée le 09/12/2026 16:21 par [nom masque]. Disponibles : 6, vendus : 0 » ; stocks 17/20] |
| 17 | PASS | K13. Menu « Kits » : « Vendus » = 0  [0] |
| 18 | PASS | Aucune erreur JavaScript  [] |
| 19 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| KitReglesCoherenceTest | PASS | 7/7 |

### Suivi des peremptions et des lots : Vert

Risques couverts : Quantite restante d'un lot fausse, lot perime non signale.

#### `audits/test-fiche-article-qte-restante-lot.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 4/4 OK, null s, le 2026-12-09 16:22.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Fenêtre des lots : colonnes « Quantité saisie » puis « Quantité restante lot »  [Date péremption \| Quantité saisie \| Quantité restante lot \| N° Lot \| Statut \| Modifier \| Supprimer] |
| 2 | PASS | Ligne du lot d'essai : Quantité saisie 10, Quantité restante lot 4  [18/01/2027 \| 10 \| 4 \| ZZAUDIT-LOT-FA \| Périme dans 1 mois 9 jour(s) \|  \| ] |
| 3 | PASS | Aucune erreur JavaScript  [] |
| 4 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |

#### `points-28-10/test-perimes-quantites.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 9/9 OK, null s, le 2026-12-09 16:22.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : des lots dans la liste  [107] |
| 2 | PASS | API : quantiteRestante = stock restant du lot, quantiteLot = quantité saisie  [ absentes 0] |
| 3 | PASS | Écran : colonne « Quantité saisie », plus de « Qunatité »  [Numéro lot, Code CIP, Libellé, Famille, Emplacement, Grossiste, Quantité saisie, Quantité restante, Valeur.Achat, Valeur.Vente, Date.Péremption, Statut] |
| 4 | PASS | Écran : colonne « Quantité restante » juste après  [Numéro lot, Code CIP, Libellé, Famille, Emplacement, Grossiste, Quantité saisie, Quantité restante, Valeur.Achat, Valeur.Vente, Date.Péremption, Statut] |
| 5 | PASS | Écran : la première ligne montre les deux quantités  [{"cols":["Numéro lot","Code CIP","Libellé","Famille","Emplacement","Grossiste","Quantité saisie","Quantité restante","Valeur.Achat","Valeur.Vente","Date.Péremption","Statut"],"saisie":"2","restante":"1","attendues":[2,1]}] |
| 6 | PASS | Export CSV : colonnes « Quantité saisie » puis « Quantité restante »  [Numéro lot\|Code CIP\|Libellé\|Famille\|Emplacement\|Grossiste\|Quantité saisie\|Quantité restante\|Valeur achat\|Valeur vente\|Date péremption\|Statut] |
| 7 | PASS | Export CSV : la quantité restante du lot  [LWO34;8491210;OPHTACURE COLL F/5ML;SPECIALITES PUBLIQUES;COLLYRES - GOUTTES AURICULO NASALES;LABOREX-CI YOP;2;1;5016;7580;01/04/2026;Périmé il y a 8 mois 8 jour(s)] |
| 8 | PASS | Export Excel : fichier produit  [{"s":200,"n":32256}] |
| 9 | PASS | Aucune erreur JavaScript  [] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| PeremptionProcheCoherenceTest | PASS | 2/2 |
| PeremptionProduitsCoherenceTest | PASS | 2/2 |
| PeremptionSaisieCoherenceTest | PASS | 5/5 |
| TraceLotCoherenceTest | PASS | 4/4 |

### Saisie et modification de la fiche article : Vert

Risques couverts : Doublon d'article cree, modification sans trace, creation rapide incomplete.

#### `retours/test-article-semblable-0212.js`

Nature : ecran ; familles : rude ; critique.

Resultat : **PASS**, bilan 20/20 OK, null s, le 2026-12-09 16:24.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préparation : aucun article du jeu d'essai ; CIP du test libres (ni égaux ni semblables à un article)  [ 123654] |
| 2 | PASS | 1. Article R sans semblable : pas de bandeau, un seul clic, créé (CIP, nom, actif)  [{"bandeau":"","bouton":"Enregistrer","surgie":false,"bandeauDansFenetre":true} / 0123654\|ZZE2E SEMBL 1368097 500MG CPR\|enable / 0123654\|ZZE2E SEMBL 1368097 500MG CPR\|enable / {"ref":"16129162258538201491","success":"1","errors_code":"1","errors":"Operation effectuée avec succes"}] |
| 3 | PASS | 1. Délai : clic « Enregistrer » → fenêtre fermée ≤ 8000 ms (mesuré 471 ms)  [471] |
| 4 | PASS | 2. Nom semblable : bandeau dans la fenêtre, avec le CIP et le nom de R lus en base, « nom semblable »  [{"bandeau":"Un article actif ressemble à celui-ci : • 0123654 ZZE2E SEMBL 1368097 500MG CPR (nom semblable) Vérifiez qu'il ne s'agit pas du même article. « Enregistrer » demandera confirmation.","bouton":"Enregistrer","surgie":false,"bandeauDansFenetre":true} / 0123654 ZZE2E SEMBL 1368097 500MG CPR] |
| 5 | PASS | 2. « Enregistrer » → « Créer quand même ? » : aucun envoi, pas de fenêtre surgissante, rien de créé  [{"bandeau":"Un article actif ressemble à celui-ci : • 0123654 ZZE2E SEMBL 1368097 500MG CPR (nom semblable) Vérifiez qu'il ne s'agit pas du même article. « Enregistrer » demandera confirmation.","bouton":"Créer quand même ?","surgie":false,"bandeauDansFenetre":true}] |
| 6 | PASS | 2. Le nom change : la question et le bandeau s'effacent, le bouton redevient « Enregistrer »  [{"bandeau":"","bouton":"Enregistrer","surgie":false,"bandeauDansFenetre":true}] |
| 7 | PASS | 2. Question reposée, puis « Retour » : rien de créé  [{"bandeau":"Un article actif ressemble à celui-ci : • 0123654 ZZE2E SEMBL 1368097 500MG CPR (nom semblable) Vérifiez qu'il ne s'agit pas du même article. « Enregistrer » demandera confirmation.","bouton":"Créer quand même ?","surgie":false,"bandeauDansFenetre":true}] |
| 8 | PASS | 3. Clic aussitôt après la frappe : la question est quand même posée, rien d'envoyé  [{"bandeau":"Un article actif ressemble à celui-ci : • 0123654 ZZE2E SEMBL 1368097 500MG CPR (nom semblable) Vérifiez qu'il ne s'agit pas du même article. « Enregistrer » demandera confirmation.","bouton":"Créer quand même ?","surgie":false,"bandeauDansFenetre":true}] |
| 9 | PASS | 4. CIP 123654 (R = 0123654) : bandeau « CIP semblable » avec R  [{"bandeau":"Un article actif ressemble à celui-ci : • 0123654 ZZE2E SEMBL 1368097 500MG CPR (CIP semblable) Vérifiez qu'il ne s'agit pas du même article. « Enregistrer » demandera confirmation.","bouton":"Enregistrer","surgie":false,"bandeauDansFenetre":true}] |
| 10 | PASS | 4. « Créer quand même ? » puis second clic : article C créé (CIP avec sa clé 1236549, nom), fenêtre fermée  [{"bandeau":"Un article actif ressemble à celui-ci : • 0123654 ZZE2E SEMBL 1368097 500MG CPR (CIP semblable) Vérifiez qu'il ne s'agit pas du même article. « Enregistrer » demandera confirmation.","bouton":"Créer quand même ?","surgie":false,"bandeauDansFenetre":true} / 1236549\|ZZE2E AUTRE 1368097\|enable / {"ref":"16129162331420426679","success":"1","errors_code":"1","errors":"Operation effectuée avec succes"}] |
| 11 | PASS | 5. Recherche des semblables : 15 requêtes, la plus lente ≤ 300 ms (mesuré 6 ms)  [[5,5,6,3,4,4,4,4,4,4,4,4,5,5,5]] |
| 12 | PASS | 7. Création rapide (commande, « Créer un produit ») : bandeau avec R (CIP et nom lus en base, « nom semblable ») ; fenêtre agrandie, champs et boutons visibles  [{"bandeau":"Un article actif ressemble à celui-ci : • 0123654 ZZE2E SEMBL 1368097 500MG CPR (nom semblable) Vérifiez qu'il ne s'agit pas du même article. « Enregistrer » demandera confirmation.","bouton":"Enregistrer","surgie":false,"boutonDansFenetre":true,"prixVisible":true,"id":"button-1695-btnEl"}] |
| 13 | PASS | 7. « Enregistrer » → « Créer quand même ? » : aucun envoi, pas de fenêtre surgissante, rien de créé  [{"bandeau":"Un article actif ressemble à celui-ci : • 0123654 ZZE2E SEMBL 1368097 500MG CPR (nom semblable) Vérifiez qu'il ne s'agit pas du même article. « Enregistrer » demandera confirmation.","bouton":"Créer quand même ?","surgie":false,"boutonDansFenetre":true,"prixVisible":true,"id":"button-1695-btnEl"}] |
| 14 | PASS | 7. Second clic : article créé (CIP 7123654, nom, PAF 1000, prix 1500), un seul envoi, fenêtre fermée  [7123654\|ZZE2E-SEMBL 1368097 500 MG CPR\|enable\|1000\|1500 / {"ref":"16129162341782915561","success":"1","errors_code":"1","errors":"Operation effectuée avec succes"}] |
| 15 | PASS | 7. Aucune commande créée par l’ouverture de l’écran de commande |
| 16 | PASS | Bilan : seuls R, C et D existent ; aucun article B  [0123654\|ZZE2E SEMBL 1368097 500MG CPR\|enable ; 1236549\|ZZE2E AUTRE 1368097\|enable ; 7123654\|ZZE2E-SEMBL 1368097 500 MG CPR\|enable] |
| 17 | PASS | 6. Dans la page, du clic au départ de l'enregistrement : médiane 10 ms ≤ 100 ms (aucune requête ajoutée)  [10, 14, 10] |
| 18 | PASS | 6. Trois créations sans semblable : un seul clic chacune, médiane 197 ms ≤ 8000 ms  [159, 241, 197] |
| 19 | PASS | Aucune erreur JavaScript  [] |
| 20 | PASS | Jeu d'essai retiré  [] |

#### `stock/test-traces-fiche-2311.js`

Nature : ecran ; familles : bilan ; critique.

Resultat : **PASS**, bilan 27/27 OK, null s, le 2026-12-09 16:24.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : deux utilisateurs, une fiche modèle complète  [[nom masque] / [nom masque] / 14123363558159694190 / 3760] |
| 2 | PASS | Jeu d'essai : 3 fiches (supprimée, désactivée, active), 3 lignes de journal |
| 3 | PASS | 1. CIP d'une fiche supprimée saisi : bandeau avec CIP, nom, « supprimée le 09/12/2026 par [nom masque] »  [["Une fiche supprimée a déjà ce CIP : 9789612 E2E TRACES ALPHA (supprimée le 09/12/2026 par [nom masque])Son historique (ventes, prix, lots) reste sur cette fiche : réactivez-la plutôt que d'en créer une nouvelle."]] |
| 4 | PASS | 1. EAN d'une fiche désactivée saisi en plus : seconde ligne (EAN, désactivée, autre auteur)  [["Une fiche désactivée a déjà ce EAN : 9615023 E2E TRACES BRAVO (désactivée le 09/12/2026 par [nom masque])Son historique (ventes, prix, lots) reste sur cette fiche : réactivez-la plutôt que d'en créer une nouvelle.","Une fiche supprimée a déjà ce CIP : 9789612 E2E TRACES ALPHA (supprimée le 09/12/2026 par [nom masque])Son historique (ventes, prix, lots) reste sur cette fiche : réactivez-la plutôt que d'en créer une nouvelle."]] |
| 5 | PASS | 1. Ergonomie : boutons « Réactiver » dans la fenêtre, sans chevaucher le texte  [[{"dedans":true,"chevauche":false,"haut":24},{"dedans":true,"chevauche":false,"haut":24}]] |
| 6 | PASS | 1. CIP et EAN sans fiche inactive : bandeau masqué  [[]] |
| 7 | PASS | 1. « Réactiver » : premier clic = confirmation dans le bouton, rien d'écrit  [true / delete] |
| 8 | PASS | 1. Second clic : fiche A active (fiche et stock), une seule fiche à ce CIP (aucune créée), fenêtre fermée  [[true,["enable","1","enable"]]] |
| 9 | PASS | 1. Bilan : une seule ligne de réactivation au journal, au nom du compte e2e  [[["90000000000000000001","6"]]] |
| 10 | PASS | 1. Fiche réactivée affichée dans la liste (recherche sur son CIP) |
| 11 | PASS | 2. Une seule ligne de journal pour l'enregistrement, au nom du compte e2e  [[["90000000000000000001","Libellé : avant E2E TRACES CHARLIE → après E2E TRACES CHARLIE MODIF¶Désignation : avant E2E TRACES CHARLIE → après E2E TRACES CHARLIE MODIF¶Prix de vente : avant 3 760 → après 4 010¶Prix TIPS : avant 0 → après 4 010¶Seuil de réapprovisionnement : avant 0 → après 1","Modification de la fiche 9555084 E2E TRACES CHARLIE MODIF par [nom masque] : libellé, désignation, prix de vente, prix tips, seuil de réapprovisionnement"]]] |
| 12 | PASS | 2. Détail : libellé, désignation, prix de vente et seuil, avant → après  [["Libellé : avant E2E TRACES CHARLIE → après E2E TRACES CHARLIE MODIF","Désignation : avant E2E TRACES CHARLIE → après E2E TRACES CHARLIE MODIF","Prix de vente : avant 3 760 → après 4 010","Prix TIPS : avant 0 → après 4 010","Seuil de réapprovisionnement : avant 0 → après 1"]] |
| 13 | PASS | 2. Détail : aucun autre champ (le formulaire ne réécrit pas la fiche en silence)  [[]] |
| 14 | PASS | 2. Description lisible : CIP, nouveau nom, auteur, champs  [Modification de la fiche 9555084 E2E TRACES CHARLIE MODIF par [nom masque] : libellé, désignation, prix de vente, prix tips, seuil de réapprovisionnement] |
| 15 | PASS | 2. Base : nom, prix et seuil enregistrés |
| 16 | PASS | 2. Enregistrer sans rien changer : aucune ligne de plus  [1] |
| 17 | PASS | 2 bis. Fiche au « Tableau » vide en base : enregistrement accepté, fenêtre fermée  [{"ref":"E2ETRC-D","success":"1","errors_code":"1","errors":"Operation effectuée avec succes"}] |
| 18 | PASS | 3. Fiche en modification : plus d'onglet « Historique » (bouton de la ligne à la place) |
| 19 | PASS | 3. Bouton « Historique de la fiche » sur la ligne |
| 20 | PASS | 3. Rapprochement écran = base : la modification, son auteur et ses champs  [{"le":"09/12/2026 16:24","lignesDate":1,"action":"Modification de la fiche","auteur":"[nom masque]","champs":["Libellé : E2E TRACES CHARLIE → E2E TRACES CHARLIE MODIF","Désignation : E2E TRACES CHARLIE → E2E TRACES CHARLIE MODIF","Prix de vente : 3 760 → 4 010","Prix TIPS : 0 → 4 010","Seuil de réapprovisionnement : 0 → 1"],"quoi":"Libellé : E2E TRACES CHARLIE → E2E TRACES CHARLIE MODIFDésignation : E2E TRACES CHARLIE → E2E TRACES CHARLIE MODIFPrix de vente : 3 760 → 4 010Prix TIPS : 0 → 4 010Seuil de réapprovisionnement : 0 → 1","fiche":"cette fiche"}] |
| 21 | PASS | 3. Rapprochement écran = API : mêmes lignes, même ordre  [["Modification de la fiche","Création","Suppression"] / ["Modification de la fiche","Création","Suppression"]] |
| 22 | PASS | 3. Suppression de la fiche précédente au même CIP : signalée, avec son auteur  [{"le":"09/11/2026 16:24","lignesDate":1,"action":"Suppression","auteur":"[nom masque]","champs":[],"quoi":"Suppression du produit 9555084 ANCIENNE FICHE stock = 0, par [nom masque]","fiche":"fiche précédente (même CIP)"}] |
| 23 | PASS | 3. Création de la fiche présente, à sa date  [["Modification de la fiche 09/12/2026 16:24","Création 08/12/2026 16:24","Suppression 09/11/2026 16:24"]] |
| 24 | PASS | 3. Ergonomie : la date de chaque ligne tient sur une ligne  [[1,1,1]] |
| 25 | PASS | 3. Ordre : de la plus récente à la plus ancienne  [["Modification de la fiche","Création","Suppression"]] |
| 26 | PASS | Aucune erreur JavaScript  [] |
| 27 | PASS | Bilan : données d'essai retirées (fiches, tables liées, journal, notifications)  [0/0/0/0] |

#### `stock/test-traces-lot-2311.js`

Nature : ecran ; familles : bilan ; critique.

Resultat : **PASS**, bilan 31/31 PASS, null s, le 2026-12-09 16:25.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Jeu d'essai : compte e2e nommé, fiche modèle, deux grossistes distincts  [[nom masque] / 14123363558159694190 / LABOREX-CI YOP / ACO PHARMA] |
| 2 | PASS | Jeu d'essai : 4 fiches aux valeurs variées, journal vide  [51217123167082947316,51217123167082947316,14322102249433581267,51217123167082947316 \| 10,NULL,20,3 \| 0,1,0,0 \| 1,0,1,1] |
| 3 | PASS | 1. « Mise à jour des articles » : la recherche rend les 4 fiches  [4] |
| 4 | PASS | 1. Appliqué aux 4 fiches, grossiste ACO PHARMA en base  [ACO PHARMA {"fichesCreees":3,"success":true,"echecs":0,"count":4,"traces":3,"details":0,"fichesReactivees":0}] |
| 5 | PASS | 1 : une ligne par fiche changée (E2ELOT-1,E2ELOT-2,E2ELOT-4), aucune pour la fiche déjà à la valeur  [E2ELOT-1,E2ELOT-2,E2ELOT-4] |
| 6 | PASS | 1 : chaque ligne au nom du compte e2e, type « Modification de fiche article »  [[["90000000000000000001","e2e","49"],["90000000000000000001","e2e","49"],["90000000000000000001","e2e","49"]]] |
| 7 | PASS | 1 : description (CIP, nom, auteur, champs) et détail avant → après exacts  [] |
| 8 | PASS | 1 : bilan, rien d'autre au journal  [3 ligne(s), dont 0 globale(s)] |
| 9 | PASS | 2. « MAJ seuil » : la recherche rend les 4 fiches  [4] |
| 10 | PASS | 2. Appliqué aux 4 fiches, Q1 = 7 et Q2 = 20 en base  [{"success":true,"traces":3,"count":4}] |
| 11 | PASS | 2 : une ligne par fiche changée (E2ELOT-1,E2ELOT-2,E2ELOT-4), aucune pour la fiche déjà à la valeur  [E2ELOT-1,E2ELOT-2,E2ELOT-4] |
| 12 | PASS | 2 : chaque ligne au nom du compte e2e, type « Modification de fiche article »  [[["90000000000000000001","e2e","49"],["90000000000000000001","e2e","49"],["90000000000000000001","e2e","49"]]] |
| 13 | PASS | 2 : description (CIP, nom, auteur, champs) et détail avant → après exacts  [] |
| 14 | PASS | 2 : bilan, rien d'autre au journal  [3 ligne(s), dont 0 globale(s)] |
| 15 | PASS | 3. Ordonnancier : la recherche rend les 4 fiches  [4] |
| 16 | PASS | 3. Deux clics : le lot est appliqué, les 4 fiches sensibles en base  [{"success":true,"nombre":4}] |
| 17 | PASS | 3 : une ligne par fiche changée (E2ELOT-1,E2ELOT-3,E2ELOT-4), aucune pour la fiche déjà à la valeur  [E2ELOT-1,E2ELOT-3,E2ELOT-4] |
| 18 | PASS | 3 : chaque ligne au nom du compte e2e, type « Modification de fiche article »  [[["90000000000000000001","e2e","49"],["90000000000000000001","e2e","49"],["90000000000000000001","e2e","49"]]] |
| 19 | PASS | 3 : description (CIP, nom, auteur, champs) et détail avant → après exacts  [] |
| 20 | PASS | 3 : bilan, rien d'autre au journal (plus la ligne globale du lot)  [4 ligne(s), dont 1 globale(s)] |
| 21 | PASS | 4. Produits : la recherche rend les 4 fiches  [4] |
| 22 | PASS | 4. Confirmé : les 4 fiches retenues en base (bool_ACCOUNT à 0)  [{"success":true,"nombre":4}] |
| 23 | PASS | 4 : une ligne par fiche changée (E2ELOT-1,E2ELOT-3,E2ELOT-4), aucune pour la fiche déjà à la valeur  [E2ELOT-1,E2ELOT-3,E2ELOT-4] |
| 24 | PASS | 4 : chaque ligne au nom du compte e2e, type « Modification de fiche article »  [[["90000000000000000001","e2e","49"],["90000000000000000001","e2e","49"],["90000000000000000001","e2e","49"]]] |
| 25 | PASS | 4 : description (CIP, nom, auteur, champs) et détail avant → après exacts  [] |
| 26 | PASS | 4 : bilan, rien d'autre au journal  [3 ligne(s), dont 0 globale(s)] |
| 27 | PASS | 5. Historique de la fiche 1 : 4 lignes « Modification en lot », au nom du compte e2e  [["Modification en lot / [nom masque]","Modification en lot / [nom masque]","Modification en lot / [nom masque]","Modification en lot / [nom masque]","Création / inconnu"]] |
| 28 | PASS | 5. Rapprochement écran = base : chaque champ avant → après  [["Article retenu : non → oui","Sensible : non → oui","Q1 : 5 → 7","Q2 : 10 → 20","Grossiste : LABOREX-CI YOP → ACO PHARMA"]] |
| 29 | PASS | 5. Rapprochement écran = API : mêmes lignes, même ordre  [["Modification en lot","Modification en lot","Modification en lot","Modification en lot","Création"]] |
| 30 | PASS | Aucune erreur JavaScript  [] |
| 31 | PASS | Bilan : données d'essai retirées (fiches, tables liées, journal)  [0/0/0] |

#### `commande/test-creation-rapide-0312.js`

Nature : ecran ; familles : ergonomie ; critique.

Resultat : **PASS**, bilan 13/13 OK, null s, le 2026-12-09 16:25.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : CIP libre, TVA 18 en base  [6470089 2] |
| 2 | PASS | 1920×1080 : fenêtre entière, boutons visibles, liste des TVA ouverte et entière dans l'écran  [{"entiere":true,"boutons":[{"t":"Enregistrer","ok":true},{"t":"Annuler","ok":true}],"items":3,"liste":true}] |
| 3 | PASS | 1366×768 : fenêtre entière, boutons visibles, liste des TVA ouverte et entière dans l'écran  [{"entiere":true,"boutons":[{"t":"Enregistrer","ok":true},{"t":"Annuler","ok":true}],"items":3,"liste":true}] |
| 4 | PASS | 1280×600 : fenêtre entière, boutons visibles, liste des TVA ouverte et entière dans l'écran  [{"entiere":true,"boutons":[{"t":"Enregistrer","ok":true},{"t":"Annuler","ok":true}],"items":3,"liste":true}] |
| 5 | PASS | 9d. TVA : la frappe au clavier n'écrit rien (champ en lecture seule)  [{"brut":"","valeur":null,"editable":false,"lecture":true}] |
| 6 | PASS | 9d. TVA : un clic dans le champ ouvre la liste, un clic choisit la TVA 18  [2 / 2 (TVA 18)] |
| 7 | PASS | 9b. Création refusée (libellé trop long) : l'erreur est affichée, la fenêtre reste, rien n'est créé  [{"msg":"Le libellé trop long : 87 caractères, 60 au plus.","fen":true} Le libellé trop long : 87 caractères, 60 au plus.] |
| 8 | PASS | 9b. Création réussie : aucune boîte « Opération effectuée avec succès », aucune boîte de message  [{"msg":"","fen":false,"actif":"int_QUANTITE-inputEl","nom":"ZZE2E LC RAPIDE 8524271","famille":"16129162538335430396"} ] |
| 9 | PASS | 9b. Création réussie : fenêtre fermée, curseur dans la quantité  [{"msg":"","fen":false,"actif":"int_QUANTITE-inputEl","nom":"ZZE2E LC RAPIDE 8524271","famille":"16129162538335430396"}] |
| 10 | PASS | Rapprochement : produit en base (CIP, nom, PAF 1000, prix 1500, TVA 18 choisie) = produit mis dans la saisie  [16129162538335430396\|6470089\|ZZE2E LC RAPIDE 8524271\|1000\|1500\|2 / {"msg":"","fen":false,"actif":"int_QUANTITE-inputEl","nom":"ZZE2E LC RAPIDE 8524271","famille":"16129162538335430396"}] |
| 11 | PASS | Bilan : un seul article créé par le test, aucune commande créée |
| 12 | PASS | Aucune erreur JavaScript  [] |
| 13 | PASS | Jeu d'essai retiré |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| ModificationFicheCoherenceTest | PASS | 4/4 |
| ArticleSemblableCoherenceTest | PASS | 3/3 |

## Campagne : Commandes

### Commandes a envoyer : Vert

Risques couverts : Commande incomplete, quantite perdue, detail qui ne s'affiche plus.

#### `retours/test-commandes-onglets.js`

Nature : ecran ; familles : ergonomie ; non critique.

Resultat : **PASS**, bilan 15/15 OK, null s, le 2026-12-09 16:25.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Menu « Commande en cours » : 6 onglets, « Commandes en cours » actif, la liste des commandes affichée  [{"boutons":[{"t":"Commandes en cours","presse":true,"fond":"rgb(31, 59, 90)","coupe":false},{"t":"Ruptures de commande","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Risque de rupture","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Substitutions","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Alertes 1","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Suivi équivalence","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"] |
| 2 | PASS | Pastilles : alertes non lues et substitutions à décider = base  [[{"t":"Commandes en cours","presse":true,"fond":"rgb(31, 59, 90)","coupe":false},{"t":"Ruptures de commande","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Risque de rupture","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Substitutions","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Alertes 1","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Suivi équivalence","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Tableau] |
| 3 | PASS | L'onglet actif se distingue des autres (fond foncé)  [["rgb(31, 59, 90)","rgb(244, 247, 250)","rgb(244, 247, 250)","rgb(244, 247, 250)","rgb(244, 247, 250)","rgb(244, 247, 250)","rgb(244, 247, 250)"]] |
| 4 | PASS | Mise en page : écran à la taille du panneau central, onglets entiers, pas de défilement horizontal  [{"boutons":[{"t":"Commandes en cours","presse":true,"fond":"rgb(31, 59, 90)","coupe":false},{"t":"Ruptures de commande","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Risque de rupture","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Substitutions","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Alertes 1","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Suivi équivalence","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"] |
| 5 | PASS | Onglet ruptures : contenu affiché dans le même écran, sans la barre d'onglets interne  [{"boutons":[{"t":"Commandes en cours","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Ruptures de commande","presse":true,"fond":"rgb(31, 59, 90)","coupe":false},{"t":"Risque de rupture","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Substitutions","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Alertes 1","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Suivi équivalence","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"] |
| 6 | PASS | Onglet substitutions : contenu affiché dans le même écran, sans la barre d'onglets interne  [{"boutons":[{"t":"Commandes en cours","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Ruptures de commande","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Risque de rupture","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Substitutions","presse":true,"fond":"rgb(31, 59, 90)","coupe":false},{"t":"Alertes 1","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Suivi équivalence","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"] |
| 7 | PASS | Onglet alertes : contenu affiché dans le même écran, sans la barre d'onglets interne  [{"boutons":[{"t":"Commandes en cours","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Ruptures de commande","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Risque de rupture","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Substitutions","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Alertes 1","presse":true,"fond":"rgb(31, 59, 90)","coupe":false},{"t":"Suivi équivalence","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"] |
| 8 | PASS | Onglet tableau : contenu affiché dans le même écran, sans la barre d'onglets interne  [{"boutons":[{"t":"Commandes en cours","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Ruptures de commande","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Risque de rupture","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Substitutions","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Alertes 1","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Suivi équivalence","presse":false,"fond":"rgb(244, 247, 250)","coupe":false] |
| 9 | PASS | Tableau de bord : tuiles chargées |
| 10 | PASS | Bandeau « Voir les alertes » : onglet Alertes du même écran (pas de changement de menu)  [{"boutons":[{"t":"Commandes en cours","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Ruptures de commande","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Risque de rupture","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Substitutions","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Alertes 1","presse":true,"fond":"rgb(31, 59, 90)","coupe":false},{"t":"Suivi équivalence","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"] |
| 11 | PASS | Alerte lue : pastille de l'onglet Alertes mise à jour  [{"t":"Alertes","presse":true,"fond":"rgb(31, 59, 90)","coupe":false}] |
| 12 | PASS | Redirection vers les commandes en cours : écran à onglets, liste active  [{"boutons":[{"t":"Commandes en cours","presse":true,"fond":"rgb(31, 59, 90)","coupe":false},{"t":"Ruptures de commande","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Risque de rupture","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Substitutions","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Alertes","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t":"Suivi équivalence","presse":false,"fond":"rgb(244, 247, 250)","coupe":false},{"t"] |
| 13 | PASS | Menu « Liste des ruptures » inchangé : écran seul, avec sa barre d'onglets  [{"hub":0,"barre":true,"onglets":"ongletRuptures\|ongletSubstitutions\|ongletAlertes\|ongletTableauBord"}] |
| 14 | PASS | Aucune erreur JavaScript |
| 15 | PASS | Nettoyage |

#### `retours/test-commande-en-cours-0825.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 5/5 OK, null s, le 2026-12-09 16:26.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | « Scan : 1 boîte par scan / Scan puis quantité » sur la ligne de « Voir infos produit », à droite ; pas de ligne à part  [{"memeLigne":true,"aDroite":true,"dansEcran":true,"ligneEtat":false}] |
| 2 | PASS | BL créé : aucun message de succès, fenêtre fermée, liste des bons ouverte  [{"message":"","fenetre":false,"saisie":null,"liste":true}] |
| 3 | PASS | Même référence de BL : message d'échec affiché, fenêtre gardée avec la saisie  [{"message":"Ce numéro de BL (E2EBL33553358) a déjà été utilisé pour ce grossiste : bon de livraison E2EBL33553358 de la commande E2E-CEC8-C1. Un numéro ne sert qu'à un seul BL non annulé.","fenetre":true,"saisie":"E2EBL33553358","liste":false}] |
| 4 | PASS | Aucune erreur JavaScript, aucune fenêtre du navigateur  [] |
| 5 | PASS | Jeu d'essai retiré |

#### `retours/test-lot-b-commandes.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 11/11 OK, null s, le 2026-12-09 16:26.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un grossiste, trois produits  [141263629965927557,14131942241735077180,16121193717819597751] |
| 2 | PASS | (a) Liste des commandes en cours : la commande aux lignes sans prix est listée  [{"total":1,"data":[{"PRIX_ACHAT_TOTAL":2000,"dt_CREATED":"09/12/2026","str_AVANCEMENT":"","str_GROSSISTE_TELEPHONE":"01010202","lg_GROSSISTE_ID":"62199302197661034291","str_ENVOI_PHARMAML_DETAIL":"","] |
| 3 | PASS | (a) … avec ses montants (prix absent = 0)  [{"n":3,"v":4800}] |
| 4 | PASS | (b) Détail : les 3 lignes s'affichent (produit sans stock actif, produit sans seuil, produit normal)  [3 ligne(s) ; {"total":3,"data":[{"lg_FAMILLE_CIP":"8452598","dt_CREATED":"09/12/2026 16:26:16","lg_FAMILLE_ID":"141263629965927557","int_QTE_MANQUANT":0,"lg_GROSSISTE_ID":"6] |
| 5 | PASS | (b) Produit sans ligne de stock active : stock 0  [{"stock":0,"reassort":1}] |
| 6 | PASS | (b) Produit sans seuil : ligne affichée, réassort calculé sur un seuil 0  [{"stock":10,"reassort":10}] |
| 7 | PASS | (c) API de la fiche grossiste : commande listée avec les champs de l'ancienne page  [{"str_FAMILLE_ITEM":"<b>2408910&nbsp;&nbsp;&nbsp;-&nbsp;&nbsp;&nbsp;4 LIFE RITE START KIDS CPR B/120&nbsp;&nbsp;&nbsp;-&nbsp;&nbsp;&nbsp;500 F CFA&nbsp;&nbsp; :  (2)</b><br> <b>8452598D&nbsp;&nbsp;&nbsp;-&nbsp;&nbsp;&nbsp;3 HP KIT GEL/2 + CPR/4 KIT/14 DET&nbsp;&nbsp;&nbsp;-&nbsp;&nbsp;&nbsp;500 F CF] |
| 8 | PASS | (c) total renseigné  [518] |
| 9 | PASS | (c) Fiche grossiste ouverte : l'onglet des commandes passe par l'API REST et liste la commande  [{"url":"../api/v1/commande/grossiste/62199302197661034291","n":20,"ref":"E2ELB0001","lignes":"3"}] |
| 10 | PASS | Aucune erreur JavaScript |
| 11 | PASS | Remise en état : commande retirée, stock et seuil remis |

#### `retours/test-commande-boite-par-scan-2211.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 20/20 OK, null s, le 2026-12-09 16:27.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préconditions : grossiste, produit au CIP unique, paramètre présent, EAN d'essai libres  [{"P":["1412624156334045015","8438629"],"valeur0":"0"}] |
| 2 | PASS | Mode « 1 boîte par scan » choisi par défaut |
| 3 | PASS | Scan de la boîte : ligne à 1, lot BX1 au 31/03/2029 (1), sans fenêtre ni quantité à taper  [{"n":1,"lots":[{"quantity":1,"quantityGratuit":0,"datePeremption":"31/03/2029","numeroLot":"BX1"}],"id":"11129162625203589368","lignes":1} ✓ 1 × ABZ 400MG CPR B/3 ajouté (lot BX1)] |
| 4 | PASS | … message dans l'écran, champ « Article » vidé, curseur dedans pour le scan suivant  [✓ 1 × ABZ 400MG CPR B/3 ajouté (lot BX1)] |
| 5 | PASS | Même boîte rescannée : ligne à 2, lot BX1 à 2, une seule ligne  [{"n":2,"lots":[{"quantity":2,"quantityGratuit":0,"datePeremption":"31/03/2029","numeroLot":"BX1"}],"id":"11129162625203589368","lignes":1}] |
| 6 | PASS | Autre lot (« 280200 », jour 00 = fin du mois) : ligne à 3, lots BX1 (2) et BX2 au 29/02/2028 (1)  [{"n":3,"lots":[{"quantity":2,"quantityGratuit":0,"datePeremption":"31/03/2029","numeroLot":"BX1"},{"quantity":1,"quantityGratuit":0,"datePeremption":"29/02/2028","numeroLot":"BX2"}],"id":"11129162625203589368","lignes":1} ✓ 1 × ABZ 400MG CPR B/3 ajouté (lot BX2)] |
| 7 | PASS | Code avec préfixe « ]d2 » et numéro de série avant le lot : lu, ligne à 4, BX2 à 2  [{"n":4,"lots":[{"quantity":2,"quantityGratuit":0,"datePeremption":"31/03/2029","numeroLot":"BX1"},{"quantity":2,"quantityGratuit":0,"datePeremption":"29/02/2028","numeroLot":"BX2"}],"id":"11129162625203589368","lignes":1} ✓ 1 × ABZ 400MG CPR B/3 ajouté (lot BX2)] |
| 8 | PASS | Boîte périmée (31/01/2024) : refusée avec un message, rien d'ajouté  [Boîte périmée (péremption 31/01/2024, lot BXP) : non ajoutée.] |
| 9 | PASS | Produit introuvable : message (EAN lu), rien d'ajouté, aucune proposition de création de fiche  [Aucun produit avec l'EAN 3400735818599 : cherchez le produit par son nom (le lot et la péremption vous seront demandés).] |
| 10 | PASS | Code sans lot : rien d'ajouté, message « lot manquant »  [Code de la boîte incomplet (lot manquant) : cherchez le produit par son nom, le lot et la péremption vous seront demandés.] |
| 11 | PASS | Date impossible (mois 00) : rien d'ajouté, message « date impossible »  [Code de la boîte incomplet (péremption manquante ou date impossible) : cherchez le produit par son nom, le lot et la péremption vous seront demandés.] |
| 12 | PASS | Scan puis quantité : produit et lot annoncés, curseur sur la quantité, rien d'ajouté encore  [{"e":"ABZ 400MG CPR B/3 — lot BX3 : saisissez la quantité puis Entrée","focus":"int_QUANTITE-inputEl"}] |
| 13 | PASS | … Entrée sur 6 : ligne à 10, lot BX3 au 30/06/2030 (6)  [{"n":10,"lots":[{"quantity":2,"quantityGratuit":0,"datePeremption":"31/03/2029","numeroLot":"BX1"},{"quantity":2,"quantityGratuit":0,"datePeremption":"29/02/2028","numeroLot":"BX2"},{"quantity":6,"quantityGratuit":0,"datePeremption":"30/06/2030","numeroLot":"BX3"}],"id":"11129162625203589368","lignes":1} ✓ 6 × ABZ 400MG CPR B/3 ajoutés (lot BX3)] |
| 14 | PASS | Scan en attente puis recherche d'un autre produit (CIP tapé) : la liste s'ouvre, le scan en attente est abandonné, rien d'ajouté  [{"liste":true,"n":1,"attente":false}] |
| 15 | PASS | Rapprochement : grille (quantité, LOTS, péremptions) = base  [{"n":"10","lots":"BX3, BX2, BX1","dates":"30/06/2030, 29/02/2028, 31/03/2029"}] |
| 16 | PASS | Rapprochement : vue des lots (double-clic) = base, lot par lot  [[{"numeroLot":"BX1","datePeremption":"31/03/2029","quantity":2},{"numeroLot":"BX2","datePeremption":"29/02/2028","quantity":2},{"numeroLot":"BX3","datePeremption":"30/06/2030","quantity":6}]] |
| 17 | PASS | Bilan : une seule commande, une seule ligne, quantité = somme des lots  [{"n":10,"lots":[{"quantity":2,"quantityGratuit":0,"datePeremption":"31/03/2029","numeroLot":"BX1"},{"quantity":2,"quantityGratuit":0,"datePeremption":"29/02/2028","numeroLot":"BX2"},{"quantity":6,"quantityGratuit":0,"datePeremption":"30/06/2030","numeroLot":"BX3"}],"id":"11129162625203589368","lignes":1}] |
| 18 | PASS | Paramètre à 0 : le scan de la boîte n'ajoute rien (comme avant)  [{"n":10,"lots":[{"quantity":2,"quantityGratuit":0,"datePeremption":"31/03/2029","numeroLot":"BX1"},{"quantity":2,"quantityGratuit":0,"datePeremption":"29/02/2028","numeroLot":"BX2"},{"quantity":6,"quantityGratuit":0,"datePeremption":"30/06/2030","numeroLot":"BX3"}],"id":"11129162625203589368","lignes":1}] |
| 19 | PASS | Aucune erreur JavaScript, aucune fenêtre du navigateur  [] |
| 20 | PASS | Nettoyage : commande retirée, EAN du produit et paramètre remis |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| FormatCommandeCoherenceTest | PASS | 3/3 |
| LotsCommandeCoherenceTest | PASS | 2/2 |
| SeuilReapproCoherenceTest | PASS | 2/2 |

### Reception (bon de livraison) et entree en stock : Vert

Risques couverts : Stock entre deux fois, lots cumules, montant TTC du BL faux, double clic qui cree deux BL.

#### `achats/test-entree-stock-bilan-1311.js`

Nature : ecran ; familles : bilan ; critique.

Resultat : **PASS**, bilan 34/34 OK, null s, le 2026-12-09 16:27.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : 5 produits candidats d'un même grossiste  [5 51217123167082947316] |
| 2 | PASS | Bon clôturé |
| 3 | PASS | Stock 14102318246124651857 : disponible et total = avant + 5, UG + 1  [3/3/0 -> 8/8/1] |
| 4 | PASS | Stock 14103016522864302513 : disponible et total = avant + 3, UG + 0  [6/6/0 -> 9/9/0] |
| 5 | PASS | Stock 14103136493388460412 : disponible et total = avant + 5, UG + 2  [2/2/0 -> 7/7/2] |
| 6 | PASS | Stock 14104101219702475291 : disponible et total = avant + 6, UG + 0  [6/6/0 -> 12/12/0] |
| 7 | PASS | Stock 14104185534319528389 : disponible et total = avant + 1, UG + 0  [3/3/0 -> 4/4/0] |
| 8 | PASS | Mouvement D1 : un seul, qteMvt 5, qteDebut = stock courant, qteFinale = qteDebut + qteMvt  [1\|5\|3\|8\|01] |
| 9 | PASS | Mouvement D2 : un seul, qteMvt 2, qteDebut = stock courant, qteFinale = qteDebut + qteMvt  [1\|2\|6\|8\|01] |
| 10 | PASS | Mouvement D3 : un seul, qteMvt 5, qteDebut = stock courant, qteFinale = qteDebut + qteMvt  [1\|5\|2\|7\|01] |
| 11 | PASS | Mouvement D4 : un seul, qteMvt 1, qteDebut = stock courant, qteFinale = qteDebut + qteMvt  [1\|1\|8\|9\|01] |
| 12 | PASS | Mouvement D5 : un seul, qteMvt 6, qteDebut = stock courant, qteFinale = qteDebut + qteMvt  [1\|6\|6\|12\|01] |
| 13 | PASS | Mouvement D6 : un seul, qteMvt 1, qteDebut = stock courant, qteFinale = qteDebut + qteMvt  [1\|1\|3\|4\|01] |
| 14 | PASS | Ligne D1 close (reçue, UG, manquant)  [is_Closed\|0\|1\|0 attendu is_Closed\|0\|1\|0] |
| 15 | PASS | Ligne D2 close (reçue, UG, manquant)  [is_Closed\|2\|0\|0 attendu is_Closed\|2\|0\|0] |
| 16 | PASS | Ligne D3 close (reçue, UG, manquant)  [is_Closed\|0\|2\|0 attendu is_Closed\|0\|2\|0] |
| 17 | PASS | Ligne D4 close (reçue, UG, manquant)  [is_Closed\|0\|0\|0 attendu is_Closed\|0\|0\|0] |
| 18 | PASS | Ligne D5 close (reçue, UG, manquant)  [is_Closed\|0\|0\|0 attendu is_Closed\|0\|0\|0] |
| 19 | PASS | Ligne D6 close (reçue, UG, manquant)  [is_Closed\|0\|0\|0 attendu is_Closed\|0\|0\|0] |
| 20 | PASS | Lots de A : 3:0:3 et 2:1:2  [3:0:3:enable,2:1:2:enable] |
| 21 | PASS | Lots de B : un seul lot créé (2), repris par la ligne répétée  [2:0:2:enable] |
| 22 | PASS | Lots de C, D, E  [5:2:5:enable / 6:0:6:enable / 1:0:1:enable] |
| 23 | PASS | Fiche 14102318246124651857 : PAF 2735, prix 4135, PMP 2393, taux 34, prix grossiste  [2735/4135/2393.000/34/2735] |
| 24 | PASS | Fiche 14103016522864302513 : PAF 1222, prix 1850, PMP 1222, taux 34, prix grossiste  [1222/1850/1222.000/34/1222] |
| 25 | PASS | Fiche 14103136493388460412 : PAF 5944, prix 8955, PMP 4246, taux 34, prix grossiste  [5944/8955/4246.000/34/5944] |
| 26 | PASS | Fiche 14104101219702475291 : PAF 1021, prix 1435, PMP 1021, taux 29, prix grossiste  [1021/1435/1021.000/29/1021] |
| 27 | PASS | Fiche 14104185534319528389 : PAF 5120, prix 7770, PMP 5113, taux 34, prix grossiste  [5120/7770/5113.000/34/5120] |
| 28 | PASS | Une transaction BL |
| 29 | PASS | Journal : 2 entrées UG et 1 entrée en stock  [ENTREE UG Num BL :  E2EBIL648724 PRODUIT / ENTREE UG Num BL :  E2EBIL648724 PRODUIT / ENTREE EN STOCK DU BL E2EBIL648724 PAR E] |
| 30 | PASS | Notifications : une seule « Entrée quantité UG » pour le bon  [15:2,11:0] |
| 31 | PASS | Notification UG : les 2 produits avec UG (A et C)  [15:2,11:0] |
| 32 | PASS | Notifications : une entrée en stock  [15:2,11:0] |
| 33 | PASS | Aucune erreur JavaScript  [[]] |
| 34 | PASS | Données d'essai retirées, produits remis |

#### `audits/test-ecran-stock-entree-bl.js`

Nature : ecran ; familles : bilan, non-regression ; critique.

Resultat : **PASS**, bilan 14/14 OK, null s, le 2026-12-09 16:28.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit sans contrôle de péremption, deux grossistes  [14101692959657817377 62199302197661034291 14102505918513187821] |
| 2 | PASS | EN-06 : PMP après réception = ancien stock à l'ancien PMP + 10 au prix d'achat  [avant 10000, stock 10, obtenu 7500, attendu 7500] |
| 3 | PASS | EN-01 : BL entré en stock  [] |
| 4 | PASS | EN-01 : chaque lot garde sa propre quantité (5/3/2, et non le cumul 5/8/10)  [5/3/2] |
| 5 | PASS | EN-02 : BL du grossiste 2 supprimé |
| 6 | PASS | EN-02 : les lots du BL du grossiste 1 (même n°) restent  [3 lot(s) sur 3] |
| 7 | PASS | EN-02 : entrer le BL du grossiste 2 ne réécrit pas les lots du grossiste 1 (restes 1/3/2)  [1/3/2 ] |
| 8 | PASS | EN-02 : le BL du grossiste 2 entre ses propres 5 boîtes  [20 -> 25] |
| 9 | PASS | EN-03 : BL créé depuis un BLV : la ligne sans lot entre les 8 livrées, pas les 10 commandées  [25 -> 33 ] |
| 10 | PASS | EN-03 : quantité reçue et reliquat du BLV gardés (8/2)  [8/2] |
| 11 | PASS | EN-04 : premier poste : BL créé  [{"msg":"Opération effectuée avec success","nb":0,"data":[],"success":true,"count":1}] |
| 12 | PASS | EN-04 : second poste, même commande : refusé, un seul BL pour la commande  [1 BL ; {"msg":"Le bon de livraison de cette commande a déjà été créé (BL E2EA06D60936).","success":false}] |
| 13 | PASS | Aucune erreur JavaScript  [] |
| 14 | PASS | Données d'essai retirées, produit remis à l'identique  [10 / 10] |

#### `commande/test-creation-bl-0312.js`

Nature : ecran ; familles : rapprochement ; critique.

Resultat : **PASS**, bilan 38/38 contrôles réussis, null s, le 2026-12-09 16:28.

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
| 25 | PASS | 9c. Entrée sur la TVA : le curseur passe au bouton « Enregistrer »  [button-1180] |
| 26 | PASS | 9c. Sans date : rien n'est envoyé, la date est signalée, la fenêtre reste  [{"err":"<ul class=\"x-list-plain\"><li role=\"alert\">La date du BL est obligatoire</li></ul>","fen":true,"msg":false}] |
| 27 | PASS | 9c. Sans date : le curseur va dans la date  [dt_DATE_LIVRAISON-inputEl] |
| 28 | PASS | Bilan intermédiaire : aucun BL créé sans date |
| 29 | PASS | 9c. Date saisie, Entrée jusqu'au bouton puis Entrée : le BL est créé  [int_MHT-inputEl {"msg":"Opération effectuée avec success","nb":0,"data":[],"success":true,"count":3}] |
| 30 | PASS | Rapprochement : champ bleu = int_HTTC en base = HT + TVA  [14730\|1326\|16056\|2026-12-09 / 16 056 F CFA] |
| 31 | PASS | Rapprochement : date saisie = date en base  [2026-12-09 / 2026-12-09] |
| 32 | PASS | Rapprochement : liste des BL (TTC, HT, TVA) = base = champ bleu  [{"ttc":"16.056","ht":"14.730","tva":"1.326","date":"09/12/2026"}] |
| 33 | PASS | Bilan : +1 BL, +3 lignes de BL ; aucun lot, aucune entrée d'entrepôt, aucun mouvement  [{"t_bon_livraison":1,"t_bon_livraison_detail":3,"t_lot":0,"t_warehouse":0,"hmvtproduit":0,"mvttransaction":0}] |
| 34 | PASS | Bilan : une ligne de BL par ligne de commande (quantités 1, 4, 12 ; prix d'achat)  [14101695418207781385:1:2350,14101717521920848766:4:1175,14101811212257985137:12:640 / 14101695418207781385:1:2350,14101717521920848766:4:1175,14101811212257985137:12:640] |
| 35 | PASS | Bilan : commande close, ses 3 lignes en entrée en stock |
| 36 | PASS | Bilan : stock des produits inchangé (le BL n'est pas encore entré)  [14101695418207781385=3/3,14101717521920848766=7/7,14101811212257985137=4/4 / 14101695418207781385=3/3,14101717521920848766=7/7,14101811212257985137=4/4] |
| 37 | PASS | Aucune erreur JavaScript, aucune fenêtre du navigateur  [] |
| 38 | PASS | Jeu d'essai retiré, stock inchangé |

#### `commande/test-coherence-ttc-bl-0312.js`

Nature : unite ; familles : coherence ; critique.

Resultat : **PASS**, bilan 11/11 contrôles réussis, null s, le 2026-12-09 16:28.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | La classe MontantBl de l'écran existe et se charge  [D:\projet\p3\cinq-besoins-0912\src\main\webapp\general\app\view\commandemanagement\cmde_passees\MontantBl.js] |
| 2 | PASS | Montants envoyés = saisie arrondie au franc, TTC = HT + TVA envoyés, sur 20000 bons (259151 lignes)  [0 écart(s) null] |
| 3 | PASS | Montants envoyés toujours entiers (ce que le serveur et la base acceptent)  [0] |
| 4 | PASS | Écart avec le TTC exact des décimales saisies : au plus 1 franc  [0] |
| 5 | PASS | Bons en francs entiers : TTC exact, aucun arrondi  [0] |
| 6 | PASS | TTC = somme des TTC de ligne, quel que soit l'ordre des lignes  [0] |
| 7 | PASS | TTC jamais négatif  [0] |
| 8 | PASS | TTC >= HT et TTC >= TVA  [0] |
| 9 | PASS | Le texte affiché se relit en le même montant (milliers)  [0] |
| 10 | PASS | Jeu varié : quantités > 1, TVA 0, 9 et 18, remises, bons à centimes  [{"qteSup1":184414,"tvas":{"0":86537,"9":86138,"18":86476},"remises":155887,"aCentimes":77781}] |
| 11 | PASS | Cas limites : vide, zéro, 0,1 + 0,2, demi-franc, virgule, espaces, plus de 2 décimales, négatif, illisibles  [] |

#### `achats/test-annulation-bl-ressaisie.js`

Nature : ecran ; familles : bilan, rapprochement ; critique.

Resultat : **PASS**, bilan 37/37 OK, null s, le 2026-12-09 16:29.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : deux produits sans mouvement récent, avec grossiste  [14101693979604965100, 14101695418207781385] |
| 2 | PASS | Précondition : le compte d'essai a le droit « retour complet du BL » |
| 3 | PASS | A1 : entrée en stock acceptée  [ok] |
| 4 | PASS | A1 entré : stock = avant + quantités du bon (2 et 3)  [attendu 5/6, base 5/6] |
| 5 | PASS | A2 (numéro « R- ») : entrée en stock acceptée  [ok] |
| 6 | PASS | A2 entré : stock = avant + quantités du bon (2 et 3)  [attendu 7/9, base 7/9] |
| 7 | PASS | A1 : retour complet enregistré, sans message d'erreur  [ok] |
| 8 | PASS | A1 retourné : stock = avant − quantités du bon (2 et 3)  [attendu 5/6, base 5/6] |
| 9 | PASS | B1 : entrée en stock acceptée  [ok] |
| 10 | PASS | B1 entré : stock = avant + quantités du bon (2 et 3)  [attendu 7/9, base 7/9] |
| 11 | PASS | B1 : retour complet enregistré, sans message d'erreur  [ok] |
| 12 | PASS | B1 retourné : stock = avant − quantités du bon (2 et 3)  [attendu 5/6, base 5/6] |
| 13 | PASS | B2 (même numéro que B1 annulé, quantités 3 et 1) : entrée en stock acceptée  [ok] |
| 14 | PASS | B2 entré : stock = avant + quantités du bon (3 et 1)  [attendu 8/7, base 8/7] |
| 15 | PASS | Produit 1 : une entrée par bon entré (A1, A2, B1, B2) avec sa quantité  [[{"type":"01","qte":2,"deb":3,"fin":5,"pkey":"E2E-ABL-A1-1","empl":"1"},{"type":"01","qte":2,"deb":5,"fin":7,"pkey":"E2E-ABL-A2-1","empl":"1"},{"type":"01","qte":2,"deb":5,"fin":7,"pkey":"E2E-ABL-B1-1","empl":"1"},{"type":"01","qte":3,"deb":5,"fin":8,"pkey":"E2E-ABL-B2-1","empl":"1"}]] |
| 16 | PASS | Produit 1 : un retour fournisseur par bon annulé (A1, B1) avec la quantité reçue  [[{"type":"09","qte":2,"deb":7,"fin":5,"pkey":"704e1df1-5c71-4baf-9145-4f8fac2f64dd","empl":"1"},{"type":"09","qte":2,"deb":7,"fin":5,"pkey":"add618be-6b6a-4b5c-b6ee-ff9a641b63d0","empl":"1"}]] |
| 17 | PASS | Produit 1 : chaîne des mouvements sans rupture, sur l'emplacement 1  [["3>5","5>7","7>5","5>7","7>5","5>8"]] |
| 18 | PASS | Produit 2 : une entrée par bon entré (A1, A2, B1, B2) avec sa quantité  [[{"type":"01","qte":3,"deb":3,"fin":6,"pkey":"E2E-ABL-A1-2","empl":"1"},{"type":"01","qte":3,"deb":6,"fin":9,"pkey":"E2E-ABL-A2-2","empl":"1"},{"type":"01","qte":3,"deb":6,"fin":9,"pkey":"E2E-ABL-B1-2","empl":"1"},{"type":"01","qte":1,"deb":6,"fin":7,"pkey":"E2E-ABL-B2-2","empl":"1"}]] |
| 19 | PASS | Produit 2 : un retour fournisseur par bon annulé (A1, B1) avec la quantité reçue  [[{"type":"09","qte":3,"deb":9,"fin":6,"pkey":"20478d2f-fa46-4af3-ba07-76371b75b86f","empl":"1"},{"type":"09","qte":3,"deb":9,"fin":6,"pkey":"d2343a68-5049-4048-99e6-00d800dddf29","empl":"1"}]] |
| 20 | PASS | Produit 2 : chaîne des mouvements sans rupture, sur l'emplacement 1  [["3>6","6>9","9>6","6>9","9>6","6>7"]] |
| 21 | PASS | Stock final = départ + A2 + B2 (le BL annulé et sa ressaisie ne comptent qu'une fois)  [8/7 pour 3/3] |
| 22 | PASS | A1 : un seul retour fournisseur, actif, lignes = quantités reçues  [1\|enable\|2,3] |
| 23 | PASS | A1 : une seule contre-passation, même numéro, montant opposé  [1 E2EABL710582\|delete\|-16000] |
| 24 | PASS | A1 : quantités retournées notées sur les lignes du bon |
| 25 | PASS | B1 : un seul retour fournisseur, actif, lignes = quantités reçues  [1\|enable\|2,3] |
| 26 | PASS | B1 : une seule contre-passation, même numéro, montant opposé  [1 E2EABS710582\|delete\|-16000] |
| 27 | PASS | B1 : quantités retournées notées sur les lignes du bon |
| 28 | PASS | Caisse : la ligne des bons annulés est retirée, celle des ressaisies est présente (une chacune)  [A1=0,A2=1,B1=0,B2=1] |
| 29 | PASS | Lots de A1 (annulé) hors service  [actifs  / hors service P1=2,P2=3] |
| 30 | PASS | Lots de A2 (ressaisie « R- ») actifs, quantités du bon  [P1=2,P2=3] |
| 31 | PASS | Numéro S : lots de B1 (annulé) hors service, lots de B2 actifs avec ses quantités (3 et 1)  [actifs P1=3,P2=1 / hors service P1=2,P2=3] |
| 32 | PASS | Suivi (produit 1) : la ligne du produit affiche les entrées et retours de la base  [{"rang":0,"entree":9,"retour":4} base 9/4] |
| 33 | PASS | Suivi (produit 1) : détail du jour = base (entrées, retours, stock de début et de fin)  [{"entree":9,"retour":4,"init":3,"fin":8,"fenetre":"window-2420"} base 9/4/3/8] |
| 34 | PASS | Suivi (produit 2) : la ligne du produit affiche les entrées et retours de la base  [{"rang":0,"entree":10,"retour":6} base 10/6] |
| 35 | PASS | Suivi (produit 2) : détail du jour = base (entrées, retours, stock de début et de fin)  [{"entree":10,"retour":6,"init":3,"fin":7,"fenetre":"window-2556"} base 10/6/3/7] |
| 36 | PASS | Aucune erreur JavaScript  [] |
| 37 | PASS | Données d'essai retirées, produits remis |

#### `retours/test-creer-bl-double-clic.js`

Nature : ecran ; familles : rude ; critique.

Resultat : **PASS**, bilan 17/17 OK, null s, le 2026-12-09 16:29.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | A. Détail, double clic sur « CREER BON DE LIVRAISON » : une seule fenêtre  [1 fenêtre(s)] |
| 2 | PASS | A. Double clic sur « Enregistrer » : une seule requête creerbl  [{"envois":1,"grise":true,"message":""}] |
| 3 | PASS | A. « Enregistrer » grisé pendant l'envoi  [{"envois":1,"grise":true,"message":""}] |
| 4 | PASS | A. Aucune erreur JavaScript  [] |
| 5 | PASS | A — bilan : un seul BL, avec la référence saisie  [1 BL] |
| 6 | PASS | A — bilan : une ligne de BL par ligne de commande, quantités 2 et 3  [14101610446310418343:2,14101692645382872545:3 / 14101610446310418343:2,14101692645382872545:3] |
| 7 | PASS | A — bilan : commande close, ses deux lignes en entrée en stock  [ENTREE_STOCK,ENTREE_STOCK] |
| 8 | PASS | A — bilan : stock des produits inchangé (le BL n'est pas encore entré)  [14101610446310418343=4,14101692645382872545=3 / 14101610446310418343=4,14101692645382872545=3] |
| 9 | PASS | B. Liste, double clic sur l'icône : une seule fenêtre  [1 fenêtre(s)] |
| 10 | PASS | B. Double clic sur « Enregistrer » : une seule requête creerbl  [{"envois":1,"grise":true,"message":""}] |
| 11 | PASS | B. Aucune erreur JavaScript  [] |
| 12 | PASS | B — bilan : un seul BL, avec la référence saisie  [1 BL] |
| 13 | PASS | B — bilan : une ligne de BL par ligne de commande, quantités 2 et 3  [14101610446310418343:2,14101692645382872545:3 / 14101610446310418343:2,14101692645382872545:3] |
| 14 | PASS | B — bilan : commande close, ses deux lignes en entrée en stock  [ENTREE_STOCK,ENTREE_STOCK] |
| 15 | PASS | B — bilan : stock des produits inchangé (le BL n'est pas encore entré)  [14101610446310418343=4,14101692645382872545=3 / 14101610446310418343=4,14101692645382872545=3] |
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

#### `audits/test-ecran-ajustement-lots.js`

Nature : ecran ; familles : bilan ; critique.

Resultat : **PASS**, bilan 10/10 OK, null s, le 2026-12-09 16:29.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit sans lot en stock  [14104839138343316335 2264884 PETIT PLAISIR MUGUET 110ML] |
| 2 | PASS | AJ-02 : la liste « Lot » montre les lots du produit en stock, péremption et quantité, le lot périmé signalé  [E2EAJ1 29/11/2026 (périmé) ( 2 ) E2EAJ2 08/01/2027 ( 3 ) E2EAJ3 09/12/2027 ( 5 )] |
| 3 | PASS | Lignes -4 (lot E2EAJ1 choisi) et -1 (sans lot) ajoutées  [{"msg":"L'opération effectuée avec success","data":{"lgAJUSTEMENTID":"a907e03e-b672-4c2e-b16a-a60b482850bd"},"success":t {"msg":"L'opération effectuée avec success","data":{"lgAJUSTEMENTID":"a907e03e-b672-4c2e-b16a-a60b482850bd"},"success":t] |
| 4 | PASS | Le tableau de l’ajustement montre le lot de chaque ligne  [-1:- -4:E2EAJ1] |
| 5 | PASS | Avant la clôture, ni le stock ni les lots ne bougent  [10 ; E2EAJ1:2 E2EAJ2:3 E2EAJ3:5] |
| 6 | PASS | Clôture acceptée  [{"emplacement":"OFFICINE","msg":"L'opération effectuée avec success","emplacementId":"1","zone":"RAYON","success":true}] |
| 7 | PASS | Stock : 10 - 5 = 5  [stock 5] |
| 8 | PASS | AJ-02 : le lot choisi sort en premier (E2EAJ1 2 → 0), le reste suit la règle de la vente (E2EAJ2 3 → 0), E2EAJ3 intact  [E2EAJ1:0 E2EAJ2:0 E2EAJ3:5] |
| 9 | PASS | Aucune erreur JavaScript  [] |
| 10 | PASS | Données d'essai retirées, stock remis  [0 / 0] |

#### `retours/test-ajustement-integrite.js`

Nature : api ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 9/9 OK, null s, le 2026-12-09 16:29.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Clôture : +5 appliqué (50 → 55), emplacement ajusté indiqué  [{"emplacement":"OFFICINE","msg":"L'opération effectuée avec success","emplacementId":"1","zone":"RAYON","success":true,"http":200} stock 55] |
| 2 | PASS | Seconde clôture : refusée (code ETAT, « déjà clôturé »), stock inchangé (55)  [{"msg":"Ajustement déjà clôturé : le stock n'a pas été corrigé une seconde fois.","code":"ETAT","success":false,"http":200} stock 55] |
| 3 | PASS | Deux clôtures simultanées : une seule appliquée (55 → 58)  [[false,"ETAT",true,null] stock 58] |
| 4 | PASS | Ajustement clôturé : lignes ni modifiées, ni ajoutées, ni supprimées (code ETAT)  [["ETAT","ETAT","ETAT"]] |
| 5 | PASS | Annulation d'un ajustement clôturé : refusée (code ETAT), ajustement et lignes toujours en base, stock inchangé  [{"msg":"Ajustement clôturé : il ne s'annule pas (le stock a déjà été corrigé). Faites un nouvel ajustement inverse si besoin.","code":"ETAT","success":false,"ht] |
| 6 | PASS | Annulation d'un ajustement en cours : acceptée comme avant, stock inchangé  [{"msg":"Opération effectuée avec success","success":true,"http":200}] |
| 7 | PASS | Création rejouée avec le même X-Client-Ref : un seul ajustement, même réponse  [[{"lgAJUSTEMENTID":"e5b12264-6733-413d-b935-de26f8df3992"},{"lgAJUSTEMENTID":"e5b12264-6733-413d-b935-de26f8df3992"}]] |
| 8 | PASS | Clôture rejouée avec le même X-Client-Ref : même réponse (succès), appliquée une fois (58 → 59)  [[true,true] stock 59] |
| 9 | PASS | Jeu d'essai retiré, stock remis |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| EcartsInventaireCoherenceTest | PASS | 4/4 |

### Retours fournisseurs : Vert

Risques couverts : Retour rattache au mauvais BL, stock negatif, retour qui ne sort pas des lots.

#### `audits/test-ecran-retour-fournisseur.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 9/9 OK, null s, le 2026-12-09 16:30.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit en stock, deux grossistes  [14103017594467667929 51217123167082947318 14102505918513187821] |
| 2 | PASS | RF-02 : grossiste affiché = celui du BL choisi  [ANS / ANS] |
| 3 | PASS | RF-02 : retour créé  [{"data":{"BTNDELETE":false,"closed":false,"details":" ","dlAMOUNT":0,"dtDATE":"09/12/2026","items":[],"lgRETOURFRSID":"7ddada26-cf95-41d2-a677-885d2412db89","strCOMMENTAIRE":"","strREFRETOURFRS":"3019] |
| 4 | PASS | RF-02 : le retour est rattaché au BL et au grossiste choisis (pas au BL homonyme le plus récent)  [E2E-RF-BLX 51217123167082947318 E2E-RF-BLX-D] |
| 5 | PASS | RF-04 : le retour rouvert affiche sa ligne  [1 ligne(s)] |
| 6 | PASS | RF-04 : « Ajouter » complète ce retour, aucun second retour créé  [1 retour(s), 5 boîte(s) ; {"data":{"HEURE":"16:30","dateOperation":"2026-12-09T16:30:01Z[UTC]","dtCREATED":"09/12/2026","ecart":8,"intCIP":"3424367","intNUMBERANSWER":0,"intNUM] |
| 7 | PASS | RF-03 : un autre retour sur la même ligne de BL ne dépasse pas la quantité reçue (5 déjà retournées sur 6)  [1 retour(s) ; {"msg":"Quantité à retourner (2) supérieure à ce qui reste à retourner sur ce BL : 6 reçue(s), 5 déjà retournée(s) par d'autres retours.","success":false,"total":0}] |
| 8 | PASS | Aucune erreur JavaScript  [] |
| 9 | PASS | Données d'essai retirées |

#### `audits/test-ecran-retour-lots.js`

Nature : ecran ; familles : bilan ; critique.

Resultat : **PASS**, bilan 7/7 OK, null s, le 2026-12-09 16:30.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit en stock sans lot  [14121834179895412154 8423349D stock 11] |
| 2 | PASS | Retour de 4 créé, sans lot sur la ligne  [{"data":{"BTNDELETE":false,"closed":false,"details":" ","dlAMOUNT":0,"dtDATE":"09/12/2026","items":[],"lgRETOURFRSID":"38576580-847d-43e7-98c9-a14bd7aff836","strCOMMENTAIRE":"","strREFRETOURFRS":"3024] |
| 3 | PASS | Retour validé  [{"msg":"Opération effectuée avec success","success":true}] |
| 4 | PASS | Stock : 4 boîtes sorties  [7 / 11] |
| 5 | PASS | RF-05 : les lots perdent les 4 boîtes, d'abord le lot reçu avec ce BL (E2ERL1 3 → 0), puis le suivant (E2ERL2 10 → 9)  [E2ERL1:0 E2ERL2:9] |
| 6 | PASS | Aucune erreur JavaScript  [] |
| 7 | PASS | Données d'essai retirées, stock remis  [11 / 11] |

#### `retours/test-retour-fournisseur-stock.js`

Nature : api ; familles : rude ; critique.

Resultat : **PASS**, bilan 7/7 OK, null s, le 2026-12-09 16:31.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Produit absent du BL : refus lisible « pas sur le BL » (plus d'erreur 500)  [{"msg":"Ce produit n'est pas sur le BL n° N°01812420.","success":false,"total":0,"http":200}] |
| 2 | PASS | Quantité au-delà du stock (6 pour 5 en stock) : refusée, stock indiqué  [{"msg":"Stock disponible insuffisant : 5 en stock, 6 à retourner.","success":false,"total":0,"http":200}] |
| 3 | PASS | Retour de 3 boîtes préparé (5 en stock)  [{"data":{"BTNDELETE":false,"closed":false,"details":" ","dlAMOUNT":0,"dtDATE":"09/12/2026","items":[],"lgRETOURFRSID":"362bfdd5-1f2c-4d0a-8f37-543b1db21128","st] |
| 4 | PASS | Stock tombé à 2 avant la validation : refus (code STOCK_INSUFFISANT, produit et stock nommés), rien ne sort  [{"msg":"Stock insuffisant, rien n'est sorti du stock :<br>- 9996123 SAVON DERMOSSIA PAIN 200G : 2 en stock, 3 à retourner","code":"STOCK_INSUFFISANT","success":false,"http":200} stock 2] |
| 5 | PASS | Validation normale : 3 sortent (5 → 2)  [{"msg":"Opération effectuée avec success","success":true,"http":200} stock 2] |
| 6 | PASS | Seconde validation : refusée (code ETAT), stock inchangé  [{"msg":"Ce retour est déjà validé : rien n'a été modifié","code":"ETAT","success":false,"http":200}] |
| 7 | PASS | Jeu d'essai retiré, stock remis |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| TableauRetourFournisseurTest | PASS | 4/4 |
| RetourFournisseurAttenteTest | PASS | 2/2 |

### Saisie des perimes : Vert

Risques couverts : Perime saisi au-dela du stock, cloture en erreur, analyse differente de la saisie.

#### `audits/test-ecran-saisie-perimes.js`

Nature : ecran ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 11/11 OK, null s, le 2026-12-09 16:31.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : un produit sans lot en stock ni saisie en cours  [14101921295734436075 6994930 PETIT MARS GEL DHCE FLEUR TIARE 250ML] |
| 2 | PASS | PE-02 : la ligne saisie hier (lot E2EPE1, 1) est dans la saisie en cours  [E2EPE1:1] |
| 3 | PASS | PE-04 : la ligne saisie par l'utilisateur du dépôt n'est pas dans la saisie de l'officine  [E2EPE1:1] |
| 4 | PASS | PE-01 : 4 du lot E2EPE1 puis 4 du lot E2EPE2 acceptés  [{"success":true} {"success":true}] |
| 5 | PASS | PE-01 : 3 de plus du lot E2EPE1 (total 12 pour 10 en stock) : refusé  [{"success":false,"message":"Cette ligne existe déjà avec quantité <span style='font-weight:900;'>5</span>\n La somme des quantités saisies pour ce produit (tous lots : 12) est supérieure au stock (10) ; E2EPE1:5:pending E2EPE2:4:pending E2EPE9:2:pending] |
| 6 | PASS | PE-01 / PE-04 : après la clôture, le stock de l'officine = 10 - 9 = 1 (jamais négatif, rien du dépôt)  [stock 1 ; Nombre de produit retiré:2] |
| 7 | PASS | PE-03 : les lots saisis perdent les boîtes retirées (E2EPE1 5 → 0, E2EPE2 5 → 1)  [0/1] |
| 8 | PASS | PE-04 : la ligne du dépôt reste en attente  [E2EPE1:5:delete E2EPE2:4:delete E2EPE9:2:pending] |
| 9 | PASS | PE-01 : stock insuffisant à la clôture : la ligne n'est pas retirée, l'écran le dit (produit, lot, quantités)  [stock 1 ; Nombre de produit retiré:0 1 ligne(s) non retirée(s) ; elles restent dans la saisie en cours : - 6994930 PETIT MARS GEL DHCE FLEUR TIARE 250ML (lot E2EPE2) : 3 à retirer, 1 en stock (stock insuffisant)] |
| 10 | PASS | Aucune erreur JavaScript  [] |
| 11 | PASS | Données d'essai retirées, stock remis  [0 / 0] |

#### `audits/test-perimes-terminer-1511.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 12/12 OK, null s, le 2026-12-09 16:31.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préconditions : 3 produits sans lot ni saisie, un compte  [2297547, 3006055, 2293302] |
| 2 | PASS | « Saisir des produits » : fenêtre modale au-dessus de la liste, entière dans l'écran  [{"fenetre":true,"modale":true,"dedans":true,"liste":true}] |
| 3 | PASS | Rapprochement écran / base : les 4 lignes en cours (lot, quantité)  [écran « E2EPT1A:2 E2EPT1B:1 E2EPT2:1 E2EPT3:2 » ; base « E2EPT1A:2 E2EPT1B:1 E2EPT2:1 E2EPT3:2 »] |
| 4 | PASS | Message : 2 produits retirés ; P2 « produit désactivé », P3 « stock insuffisant »  [Nombre de produit retiré:2 2 ligne(s) non retirée(s) ; elles restent dans la saisie en cours : - 3006055 CARBOLEVURE ADULTE GELULE BT20 (lot E2EPT2) : produit désactivé ou sans stock dans cet emplacement - 2293302 TRATUL 50MG CAPS B/30 (lot E2EPT3) : 2 à retirer, 1 en stock (stock insuffisant)] |
| 5 | PASS | Bilan : stocks P1 10 → 7, P2 4 et P3 1 inchangés  [7 / 4 / 1] |
| 6 | PASS | Bilan : les 2 lignes de P1 retirées, celles de P2 et P3 restent en attente  [retirées « E2EPT1A:2 E2EPT1B:1 » ; en attente « E2EPT2:1 E2EPT3:2 »] |
| 7 | PASS | Bilan : un mouvement de stock par ligne retirée (W1, W3), aucun pour P2 et P3  [E2E-PT15-W1,E2E-PT15-W3] |
| 8 | PASS | Bilan : les autres saisies en cours ne sont pas touchées |
| 9 | PASS | Après la clôture, l'écran montre les 2 lignes restées en attente  [E2EPT2:1 E2EPT3:2] |
| 10 | PASS | RETOUR ferme la fenêtre ; la liste des périmés est toujours là  [{"fenetre":0,"liste":true}] |
| 11 | PASS | Aucune erreur JavaScript  [] |
| 12 | PASS | Données d'essai retirées, produits et stocks remis |

#### `audits/test-saisie-perimes-api-2211.js`

Nature : ecran ; familles : non-regression ; critique.

Resultat : **PASS**, bilan 40/40 OK, null s, le 2026-12-09 16:32.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Préconditions : 2 produits sans lot ni saisie, un compte, le droit de validation  [3228198 FLAGENTYL 500MG CPR B/4, 3240443 RISORDAN 20MG CPR B/60] |
| 2 | PASS | 1366×768 : pagination, « Valider », « RETOUR » et « Imprimer » entiers dans la fenêtre et l'écran ; la liste prend la place (≥ 150 px), le formulaire sa hauteur (< 110 px)  [{"fenetre":true,"pager":true,"valider":true,"retour":true,"imprimer":true,"hauteurListe":510,"hauteurFormulaire":65,"ajouter":"Ajouter"}] |
| 3 | PASS | 1366×768 : le bouton d'ajout s'appelle « Ajouter »  [Ajouter] |
| 4 | PASS | 1280×720 : pagination, « Valider », « RETOUR » et « Imprimer » entiers dans la fenêtre et l'écran ; la liste prend la place (≥ 150 px), le formulaire sa hauteur (< 110 px)  [{"fenetre":true,"pager":true,"valider":true,"retour":true,"imprimer":true,"hauteurListe":462,"hauteurFormulaire":65,"ajouter":"Ajouter"}] |
| 5 | PASS | 1280×720 : le bouton d'ajout s'appelle « Ajouter »  [Ajouter] |
| 6 | PASS | 1920×1080 : pagination, « Valider », « RETOUR » et « Imprimer » entiers dans la fenêtre et l'écran ; la liste prend la place (≥ 150 px), le formulaire sa hauteur (< 110 px)  [{"fenetre":true,"pager":true,"valider":true,"retour":true,"imprimer":true,"hauteurListe":822,"hauteurFormulaire":65,"ajouter":"Ajouter"}] |
| 7 | PASS | 1920×1080 : le bouton d'ajout s'appelle « Ajouter »  [Ajouter] |
| 8 | PASS | Sans le droit : « Valider la saisie » visible, grisé, l'infobulle nomme le droit  [{"visible":true,"grise":true,"info":"Validation réservée au droit « Autorisation cloture saisie de perimés »"}] |
| 9 | PASS | Rapprochement écran / base : lot, quantité, « SAISI PAR », jours d'attente, rouge au-delà de 30 jours (45 j et 400 j rouges, 10 j non)  [écran « E2EPA1:2:[nom masque]:45:rouge E2EPA2:1:[nom masque]:400:rouge E2EPA3:1:[nom masque]:10:- » ; base « E2EPA1:2:[nom masque]:45:rouge E2EPA2:1:[nom masque]:400:rouge E2EPA3:1:[nom masque]:10:- »] |
| 10 | PASS | Bas de fenêtre = base : « 3 lignes en attente de validation · 2 depuis plus de 30 jours (la plus ancienne : …) »  [3 lignes en attente de validation · 2 depuis plus de 30 jours (la plus ancienne : 04/11/2025)] |
| 11 | PASS | Recherche « 32281 » : API = base (total 1, 1re page : produit, CIP, stock)  [1 / 1 ; 1412337475623168158/3228198/10 \| 1412337475623168158/3228198/10] |
| 12 | PASS | Recherche « 32281 » : API = ancienne JSP (même total, mêmes produits)  [1 / 1] |
| 13 | PASS | Recherche « FLAG » : API = base (total 7, 1re page : produit, CIP, stock)  [7 / 7 ; 1412337475623168158/3228198/10 1412717581239158413/8493143/11 14127175588385507498/8493137/13 1412336428123444478/3131694/10 14123353484695968074/3040000/5 1412339233423785216/3311568/50 1412335351513 \| 1412337475623168158/3228198/10 1412717581239158413/8493143/11 14127175588385507498/8493137/13 1412336428123444478/3131694/10 14123353484695968074/3040000/5 1412339233423785216/3311568/50 1412335351513] |
| 14 | PASS | Recherche « FLAG » : API = ancienne JSP (même total, mêmes produits)  [7 / 7] |
| 15 | PASS | Recherche « 3240443 » : API = base (total 1, 1re page : produit, CIP, stock)  [1 / 1 ; 1412338216732551489/3240443/3 \| 1412338216732551489/3240443/3] |
| 16 | PASS | Recherche « 3240443 » : API = ancienne JSP (même total, mêmes produits)  [1 / 1] |
| 17 | PASS | Recherche « ZZQX9E2E » : API = base (total 0, 1re page : produit, CIP, stock)  [0 / 0 ;  \| ] |
| 18 | PASS | Recherche « ZZQX9E2E » : API = ancienne JSP (même total, mêmes produits)  [0 / 0] |
| 19 | PASS | Recherche « 32_ » : API = base (total 0, 1re page : produit, CIP, stock)  [0 / 0 ;  \| ] |
| 20 | PASS | Recherche « 32_ » : « _ » pris à la lettre (la JSP le prenait pour un joker) |
| 21 | PASS | Liste à l'écran (« 3228198 » tapé) = réponse de l'API, ligne par ligne : CIP, nom, stock  [["3228198 FLAGENTYL 500MG CPR B/4 (stock 10)"] / ["3228198 FLAGENTYL 500MG CPR B/4 (stock 10)"]] |
| 22 | PASS | Le texte tapé reste celui de l'utilisateur (pas remplacé par un nom)  [3228198] |
| 23 | PASS | Plus aucun appel à ws_article_list.jsp par l'écran  [http://localhost:18090/prestige/webservices/Report/saisieperimes/ws_article_list.jsp?query=32281&start=0&limit=500 ; http://localhost:18090/prestige/webservices/Report/saisieperimes/ws_article_list.jsp?query=FLAG&start=0&limit=500 ; http://localhost:18090/prestige/webservices/Report/saisieperimes/ws_article_list.jsp?query=3240443&start=0&limit=500 ; http://localhost:18090/prestige/webservices/Report/saisieperimes/ws_article_list.jsp?query=ZZQX9E2E&start=0&limit=500] |
| 24 | PASS | « Ajouter » : la ligne E2EPA4 × 2 est dans la saisie en cours, saisie aujourd'hui par l'utilisateur ; écran = base  [{"success":true} ; E2EPA1:2:[nom masque]:45:rouge E2EPA2:1:[nom masque]:400:rouge E2EPA3:1:[nom masque]:10:- E2EPA4:2:[nom masque]:0:-] |
| 25 | PASS | « EN ATTENTE » de la ligne du jour : « aujourd'hui »  [aujourd'hui] |
| 26 | PASS | Bouton « Valider la saisie (4) » (4 lignes en attente), actif  [Valider la saisie (4)] |
| 27 | PASS | Retrait, 1er clic : « Retirer ? » dans la ligne, aucune fenêtre, rien de retiré  [Retirer ? ; E2EPA1:2:pending E2EPA2:1:pending E2EPA3:1:pending E2EPA4:2:pending] |
| 28 | PASS | Retrait, sans 2e clic : l'icône revient au bout de 5 s, rien de retiré  [E2EPA1:2:pending E2EPA2:1:pending E2EPA3:1:pending E2EPA4:2:pending] |
| 29 | PASS | Retrait, 2e clic : la ligne E2EPA3 est retirée (écran et base), les autres restent  [{"success":true} ; E2EPA1:2:pending E2EPA2:1:pending E2EPA4:2:pending] |
| 30 | PASS | Validation, 1er clic : « Confirmer : retirer 3 lignes du stock ? » dans le bouton, aucune fenêtre, rien de changé  [Confirmer : retirer 3 lignes du stock ?] |
| 31 | PASS | Validation, sans 2e clic : le bouton revient au bout de 5 s, rien de changé  [Valider la saisie (3) ; E2EPA1:2:pending E2EPA2:1:pending E2EPA4:2:pending] |
| 32 | PASS | Validation, 2e clic : message « retiré : 3 »  [Nombre de produit retiré:3] |
| 33 | PASS | Bilan : stock P1 10 → 6 (2 + 2), P2 3 → 2  [6 / 2] |
| 34 | PASS | Bilan : les 3 lignes sont validées (E2EPA1, E2EPA2, E2EPA4), aucune autre ligne d'essai  [E2EPA1:2:delete E2EPA2:1:delete E2EPA4:2:delete] |
| 35 | PASS | Bilan : un mouvement de stock par ligne validée (3), pas plus  [3] |
| 36 | PASS | Bilan : les saisies mises de côté ne sont pas touchées |
| 37 | PASS | Après validation : liste vide, bouton « Valider la saisie » grisé, bas de fenêtre « 0 ligne en attente de validation »  [Valider la saisie ; 0 ligne en attente de validation] |
| 38 | PASS | Une ligne validée ne peut plus être retirée (refus de l'API, ligne intacte)  [{"success":false,"message":"Cette ligne est déjà validée : elle ne peut plus être retirée de la saisie."}] |
| 39 | PASS | Aucune erreur JavaScript  [] |
| 40 | PASS | Données d'essai retirées, stocks, droit et saisies en attente remis |

#### `retours/test-perimes-analyse.js`

Nature : ecran ; familles : rapprochement ; non critique.

Resultat : **PASS**, bilan 17/17 verifications, null s, le 2026-12-09 16:32.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : déc. 2026 sans autre saisie de périmés, avec des ventes  [déc. 2026 / 15360955] |
| 2 | PASS | Le menu ouvre Liste / Analyse, la liste existante dedans |
| 3 | PASS | Liste inchangée : les 4 saisies de déc. 2026 |
| 4 | PASS | Analyse : valeur périmée = quantités × prix de vente  [54685 / 54685] |
| 5 | PASS | Analyse : CA de la période = calcul SQL  [15360955] |
| 6 | PASS | Ratio périmés / CA  [0.36 / 0.36] |
| 7 | PASS | 3 produits, 4 saisies, 10 unités |
| 8 | PASS | Emplacements les plus touchés : 2, triés par valeur, parts = 100 % |
| 9 | PASS | Produit périmé 2 fois : 5 unités  [{"emplacement":"SIROPS RHUME ET GRIPPE","fois":2,"valeur":9900,"libelle":"RALDOL RHUME ENFT 125MG/2,5 SP FL/100ML","part":18.1,"cip":"6445909","quantite":5,"valeurAchat":6560}] |
| 10 | PASS | Par mois : déc. 2026, valeur et CA |
| 11 | PASS | Période à l'envers : refus clair  [La date de début doit précéder la date de fin.] |
| 12 | PASS | Écran Analyse : tuiles valeur périmée, CA, ratio  [54 685 F |
| 13 | PASS | Écran Analyse : emplacements, produits, mois  [déc. 2026] |
| 14 | PASS | Conteneur ajouté à correctifs-affichage.js |
| 15 | PASS | Raccourci « Année N-1 » : analyse recalculée sur la nouvelle période  [01/01/2025 \| 31/12/2025 \| 3 168 472 F Valeur périmée achat : 2 125 368 F 1 250 897 239 F Chiffre d'affaires même période 0,25 % Taux de péremption (périmés / CA) objectif < 0,5 % · 3 168 472 ÷ 1 250 897 239 240 Produits périmés 260 saisie(s) · 460 unité(s) Emplacements les plus touchés] |
| 16 | PASS | Aucun élément en double dans la page (bouton fantôme de la barre)  [0] |
| 17 | PASS | Aucune erreur de page  [] |

#### Tests unitaires et de coherence (Java)

| Classe | Obtenu | Bilan |
|---|---|---|
| SaisiePerimesRechercheCoherenceTest | PASS | 2/2 |
| SaisiePerimeEchecMessageCoherenceTest | PASS | 1/1 |

### Failles et usages malicieux sur le stock : Vert

Risques couverts : Quantite negative ou absurde acceptee, retour ou perime plus grand que le stock, double validation.

#### `validateur/test-rudes-stock.js`

Nature : ecran ; familles : rude, bilan ; critique.

Resultat : **PASS**, bilan 26/26 OK, null s, le 2026-12-09 16:33.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Précondition : huit produits distincts sans lot ni saisie en cours, un grossiste  [5137900 6263030 9999042 3511675 2482959 1667211 1667311 1667271] |
| 2 | PASS | A1. Ligne valable PC −3 (stock 10) ajoutée  [{"msg":"L'opération effectuée avec success","data":{"lgAJUSTEMENTID":"887d9fcf-6b0f-44e9-8b1e-6401c30d2525"},"success":true} ; 14112201518824861593/-3/is_Process] |
| 3 | PASS | A2. Quantité 0 sur PC : aucun effet en base (ligne PC −3 inchangée, aucune autre ligne)  [requête aucune ; 14112201518824861593/-3/is_Process] |
| 4 | PASS | A3. Quantité 0 : refus annoncé à l'écran (message)  [message « Quantité invalide Saisissez une quantité entière différente de 0 : positive pour ajouter au stock, négative pour en retirer. OK » ; requête aucune] |
| 5 | PASS | A4. Lettres « abc » sur PC : aucun effet en base  [requête aucune ; 14112201518824861593/-3/is_Process] |
| 6 | PASS | A5. Lettres « abc » : refus annoncé à l'écran (message)  [message « Quantité invalide Saisissez une quantité entière différente de 0 : positive pour ajouter au stock, négative pour en retirer. OK » ; requête aucune] |
| 7 | PASS | A5b. « +2 » sur PE : quantité acceptée (ligne PE +2)  [message « » ; 14112201518824861593/-3/is_Process ; 14112695422160218128/2/is_Process] |
| 8 | PASS | A6b. PD −8 (stock 10) : ligne acceptée à la saisie  [{"msg":"L'opération effectuée avec success","data":{"lgAJUSTEMENTID":"887d9fcf-6b0f-44e9-8b1e-6401c30d2525"},"success":t ; 14112201518824861593/-3/is_Process ; 14112694519673975036/-8/is_Process ; 14112695422160218128/2/is_Process] |
| 9 | PASS | A6. Stock inchangé avant la clôture  [10/10/10] |
| 10 | PASS | A7. Double clic sur « Clôturer » : une seule clôture envoyée (ou la seconde refusée), clôture acceptée  [PUT envoyés 1 ; {"emplacement":"OFFICINE","msg":"Cloture effectuee, mais 1 ligne(s) N'ONT PAS ete appliquees :<br>- 1667311 TOMMEE TIP SUC CTN FUN 0-6MX2 : stock insuffisant (5 en stock, ajustement de -8)","emplaceme] |
| 11 | PASS | A8. PA −999999 (stock 10) : stock jamais négatif  [stock PA 10 → 10] |
| 12 | PASS | A9. PB −15 (stock 10) : stock jamais négatif  [stock PB 10 → 10] |
| 13 | PASS | A10. PA et PB refusés clairement (message à l'ajout ou à la clôture)  [ajout PA « Stock insuffisant Le stock de ce produit est de 10 : il ne permet pas de retirer 999999 unite(s). Corrigez la quantite avant d'ajouter le produit. OK » ; ajout PB « Stock insuffisant Le stock de ce produit est de 10 : il ne permet pas de retirer 15 unite(s). Corrigez la quantite avant d'ajouter le produit. OK » ; clôture « Cloture partielle Cloture effectuee, mais 1 ligne(s) N'ONT PAS e] |
| 14 | PASS | A10b. PD −8 saisi sur un stock de 10 tombé à 5 avant la clôture : stock jamais négatif, ligne refusée et nommée, aucun mouvement  [stock PD 10 → 5 → 5 ; aucun ; clôture « Cloture partielle Cloture effectuee, mais 1 ligne(s) N'ONT PAS ete appliquees : - 1667311 TOMMEE TIP SUC CTN FUN 0-6MX2 : stock insuffisant (5 en stock, ajustement de -8) OK »] |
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
| 26 | PASS | Données d'essai retirées, stocks remis  [0/0 0/0 0/0 0/0 0/0 0/0 0/0 0/0] |

## Campagne : Transverse

### Sens des mouvements de stock (donnees neuves, tous les sens) : Vert

Risques couverts : Un destockage qui incremente, un stockage qui decremente, une chaine de mouvements rompue.

#### `validateur/test-chaine.js`

Nature : unite ; familles : coherence ; critique.

Resultat : **PASS**, bilan 43/43 OK, null s, le 2026-12-09 17:24.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Temoin Codex : l'ancienne regle ne voit aucune rupture (defaut reproduit)  [0] |
| 2 | PASS | Temoin Codex : la nouvelle regle voit la rupture  [[{"f":"A","e":"1","t":"000002","attendu":[10],"mouvements":["02 10>11","02 10>12"]}]] |
| 3 | PASS | Rupture dans la premiere seconde : vue  [[{"f":"A","e":"1","t":"000001","attendu":[],"mouvements":["01 0>10","02 5>3"]}]] |
| 4 | PASS | Ordre inconnu dans une seconde, chaine continue : aucune rupture  [[]] |
| 5 | PASS | Vente avec deconditionnement automatique (02 releve avant le 05) : aucune rupture  [[]] |
| 6 | PASS | Rupture d'une seconde a l'autre : vue |
| 7 | PASS | Dix mouvements dans une seconde, sortie lue en tete : aucune rupture  [[]] |
| 8 | PASS | Dix mouvements dans une seconde, sortie lue en dernier : aucune rupture |
| 9 | PASS | Dix mouvements dans une seconde avec un trou (7 > 8 absent, 9 > 0) : rupture vue |
| 10 | PASS | Deconditionnement automatique a cheval sur deux secondes : aucune rupture  [[]] |
| 11 | PASS | Deconditionnement automatique a cheval, 02 ecrit la seconde d'avant : aucune rupture  [[]] |
| 12 | PASS | 05 et 02 a plus de 3 secondes l'un de l'autre : rupture vue |
| 13 | PASS | Deux 05 a egale distance de la vente, 05 anterieur lu en premier : aucune rupture  [[]] |
| 14 | PASS | Deux 05 a egale distance de la vente, 05 posterieur lu en premier : aucune rupture (resultat independant de l'ordre)  [[]] |
| 15 | PASS | 05 independant a 3 s d'une vente en depot au debut faux : rupture vue (au-dela de l'ecart reel de 1 s)  [[{"f":"A","e":"1","t":"000005","attendu":[20],"mouvements":["12 10>17"]}]] |
| 16 | PASS | Deconditionnement lie, aller-retour 20 > 19 > 20 avant la vente, une seconde plus tard : aucune rupture  [[]] |
| 17 | PASS | Deconditionnement lie, aller-retour dans la seconde du 05 : aucune rupture  [[]] |
| 18 | PASS | 5 000 chaines continues (secondes partagees, ordre melange) : aucune fausse rupture  [0 ; ] |
| 19 | PASS | 5 000 chaines avec un debut fausse : la rupture est toujours vue  [0 ; ] |
| 20 | PASS | 2 000 chaines denses (jusqu'a 25 mouvements dans une seconde, ordre melange) : aucune fausse rupture  [0 ; ] |
| 21 | PASS | 2 000 chaines denses avec un debut fausse : la rupture est toujours vue  [0] |
| 22 | PASS | Deux deconditionnements concurrents (le 02 de la seconde 3 lie au 05 de la seconde 2, le 12 au 05 de la seconde 3) : aucune rupture  [[]] |
| 23 | PASS | Les memes, lus dans l'ordre inverse : aucune rupture |
| 24 | PASS | Seconde sans ordre possible (0 > 1 et 10 > 11) puis 1 > 2 : 1 rupture(s) dans les deux ordres, memes attendus affiches  [[{"f":"A","e":"1","t":"000001","attendu":[],"mouvements":["01 0>1","01 10>11"]}] / [{"f":"A","e":"1","t":"000001","attendu":[],"mouvements":["01 0>1","01 10>11"]}]] |
| 25 | PASS | Seconde sans ordre possible (0 > 1 et 10 > 11) puis 11 > 12 : 1 rupture(s) dans les deux ordres, memes attendus affiches  [[{"f":"A","e":"1","t":"000001","attendu":[],"mouvements":["01 0>1","01 10>11"]}] / [{"f":"A","e":"1","t":"000001","attendu":[],"mouvements":["01 0>1","01 10>11"]}]] |
| 26 | PASS | Seconde sans ordre possible (0 > 1 et 10 > 11) puis 42 > 43 : 2 rupture(s) dans les deux ordres, memes attendus affiches  [[{"f":"A","e":"1","t":"000001","attendu":[],"mouvements":["01 0>1","01 10>11"]},{"f":"A","e":"1","t":"000002","attendu":[1,11],"mouvements":["01 42>43"]}] / [{"f":"A","e":"1","t":"000001","attendu":[],"mouvements":["01 0>1","01 10>11"]},{"f":"A","e":"1","t":"000002","attendu":[1,11],"mouvements":["0] |
| 27 | PASS | Couple concurrent puis 12 couples isoles : aucune rupture, dans les deux ordres  [0 / 0] |
| 28 | PASS | Couple concurrent puis 13 couples isoles : aucune rupture, dans les deux ordres  [0 / 0] |
| 29 | PASS | Couple concurrent puis 40 couples isoles : aucune rupture, dans les deux ordres  [0 / 0] |
| 30 | PASS | 9 groupes disputes successifs : aucune rupture, dans les deux ordres  [0 / 0] |
| 31 | PASS | 9 groupes disputes, derniere vente faussee : rupture vue |
| 32 | PASS | 30 groupes disputes successifs : aucune rupture, dans les deux ordres  [0 / 0] |
| 33 | PASS | 30 groupes disputes, derniere vente faussee : rupture vue |
| 34 | PASS | 6 couples concurrents identiques dans une seconde : aucune rupture, dans les deux ordres  [[]] |
| 35 | PASS | 10 couples concurrents identiques dans une seconde : aucune rupture, dans les deux ordres  [[]] |
| 36 | PASS | 25 couples concurrents identiques dans une seconde : aucune rupture, dans les deux ordres  [[]] |
| 37 | PASS | Recherche epuisee (borne 0) : rupture rendue et marquee « epuisee »  [[{"f":"A","e":"1","t":"000004","attendu":[20],"mouvements":["12 10>18"],"epuisee":true}]] |
| 38 | PASS | Rupture demontree (sans recherche) : non marquee « epuisee » |
| 39 | PASS | Douze couples identiques sans chaine possible : rupture demontree, non marquee « epuisee »  [[{"f":"A","e":"1","t":"000002","attendu":[10],"mouvements":["02 10>17 (apres ouverture du 05 : 20>17)","02 10>17 (apres ouverture du 05 : 20>17)","02 10>17 (apres ouverture du 05 : 20>17)","02 10>17 (] |
| 40 | PASS | 3 000 jeux d'appariement tires au hasard (1194 avec une chaine possible) : verdict de la regle = essai de tous les appariements  [0 ; ] |
| 41 | PASS | 2 000 chaines avec 4593 deconditionnements automatiques (0 ou 1 s), ordre melange : aucune fausse rupture  [0 ; ] |
| 42 | PASS | Les memes avec un debut fausse : la rupture est toujours vue  [0] |
| 43 | PASS | 5 000 secondes tirees au hasard : fins possibles de la regle = recherche exhaustive  [0 ; ] |

#### `validateur/test-sens-neuf.js`

Nature : unite ; familles : coherence ; critique.

Resultat : **PASS**, bilan 33/33 OK, null s, le 2026-12-09 17:24.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | PASS puis code 1 : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : Regle une","c":true,"d":"ok"},{"n":"Sens des mouvements (donnees neuves) : controle termine sans erreur","c":false,"d":"code 1 ; "},{"n":"Sens des mouvements (donnees neuves) : bilan final = regles affichees","c":false,"d":"aucun bilan final"},{"n":"Sens] |
| 2 | PASS | Aucune regle, code 0 : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : regles jouees","c":false,"d":"aucune sortie"}]] |
| 3 | PASS | PASS et FAIL, code 1 : le FAIL est transmis  [[{"n":"Sens des mouvements (donnees neuves) : Regle une","c":true},{"n":"Sens des mouvements (donnees neuves) : Regle deux","c":false,"d":"ecart"},{"n":"Sens des mouvements (donnees neuves) : bilan final = regles affichees","c":false,"d":"aucun bilan final"},{"n":"Sens des mouvements (donnees neuves] |
| 4 | PASS | Un seul PASS, code 0, deux types attendus (temoin Codex) : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : Une seule regle","c":true},{"n":"Sens des mouvements (donnees neuves) : bilan final = regles affichees","c":false,"d":"aucun bilan final"},{"n":"Sens des mouvements (donnees neuves) : toutes les regles attendues jouees","c":false,"d":"absentes : periode ] |
| 5 | PASS | Sortie complete sans la regle de sens du type 12 attendu : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : toutes les regles attendues jouees","c":false,"d":"absentes : sens du type 12"}]] |
| 6 | PASS | Bilan qui ne compte pas les regles affichees : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : bilan final = regles affichees","c":false,"d":"9/9 OK pour 5/5 affichees"}]] |
| 7 | PASS | Ventes demandees sans regle « Ventes closes » : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : toutes les regles attendues jouees","c":false,"d":"absentes : ventes closes : une transaction de caisse, ventes closes : montant de la transaction, ventes closes : somme des lignes, ventes closes : mouvement par ligne, ventes closes : reglements"}]] |
| 8 | PASS | Ventes demandees, une seule des cinq regles de vente : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : toutes les regles attendues jouees","c":false,"d":"absentes : ventes closes : montant de la transaction, ventes closes : somme des lignes, ventes closes : mouvement par ligne, ventes closes : reglements"}]] |
| 9 | PASS | Type 01 en base, non attendu et sans sa regle de sens : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : toutes les regles attendues jouees","c":false,"d":"absentes : sens du type 01"}]] |
| 10 | PASS | Bilan « ECHEC » sans aucun FAIL, code 0 : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : bilan final = regles affichees","c":false,"d":"10/10 ECHEC pour 10/10 affichees"}]] |
| 11 | PASS | Periode annoncee sans le detail des types en base : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : detail des types en base lisible","c":false,"d":"detail : absent"},{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de sens illisible : PASS  Sens destockage type 12 : fin = debut - \|quantite\| sur] |
| 12 | PASS | Detail des types illisible : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : detail des types en base lisible","c":false,"d":"detail : ??"},{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de sens illisible : PASS  Sens destockage type 12 : fin = debut - \|quantite\| sur 1 m] |
| 13 | PASS | Bilan place avant la derniere regle : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : bilan final = regles affichees","c":false,"d":"aucun bilan final"}]] |
| 14 | PASS | Bilan suivi d'un texte illisible : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : bilan final = regles affichees","c":false,"d":"aucun bilan final"}]] |
| 15 | PASS | Detail des types avec un type en double : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : detail des types en base lisible","c":false,"d":"detail : 12=1 12=1"}]] |
| 16 | PASS | Detail des types avec un compte nul : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : detail des types en base lisible","c":false,"d":"detail : 01=0 12=1"},{"n":"Sens des mouvements (donnees neuves) : toutes les regles attendues jouees","c":false,"d":"absentes : sens du type 01"}]] |
| 17 | PASS | Deux lignes de periode (la seconde mal formee) : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : detail des types en base lisible","c":false,"d":"2 lignes de periode"}]] |
| 18 | PASS | Periode [01=1] mais types joues [01=1 12=1] : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"types joues [01=1 12=1] / periode [01=1] ; type 12 : 1 / periode 0 ; chaine 2 / periode 1"},{"n":"Sens des mouvements (donnees neuves) : toutes les regles attendues jouees","c":false,"d":"absentes : ] |
| 19 | PASS | Periode [12=9] mais regle de sens « sur 1 mouvement(s) » et chaine sur 3 : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"types joues [12=1] / periode [12=9] ; type 12 : 1 / periode 9 ; chaine 1 / periode 9"}]] |
| 20 | PASS | Comptes de sens et de chaine a un format inattendu : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de sens illisible : PASS  Sens destockage type 12 : fin = debut - \|quantite\| pour 9 mouvement(s)  [1 conformes] ; compte de la chaine illisible"}]] |
| 21 | PASS | Texte ajoute apres le compte de sens : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de sens illisible : PASS  Sens destockage type 12 : fin = debut - \|quantite\| sur 1 mouvement(s) et 9 autres non controles  [1 conformes]"}]] |
| 22 | PASS | Seconde ligne de chaine a un autre compte : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"2 lignes de chaine"}]] |
| 23 | PASS | Format synthetique « sens au nom inconnu et au signe contraire », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de sens illisible : PASS  Sens inconnu type 12 : fin = debut + \|quantite\| sur 1 mouvement(s)  [1 conformes]"}]] |
| 24 | PASS | Format synthetique « signe contraire au nom », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de sens illisible : PASS  Sens destockage type 12 : fin = debut + \|quantite\| sur 1 mouvement(s)  [1 conformes]"}]] |
| 25 | PASS | Format synthetique « type de hausse sous le nom destockage », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de sens illisible : PASS  Sens destockage type 01 : fin = debut - \|quantite\| sur 1 mouvement(s)  [1 conformes]"}]] |
| 26 | PASS | Format synthetique « texte entre deux paires de crochets », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de sens illisible : PASS  Sens destockage type 12 : fin = debut - \|quantite\| sur 1 mouvement(s)  [1 conformes]  [1 conformes] texte [x]"}]] |
| 27 | PASS | Format synthetique « regle de sens repetee », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"regle de sens du type 12 en double"}]] |
| 28 | PASS | Format synthetique « libelle de chaine change », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de la chaine illisible"}]] |
| 29 | PASS | Format synthetique « compte de chaine masque », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de la chaine illisible"}]] |
| 30 | PASS | Format synthetique « PASS de sens au detail « en ecart » », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de sens illisible : PASS  Sens destockage type 12 : fin = debut - \|quantite\| sur 1 mouvement(s)  [99 en ecart]"}]] |
| 31 | PASS | Format synthetique « compte de chaine a zero en tete », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de la chaine illisible"}]] |
| 32 | PASS | Format synthetique « PASS de chaine au detail « rupture » », bilan coherent : un echec est transmis  [[{"n":"Sens des mouvements (donnees neuves) : inventaires concordants dans la sortie","c":false,"d":"compte de la chaine illisible"}]] |
| 33 | PASS | Sortie complete, code 0 : toutes les assertions vertes, une par regle  [[]] |

#### `validateur/invariants-base.js` (PORTEE=campagne)

Nature : base ; familles : coherence, bilan ; critique.

Resultat : **PASS**, bilan 9/9 OK, null s, le 2026-12-09 17:24.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | La periode contient des mouvements de stock a juger  [02=81] |
| 2 | PASS | Sens destockage type 02 : fin = debut - \|quantite\| sur 81 mouvement(s)  [81 conformes] |
| 3 | PASS | Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (81 mouvements)  [aucune rupture] |
| 4 | PASS | Ventes closes (45) : une et une seule transaction de caisse chacune  [0 en ecart ] |
| 5 | PASS | Ventes closes : montant de la transaction de caisse = prix de la vente  [0 en ecart ] |
| 6 | PASS | Ventes closes : prix de la vente = somme de ses lignes  [0 en ecart ] |
| 7 | PASS | Ventes closes : chaque ligne vendue a son mouvement de stock (vente) de la meme quantite  [0 en ecart ] |
| 8 | PASS | Ventes closes : somme des reglements = montant paye de la transaction de caisse  [0 en ecart ] |
| 9 | PASS | Aucun stock negatif parmi les produits mouvementes  [0 ] |

#### `validateur/test-nouvelle-officine.js` (SENS=1)

Nature : ecran ; familles : coherence, bilan ; critique.

Resultat : **PASS**, bilan 74/74 OK, null s, le 2026-12-09 17:28.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Precondition : 12 articles modeles simples d'un meme grossiste  [12 modeles, grossiste 51217123167082947316] |
| 2 | PASS | Ouverture : 12 articles neufs a stock 0, avec leur fournisseur, sans aucun mouvement  [a stock 0 12, fournisseurs 12, mouvements 0 ; 9803707=6400 F 9868910=900 F 9810491=500 F 9854714=3800 F 9815666=6200 F 9867356=7800 F 9842752=4900 F 9867494=2500 F 9866472=2200 F 9821899=4400 F 9805524=6100 F 9884720=2100 F] |
| 3 | PASS | Livraison 1 entree en stock par l'ecran (BL de 12 lignes, 320 boites)  [statut is_Closed] |
| 4 | PASS | Jour 1, vente a l'ecran 1 (1 x 9868910) : close, montant = 900 F  [statut is_Closed, prix 900, cloture {"msg":"Opération effectuée avec success","ref":"df4428e1-dde9-4e95-8d29-d4efb9c7b0fd","success":true,"copy":false,"net"] |
| 5 | PASS | Jour 2, vente a l'ecran 2 (3 x 9821899, 2 x 9842752) : close, montant = 23000 F  [statut is_Closed, prix 23000, cloture {"msg":"Opération effectuée avec success","ref":"fcf6c357-502e-4f36-857c-25beecc8f6d0","success":true,"copy":false,"net"] |
| 6 | PASS | Jour 3, vente a l'ecran 3 (3 x 9868910, 3 x 9884720) : close, montant = 9000 F  [statut is_Closed, prix 9000, cloture {"msg":"Opération effectuée avec success","ref":"0291832a-7cc6-4aa5-9fb3-36f309f68aaa","success":true,"copy":false,"net"] |
| 7 | PASS | Livraison 2 entree en stock par l'ecran (BL de 12 lignes, 296 boites)  [statut is_Closed] |
| 8 | PASS | Jour 4, vente a l'ecran 4 (3 x 9866472, 3 x 9805524, 2 x 9854714) : close, montant = 32500 F  [statut is_Closed, prix 32500, cloture {"msg":"Opération effectuée avec success","ref":"8e8a2a7a-0dfe-430d-ae63-04aff15663b1","success":true,"copy":false,"net"] |
| 9 | PASS | Ajustement positif de 3 sur 9805524 accepte  [{"emplacement":"OFFICINE","msg":"L'opération effectuée avec success","emplacementId":"1","zone":"RAYON","success":true,"http":200}] |
| 10 | PASS | Ajustement negatif de 1 sur 9884720 accepte  [{"emplacement":"OFFICINE","msg":"L'opération effectuée avec success","emplacementId":"1","zone":"RAYON","success":true,"http":200}] |
| 11 | PASS | Retour fournisseur de 2 boite(s) de 9866472 valide  [{"msg":"Opération effectuée avec success","success":true,"http":200}] |
| 12 | PASS | Stock de 9803707 en base = grand livre (39)  [base 39] |
| 13 | PASS | Mouvements de 9803707 : nombre et quantite par type = grand livre  [attendu 01:2x48 02:5x9 ; base 01:2x48 02:5x9] |
| 14 | PASS | Chaine des mouvements de 9803707 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>16 16>14 14>46 46>44 44>42 42>40 40>39] |
| 15 | PASS | Stock de 9868910 en base = grand livre (34)  [base 34] |
| 16 | PASS | Mouvements de 9868910 : nombre et quantite par type = grand livre  [attendu 01:2x53 02:10x19 ; base 01:2x53 02:10x19] |
| 17 | PASS | Chaine des mouvements de 9868910 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>34 34>33 33>32 32>31 31>29 29>26 26>23 23>20 20>39 39>37 37>36 36>34] |
| 18 | PASS | Stock de 9810491 en base = grand livre (44)  [base 44] |
| 19 | PASS | Mouvements de 9810491 : nombre et quantite par type = grand livre  [attendu 01:2x55 02:6x15 03:2x4 ; base 01:2x55 02:6x15 03:2x4] |
| 20 | PASS | Chaine des mouvements de 9810491 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>39 39>36 36>33 33>36 36>35 35>36 36>52 52>49 49>46 46>44] |
| 21 | PASS | Stock de 9854714 en base = grand livre (32)  [base 32] |
| 22 | PASS | Mouvements de 9854714 : nombre et quantite par type = grand livre  [attendu 01:2x42 02:4x10 ; base 01:2x42 02:4x10] |
| 23 | PASS | Chaine des mouvements de 9854714 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>21 21>18 18>15 15>36 36>34 34>32] |
| 24 | PASS | Stock de 9815666 en base = grand livre (64)  [base 64] |
| 25 | PASS | Mouvements de 9815666 : nombre et quantite par type = grand livre  [attendu 01:2x69 02:4x7 03:1x2 ; base 01:2x69 02:4x7 03:1x2] |
| 26 | PASS | Chaine des mouvements de 9815666 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>33 33>31 31>30 30>66 66>65 65>62 62>64] |
| 27 | PASS | Stock de 9867356 en base = grand livre (21)  [base 21] |
| 28 | PASS | Mouvements de 9867356 : nombre et quantite par type = grand livre  [attendu 01:2x31 02:7x13 03:1x3 ; base 01:2x31 02:7x13 03:1x3] |
| 29 | PASS | Chaine des mouvements de 9867356 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>15 15>13 13>10 10>13 13>11 11>10 10>26 26>25 25>24 24>21] |
| 30 | PASS | Stock de 9842752 en base = grand livre (44)  [base 44] |
| 31 | PASS | Mouvements de 9842752 : nombre et quantite par type = grand livre  [attendu 01:2x52 02:6x11 03:1x3 ; base 01:2x52 02:6x11 03:1x3] |
| 32 | PASS | Chaine des mouvements de 9842752 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>27 27>26 26>23 23>21 21>20 20>17 17>42 42>41 41>44] |
| 33 | PASS | Stock de 9867494 en base = grand livre (55)  [base 55] |
| 34 | PASS | Mouvements de 9867494 : nombre et quantite par type = grand livre  [attendu 01:2x69 02:7x14 ; base 01:2x69 02:7x14] |
| 35 | PASS | Chaine des mouvements de 9867494 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>37 37>34 34>33 33>32 32>30 30>62 62>61 61>58 58>55] |
| 36 | PASS | Stock de 9866472 en base = grand livre (35)  [base 35] |
| 37 | PASS | Mouvements de 9866472 : nombre et quantite par type = grand livre  [attendu 01:2x54 02:8x19 03:1x2 09:1x2 ; base 01:2x54 02:8x19 03:1x2 09:1x2] |
| 38 | PASS | Chaine des mouvements de 9866472 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>30 30>28 28>27 27>25 25>22 22>46 46>43 43>40 40>42 42>39 39>37 37>35] |
| 39 | PASS | Stock de 9821899 en base = grand livre (43)  [base 43] |
| 40 | PASS | Mouvements de 9821899 : nombre et quantite par type = grand livre  [attendu 01:2x49 02:4x9 03:1x3 ; base 01:2x49 02:4x9 03:1x3] |
| 41 | PASS | Chaine des mouvements de 9821899 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>30 30>27 27>25 25>22 22>21 21>40 40>43] |
| 42 | PASS | Stock de 9805524 en base = grand livre (27)  [base 27] |
| 43 | PASS | Mouvements de 9805524 : nombre et quantite par type = grand livre  [attendu 01:2x36 02:8x16 03:2x4 08:1x3 ; base 01:2x36 02:8x16 03:2x4 08:1x3] |
| 44 | PASS | Chaine des mouvements de 9805524 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>15 15>14 14>11 11>10 10>7 7>8 8>7 7>28 28>25 25>24 24>27 27>24 24>27] |
| 45 | PASS | Stock de 9884720 en base = grand livre (42)  [base 42] |
| 46 | PASS | Mouvements de 9884720 : nombre et quantite par type = grand livre  [attendu 01:2x58 02:8x17 03:1x2 07:1x1 ; base 01:2x58 02:8x17 03:1x2 07:1x1] |
| 47 | PASS | Chaine des mouvements de 9884720 : debut de chaque mouvement = fin du precedent, de 0 au stock final  [0>23 23>22 22>20 20>22 22>19 19>16 16>51 51>50 50>48 48>46 46>43 43>42] |
| 48 | PASS | Sens des mouvements (donnees neuves) : La periode contient des mouvements de stock a juger  [01=24 02=77 03=10 07=1 08=1 09=1] |
| 49 | PASS | Sens des mouvements (donnees neuves) : Tous les sens joues par le test sont en base (01, 02, 03, 07, 08, 09)  [01=24 02=77 03=10 07=1 08=1 09=1] |
| 50 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 01 : fin = debut + \|quantite\| sur 24 mouvement(s)  [24 conformes] |
| 51 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 03 : fin = debut + \|quantite\| sur 10 mouvement(s)  [10 conformes] |
| 52 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 08 : fin = debut + \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 53 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 02 : fin = debut - \|quantite\| sur 77 mouvement(s)  [77 conformes] |
| 54 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 07 : fin = debut - \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 55 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 09 : fin = debut - \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 56 | PASS | Sens des mouvements (donnees neuves) : Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (114 mouvements)  [aucune rupture] |
| 57 | PASS | Sens des mouvements (donnees neuves) : Ventes closes (40) : une et une seule transaction de caisse chacune  [0 en ecart ] |
| 58 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : montant de la transaction de caisse = prix de la vente  [0 en ecart ] |
| 59 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : prix de la vente = somme de ses lignes  [0 en ecart ] |
| 60 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : chaque ligne vendue a son mouvement de stock (vente) de la meme quantite  [0 en ecart ] |
| 61 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : somme des reglements = montant paye de la transaction de caisse  [0 en ecart ] |
| 62 | PASS | Sens des mouvements (donnees neuves) : Aucun stock negatif parmi les produits mouvementes  [0 ] |
| 63 | PASS | Fiche article a l'ecran, 9803707 : stock affiche = grand livre (39)  [stock de la ligne 39 ; ligne «  9803707 ZZNO088880 ARTICLE 01 6.400 4.480 0 39RAY 39 0 0 COMPRIMES  »] |
| 64 | PASS | Fiche article a l'ecran, 9842752 : stock affiche = grand livre (44)  [stock de la ligne 44 ; ligne «  9842752 ZZNO088880 ARTICLE 07 (C) 4.900 3.430 0 44RAY 44 1 1 SIROPS ANTIANEMIQUES  »] |
| 65 | PASS | Fiche article a l'ecran, 9884720 : stock affiche = grand livre (42)  [stock de la ligne 42 ; ligne «  9884720 ZZNO088880 ARTICLE 12 (B) 2.100 1.470 0 42RAY 42 5 3 SOLUTIONS EXTERNES  »] |
| 66 | PASS | Caisse : chaque vente (35) a une seule transaction, de son montant  [total 469900 F] |
| 67 | PASS | Vendeur 11106152657364136890 : ses 13 ventes au comptant portent son nom  [13 / 13] |
| 68 | PASS | Vendeur 11106142474297439593 : ses 9 ventes au comptant portent son nom  [9 / 9] |
| 69 | PASS | Vendeur 11106159557277026375 : ses 7 ventes au comptant portent son nom  [7 / 7] |
| 70 | PASS | Ventes assurance (7) : part du tiers payant = 70 % de la base, part client = reste  [18600=13020+5580 4900=3430+1470 23100=16170+6930 4300=3010+1290 14000=9800+4200 13800=9660+4140 7600=5320+2280] |
| 71 | PASS | Activite simulee  [40 ventes (4 a l'ecran, 7 assurance), 5 annulees, 2 livraisons, en 137 s] |
| 72 | PASS | Aucune erreur JavaScript  [] |
| 73 | PASS | Jeu d'essai retiré (ventes, clients, tiers payants, factures), stocks et paramètres remis  [ventes restantes 0] |
| 74 | PASS | Nouvelle officine retiree (articles, livraisons, lots, mouvements, retours, perimes, ajustements) |

#### `validateur/test-deconditionnement-fiche.js` (SENS=1)

Nature : ecran ; familles : coherence, bilan ; critique.

Resultat : **PASS**, bilan 35/35 OK, null s, le 2026-12-09 17:29.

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
| 24 | PASS | R3. Suivi de la boîte (jour) : stock final = base, « Décond Boite CH » = boîtes déconditionnées (5)  [{"lignes":[{"date":"09/12/2026","debut":5,"fin":0,"decSortant":5,"decEntrant":0}],"decondSortant":5,"decondEntrant":0,"id":"window-1211"} base 0] |
| 25 | PASS | R4. Suivi de la boîte : stock de début du jour = 5 (avant le test)  [[{"date":"09/12/2026","debut":5,"fin":0,"decSortant":5,"decEntrant":0}]] |
| 26 | PASS | R5. Suivi du détail (jour) : stock final = base, « Décond. Detail » = détails entrés (250)  [{"lignes":[{"date":"09/12/2026","debut":2,"fin":252,"decSortant":0,"decEntrant":250}],"decondSortant":0,"decondEntrant":250,"id":"window-1270"} base 252] |
| 27 | PASS | R6. Suivi du détail : stock de début du jour = 2 (avant le test)  [[{"date":"09/12/2026","debut":2,"fin":252,"decSortant":0,"decEntrant":250}]] |
| 28 | PASS | Sens des mouvements (donnees neuves) : La periode contient des mouvements de stock a juger  [05=3 06=3] |
| 29 | PASS | Sens des mouvements (donnees neuves) : Tous les sens joues par le test sont en base (05, 06)  [05=3 06=3] |
| 30 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 05 : fin = debut + \|quantite\| sur 3 mouvement(s)  [3 conformes] |
| 31 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 06 : fin = debut - \|quantite\| sur 3 mouvement(s)  [3 conformes] |
| 32 | PASS | Sens des mouvements (donnees neuves) : Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (6 mouvements)  [aucune rupture] |
| 33 | PASS | Sens des mouvements (donnees neuves) : Aucun stock negatif parmi les produits mouvementes  [0 ] |
| 34 | PASS | Aucune erreur JavaScript  [] |
| 35 | PASS | Données d'essai retirées, stocks et réglage remis  [5\|5 / 5\|5 ; 2\|2 / 2\|2] |

#### `securite/test-vente-depot-cloture.js` (SENS=1)

Nature : ecran ; familles : coherence, bilan ; critique.

Resultat : **PASS**, bilan 16/16 OK, null s, le 2026-12-09 17:29.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Dépôt choisi  [DEPOT E2E CLOTURE (type 2)] |
| 2 | PASS | Article ajouté à la vente en dépôt  [bb50c129-cd0e-4d11-9ecf-d0ba1b5d757f] |
| 3 | PASS | « Terminer la vente » : vente en dépôt terminée par l'utilisateur connecté, aucun refus du serveur  [is_Closed\|e2e \| réponses 200 \| Impression du ticketVoulez-vous imprimer le ticket ?OKOuiNonAnnuler] |
| 4 | PASS | Sens des mouvements (donnees neuves) : La periode contient des mouvements de stock a juger  [01=1 12=1] |
| 5 | PASS | Sens des mouvements (donnees neuves) : Tous les sens joues par le test sont en base (12)  [01=1 12=1] |
| 6 | PASS | Sens des mouvements (donnees neuves) : Sens stockage type 01 : fin = debut + \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 7 | PASS | Sens des mouvements (donnees neuves) : Sens destockage type 12 : fin = debut - \|quantite\| sur 1 mouvement(s)  [1 conformes] |
| 8 | PASS | Sens des mouvements (donnees neuves) : Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (2 mouvements)  [aucune rupture] |
| 9 | PASS | Sens des mouvements (donnees neuves) : Ventes closes (1) : une et une seule transaction de caisse chacune  [0 en ecart ] |
| 10 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : montant de la transaction de caisse = prix de la vente  [0 en ecart ] |
| 11 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : prix de la vente = somme de ses lignes  [0 en ecart ] |
| 12 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : chaque ligne vendue a son mouvement de stock (vente) de la meme quantite  [0 en ecart ] |
| 13 | PASS | Sens des mouvements (donnees neuves) : Ventes closes : somme des reglements = montant paye de la transaction de caisse  [0 en ecart ] |
| 14 | PASS | Sens des mouvements (donnees neuves) : Aucun stock negatif parmi les produits mouvementes  [0 ] |
| 15 | PASS | Aucune erreur JavaScript  [] |
| 16 | PASS | Vente retirée, stock remis |

### Activite globale d'une officine (plusieurs postes en meme temps) : Vert

Risques couverts : Erreur serveur ou blocage quand plusieurs caisses vendent les memes articles, ventes perdues.

#### `validateur/test-activite-officine.js` (PALIERS=1,4, DUREE_PALIER=240)

Nature : ecran ; familles : rude, delai ; critique.

Resultat : **PASS**, bilan 9/9 OK, 504 s, le 2026-12-09 17:43.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | La simulation d'officine s'est deroulee jusqu'au bout (synthese ecrite)  [code 0] |
| 2 | PASS | 1 poste(s) : des ventes terminees a l'ecran  [12 ventes en 253 s (170/h)] |
| 3 | PASS | 1 poste(s) : aucune erreur (5xx, requete echouee, erreur JavaScript, message d'erreur, geste bloque)  [0 erreur(s) ] |
| 4 | PASS | 1 poste(s) : aucun interblocage MariaDB  [interblocages 0, attentes de verrou 2] |
| 5 | PASS | 1 poste(s) : aucun geste en echec  [connexion n=1 echecs 0 mediane 1983 ms max 1983 ms ; caisse : article ajouté n=21 echecs 0 mediane 819 ms max 6786 ms ; caisse : vente terminée n=12 echecs 0 mediane 2352 ms max 2768 ms] |
| 6 | PASS | 4 poste(s) : des ventes terminees a l'ecran  [32 ventes en 250 s (461/h)] |
| 7 | PASS | 4 poste(s) : aucune erreur (5xx, requete echouee, erreur JavaScript, message d'erreur, geste bloque)  [0 erreur(s) ] |
| 8 | PASS | 4 poste(s) : aucun interblocage MariaDB  [interblocages 0, attentes de verrou 2] |
| 9 | PASS | 4 poste(s) : aucun geste en echec  [connexion n=4 echecs 0 mediane 2059 ms max 2610 ms ; caisse : article ajouté n=64 echecs 0 mediane 6550 ms max 6865 ms ; fiche article : ouverture n=1 echecs 0 mediane 2088 ms max 2088 ms ; fiche article : recherche n=34 echecs 0 mediane 348 ms max 772 ms ; fiche article : aperçu n=34 echecs 0 mediane 91 ms max 213 ms ; caisse : vente terminée n=32 echecs 0 mediane 1761 ms max 3872 ms] |

### Parcours de tous les ecrans du menu, erreurs JavaScript : Vert

Risques couverts : Ecran qui ne s'ouvre pas ou se dessine vide, erreur JavaScript, erreur serveur 500.

#### `recette/recette-ecrans.js`

Nature : ecran ; familles : ergonomie, non-regression, delai ; non critique.

Resultat : **PASS**, bilan 246/246 OK, null s, le 2026-12-09 17:12.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | SERVICE CLIENT > Ouverture/clôture caisse  [ouvert par le menu, chargé en 1.8 s] |
| 2 | PASS | SERVICE CLIENT > Attribution fonds de caisse  [ouvert par le menu, chargé en 2.0 s] |
| 3 | PASS | SERVICE CLIENT > Ouverture de Caisse  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.6 s] |
| 4 | PASS | SERVICE CLIENT > Liste des ventes dépots  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.2 s] |
| 5 | PASS | SERVICE CLIENT > Pre-vente  [ouvert par le menu, chargé en 1.4 s] |
| 6 | PASS | SERVICE CLIENT > Vente dépôt  [ouvert par le menu, chargé en 1.7 s] |
| 7 | PASS | SERVICE CLIENT > Ventes  [ouvert par le menu, chargé en 2.0 s] |
| 8 | PASS | SERVICE CLIENT > Vente terminées  [ouvert par le menu, chargé en 2.5 s] |
| 9 | PASS | SERVICE CLIENT > Analyse Posologie  [ouvert par le menu, chargé en 1.7 s] |
| 10 | PASS | SERVICE CLIENT > Cloture de Caisse  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.2 s, 1 écriture(s) interceptée(s)] |
| 11 | PASS | SERVICE CLIENT > Liste des ventes annulées  [ouvert par le menu, chargé en 1.6 s, 1 écriture(s) interceptée(s)] |
| 12 | PASS | SERVICE CLIENT > Proforma  [ouvert par le menu, chargé en 1.8 s] |
| 13 | PASS | SERVICE CLIENT > Registre des produits ratés  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s, 1 écriture(s) interceptée(s)] |
| 14 | PASS | SERVICE CLIENT > Suivi dossier client  [ouvert par le menu, chargé en 2.1 s] |
| 15 | PASS | SERVICE CLIENT > Rappels traitement  [ouvert par le menu, chargé en 2.2 s] |
| 16 | PASS | SERVICE CLIENT > Points fidélité  [ouvert par le menu, chargé en 2.9 s, 1 écriture(s) interceptée(s)] |
| 17 | PASS | SERVICE CLIENT > Liste des avoirs  [ouvert par le menu, chargé en 2.9 s] |
| 18 | PASS | SERVICE CLIENT > Historique ordonnancier  [ouvert par le menu, chargé en 2.0 s] |
| 19 | PASS | SERVICE CLIENT > Ordonnancier  [ouvert par le menu, chargé en 1.4 s] |
| 20 | PASS | SERVICE CLIENT > Ventes unités gratuites  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 13.1 s] |
| 21 | PASS | SERVICE CLIENT > Tickets monnaie  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.1 s, 1 écriture(s) interceptée(s)] |
| 22 | PASS | SERVICE CLIENT > Ventes en cours de saisie et saisies interrompues  [ouvert par le menu, chargé en 1.4 s] |
| 23 | PASS | SERVICE CLIENT > Contre-indications  [ouvert par le menu, chargé en 1.8 s] |
| 24 | PASS | SERVICE CLIENT > Produits rétirés et ventes abandonnées  [ouvert par le menu, chargé en 1.7 s] |
| 25 | PASS | SERVICE CLIENT > Journal des ventes en saisie  [ouvert par le menu, chargé en 2.1 s] |
| 26 | PASS | GESTION COURANTE > Liste des Bons par Organisme  [ouvert par le menu, chargé en 2.6 s] |
| 27 | PASS | GESTION COURANTE > Ticket Z  [ouvert par le menu, chargé en 1.5 s, 1 écriture(s) interceptée(s)] |
| 28 | PASS | GESTION COURANTE > Mouvements de Caisse  [ouvert par le menu, chargé en 1.5 s] |
| 29 | PASS | GESTION COURANTE > Visualisation de la caisse  [ouvert par le menu, chargé en 1.9 s] |
| 30 | PASS | GESTION COURANTE > Liste de Caisse  [ouvert par le menu, chargé en 1.9 s] |
| 31 | PASS | GESTION COURANTE > Gestion Caisse  [ouvert par le menu, chargé en 1.7 s, 1 écriture(s) interceptée(s)] |
| 32 | PASS | GESTION COURANTE > Balance Vente/Caisse2  [ouvert par le menu, chargé en 1.8 s] |
| 33 | PASS | GESTION COURANTE > Balance Depot  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.5 s] |
| 34 | PASS | GESTION COURANTE > Point Caisse Depot  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 35 | PASS | GESTION COURANTE > Balance para  [ouvert par le menu, chargé en 1.4 s] |
| 36 | PASS | GESTION COURANTE > Liste des bons  [ouvert par le menu, chargé en 1.7 s] |
| 37 | PASS | GESTION COURANTE > Caisse/recette  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 13.1 s] |
| 38 | PASS | GESTION COURANTE > Liste des articles vendus récap  [ouvert par le menu, chargé en 1.5 s] |
| 39 | PASS | GESTION COURANTE > Liste des articles vendus  [ouvert par le menu, chargé en 1.8 s] |
| 40 | PASS | GESTION COURANTE > Mouchard prix de vente  [ouvert par le menu, chargé en 1.4 s] |
| 41 | PASS | FACTURATION > Gestion des différés  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.4 s] |
| 42 | PASS | FACTURATION > Liste des Différés Client  [ouvert par le menu, chargé en 2.6 s, 1 écriture(s) interceptée(s)] |
| 43 | PASS | FACTURATION > Liste des Reglements  [ouvert par le menu, chargé en 1.9 s] |
| 44 | PASS | FACTURATION > Factures  [ouvert par le menu, chargé en 1.9 s] |
| 45 | PASS | FACTURATION > Liste des dossiers en attente de facturation  [ouvert par le menu, chargé en 2.0 s] |
| 46 | PASS | FACTURATION > Le récapitulatif par compte organisme  [ouvert par le menu, chargé en 3.3 s] |
| 47 | PASS | FACTURATION > Factures Compagnies Ass  [ouvert par le menu, chargé en 1.5 s] |
| 48 | PASS | FACTURATION > Factures provisoires  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.4 s] |
| 49 | PASS | FACTURATION > Modèle de facture  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 50 | PASS | FACTURATION > En-tête des factures  [ouvert par le menu, chargé en 1.3 s] |
| 51 | PASS | FACTURATION > Suivi des bons  [ouvert par le menu, chargé en 1.8 s] |
| 52 | PASS | FACTURATION > Createur de modeles de facture  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.5 s] |
| 53 | PASS | GESTION DES TIERS-PAYANTS > Balance agée détaillée  [ouvert par le menu, chargé en 1.6 s] |
| 54 | PASS | GESTION DES TIERS-PAYANTS > Groupe et Compagnie d'Ass  [ouvert par le menu, chargé en 1.4 s] |
| 55 | PASS | GESTION DES TIERS-PAYANTS > Emplacements/Depot  [ouvert par le menu, chargé en 2.4 s] |
| 56 | PASS | GESTION DES TIERS-PAYANTS > Gestion des litiges  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.2 s, 1 écriture(s) interceptée(s)] |
| 57 | PASS | GESTION DES TIERS-PAYANTS > Liste des tiers payants désactivés  [ouvert par le menu, chargé en 1.3 s] |
| 58 | PASS | GESTION DES TIERS-PAYANTS > Balance agée récapitulatif  [ouvert par le menu, chargé en 4.0 s] |
| 59 | PASS | GESTION DES TIERS-PAYANTS > Liste des clients désactivés  [ouvert par le menu, chargé en 1.8 s] |
| 60 | PASS | GESTION DES TIERS-PAYANTS > Type tiers-payants  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 12.8 s] |
| 61 | PASS | GESTION DES TIERS-PAYANTS > Taux Rembourssement  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.9 s] |
| 62 | PASS | GESTION DES TIERS-PAYANTS > Dossiers Tiers-payants  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.9 s] |
| 63 | PASS | GESTION DES TIERS-PAYANTS > Grille de Remise  [ouvert par le menu, chargé en 2.3 s] |
| 64 | PASS | GESTION DES TIERS-PAYANTS > Regimes Caisse  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 12.4 s, 1 écriture(s) interceptée(s)] |
| 65 | PASS | GESTION DES TIERS-PAYANTS > Remises  [ouvert par le menu, chargé en 2.2 s] |
| 66 | PASS | GESTION DES TIERS-PAYANTS > Tiers-payants  [ouvert par le menu, chargé en 1.4 s] |
| 67 | PASS | GESTION DES TIERS-PAYANTS > Clients  [ouvert par le menu, chargé en 1.6 s, 1 écriture(s) interceptée(s)] |
| 68 | PASS | GESTION DES TIERS-PAYANTS > Societes  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 12.3 s] |
| 69 | PASS | GESTION DES TIERS-PAYANTS > Gerer les tp a exclure  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.1 s] |
| 70 | PASS | GESTION DES TIERS-PAYANTS > Retour carnet dépôt  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.1 s] |
| 71 | PASS | GESTION DES TIERS-PAYANTS > Tiers-payants exclus  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 72 | PASS | GESTION DES TIERS-PAYANTS > Depot carnet  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s, 1 écriture(s) interceptée(s)] |
| 73 | PASS | GESTION DES TIERS-PAYANTS > Gestion carnet dépôt  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.1 s] |
| 74 | PASS | GESTION DES TIERS-PAYANTS > Balance Vente/Caisse carnet  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.2 s] |
| 75 | PASS | GESTION DES TIERS-PAYANTS > Cautions  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 76 | PASS | GESTION DES TIERS-PAYANTS > Gestion depots extensions  [ouvert par le menu, chargé en 1.9 s] |
| 77 | PASS | GESTION DES TIERS-PAYANTS > Catégorie Client  [ouvert par le menu, chargé en 2.7 s] |
| 78 | PASS | MENU PHARMACIEN > Ventes modifiées  [ouvert par le menu, chargé en 1.5 s] |
| 79 | PASS | MENU PHARMACIEN > Fichier Journal  [ouvert par le menu, chargé en 1.9 s] |
| 80 | PASS | MENU PHARMACIEN > Articles en sur-stock  [ouvert par le menu, chargé en 1.5 s] |
| 81 | PASS | MENU PHARMACIEN > Synchronisations des terminaux  [ouvert par le menu, chargé en 1.8 s] |
| 82 | PASS | MENU PHARMACIEN > Gestion des surstocks  [ouvert par le menu, chargé en 1.5 s] |
| 83 | PASS | GESTION DES PROMOTIONS > Promotions  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 21.1 s, 1 écriture(s) interceptée(s)] |
| 84 | PASS | GESTION DES PROMOTIONS > Historique des Promotions  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 21.0 s] |
| 85 | PASS | GESTION DES COMMANDES > Suggestion de reappro.  [ouvert par le menu, chargé en 1.3 s] |
| 86 | PASS | GESTION DES COMMANDES > Prévisions  [ouvert par le menu, chargé en 2.3 s] |
| 87 | PASS | GESTION DES COMMANDES > Commande en cours  [ouvert par le menu, chargé en 1.6 s, 1 écriture(s) interceptée(s)] |
| 88 | PASS | GESTION DES COMMANDES > Péremptions courtes  [ouvert par le menu, chargé en 1.5 s] |
| 89 | PASS | GESTION DES COMMANDES > Proposition Commande  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.1 s, 1 écriture(s) interceptée(s)] |
| 90 | PASS | GESTION DES COMMANDES > Pré-saisie des BL  [ouvert par le menu, chargé en 1.4 s] |
| 91 | PASS | GESTION DES COMMANDES > Transaction Commande  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.5 s, 2 écriture(s) interceptée(s)] |
| 92 | PASS | GESTION DES COMMANDES > Extranets grossistes  [ouvert par le menu, chargé en 1.7 s] |
| 93 | PASS | GESTION DES COMMANDES > Gestion des entrées  [ouvert par le menu, chargé en 2.3 s] |
| 94 | PASS | GESTION DES COMMANDES > Liste des ruptures  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.6 s] |
| 95 | PASS | GESTION DES COMMANDES > Correspondance grossistes  [ouvert par le menu, chargé en 6.0 s] |
| 96 | PASS | GESTION DES COMMANDES > Pointer BL et avoirs  [ouvert par le menu, chargé en 1.5 s] |
| 97 | PASS | GESTION DES COMMANDES > Etat de contrôle Achats  [ouvert par le menu, chargé en 1.6 s] |
| 98 | PASS | GESTION DES COMMANDES > Retour fournisseur  [ouvert par le menu, chargé en 1.6 s] |
| 99 | PASS | GESTION DES COMMANDES > Evaluation des Offres de Prix  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.9 s, 1 écriture(s) interceptée(s)] |
| 100 | PASS | GESTION DES COMMANDES > Etat de control annuel  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 101 | PASS | GESTION DES COMMANDES > Unites Gratuites  [ouvert par le menu, chargé en 1.9 s] |
| 102 | PASS | GESTION DES COMMANDES > Liste des Lots  [ouvert par le menu, chargé en 1.6 s] |
| 103 | PASS | GESTION DES COMMANDES > Achats mensuels par grossiste  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.3 s, 1 écriture(s) interceptée(s)] |
| 104 | PASS | GESTION DU STOCK > Fiche Article  [ouvert par le menu, chargé en 1.3 s] |
| 105 | PASS | GESTION DU STOCK > Gestion des doublons  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s, 1 écriture(s) interceptée(s)] |
| 106 | PASS | GESTION DU STOCK > Détails  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 10.9 s, 1 écriture(s) interceptée(s)] |
| 107 | PASS | GESTION DU STOCK > Retour dépot  [ouvert par le menu, chargé en 1.5 s] |
| 108 | PASS | GESTION DU STOCK > Produits  [ouvert par le menu, chargé en 1.6 s] |
| 109 | PASS | GESTION DU STOCK > Liste Articles Désactivés  [ouvert par le menu, chargé en 1.7 s] |
| 110 | PASS | GESTION DU STOCK > Produits par code géo  [ouvert par le menu, chargé en 1.7 s] |
| 111 | PASS | GESTION DU STOCK > Suivi mouvement article2  [ouvert par le menu, chargé en 2.4 s] |
| 112 | PASS | GESTION DU STOCK > Suivi mouvement article  [ouvert par le menu, chargé en 2.0 s] |
| 113 | PASS | GESTION DU STOCK > Point détaillé entrée/ sortie  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.1 s] |
| 114 | PASS | GESTION DU STOCK > Kits  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s, 2 écriture(s) interceptée(s)] |
| 115 | PASS | GESTION DU STOCK > Evaluation des ventes  [ouvert par le menu, chargé en 2.5 s] |
| 116 | PASS | GESTION DU STOCK > Articles Mouvementés  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.4 s] |
| 117 | PASS | GESTION DU STOCK > Articles invendus  [ouvert par le menu, chargé en 1.3 s] |
| 118 | PASS | GESTION DU STOCK > Gamme produits  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.4 s] |
| 119 | PASS | GESTION DU STOCK > Etat de stock  [ouvert par le menu, chargé en 1.2 s] |
| 120 | PASS | GESTION DU STOCK > Laboratoire produits  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.4 s] |
| 121 | PASS | GESTION DU STOCK > Travaux d'Inventaire  [ouvert par le menu, chargé en 1.2 s] |
| 122 | PASS | GESTION DU STOCK > Mise à jour produits  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.4 s] |
| 123 | PASS | GESTION DU STOCK > LISTE DES PRODUITS ANNULES EN INVENTAIRE  [ouvert par le menu, chargé en 1.2 s, 1 écriture(s) interceptée(s)] |
| 124 | PASS | GESTION DU STOCK > Ajustement du Stock  [ouvert par le menu, chargé en 1.7 s, 1 écriture(s) interceptée(s)] |
| 125 | PASS | GESTION DU STOCK > Comparaison stock article  [ouvert par le menu, chargé en 1.7 s] |
| 126 | PASS | GESTION DU STOCK > Statistique des ventes produit  [ouvert par le menu, chargé en 1.7 s] |
| 127 | PASS | GESTION DU STOCK > Saisie de produits périmés  [ouvert par le menu, chargé en 1.7 s] |
| 128 | PASS | GESTION DU STOCK > Gestion des périmés  [ouvert par le menu, chargé en 2.3 s] |
| 129 | PASS | GESTION DU STOCK > Périmés rétirés du stock  [ouvert par le menu, chargé en 2.0 s] |
| 130 | PASS | GESTION DU STOCK > Recherche produits perimes  [ouvert par le menu, chargé en 1.7 s] |
| 131 | PASS | GESTION DU STOCK > Étiquettage Pro  [ouvert par le menu, chargé en 1.7 s] |
| 132 | PASS | GESTION DU STOCK > Gestion étiquette  [ouvert par le menu, chargé en 1.6 s] |
| 133 | PASS | GESTION DU STOCK > Valorisation du stock  [ouvert par le menu, chargé en 1.8 s] |
| 134 | PASS | GESTION DU STOCK > Gestion des réserves  [ouvert par le menu, chargé en 1.7 s] |
| 135 | PASS | GESTION DU STOCK > Optimisation quantite  [ouvert par le menu, chargé en 2.0 s] |
| 136 | PASS | GESTION DU STOCK > Gerer Code Gestion  [ouvert par le menu, chargé en 2.0 s] |
| 137 | PASS | GESTION DU STOCK > Evolution Stock  [ouvert par le menu, chargé en 1.4 s] |
| 138 | PASS | GESTION DU STOCK > Set valorisation  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.1 s] |
| 139 | PASS | GESTION DU STOCK > Suivi mouvement article complet  [ouvert par le menu, chargé en 1.3 s] |
| 140 | PASS | PARAMETRAGES > Identification Pharmacie  [ouvert par le menu, chargé en 1.6 s] |
| 141 | PASS | PARAMETRAGES > Gestion des devises  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.1 s, 1 écriture(s) interceptée(s)] |
| 142 | PASS | PARAMETRAGES > Menu personnel  [ouvert par le menu, chargé en 4.7 s] |
| 143 | PASS | PARAMETRAGES > Paramétrage général  [ouvert par le menu, chargé en 1.4 s] |
| 144 | PASS | PARAMETRAGES > Gerer Etat Article  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s, 1 écriture(s) interceptée(s)] |
| 145 | PASS | PARAMETRAGES > Gerer Categorie Ayant Droit  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.3 s] |
| 146 | PASS | PARAMETRAGES > Gerer Fiche Societe  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.3 s] |
| 147 | PASS | PARAMETRAGES > Gerer Type Risque  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.3 s] |
| 148 | PASS | PARAMETRAGES > Gerer medecin  [ouvert par le menu, chargé en 1.5 s] |
| 149 | PASS | PARAMETRAGES > Gerer Escompte Societe  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.6 s] |
| 150 | PASS | PARAMETRAGES > Gerer Motif Retour  [ouvert par le menu, chargé en 1.5 s] |
| 151 | PASS | PARAMETRAGES > Gerer Ville  [ouvert par le menu, chargé en 2.0 s] |
| 152 | PASS | PARAMETRAGES > Gerer Contre Indication  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s, 1 écriture(s) interceptée(s)] |
| 153 | PASS | PARAMETRAGES > Gerer Centre Payeur  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.3 s] |
| 154 | PASS | PARAMETRAGES > Gerer workflow remise  [ouvert par le menu, chargé en 1.5 s] |
| 155 | PASS | PARAMETRAGES > Emplacement  [ouvert par le menu, chargé en 1.7 s] |
| 156 | PASS | PARAMETRAGES > Gerer Tranche  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s] |
| 157 | PASS | PARAMETRAGES > Gerer Specialite Medecin  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.3 s] |
| 158 | PASS | PARAMETRAGES > Gerer Risques  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 159 | PASS | PARAMETRAGES > Gerer Famille  [ouvert par le menu, chargé en 1.2 s] |
| 160 | PASS | PARAMETRAGES > Gerer les DCI  [ouvert par le menu, chargé en 1.9 s, 1 écriture(s) interceptée(s)] |
| 161 | PASS | PARAMETRAGES > Gerer Forme Article  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s] |
| 162 | PASS | PARAMETRAGES > Gerer Type Societe  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s, 1 écriture(s) interceptée(s)] |
| 163 | PASS | PARAMETRAGES > Mode de règlements  [ouvert par le menu, chargé en 1.3 s] |
| 164 | PASS | PARAMETRAGES > Gerer Ayant Droit  [ouvert par le menu, chargé en 1.7 s] |
| 165 | PASS | PARAMETRAGES > Gerer Type Remise  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s] |
| 166 | PASS | PARAMETRAGES > Groupe famille  [ouvert par le menu, chargé en 1.9 s] |
| 167 | PASS | PARAMETRAGES > Groupe grossistes  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.4 s] |
| 168 | PASS | PARAMETRAGES > Motifs règlément  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s, 1 écriture(s) interceptée(s)] |
| 169 | PASS | PARAMETRAGES > Gerer Grossistes  [ouvert par le menu, chargé en 1.3 s] |
| 170 | PASS | PARAMETRAGES > Modèles de ticket  [ouvert par le menu, chargé en 1.6 s, 2 écriture(s) interceptée(s)] |
| 171 | PASS | PARAMETRAGES > Gerer Fabricant  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s] |
| 172 | PASS | PARAMETRAGES > Fournisseurs SMS  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 173 | PASS | RETROCESSION > Retrocession  [ouvert par le menu, chargé en 1.6 s] |
| 174 | PASS | RETROCESSION > Gestion des confrères  [ouvert par le menu, chargé en 2.0 s] |
| 175 | PASS | ANALYSE DE GESTION > Chiffre d'Affaires 20/80  [ouvert par le menu, chargé en 1.8 s] |
| 176 | PASS | ANALYSE DE GESTION > Pilotage de l'officine  [ouvert par le menu, chargé en 3.6 s] |
| 177 | PASS | ANALYSE DE GESTION > Rapport  de Gestion2  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.6 s] |
| 178 | PASS | ANALYSE DE GESTION > PRESENTATION COMPTE D'EXPLOITATION  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 10.9 s] |
| 179 | PASS | ANALYSE DE GESTION > Rapport  de Gestion  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 24.1 s, 1 écriture(s) interceptée(s)] |
| 180 | PASS | ANALYSE DE GESTION > Rapport activité  [ouvert par le menu, chargé en 1.7 s] |
| 181 | PASS | ANALYSE DE GESTION > Analyse tiers payants  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.5 s] |
| 182 | PASS | ANALYSE DE GESTION > Statistique famille  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 14.2 s] |
| 183 | PASS | ANALYSE DE GESTION > Tableau bord pharmacien  [ouvert par le menu, chargé en 1.8 s] |
| 184 | PASS | ANALYSE DE GESTION > Statistiques des ventes  [ouvert par le menu, chargé en 2.3 s] |
| 185 | PASS | ANALYSE DE GESTION > Statistiques rupture stock  [ouvert par le menu, chargé en 1.9 s] |
| 186 | PASS | ANALYSE DE GESTION > Activité des équipes  [ouvert par le menu, chargé en 1.8 s] |
| 187 | PASS | ANALYSE DE GESTION > Statistiques sur les unités vendues  [ouvert par le menu, chargé en 1.9 s, 1 écriture(s) interceptée(s)] |
| 188 | PASS | ANALYSE DE GESTION > Fréquentation officine  [ouvert par le menu, chargé en 1.8 s] |
| 189 | PASS | ANALYSE DE GESTION > Activité opérateurs  [ouvert par le menu, chargé en 1.9 s] |
| 190 | PASS | ANALYSE DE GESTION > Comparaison chiffre d'affaire des familles  [ouvert par le menu, chargé en 6.5 s] |
| 191 | PASS | ANALYSE DE GESTION > Tableau de bord carnet  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.5 s] |
| 192 | PASS | ANALYSE DE GESTION > BFR  [ouvert par le menu, chargé en 3.4 s] |
| 193 | PASS | ANALYSE DE GESTION > Marge sur produits  [ouvert par le menu, chargé en 1.6 s] |
| 194 | PASS | ANALYSE DE GESTION > Statistiques produits par laboratoire  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.5 s] |
| 195 | PASS | ANALYSE DE GESTION > Chiffre d'affaires par grossiste  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 14.7 s] |
| 196 | PASS | ANALYSE DE GESTION > Chiffre d'affaires par emplacement  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 14.8 s, 1 écriture(s) interceptée(s)] |
| 197 | PASS | ANALYSE DE GESTION > Analyse du CA par emplacement et famille  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.4 s] |
| 198 | PASS | ANALYSE DE GESTION > Statistiques produits par gamme  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 199 | PASS | ANALYSE DE GESTION > Suivi remise  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 200 | PASS | ANALYSE DE GESTION > STATISTIQUE ANNUEL DES ACHATS  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 10.9 s] |
| 201 | PASS | ANALYSE DE GESTION > STATISTIQUE ANNUEL CA  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 15.3 s, 1 écriture(s) interceptée(s)] |
| 202 | PASS | ANALYSE DE GESTION > Statistique des achats  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 12.2 s] |
| 203 | PASS | ANALYSE DE GESTION > Récapitulatif activité  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 13.5 s] |
| 204 | PASS | ANALYSE DE GESTION > Statistique sur TVA2  [ouvert par le menu, chargé en 1.4 s] |
| 205 | PASS | ANALYSE DE GESTION > Statistiques sur TVA  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 14.2 s] |
| 206 | PASS | ANALYSE DE GESTION > Evolution mensuelle ventes Client  [ouvert par le menu, chargé en 2.5 s] |
| 207 | PASS | ANALYSE DE GESTION > Analyse Vente /Stock Famille  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s, 1 écriture(s) interceptée(s)] |
| 208 | PASS | ANALYSE DE GESTION > Achats Mensuels Produits  [ouvert par le menu, chargé en 1.9 s] |
| 209 | PASS | ANALYSE DE GESTION > Achats Mensuels Fournisseurs  [ouvert par le menu, chargé en 2.1 s] |
| 210 | PASS | ANALYSE DE GESTION > Evolution mensuelle ventes Société  [ouvert par le menu, chargé en 2.5 s] |
| 211 | PASS | ANALYSE DE GESTION > Évolution des rétrocessions  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.8 s] |
| 212 | PASS | ANALYSE DE GESTION > Analyse article  [ouvert par le menu, chargé en 2.7 s] |
| 213 | PASS | ANALYSE DE GESTION > Gestion des gardes  [ouvert par le menu, chargé en 1.6 s] |
| 214 | PASS | ANALYSE DE GESTION > Classification ABC des produits  [ouvert par le menu, chargé en 1.9 s] |
| 215 | PASS | ANALYSE DE GESTION > Feuille de match  [ouvert par le menu, chargé en 1.5 s] |
| 216 | PASS | NOTIFICATIONS > Gestion des Sms  [ouvert par le menu, chargé en 1.4 s] |
| 217 | PASS | NOTIFICATIONS > Model Notification  [ouvert par le menu, chargé en 2.0 s] |
| 218 | PASS | NOTIFICATIONS > Catégorie notification  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.3 s] |
| 219 | PASS | NOTIFICATIONS > Envoi de SMS RECAP  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 10.9 s] |
| 220 | PASS | NOTIFICATIONS > Menu notifications  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 12.0 s, 2 écriture(s) interceptée(s)] |
| 221 | PASS | GESTION DES UTILISATEURS > Mon compte  [ouvert par le menu, chargé en 1.3 s] |
| 222 | PASS | GESTION DES UTILISATEURS > Utilisateurs  [ouvert par le menu, chargé en 1.4 s] |
| 223 | PASS | GESTION DES UTILISATEURS > Privileges  [ouvert par le menu, chargé en 2.0 s] |
| 224 | PASS | GESTION DES UTILISATEURS > Gestion de profils  [ouvert par le menu, chargé en 1.6 s] |
| 225 | PASS | GESTION DES UTILISATEURS > Langues  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.7 s] |
| 226 | PASS | CONFIGURATION > Module  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 21.2 s] |
| 227 | PASS | CONFIGURATION > Menu  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 20.9 s, 2 écriture(s) interceptée(s)] |
| 228 | PASS | CONFIGURATION > Sous-menu  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 22.0 s] |
| 229 | PASS | CAMPAGNES SMS / WHATSAPP > Campagnes  [ouvert par le menu, chargé en 1.8 s] |
| 230 | PASS | CAMPAGNES SMS / WHATSAPP > Modèles de messages  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.3 s] |
| 231 | PASS | CAMPAGNES SMS / WHATSAPP > Comptes WhatsApp  [ouvert par le menu, chargé en 1.4 s] |
| 232 | PASS | CAMPAGNES SMS / WHATSAPP > Journal des messages  [ouvert par le menu, chargé en 1.7 s] |
| 233 | PASS | CAMPAGNES SMS / WHATSAPP > Discussions WhatsApp  [ouvert par le menu, chargé en 1.7 s] |
| 234 | PASS | RESSOURCES HUMAINES > Ressources humaines  [ouvert par le menu, chargé en 1.8 s, 1 écriture(s) interceptée(s)] |
| 235 | PASS | AVIS CLIENTS > Avis clients  [ouvert par le menu, chargé en 1.9 s] |
| 236 | PASS | GESTION CLIENT > Sms  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 21.1 s, 1 écriture(s) interceptée(s)] |
| 237 | PASS | GESTION CLIENT > Email  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 20.9 s] |
| 238 | PASS | CENTRE DE SUPPORT > Me contacter  [ouvert par le menu, chargé en 1.3 s] |
| 239 | PASS | CENTRE DE SUPPORT > Tickets support  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.5 s] |
| 240 | PASS | CENTRE DE SUPPORT > Diagnostic & bugs  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 241 | PASS | CENTRE DE SUPPORT > Stabilité du serveur  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s, 1 écriture(s) interceptée(s)] |
| 242 | PASS | CENTRE DE SUPPORT > Santé application  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 243 | PASS | CENTRE DE SUPPORT > Historique  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.0 s] |
| 244 | PASS | CENTRE DE SUPPORT > Maintenance  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.1 s, 4 écriture(s) interceptée(s)] |
| 245 | PASS | CENTRE DE SUPPORT > Audit & rapprochements  [ouvert par son composant (entrée introuvable sous ce libellé), chargé en 11.5 s] |

#### `smoke-ecrans.js`

Nature : ecran ; familles : non-regression ; non critique.

Resultat : **PASS**, bilan 28/28 PASS, null s, le 2026-12-09 17:15.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | connexion et chargement de l application |
| 2 | PASS | ecran famillemanager ouvert sans erreur JS |
| 3 | PASS | ecran famillemanager reellement dessine (et non un bandeau vide)  [{"hauteur":898,"largeur":1667,"corps":705}] |
| 4 | PASS | ecran monitoringproduct ouvert sans erreur JS |
| 5 | PASS | ecran monitoringproduct reellement dessine (et non un bandeau vide)  [{"hauteur":898,"largeur":1667,"corps":832}] |
| 6 | PASS | ecran lotfamillemanager ouvert sans erreur JS |
| 7 | PASS | ecran lotfamillemanager reellement dessine (et non un bandeau vide)  [{"hauteur":580,"largeur":1650,"corps":412}] |
| 8 | PASS | ecran groupefamillemanager ouvert sans erreur JS |
| 9 | PASS | ecran groupefamillemanager reellement dessine (et non un bandeau vide)  [{"hauteur":580,"largeur":1634,"corps":412}] |
| 10 | PASS | ecran reservemanager ouvert sans erreur JS |
| 11 | PASS | ecran reservemanager reellement dessine (et non un bandeau vide)  [{"hauteur":898,"largeur":1667,"corps":831}] |
| 12 | PASS | ecran gardemanager ouvert sans erreur JS |
| 13 | PASS | ecran gardemanager reellement dessine (et non un bandeau vide)  [{"hauteur":898,"largeur":1667,"corps":888}] |
| 14 | PASS | ecran caisserecetterecap ouvert sans erreur JS |
| 15 | PASS | ecran caisserecetterecap reellement dessine (et non un bandeau vide)  [{"hauteur":898,"largeur":1667,"corps":832}] |
| 16 | PASS | ecran reglementdepot ouvert sans erreur JS |
| 17 | PASS | ecran reglementdepot reellement dessine (et non un bandeau vide)  [{"hauteur":898,"largeur":1667,"corps":787}] |
| 18 | PASS | ecran cazonegeomanager ouvert sans erreur JS |
| 19 | PASS | ecran cazonegeomanager reellement dessine (et non un bandeau vide)  [{"hauteur":898,"largeur":1667,"corps":740}] |
| 20 | PASS | ecran balancesalecahs ouvert sans erreur JS |
| 21 | PASS | ecran balancesalecahs reellement dessine (et non un bandeau vide)  [{"hauteur":898,"largeur":1667,"corps":888}] |
| 22 | PASS | ecran ordonnancier ouvert sans erreur JS |
| 23 | PASS | ecran ordonnancier reellement dessine (et non un bandeau vide)  [{"hauteur":898,"largeur":1667,"corps":832}] |
| 24 | PASS | ecran modereglementview ouvert sans erreur JS |
| 25 | PASS | ecran modereglementview reellement dessine (et non un bandeau vide)  [{"hauteur":570,"largeur":1617,"corps":473}] |
| 26 | PASS | ecran facturesubrogatoireother ouvert sans erreur JS |
| 27 | PASS | ecran facturesubrogatoireother reellement dessine (et non un bandeau vide)  [{"hauteur":841,"largeur":1667,"corps":682}] |
| 28 | PASS | aucune erreur JavaScript sur tout le parcours |

### Delais d'affichage (connexion, deconnexion, menus, recherches courte et longue) : Vert

Risques couverts : Attente trop longue au comptoir : connexion, ouverture d'un menu, recherche sur une longue periode.

#### `validateur/test-delais-affichage.js`

Nature : ecran ; familles : delai ; non critique.

Resultat : **PASS**, bilan 27/27 OK, null s, le 2026-12-09 17:20.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Connexion : du clic sur « login » à la navigation chargée ≤ 8 s  [2e passage 0.46 s (1er 0.66 s) ; repos complet de la page, tableau de bord compris : 4.80 s (1er 1.76 s)] |
| 2 | PASS | Ouverture par le menu : Ventes (SERVICE CLIENT > Ventes) ≤ 5 s  [2e passage 0.31 s (1er 0.36 s) ; 0 ligne(s), 0 affichée(s) sur la page] |
| 3 | PASS | Ouverture par le menu : Ventes terminées (SERVICE CLIENT > Vente terminées) ≤ 5 s  [2e passage 0.74 s (1er 0.63 s) ; 91 ligne(s), 15 affichée(s) sur la page] |
| 4 | PASS | Ouverture par le menu : Fiche Article (GESTION DU STOCK > Fiche Article) ≤ 5 s  [2e passage 0.31 s (1er 0.34 s) ; 0 ligne(s), 0 affichée(s) sur la page] |
| 5 | PASS | Ouverture par le menu : Commande en cours (GESTION DES COMMANDES > Commande en cours) ≤ 5 s  [2e passage 0.37 s (1er 0.42 s) ; 0 ligne(s), 0 affichée(s) sur la page ; 2 écriture(s) interceptée(s)] |
| 6 | PASS | Ouverture par le menu : Bons de livraison / entrée en stock (GESTION DES COMMANDES > Gestion des entrées) ≤ 5 s  [2e passage 0.31 s (1er 0.31 s) ; 0 ligne(s), 0 affichée(s) sur la page] |
| 7 | PASS | Ouverture par le menu : Retours fournisseurs (GESTION DES COMMANDES > Retour fournisseur) ≤ 5 s  [2e passage 0.32 s (1er 0.33 s) ; 0 ligne(s), 0 affichée(s) sur la page] |
| 8 | PASS | Ouverture par le menu : Saisie des périmés (GESTION DU STOCK > Saisie de produits périmés) ≤ 5 s  [2e passage 0.32 s (1er 0.38 s) ; 0 ligne(s), 0 affichée(s) sur la page] |
| 9 | PASS | Ouverture par le menu : Ajustement (GESTION DU STOCK > Ajustement du Stock) ≤ 5 s  [2e passage 0.32 s (1er 0.32 s) ; 0 ligne(s), 0 affichée(s) sur la page] |
| 10 | PASS | Ouverture par le menu : Ticket Z (GESTION COURANTE > Ticket Z) ≤ 5 s  [2e passage 0.29 s (1er 0.33 s) ; lignes : —] |
| 11 | PASS | Ouverture par le menu : Suivi mouvement article (GESTION DU STOCK > Suivi mouvement article) ≤ 5 s  [2e passage 0.35 s (1er 0.37 s) ; 0 ligne(s), 0 affichée(s) sur la page] |
| 12 | PASS | Ouverture par le menu : Ventes > Nouvelle vente (écran de saisie) ≤ 5 s  [2e passage 0.21 s (1er 0.53 s) ; 1 écriture(s) interceptée(s)] |
| 13 | PASS | Recherche 1 jour : Ventes terminées ≤ 5 s  [08/12/2026 → 08/12/2026 ; 2e passage 0.09 s (1er 0.09 s) ; 172 ligne(s), 15 affichée(s) sur la page] |
| 14 | PASS | Recherche 3 mois : Ventes terminées ≤ 15 s  [09/09/2026 → 08/12/2026 ; 2e passage 0.35 s (1er 0.39 s) ; 62414 ligne(s), 15 affichée(s) sur la page] |
| 15 | PASS | Recherche 1 an : Ventes terminées ≤ 30 s, avec des lignes  [09/12/2025 → 08/12/2026 ; 2e passage 0.72 s (1er 0.74 s) ; 238246 ligne(s), 15 affichée(s) sur la page] |
| 16 | PASS | Recherche 1 jour : Ticket Z ≤ 5 s  [08/12/2026 → 08/12/2026 ; 2e passage 0.05 s (1er 0.11 s) ; 4 carte(s) de récapitulatif, 9 ligne(s)] |
| 17 | PASS | Recherche 3 mois : Ticket Z ≤ 15 s  [09/09/2026 → 08/12/2026 ; 2e passage 2.95 s (1er 6.43 s) ; 23 carte(s) de récapitulatif, 101 ligne(s)] |
| 18 | PASS | Recherche 1 an : Ticket Z ≤ 30 s, avec des lignes  [09/12/2025 → 08/12/2026 ; 2e passage 8.49 s (1er 8.61 s) ; 31 carte(s) de récapitulatif, 141 ligne(s)] |
| 19 | PASS | Recherche 1 jour : Suivi mouvement article (CIP 3723354) ≤ 5 s  [08/12/2026 → 08/12/2026 ; 2e passage 0.14 s (1er 0.07 s) ; 0 ligne(s), 0 affichée(s) sur la page] |
| 20 | PASS | Recherche 3 mois : Suivi mouvement article (CIP 3723354) ≤ 15 s  [09/09/2026 → 08/12/2026 ; 2e passage 0.06 s (1er 0.07 s) ; 0 ligne(s), 0 affichée(s) sur la page] |
| 21 | PASS | Recherche 1 an : Suivi mouvement article (CIP 3723354) ≤ 30 s, avec des lignes  [09/12/2025 → 08/12/2026 ; 2e passage 0.07 s (1er 0.08 s) ; 1 ligne(s), 1 affichée(s) sur la page] |
| 22 | PASS | Recherche 1 jour : Liste des articles vendus ≤ 5 s  [08/12/2026 → 08/12/2026 ; 2e passage 0.11 s (1er 0.12 s) ; 341 ligne(s), 20 affichée(s) sur la page] |
| 23 | PASS | Recherche 3 mois : Liste des articles vendus ≤ 15 s  [09/09/2026 → 08/12/2026 ; 2e passage 1.54 s (1er 1.57 s) ; 119258 ligne(s), 20 affichée(s) sur la page] |
| 24 | PASS | Recherche 1 an : Liste des articles vendus ≤ 30 s, avec des lignes  [09/12/2025 → 08/12/2026 ; 2e passage 5.35 s (1er 5.36 s) ; 451476 ligne(s), 20 affichée(s) sur la page] |
| 25 | PASS | Déconnexion : du clic sur « Se déconnecter » à la page de connexion ≤ 3 s  [2e passage 0.21 s (1er 0.13 s)] |
| 26 | PASS | Aucune erreur JavaScript pendant le parcours  [0 erreur(s) ] |
| 27 | PASS | Aucune réponse HTTP ≥ 500 pendant le parcours  [0 réponse(s) ] |

#### `connexion/test-deconnexion-requetes-bloquees-0112.js`

Nature : ecran ; familles : delai ; non critique.

Resultat : **PASS**, bilan 7/7 OK, null s, le 2026-12-09 17:20.

| # | Obtenu | Cas (donnee, attendu) et preuve |
|---|---|---|
| 1 | PASS | Témoin : sans requête en cours, page de connexion en moins de 3000 ms  [199 ms] |
| 2 | PASS | Précondition : 6 requêtes de la page bloquées par le verrou  [6] |
| 3 | PASS | Précondition : le serveur répond à un autre client pendant le blocage (pool HTTP comme en officine)  [{"ms":10,"http":200}] |
| 4 | PASS | Avec 6 requêtes bloquées : page de connexion en moins de 3000 ms  [186 ms] |
| 5 | PASS | Session fermée au serveur : une requête authentifiée rend 401  [401] |
| 6 | PASS | Aucune erreur JavaScript  [] |
| 7 | PASS | Bilan : la vente verrouillée et son journal de saisie sont inchangés  [is_Closed\|2500\|EN_COURS\|RM\|2026-12-09 07:33:27\|1 / is_Closed\|2500\|EN_COURS\|RM\|2026-12-09 07:33:27\|1] |

