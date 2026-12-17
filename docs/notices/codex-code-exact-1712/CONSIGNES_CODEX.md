# Contre-vérification : produit au code exact en tête de la recherche de la vente (17/12/2026)

Lecture seule. Ne rien modifier, ne rien committer, ne rien écrire en base. Répondre en français dans
`docs/notices/codex-code-exact-1712/RETOUR_CODEX.md`.

## Changement à relire
Commits `7a9b7e424..b401c35d5` sur la branche `PRES-/tests-plaque-1712` (`git diff 7a9b7e424 b401c35d5`) :
- `src/main/java/rest/service/impl/SalesServiceImpl.java` : nouvelle méthode `ordreRechercheProduits`, utilisée par
  `produits(QueryDTO, boolean)` (liste de recherche `vente/search`) et par `findOneproduit` (douchette `vente/findone`,
  qui ne garde qu'un produit) ;
- `src/test/e2e/vente/test-recherche-code-exact-1712.js` : nouveau test d'écran.

## Défaut corrigé
Les deux recherches triaient seulement par nom. Taper ou scanner le CIP d'une boîte (5512805) donnait son détail
(5512805D) quand le nom du détail se trie avant (« TROCART G18 P/100  ROSE DET », double espace). Entrée vendait le
détail. Prouvé par le test : il échouait sur l'ancien code et passe sur le nouveau.

## Points à vérifier en priorité (l'utilisateur insiste : « ne pas choisir celui qu'il ne faut pas »)
1. Un cas où le nouveau classement choisit un produit moins juste que l'ancien ? Penser aux codes partagés par
   plusieurs produits, aux EAN égaux au CIP d'un autre produit, au code grossiste, au PSCODE (majuscules), aux produits
   désactivés, aux kits ajoutés en tête par `SalesRessource` (kits=true), à la vente en dépôt.
2. `DISTINCT` + `ORDER BY CASE` + sous-requête `EXISTS` sous EclipseLink et MariaDB : SQL valide, aucun doublon, la
   pagination de la liste et le total (`produitsCount`) restent cohérents.
3. Performance : la sous-requête est-elle évaluée ligne par ligne sur de gros catalogues ? Comparer, si possible par
   EXPLAIN sur `laborex_v1_db` (lecture seule), avec l'ancien ordre.
4. D'autres chemins de l'écran de vente qui choisissent encore un produit par ordre alphabétique sur un début de code
   (dépôt, devis, retour carnet, ajustement, GS1, collage) ?
5. Le test : passe-t-il par le vrai chemin de l'écran ? Ses contrôles prouvent-ils bien le défaut ? Son nettoyage ne
   retire-t-il que ce qu'il a créé ?

Pour chaque point : constat, gravité, fichier et ligne, et « défaut prouvé » ou « suspicion ».
