# Unités gratuites (UG) : réglage « avec / sans UG » dans les écrans de chiffre (conception, 20/12/2026)

Statut : **conception validée le 20/12**, **réalisée le 20/12** (commit 68d3c605e) ; test e2e `balance/test-ug-cinq-ecrans-2012.js`, test unitaire `UgDeduitesCoherenceTest`.

## 1. Ce qui existe aujourd'hui

- **Paramètre du site `KEY_CHECK_UG`.**
  - Quand il vaut 1 au moment d'une vente au comptant, la valeur des unités gratuites vendues est enregistrée avec la
    vente, dans `mvttransaction.montantttcug`. Le calcul se fait dans `SalesServiceImpl.getRemiseVnoCheckUg` : unités UG
    × prix unitaire.
  - Quand il vaut 0, la part enregistrée est 0.
- **Depuis le 18/12** (`BalanceServiceImpl`), les écrans retirent la part **enregistrée**, et non un recalcul. Activer
  le paramètre ne modifie donc pas le passé.
- **La part UG n'est retirée que des ventes au comptant (VNO)**, et seulement si `KEY_CHECK_UG` = 1 **au moment de la
  lecture** :

| Écran | Code | Effet de la part UG |
|---|---|---|
| Balance Vente/Caisse (montants, modes de règlement) | `BalanceServiceImpl` l. 331-372, 1728 | retirée du comptant, sauf si `showAllAmount` |
| Tableau de bord pharmacien | `buildVente` l. 1541-1561 | retirée du CA du jour |
| Statistique sur TVA | `statistiqueTvaPeriodique` l. 1144-1156 | retirée du **taux 0 seulement** (à vérifier, voir 5) |
| Ticket Z, rapport d'activité | à relever ligne par ligne avant tout code | — |
| Ancienne balance, TVA par servlet | paramètre `checkug` de l'adresse (lu par `/common/checkug`) | autre requête SQL |

- **État des bases du poste** (lecture du 20/12) :
  - `KEY_CHECK_UG` vaut 0 sur capitale et laborex_v1_db, et il est absent sur providence ;
  - **aucune vente n'a de part UG enregistrée**, alors que 10 790 lignes de vente portent des UG sur 6 mois (capitale) ;
  - aujourd'hui, l'écart « avec / sans UG » vaut donc **0 partout**.

## 2. Proposition (même règle que les produits cochés, décision du 19/12)

- **Un seul menu par écran** : pas de nouveau menu, l'écran d'origine reste à sa place.
- **Comportement par défaut inchangé** : la part UG est retirée si le site a `KEY_CHECK_UG` = 1, comme aujourd'hui.
  Le chiffre affiché à l'ouverture ne bouge pas.
- **Un réglage dans l'écran** : un bouton à deux positions « UG : déduites / comptées », dans la barre de recherche,
  au style Prestige, sans fenêtre surgissante.
  - Il n'apparaît que si le site a `KEY_CHECK_UG` = 1. Sinon il n'a pas d'effet et reste caché.
  - « Comptées » : la part UG enregistrée n'est pas retirée, le chiffre est complet.
- **Côté serveur** : un paramètre `avecUg` (par défaut `false` = comportement d'aujourd'hui), lu par les cinq écrans et
  leurs éditions (PDF, Excel), comme `sansCoches`.
- **Titres** : seule la position « comptées » ajoute « (UG COMPTÉES) » au titre de l'écran et des éditions. La
  position par défaut garde ses titres d'avant.
- **Combinaison avec les produits cochés** : les deux réglages sont indépendants. Une copie « tout compris » avec « UG
  comptées » donne le chiffre complet.

## 3. Tests prévus (règles du projet)

| Type | Contenu |
|---|---|
| Jeu d'essai | Sur **laborex_v1_db** (copie de travail), `KEY_CHECK_UG` passé à 1 le temps du test, puis remis à sa valeur. Ventes créées **par l'écran de vente** (marque ZZE2E) : UG sur une ligne, UG sur plusieurs lignes, quantité > 1, vente sans UG, vente avec UG et produit coché, vente avec remise, vente annulée, vente assurance (VO, non touchée). Une vente faite avec le paramètre à 0 (part enregistrée 0). Nettoyage par marque. |
| Rapprochement (e2e) | Pour chaque écran, dans chaque position du réglage : écran = PDF = Excel = base, ligne par ligne. Écart « comptées − déduites » = somme des `montantttcug` de la période (base). |
| Cohérence (unitaire) | Sur des milliers de ventes tirées au hasard (graine fixe) : part UG ≥ 0, ≤ montant de la vente ; ventilation par taux de TVA = part totale ; annulation = part rendue (−). |
| Bilan avant / après | Le réglage n'écrit rien en base (lecture seule) ; la vente d'essai laisse exactement une part UG enregistrée. |
| Ergonomie (écran complet) | 1280 × 600, 1366 × 768, 1920 × 1080 : bouton visible, non recouvert, la barre de recherche ne déborde pas. |
| Non-régression | Position par défaut = chiffres d'avant sur capitale (balance de novembre : 180 455 168). Tests existants du Z, de la balance, du tableau de bord et de la TVA rejoués. |

## 4. Rapport chiffré demandé (UG et produits cochés)

Un fichier `docs/notices/RAPPORT_VALEURS_UG_COCHES.md`, produit par les tests eux-mêmes :
- **par écran**, pour une même période : chiffre « sans cochés », « tout compris », « UG déduites », « UG comptées » ;
- l'écart attendu, calculé en base ;
- l'écart affiché ;
- le nom du test qui le vérifie.

## 5. Points à trancher avant de coder

1. ~~Le bouton~~ : **tranché le 20/12**, visible seulement quand le site a `KEY_CHECK_UG` = 1.
2. **TVA : tranché le 20/12, ne pas toucher.** Le test l'a prouvé (défaut confirmé) : en « UG déduites », la part UG
   n'est retirée que du taux 0. Avec les ventes d'essai, les UG à 18 % (13 095) restent ; le total TVA (24 335) et le
   « Montant TTC » du rapport d'activité (24 335) diffèrent de la balance (11 240). Le calcul reste tel quel ; le test
   vérifie cet écart exact comme **défaut connu**. En « UG comptées », tous les écrans donnent le chiffre complet.
3. ~~Ticket Z~~ : **tranché le 20/12**, le réglage « UG déduites / comptées » est aussi sur le Ticket Z (et sur sa copie « tout compris »), ainsi que sur le rapport d'activité (et sa copie). Les cinq écrans ont donc le réglage.
4. **Ticket Z, position par défaut : tranché le 20/12, « UG comptées ».** Le test a montré qu'aujourd'hui le Z ne
   retire aucune UG. Il garde ce comportement à l'ouverture, parce qu'il se rapproche de l'argent du tiroir. Le
   bouton enfoncé passe en « UG déduites » (paramètre `deduireUg`) pour comparer avec la balance, et l'aperçu le
   mentionne. L'impression, le SMS et le WhatsApp envoient toujours le vrai Z (UG comptées).
5. **Onglets Analyse et Modes de la balance : tranché le 20/12, laisser ainsi.** Le réglage n'est que sur l'onglet
   Balance ; ces onglets et leurs éditions restent en « UG déduites », comme avant.
