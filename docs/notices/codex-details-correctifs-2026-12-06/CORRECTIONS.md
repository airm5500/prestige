# Correctifs de la gestion des détails : 2e passage de Codex, point par point (06/12/2026)

Retour de Codex : `RETOUR_CODEX.md` (même dossier). Pour chaque point : l'avis de Codex, ma reconfirmation (code relu
à l'endroit cité, défaut préexistant ou introduit, gravité réelle), le test et la correction.

Règle suivie : seul un point prouvé par un test qui échoue est corrigé. Pour les tests, la preuve est un **mutant** :
le code faux décrit par Codex, posé et déployé sur domain11 (base `laborex_v1_db`). L'ancien test passe sur ce code
faux, le nouveau échoue. Le mutant est ensuite retiré, et le nouveau test passe sur le code réel. Aucun code de
production n'a été modifié dans ce passage.

Commits : `b6c0f7de9`, `48a34e69e`, `1a52db1c6` (branche `PRES-/gestion-details`).

## Corrigés (prouvés par un test qui échouait)

| Point Codex | Reconfirmation | Test, avant / après | Correction |
|---|---|---|---|
| **5. Relance SQL** : le filtre `ERROR 2002` n'importe où dans `stderr` peut rejouer un lot déjà entamé. | Confirmé : `audits/commun.js:24`. Le texte d'une erreur survenue en cours de lot suffisait à relancer tout le `-e`. Défaut introduit par `8d1ae9aab`. | `outils/test-relance-sql.js` : client `mariadb` simulé, 3 cas (refus de connexion initial, erreur en cours de lot citant `ERROR 2002`, perte de connexion 2013). Avant : 2/3 (4 appels au lieu de 1). Après : 3/3. | Seule une première ligne `ERROR 2002 (HY000): Can't connect` est relancée. |
| **4. « Aucune boîte de message » repose sur un regard ponctuel.** | Confirmé : le test fiche ne regardait que les boîtes visibles au moment du relevé. | Mutant : boîte ouverte 2 s après la réussite, refermée 0,3 s plus tard. Ancien test : 35 PASS, dont « aucune boîte ». Nouveau : 7 boîtes comptées, échec. Code réel : 36/36. | Compteur posé sur `Ext.window.MessageBox.show` et `window.alert`. Le masque d'attente (`Ext.MessageBox.wait`) n'est pas compté. |
| **4. `SuggestionDeconditionnementDebordementTest` ne compare pas tous les champs.** | Confirmé pour ce test pris seul. La suite le prenait déjà : `SuggestionDeconditionnementCoherenceTest` échoue sur ce mutant. | Mutant `proposees + 1` (boîtes insuffisantes). Nouvelle méthode `chaqueChampEgalAlOracle` : 60 000 cas, stock = seuil et zéro boîte compris. Elle échoue sur le mutant et passe sur le code réel. | Les 6 champs sont comparés à un oracle écrit à part. |
| **4. `ControleDeconditionnementVenteCoherenceTest` : ordre des refus et grandes valeurs.** | Confirmé : seule la présence d'un refus était exigée, et le tirage s'arrêtait à 600 unités. | Mutants : contenance contrôlée avant la quantité ; boîtes arrondies vers le bas au-delà de 1 000 unités. Les anciennes méthodes passaient. Les nouvelles (`motifDeLaPremiereCause`, `grandesValeurs`) échouent sur les mutants et passent sur le code réel. | Motif de la première cause exigé. 100 000 cas jusqu'au maximum d'un `int`. Frontières exactes `manque = n × contenance` et `+ 1`. |
| **4. Test vente : ordre inversé, sens des mouvements, stock initial des instantanés, délai.** | Confirmé : les cas 3 et 7 acceptaient « Contenance » ; le bilan lisait la somme des mouvements sans leur sens ; le stock de début n'était pas relu. | Trois mutants : boîte en `ADD`, stock de début faux, contenance contrôlée d'abord. Ancien test : 12/12 sur chacun. Nouveau : échecs ciblés. Code réel : 17/17. | Motif « Quantité vendue invalide (0) », statut HTTP et délai mesuré exigés. Lignes du jour comparées en entier (`REMOVE` pour la boîte, `ADD` pour le détail). Instantanés complets comparés. |
| **4. Création durcie : refus de prix générique accepté, droit `P_UPDATE_PAF` remis avec d'autres dates.** | Confirmé. | Mutant « Prix refusé. ». Ancien test : 25/25. Nouveau, avec l'ancienne remise du droit : 22/25 (2 prix, ligne de droit). Code réel : 25/25. | Motif exact de chaque borne exigé. La ligne de droit est remise colonne par colonne, dates comprises, puis relue en entier. |
| **Constaté pendant ce passage : nettoyage interrompu par un verrou mortel.** | Le dernier lot de `Sauvegarde.remettre()` a reçu `ERROR 1213` (écriture concurrente sur `t_mouvement`). Les traces du test sont restées. | Lot rejoué à la main depuis le journal, puis recompté : 0 mouvement, 0 instantané, 0 déconditionnement, 0 trace restante. | Ce lot ne fait que supprimer : il est relancé sur `ERROR 1213` seulement, trois fois au plus. |

À signaler : avant ce passage, la remise du droit `P_UPDATE_PAF` réinsérait la ligne avec `NOW()`. Sur
`laborex_v1_db`, ses dates d'origine sont donc perdues, ce qui est sans effet sur les droits eux-mêmes. Ce n'est pas
une base de production.

## Non corrigés : pas de test qui échoue, ou décision à prendre

| Point Codex | Reconfirmation | Suite |
|---|---|---|
| 1. Collision de clé de lot entre deux utilisateurs. | Code relu (`CreateurMassifDetail.java:65–77`). La clé est tirée au hasard par l'écran, une par lot : une collision entre deux utilisateurs est pratiquement impossible. Remarque. | Aucune. |
| 1. Une suggestion peut dépasser le plafond de 100 000 boîtes. | Faux positif en pratique : le scénario suppose un seuil de 200 000, mais `SeuilDetail.MAX = 100 000` unités, ce qui donne au plus 50 001 boîtes pour une contenance ≥ 2. | Aucune. |
| 2. Plafond de 100 000 boîtes sur la route de vente. | Confirmé dans le code. Ce plafond est introduit par le correctif n° 6. Le cas (100 001 boîtes ouvertes d'un coup) est irréaliste, et aucun écran n'appelle cette route. | Signalé ; aucune correction. |
| 2. Ancien contrôle « quantité > stock boîte × contenance » gardé (cas 12 / 10 / 1 / 5). | Préexistant, gardé exprès pour éviter toute régression. | **Question métier** : la capacité de vente doit-elle compter le détail déjà en rayon ? |
| 2. Ligne de stock absente : message générique. | Préexistant (`getSingleResult`). Remarque. | Aucune. |
| 2. Cumul ou instantané à `Integer.MAX_VALUE − 1`. | Valeurs absurdes en officine. Remarque. | Aucune. |
| 2. Concurrence sur la route de vente. | Suspecté, préexistant. Aucun écran n'appelle la route. | Signalé. |
| 3. Nouveau clic après un refus : le message s'efface jusqu'à la réponse. | C'est le comportement attendu : le message revient avec la nouvelle réponse. Faux positif. | Aucune. |
| 3. Réponse tardive dans une nouvelle fenêtre. | Pendant l'envoi, `ShowWaitingProcess` (`Ext.MessageBox.wait`, modal) masque l'écran : impossible de fermer la fenêtre ou d'en ouvrir une autre. Pratiquement impossible. | Aucune. |
| 3. `add.js` : d'autres refus serveur ouvrent encore une boîte de message. | Confirmé (`add.js:1027–1031, 1054–1056`). L'option a ne visait que la contenance. | **Question** : la règle s'étend-elle à ces refus de création ? |
| 4. Série, étape 8 : déclencheur laissé si le processus est tué. | Le déclencheur est retiré dans un `finally` et supprimé avant chaque création. Seul un arrêt brutal le laisse, et la relance suivante le retire. Aucun test ne peut échouer. Remarque. | Aucune. |
| 4. Série : première insertion prouvée, stocks des boîtes comparés en valeur. | Non reproduit : à faire si un mutant passe. | Reste à faire. |
| 4. Bilan commun (`CONCAT_WS` et `NULL`, suggestion modifiée, contenu des notifications, `dt_UPDATED`, fermeture du navigateur avant le nettoyage). | Pistes plausibles, non reproduites dans ce passage. | Reste à faire. |
| 4. `ControleCreationDetailCoherenceTest` : route appelée depuis un emplacement secondaire. | Le test unitaire ne couvre pas le raccordement. Non reproduit. | Reste à faire (test e2e). |
| 4. Création durcie : PAT = PAF imposé par le corps d'essai. | Le service enregistre le PAT reçu. Leur indépendance n'est pas une règle écrite. | **Question métier.** |

## Tests relancés sur le code réel, un par un (domain11, `laborex_v1_db`)

- `test-deconditionnement-fiche-0512.js` : 36/36 ;
- `test-deconditionnement-vente-0612.js` : 17/17 ;
- `test-creation-detail-durcie-0412.js` : 25/25 ;
- `test-deconditionner-suggestion-0512.js` (sauvegarde commune modifiée) : 22/22 ;
- `outils/test-relance-sql.js` : 3/3 ;
- tests unitaires `rest.service.impl.details.*` : 26/26.

## Suite : décision « Oui, sans boîte » (06/12, après ce passage)

Question posée sur le point 3 (`add.js`, autres refus de la création du détail) ; réponse de l'utilisateur : « Oui,
sans boîte ». En création du détail, tout refus s'écrit désormais dans la fenêtre, sous la contenance ; hors création
du détail, les boîtes d'origine sont gardées (aucun changement de comportement).

| Chemin | Avant | Après | Test (`test-creation-detail-durcie-0412.js`) |
|---|---|---|---|
| Contenance ≤ 1 validée par Entrée | Boîte « Valeur incorrecte » | Cause sous le champ, curseur gardé | 1b (1 et 0) |
| Refus du serveur (ex. code « CIP + D » déjà utilisé) | Boîte | Texte du serveur mot pour mot, dans la fenêtre | 3 |
| Échec HTTP | Boîte affichant la page renvoyée, HTML interprété | « Le détail n'a pas été créé : le serveur a répondu 500 (…) », page non affichée | 3b (500 avec page HTML) |
| Prix d'achat > prix de vente | Boîte | Dans la fenêtre, aucune requête | 3c |
| Formulaire incomplet | Boîte « champs obligatoires » | Dans la fenêtre, aucune requête | 3d |
| Seuils de réserve, désignation vide | Boîte | Dans la fenêtre (même fonction `refuser`) | Non couvert par l'écran (la création du détail reprend les valeurs de la boîte) |

Preuve, sur domain9 (base `laborex_v1_db`) : ancien `add.js` déployé, 24/32 (les 8 nouvelles vérifications échouent,
boîtes comptées même refermées) ; nouveau, 32/32. Non-régression, un test à la fois : fiche 36/36, suggestion 22/22,
article semblable (création ordinaire) 20/20, codes géo (modification ordinaire) 14/14.

Contre-vérification par Codex : consignes dans `docs/notices/codex-details-sans-boite-2026-12-06/CONSIGNES_CODEX.md`.

## Suite du 07/12 : tests restés à écrire (points du 2e passage, puis du 3e)

Chaque nouveau contrôle a d'abord échoué, soit sur l'ancien code, soit sur un défaut remis à l'essai (« mutant ») :
- un déclencheur ou une écriture SQL marquée ZZE2E, retirés ensuite ;
- un `add.js` faux, servi à la place du vrai ;
- un WAR faux, construit avec les sources remises aussitôt.

Il passe ensuite sur le vrai code. Tests d'écran sur domain9 (`laborex_v1_db`), un par un, sous le verrou du domaine.

| Manque | Test | Preuve (échec d'abord) | Vrai code |
|---|---|---|---|
| Série : première fiche réellement écrite avant la panne | `test-creation-serie-0412.js`, étape 8 : journal hors transaction (MyISAM) des fiches insérées ; il doit valoir exactement la 1re fiche | WAR faux, lignes écrites en ordre inverse : les anciens contrôles de l'étape 8 restent verts ; le journal donne la 3e fiche au lieu de la 1re (41/42) | 42/42 |
| Série : stocks des boîtes comparés en valeur | Étapes 4 et 8 : ligne de stock (identifiant, produit, emplacement, quantité, disponible, UG, statut ; sans les dates) et types de stock (identifiant, quantité, statut) ; seuls quantité, disponible et UG sont remis au nettoyage ; stocks des 6 boîtes rendus tous différents le temps de l'étape 4, remis au nettoyage | Déclencheur posé à l'essai, qui retire une unité au stock de la boîte à chaque création de détail : étape 4 en échec (41/42), stocks remis par le nettoyage | 42/42 |
| Bilan commun : `CONCAT_WS` et `NULL` | `test-bilan-commun-0712.js` (nouveau), cas 1 : boîte à `int_NUMBER` NULL, puis à `int_NUMBER_AVAILABLE` NULL | Anciennes aides : champs décalés (`nd` lu à 0, `sd` lu à 14) | 12/12 |
| Bilan commun : suggestion existante modifiée | Cas 2 : quantité, puis date seule, d'une ligne existante | Anciennes aides : aucun écart vu | 12/12 |
| Bilan commun : contenu des notifications | Cas 3 : `attendu()` décrit le contenu exact (boîte : code, boîtes, stock avant / après ; détail : code, unités, stock avant / après) ; une notification au mauvais nombre de boîtes ou d'unités est vue | Anciennes aides : seul le nombre était compté | 12/12 ; fiche 36/36, suggestion 22/22, vente 17/17 avec ce contrôle |
| Bilan commun : `dt_UPDATED` d'un mouvement existant | Cas 4 : `remettre()` rend quantité, transactions et date | Anciennes aides : la date restait changée. Le déclencheur `t_mouvement_before_update` force `NOW()` : une ligne changée est réécrite à l'identique, une ligne intacte n'est plus touchée (avant, chaque remise datait toutes les lignes du jour) | 12/12 |
| Fermeture du navigateur avant le nettoyage | Cas 5 ; `fermer()` utilisé par les six tests des détails | Ancienne fermeture : l'exception sautait le nettoyage | 12/12 |
| Création depuis un emplacement secondaire (test d'écran) | `test-creation-detail-durcie-0412.js`, cas 4a :<br>• dépôt et utilisateur d'essai (copie du compte e2e, même profil) ;<br>• connexion par l'écran : « Créer le détail » n'est pas proposé ;<br>• corps de l'écran envoyé depuis le dépôt (avec `parentFamilleId`) (contenances 3 et 12) : refus, motif exact, aucune fiche, aucun code, aucun stock ;<br>• dépôt, utilisateur et traces de connexion retirés (118 colonnes utilisateur contrôlées) | WAR faux, emplacement forcé à « 1 » : deux fiches créées depuis le dépôt (46/49) | 49/49 |
| Refus de seuils de réserve (3e passage) | Cas 3g : réserve cochée par un vrai clic, puis trois combinaisons de seuils, refus dans la fenêtre | `add.js` faux où ces refus rouvrent une boîte : 3 échecs (46/49) | 49/49 |
| Désignation faite d'espaces (3e passage) | Cas 3g : le champ n'est pas modifiable à la création du détail (repris de la boîte) ; constat vérifié, aucun refus possible à l'écran | — | 49/49 |
| Écriture envoyée vers une autre route pendant un refus (3e passage) | Cas 3c, 3d, 3e et 3g : toute requête autre que GET est comptée, la mesure d'audience `support/rum` exceptée | `add.js` faux qui envoie un POST à une route inexistante à chaque refus : 4 échecs (45/49) | 49/49 |
| Absence de fiche contrôlée par le CIP (3e passage) | Cas 3c, 3d, 3e et 3g (pas 3f) : aucune fiche `CIP + D`, quel que soit le parent | Pas de mutant dédié : contrôle ajouté aux cas déjà éprouvés | 49/49 |

L'ancien `add.js` (`8776690c6`) échoue aussi sur les cas 1b, 3, 3b, 3c, 3d, 3e et 3f du test durci (17/28, arrêt sur une boîte restée ouverte).

### Incident pendant les preuves (corrigé)

Premier passage de la série sur le WAR faux :
- un verrou passager sur `t_famille` a fait attendre la création du déclencheur du journal, puis le nettoyage, jusqu'à l'arrêt du test au bout de 10 minutes ;
- 60 fiches détail, 6 lots et la table du journal sont restés.

Nettoyage fait à la main, limité à ce que le test avait créé :
- fiches créées pendant le passage et rattachées aux lots ZZE2E (60/60), avec leurs codes, stocks, types de stock, notifications, journal et historique ;
- lots ZZE2E retirés ;
- boîtes remises à 0/0, valeur commune aux 10 467 boîtes libres de la base ;
- stocks des six boîtes remis aux valeurs relevées par le passage précédent.

Le test borne désormais l'attente de ces commandes à 30 s (`lock_wait_timeout`), pour ne plus rester bloqué jusqu'à l'arrêt du test ; cela ne garantit pas que les étapes suivantes du nettoyage s'exécutent après une erreur (4e passage Codex, point 3 : suspecté, non prouvé).

Autre constat : Payara sert un `add.js` remplacé à chaud avec un délai. Les preuves attendent maintenant que le fichier servi, compressé compris, soit le bon.

### Non tranché (questions de l'utilisateur)

- À la vente, faut-il compter le stock de détail déjà en rayon ?
- Le PAF et le PAT doivent-ils être indépendants à la création du détail ?
