# Plan du 08/12, point 2 : compte rendu de la contre-vérification

Espace produit : filtre par laboratoire ou par gamme. Pour chaque point de `RETOUR_CODEX.md` : l'avis de Codex, la
reconfirmation, le test et la correction. Seul un point prouvé par un test qui échoue est corrigé.

## Défauts trouvés par les tests avant la relecture

| Défaut | Test qui l'a prouvé | Correction |
|---|---|---|
| Texte + laboratoire : erreur 500. Hibernate refuse un trou dans la numérotation des paramètres (`?1` puis `?3`). | e2e « texte + laboratoire » en échec, erreur relevée dans le journal du serveur | Paramètres numérotés à la suite : règle `parametre`, 20 000 cas de cohérence. L'e2e appelle aussi les 7 combinaisons texte / laboratoire / gamme et compare leur total à la base. |
| Le message d'une DCI sans produit avait changé : « pour DCI X » au lieu de « pour la DCI « X » ». | `espace-produit/test-selecteur-dci.js` : 9/10 | Message d'avant rétabli. Le laboratoire suit le même modèle : « pour le laboratoire « X » ». Le test DCI passe 14/14. |

## Points de Codex

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Un produit à deux stocks actifs occupe deux lignes et compte deux fois. | Préexistant : la recherche donnait déjà une ligne par stock actif. Sur les 7 copies locales, aucun produit n'a deux stocks actifs, et un seul emplacement est utilisé. Le total compte les lignes affichées, en accord avec le tableau. | Remarque |
| 2 | Un laboratoire désactivé pendant qu'il est choisi reste interrogeable par son identifiant. | Cas limite : il faut le désactiver pendant la consultation. Il n'est plus proposé dans la liste (vérifié par l'e2e : labo désactivé absent). | Remarque |
| 3 | Route publique, injection, volume servi | Table et colonne viennent de constantes, toutes les valeurs sont liées. La réponse ne contient qu'id, nom et nombre, 40 au plus. L'e2e vérifie l'accès sans session et les seules clés servies. | Remarque |
| 4 | Ordre entre homonymes, suggestion avec une DCI choisie | L'ordre par désignation est préexistant. Suggestion avec une DCI : cas rare, le lien garde la DCI. | Remarque |
| 5 | Courses de requêtes dans le sélecteur (réponse « laboratoire » arrivée après le passage en « gamme ») | Plausible à la lecture, sans test qui le prouve. | Suspecté, non corrigé ; à prouver d'abord |
| 6 | Accessibilité au clavier (lien sans `href`, état des boutons) | Flèches et Entrée fonctionnent. Le lien de suggestion se clique à la souris. | Remarque |
| 7 | Coût des comptages | Le COUNT ne s'exécute qu'au-delà de 50 lignes. La liste des groupes est bornée à 40 groupes, avec une sous-requête de comptage chacun. | Remarque |
| 8 | Couverture des tests (DCI absente de la matrice, plusieurs stocks) | La DCI est couverte par `test-selecteur-dci.js`. Aucune donnée réelle n'a plusieurs stocks (voir point 1). Le bilan compte les laboratoires, les gammes, les affectations (empreinte) et l'historique. | Remarque |
| 9 | Taille 1920 × 1080 et colonne Emplacement absentes | **Confirmé** (couverture de test) | Ajouté au test : 27/27 |

## Résultats (domain9, un test à la fois)

### Test d'écran du point 2

| Code | Résultat |
|---|---|
| Ancien code (WAR du point 8, sans le filtre) | Échec : le sélecteur est absent, le bilan est rendu |
| Nouveau code | **27/27** |

### Cohérence
`EspaceProduitGroupeCoherenceTest` : 3/3. Les règles sont vérifiées sur 20 000 cas chacune :
- rappel : vrai total, singulier et pluriel, « N premiers affichés », nom du groupe, texte rappelé ;
- paramètres numérotés sans trou.

Les tests existants `EspaceProduitStockTest` et `EspaceProduitAnneeCourbeTest` passent aussi.

### Non-régression

| Test | Résultat |
|---|---|
| `espace-produit/test-selecteur-dci.js` | 14/14 |
| `securite/test-acces-sans-connexion.js` | 14/14 |
| `securite/test-sessions.js` | 12/12 |
| `retours/test-icone-prestige3-1011.js` | 19/19 |

## Où la donnée apparaît, et ce qui la vérifie

### Rapprochement

- **Liste des laboratoires et des gammes** : nom et nombre de produits = base.
- **Produits affichés** : chaque ligne = base (CIP, nom, emplacement, prix, rayon, réserve, total), pour :
  - un laboratoire seul (60 produits, 50 affichés) ;
  - texte + laboratoire ;
  - une gamme seule ;
  - la suggestion ;
  - la recherche par texte après « Effacer ».
- **Rappel et total de l'API** = vrai compte en base, y compris un texte seul qui trouve plus de 50 produits.

### Cas variés couverts

- Laboratoires de 60, 3 et 0 produits.
- Laboratoire désactivé.
- Gamme de 4 produits, dont 2 aussi dans un laboratoire.
- Les 7 combinaisons de filtres.
- Suggestion de laboratoire et de gamme ; aucune suggestion de gamme en mode laboratoire.
- Changement d'interrupteur.
- Ergonomie à 1280 × 600, 1366 × 768 et 1920 × 1080.

### Bilan
- Les laboratoires, gammes et affectations des produits reviennent à l'identique.
- L'historique `t_famille_history` écrit par le déclencheur est retiré.
- Aucune erreur JavaScript.

## Défaut préexistant constaté, hors du point 2

La route de création des laboratoires (`POST v1/laboratoireproduits`) répond « succès » sans rien enregistrer. Sa liste
(`GET`) échoue sur une requête HQL mal formée :

```
... AND o.status=?2 AND  ORDER BY ...
```

Source : `ProduitQueryRepo.countLaboratoire`, journal du serveur de domain9. Le test prépare donc ses données par SQL.
