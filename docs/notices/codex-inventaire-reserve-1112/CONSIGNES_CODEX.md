# Contre-vérification par Codex : inventaire de réserve, mouvement à la clôture (11/12)

Relecture **en lecture seule** de la branche `PRES-/inventaire-reserve-mouvement-1112` (partie de
`origin/integration/recette-2026-10-29`, `5b0354009`). Ne rien modifier, ne rien écrire en base, ne lancer aucun test
d'écran ni aucun serveur. Rendre l'avis dans la réponse. Voir le diff : `git diff 5b0354009..HEAD`.

## Le défaut

Base leana, AERIUS CP BT30 : réserve à 15 sur la fiche, aucune ligne dans le suivi mouvement article complet. Cause :
la clôture d'un inventaire de réserve (`CommandeServiceImpl`, branche `isReserve`) n'exécutait que
`ClotureInventaireSql.STOCK_PAR_TYPE` (type 2) : la quantité de réserve était remplacée sans aucun mouvement. Le suivi
complet (`ProduitServiceImpl`) lit `t_mouvement_reserve` et part du principe que cette table est la seule voie de
modification de la réserve.

## Ce qui a été modifié

- `ClotureInventaireSql.MOUVEMENT_RESERVE` (nouveau) : un ajustement de réserve par ligne dont la réserve change
  (réserve avant = valeur en base, après = quantité comptée, rayon inchangé, origine `INVENTAIRE`, nom de l'inventaire
  en commentaire). Exécuté avant `STOCK_PAR_TYPE`, dans la même transaction.
- `CommandeServiceImpl` : appel de cet ordre dans la branche réserve de la clôture.
- `ReserveServiceImpl` : libellé « AJUSTEMENT RESERVE (inventaire) » dans l'historique ; l'annulation d'un tel
  mouvement est refusée avec un message propre.
- Tests : `ClotureInventaireSqlTest.inventaireDeReserveTrace` ;
  `src/test/e2e/inventaire/test-inventaire-reserve-mouvement-1112.js` (écran : 7/11 avant, 11/11 après).

Tests existants rejoués après correction (domain4, base clementine) : `test-inventaire-cloture-animation` 12/12,
`test-inventaire-cloture-procedure` 13/13, `test-reserve-inventaire-controle-0312` 52/52,
`test-reserve-maj-rapide-0812` 26/26, `test-historique-inventaire-0812` 27/27, `ui-suivi-mvt-article` 5/5.
`test-inventaire-ecarts-reserve-2211` 18/19 (total par emplacement du PDF des écarts ; ce test ne clôture rien).

## Ce qui est demandé

1. Relire le diff : régression, cas oublié, erreur de calcul, risque sur les données.
2. Points à regarder de près :
   - l'ordre SQL : mêmes lignes que `STOCK_PAR_TYPE` ? doublons possibles (plusieurs lignes de stock de réserve ou
     plusieurs lignes d'inventaire pour un produit) ? valeurs nulles ? paramètres nommés mal lus (deux-points) ?
   - d'autres écrans ou calculs lisent-ils `t_mouvement_reserve` et seraient faussés par un ajustement d'origine
     `INVENTAIRE` (historique de la réserve, exports, suivi complet et son détail par jour, stock de réserve à une
     date, annulations, MAJ rapides, tableaux de bord, synchronisations mobiles) ?
   - d'autres chemins modifient-ils la réserve sans mouvement (ancienne procédure stockée, JSP, import, rattrapage de
     clôture `rattrapage_cloture_inventaire`, création du stock de réserve) ?
   - le refus d'annulation : est-il placé au bon endroit, d'autres chemins d'annulation existent-ils ?
   - une base où la colonne `str_ORIGINE` ou `str_COMMENTAIRE` manquerait ferait-elle échouer toute la clôture ?
   - libellés : français correct, aucun terme technique montré à l'utilisateur.
3. Lancer si possible `mvn -o -q -Dtest=ClotureInventaireSqlTest test` (JDK 11). Sinon le dire.
4. Pour chaque point : fichier et ligne, gravité, et dire si le défaut existait avant la branche.
