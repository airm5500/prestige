# Travaux d'inventaire, Check emplacement, édition de contrôle des BL (12-13/12/2026)

Branche `PRES-/inventaire-travaux-1212`, issue de `integration/recette-2026-10-29`. Rien n'est fusionné.

## Ce qui change

### Point 1 : saisie d'un inventaire

| Point | Changement | Test |
|---|---|---|
| 1a | Pendant une recherche dans le champ emplacement, la liste ne montre que les emplacements trouvés, sans « Tous ». « Tous » reste en tête de la liste ouverte champ vide (F3 puis flèche bas). | `test-inventaire-travaux-1212.js` : liste = base |
| F2/F3 | F3 sélectionne tout le texte du champ, sans ouvrir la liste. Le comportement du 05/12, où F3 ouvrait la liste, est abandonné à la demande du 12/12. | `test-inventaire-raccourcis-zone-0512.js` mis à jour |
| 1b | Ligne surlignée de la liste des emplacements : fond ambre franc, texte foncé, aucun liseré sur un bord. | contraste mesuré |
| 1c | Flèches haut et bas : le chiffre de la ligne atteinte est entièrement sélectionné. Le geste natif de la touche est annulé, car Firefox déplaçait le curseur. | sélection relevée deux fois de suite ; Firefox non testé directement (Chromium seul sur le poste d'essai) |
| 1d | Prix de vente en rouge, y compris sur la ligne en cours de saisie, où une règle forçait le noir sur fond jaune. | couleur relevée |
| 1e | Sans écart pour les filtres de l'écran, F4 et « Imprimer liste des écarts » l'annoncent sous le bouton, sans PDF. Le PDF porte `_Total_` ou le nom de l'emplacement. Si les filtres changent pendant le comptage, le comptage est refait avec ceux de l'écran. | PDF ou modèle Jasper = base, nom du fichier, cas « aucun écart », filtre changé pendant le comptage |
| 1f | Pages vides : un `NULL` de `t_famille` (PMP, PAF) levait une exception qui vidait toute la page. La lecture tolère désormais le `NULL`. | `InventaireLigneDetailCoherenceTest`, et e2e avec des fiches mises à `NULL` sur les deux pages |
| 1g | Colonne « Compté » avant la quantité comptée : rond vert ✓ (choix A du 12/12), infobulle « Déjà compté ». Il apparaît dès Entrée, même si la quantité saisie égale le stock. La désignation est élargie, sur une ligne : « ... » si le nom dépasse, nom entier au survol (retour du 13/12). | pastille = base, quantité égale au stock, une ligne, colonne la plus large, à 1280×600 et 1366×768 |
| 1h | La recherche part à 2 lettres. Effacer sous 2 lettres referme la liste au lieu de laisser celle du texte d'avant, sans requête. Le champ garde exactement le texte tapé. | frappe, effacement, nouvelle frappe |
| 1i | L'alerte de quantité se place au-dessus du produit quand il est en bas de page. | entière à l'écran, rien ne la recouvre |

**Proposition Flyway pour 1f (non écrite).** La correction lit le `NULL` comme 0. Une migration pourrait :
- remettre à 0 les `dbl_PRIX_MOYEN_PONDERE` et `int_PAF` à `NULL` de `t_famille` ;
- les déclarer `NOT NULL DEFAULT 0`.

Elle touche toutes les fiches et le déclencheur `t_famille_before_upd_tr` écrit une ligne d'historique par fiche modifiée : elle est à décider avant d'être écrite.

### Point 2 : Check emplacement

Boutons Tous / Non fait / En cours / Terminé, avec le nombre d'emplacements de chaque statut. Les totaux du bas restent
ceux de tout l'inventaire. Le test relève les lignes réellement affichées par la grille, et pas seulement le contenu de son store.

### Point 3 : état de contrôle des achats

- Colonne « CONTR. » : édition de contrôle d'un BL.
- Bouton « Contrôle des BL » : les BL cochés, une section par BL dans l'ordre coché, un total par BL et un total général.
- Ces éditions passent par l'API REST `GET v1/etat-control-bon/controle/pdf?ids=` (`EditionControleBl`), sans JSP.
- Sans BL coché, un bandeau le dit, sans fenêtre.
- Aucun menu créé : rien à déclarer dans `correctifs-affichage.js`.

## Mesures (point 1g, sous le verrou global, sans autre test)

Inventaire de 7 890 lignes sur `plaque`. Médiane de 15 appels de `v1/inventaire/detail`, page de 30 lignes :

| Page | Avant (intégration) | Après (branche) |
|---|---|---|
| « Tous », début | 232 ms | 220 ms |
| « Tous », milieu (start 3900) | 200 ms | 206 ms |
| Articles inventoriés | 108 ms | 109 ms |
| Tous les écarts | 93 ms | 96 ms |

Aucune lenteur ajoutée : la pastille vient de `dt_UPDATED`, déjà lue avec la ligne, et le rond est dessiné sans requête.

## Rapprochements, cohérences, bilans

- **Endroits où la donnée apparaît, et rapprochements :**
  - liste des emplacements = base ;
  - pastille = `dt_UPDATED` ;
  - quantité saisie = base ;
  - liste des écarts (PDF REST ou requête du modèle Jasper avec les filtres reçus) = écarts en base ;
  - nom du fichier = périmètre ;
  - Check emplacement : statuts = base ;
  - contrôle des BL : PDF = base ligne par ligne et dans l'ordre, PDF = fenêtre « Détail », total par BL et total général = sommes en base.
- **Cohérences (graine fixe) :**
  - `InventaireLigneDetailCoherenceTest` : lecture des lignes, `NULL`, écarts, valeurs ;
  - `EditionControleBlCoherenceTest` : sections, ordre, totaux, écart = comptage − stock ;
  - `EcartsInventaireNomEtNombreTest` : nom de fichier, nombre de lignes retenues par filtre (manquants, surplus).
- **Bilans :**
  - inventaire : seules les lignes comptées par le test changent, stocks inchangés ;
  - contrôle des BL : l'édition n'écrit rien (BL, lignes, contrôles, stock) ;
  - nettoyage : inventaire de test retiré, fiches remises (prix, désignation), historique `t_famille_history` du test retiré.
- **Cas variés :**
  - écarts positifs, négatifs et nuls ;
  - quantité supérieure à 1, et égale au stock ;
  - lignes comptées et non comptées ;
  - trois statuts d'emplacement ;
  - 4 BL de 1 à 9 lignes, contrôlés et non contrôlés, écart nul ;
  - un BL et plusieurs BL ;
  - deux tailles d'écran.

## Série complète (WAR final de la branche, domain7)

Sur `plaque` :

| Test | Résultat |
|---|---|
| `test-inventaire-travaux-1212.js` | 58/58 |
| `test-edition-controle-bl-1212.js` | 20/20 |
| `test-inventaire-raccourcis-zone-0512.js` | 35/35 |
| `test-inventaire-alerte-seuil-0512.js` | 25/25 |
| `test-inventaire-ecarts-reserve-2211.js` | 19/19 |
| `test-filtre-vendus-apres-creation-1011.js` | 19/19 |
| `test-inventaire-reserve-mouvement-1112.js` | 12/12 |
| `test-icones-inventaire-0911.js` | 11/11 |
| `test-inventaire-vendus-apres-une-requete-1911.js` | 8/8 |
| `test-colonnes-inventaire.js` | 7/7 |

Sur `lagunes`, `test-inventaire-impression-filtre-exact-0612.js` passe à 26/26. Sur `plaque`, son jeu d'essai est incomplet : un seul produit dans Default.

`test-filtre-prix-achat-0811.js` : le jeu d'essai, lu en base avant toute action, ne trouve sur `plaque` que 2 produits au PAF supérieur au prix de vente sur les 5 attendus. Les contrôles qui suivent en dépendent ; c'est une limite des données, pas de l'écran.

Tests unitaires : `InventaireLigneDetailCoherenceTest` (2), `EcartsInventaireNomEtNombreTest` (2), `EditionControleBlCoherenceTest` (1), tous verts.

## Échec d'abord sur l'ancien code

- `test-edition-controle-bl-1212.js` sur le WAR d'intégration : bouton et colonne absents (2/5).
- `test-inventaire-travaux-1212.js` : les contrôles 1a, 1e, 1f, 1g, 1h et 2 échouaient sur l'ancien code, puis pendant les essais.
- Les trois points de Codex ci-dessous ont d'abord échoué sur la branche, puis passé après la correction.

## Contre-vérification Codex

Consignes et retour : `docs/notices/codex-inventaire-travaux-1212/`.

| Avis de Codex | Reconfirmation | Test et correction |
|---|---|---|
| F4 peut compter un périmètre et en imprimer un autre (filtres changés pendant le comptage) | **Confirmé**, introduit : PDF de l'emplacement C imprimé après un comptage fait sur A | e2e « F4 sur A puis C avant la réponse » ; comptage refait avec les filtres de l'écran |
| Check emplacement : « Tous » ne redessine pas la grille | **Confirmé**, introduit : une seule ligne affichée sur trois | e2e sur les lignes affichées ; un seul `clearFilter()` non silencieux |
| Pastille absente si rien ne change dans la ligne | **Confirmé**, introduit : quantité égale au stock, pastille absente | e2e « quantité égale au stock » ; ligne redessinée après l'enregistrement |
| `ecarts/nombre` répond 200 sans session | Réel, mais même convention que tout `InventaireRessource` (`deconnecte()`). Sans session, l'écran se reconnecte ; aucune donnée renvoyée. | non corrigé (pas de défaut prouvé) |
| Conventions `%` et `%%` différentes entre le comptage et la JSP | L'écran n'envoie jamais `%` : « Tous » vaut `''`. Les filtres sont rapprochés par le test (modèle = base = grille) sur emplacement, Tous, famille et grossiste. | faux positif dans l'usage réel |
| Titre de groupe de la grille non encodé | Préexistant (même gabarit avant) | signalé, non touché |
| `_Total_` pour un libellé fait seulement de signes | Aucun emplacement de ce type dans `plaque`, `lagunes`, `capitale` et `ferke` | théorique, non corrigé |
| Lot de BL avec un identifiant inconnu : édition partielle silencieuse | Les identifiants viennent des cases cochées de l'écran | non corrigé |
| BL d'un autre client | Une base par pharmacie : sans objet | faux positif |

Codex n'a pas rejoué Maven (lecture seule). Les trois tests unitaires sont verts ici.

## Autres constats

- Le test `test-inventaire-impression-filtre-exact-0612.js`, préexistant, échouait déjà sur l'ancien code. Il est corrigé :
  - jeu d'essai : stock 0 moins 2 était ramené à 0, donc aucun écart ;
  - le rappel d'horloge recouvrait les boutons d'impression sur `lagunes` : le test le masque, comme l'utilisateur ;
  - « Tous » ne figure plus dans les résultats de recherche (point 1a) : il est choisi champ vide, liste ouverte.
- Le test `test-inventaire-alerte-seuil-0512.js` a échoué une fois sur son bilan, puis passé à 25/25. Aucun doublon de CIP n'existe parmi ses 8 produits.
- Une largeur de colonne déjà redimensionnée par un utilisateur est mémorisée dans son navigateur et prime sur la nouvelle largeur de la désignation.
- À 21:27 le 12/12, le verrou global était tenu par le validateur de production (domain9) : mes mesures ont attendu sa libération.
- **Incident du 12/12.** Mes premiers essais n'ont pas remis la désignation de la fiche CIP 0000749 de `plaque`, qui était vide à l'origine. Je l'ai remise à vide et le test est corrigé.
  - Les lignes de `t_famille_history` créées par ces essais sont supprimées.
  - Le `dt_UPDATED` de 6 fiches de `plaque` a changé (déclencheur) et ne peut pas être remis.
- Le disque C: est descendu à 2,8 Go libres le 12/12, sous le seuil de 5 Go, sans lien avec cette tâche. Il était à 6,7 Go le 13/12.
