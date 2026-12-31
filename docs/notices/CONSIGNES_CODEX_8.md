# Consignes Codex 8 : relecture du seul differentiel 0101323cc..HEAD (branche PRES-/fusion-article-3112)

Tu ne modifies rien. Relis `git diff 0101323cc HEAD`. Reponds point par point : CONFIRME / SUSPECTE / ECARTE, gravite,
fichier:ligne, scenario.
1. `EtatControleAchatService.lister` : refus `blAvecFicheAbsorbee` ajoute (meme message que le serveur), champ
   `refusAnnulation` ajoute a la reponse.
2. `RetourFournisseurServiceImpl.returnFullBonLivraison` : apres `RetoursDuBl.refusAnnulation` (verrou du BL et de ses
   lignes), `FusionProduitService.ficheAbsorbeeDuBlVerrouille` verrouille les fiches du BL triees par identifiant puis
   cherche la fusion en LOCK IN SHARE MODE. Juge l'ordre des verrous (BL, lignes, fiches, fusion, stocks) face a
   `executer`, a l'annulation d'une fusion, a la vente, a l'entree en stock, et la vue de lecture de la suite du
   traitement (stocks lus sans verrou dans `validerFullBlRetourFournisseur`).
3. `MouvementProduitImpl.cloreAjustement` (v2) : toutes les lignes refusees -> success=false, code REFUS, liste dans msg,
   ajustement laisse ouvert, aucune notification ; refus partiel inchange.
Tests : `src/test/e2e/stock/test-fusion-codex5-3112.js`, `src/test/e2e/stock/test-fusion-annulation-bl-concurrente-3112.js`.
