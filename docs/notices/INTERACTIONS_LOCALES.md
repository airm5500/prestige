# Interactions médicamenteuses en local (proposition du 08/12/2026)

Support du 08/12 : environ 2 400 `GET v1/monographie/interactions/vente` de plus de 5 s chez capitale et appaul, la
vente interrogeant le site des monographies. Règle : **une vente ne dépend jamais d'un site internet**. Les
interactions doivent venir d'une table locale, remplie et tenue à jour en tâche de fond, jamais pendant une vente.

## Ce qui existe

- `t_dci` (1 095 DCI) et `t_famille_dci` (1 lien pour 11 678 articles actifs sur la copie de travail). L'onglet
  « Gestion DCI » sait déjà la remplir depuis un fichier, par lots annulables (`MiseAJourDciService`, `t_dci_maj_*`).
- Mayité, par la passerelle Ubipharm (aucun mot de passe Mayité) : recherche par nom / DCI
  (`RechercheMayite`, 7 788 spécialités) et monographie (`MonographieMayite`). La fiche donne la DCI, les propriétés
  (classes : « Antalgique, Antipyrétique ») et une rubrique **en texte libre** « Contre indications et Interactions » :
  pas de couples, pas de niveau. Le relevé du 08/11 note que l'extraction en masse demande l'accord de Mayité.
- Le bandeau de vente (`VenteCtr.verifierInteractions`, `#bandeauInteractions`) affiche des alertes
  `{produitA, nomA, produitB, nomB, classeA, classeB, niveau, gravite, analyse, conseilDispensateur}` : on garde ce
  format, l'écran ne change pas.

## Schéma proposé (migration V8.3.8)

`t_interaction` : un couple, sans ordre (A, B rangés par ordre alphabétique des clés, unique par source).

| Colonne | Rôle |
|---|---|
| `lg_INTERACTION_ID` | clé |
| `str_TYPE_A`, `str_CLE_A` | `DCI` ou `CLASSE`, clé normalisée (sans accents ni casse) |
| `str_LIBELLE_A` | libellé affiché |
| `str_TYPE_B`, `str_CLE_B`, `str_LIBELLE_B` | idem pour l'autre membre |
| `int_GRAVITE` | 4 contre-indication, 3 association déconseillée, 2 précaution d'emploi, 1 à prendre en compte |
| `str_NIVEAU` | libellé du niveau |
| `str_ANALYSE`, `str_CONSEIL` | mécanisme, conduite à tenir au comptoir |
| `str_SOURCE`, `str_REF_SOURCE` | `MAYITE` (+ identifiant de la fiche), `FICHIER`, `OFFICINE` |
| `str_EXTRAIT` | phrase de la source d'où vient le couple (contrôle) |
| `int_EMPREINTE` | empreinte du texte source, pour ne réécrire que ce qui change |
| `bool_ACTIF`, `bool_A_RELIRE` | désactivation ; couple tiré d'un texte libre, à relire par un pharmacien |
| `dt_SOURCE`, `dt_CREATED`, `dt_UPDATED`, `lg_USER_ID` | dates et auteur (relecture) |

Index : (`str_CLE_A`, `bool_ACTIF`), (`str_CLE_B`, `bool_ACTIF`), unique (`str_CLE_A`, `str_CLE_B`, `str_SOURCE`).

`t_interaction_classe` : classe → DCI (« AINS » → ibuprofène, diclofénac…), car les textes citent souvent une classe.
Colonnes : `str_CLE_CLASSE`, `lg_DCI_ID`, `str_SOURCE`, dates.

`t_interaction_maj` : journal des mises à jour (début, fin, fiches lues, couples créés / modifiés / retirés, erreurs,
état), lu par l'écran de suivi.

**Lien avec les articles** : article → `t_famille_dci` → DCI → (DCI elle-même + ses classes par
`t_interaction_classe`) → couples. Tant que `t_famille_dci` est vide, rien ne s'affiche : la mise à jour Mayité
**propose** en plus les liens article → DCI qu'elle a trouvés, appliqués par l'onglet « Gestion DCI » existant (aperçu,
application, annulation), jamais d'office.

## Remplissage et mise à jour

1. **Mayité, en tâche de fond** (`@Schedule` hors heures d'ouverture, plus un bouton « Mettre à jour maintenant ») :
   pour chaque DCI utilisée par un article actif (≈ 1 000), une recherche Mayité par DCI, puis la monographie de la
   première spécialité. Une page toutes les 2 s, reprise là où elle s'est arrêtée, arrêt si la session Ubipharm tombe.
   Le texte « Contre indications et Interactions » est découpé en phrases ; chaque DCI ou classe connue citée donne un
   couple, la gravité est déduite des mots (« contre-indiqué » → 4, « déconseillé » → 3, « précaution » → 2, sinon 1).
   Couples marqués `bool_A_RELIRE`. Empreinte inchangée → rien n'est réécrit. Aucun texte journalisé.
2. **Fichier** (même chemin que l'import des DCI) : un tableau de couples déjà structuré, par exemple tiré du
   Thésaurus des interactions de l'ANSM (couples substances / classes, 4 niveaux, conduite à tenir), pour une base
   fiable dès le départ.
3. **Officine** : ajout, correction, relecture et désactivation des couples dans un menu « Interactions »
   (SERVICE CLIENT, déclaré dans `correctifs-affichage.js`), formulaire à droite, confirmation dans le bouton.

## À la vente

`MonographieServiceImpl.interactionsVente` : lignes de la vente → DCI et classes → **une seule requête** sur
`t_interaction` (clés en `IN`), puis calcul pur `InteractionsLocales` (paires de produits, dédoublonnage, tri par
gravité). Aucune lecture du site, aucun appel extérieur, même réponse JSON. `KEY_INTERACTIONS_VENTE` ne dépend plus de
`KEY_MONOGRAPHIE_ACTIF`, et n'est remis à 1 qu'avec l'accord de l'utilisateur.

## Tests prévus

- D'abord un test qui échoue : vente de deux articles en interaction dans la table, site des monographies muet →
  aucune alerte sur le code actuel.
- Cohérence : `InteractionsLocalesCoherenceTest`, milliers de ventes tirées avec une graine fixe contre un calcul
  indépendant (symétrie A/B, une alerte par paire, tri, classe = ses DCI, couple inactif ignoré, zéro appel extérieur) ;
  découpage du texte Mayité sur des fiches variées.
- Rapprochement : table = réponse du serveur = bandeau, ligne par ligne ; menu « Interactions » = base.
- Bilan : une mise à jour écrit exactement les couples attendus et une ligne de journal ; rejouée sans changement,
  rien n'est réécrit ; la vente n'écrit rien.
- Ergonomie de l'écran de vente à 1280 × 600, 1366 × 768, 1920 × 1080 ; mesure de l'ajout d'une ligne avant / après.

## Décisions de l'utilisateur (08/12)

- Source : **Mayité et fichier** (import structuré, par exemple le Thésaurus ANSM), plus les saisies de l'officine.
- Couples tirés du texte Mayité : **affichés tout de suite au bandeau**, avec la mention « à relire ».
- Mise à jour Mayité : **chaque semaine** la nuit, plus le bouton « Mettre à jour maintenant ».
- Liens article → DCI trouvés par Mayité : **proposés dans l'onglet « Gestion DCI »** (aperçu, application,
  annulation), jamais d'office.
- `KEY_INTERACTIONS_VENTE` reste à 0 jusqu'à l'accord de l'utilisateur, une fois le travail contre-vérifié.
- (09/12) **L'officine prime** : une ligne saisie, importée ou de départ masque à la vente les lignes Mayité du
  même couple, même moins grave, et même désactivée (désactiver sa ligne fait disparaître l'alerte).

## Réalisation et tests (09/12)

Branche `PRES-/interactions-locales`. Où la donnée apparaît et quel test la compare :

| Donnée | Endroits | Test |
|---|---|---|
| Couples d'interactions | base `t_interaction`, liste et en-tête du menu « Interactions », réponse `interactions/vente`, bandeau de vente | `retours/test-interactions-locales-0812.js` (base = menu = en-tête ; oracle = serveur = bandeau, ligne par ligne, « à relire ») |
| Mise à jour Mayité | `t_interaction`, `t_interaction_maj` (journal du menu), `t_interaction_proposition_dci` | `InteractionsServiceBaseTest` (copie locale, faux Mayité, bilan avant / après, journal relu, reprise partielle = une seule passe) |
| DCI proposées | `t_interaction_proposition_dci`, aperçu « Propositions Mayité » de Gestion DCI | `PropositionsMayiteDciTest` (2 000 cas), `test-interactions-locales-0812.js` (aperçu = serveur, rien d'écrit) |

Règles de calcul et tests de cohérence : `InteractionsLocalesCoherenceTest` (5 000 ventes, graine 20261208, calcul
indépendant), `TexteInteractionsTest` (3 000 textes), `MiseAJourMayiteTest` (300 jeux avec coupures et limites de
pages contre une passe unique), `ImportInteractionsTest` (5 000 lignes), `PropositionsMayiteDciTest`.

Traces attendues (bilan) : saisie du menu +1 couple ; import +N couples, +1 classe, +1 ligne de journal par import ;
réimport identique : rien ; désactivation : un couple inactif et relu ; mise à jour Mayité : couples créés, une ligne
de journal, rien de réécrit si Mayité n'a pas changé ; la vente et l'aperçu Gestion DCI n'écrivent rien.

Cas variés : quantité 3, deux articles de même DCI, DCI composée (« A + B »), classe, couple relu, couple désactivé,
couple de même clé dans deux sources (la plus grave l'emporte), ligne d'import illisible, plus de 30 lignes, article
sans DCI, DCI désactivée.

Défauts trouvés par ces tests et corrigés (chacun prouvé d'abord par un test qui échouait) :

1. TINYINT(1) rendu en `Boolean` par le pilote : `ClassCastException` à la vente et au menu.
2. Un couple « à relire » désactivé par l'officine était réactivé par la mise à jour suivante : activer ou
   désactiver vaut désormais relecture.
3. Apostrophe non échappée dans `DciOnglets.js` : l'application entière ne se chargeait plus.
4. Requête de la vente avec deux colonnes `str_NAME` : Hibernate la refuse, 500 à chaque ligne (l'adaptateur JDBC des
   tests refuse maintenant les noms en double, comme Hibernate).
5. Bandeau de 7 alertes à 1280 × 600 : la grille de la vente disparaissait ; hauteur plafonnée (18 % de l'écran,
   88 px au moins), le reste défile dans le bandeau, titre toujours visible.
6. « Propositions Mayité » : lignes sans code DCI, ignorées par le calcul de Gestion DCI (aperçu toujours vide) ;
   chaque DCI proposée reçoit un code stable « MAYITE-… » tiré de son nom (DCI existante reprise par son nom, sinon
   créée avec ce code).

Délai : chaque demande d'interactions répond en 45 à 205 ms (6 lignes), contre l'attente du site (jusqu'à
`KEY_MONOGRAPHIE_DELAI_SEC`, « Requête lente > 5 s » au support du 08/12) avant le changement. La mise à jour Mayité
n'a pas été lancée contre le vrai site depuis les tests (comptes grossistes réels sur la copie) : sa partie écriture
est testée avec un faux Mayité.
