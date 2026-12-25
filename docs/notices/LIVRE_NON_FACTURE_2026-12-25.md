# Livré non facturé : cadrage (25/12/2026)

Branche `PRES-/livre-non-facture-2512`, partie de integration `52fca0b26`. État : cadrage et règles de calcul seulement.

## Règles validées
1. Vente possible avant la facture.
2. Le montant du BL ne compte pas ces boîtes.
3. Prix facturé différent : la ligne et la valeur du stock restant sont corrigées, pas les ventes déjà faites.
4. Reprise par le grossiste : seules les boîtes en stock repartent, le reste demeure « à facturer ».

## Parcours prévu
1. **Entrée en stock** : sur la ligne du BL, une quantité « non facturée » (0 à la quantité de la ligne).
2. **À régulariser** : nouveau menu, par grossiste, avec quantité, valeur et ancienneté.
3. **Facture reçue** : numéro, date, quantité et prix facturés ; en une ou plusieurs fois.
4. **Reprise** : sortie de stock par un retour fournisseur, sans avoir (rien n'a été facturé).

## Points relevés dans le code
| Lecteur | Conséquence |
|---|---|
| Modification d'un BL (`EtatControlBonServiceImpl`) | exige HT = somme des lignes + frais : doit exclure les boîtes non facturées, sinon le BL n'est plus modifiable |
| Montant saisi à la création | peut déjà être celui de la facture : ne pas retirer deux fois |
| Changement de prix d'une ligne (`modifierPrixLigneBl`) | recalcule sur toute la quantité : à limiter aux boîtes facturées |
| Mouvement d'achat (`addTransactionBL`) | reprend le montant du BL à l'entrée : à garder égal au BL |
| Récap TVA | TVA déductible = TVA du BL, au mois de sa date de livraison |
| État de contrôle | avoir = quantité retournée × prix d'achat : serait faux pour une boîte jamais facturée |
| Annulation complète d'un BL | contre-passe le BL : ses lignes à régulariser doivent être closes |
| Prix moyen | la boîte entre au prix prévu (pas à zéro comme une UG), corrigé à la facture |

## Décidé le 25/12
Facture reçue un autre mois que le BL : montant et TVA comptés au mois de la facture ; le BL d'origine ne bouge pas.

## Fait
- Saisie : colonne « NON FACT. » sur le BL ouvert ; HT, TVA et TTC du BL diminuent aussitôt.
- Menu « Livré non facturé » : liste à régulariser, facture reçue (pièce de régularisation à sa date), reprise par le
  grossiste, onglet des factures et reprises, annulation d'une facture.
- Règle 3 : une boîte n'est revalorisée qu'une fois ; l'annulation rend la fiche et le prix moyen d'avant. La ligne du
  BL prend le prix facturé si elle est entièrement non facturée, entièrement facturée et à un seul prix.
- Un retour ordinaire (avec avoir) refuse les boîtes pas encore facturées ; l'annulation du BL complet ne les réclame
  pas ; une demande renvoyée deux fois ne passe qu'une fois.
- Annuler des factures dans n'importe quel ordre rend le prix moyen de départ ; deux BL du même produit ne corrigent pas
  deux fois la même boîte.
- Annuler une facture recalcule le prix moyen comme si elle n'avait pas existé : les entrées et les autres factures du
  produit sont rejouées sans elle (V9.0.9 garde le stock lu à la facture). La fiche suit la facture encore active.
- Une facture arrivée après une rupture de stock ne corrige pas les boîtes d'un autre BL.
- Deux factures du même produit s'annulent en même temps sans erreur.
- Refusés : annuler une facture dont les boîtes sont sur un retour, supprimer un BL entré ou sa facture, un avoir sur
  des boîtes jamais facturées, l'entrée en stock après une réponse perdue.

## Tests
- Cohérence : `LivreNonFactureCoherenceTest`, 20 000 cas par règle.
- Écran, rapprochement et bilan : `achats/test-livre-non-facture-2512.js` (45 contrôles).
- Valeur du stock, retours, verrous, pilotage : `achats/test-livre-non-facture-valeur-2512.js` (24 contrôles).
- Annulation d'une facture : `achats/test-livre-non-facture-annulation-2512.js` (23 contrôles, 14 en échec avant correction).

## Défauts d'avant, non touchés
- L'annulation d'un BL complet peut rendre le stock négatif si des boîtes ont été vendues.
- Les marges du pilotage utilisent le prix d'achat actuel de la fiche.
- Annuler un retour fournisseur rend plus de boîtes aux lots qu'il n'en avait pris (même échec sur le lot 14).
- Le pilotage par famille compte les unités gratuites dans les achats.
