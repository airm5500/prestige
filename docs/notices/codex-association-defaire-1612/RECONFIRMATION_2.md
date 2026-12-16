# Reconfirmation de la seconde relecture Codex (16/12)

| Point Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| 1. Prix d'achat faux apres un choix « a verifier » | Confirme : `DefaireAssociation` ne voyait que la quantite de la ligne | `DefaireAssociationCoherenceTest.choixAVerifierApresAssociation` (cas exact de Codex : 2 boites a 610 au lieu de 625) | « Defaire » refuse si la ligne (quantite, UG, montant) a change depuis l'association ; le PAF d'avant est alors toujours exact |
| 2. Creation des BL en lot sur une ligne defaite | Confirme : `aReconcilier` ne lisait que la longueur de `nonReconnus` | cas (8) de `test-association-defaire-cas-1612.js` : ECART au lieu de A_RECONCILIER sur 411beee52 | `ReconciliationRestante` partage par la relecture et la creation en lot (la trace fait foi) |
| Meme fiche sur deux commandes | Confirme (scenario sequentiel, sans course) | cas (9) : « Defaire » rendait l'ancien code alors que la commande 4 s'appuie sur A6 | refus si une association plus recente du meme produit existe dans une autre commande |
| Reprise dans un autre champ (code article repris comme EAN) | Suspecte, non prouve par un test d'ecran | aucun | non corrige |
| Requete forgee sur une trace « a verifier » | Hors parcours d'ecran | aucun | non corrige |
| « Creer » avant le verrou | Comportement d'avant | aucun | non corrige |
| Garde BL sur « Creer » et « a verifier » | Suspecte, deduite du code | aucun | non corrige |
| Repli sans origine (premiere sauvegarde echouee) | Suspecte, moyenne | aucun | non corrige |
| Commande sans ligne absente de la liste | Comportement d'avant (jointure interne) ; non bloquant selon Codex | aucun | non corrige, a traiter a part |

Campagne domain8 sur 3c477b5ec : cas limites 22/22, Defaire 29/29, concurrente 14/14, codes contradictoires 36/36,
code grossiste 20/20, lot5 18/18, desactives 13/13, analyse 17/17, numero BL 36/36, masse 86/86, Copharmed 15/15,
UG 48/48, masse et creations 8/8 ; creation en lot 21/25 (precondition DPCI/extranet absente sur providence, l'etat
A_RECONCILIER de C reste juste) ; similarites 60/61 (preexistant). Unitaires 90/90.
