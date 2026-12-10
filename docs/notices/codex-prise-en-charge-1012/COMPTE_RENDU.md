# Prise en charge totale : nouvelleVente bloquée (10/12/2026)

Branche `PRES-/prise-en-charge-totale-1012`, partie de `origin/integration/recette-2026-10-29` (e0a4ef2b9).

## Cause
Le test date du 10/11. Après la vente 0, restée ouverte avec un produit, `C.nouvelleVente` attendait 60 s le bouton
`addBtn` de la liste. Ce bouton n'apparaît pas, car la fenêtre « Quitter la vente en cours ? » s'affiche d'abord.

Cette fenêtre est voulue depuis le 25/11 (`saisie-vente.js`, `fenetreRetour`). L'utilisateur l'a acceptée comme
exception à la règle « pas de fenêtre surgissante ». Je l'ai constaté par une sonde : la fenêtre apparaît, puis
« Abandonner la vente » ouvre la liste.

**Aucun défaut de l'écran, aucune modification de code applicatif** : seuls les tests changent.

## Correction (tests seulement)
`prix-reference/commun.js`, `nouvelleVente(p, choixSortie)` :
- sans argument : la fenêtre est tolérée et le test répond « Abandonner la vente ». Les autres appelants gardent ce
  comportement ;
- `'abandonner'` ou `'attente'` : la fenêtre est exigée ;
- `'aucune'` : la fenêtre est interdite, la liste doit s'ouvrir directement.

`test-prise-en-charge-totale.js` :
- vente 0 : la fenêtre est exigée, puis abandon. Le bilan vérifie : `remove` en succès, et en base 0 vente, 0 ligne,
  0 compte d'organisme, 0 mouvement (sans filtre) ; le stock est celui d'avant la saisie ;
- après la clôture de la vente 1 : la fenêtre est interdite.

## Résultats
| Test | Avant | Après |
|---|---|---|
| prix-reference/test-prise-en-charge-totale.js | 4/5 (délai de 60 s) | 31/31 |
| Mutation : fenêtre interdite sur la vente 0 encore ouverte | — | 4/5, « fenêtre inattendue » (le garde-fou mord) |
| PriseEnChargeTotaleTest (cohérence, tirages au hasard avec graine fixe) | 10/10 | 10/10 |

Cas couverts par le test :
- taux à 100 % (marque) et à 0 % (A nul sur la ligne marquée) ;
- deux organismes, quantité 2 ;
- paramètre à 0 et à 1 ;
- prix de référence ;
- abandon, et clôture avec part client à 0.

Rapprochement : écran, serveur, base (parts, taux_produit) et ticket (lignes et récapitulatif).

## Non-régression de la vente assurance (domain9, 22 tests prix-reference et ligne-comptant)
- 17 tests au vert.
- Échecs identiques avec l'ancien `commun.js`, donc préexistants :
  - test-base-par-tp-bilan-cloture 22/28 : arrondi d'1 F sur les parts ;
  - test-parametre-0-identique 11/12 : capture au pixel ;
  - test-une-ligne-cochee 23/24 : mesure absente du journal ;
  - test-ticket-differe 13/14 : 1 670 contre 1 671, à ne pas corriger.
- test-grille-identique-parametre-0 : il restait bloqué à 5/6 sur la même fenêtre. Il va maintenant à 9/12, et ses
  3 échecs sont des captures au pixel, de même nature que dans test-parametre-0-identique.

## Contre-vérification Codex (RETOUR_CODEX.md)
1. Diagnostic : la fenêtre est bien la cause, le diff ne touche que les tests.
   - Reconfirmé (sonde, et code `VenteCtr.js` 5896-5947).
   - La sortie par mise en attente est déjà couverte par `test-ventes-sortie-2511.js`.
   - Rien à corriger.
2. `nouvelleVente` pouvait masquer une fenêtre inattendue après une clôture.
   - Reconfirmé : risque de couverture, pas un défaut de l'application.
   - Corrigé par le mode strict `'aucune'` et `'abandonner'`. Prouvé par la mutation, qui échoue.
3. Bilan de l'abandon trop permissif (`[01]/0/0/0` filtré).
   - Reconfirmé : `remove` supprime l'en-tête, les lignes et les comptes.
   - Resserré à `0/0/0/0` sans filtre, avec `remove` en succès et le stock d'avant la saisie.
