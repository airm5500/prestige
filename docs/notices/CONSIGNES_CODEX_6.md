# Consignes Codex 6 : relecture des corrections du retour de Codex 5 (fusion de produits)

Tu ne modifies rien. Relis le diff `git diff 56f8b3998 246f92727` (branche PRES-/fusion-article-3112) et le test
`src/test/e2e/stock/test-fusion-codex5-3112.js`. Retour attendu dans ta reponse, point par point : CONFIRME / SUSPECTE /
ECARTE, gravite, fichier:ligne, scenario precis.

Corrections a juger (retour precedent : docs/notices/codex-lot-fusion-3112/RETOUR_CODEX.md) :
1. Point 6 : `RetourFournisseurServiceImpl.returnFullBonLivraison` refuse l'annulation complete d'un BL dont une ligne porte
   une fiche absorbee (`FusionProduitService.blAvecFicheAbsorbee`) ; `EtatControlBonServiceImpl` grise le bouton avant le
   clic avec le meme motif. Le retour partiel etait deja refuse par le controle de stock (0 en stock).
2. Point 9 : `MouvementProduitImpl.cloreAjustement` (v2) recalcule le stock final sur le stock courant et refuse une ligne
   negative, comme v1 (`MvtProduitServiceImpl.cloreAjustement`). Format de reponse : success, msg (+ avecRefus, nbRefus).
3. Point 18 : `FusionProduitService.pkey(fusion, type, emplacement)` ; lecture de l'annulation `pkey = id OR pkey LIKE
   CONCAT(id, '-%')` (anciennes fusions). Cherche toute autre lecture par pkey d'un mouvement de fusion.
4. Point 14 : `FusionProduitRessource.refusEmplacement` sur apercu, executer, annuler.
5. Point 12 : `ficheAbsorbee` en LOCK IN SHARE MODE. Juge le risque d'interblocage avec `executer` (ordre des verrous) et
   avec l'annulation d'une facture de livre non facture.
Non corrige, non prouve sur ce poste (mode de reapprovisionnement semois, gestion inactive) : point 7.

Cherche aussi : regression pour un produit jamais fusionne, message vide, BL avec plusieurs fiches absorbees, emplacement
nul, ajustement sur la reserve (v2 n'a pas de zone), double cloture.
