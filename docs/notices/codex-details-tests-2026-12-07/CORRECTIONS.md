# 4e passage Codex : correction 50a0838a0 et nouveaux tests des détails, traitement point par point (07/12/2026)

Codex a relu en lecture seule (`RETOUR_CODEX.md`). Chaque point est reconfirmé sur le code et en base. Seul un point
prouvé par un test qui échoue est corrigé. La preuve vient :
- soit de l'ancien code ;
- soit d'un défaut remis à l'essai : écriture SQL marquée ZZE2E, `add.js` faux servi à la place du vrai ;
- soit de l'ancienne aide commune (`6ff66f2e7`).

Tests sur domain9 (`laborex_v1_db`), un par un, sous le verrou du domaine.

## Corrigés (prouvés par un test qui échouait)

| Point Codex | Reconfirmation | Test, avant / après | Correction |
|---|---|---|---|
| 2. Ligne de suggestion déplacée vers une autre suggestion, champs projetés inchangés : non vue | Confirmé : `releve()` ne lisait pas `lg_SUGGESTION_ORDER_ID` | `test-bilan-commun-0712.js`, cas 2 : échec sur l'aide actuelle, réussite après | Suggestion de la ligne lue par `releve()` et par l'empreinte |
| 2. Statut d'une ligne existante ni remis ni comparé par l'empreinte | Confirmé : `remettre()` répondait « remis » avec un statut `is_Closed` resté | Cas 2 : échec (`remettre true`, statut resté), réussite après | Suggestion et statut gardés, remis et comparés |
| 2. Notification avec un élément en trop (2e détail, 2e boîte) : non vue | Confirmé : seuls les premiers éléments étaient lus | Cas 3 : deux échecs, réussite après | Tous les éléments (boîtes et détails) entrent dans le contenu comparé ; une notification à un élément garde la même forme |
| 4. Tri des notifications non éprouvé | Confirmé : le test n'en insérait qu'une | Cas 3 : deux notifications de la même seconde, identifiants en ordre inverse des stocks. Aide de `6ff66f2e7` : ordre 12, 13 (échec, 12/17) ; actuelle : 13, 12 (17/17) | Aucune (le tri du `4bfda7100` était juste) ; test ajouté |
| 4. 3b : un message constant passait (parenthèse libre) | Confirmé | `add.js` faux au message constant « …répondu 500. » : l'ancien test passe 3b ; le nouveau échoue en 500 et en 503 | Test : codes 500 puis 503, phrase entière comparée à la ligne d'état reçue par le navigateur |
| 4. 3g : sans case « réserve », les trois refus étaient sautés et le cas passait | Confirmé | `add.js` faux qui masque la case : l'ancien test passe 3g ; le nouveau échoue (« case réserve proposée ») | Test : la case doit être proposée |
| 4. Compteur d'écritures : toute adresse contenant `support/rum` exceptée, même en paramètre | Confirmé | `add.js` faux qui envoie à chaque refus un POST vers `zze2e-mutant?x=support/rum` : l'ancien test l'ignore. Il échoue seulement en 3c, par ricochet, sur le rapport d'erreur `support/events` qui suit le 404. Le nouveau compte le POST lui-même | Test : seul le chemin exact `/api/v1/support/rum` est excepté |
| 5. Compte rendu du 07/12 inexact sur 4 points | Confirmé :<br>• le corps de 4a porte `parentFamilleId` ;<br>• le contrôle par CIP ne couvre pas 3f ;<br>• les stocks sont comparés sans les dates et remis sur 3 colonnes ;<br>• les 30 s ne garantissent pas la suite du nettoyage | Relecture | `CORRECTIONS.md` du 06/12 et commentaire du cas 4a corrigés |

Résultats sur le vrai code, un par un :
- `test-bilan-commun-0712.js` : 17/17 ;
- `test-creation-detail-durcie-0412.js` : 52/52 ;
- fiche 36/36, suggestion 22/22, vente 17/17 (relancés avec l'aide commune mise à jour).

Sur l'`add.js` faux réunissant les trois défauts : l'ancien test donne 44/45, avec 3c seulement, par ricochet ; le nouveau donne 44/48 (3b 500, 3b 503, 3c, 3g).

## Non corrigés : faux positifs, ou suspectés sans test qui échoue

| Point Codex | Reconfirmation | Suite |
|---|---|---|
| 1. Entrée sur 5001 laisse l'ancien motif et passe au prix | Le passage au prix sur Entrée quand la valeur dépasse 1 est préexistant (`add.js`, `> 1`). Le champ se marque seul en erreur (borne haute). La zone porte le motif de la dernière soumission, comme après toute autre saisie, et elle est vidée à la soumission suivante. Pas de cumul de deux motifs dans la zone. | Aucune. Remarque : Entrée sur une contenance hors borne passe au prix (préexistant). |
| 1. Rien d'autre ne change hors création du détail | Confirmé par Codex ; la zone y est masquée | Aucune |
| 2. `attendu()` avec un stock `NULL` | Aucune paire des tests n'a de stock `NULL` (`paires()` exige une ligne de stock active). Le relevé ne décale plus. | Suspecté, sans cas réel |
| 2. Réécriture d'un mouvement : colonnes oubliées, clés étrangères entrantes, déclencheur à l'insertion | Vérifié en base : 13 colonnes, toutes reprises ; aucune clé étrangère entrante ; un seul déclencheur, `BEFORE UPDATE` | Faux positifs |
| 2. Réécriture non atomique (suppression puis insertion) | L'insertion reprend les valeurs lues juste avant, qui respectaient les clés sortantes. Une perte supposerait la suppression concurrente de l'utilisateur, du produit ou de l'emplacement. | Suspecté, faible, non prouvé |
| 2. Écriture concurrente, changement de jour, traces dans la seconde de `DEBUT` | Risques de tout bilan par fenêtre de temps ; les tests se lancent un par un sous verrou | Suspecté, non prouvé |
| 3. Série : un `DROP` en échec dans le `finally` saute le reste du nettoyage ; noms fixes | Plausible. L'incident du 07/12 venait d'un arrêt au bout de 10 minutes, pas d'une exception. Aucun test ne le reproduit de façon sûre. | Suspecté |
| 3. Stocks de la série : ligne manquante non recréée, dates ignorées | Le code de création n'écrit pas les stocks des boîtes ; un défaut qui le ferait est vu (étape 4, échec prouvé le 07/12) | Suspecté pour la remise seule |
| 3. Test durci : code grossiste d'essai posé avant le `try` ; échec du nettoyage 4a ; balayage par 4 noms de colonnes | Plausible ; pas de test qui échoue. Le contrôle final 4a a relevé 0 trace sur ces colonnes. | Suspecté |
| 3. Bilan commun : une erreur au début du `finally` empêche les remises suivantes | Plausible, non reproduit | Suspecté |
| 4. Étape 8 : les tentatives refusées ne sont pas journalisées | Le journal prouve l'insertion de la 1re fiche et l'absence d'insertion des autres. Le refus de la 2e est prouvé par la réponse et par l'historique. Le faux code décrit (insérer la 1re puis fabriquer l'échec de la 2e) laisse le même état que le vrai code. | Remarque |
| 4. 4a : même compte, seul l'emplacement changé | Le compte d'essai est une copie du compte e2e (même profil, mêmes droits). Le WAR faux à l'emplacement forcé a été pris en défaut (2 fiches créées). Un code qui refuserait selon le nom du compte avec le même motif est très peu vraisemblable. | Remarque |
| 4. GET qui écrirait, POST retardé, `OPTIONS` | Aucun GET d'écriture connu sur ces routes ; aucun `OPTIONS` (même origine) | Remarque |

## Questions métier : réponses de l'utilisateur (07/12) et vérification

### 1. Le détail déjà en rayon compte à la vente : oui. Constat « aujourd'hui refusé » : faux positif

- **Origine de l'erreur.**
  - Le constat venait du 2e passage Codex du 06/12, qui lisait `ControleDeconditionnement.refusVente` (contrôle « quantité > boîtes × contenance », 12 > 1 × 10).
  - Ce contrôle ne sert que la route `v1/decondition/vente`, et aucun écran n'appelle cette route : le test `test-deconditionnement-vente-0612.js` l'écrit lui-même.
  - La conclusion a été tirée de la lecture du code et des tests unitaires de cette route, sans rejeu par l'écran.
- **Le vrai chemin de l'écran de vente :**
  - `VenteCtr` demande « Stock insuffisant. Voulez-vous faire un déconditionnement ? » ; sur Oui, il contrôle quantité ≤ boîtes × contenance + rayon ;
  - le serveur contrôle le stock vendable, rayon compris (`SalesServiceImpl.stockVendable`) ;
  - la boîte est ouverte à la clôture (`updateVenteStock`).
  - Sur ce chemin, la branche d'intégration ne diffère que par l'emplacement de dépôt.
- **Rejeu** (`test-vente-detail-rayon-0712.js`, domain9, `laborex_v1_db`, verrou du domaine, FORCER_STOCK_VENTE = 0, le réglage le plus strict) :
  - 12 détails vendus, 5 au rayon, 1 boîte de 10 ;
  - après Oui, ligne de 12 et clôture acceptée ;
  - boîte 1 → 0, détail 5 → 3 ;
  - un déconditionnement de 1 boîte et un de 10 détails.
  - Résultat : **8/8**. Le cas de l'utilisateur passe.
- **Conclusion :** point retiré, code inchangé. La route `v1/decondition/vente`, sans écran, garde son ancien contrôle.

### 2. PAF et PAT liés à la création du détail : défaut confirmé et corrigé

| Point | Reconfirmation | Test, avant / après | Correction |
|---|---|---|---|
| Création individuelle par l'écran : PAT du détail = PAF de la boîte | `add.js` charge `int_PAT` avec le PAF de la boîte et ne le divise pas par la contenance ; le serveur enregistrait le PAT reçu. La série était juste (`EcritureLotDetail` : PAT = PAF détail). | `test-creation-detail-durcie-0412.js`, cas 2 : fiche à PAF 428 et PAT 3000 (boîte 3000, contenance 7). Échec avant, réussite après. | `creerFicheDetail` : PAT = PAF de la fiche détail, quel que soit le PAT reçu |
| Appel direct de `produit/create-detail` avec le PAT de la boîte | Même écriture | Cas 4, PAT envoyé 20000 : PAT en base 20000 avant, 6669 = PAF après | Même correction |

- **Résultats après la correction :**
  - création durcie : 53/53 (51/53 avant) ;
  - série : 42/42 ;
  - créateur massif : 34/34.
- **La modification d'un détail existant n'est pas touchée.**
- **Données :** 18 fiches détail de `laborex_v1_db` ont un PAT égal au PAF de leur boîte (dernière le 20/10). Elles ne sont pas modifiées : décision à prendre.

### Contre-vérification Codex de aeae95be5 (`RETOUR_CODEX_PAT.md`)

Codex a relu en lecture seule. Chaque point est reconfirmé ci-dessous. Aucun ne s'appuie sur un test qui échoue : aucune nouvelle correction.

| Point Codex | Reconfirmation | Suite |
|---|---|---|
| Correction juste pour la création individuelle, la série et le créateur massif ; aucun parcours n'attend un PAT différent | Confirmé (durci 53/53, série 42/42, créateur massif 34/34) | Aucune |
| Le JSP `ws_transaction.jsp?mode=decondition` et `POST produit/create` avec `boolDeconditionne=1` peuvent encore créer un détail avec PAT ≠ PAF | Aucun écran n'appelle ce mode du JSP : les appels sont commentés (`maxVente.js:209`, `parametreGeneraux/action/maxVente.js:202`). Aucun écran n'envoie de détail à `produit/create`. Il ne reste que l'appel direct. | Suspecté, à décider : fermer ces entrées ou y appliquer la règle |
| Cas 2 : le contenu du POST n'est pas contrôlé ; cas 4 : le nombre de codes grossistes n'est pas compté | Le cas 2 lit la fiche enregistrée, ce qu'exige la règle. Un faux code qui ne corrigerait que PAT = PAF boîte est très peu vraisemblable. | Remarque |
| Test de vente : succès de l'ajout non exigé, stocks avant la clôture non relus | Juste sur la forme. Le test relit la ligne de 12 en base, la clôture et l'état final. Pas de faux code démontré. | Suspecté, couverture |
| Nettoyage du test de vente : `dt_UPDATED` du stock non rendu | **Confirmé en base** : les deux stocks de la paire restent datés du test. Le déclencheur `t_famille_stock_before_upd_tr` force `NOW()` à chaque mise à jour, donc aucune remise par UPDATE ne peut rendre la date. La limite est commune à tous les tests qui touchent un stock. | Non corrigé : il faudrait réécrire la ligne de stock (suppression puis insertion). À décider. |
| Nettoyage : lots, plusieurs emplacements | Le détail du test n'a aucun lot. `paires()` exige une seule ligne de stock, sur l'emplacement 1. | Faux positifs pour ce test |
| Nettoyage : l'aide d'audit retire les ventes récentes du compte de test | Aide commune préexistante, déjà utilisée par les tests de vente | Suspecté, préexistant |
| Refus à tort sur un rayon périmé : le détail est choisi à 2, un autre poste le passe à 5, on demande 13 avec 1 boîte de 10 | Lu dans `VenteCtr` : après « Oui », le calcul garde le stock détail chargé à la sélection. Défaut préexistant, cas concurrent, non reproduit. | Suspecté, à décider |

### PAT = PAF sur les entrées directes (d812e09c7) et contre-vérification Codex (`RETOUR_CODEX_PAT2.md`)

Demande de l'utilisateur (07/12) : appliquer la règle PAT = PAF aux deux entrées directes, et passer par l'API REST si besoin.

| Entrée | Avant | Correction | Test |
|---|---|---|---|
| `ws_transaction.jsp?mode=decondition` (ancienne création du détail) | Fiche détail écrite avec le PAT reçu (PAF 250, PAT 999) | `familleManagement.createProductDecondition` pose PAT = PAF. La création reste dans le Java existant : un passage par l'API REST n'était pas nécessaire. | `test-pat-entrees-directes-0712.js`, J1 : échec avant, réussite après |
| `POST v1/produit/create`, fiche marquée détail | La route échoue pour **tout** article sur cette base. Le déclencheur d'insertion de `t_famille` écrit dans `t_famille_history`, dont `lg_FAMILLE_ID` fait 30 caractères, alors que la route génère un identifiant de 36 (UUID). Défaut préexistant, confirmé par Codex ; aucun écran n'appelle la route. | `ProduitServiceImpl.create` : une fiche détail prend PAT = PAF (garde) | R1 à R3 : aucune fiche à PAT ≠ PAF, et la réponse doit être un échec HTTP. Cette correction n'est pas prouvable de bout en bout tant que la route échoue. |

Non-régression : durci 53/53, série 42/42, créateur massif 34/34.

Reconfirmation des points de Codex :

| Point Codex | Reconfirmation | Suite |
|---|---|---|
| Les deux corrections sont justes ; pas de régression | Confirmé | Aucune |
| Le test acceptait toute réponse différente de `true`, alors que `produit/create` répond `"1"` en cas de succès | Confirmé dans le code | Test : une réponse sans fiche doit être un échec HTTP (≥ 400) et sans succès `"1"`. J1 exige le résultat `success:"1"` de la JSP. |
| Nettoyage : l'historique des boîtes était effacé **avant** leur remise, et la remise en écrit une ligne | **Confirmé en base** : deux lignes laissées sur la boîte 0000108 par mes deux passages (15:09:13, 15:13:43), retirées | Ordre corrigé ; le test exige 0 ligne d'historique sur les boîtes (9/9) |
| Une suppression de fiche écrit une ligne `*` dans `t_journal_mois_modifie` | Confirmé : déclencheur `AFTER DELETE` de `t_famille`, commun à tout nettoyage de fiche | Remarque, préexistant |
| Import de migration (`MergeMasseFamilleBasculement`) : crée un détail avec deux prix distincts | Lu ; données importées d'un autre logiciel | Suspecté, à décider : appliquer ou non la règle à l'import |
| `fichearticle/enregistrer?mode=create` et `ws_transaction.jsp?mode=create` : fiche marquée détail, sans boîte, PAT ≠ PAF | Lu ; aucun écran n'envoie ce marqueur sans boîte | Suspecté, à décider |
| `produit/create` : parent fourni avec le marqueur à 0 | Latent tant que la route échoue | Suspecté |
| J1 : un seul PAF, codes grossistes comparés par prix seulement | Juste sur la forme ; pas de faux code démontré | Remarque |

À signaler : des lignes d'historique datées 15:17:22 restent sur les boîtes 0000108, 0000123 et 0000124. Elles viennent d'un des tests relancés pour la non-régression (série ou créateur massif), pas de ce test. À vérifier.

### Script manuel de correction du PAT des 18 fiches détail (demande de l'utilisateur, 07/12)

- **Scripts** :
  - correction : `outils/scripts-manuels/correction_pat_detail_2026-12-07.sql` ;
  - retour arrière : `outils/scripts-manuels/retour_correction_pat_detail_2026-12-07.sql` ;
  - mode d'emploi : entrée dans `LISEZMOI.md`.
- **Critère** (strict) : fiche détail active, rattachée à sa boîte, PAT égal au PAF actuel de la boîte et différent de son propre PAF. Correction : PAT = PAF.
- **Fiches visées sur `laborex_v1_db`** : 18. Toutes portent la signature du défaut, PAT ÷ contenance ≈ PAF à moins de 1 près.
- **Écart avec mon compte de 22** :
  - Les 22 étaient tous les détails actifs avec PAT ≠ PAF : les 18, plus 4 autres. Il y a aussi un détail désactivé, 9500232D.
  - Sur ces 4, 8537521D a été créé le 13/08 avec un PAT de 8208, le PAF de sa boîte à ce moment-là ; ce PAF est passé à 8210 le 30/09. C'est le même défaut, mais le critère strict ne le retient pas : **faux négatif, à décider**.
  - 2025694D, 3111243D et 9605414D, créés en 2024 et 2025, ont un PAT qui ne vaut aucun PAF passé de leur boîte. Leur origine est autre.
- **Test** `test-correction-pat-detail-0712.js` : 20/20 sur `laborex_v1_db`, code de sortie 0. Il lance les scripts comme l'utilisateur, avec le client mariadb et le fichier en entrée.
  - L'aperçu correspond à l'attendu calculé dans le test.
  - Bilan : seules les 18 fiches changent, et seulement leur PAT. Toutes les colonnes de `t_famille` sont comparées, sauf `dt_UPDATED`.
  - Une ligne d'historique par fiche, et une sauvegarde de 18 lignes.
  - À l'écran (« Détail sur l'article »), le PAT affiché égale le PAF pour les 18 fiches.
  - Une deuxième exécution n'a aucun effet.
  - Le retour arrière rend toutes les fiches identiques à l'avant ; rejoué, il n'a aucun effet.
  - Fin : la copie est rendue dans son état d'origine. Seul `dt_UPDATED` des 18 fiches reste à la date du test, parce que le déclencheur l'impose.
- **Preuve sur un script fautif** (critère élargi à tous les écarts) : 15/20 et code de sortie 1. Les traces laissées par ce passage sur 4 fiches hors périmètre ont été retirées.

Contre-vérification Codex (`RETOUR_CODEX_SCRIPT_PAT.md`), reconfirmée point par point :

| Point Codex | Reconfirmation | Suite |
|---|---|---|
| Faux négatif quand la boîte a changé de PAF | **Confirmé en base** : 8537521D | Commentaire du script et LISEZMOI corrigés. Inclure ou non cette fiche reste à décider. |
| Faux positif possible : un PAT ancien qui égale par hasard le PAF de la boîte | Les 18 fiches ont la signature du défaut ; aucune n'est un faux positif sur cette base | Remarque |
| Le test sortait avec le code 0 même en échec | **Confirmé** : le résultat de `bilan()` était ignoré | Corrigé. Script fautif : sortie 1 ; vrai script : sortie 0. |
| Une table de sauvegarde déjà présente serait consommée par le test | Confirmé dans le code | Le test s'arrête dès la préparation |
| Le retour ne contrôle que le PAT et le PAF, alors que le LISEZMOI promettait plus | Confirmé | LISEZMOI corrigé |
| Atomicité : le `CREATE TABLE` est placé avant la transaction ; risque avec `--force` | Juste ; le lancement prévu n'utilise pas `--force` | Remarque |
| Même seconde de correction réutilisée, écritures concurrentes entre aperçu et correction | Cas théoriques : le script se lance hors ventes, une fois par officine | Suspecté |
| Le retour retire la sauvegarde d'une fiche déjà remise à la main | Juste : la fiche est déjà dans l'état d'origine, il n'y a rien à remettre | Remarque |
| Empreintes, `GROUP_CONCAT`, filtre `D` de l'aperçu, nettoyage par fenêtre de temps | Pas de faux script démontré qui passerait | Remarque |
