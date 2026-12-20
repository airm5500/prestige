# Rapport chiffré : produits cochés et unités gratuites (20/12/2026)

Valeurs relevées par les tests eux-mêmes, sur le domaine 11 (base capitale, copie du poste). Chaque écart affiché est
comparé à l'écart attendu calculé en base. Les journaux complets sont dans `docs/notices/ug-2012/` et
`docs/notices/codex-menus-tout-compris-1912/`.

Le menu personnel (« kobysky ») n'est pas traité ici : le sujet est remis à plus tard (réponse du 20/12).

## 1. Produits cochés (hors chiffre d'affaires) : menus par paire

Test : `src/test/e2e/balance/test-menus-tout-compris-rapprochement-1812.js` (lecture seule).
Période : novembre 2026, soit 22 090 ventes sur 26 jours.

| Écran | Sans cochés (menu d'origine) | Tout compris (copie) | Écart affiché | Écart attendu (base) |
|---|---:|---:|---:|---:|
| Balance Vente/Caisse2, brut et net TTC | 180 455 168 | 183 904 018 | 3 448 850 | 3 448 850 |
| Balance, TVA | 6 739 399 | 7 110 111 | 370 712 | 370 712 |
| Tableau bord pharmacien, C.A net du mois (26 jours, 0 jour en écart) | 180 455 168 | 183 904 018 | 3 448 850 | 3 448 850 |
| Statistique sur TVA2, taux 0 % | 135 404 603 | 136 424 653 | 1 020 050 | 1 020 050 |
| Statistique sur TVA2, taux 9 % | 1 949 255 | 1 949 255 | 0 | 0 |
| Statistique sur TVA2, taux 18 % | 43 101 310 | 45 530 110 | 2 428 800 | 2 428 800 |
| Rapport activité, Montant TTC et net | 180 455 168 | 183 904 018 | 3 448 850 | 3 448 850 |
| Ticket Z, novembre | 180 455 168 | 183 904 018 | 3 448 850 | 3 448 850 |
| Ticket Z, 18/11 | 6 999 275 | 7 271 575 | 272 300 | 272 300 |
| Ticket Z, 14/11 | 7 338 005 | 7 665 205 | 327 200 | 327 200 |

Référence de la décision du 19/12 : la balance d'origine de novembre reste à **180 455 168**.

## 2. Unités gratuites : réglage « UG déduites / comptées »

Test : `src/test/e2e/balance/test-ug-cinq-ecrans-2012.js`.
- **Jeu d'essai :** `KEY_CHECK_UG` passé à 1 pendant le test, puis remis à 0. Quatre ventes au comptant sont faites par
  l'écran de vente le jour du test, puis retirées à la fin.
- **Mesure :** chaque écran est lu avant et après les ventes. Les chiffres ci-dessous sont les variations dues aux
  ventes du test.

### Jeu d'essai

| Vente | Lignes | Net | Part UG attendue | Part UG enregistrée (base) |
|---|---|---:|---:|---:|
| V1 | P1 (TVA 0 %, 2 755) × 3, stock UG 2 | 8 265 | 5 510 | 5 510 |
| V2 | P2 (TVA 18 %, 4 365) × 2 + P1 × 1 (stock UG de P1 épuisé) | 11 485 | 8 730 | 8 730 |
| V3 | P3 (TVA 0 %, 2 865) × 2, sans UG | 5 730 | 0 | 0 |
| V4 | P2 × 1 (dernière UG de P2) | 4 365 | 4 365 | 4 365 |
| **Total** | | **29 845** | **18 605** | **18 605** |

Par taux : TVA 0 % = 16 750, dont 5 510 d'UG ; TVA 18 % = 13 095, dont 13 095 d'UG.

### Variation de chaque écran

| Écran | UG déduites | UG comptées | Écart affiché | Écart attendu (base) | Position à l'ouverture |
|---|---:|---:|---:|---:|---|
| Balance Vente/Caisse2, brut et net | 11 240 | 29 845 | 18 605 | 18 605 | déduites |
| Tableau bord pharmacien, C.A net | 11 240 | 29 845 | 18 605 | 18 605 | déduites |
| Statistique sur TVA2, taux 0 % | 11 240 | 16 750 | 5 510 | 5 510 | déduites |
| Statistique sur TVA2, taux 18 % | 13 095 | 13 095 | **0** | 13 095 (défaut connu) | déduites |
| Rapport activité, Montant net | 11 240 | 29 845 | 18 605 | 18 605 | déduites |
| Rapport activité, Montant TTC (somme des taux de la TVA) | 24 335 | 29 845 | 5 510 | 18 605 (défaut connu) | déduites |
| Ticket Z, chiffre d'affaires total global | 11 240 | 29 845 | 18 605 | 18 605 | **comptées** |

Défaut connu, laissé tel quel sur décision du 20/12 : en « UG déduites », la TVA ne retire la part UG que du taux
0 %. Le total TVA et le « Montant TTC » du rapport d'activité dépassent donc la balance des UG à taux > 0, ici 13 095.
Le test vérifie cet écart exact. En « UG comptées », les cinq écrans donnent tous 29 845.

Autres contrôles :
- Chaque demande porte la bonne position : `avecUg` pour les écrans de chiffre, `deduireUg` pour le Z.
- Le second clic revient aux chiffres d'avant le clic.
- L'impression de la balance en « UG comptées » dit « (UG comptées) » et reprend les chiffres de l'écran.
- L'aperçu du Z dit « UG déduites ».
- Le bouton est caché quand `KEY_CHECK_UG` = 0.
- Ergonomie des cinq écrans à 1280 × 600, 1366 × 768 et 1920 × 1080.

Résultats : 50/70 sur l'ancien code (bouton absent, Z et TVA en désaccord) ; 87/87 après la réalisation ; après la contre-vérification Codex, test durci (référence dans les deux positions, balance lue à l'écran, ligne du PDF, clic pendant un calcul, trois tailles) : 110/111 avant la correction de la relance, **111/111** après. Le contenu de trois PDF de
servlet (tableau de bord, TVA, rapport d'activité) n'a pas pu être vérifié sur ce domaine, parce que le servlet
répond 404 ; la demande d'impression, elle, est vérifiée.

## 3. Cohérence des calculs (unitaire)

`UgDeduitesCoherenceTest`, 5 000 tirages par règle, graine fixe :
- balance : « comptées » − « déduites » = part UG, sur le brut et le net ;
- balance, modes de règlement : la différence = part UG des règlements ; TVA, remise, achats, nombre de ventes et
  tiers payant restent inchangés ;
- tableau de bord : la différence = part UG du jour ;
- Ticket Z : la différence = part UG ;
- la part UG n'est retirée que si `KEY_CHECK_UG` = 1 et que l'écran est en position par défaut ;
- les valeurs par défaut gardent le comportement d'avant.
