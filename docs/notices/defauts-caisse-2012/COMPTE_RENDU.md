# Défauts de caisse préexistants soupçonnés par Codex le 20/12 — compte rendu

Branche : `PRES-/defauts-caisse-2012`, partie de `fusion-2012` (lot de fusion du 20/12). Aucune fusion : la session
principale fusionne après validation.

Essais : domaine 6 (http 13090), base `laborex_v1_db` (copie de travail). Ventes passées par l'API de l'écran de vente
(mêmes corps que l'écran), lectures par les routes des écrans « Balance Vente/Caisse2 » et « Ticket Z ». Chaque test
retire ce qu'il a posé (marque `ZZAUDIT`).

## Verdict

| # | Défaut soupçonné | Classement | Gravité réelle | Atteignable depuis l'écran |
|---|---|---|---|---|
| 1 | Modification d'une vente en dépôt : contre-écriture sans dépôt | **Confirmé** | Élevée : CA et différé faux par établissement (total global juste) | Oui (bouton « Modifier » d'une vente en dépôt) |
| 2 | Ticket Z : reste négatif d'une annulation un autre jour ignoré | **Confirmé** | Élevée : Z ≠ balance à J+1 ; sur la période, le Z garde le différé de ventes annulées | Oui (« Annuler » le lendemain) |
| 3 | Crédit réglé en entier en mode différé : reste conservé | **Confirmé** | Élevée : différé fictif dans la balance et le Z, sans dette client | Oui (mode « Différé », part client saisie en entier : aucun contrôle) |
| 4 | `montantRecu` < `montantPaye` : différé fictif | **Confirmé** | Moyenne : appel construit seulement (l'écran envoie toujours payé = reçu − monnaie) | Non (autre poste, ancien JavaScript, application tierce) |

## 1. Modification d'une vente en dépôt

- **Avis de Codex** : omission confirmée dans le code (`cloneVente` ne recopie pas `emplacementVente`), conséquence
  chiffrée « à reproduire en recette » ; risque officine −1 210, dépôt 2 010.
- **Reconfirmation** : code relu (`SalesServiceImpl.cloneVente`) ; l'annulation simple et la vente de remplacement
  recopient bien le dépôt, seule la contre-écriture de la modification l'oubliait. Préexistant (présent sur
  `origin/integration/recette-2026-10-29`).
- **Test** : `src/test/e2e/caisse/test-modif-vente-depot-2012.js`. Dépôt d'essai, trois ventes jouées DANS le dépôt
  puis modifiées depuis l'officine : A espèces 3 → 2 boîtes (2 565 → 1 710) ; B différé total 4 → 1 boîte
  (3 420 → 855) ; C différé partiel, 500 F reçus, 3 → 2 boîtes (2 565 → 1 710, reste 1 210).
- **Sur `fusion-2012`** : 12/18. Contre-écriture `lg_EMPLACEMENT_VENTE_ID` NULL dans les trois cas ; balance de
  l'officine CA −8 550 et différé −5 485 (attendu 0) ; dépôt CA +12 825 et différé +7 550 (attendu +4 275 et +2 065).
  Total officine + dépôt juste (4 275 / 2 065) : exactement le scénario de Codex.
- **Correction** : `cloneVente` recopie `emplacementVente`.
- **Après correction** : voir « Résultats après correction ».

## 2. Ticket Z et annulation un autre jour

- **Avis de Codex** : « confirmé dans le calcul », le Z ignore le reste négatif en espèces alors que la balance
  additionne les valeurs signées.
- **Reconfirmation** : `GenerateTicketServiceImpl.computeVenteTicketZDataByUser`, branche espèces : reste compté
  seulement s'il est positif. L'annulation un autre jour (`SalesServiceImpl.copyTransaction`, branche « autre jour »)
  crée une contre-écriture cochée (`checked = true`), datée du jour, au reste négatif. Les contre-écritures du jour
  même, des modifications et des annulations datées sont décochées et n'entrent pas au Z. La branche « mode différé »
  du même calcul additionnait déjà le reste signé. Préexistant.
- **Test** : `src/test/e2e/caisse/test-ticketz-annulation-lendemain-2012.js`. Deux ventes au comptant laissées en
  différé (A 9 810, rien encaissé ; B 6 540, 300 reçus, reste 6 240), ramenées à la veille (seule étape en SQL : aucun
  écran ne vend « hier »), puis annulées aujourd'hui par la route du bouton « Annuler ».
- **Sur `fusion-2012`** : 10/12. Jour J : Z et balance +16 050 (témoin vert). J+1 : balance −16 050, Z 0. Période
  J..J+1 : balance 0, Z 16 050 pour des ventes annulées.
- **Correction** : `GenerateTicketServiceImpl.differeEspeces` (calcul isolé, sans autre changement) compte le reste
  s'il est non nul.
- **Test unitaire** : `TicketZDiffereAnnulationTest` (3 000 couples vente / annulation tirés avec une graine fixe :
  la somme vaut 0 ; témoins sans reste).

## 3. Vente à crédit réglée en entier en mode différé

- **Avis de Codex** : suspecté, `montantRestant` peut garder sa valeur initiale si `diff` vaut vrai.
- **Reconfirmation** : `SalesServiceImpl.addTransaction` (vente à crédit) part d'un reste égal à la part client et ne
  le réduit que si le versement est inférieur. L'écran (`VenteCtr.js`, clôture assurance) ne contrôle le montant
  reçu qu'en mode espèces : en mode « Différé », saisir toute la part client est accepté. La dette client
  (`updateDiffere` / `addDiffere`) est juste (0) : seul le mouvement de caisse est faux, donc la balance et le Z.
  Préexistant.
- **Test** : `src/test/e2e/caisse/test-credit-differe-solde-2012.js`. Client assuré et organisme d'essai, mode 4 :
  A 80 %, 2 boîtes, part 600 versée en entier ; B 60 %, 1 boîte, part 600 versée en entier ; C 70 %, 3 boîtes, part
  1 350, 675 versés (témoin) ; D 80 %, part 600, rien versé (témoin). Prix multiples de 50 : aucune différence
  d'arrondi entre la part affichée et la part enregistrée (vérifié par le test).
- **Sur `fusion-2012`** : 13/18. A et B : reste 600 sur le mouvement, dette 0 ; balance différé crédit +2 475 au lieu
  de +1 275. Témoins C et D verts.
- **Correction** : `SalesServiceImpl.partageCredit` (calcul isolé) : versement ≥ part client → reste 0.
- **Test unitaire** : `CreditPartageCoherenceTest` (5 000 cas : réglé = min(part, versé), reste = part − réglé,
  jamais négatif, réglé + reste = part).

## 4. Montants incohérents à la clôture

- **Avis de Codex** : suspecté ; le contrôle serveur vérifie la présence des montants, le reste est calculé sur
  `montantRecu`.
- **Reconfirmation** : `controleMontantsCloture` ne vérifiait que présence et signe. Le reste du mouvement au comptant
  vient de `montantRecu`, la recette de `montantPaye`, les règlements de la liste. L'écran de vente, la vente en dépôt,
  le dépôt et les applications mobiles envoient toujours `montantPaye = montantRecu − monnaie` (et `montantRecu = net`
  en mode mobile seul) : le défaut ne vient que d'un appel construit. Préexistant.
- **Test** : `src/test/e2e/caisse/test-montants-incoherents-cloture-2012.js`. Comptant, espèces 60 % + WAVE 40 % :
  A net 6 550, reçu 3 930 ; B net 3 930, reçu 2 360 ; C (témoin) reçu = payé = net 5 240.
- **Sur `fusion-2012`** : 5/8. A : reste 2 620, B : reste 1 570, aucune dette client ; balance différé comptant
  +4 190 alors que tout est payé. Témoin vert.
- **Correction** : `controleMontantsCloture` refuse `montantRecu < montantPaye` (message : « Montant reçu inférieur au
  montant payé … »).
- **Test unitaire** : `ClotureMontantsTest` (cas A et B, et 5 000 cas : accepté si et seulement si reçu ≥ payé).

## Point 5 (demandé ensuite) : dette client de −1 F après paiement de la part arrondie — confirmé, corrigé

Observé au premier passage du test du point 3, avec un prix non multiple de 50 : net affiché 1 135 F pour une part
enregistrée de 1 134 F. L'arrondi de l'affichage au multiple de 5 F est voulu (`NumberUtils.arrondiModuloOfNumber` :
dernier chiffre 3 ou 4 arrondi vers le haut, 1 ou 2 vers le bas).

- **Cause** : `SalesServiceImpl.addDiffere` (clôture en mode différé) écrivait la dette sous la forme part brute − montant
  payé, sans plancher, alors que la clôture d'une vente modifiée a déjà `Math.max(0, …)`.
- **Test** : `src/test/e2e/caisse/test-dette-arrondi-differe-2012.js`. Vente assurance en mode 4, produits choisis par
  le calcul de l'arrondi, un produit différent par cas :
  - A : 80 %, 2 boîtes, part brute 1 484, net affiché 1 485 ;
  - B : 60 %, 1 boîte, part brute 1 548, net affiché 1 550 ;
  - C : 70 %, 3 boîtes, part brute 1 179, net affiché 1 180 ;
  - D (témoin) : la part brute est versée ;
  - E (témoin) : aucun arrondi.
  Il rapproche la dette en base, le solde de la gestion des différés (requête de `getSoldeByClient`) et le solde du
  relevé des différés (route `/reglement/relevé`), et contrôle le mouvement de caisse et la ligne de dette.
- **Sur le WAR de la branche avant correction (`5ff5cdca4`)** : 22/31. Dette −1 (A), −2 (B), −1 (C), reprise telle
  quelle par la gestion des différés, alors que le relevé affiche 0. Témoins verts.
- **Correction** : `SalesServiceImpl.detteDiffere` = `Math.max(0, part − payé)` (commits `59ccee947` : calcul isolé,
  `ded00728c` : correction).
- **Test unitaire** : `DetteDiffereArrondiTest` (cas A et B, témoins, 5 000 cas tirés au hasard : dette ≥ 0,
  = max(0, part − payé), dette + réglé = part). Avant correction : 2 échecs sur 3, témoins verts.
- **Après correction** : 31/31, puis 36/36 avec le test renforcé après Codex.
- **Anciennes dettes négatives** : aucune dans la copie locale `laborex_v1_db` (comptage seul).
- **Laissé sans verdict (règle métier à trancher)**, cas I : part brute 551, net affiché et versé 550. Il reste 1 F de
  dette sans différé de caisse (reste inférieur à 5 F), affiché 1 au relevé et à la gestion. Codex recommande de tenir
  pour soldé un client qui a versé tout le net affiché, sans effacer les vrais acomptes incomplets.
- **Incident de test, réparé** : au premier passage complet, A, C et D avaient pris le même produit. Le nettoyage a
  remis le stock posé par le test (297 au lieu de 4). Le stock a été remis à 4 d'après l'historique réel
  (`hmvtproduit`, dernière entrée du 30/10, aucun mouvement depuis). Le test exclut désormais un produit déjà pris.

## Résultats après correction

Domaine 6, WAR de la branche (`88ea4ada4` puis la reprise après Codex).

| Test | `fusion-2012` | Corrigé |
|---|---|---|
| `test-modif-vente-depot-2012.js` | 12/18 | 18/18 |
| `test-ticketz-annulation-lendemain-2012.js` | 10/12 | 12/12 |
| `test-credit-differe-solde-2012.js` | 13/18 | 18/18 |
| `test-montants-incoherents-cloture-2012.js` | 5/8 | 6/6 (A et B refusés par la bonne règle, sans mouvement, règlement ni recette, vente toujours en cours) |
| Tests unitaires `ClotureMontantsTest`, `CreditPartageCoherenceTest`, `TicketZDiffereAnnulationTest` | 6 échecs (témoins verts) | verts |
| Suite unitaire complète (`mvn -o test`) | — | 3 644 tests, 0 échec (avant la reprise après Codex ; tests du ticket Z rejoués ensuite) |

Non-régression (tests voisins existants, code corrigé) : `retours/test-ca-depot` 20/20,
`balance/test-balance-differe-client-1012` 12/12, `plan0512/test-ticketz-balance-especes-0512` 29/29,
`audits/repro-differes` 13/13, `audits/repro-vente-comptant` 17/17, `audits/repro-vente-assurance` 17/17.

Données comparées (rapprochement) : mouvement de caisse (reste, payé, réglé), dette du client, règlements, emplacement
de vente des trois écritures, balance de l'officine et du dépôt (CA, différé clients comptant / crédit), ticket Z
(TOTAL DIFFERE) sur J+1 et sur J..J+1. Bilan : chaque test mesure avant / après et retire ses données (contrôle final
« Jeu d'essai retiré » vert à chaque passage).

## Contre-vérification Codex

Consignes : `CONSIGNES_CODEX.md` ; réponse complète : `codex.log` ; synthèse : `RETOUR_CODEX.md`.
Avis : favorable aux corrections 1 et 3 ; favorable avec réserve aux corrections 2 et 4. Réserve 2 reprise (le
mouvement de type 2 garde l'ancien calcul, test `mouvementDeType2InchangeParLaCorrection`) ; réserve 4 consignée comme
nouveaux soupçons, non corrigés faute de preuve.

## Point 5 : résultats, non-régression et contre-vérification

WAR `ded00728c`, domaine 6, base `laborex_v1_db`.

- `test-dette-arrondi-differe-2012` : 36/36 ;
- `test-credit-differe-solde-2012` : 18/18 ;
- `test-montants-incoherents-cloture-2012` : 6/6 ;
- non-régression e2e : `audits/repro-differes` 13/13, `retours/test-differes-modification` 13/13,
  `retours/test-differes-reglement` 14/14, `retours/test-differes-solde` 16/16,
  `retours/test-differes-solde-client-1111` 30/30, `audits/repro-vente-assurance` 17/17,
  `audits/repro-vente-comptant` 17/17, `balance/test-balance-differe-client-1012` 12/12,
  `plan0512/test-ticketz-balance-especes-0512` 29/29 ;
- suite unitaire complète (`mvn -o test`, code corrigé) : 3 648 tests, 0 échec, 15 ignorés.

Contre-vérification par Codex (consignes `CONSIGNES_CODEX_DETTE.md`, réponse `codex-dette.log`, synthèse dans
`RETOUR_CODEX.md`) : **favorable** à la correction, aucun défaut bloquant. Il a vérifié les autres appelants (vente
comptant différée, dépôt agréé, vente modifiée, règlements) et n'a trouvé aucun crédit client légitime perdu. Ses
réserves portaient sur le test ; reprises :
- une seule ligne de dette active, au prix de la part brute ;
- mouvement complet (reste, payé, réglé, mode) ;
- part brute lue sans soustraire la remise, puisque la part assurance est déjà nette.

Non repris, avec la raison :
- la gestion des différés est lue par la même requête que l'écran : la liste `/reglement/delayed` ne montre pas un
  client qui n'a encore aucun règlement ;
- les nouveaux soupçons ci-dessous.

## Suites proposées (non faites, test d'abord)

1. Autres incohérences de montants à la clôture (Codex, P1) : reçu = payé = 3 930 avec 6 550 de règlements ; reçu
   6 550, payé 3 930 ; crédit différé, part 600, reçu 600, payé 300 ; écart de 5 F hors différé.
2. ~~Dette de −1 F après paiement de la part arrondie~~ : fait (point 5). Reste à trancher le cas I (arrondi vers le
   bas, 1 ou 2 F dus).
3. Double comptage préexistant du mouvement de type 2 au ticket Z (positif compté deux fois), à mesurer d'abord en
   base (seuls des imports le créent).
4. Couverture : vente **assurance** en dépôt modifiée (même `cloneVente`, non jouée en e2e ici).
5. Cas I de la dette arrondie (arrondi vers le bas) : règle métier à faire trancher, puis test (Codex propose
   551/550/550 → 0, 551/550/549 → 2).
6. Soupçons de Codex, préexistants, non reproduits : reste de bon tiers payant négatif possible
   (`reglementManager.makePartialInvoice`), `tpnet` repris sans contrôle de signe (`SalesServiceImpl`) ;
   `DelayedDTO` recalcule le payé à partir du reste (1 484 affiché pour 1 485 encaissés).
