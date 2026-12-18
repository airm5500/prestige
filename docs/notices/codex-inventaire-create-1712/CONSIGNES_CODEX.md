# Contre-vérification Codex : création d'inventaire depuis « Évaluation des ventes » (17/12)

Lecture seule : aucune modification de fichier, aucun commit, aucune écriture en base, aucune commande asadmin, aucun
test lancé. Ne pas ouvrir D:\CONF\LABOREX\CONF.

## Constat (production, 17/12)
- Bouton « Créer inventaire » de l'écran Évaluation des ventes (`api/v1/evaluation-vente/create-inventaire`) :
  5 min 38 s.
- Pile du relevé de blocage : `InventaireServiceImpl.create` -> `findByProduitId` -> auto-flush Hibernate
  (`IdentityMap.entryArray`) à chaque produit. Le coût est quadratique.
- Pendant toute la transaction, l'insertion de `t_inventaire` (clé étrangère vers `t_user`) gardait la ligne
  `t_user` du créateur verrouillée. Ses 4 tentatives de connexion ont attendu 50 s puis échoué (`Lock wait timeout`,
  update `t_user` dans `UserServiceImpl.ouvrir`).

## Changement (diff `fusion-1712..HEAD`, `InventaireServiceImpl.create(Set, String, String)`)
- Les fiches de stock actives à l'emplacement sont lues avant toute écriture.
  - Lecture par lots de 1000 identifiants (JPQL, projection scalaire : produit, fiche, stock disponible).
  - Aucune entité n'est chargée.
  - Même règle qu'avant : une fiche par produit, la première lue.
- Aucun produit retenu : rien n'est créé, retour 0. Avant : persist puis remove.
- Sinon :
  - `persist` de l'en-tête puis `flush` ;
  - lignes insérées par `INSERT` natif à plusieurs lignes, par lots de 500 ;
  - mêmes colonnes et valeurs que `saveInventaireFamille` : `dt_UPDATED` et `str_COMMENTAIRE` à NULL,
    `str_UPDATED_ID` vide, `bool_INVENTAIRE` vrai, `int_NUMBER` = `int_NUMBER_INIT` = stock disponible,
    `dt_CREATED` = celle de l'en-tête ;
  - `addSynchronizedEntityClass(TInventaireFamille.class)`.
- Nouveau test d'écran `src/test/e2e/inventaire/test-inventaire-creation-evaluation-1712.js`.

## Résultats (domain11, base capitale, 6 861 produits vendus, 3 fiches désactivées le temps du test)
| Mesure | Ancien code | Nouveau code |
|---|---|---|
| Durée de la création | 439 s | 1,2 à 6,2 s selon les passages, 1,7 s au dernier |
| Connexions du même utilisateur pendant la création | 3 attentes de 50 s, puis refus | réussies |
| Verrou de la ligne `t_user` (sonde `FOR UPDATE` toutes les 50 ms) | — | 0,256 s au plus |
| Résultat du test final | (rejeu en cours) | 17/17 |

- Une première version (entités chargées, une insertion par ligne) laissait encore les connexions attendre 3 s :
  le flush de fin passait en revue les milliers d'entités chargées.
- Signature sans identifiants (en-tête, lignes triées toutes colonnes, produits écartés) : identique entre l'ancien et
  le nouveau code (6 858 lignes, 3 écartés).

## Points à vérifier
1. **Équivalence des lignes** :
   - colonnes insérées par Hibernate pour `TInventaireFamille` (entité `dal/TInventaireFamille.java`) contre l'`INSERT`
     natif : manque-t-il une colonne, une valeur par défaut de la base qui différerait (voir `SHOW CREATE TABLE` dans
     le test ou les migrations Flyway) ?
   - arrondi de `dt_CREATED` (paramètre TIMESTAMP contre `@Temporal`) ;
   - `int_NUMBER_AVAILABLE` NULL ;
   - paramètre ordinal `?p+1` répété deux fois dans la même ligne : accepté par Hibernate 5.4 ?
2. **Sémantique** :
   - avant, chaque recherche faisait un auto-flush. Un appelant qui modifie une fiche de stock dans la même
     transaction avant `create` voit-il encore sa modification ? La projection JPQL fait-elle toujours l'auto-flush ?
   - liste des appelants de `create(Set...)` : `EvaluationVenteServiceImpl` et une dizaine de ressources (grep
     `inventaireService.create`).
3. **Cache de second niveau** :
   - `executeUpdate` natif avec `addSynchronizedEntityClass` : quelles régions sont invalidées ?
   - une lecture ultérieure de `TInventaireFamille` dans la même transaction ou par cache pourrait-elle manquer les
     lignes ? Aucune entité ligne n'est plus dans le contexte de persistance : un appelant s'en servait-il ?
4. **Limites** :
   - taille des requêtes : 1000 identifiants dans `IN`, 500 lignes × 3 paramètres + 2 ; `max_allowed_packet` ;
   - Set vide, identifiant NULL, produit en double, plusieurs fiches actives pour un produit (la première lue).
5. **Verrous** : l'en-tête est maintenant inséré juste avant les lignes. Reste-t-il une autre écriture tôt dans la
   transaction (appelant) qui tiendrait `t_user` ?
6. **Tests** :
   - le test échoue-t-il sur l'ancien code pour les bonnes raisons (délai, sonde, connexions) ?
   - les produits écartés sont-ils bien couverts (3 fiches désactivées puis remises, même en cas d'échec ; fichier de
     sauvegarde des identifiants) ?
   - le nettoyage ne retire-t-il que l'inventaire créé par le test (différence avant / après sur le créateur e2e) ?
   - la sonde `SELECT ... FOR UPDATE` en autocommit n'écrit-elle vraiment rien ?
   - risques de faux succès : la création est-elle trop courte pour qu'une connexion la chevauche ?

Pour chaque point, donner :
- le constat ;
- la gravité (bloquant / à corriger / remarque) ;
- le fichier et la ligne ;
- préexistant ou introduit ;
- un test qui le prouverait.

Distinguer « confirmé » (preuve lue dans le code) de « suspecté ». Réponse en français, concise.
