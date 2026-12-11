# Remise à zéro de l'écran de vente : compte rendu (11/12/2026)

- **Branche** : `PRES-/cloture-mises-en-page-1112`, partie de l'intégration `161bbc760`.
- **Pas encore fusionnée**, à la demande de l'utilisateur. Elle sera appliquée après une journée de sonde sur la
  version du 11/12, installée à moaye et à capitale.

## Défaut et correction

- **Constat** : sonde et profil Firefox de moaye, nuit du 10 au 11/12. Le seul gel de la nuit, 1 s, a lieu juste après
  une clôture, dans `VenteCtr.resetAll`. Chaque champ remis à zéro et chaque bloc caché relance une mise en page de tout
  l'écran.
- **Correction** :
  - `resetAll` suspend les mises en page, appelle `remettreEcranAZero` (l'ancien corps, inchangé), puis les reprend une
    seule fois, dans un `finally` ;
  - la hauteur de la grille (`fitGridToPanel`, qui mesure l'écran) est calculée ensuite, sur l'écran déjà remis.

## Test d'écran : `src/test/e2e/vente/test-mises-en-page-cloture-1112.js`

Les gestes sont ceux de la caissière : copie `capitale`, domain2, Chromium. Mises en page (`Ext.layout.Context.run`)
pendant la remise à zéro :

| Parcours | Code actuel | Corrigé |
|---|---|---|
| 1. Comptant, 3 produits dont un en quantité 2, terminé | 21 (272 à 585 ms) | 1 (25 à 50 ms) |
| 2. Assurance, client et tiers payant à 70 %, bon, 2 produits, terminée | 37 à 40 (748 à 1 795 ms) | 2 (96 à 116 ms) |
| 3. Comptant, mis en attente | 19 | 1 |
| 4. Écran 1280 × 600, comptant terminé | 21 | 1 |
| 5. `VENTE_EFFET_CHARGEMENT` = actuel, comptant terminé | 18 | 2 |

- **Résultat** : 31/36 sur le code actuel (les 5 comptages échouent), 36/36 sur le code corrigé.
- **Durées** : elles varient avec la charge du poste (le validateur d'une autre session tournait en même temps). Elles
  sont données à titre d'indication et ne sont pas contrôlées.
- **Contrôles faits à chaque parcours** :
  - l'écran est remis : grille vide, montants à 0, titre VENTE AU COMPTANT, bloc assuré caché, type au comptant ;
  - le curseur est dans le champ produit ;
  - la grille est à pleine hauteur, sans défilement : elle est au plancher de 250 px avec défilement en 1280 × 600,
    comme avant ;
  - rien ne bouge ensuite : hauteur, position et défilement sont identiques 1,8 s plus tard.
- **Bilan avant / après** :
  - chaque vente terminée est close, avec ses lignes égales aux saisies, un seul règlement et un seul mouvement de
    caisse ;
  - le stock vaut l'avant moins les quantités vendues ;
  - la vente en attente ne sort rien du stock ;
  - aucune erreur JavaScript ;
  - le jeu d'essai est retiré.

## Non-régression (code corrigé, servi par `E2E_SOURCES`)

| Test | Résultat |
|---|---|
| `test-vente-delais-ajout-cloture-0212` | 12/12 |
| `test-attente-reprise` | 9/9 |
| `test-non-regression-cloture` | 11/11 |
| `test-bascule-assurance-comptant-1411` | 23/23 |
| `test-double-entree-cloture-0912` | 14/14 |
| `test-vente-double-cloture-question-ticket-1012` | 34/34 |
| `test-trace-double-cloture-0912` | 14/14 (rejoué avec le journal de domain2 ; 14/14 aussi sur le code actuel) |
| `test-client-comptant-rappel-1012` | 23/23 |
| `test-compteur-attente-2511` | 9/9 |
| `test-ventes-sortie-2511` | 36/36 |
| `test-icones-vente-2211` | 12/13, même échec sur le code actuel |

L'échec de `test-icones-vente-2211` (« l'ouverture de l'écran n'écrit aucune vente ») est antérieur : il n'est pas dû
à cette correction.

## Contre-vérification Codex (`RETOUR_CODEX.md`) et reconfirmation

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1. Lectures pendant la suspension | `isVisible()` justes ; aucune mesure de taille pendant la suspension. Mode « mieux » : la grille est vidée dans la suspension (suspecté, faible) | « mieux » est la valeur par défaut et celle de la copie : les parcours 1 à 4 le couvrent, et le parcours 5 couvre « actuel » | Aucune correction |
| 2. Report du calcul de hauteur si un appelant tient les mises en page | Confirmé dans le code, gravité faible | Aucun appelant ne suspend les mises en page (recherche dans `VenteCtr.js`) : le chemin ne sert pas aujourd'hui | Aucune correction (aucun test en échec) |
| 2 bis. Un rappel de liste (`updateComboxFields`) peut écraser le type ou le mode de règlement d'une vente ouverte entre-temps | Confirmé dans le code, antérieur, gravité moyenne | Antérieur, non reproduit à l'écran | Suivi à part, à prouver par un test |
| 3. Réentrée de `resetAll` | Confirmé dans le code, gravité faible ; aucun chemin trouvé | Aucun chemin trouvé non plus | Aucune correction |
| 4. Curseur | Bon. Fenêtre « client lié » et prévente : focus dépendant de la modale (suspecté, antérieur) | Curseur vérifié dans le champ produit dans les 5 parcours | Aucune correction |
| 5. Hauteur de la grille | Égalité avant / après à démontrer. Après une vente assurance, il reste 86 px vides : cause suspectée, `#venteColumns` en `stretchmax` (colonne RÈGLEMENT) | Hauteurs identiques sur les deux versions (478 px en 1500 × 900, 250 px en 1280 × 600). Les 86 px vides existent aussi sur le code actuel | Défaut antérieur, suivi à part |
| 6. Test | Position de défilement relevée mais non comparée ; cas manquants (second mode, paiement mobile, carnet, prévente) | Juste | Défilement désormais comparé ; parcours 5 ajouté |
| 7. Nettoyage | Outil commun : il retire toute vente du compte d'essai depuis le début du test ; erreurs SQL non comptées | Juste, antérieur. Outil partagé par les tests d'audit ; la copie `capitale` n'était utilisée par aucun autre test | Aucune correction ici |

## Données et calculs

Aucune donnée n'est écrite ni calculée par cette correction : seul l'affichage change. Les traces des ventes (stock,
mouvements, règlements) sont vérifiées par le bilan du test, identiques à celles du code actuel.
