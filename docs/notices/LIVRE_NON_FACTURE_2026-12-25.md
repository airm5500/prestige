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

## À décider
Facture reçue un autre mois que le BL : montant et TVA comptés au mois de la facture, ou ajoutés au BL d'origine.

## Fait
`LivreNonFacture` (quantité, montant, reste, reprise, prix moyen) et `LivreNonFactureCoherenceTest` : 20 000 cas par
règle, vert ; rouge 3 sur 3 avec trois défauts introduits exprès.
