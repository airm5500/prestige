# BFR : onglet « Analyse » (13/12), compte rendu

Branche `PRES-/bfr-analyse-1312`, partie de `integration/recette-2026-10-29` (7b94b75ac). Rien n'est fusionné.

## Demande

Le menu BFR doit avoir un onglet « Analyse » qui explique de façon terre à terre :
- ce qu'est le BFR ;
- les valeurs utilisées pour le calcul ;
- les résultats obtenus.

## Ce qui change

`src/main/webapp/general/app/view/analyse/Bfr.js` :
- **Nouvel onglet « Analyse », en premier.** Il est construit sur la même réponse `../api/v1/bfr` que la synthèse, sans
  aucun changement côté serveur. Il a cinq parties :
  - **Le BFR, c'est quoi ?**
  - **Les valeurs utilisées** : montant, ce que c'est, où le retrouver dans les menus ;
  - **Le calcul, pas à pas** : stock + créances − dettes = BFR, puis CA HT par jour et jours de ventes ;
  - **Ce que dit le résultat** : sens du résultat, part du stock et des créances, couverture par les dettes, organismes
    et grossiste qui pèsent le plus, ce qui fait monter ou baisser le BFR ;
  - **Les limites de ce chiffre**.
- **Hauteur des onglets** : ils prennent la hauteur restante (`flex: 1`, `minHeight: 340`) au lieu de la hauteur fixe
  de leurs grilles.

## Endroits où la donnée apparaît, et test de rapprochement

`src/test/e2e/analyse/test-bfr-1911.js`, section 3b, joué sur domain9 avec la base `capitale`. Il compare, valeur par
valeur :
- l'onglet Analyse ;
- la synthèse ;
- l'API ;
- les écrans sources (valorisation, relevé des différés, « À régler », analyse des marges) ;
- la base, par un calcul SQL indépendant.

Les valeurs comparées : stock, rayon, réserve, différés, factures, parts, total des créances, dettes, CA HT, CA par
jour, BFR et jours, ainsi que la plus grosse ligne de facture et la plus grosse ligne de grossiste.

## Règles de calcul, et test de cohérence

Règles vérifiées :
- créances = différés + factures + parts ;
- BFR = stock + créances − dettes ;
- CA par jour = CA HT ÷ 360 ;
- répartition du stock et des créances en parts entières, dont la somme fait 100 ;
- sens du résultat ;
- CA HT nul ou négatif : non calculable ;
- jamais « NaN », « undefined » ni « Infinity ».

La fonction de l'écran (`analyseChiffres`, `analyse`) est vérifiée dans la page, sur le vrai code :
- 5 000 cas tirés au hasard, graine 20261213 ;
- quatre cas fixes : créances négatives, CA HT négatif, valeur non finie, nom d'organisme à balises.

## Traces attendues, et test de bilan

L'onglet ne fait que lire. Une empreinte des ventes, BL, factures, règlements, caisse, stock, paramètres et journal est
prise avant et après le parcours : elle est identique.

## Ergonomie

- Onglet Analyse à 1280×600 : il se lit jusqu'à la dernière ligne à la molette, sans texte coupé à droite.
- Les trois grilles de détail, à 1280×600 et à 1366×768 : en-tête visible, hauteur utile, dernière ligne atteignable.
- Aucune fenêtre surgissante.
- Captures relues à 1280×600 et à 1920×1080.

## Contre-vérification par Codex (lecture seule, `RETOUR_CODEX.md`)

| Point de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| 1. Stock, différés, CA HT conformes au calcul | Confirmé, aucun écart | rapprochement déjà en place | aucune |
| 1. « Plus grosse facture » et « plus grosse part » : ce sont des totaux par organisme ; factures et BL partiellement payés : seul le reste compte | Confirmé, libellés inexacts (introduit) | « libellés exacts » : échouait, passe | « L'organisme qui doit le plus… », « avec un reste à payer (paiements partiels compris) » |
| 1. Chemins des écrans approximatifs | Confirmé : différés dans FACTURATION › Gestion des différés, onglet « Solde » ; marges dans ANALYSE DE GESTION › Marge sur produits | même test | chemins complets, relus dans `t_sous_menu` |
| 1. Un BFR négatif ne prouve pas qu'aucune trésorerie n'est nécessaire ; envoyer une facture ne change pas le BFR | Confirmé (introduit) | « périmètre suivi » : échouait, passe | « Dans ce que Prestige suit… », rien sur les autres dépenses ; phrase sur l'envoi des factures |
| 2. Créances négatives : répartition bornée à 100 / 0 | Confirmé (introduit) | cas fixe : échouait, passe | pas de pourcentages si le stock ou les créances sont négatifs |
| 2. CA HT négatif : « 0 F par jour » affiché | Confirmé (introduit) | cas fixe : échouait, passe | CA par jour affiché seulement si le CA HT est positif |
| 2. Libellé partagé « non calculable (CA HT nul) » pour un CA négatif | Préexistant, synthèse | aucun | laissé, hors de ce changement |
| 3. `"Infinity"` hors contrat passerait | Confirmé, faible (introduit) | cas fixe : échouait, passe | lecture limitée aux nombres finis |
| 3. Noms échappés | Confirmé, conforme | cas fixe à balises : passe | aucune |
| 4. Effet de `flex: 1` sur les grilles | Était suspecté ; le nouveau test l'écarte | ergonomie des grilles à 1280×600 et 1366×768 : passe | aucune |
| 4. Les grilles gardent leurs lignes après un échec d'Actualiser | Préexistant | aucun | laissé |
| 5. `montant(undefined) = 0` : un repère absent pourrait passer | Confirmé, défaut du test | repère obligatoire avant lecture | corrigé dans le test |
| 5. Différés non nuls absents de `capitale` | Confirmé : précondition déjà en échec avant ce changement | cas tirés au hasard avec différés signés | aucune base locale de travail n'est modifiée pour cela |
| 6. Règles du projet | Conforme | aucun | aucune |

Codex n'a pas pu rejouer le parcours : sa lecture seule l'empêche de créer le verrou. Je l'ai rejoué moi-même, seul,
sous le verrou de domain9.

## Résultats

- Test avant le changement : 26/39. Les 13 contrôles de l'onglet échouent, et la précondition des différés échouait déjà.
- Test après le changement : 38/39.
- Retour de Codex :
  - test étendu sur le code d'avant ses corrections : 39/43, les quatre nouveaux contrôles échouent ;
  - après correction : **42/43**. Seule la précondition des différés reste en échec, comme avant le changement (base
    `capitale`).
- Ce rejeu a trouvé deux écarts, corrigés avant le résultat final :
  - un libellé passé en minuscule (« Relevé des différés ») ;
  - un nombre de jours non fini venu du serveur, désormais affiché « non calculable ».

## Deuxième passe de Codex (`RETOUR_CODEX_2.md`)

Codex confirme ces corrections comme réglées :
- libellés ;
- interprétation limitée au périmètre suivi ;
- pourcentages masqués ;
- CA par jour.

Sur le code précédent, les trois cas fixes échouent ; sur le code actuel, ils passent.

Points restants, reconfirmés et non corrigés : aucun n'est prouvé par un test qui échoue sur un cas réel.

- **Jours infinis avec un CA HT positif** : hors contrat. `BfrRegles.jours` calcule en `BigDecimal` et rend un nombre
  fini, ou `null`. Faible.
- **Points préexistants de la synthèse** : formateurs sans garde, dates concaténées (format fixe du serveur), libellé
  « CA HT nul » pour un CA négatif, lignes des grilles gardées après un échec d'Actualiser. Hors de ce changement.
- **Chemin de menu de « À régler »** : l'écran est nommé, sans son menu parent. Faible.
- **Solidité du test** : un repère vide lu comme zéro, une grille vide qui passe le contrôle de dernière ligne,
  certaines assertions de texte larges. Ce sont des pistes d'amélioration, sans défaut constaté.
- **Différés non nuls de bout en bout** : la base `capitale` n'en a pas. Seuls les cas tirés au hasard couvrent les
  soldes signés.
