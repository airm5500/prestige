# Relecture du correctif « livré non facturé »

Relecture statique effectuée en lecture seule. Aucun fichier modifié, aucune écriture en base. Le résultat **11/12 avant correction** est celui que tu fournis. Je ne l’ai pas reproduit.

**Le correctif Java résout le cycle décrit avec la vente de détail. En revanche, le nouveau test présente deux défauts bloquants.**

## 1. Ordre des verrous — Conforme

**Gravité : aucune. Correction introduite et pertinente.**

| Fichier et lignes | Ordre observé |
|---|---|
| `LivreNonFactureService.java:817-826` | `TreeSet`, fiche puis stock de chaque produit |
| `MvtProduitServiceImpl.java:193-211` | `TreeSet`, fiche si produit vendu, puis stock |
| `FusionProduitService.java:79-85` | `TreeSet`, fiche puis stocks de tous les emplacements |

**Preuve du cycle supprimé**, avec A < C :

| Étape | Ancienne reprise | Vente de détail |
|---|---|---|
| 1 | | Verrouille stock A |
| 2 | Verrouille fiches A et C | |
| 3 | Attend stock A | |
| 4 | | Attend fiche C |

Avec le correctif, la reprise attend stock A **avant** de prendre fiche C. La vente peut donc terminer.

La différence avec la fusion concernant le nombre d’emplacements est normale.

## 2. Interblocages avec les autres traitements

| Traitement | Références | Conclusion |
|---|---|---|
| Entrée en stock | `CommandeServiceImpl.java:391-491,992-1003` | Ordre des lignes potentiellement différent. Risque préexistant. |
| Retour fournisseur | `MvtProduitServiceImpl.java:1490-1493,1563-1598` | Verrous BL puis traitement des stocks. Pas de garantie générale de tri. |
| Annulation de BL | `RetourFournisseurServiceImpl.java:448-455`, `RetoursDuBl.java:87-90` | Verrouillage préalable du BL et de ses détails. |
| Rattrapage UG | `RattrapageUgService.java:468-482` | Compatible. Produits distincts triés, fiche puis stock. |
| Ajustement | `MvtProduitServiceImpl.java:933-956` | Modification du stock sans ordre commun démontré. Risque préexistant. |
| Inventaire | `CommandeServiceImpl.java:1305-1312`, `ClotureInventaireSql.java:29,78` | Inversion stock puis fiche, préexistante. |
| Facture reçue | `LivreNonFactureService.java:449,817-826` | Compatible, paramètre `null`, aucun nouveau verrou stock. |
| Annulation de facture | `LivreNonFactureService.java:846-854` | Compatible, même conservation du comportement. |

### Réserve particulière sur l’inventaire

**Gravité élevée — préexistante.**

La clôture exécute `STOCK_RAYON` avant `DERNIER_INVENTAIRE`.

Un cycle reste théoriquement possible :

- inventaire détient stock A ;
- reprise détient fiche A et attend stock A ;
- inventaire demande fiche A.

Cette inversion existait déjà avant le correctif.

**Bilan :** je n’ai pas identifié de nouveau cycle certain imputable au diff dans les chemins examinés. Je ne certifie toutefois pas l’absence générale d’interblocage sur ces huit traitements.

## 3. Fraîcheur du stock sous REPEATABLE READ

### Contrôle de disponibilité — Conforme

**Gravité : aucune. Amélioration introduite.**

`LivreNonFactureService.java:1015-1031,929-939`

- Les stocks sont verrouillés avant les lectures ordinaires de `lire()`.
- Le contrôle utilise ensuite une requête SQL native scalaire avec `FOR UPDATE`.
- Cette lecture verrouillante consulte la version courante et ne dépend pas d’une entité `TFamilleStock` déjà présente dans le cache JPA.

Le cumul des quantités par produit reste inchangé.

### Débit effectif — Garantie incomplète

**Gravité moyenne — préexistante.**

`LivreNonFactureService.java:984`  
`MvtProduitServiceImpl.java:560-573,1563,1598-1605`  
`TFamilleStock.java:71`

Le débit passe par `findStockByProduitId()`, une requête JPQL sans `refresh()` explicite.

Le verrou SQL natif ne rafraîchit pas automatiquement une entité déjà gérée par JPA. Le champ `@Version` constitue une protection supplémentaire contre une écriture concurrente obsolète.

Le diff améliore la situation, mais le test ne démontre pas la fraîcheur du débit puisque la session concurrente ne modifie aucune quantité.

## 4. Doublons, inactifs, emplacement et montants

### Stocks multiples

**Gravité élevée — préexistante pour le choix de la ligne.**

- `LivreNonFactureService.java:822-824` verrouille toutes les lignes de la famille et de l’emplacement.
- `LivreNonFactureService.java:930-933` contrôle une ligne active avec `LIMIT 1` sans tri.
- `MvtProduitServiceImpl.java:563-569` sélectionne la ligne active la plus récente avec `ORDER BY dtCREATED DESC`.

**Preuve :** avec deux stocks actifs de 10 et 2 unités, une reprise de 5 peut être acceptée au premier contrôle puis refusée à la validation, selon la ligne sélectionnée.

Le correctif ne crée pas cette incohérence.

### Stocks inactifs

**Gravité faible — introduite.**

`LivreNonFactureService.java:822-824`

Le nouveau verrou inclut les lignes inactives. Cela élargit la contention sans modifier directement la quantité disponible, puisque les lectures métier filtrent toujours `enable`.

### Emplacement

**Gravité faible — introduite sur un cas limite.**

`LivreNonFactureService.java:918-919,932`  
`MvtProduitServiceImpl.java:1530-1531`

L’emplacement utilisé pour verrouiller et débiter reste celui de l’utilisateur.

Toutefois, sa résolution intervient désormais avant la validation des lignes. Un utilisateur sans emplacement pourrait provoquer une exception avant le message « Cochez au moins une ligne. ».

### Messages et montants

**Conforme.**

`LivreNonFactureService.java:935-939,951,965-987`

Aucune modification des calculs, quantités, montants ou messages métier dans le diff, sous réserve du cas limite précédent.

## 5. Test E2E — Deux défauts bloquants

Fichier `test-livre-non-facture-verrous-vente-0101.js`.

### B1 — Un échec fonctionnel peut produire un code de sortie 0

**Gravité élevée — introduite.**

`test-livre-non-facture-verrous-vente-0101.js:113-115,137-138`  
`audits/commun.js:49-56`

`ok()` enregistre les échecs sans lever d’exception. `bilan()` retourne leur nombre, mais le test ignore cette valeur.

```js
A.bilan();
```

**Preuve :** un résultat 11/12 peut terminer normalement avec un code processus 0. Le `catch` ne traite que les exceptions.

Le scénario reproduit correctement le cycle historique, mais un lanceur qui utilise le code de sortie ne détectera pas nécessairement la régression.

Correction attendue :

```js
process.exitCode = A.bilan() ? 1 : 0;
```

### B2 — Nettoyage susceptible de supprimer des données étrangères au test

**Gravité critique — introduite.**

`test-livre-non-facture-verrous-vente-0101.js:25-47,76,135-138`

Plusieurs suppressions dépassent les objets effectivement créés :

- **Lignes 26-31 et 41-43** — suppression par préfixe fixe `ZZE2E-LVV%`, y compris avant la préparation.
- **Ligne 33** — suppression de journaux récents dont la description contient simplement le marqueur.
- **Ligne 41** — suppression de commandes par préfixe ou identifiant récupéré depuis les BL correspondants.
- **Ligne 42** — suppression de tous les privilèges portant le préfixe.
- **Ligne 30** — ajout de la valeur réelle possible `'aucun'` dans les identifiants à supprimer.

**Preuve :** deux exécutions simultanées utilisent exactement les mêmes identifiants. La seconde peut supprimer les données de la première dès la ligne 76.

La condition « nettoie tout ce qu’il crée et rien d’autre » n’est donc pas satisfaite.

### B3 — Synchronisation non déterministe

**Gravité moyenne — introduite.**

`test-livre-non-facture-verrous-vente-0101.js:66-72,106-115`

La synchronisation repose sur `SLEEP(4)` et deux temporisations de 1 200 ms. La requête de contrôle compte toutes les transactions `LOCK WAIT` du serveur.

Une transaction étrangère au scénario peut satisfaire cette assertion. Inversement, une exécution lente peut échouer sans interblocage.

### B4 — Nettoyage insuffisamment vérifié

**Gravité moyenne — introduite.**

`test-livre-non-facture-verrous-vente-0101.js:135-136`

L’unique postcondition vérifie la disparition des fiches. Elle ne démontre pas la disparition des BL, commandes, opérations, privilèges, mouvements, notifications et journaux.

## Verdict

Le changement Java est cohérent avec le défaut historique et conserve les calculs métier. Les réserves sur les doublons et l’inventaire sont préexistantes.

Les deux corrections indispensables avant fusion concernent le nouveau test :

1. Propager les assertions échouées dans le code de sortie.
2. Isoler les données de chaque exécution et limiter le nettoyage aux objets dont elle est propriétaire.

**NON FUSIONNABLE**