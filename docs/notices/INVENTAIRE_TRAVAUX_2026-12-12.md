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

---

# Retours du 13/12

## Ce qui change

- **Écart en bulle (choix B2).** La colonne Écart montre une bulle verte (surplus) ou rouge (manquant) sur toutes les lignes. La bulle reste visible dans la bande jaune de la ligne en saisie. Un écart nul s'affiche sans bulle.
- **Consulter un inventaire clôturé.** Une icône « Consulter l'inventaire » (loupe) remplace « Ouvrir » sur un inventaire clôturé.
  - La fiche s'ouvre en lecture seule, avec un bandeau « Consultation ».
  - Aucune cellule ne s'ouvre en saisie. « Actualiser le stock », « Importer csv » et « Clôturer » sont masqués. Les impressions restent disponibles.
  - Le serveur refuse aussi, même par un appel direct : actualisation du stock (409), import CSV, retrait d'une ligne, commentaire (409). La saisie de quantité le refusait déjà.
- **Recherche puis correction.** Si les résultats tiennent sur la première page, Entrée sur le dernier résultat enregistre et rend aussitôt le curseur à la recherche, texte sélectionné : 47 ms au lieu de 340 ms, sans recharger la grille. Avec plusieurs résultats, Entrée passe toujours au suivant.
- **Plus de masque « En cours de chargement »** sur la grille de saisie (`loadMask: false`). Les pages arrivent en 0,1 à 0,2 s.
- **Emplacement effacé = tous les emplacements** (défaut signalé par l'utilisateur). Un emplacement choisi puis effacé restait appliqué à la recherche, aux autres filtres et à l'impression. Désormais, un champ vide vaut « tous », et le quitter vide remet la grille sur tous les emplacements.
- **« Aucun produit trouvé ».** Ce message ne s'affichait jamais : `Ext.toast` n'existe pas en ExtJS 4.2, et l'appel levait une erreur JavaScript. Il passe maintenant par `PrestigeToast` (défaut préexistant).
- **Commentaire par ligne (choix A).**
  - Badge discret dans une colonne étroite après la désignation : « + » gris, plus net au survol de la ligne. Il devient bleu quand un commentaire existe, avec le texte au survol.
  - Un clic ouvre une bulle sous la ligne (au-dessus en bas d'écran), curseur dans le champ.
  - **Entrée** enregistre et revient à la quantité de la ligne. **Échap** revient à la quantité sans enregistrer. Un champ vidé retire le commentaire. Un clic ailleurs ferme la bulle sans enregistrer.
  - 255 caractères au plus, sur une seule ligne. Le commentaire ne compte pas la ligne : la quantité, la pastille et la date de comptage restent inchangées.
  - Filtre « Lignes commentées » ; « Imprimer filtre courant » produit le PDF REST `commentaires/pdf`, groupé et ordonné comme l'écran.
  - Migration `V8.5.9__commentaire_ligne_inventaire.sql` : colonne `str_COMMENTAIRE` VARCHAR(255) NULL, ajoutée en fin de table, rejouable. Le commentaire est lu avec la ligne (entité), sans requête de plus.
  - API : `POST inventaire/ligne/commentaire`, `GET inventaire/commentaires/pdf`, filtre `COMMENTE` de `GET inventaire/detail`.

## Où la donnée apparaît, et le test qui compare

| Donnée | Endroits | Test |
|---|---|---|
| Commentaire | badge et infobulle, bulle, filtre « Lignes commentées », PDF des commentaires, base | `test-inventaire-commentaire-ligne-1312.js` (rapprochement ligne par ligne, réouverture) |
| Lignes d'un inventaire clôturé | grille de consultation (quantité, écart, pastille), base | `test-inventaire-consultation-cloture-1312.js` |
| Quantité corrigée après recherche | grille, base | `test-inventaire-recherche-retour-1312.js` |
| Écart | bulle verte ou rouge, base | `test-inventaire-travaux-1212.js` (B2) |

## Règles et cohérence

- `CommentairesInventaireCoherenceTest` (4 tests, graines fixes) :
  - normalisation sur 20 000 textes tirés au hasard : une ligne, sans caractère de contrôle, 255 caractères au plus, emoji jamais coupé, vide = NULL, résultat stable ;
  - édition sur 3 000 jeux : chaque ligne une fois et une seule, écart = compté − machine pour une ligne comptée, « non compté » et écart vide sinon, stock machine seulement s'il est demandé, total = nombre de lignes ;
  - ordre de l'écran gardé avec des groupes A, B, A.

## Bilans avant / après

- **Commentaire** : seuls les commentaires changent (quantité, stock de départ et date de comptage intacts), plus la quantité saisie après Échap. Les stocks restent inchangés.
- **Consultation** : aucune ligne ni aucun stock ne change, ni par l'écran ni par les appels directs refusés.
- **Recherche** : seules les lignes corrigées changent, comptées, avec la quantité saisie.

## Cas variés

- Écarts positifs, négatifs et nuls ; lignes comptées et non comptées.
- Quantités 0, supérieures au stock et égales au stock.
- Résultat unique et résultats multiples ; deux emplacements.
- Texte long (300 caractères), modification, retrait, Échap, clic ailleurs, ligne en bas d'écran, réponse lente du serveur.

## Échec d'abord

- Consultation : l'icône Consulter manquait (3/5). Sans le blocage de l'éditeur, le champ s'ouvrait et acceptait « 99 ».
- Recherche : rechargement de la grille et masque visibles sur l'ancien écran (14/19), et emplacement effacé (2 échecs).
- Commentaire : la colonne n'existait pas (2/4). Les points de Codex échouaient (24/26).
- Cohérence : le cas A, B, A échouait (`[1, 3, 2]` au lieu de `[1, 2, 3]`).

## Constat écarté pendant les tests

Après une recherche, la barre de pagination ouvre la saisie sur la première ligne. La recherche la rouvre ensuite, 250 ms plus tard. Une frappe plus rapide que 250 ms enregistre donc sur la mauvaise ligne. C'est un défaut préexistant (rejoué sur `929ba0940`), qu'aucune frappe humaine n'atteint. Il est laissé en l'état, faute de défaut constaté en production. Le test frappe au rythme d'une personne.

## Contre-vérification Codex (`docs/notices/codex-inventaire-1312/`)

| Point de Codex | Reconfirmation | Test | Suite |
|---|---|---|---|
| Retrait REST d'une ligne d'un inventaire clôturé | Confirmé, préexistant. Aucune icône de retrait dans l'écran de saisie, mais un appel direct passe. | consultation : appel direct `ligne/supprimer` | Corrigé : refus et ligne gardée |
| Écritures par d'anciennes JSP (stock, terminaux mobiles) | Préexistant. L'écran ne les appelle plus (API REST) ; la saisie mobile REST refuse déjà la clôture. | aucun | Non corrigé (suspecté), signalé |
| Clôture concurrente d'une écriture | Fenêtre théorique entre le contrôle et l'écriture, sans cas constaté | aucun | Non corrigé, signalé |
| Réponse tardive du commentaire reprenant le curseur | Confirmé, introduit | commentaire : réponse retardée de 1,5 s, clic dans la recherche | Corrigé : le curseur parti ailleurs n'est pas repris |
| Commentaire effacé restant dans le filtre « Lignes commentées » | Confirmé, introduit | commentaire : effacement depuis le filtre | Corrigé : la liste est relue |
| `str_UPDATED_ID` NULL exclu du filtre | Écarté : 0 ligne NULL sur 1,9 million, dans six bases | — | — |
| PDF réordonné (groupe par emplacement contre tri de l'écran) | Confirmé, introduit | `CommentairesInventaireCoherenceTest` A, B, A | Corrigé : même groupe que l'écran, sections consécutives |
| Migration sans `ALGORITHM=INSTANT` | MariaDB 10.3 et plus ajoute la colonne en fin de table sans réécriture. Forcer INSTANT ferait échouer la migration là où ce n'est pas possible. | — | Gardé tel quel |
| JSON mal formé : 500 au lieu de 400 | Même convention que la saisie de quantité, sans effet sur l'écran | — | Non corrigé |

## Série du 13/12 (WAR final de la branche, domain7, base `plaque`, un test à la fois)

| Test | Résultat |
|---|---|
| travaux 1212 | 60/60 |
| consultation d'un inventaire clôturé | 17/17 |
| recherche puis retour | 21/21 |
| commentaire par ligne | 26/26 |
| raccourcis zone | 35/35 |
| alerte seuil | 25/25 |
| écarts réserve | 19/19 |
| vendus après création | 19/19 (liste attendue des filtres élargie à « Lignes commentées ») |
| réserve-mouvement | 12/12 |
| icônes | 11/11 |
| vendus en une requête | 8/8 |
| colonnes | 7/7 |
| contrôle des BL | 20/20 |
| impression filtrée | 25/26 : jeu d'essai incomplet sur `plaque` (1 produit « Default » au lieu de 2), déjà connu ; 26/26 sur `lagunes` le 13/12 |
| filtre prix d'achat | 6/12 : `plaque` n'a que 2 produits au PAF supérieur au prix de vente, déjà connu |

Tests de cohérence : `CommentairesInventaireCoherenceTest` 4/4, `EcartsInventaireCoherenceTest` 4/4, `EcartsInventaireNomEtNombreTest` 2/2.

---

# MAJ rapide de la réserve et réserve comptée depuis la saisie d'inventaire (cahier des charges validé le 13/12)

## Ce qui est livré
- **Colonne de rappel** en lecture seule : « Stock réserve » sur un inventaire du rayon, « Stock rayon » sur un
  inventaire de la réserve ; lue avec la page (une requête pour toute la page), vide sans réserve, visible seulement
  avec le droit du stock machine.
- **Bouton ⇅ MAJ** sur la ligne d'un produit avec réserve, nouveau droit `P_INVENTAIRE_MAJ_RESERVE` (V8.6.0 : super
  administrateur, administrateur, pharmacien), masqué en consultation et sur un inventaire de la réserve. Bulle sous la
  ligne : stock machine relu à l'ouverture ; nouveau rayon OU nouvelle réserve (l'autre déduit, total inchangé) ;
  réserve comptée facultative ; aperçu rayon après, réserve déduite, réserve comptée, écart en bulle rouge / verte.
  Entrée enregistre et revient à la quantité ; Échap revient sans rien ; aucune fenêtre surgissante.
- **Saisie** : rien ne bouge en stock. La quantité comptée et le stock de départ prennent le rayon après MAJ (écart
  rayon 0) ; la ligne affiche « MAJ : 16 / 14 · réserve comptée 11 (−3) ». Modifiable ou retirable (champs vides)
  jusqu'à la clôture. Refus serveur : inventaire clos (409), inventaire de réserve, produit sans réserve, valeurs hors
  stock (422).
- **Clôture**, dans une seule transaction et dans cet ordre : (a) la MAJ (une seule MAJ rapide « Inventaire X »
  validée, une ligne et un mouvement `MAJ_RAPIDE` par produit), appliquée au stock présent à la clôture ; (b) l'écart
  de réserve (mouvement `AJUSTEMENT`, origine `INVENTAIRE`), figé sur la ligne ; (c) l'inventaire du rayon comme
  avant. Réserve devenue insuffisante : toute la clôture est refusée, produit nommé, rien n'est modifié.
- **Traçabilité** : badge « Inventaire « X », clôturé le … à … » et annulation refusée (écran et serveur) dans le menu
  MAJ rapides ; « Imprimer les MAJ réserve » (avant clôture : saisies ; après : valeurs appliquées) ; colonnes « Écart
  réserve » et « × prix achat » dans la liste des écarts imprimée (seulement s'il y a un écart de réserve : sinon
  l'édition est identique à avant) ; suivi des mouvements.

## Où la donnée apparaît, et le test qui compare
`test-inventaire-maj-reserve-1312.js` (42 contrôles) compare ligne par ligne : bulle (machine, aperçu), ligne de la
grille (rappel, libellé, compté, départ, écart), base (`t_inventaire_famille`), rapport PDF avant et après clôture,
stocks rayon et réserve, mouvements de réserve (types, quantités, avant / après, origine), MAJ « Inventaire X » et ses
lignes, historique d'inventaire `HMvtProduit`, liste des écarts imprimée, menu MAJ rapides (badge, annulation), suivi
mouvement article complet, consultation de l'inventaire clos.

## Règles de calcul et cohérence
`MajReserveInventaireCoherenceTest` (7 tests ; 20 000 cas pour la saisie, 20 000 pour la clôture, graines fixes) :
saisie identique au menu (`MajRapideReserve.calculer`), total inchangé, jamais de stock négatif, écart = comptée −
déduite ; clôture : rayon après + réserve après = total + écart réserve + écart rayon ; vente, recomptage, refus ;
libellé ; liste des écarts avec écart de réserve ; rapport ; échappement du produit dans le refus.
`MajReserveLigneDetailTest` (2 × 4 000 cas) : valeurs de la MAJ seulement avec un des deux droits ; après clôture, la
ligne affiche les valeurs appliquées. Mutations essayées (réserve comptée ignorée, rayon final = compté, signe de la
réserve inversé) : toutes détectées.

## Bilan avant / après
Avant la clôture : aucun stock, mouvement ni MAJ rapide. Après : stocks exacts des 9 produits, 9 mouvements de réserve
exactement (6 `MAJ_RAPIDE`, 3 `AJUSTEMENT`), 1 MAJ et 6 lignes, 9 historiques, version JPA du stock avancée ; chaîne
réserve après MAJ = réserve avant ajustement. Retrait : stocks, version, date du dernier inventaire et type 1 remis à
l'identique (seule `dt_UPDATED` du stock ne peut pas l'être : un déclencheur de la base la force à `NOW()`).

## Cas variés
Vers le rayon + réserve comptée (−3) ; vers la réserve ; réserve comptée seule (+1) ; trois modifications (la
dernière fait foi) ; vente pendant l'inventaire ; MAJ retirée puis recomptage ; Échap puis MAJ puis quantité corrigée
(écart rayon −1) ; produit sans réserve ; refus 422 ; réponse lente du serveur ; MAJ enregistrée par un autre poste
pendant l'attente de la clôture ; ancienne clôture JSP ; consultation et refus 409.

## Échec d'abord
- Ancien écran (`66ddec54b`) : pas de colonne de rappel ni de bouton (2 échecs).
- Défauts trouvés par le test lui-même et corrigés : curseur repris par la ligne pendant la frappe dans la bulle ;
  crayon poussé hors de la cellule par un libellé long ; retrait de la MAJ refusé par Hibernate (paramètre 3 lié sans
  exister dans la requête : la MAJ n'était jamais retirée).

## Contre-vérification Codex (`docs/notices/codex-maj-reserve-1312/`)
Avis : défavorable en l'état. Reconfirmation point par point :

| Point de Codex | Reconfirmation | Test | Suite |
|---|---|---|---|
| Clôture : lecture avant le verrou, instantané périmé | Confirmé (`em.find` avant `FOR UPDATE`, REPEATABLE READ) | Cas I (autre poste tient le verrou et écrit la MAJ) : échoue sur un WAR d'essai sans le correctif (I ignoré, 14/52) | Corrigé : verrou avant toute lecture ordinaire |
| Version JPA du stock non avancée | Confirmé (introduit ; `STOCK_RAYON` existant ne l'avance pas non plus : préexistant, laissé) | Version A, B, I : [0,0,0] sans le correctif | Corrigé dans la MAJ appliquée |
| Ancienne clôture JSP perd les MAJ | Confirmé (aucun écran ne l'appelle, mais elle répond) | Clôture JSP : acceptée par l'ancien code | Corrigé : refus si une ligne porte une MAJ |
| Produit non échappé dans le refus (HTML) | Confirmé | `produitEchappeDansLeMessageDeRefus` | Corrigé |
| Valeurs de la MAJ exposées sans droit | Confirmé | `MajReserveLigneDetailTest` | Corrigé (droit du stock ou de la MAJ) ; PDF avec le droit du stock seul : voulu |
| Libellé après clôture ≠ rapport | Confirmé | E en consultation | Corrigé (valeurs appliquées) |
| Réponse tardive écrase la saisie | Confirmé | Réponse lente de 900 ms : saisie écrasée par l'ancien code | Corrigé |
| Vente + recomptage sur la même ligne | Comportement voulu : comme aujourd'hui, un écart remplace le rayon par le compté | — | Non modifié |
| Rayon intermédiaire négatif avec recomptage | Choix : le compté fait foi ; la trace dit l'état machine | — | Non modifié, signalé |
| Actualisation / versement après la clôture | Course préexistante (contrôle puis écriture) | — | Non modifié, suivi à part |
| Deux postes sur la même bulle | Dernier enregistrement gagne | — | Non modifié, limite |
| MAJ du menu pendant l'inventaire sur le même produit | Bulle : rayon de départ et réserve actuelle | — | Limite : faire la MAJ par la bulle seulement |
| Ordre d'affichage transfert / ajustement à la même seconde | Historique trié sur la seconde | — | Mineur, signalé ; le récapitulatif ne cite pas les écarts de réserve (liste imprimée : oui) |

## Limites connues
- `ecarts/nombre` ne compte pas les lignes qui n'ont qu'un écart de réserve.
- Les anciennes JSP de saisie peuvent réécrire le stock de départ (`InventaireManager.java:237`).
- Le comptage n'est pas remis au rayon après MAJ quand seule la réserve comptée change.
- Pas de MAJ sur un inventaire de la réserve : la réserve s'y compte directement.
- Test d'impression filtrée : jeu d'essai insuffisant sur `plaque` (un seul produit « Default » à CIP de 7 chiffres),
  sans lien avec ce travail.
- Le 13/12 entre 16 h 33 et 16 h 36, domain7 a été redéployé sous le verrou global (mesure de pic) : signalé.

## Seconde relecture Codex (`RETOUR_CODEX_2.md`, sur `d65b031a5`) : défavorable, reconfirmation

| Point de Codex | Reconfirmation | Test (échec sur `d65b031a5`) | Suite |
|---|---|---|---|
| 1 verrou avant lecture, 2 version, 4 échappement, 6 valeurs appliquées | Justes | — | Rien à faire |
| 3 Clôture JSP : contrôle et procédure sans verrou commun ; texte de succès renvoyé | Confirmé | Clôture JSP pendant qu'un autre poste tient le verrou et enregistre une MAJ : l'ancien chemin lance la procédure (`success: 1`) | Corrigé : contrôle et procédure dans une transaction ouverte par le verrou de l'inventaire (la procédure valide à la fin) ; réponse `success: 0` avec le motif |
| 7 Réponse lente : `dejaSaisi` bloquait aussi la valeur enregistrée de l'autre champ (perte de la réserve comptée) | Confirmé (introduit par la 1re correction) | Rayon seul modifié puis Entrée : réserve comptée envoyée vide ; et l'inverse : transfert remis à 0 | Corrigé : reprise champ par champ |
| Actualiser le stock / versement pendant la clôture (course préexistante, jugée bloquante) | Confirmé | « Actualiser le stock » réécrit le départ d'une ligne en cours de clôture ; versement écrit 99 | Corrigé : état relu sous le verrou de l'inventaire dans la même transaction ; 409 et message clair |
| 5 Départ (`int_TAUX_MARQUE`) visible sans droit | Préexistant : le départ part vers tous depuis toujours, l'écran en a besoin pour l'écart ; la MAJ n'expose rien de plus | — | Non modifié, signalé |
| Délai fixe de 800 ms du cas I | Le cas a échoué sur le WAR d'essai sans correction et passe avec : il prouve | — | Gardé |

Test d'écran : 48 contrôles. Les cinq nouveaux échouent sur `d65b031a5` et passent avec les corrections.

## Annulation d'une MAJ venue d'un inventaire (consigne du 13/12 : jamais permise)
Avant la clôture, aucune MAJ rapide n'existe : seule la saisie de la bulle, modifiable jusqu'à la clôture. Après la
clôture, la MAJ « Inventaire X » ne peut pas être annulée : bouton grisé et refus serveur, contrôlés par le test.

## Troisième relecture Codex (`RETOUR_CODEX_3.md`, sur `d3abb6e07`) : défavorable, reconfirmation
- Actualisation, versement, bulle à réponse lente : jugés justes.
- **Bloquant, confirmé** : clôture JSP dont le verrou n'est pas obtenu dans le délai (50 s) : l'exception rendait 0
  et la page annonçait « Clôture effectuée avec succès ». Test : un autre poste garde le verrou 56 s ; échoue sur
  `d3abb6e07` (`success: 1`), passe après correction (`isEchecCloture()`, `success: 0` et motif).
- **Synchronisation des tests, confirmé** : l'autre poste annonce « verrou pris » (client mariadb `--unbuffered`, sinon
  l'annonce n'arrivait qu'à la fin) ; chaque cas vérifie en base (`INNODB_TRX`, `LOCK WAIT`) que la requête de
  l'application a réellement attendu, et le code de sortie de l'autre poste.
- **Défaut du poste trouvé en chemin** : le client `mariadb.exe` 10.6.18 de Windows perd parfois toute sa sortie
  (code 0, rien sur stderr) : 11 lectures vides sur 400, aucune sur 1 200 avec `--unbuffered`. Faux échecs possibles
  dans tous les tests d'écran qui lisent la base par ce client (`outils/poste.js`). Corrigé dans ce test seulement.

Test d'écran : 53 contrôles, trois passages de suite au vert ; série inventaire et menu MAJ rapides au vert.

## Quatrième relecture Codex (`RETOUR_CODEX_4.md`, sur `3d2fb7940`) : FAVORABLE
- Clôture JSP en échec : juste. `--unbuffered` : juste. Aucun nouveau défaut bloquant.
- Suites non bloquantes (reconfirmées, robustesse des tests seulement) : rattacher l'attente constatée au verrou du
  client du scénario (aujourd'hui toute transaction en `LOCK WAIT` compte ; seul domain7 se connecte à `plaque`) ;
  faire échouer `tenirVerrou` si le client quitte avant « VERROU_PRIS » ; ajouter le cas JSP réussi à zéro article.
