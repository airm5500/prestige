# Contre-vérification par Codex, second passage : points 9 et 10 de la fusion de produits (13/12)

Relecture **en lecture seule** du commit `511215d37` (branche `fusionArticle`). Ne rien modifier, ne rien écrire en
base, ne lancer aucun serveur ni test d'écran. Rendre l'avis dans la réponse. Diff : `git diff a5d335a68..511215d37`
(les commits intermédiaires ne touchent que la notice).

## Ce qui a été corrigé

- **Point 9** : colonnes Fusion + / Fusion − (types 16 et 18 / 15 et 17) dans le suivi mouvement article complet :
  grille (`MonitoringArticleComplet.js`), détail jour par jour et calcul du stock de fin au survol
  (`MvtArticleCompletCtr.js`), export Excel (`ProduitServiceImpl.exportSuiviMvtArticleComplet`), PDF de la liste et
  fiche PDF de l'article (`SuiviMvtCompletPdf`).
- **Point 10** : la fusion et son annulation écrivent dans `t_mouvement_reserve` un ajustement par fiche (avant / après,
  rayon officine inchangé, origine `FUSION`) quand de la réserve est transférée (`FusionProduitService.mouvementReserve`).
  L'écran des réserves refuse d'annuler seul un tel mouvement et le libelle « (fusion) » (`ReserveServiceImpl`).
- Test : `src/test/e2e/stock/test-fusion-suivi-complet-1312.js` (7/17 sur l'ancien code, 23/23 après).

## Ce qui est demandé

1. Régression, cas oublié, erreur de calcul, risque sur les données.
2. De près :
   - colonnes : mêmes valeurs partout (grille, détail, Excel, PDF), totaux de la fiche PDF, alignement des colonnes
     (nombre d'en-têtes = nombre de cellules), largeurs ;
   - autres lecteurs de `t_mouvement_reserve` (historique, liste des ajustements, MAJ rapides, inventaires de réserve,
     exports, tableaux de bord, synchronisations) qui compteraient mal un ajustement d'origine `FUSION` ;
   - ordre des mouvements dans la même seconde (fusion puis annulation) pour la réserve de fin de journée ;
   - fusion sans réserve : aucun mouvement de réserve écrit ;
   - autres chemins qui annuleraient ou modifieraient ce mouvement.
3. Pour chaque point : fichier et ligne, défaut introduit ou préexistant, gravité, et le test qui le prouverait.
