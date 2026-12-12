# Contre-verification Codex : branche PRES-/vente-attente-assurance-1212 (12/12)

Lecture seule. Ne rien modifier, ne rien committer, ne lancer aucun test d'ecran, n'ecrire dans aucune base.
Retour attendu dans `docs/notices/codex-vente-attente-assurance-1212/RETOUR_CODEX.md` (sortie de la commande).

## Ce qui a change (depuis e20faf362)

`git diff e20faf362..HEAD -- src/main` : un seul fichier de production,
`src/main/webapp/general/app/controller/VenteCtr.js`.

1. Point 2, `onLigneComptantBeforeCheck` : la grille de vente est paginee (10 lignes). Avant, la regle « toutes les
   lignes seraient au comptant » et « vente d'un seul produit » etait jugee sur la seule page affichee : sur une vente de
   14 lignes, cocher les 4 lignes de la page 2 etait refuse a tort, et la ligne seule d'une page 2 ne se cochait pas.
   Desormais : total = max(getTotalCount, lignes chargees) ; si total <= 1 refus « un seul produit » ; si total > lignes
   chargees, l'ecran laisse le serveur juger (PUT vente/item/{id}/comptant, `LigneComptant.refusCochage` sur toutes les
   lignes de la vente) ; sinon, regle d'avant sur les lignes chargees.
2. Point 3 (decision de l'utilisateur) : paiement mobile + mobile ouvert a la vente assurance (type '2') ; carnet
   (type '3') inchange. `handleMobileMoney` (bouton « Associer un autre paiement mobile ») et `buildModeReglements`
   (branche mobile + mobile) acceptent '1' ou '2'.
3. Point 1 (vente en attente qui disparait) : aucun changement de code ; defaut non reproduit.

## Questions

1. Point 2 : le serveur refuse-t-il bien, sur toutes les lignes, ce que l'ecran ne juge plus (derniere ligne non cochee,
   vente d'un seul produit) ? Un cas ou l'ecran laisse passer et le serveur accepte a tort ? Le message du serveur
   est-il affiche a la caissiere (meme texte qu'avant) ? Un cas ou total vaut 0 ou n'est pas a jour (store en cours de
   chargement, ligne ajoutee sans rechargement) qui ferait refuser a tort ?
2. Point 3 : la cloture assurance avec deux reglements mobiles (`cloturer/assurance`, `addReglement`) traite-t-elle
   correctement deux modes mobiles : vente_reglement (deux lignes), mvttransaction (un seul mouvement, montant paye =
   part client), recettes, ticket (chaque mode et son montant), Z de caisse, point mobile money, parts des organismes ?
   Une regle cote serveur reservait-elle le fractionnement mobile + mobile au comptant (refus, ou calcul faux de la
   monnaie, du differe, du ticket monnaie) ? Le carnet reste-t-il bien ferme (bouton cache, branche non prise) ?
3. Point 1 : relire le chemin prevente validee -> reprise a la caisse (scan `searchAndLoadPrevente`, fenetre
   `VentesAttenteFenetre`, liste `PendingCtr.onEdite`) -> remise en attente (`putToStandBy`,
   `VenteSaisieService.mettreEnAttente`, `libererRappelVente`, `saveModeReglementAttente`) -> liste en attente
   (`SalesStatsServiceImpl.getPreVentes`, `PREVENTE_SQL`, `visibleEnAttenteSql`, filtre `lg_USER_ID` sans
   str_SHOW_VENTE, statut 'is_Process' seul dans la fenetre et le scan). Voyez-vous un enchainement ou la vente sort de
   la liste sans etre supprimee (etat_saisie reste EN_COURS, utilisateur change, date, statut 'pending', nature, ligne
   absente) ? Le `merge` de l'entite entiere dans `libererRappelVente` (cache partage EclipseLink) peut-il ecraser une
   colonne ecrite en SQL natif juste avant ?
4. Tests : `src/test/e2e/vente/test-comptant-pages-1212.js`, `test-assurance-deux-reglements-1212.js`,
   `test-prevente-reprise-attente-1212.js`, `test-vente-attente-rappels-1212.js`. Rejouent-ils de vrais clics ?
   Controles manquants (rapprochement ecran / ticket / base, bilan avant / apres, cas varies) ? Faux positifs ?

Pour chaque point : fichier et ligne, defaut preexistant ou introduit, gravite, et le test qui le prouverait.
