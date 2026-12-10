# Plan du 08/12, point 1 : compte rendu

Branche `PRES-/plan0812-point1-historique-inventaire`, commit `f93e62606`.

## Ce qui est livré
- À la clôture d'un inventaire (écran « Travaux d'Inventaire », chemin REST `cloturerInvetaire`), une ligne
  « Inventaire » est ajoutée à l'historique de chaque fiche retenue. Elle est écrite après la validation de la clôture,
  à part (asynchrone, sa propre transaction) : rien n'est écrit pendant la clôture.
- Ligne : « Inventaire rayon|réserve n° X « nom » : écart ±N / aucun écart » + « Stock rayon|réserve : théorique → compté ».
- Valeurs avant ET après en gras dans l'historique de la fiche (tous types) ; libellé du champ sans gras.
- Inventaires passés non repris (décision).

## Endroits où la donnée apparaît, et test de rapprochement
- Base (`t_inventaire_famille`), journal (`t_event_log`), écran Historique, Excel, PDF :
  `src/test/e2e/stock/test-historique-inventaire-0812.js`, ligne par ligne (Excel cellule par cellule).
- CSV : `HistoriqueFichePeriodeExportCoherenceTest`.

## Règles de calcul, et test de cohérence
- écart = compté − théorique, signe, milliers, description ≤ 2000 caractères :
  `JournalInventaireCoherenceTest` (20 000 cas, graine 20261208) ; historique et exports :
  `HistoriqueFicheCoherenceTest`, `HistoriqueFichePeriodeExportCoherenceTest`.

## Traces attendues, et test de bilan
- Stocks après clôture = comptés (ligne non retenue inchangée) ; journal « Inventaire » +7 exactement pour 7 lignes
  retenues, 0 pour la ligne non retenue ; données d'essai retirées (e2e ci-dessus).

## Cas variés
+3, −2, aucun écart, depuis 0 (0 → 4), milliers (1 200 → 970), ligne non retenue, réserve (+2, −3), même fiche dans
deux inventaires (la plus récente d'abord).

## Échec d'abord, puis réussite
- e2e : 6/10 sur l'ancien code (journal vide, historique sans inventaire), 27/27 sur le nouveau.
- Tests unitaires : en échec (compilation) avant le code, puis verts.

## Non-régression (domain9, base laborex_v1_db)
seuil-detail 17/17, clôture animation 12/12, liste 7/7, procédure 13/13, saisie-clôture 6/6, retenue-droits 12/12,
historique-fiche 22/22, traces-lot 31/31, traces-fiche 27/27 (deux passes ; un 23/27 isolé dans la première série, non
reproduit), 8 tests inventaire au vert, raccourcis-zone 34/34 (un échec `setText` isolé, présent aussi sur l'ancien
code), colonnes 7/7.

## Contre-vérification Codex (`RETOUR_CODEX.md`) : avis, reconfirmation, suite
1. Perte du journal si arrêt entre la clôture et l'écriture : reconfirmé ; limite connue du choix « écriture différée »
   validé par l'utilisateur ; avertissement journalisé. Pas de correction. À décider : reprise au démarrage ?
2. Doublons en concurrence / reclôture d'un inventaire déjà clôturé : la clôture ne vérifie pas l'état de l'en-tête
   (préexistant, l'écran ne propose pas la clôture d'un inventaire clos). Suspecté, aucun test qui échoue : pas de
   correction.
3. Volumes (10 000 lignes) : remarque ; paquets de 200, hors de la clôture. Mesure de charge à faire si souhaitée.
4. Écart au-delà d'`Integer.MAX_VALUE` : hors plage réelle des stocks. Remarque.
5. Date de la trace = date d'écriture (quelques ms après la clôture) : suspecté, sans effet mesuré. Échappement HTML
   confirmé correct.
6. Gras étendu à tous les types : voulu (demande « valeurs changées en gras »), couvert par historique-fiche 22/22.
7. Limites des tests (écriture synchrone non distinguée, PDF par recherche de texte) : remarque ; le PDF est vérifié
   en ordre de lecture (`pdftotext -raw`).
8. Colonne à 255 caractères : **faux positif**, `str_DESCRIPTION` est `varchar(2000)` sur laborex_v1_db,
   laborex_audit et capitale. Chemin JSP : appelé par aucun écran (vérifié au départ).
