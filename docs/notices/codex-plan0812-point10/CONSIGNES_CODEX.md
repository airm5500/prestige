# Contre-vérification Codex : plan du 08/12, point 10 (annulation d'un ajustement ou d'un retour par le mouvement inverse)

Tu contre-vérifies **en lecture seule** : aucun test lancé, aucune écriture en base ni dans le dépôt, aucun commit,
n'ouvre pas `D:\CONF`. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX.md` (ce dossier).

Branche `PRES-/plan0812-point10-annulations`, comparée à sa base `d791dc7ab` : `git diff d791dc7ab...HEAD`.
Conception : `C:\Users\AIRMAN\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_1ae8aee0-93b5-41ad-a9d1-c67e7da4b230\plan0812-point10-conception.md`.

## Besoin validé par l'utilisateur

Annuler (ou supprimer) un ajustement clôturé ou un retour fournisseur validé doit faire le mouvement inverse, pas
seulement changer un statut :
- opération encore en cours : simplement supprimée ;
- inventaire clôturé après l'opération : refus, à corriger à la main ;
- avoir reçu : refus avec un message explicite ;
- droit dédié et motif obligatoire ;
- toute correction de données passée : script manuel, jamais Flyway ;
- écrans sur l'API REST ; les anciennes JSP sont gardées par des garde-fous.

## Ce qui a changé

- Migration `V8.3.3__annulation_ajustement_retour.sql` :
  - tables des motifs et des annulations, clé unique (type, opération) ;
  - `t_ajustement.lg_AJUSTEMENT_ORIGINE_ID` ;
  - droits `P_ANNULER_AJUSTEMENT` et `P_ANNULER_RETOUR_FRS`.
- `RegleAnnulationStock` (règles pures) et `AnnulationStockService`, ressource `v1/annulation-stock` :
  - motifs ;
  - droits ;
  - annuler un ajustement (rayon : ajustement inverse et mouvements 07/08 opposés ; réserve : `ajusterReserve`) ;
  - annuler un retour (mouvement 09 de quantité négative, clé `ANNUL-` + ligne, statut `cancel`) ;
  - supprimer un retour non validé ;
  - trace.
- Lots rendus par `rendreAuxLotsSortis` (règle `remiseAuxLots`) :
  - ordre : lot choisi, puis lots du BL, puis lots numérotés et datés ;
  - chaque lot est plafonné à sa quantité reçue.
- `RetourEtats` et `RetourAttenteService` : état « Annulé », qui, quand, motif, filtre « Annulés ».
- `MvtProduitServiceImpl` : filtre `ANNULE` ; marquage des ajustements annulés dans la liste.
- `ReserveServiceImpl.annulerMouvement` : refuse un mouvement de type ajustement. C'est un garde-fou, sans test d'écran :
  il n'est atteignable que par l'annulation d'une ligne de suggestion de réserve.
- Garde-fous des JSP : `AjustementManagement.removeAjustement` / `RemoveAjustementDetail`,
  `retourFournisseurManagement.DeleteTRetourFournisseur*`.
- Écrans :
  - `retourFrsManager.js` : Annuler avec motif, Supprimer en REST, filtre, infobulle ;
  - `Ajustement.js` et modèles ;
  - `correctifs-affichage.js` : `PrestigeMotifVente` avec `url`, `PrestigeToast` `multiligne`.
- Tests unitaires :
  - `RegleAnnulationStockCoherenceTest` (8 tests, milliers de cas, graine fixe) ;
  - `RetourEtatsCoherenceTest`.
- Tests d'écran :
  - `src/test/e2e/retours/test-annulation-retour-0812.js` (31 contrôles) ;
  - `src/test/e2e/stock/test-annulation-ajustement-0812.js` (31 contrôles).
- Défauts trouvés par ces tests et corrigés :
  - `tinyint(1)` lu en `Boolean` ;
  - clé `pkey_unq` déjà prise ;
  - lots sans numéro crédités à tort.

## Questions précises (pour chaque point : fichier et ligne, introduit ou préexistant, gravité, scénario de test qui le prouverait)

1. Exactitude de l'inverse :
   - stock du rayon et de la réserve, lots, mouvements (type, signe, quantité, stock avant et après, emplacement) ;
   - suivi des mouvements (stock initial + entrées − sorties = stock actuel) ;
   - retour de plusieurs lignes, ligne refusée par le grossiste, retour des manquants (`bool_SANS_SORTIE_STOCK`) ;
   - lot choisi sur la ligne, produit déconditionné, ajustement de réserve fait à un autre emplacement.
2. Concurrence :
   - deux annulations simultanées (verrou pessimiste, clé unique) ;
   - vente pendant l'annulation (stock verrouillé, `@Version`) ;
   - double clic dans l'écran ;
   - transaction : tout ou rien, y compris si `ajusterReserve` échoue à la 2e ligne.
3. Refus :
   - inventaire clôturé après l'opération (la requête `inventaireApres` est-elle juste ? quel horodatage ?) ;
   - avoir reçu, réponse du fournisseur, BL retiré ;
   - stock insuffisant ;
   - déjà annulé, annulation d'une annulation ;
   - droits, motif « Autre » sans texte.
4. Régressions :
   - autres lecteurs de `str_STATUT = 'cancel'` sur les retours (avoirs, relevés, exports, PharmaML, impressions, totaux) ;
   - lecteurs de `hmvtproduit` 09 avec une quantité négative (balance, valorisation, statistiques, tableau de bord) ;
   - lecteurs de la clé `ANNUL-…` ;
   - ajustements inverses dans les états et les exports ;
   - JSP gardées : un appelant légitime est-il bloqué ?
   - `PrestigeMotifVente` (ventes) inchangé ?
5. Données écrites sans lecteur, ou lecteur sans test (`t_annulation_stock.lignes`, `quantite`, `commentaire`,
   `lg_AJUSTEMENT_ORIGINE_ID`, historique `ANNULATION` et `SUPPRESSION`).
6. Les tests prouvent-ils vraiment ce qu'ils annoncent ?
   - oracles tautologiques ;
   - nettoyage exact, y compris après une exception ;
   - quel faux code passerait encore ?
7. Toute autre erreur (sécurité, injection, textes, règles du dépôt `CLAUDE.md`).

Retour : liste numérotée ; chaque point est classé confirmé, suspecté ou remarque.
