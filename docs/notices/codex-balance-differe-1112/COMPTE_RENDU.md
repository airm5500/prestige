# Balance vente caisse (PDF) : différé clients en face du TOTAL CAISSE (11/12/2026)

- **Demande** : dans le PDF de la balance vente caisse, mettre « Différé clients (ventes à crédit) » en face du TOTAL CAISSE, pour n'avoir qu'une seule ligne.
- **Correction** : `EditionBalance.lignes` place le libellé et le montant du différé dans les colonnes de droite (c3 / c4) de la ligne TOTAL CAISSE.
  - Sans total caisse, le différé garde sa propre ligne, comme avant.
  - Le gabarit jrxml est inchangé : il n'y a rien à copier dans REPORTS.
  - Le différé prend le style de la ligne du total : gras, fond bleu clair.
- **Test** : `BalanceCreditCaisseCoherenceTest.pdfPorteLesMemesMontantsQueLaVue`, sur des tirages au hasard (différé nul, partiel ou total).
  - Il vérifie le libellé en c3, le même montant que la vue en c4, et un différé affiché une seule fois.
  - Il échoue sur l'ancien code (`expected: <Différé clients...> but was: <>`) et passe sur le code corrigé, comme `BalanceVenteCaisseJrxmlTest`.
- **Où la donnée apparaît** : à l'écran de la balance, lu dans la ventilation JSON, et dans le PDF par `EditionBalance`. Le test compare le PDF à la ventilation, qui est aussi la source de l'écran.

## Contre-vérification Codex (`RETOUR_CODEX.md`) et reconfirmation

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1. Construction des lignes | Aucun défaut ; cas sans total ou sans différé conformes | D'accord (code relu) | Aucune |
| 2. Rendu Jasper | Aucun défaut ; gras sur fond bleu, largeur suffisante ; à confirmer sur un PDF rendu | À vérifier par l'utilisateur sur domain1 | Aucune |
| 3. Autres lecteurs | Un seul appelant : le PDF. L'écran lit la ventilation | D'accord | Aucune |
| 4. Couverture du test | Faible : branches « objet absent » non exercées ; le test Jasper ne contrôle pas la disposition (antérieur) | D'accord, aucun défaut prouvé | Aucune correction |
