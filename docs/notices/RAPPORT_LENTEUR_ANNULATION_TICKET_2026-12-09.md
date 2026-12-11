# Lenteur à l'annulation d'un ticket : analyse (09/12)

Le temps se perd surtout dans la base. Chaque annulation écrit une nouvelle vente, ses lignes, ses mouvements de
stock et de caisse dans des tables très indexées. Chaque écriture doit relire sur le disque des pages d'index absentes
de la mémoire de MariaDB. Le code Java lui-même compte peu. Aucune correction n'est faite ici : ce rapport chiffre les
causes et propose les pistes.

## 1. Le chemin de l'annulation

1. Écran « Ventes terminées » : icône d'annulation, puis choix du motif (deux clics, sans fenêtre).
2. Une fenêtre d'attente s'affiche, puis l'écran envoie `POST api/v1/vente-motifs/annulation/{id}`
   (`MotifVenteRessource.annuler`).
3. Côté serveur, `SalesServiceImpl.annulerVente`, en une seule transaction :
   - verrou sur la vente (`PESSIMISTIC_WRITE`) ;
   - contrôles : déjà annulée, en cours de modification, différé réglé, ticket monnaie, caisse ouverte, vente
     facturée, ligne de stock présente pour chaque produit ;
   - nouvelle vente d'annulation (`t_preenregistrement`), puis une ligne copiée par produit
     (`t_preenregistrement_detail`) ;
   - contre-passation de la caisse (`MvtTransaction`), de la recette (`t_recettes`) et des règlements
     (`vente_reglement`) ;
   - pour chaque ligne : stock rendu (`t_famille_stock`), lots (`t_lot`), nombre de ventes (`t_famille`) et mouvement
     de stock (`HMvtProduit`) ;
   - journal, notification, kits, ticket monnaie, prix de référence et motif.
4. Ensuite l'écran demande « Confirmer l'impression du ticket » (l'impression est une autre requête), puis recharge
   la liste.

## 2. Mesures (poste local, domain10, base `laborex_v1_db`)

Script : `src/test/e2e/perf/mesure-annulation-vente-0912.js`.
- Il crée des ventes au comptant de 1, 5, 15 et 40 lignes, puis les annule par la route du bouton, avec un motif.
- Il retire tout son jeu d'essai et remet les stocks (vérifié : 0 vente restante).

| Vente annulée | Durée de l'annulation (serveur et réseau) |
|---|---|
| 1 ligne | 210 à 530 ms (médiane ≈ 450 ms ; premier appel après démarrage : 1,9 s) |
| 5 lignes | ≈ 0,9 s |
| 15 lignes | ≈ 1,3 s |
| 40 lignes | 1,4 à 2,2 s |

- Le coût est d'environ 0,45 s par annulation, plus 30 à 40 ms par ligne.
- La liste rechargée ensuite répond en 20 à 95 ms : elle n'est pas en cause.

### Où part le temps

Trois relevés concordent.

**Échantillons des threads du serveur** (48 échantillons pris pendant les annulations) :
- 85 % sont dans des écritures (`executeUpdate`), déclenchées par Hibernate juste avant une lecture
  (`findCmtsActives`, `findStock`, `ticketDeLaVente`) ;
- presque rien n'est dans du calcul Java.

**Traceur JDBC de Payara** (chaque appel avec sa durée) :
- une annulation d'une ligne exécute 40 à 62 requêtes ;
- une annulation de 40 lignes en exécute environ 330, soit à peu près 7 par ligne : stock lu deux fois, lots lus et
  modifiés, fiche produit modifiée, ligne de vente et mouvement de stock insérés ;
- presque toutes prennent 0 à 3 ms ; ce qui coûte, ce sont les **insertions dans les grosses tables** :

| Écriture | Durée relevée |
|---|---|
| INSERT de la vente d'annulation (`t_preenregistrement`) | 243 à 250 ms |
| UPDATE de la vente d'origine (`t_preenregistrement`) | jusqu'à 213 ms |
| INSERT `MvtTransaction` | 41 à 80 ms |
| INSERT `HMvtProduit` | 11 à 29 ms chacun |
| INSERT `t_preenregistrement_detail` | 5 à 16 ms chacun |

**Reproduction en SQL pur, hors application** (transaction annulée ensuite, rien n'est écrit) :

| Essai | Durée | Lectures disque |
|---|---|---|
| INSERT d'une vente, clé aléatoire comme l'application (`UUID.randomUUID`) | 150 à 180 ms | 33 à 43 pages |
| Mêmes INSERT avec des clés qui se suivent (pages déjà en mémoire) | 0,7 à 3 ms | – |
| UPDATE de la vente d'origine (pages en mémoire) | 4 ms | – |

- Les triggers « mois modifié » sont de simples lectures par clé et ne coûtent rien.
- Les clés étrangères ne coûtent rien non plus (essai sans contrôle : même durée).

### Cause

- `t_preenregistrement` porte **35 index** ; `MvtTransaction` 18, `HMvtProduit` et `t_preenregistrement_detail` 11
  chacun.
- Chaque insertion doit poser une entrée dans chaque index. Une clé aléatoire ou un montant tombe sur une page
  quelconque de l'index.
- MariaDB 10.6 n'a plus de tampon pour ces modifications d'index (`innodb_change_buffering = none`) : chaque page
  absente de la mémoire est lue sur le disque **pendant** l'écriture.
- Sur le poste, environ 90 Go de copies de bases se partagent 3,75 Go de mémoire tampon. Les pages d'index sont donc
  presque toujours froides.

Sur un serveur de pharmacie, avec une seule base, l'effet dépend de la mémoire tampon :
- si `innodb_buffer_pool_size` est plus petit que la base active (≈ 7,6 Go pour une base comme `laborex_v1_db` ou
  `capitale`), la même lenteur apparaît ;
- elle touche aussi la clôture d'une vente. Les journaux de production du 02/12 montrent d'ailleurs
  `vente/cloturer/vno` et `vente/cloturer/assurance` au-delà de 5 s.

### Ce qui n'est pas en cause

- La liste rechargée après l'annulation (20 à 95 ms).
- Les contrôles faits avant l'annulation : quelques lectures par clé, chacune en 0 à 3 ms.
- Le calcul Java.
- Les triggers et les clés étrangères.

## 3. Pistes, de la plus rentable à la moins rentable

1. **Serveur de la pharmacie, sans toucher au code** : relever `innodb_buffer_pool_size` et la taille de la base
   active (`SELECT ROUND(SUM(DATA_LENGTH+INDEX_LENGTH)/1e9,1) FROM information_schema.TABLES WHERE
   TABLE_SCHEMA = '<base>'`).
   - Si la mémoire tampon est plus petite que la base, il faut l'agrandir, dans la limite de la mémoire libre du
     serveur.
   - C'est le seul levier qui ramène les insertions de 150–250 ms à quelques ms. Il accélère aussi la clôture des
     ventes.
2. **Index en double sur `t_preenregistrement`**, sûrs à retirer :
   - `dt_UPDATED` indexé deux fois (`idx_preenregistrement_dt_updated`, `t_preenregistrement_dtUPDATE`) ;
   - `lg_REGLEMENT_ID` indexé deux fois (`lg_REGLEMENT_ID`, `t_preenregistrement_lgREGLEMENT_ID`) ;
   - un index unique `lg_PREENREGISTREMENT_ID` qui répète la clé primaire.

   Trois pages de moins à lire par insertion, soit environ 10 % du coût de l'INSERT. Il faut une migration Flyway et
   la vérification des plans des requêtes qui s'en servent. Plusieurs autres index se recouvrent en partie
   (`str_STATUT, b_IS_CANCEL, …`) : leur fusion demande une étude requête par requête.
3. **Code, gain faible** : le stock de chaque produit est lu deux fois (contrôle préalable puis boucle) et les lots
   ligne par ligne. Regrouper ces lectures enlèverait 2 à 3 requêtes par ligne, quelques ms par ligne. À ne faire
   qu'avec un test de bilan (stock, mouvements, caisse), car ce chemin est sensible.
4. **Ressenti à l'écran** : après l'annulation, la question « Confirmer l'impression du ticket » puis l'impression
   s'ajoutent au temps perçu. L'impression n'a pas été mesurée ici : il n'y a pas d'imprimante sur le poste.

## 4. Ce qu'il reste à vérifier

- La taille de la mémoire tampon et de la base sur le serveur de la pharmacie où la lenteur a été constatée, ainsi
  que la taille des ventes annulées (nombre de lignes).
- Si la lenteur dépasse quelques secondes : le verrou pris sur la vente et sur les lignes de stock. Une annulation
  attend la fin d'une vente en cours sur les mêmes produits, et inversement. La route d'annulation attend jusqu'à
  240 s côté écran. Une mesure sous charge (plusieurs caisses en même temps) le dirait.

## 5. Suite donnée : migration V8.4.6 (09/12)

`V8.4.6__preenregistrement_index_en_double.sql` retire les trois copies de `t_preenregistrement` :
`t_preenregistrement_dtUPDATE`, `t_preenregistrement_lgREGLEMENT_ID` et l'index unique `lg_PREENREGISTREMENT_ID`.

**Ce qui est gardé** : `idx_preenregistrement_dt_updated` (déclaré par l'entité), `lg_REGLEMENT_ID` (clé étrangère
`t_preenregistrement_fk5`) et la clé primaire.

**Garde-fous** : un index n'est retiré que si un autre index en est la copie exacte dans la base :
- mêmes colonnes, dans le même ordre ;
- même préfixe, même sens, même type (BTREE) ;
- au moins aussi unique que l'index retiré.

Les retraits passent dans un seul `ALTER` : un seul verrou, et tout ou rien. Durée : 40 à 53 ms sur la copie locale.
Aucun de ces noms n'apparaît dans une requête (`FORCE INDEX`), ni dans l'entité, ni dans les autres migrations.

**Test** : `src/test/e2e/perf/test-index-double-preenregistrement-0912.js`. La migration est jouée sur des copies de
structure, puis contrôlée sur la base réelle après déploiement.
- Cas couverts : bilan exact des index, rejeu, copie absente, table sans clé primaire, unique doublé par un non
  unique, préfixe différent, index visé unique, copie FULLTEXT, base réelle.
- Ce qui a échoué avant correction :
  - le cas « base réelle » sur l'ancien code ;
  - les cas « index visé unique » et « copie FULLTEXT » sur la première version de la migration.

**Non-régression** : sept tests passent par l'écran après déploiement sur domain10. Ils couvrent l'annulation et son
journal, l'annulation d'un kit, l'annulation d'un ticket monnaie, le bilan d'une vente au comptant, le paiement
mixte, le classement des annulations par caissière et le rapprochement du ticket.

**Mesure** (même script, avant et après, sous le verrou global) :

| Annulation | Avant | Après |
|---|---|---|
| 1 ligne (médiane de 10) | 462 ms | 452 ms |
| 40 lignes (2e et 3e essais) | 1 547 à 1 554 ms | 1 428 à 1 480 ms |

Le gain est modeste, environ 5 à 8 % sur les grosses ventes. Le levier principal reste la mémoire tampon du serveur
(piste 1).

**Contre-vérification Codex** (relecture seule ; test non rejoué, car son bac à sable est en lecture seule) :
- **Unicité non comparée sur les deux premiers index** : confirmée par un test qui échouait ; corrigée.
- **Type, sens et statut « ignoré » absents de la signature**
  - Le type est confirmé : une copie FULLTEXT faisait échouer la migration. Le type et le sens sont maintenant
    comparés.
  - Le statut « ignoré » est écarté : aucune migration n'en crée, et lire cette colonne casserait la migration sur
    un MariaDB antérieur à 10.6.
- **Trois `ALTER`, donc trois prises de verrou, et un échec partiel possible** : regroupés en un seul `ALTER`.
- **Réplication d'un schéma divergent** : non corrigé. Le journal binaire est coupé sur le poste, et ce risque vaut
  pour toutes les migrations conditionnelles déjà livrées (V8.0.1 comprise). Reste à vérifier : la topologie des
  serveurs des pharmacies.
- **Base d'essai au nom fixe supprimée sans contrôle** : le test s'arrête maintenant si elle existe déjà, et ne
  supprime que celle qu'il a créée.

## Suite du 11/12 (retours de l'utilisateur, point D)

**Mesure** : même script (`src/test/e2e/perf/mesure-annulation-vente-0912.js`), avec en plus les pages lues sur le
disque par MariaDB pendant chaque annulation (`Innodb_buffer_pool_reads`) et les pages demandées
(`Innodb_buffer_pool_read_requests`).
- Lieu : domain8, base `laborex_audit` (copie locale), trois passes de suite.
- Contexte : d'autres tests tournaient en même temps sur d'autres domaines. Les temps sont donc indicatifs, et les
  compteurs, communs à tout MariaDB, ne donnent qu'un ordre de grandeur.

| Annulation | Passe 1 | Passe 2 | Passe 3 | Pages lues sur disque (passes 1 → 3) |
|---|---|---|---|---|
| 1 ligne | 444 ms | 480 ms | 384 ms | 1 017 → 92 |
| 5 lignes | 597 ms | 527 ms | 634 ms | 2 541 → 140 |
| 15 lignes | 1 035 ms | 858 ms | 826 ms | 5 168 → 203 |
| 40 lignes | 1 719 ms | 1 729 ms | 1 411 ms | 16 251 → 403 |

**Lecture** :
- À froid (passe 1), les lectures sur disque suivent le nombre de lignes. C'est la piste 1 (mémoire tampon).
- À chaud (passe 3), les lectures sur disque tombent presque à rien. Pourtant, l'annulation de 40 lignes prend
  encore 1,4 s. Le temps se décompose en deux parts :
  - une part fixe d'environ 400 ms par annulation ;
  - environ 25 ms par ligne (mouvements de stock, lignes copiées, index).
- Les 1,05 s vus par l'utilisateur correspondent à une vente d'environ 15 à 25 lignes, ou à une annulation à froid.

**Décision** : aucune correction. Aucun test de délai n'échoue sur un plafond convenu. La part fixe et le coût par
ligne demandent un profil d'exécution (jstack, `MESURE_PROFIL=1`) sur un poste au repos, sous le verrou global, avant
de toucher au code.
