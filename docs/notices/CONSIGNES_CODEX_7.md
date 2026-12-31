# Consignes Codex 7 : relecture de deux corrections (suite de Codex 6)

Tu ne modifies rien. Relis `git diff 246f92727 HEAD -- src/main/java` (branche PRES-/fusion-article-3112). Reponds
point par point : CONFIRME / SUSPECTE / ECARTE, gravite, fichier:ligne, scenario.
1. `MouvementProduitImpl.cloreAjustement` (v2) refuse un ajustement de zone RESERVE (code ZONE), rien n'est ecrit.
2. `FusionProduitService.annuler` : identifiants source / cible lus par `fichesDeLaFusion` (REQUIRES_NEW, appel par
   `ctx.getBusinessObject`), fiches verrouillees dans l'ordre, puis la fusion FOR UPDATE. Juge : ordre des verrous face a
   `executer`, au rattrapage d'UG, a l'annulation de facture ; vue de lecture de la transaction (le controle « le stock a
   bouge depuis la fusion » doit voir une vente validee pendant l'attente) ; fusion supprimee ou deja annulee entre les
   deux lectures ; appel REQUIRES_NEW depuis une transaction ouverte.
