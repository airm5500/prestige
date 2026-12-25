# Relecture 3 — Cautions et récapitulatif TVA

**Avis : validation sous réserve.** Les corrections principales sont cohérentes, mais un risque d’interblocage subsiste et les nouveaux tests ne couvrent pas entièrement les scénarios demandés.

Relecture statique de `git diff HEAD -- src` et des deux fichiers non suivis, sur la branche `PRES-/cautions-recap-tva-2412`. Aucune modification, aucune connexion à la base et aucune exécution de tests.

## 1. Gravité élevée — Interblocage entre stock et caution

**Préexistant, toujours présent.**

`SalesServiceImpl.java:1114-1123, 1183-1192, 1571-1574, 2043, 3943, 4025`

`MvtProduitServiceImpl.java:178-180, 191-209`

L’ordre entre caution et compteur est corrigé. En revanche, les articles et leur stock interviennent dans un ordre différent.

| Clôture du poste A | Annulation du poste B |
|---|---|
| Verrouille l’article et son stock | Lit le stock sans verrou exclusif |
| Attend la caution | Verrouille la caution |
| Conserve les verrous de stock | Doit modifier l’article et son stock |

**Scénario précis.** Deux ventes différentes concernent le même article, la même caution et le même emplacement. Le poste A verrouille l’article. Le poste B obtient la caution avant A. A attend alors B, tandis que B doit obtenir les verrous détenus par A pour enregistrer l’annulation.

InnoDB peut abandonner l’une des transactions.

Le nouveau test V2 utilise volontairement deux produits différents, `P2` et `P`, aux lignes 95-96. Il ne détecte donc pas ce cycle.

**Correction proposée.** Étendre l’ordre commun des verrous aux articles et aux stocks, puis ajouter une variante de V2 avec le même produit.

## 2. Gravité moyenne — Annulation simultanée de deux ventes liées

**Préexistant, chemin restant à sécuriser.**

`SalesServiceImpl.java:662-700, 1122-1123, 1389`

`annulerVenteEtLiee` verrouille bien les deux ventes dans un ordre déterministe, puis appelle deux fois `annulerVente`.

Lorsque la vente au comptant est annulée en premier et que la seconde porte une caution, la séquence devient :

1. Annulation de la vente au comptant.
2. Acquisition du compteur journalier.
3. Annulation de la vente liée.
4. Acquisition de sa caution.

Une clôture concurrente pourrait détenir cette caution et attendre le compteur.

**Réserve importante.** La création normale des lignes liées paraît réservée à l’assurance de type 2, tandis que le calcul de caution concerne le carnet. Je n’ai donc pas établi que cette combinaison soit accessible depuis l’écran actuel. Le risque reste conditionnel à l’existence d’une telle paire en base.

Si les deux ventes portaient la même caution, les deux appels successifs à `verrouillerCautions` mériteraient également un contrôle du second `refresh`.

## 3. Gravité moyenne — Le test V2 ne garantit pas le croisement annoncé

**Introduit dans les nouveaux tests.**

`src/test/e2e/retours/test-caution-verrous-modification-2512.js:98-106`

Le test vérifie que l’annulation attend en conservant le compteur. Il lance ensuite la clôture et attend cinq secondes avant de libérer le verrou SQL.

```javascript
let clo = pA.clore();
await pause(5000);
await g.liberer();
```

Il ne vérifie jamais que la clôture a effectivement atteint son attente sur la caution.

**Scénario précis.** Sur une machine chargée, la requête de clôture atteint la transaction après la libération du verrou. Les deux opérations réussissent successivement et V2 passe sans avoir reproduit la concurrence recherchée.

**Correction proposée.** Observer explicitement la seconde transaction dans `INNODB_LOCK_WAITS` avant de libérer la première.

## 4. Gravité moyenne — Restitution intégrale des lignes tiers payant sans contrôle de leur nature

**Risque introduit par la nouvelle restitution, sous condition de données multiples.**

`SalesServiceImpl.java:1473-1482, 7183-7211`

`CautionTiersPayantServiceImpl.java:430-435`

`clonePreenregistrementTp` récupère toutes les lignes tiers payant de l’ancienne vente, sans filtre de statut, puis restitue chacune à la caution attachée à la vente.

Le relevé de caution, lui, utilise uniquement la première ligne avec `findFirst()`.

**Scénario précis.** Une vente sous caution comporte une ligne effective de 10 000 F et une ancienne ligne résiduelle de 3 000 F. La modification peut restituer 13 000 F, tandis que le relevé ne présente qu’une seule des deux lignes.

Je n’ai pas établi que le parcours normal actuel produise ces données. Le risque concerne notamment les ventes historiques ou incohérentes.

**Correction proposée.** Vérifier l’unicité de la ligne effectivement imputée à la caution et appliquer la même règle au relevé.

## 5. Gravité faible — Cas F de TVA laissant potentiellement l’index renommé

**Introduit dans les nouveaux tests.**

`src/test/e2e/tva/test-recap-tva-2412.js:29-35, 194-215`

Le test renomme physiquement l’index `idx_preenr_statut_date` pour provoquer une erreur SQL.

Les blocs `finally` et le gestionnaire `exit` assurent la restauration lors d’une sortie normale. Ils ne garantissent pas cette restauration après un arrêt brutal du processus ou de la machine.

**Scénario précis.** Le validateur est interrompu après `masquerIndex()`. Les requêtes imposant cet index échouent jusqu’à sa restauration ou au prochain lancement du test.

Sur une base de test partagée, les autres scénarios peuvent également être perturbés pendant le cas F.

## Corrections vérifiées favorablement

| Point contrôlé | Conclusion |
|---|---|
| Ordre caution puis compteur pour une annulation simple | Corrigé |
| Verrouillage de la vente d’origine avant la caution en clôture assurance | Corrigé |
| Tri et dédoublonnage des cautions par identifiant | Correct |
| Restitution de l’ancienne part lors d’une modification classique | Correcte |
| Encours lors de cette modification | Préservé |
| Contre-écriture portant la caution d’origine | Correcte pour une vente à ligne unique |
| Clôture au comptant d’une copie issue d’une vente sous caution | Restitution prévue |
| Refus après débit de la caution | Annulation transactionnelle prévue |
| Vente ordinaire sans caution | Aucun verrou supplémentaire de caution identifié |
| TVA déductible des mois futurs | Correction correcte |
| `RecapTvaMoisTest` | Bornes cohérentes pour les années passées et courantes |

Je n’ai pas identifié de `refresh` effaçant une écriture de caution dans les parcours ordinaires de modification, ni de double restitution démontrée lors d’un changement de client ou d’organisme.

Les deux anomalies déjà connues dans les consignes et les éléments explicitement hors périmètre ne sont pas recomptés.

**Priorité avant validation : le point 1**, avec un test déterministe portant sur le même article et la même caution. Les points 2 et 4 restent des risques conditionnels à confirmer sur les données et parcours réellement accessibles.