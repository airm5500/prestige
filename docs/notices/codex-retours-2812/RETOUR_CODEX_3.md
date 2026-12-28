## Relecture des deux commits

J’ai examiné `26e4f469d` (TVA du BL importé) et `ac0ae2e5e` (bandeau du ticket monnaie), ainsi que le code concerné et la dernière version du test E2E.

**Avis : corrections nécessaires avant validation**, principalement sur la portée des corrections manuelles, la concurrence et le nettoyage du test.

Relecture exclusivement statique, en lecture seule. Aucun fichier modifié, aucun test exécuté.

## 1. TVA du BL importé

### 1. Correction manuelle appliquée à toutes les commandes en cours

**Gravité élevée — Introduit.**

- `TauxTvaBl.java:87-91`
- `FicheArticleServiceImpl.java:498`
- `order/action/add.js:1254-1256`

La méthode `oublier()` efface le taux importé pour toutes les commandes `is_Process` contenant le produit. L'appel ne transmet aucun identifiant de commande.

**Scénario.** Deux commandes A et B contiennent le même produit. A indique 18 %, B indique 9 %. L'utilisateur conserve manuellement le taux de la fiche dans A. Le taux de B disparaît également. La création de B utilisera alors la fiche au lieu des 9 % du fichier.

Cela concerne également une correction effectuée depuis une commande sans fichier.

**Test.** Importer les deux commandes, corriger uniquement A, vérifier directement les deux traces puis créer B. Son taux importé doit rester à 9 %.

### 2. Une boîte peut écraser le taux explicitement fourni pour son détail

**Gravité élevée — Introduit.**

- `TauxTvaBl.java:55-70`
- `FicheArticleServiceImpl.java:528-550`

Les corrections sont présélectionnées selon les taux actuels. La propagation vers les détails ne vérifie ensuite pas si le détail possède son propre taux dans le fichier.

**Scénario.** La boîte et son détail sont initialement à 0 %. Le fichier contient la boîte à 18 % et le détail à 0 %. Seule la boîte est sélectionnée pour correction. Sa propagation passe également le détail à 18 %, contrairement au fichier et au calcul annoncé.

**Test.** Importer ce cas avec les deux produits, créer le bon et vérifier séparément les taux, les traces et le rapprochement TVA après création.

### 3. Présélection des fiches avant verrouillage

**Gravité élevée — Introduit, risque de concurrence.**

- `OrderServiceImpl.java:248-254`
- `TauxTvaBl.java:55-70`
- `FicheArticleServiceImpl.java:528-537`

Le traitement verrouille et rafraîchit uniquement les fiches déjà identifiées comme différentes. Une fiche initialement conforme peut changer entre la présélection et la fin de la création.

**Scénario.** Deux BL de grossistes différents concernent le même produit. Le premier attend 0 %, taux actuel de la fiche. Le second applique 18 % pendant la création du premier. Celui-ci n'a pas retenu la fiche parmi ses corrections et ne la revérifie jamais.

**Test.** Utiliser deux transactions synchronisées entre `aCorriger()` et `appliquerTvaDuBl()`, puis contrôler le taux final et l'ordre des validations.

### 4. Interblocage encore possible malgré le tri des identifiants

**Gravité élevée — Introduit, risque de concurrence.**

- `FicheArticleServiceImpl.java:528-550`
- `OrderServiceImpl.java:193,254`

Le `TreeMap` ordonne les produits principaux. Les détails sont verrouillés à l'intérieur de chaque itération, hors de cet ordre global.

**Scénario.** Une boîte d'identifiant 200 possède un détail 100. Une transaction verrouille la boîte 200 puis demande le détail 100. Une autre verrouille le détail 100 puis demande la boîte 200. Avec deux grossistes différents, le verrou du grossiste ne sérialise pas ces créations.

**Test.** Créer simultanément les deux BL avec une barrière après le premier verrou et surveiller les erreurs d'interblocage MariaDB.

### 5. Création en lot avec une TVA potentiellement périmée

**Gravité élevée — Comportement préexistant, incohérence avec la nouvelle règle.**

- `CreationBlImportesService.java:175,224-225`
- `OrderServiceImpl.java:220-232`
- `ControleTvaBlService.java:151-154`

La création en lot reprend `int_TVA_BL_IMPORT`. Le nouveau calcul de contrôle dépend de l'activation du contrôle par l'appelant. La correction des fiches est néanmoins appliquée.

**Scénario.** Une commande importée comporte 1 000 F HT à 18 %. L'utilisateur corrige le produit à 0 %, puis crée le bon en lot. Le montant initial de 180 F peut rester enregistré alors que la correction manuelle a supprimé le taux importé.

**Test.** Comparer, après correction manuelle, le montant enregistré par création écran, lot et mobile. Vérifier aussi la TVA attendue au rapprochement.

### 6. Les lignes hors commande ne sont pas toutes identifiées

**Gravité moyenne — Introduit.**

- `TauxTvaBl.java:77-83`
- `ControleTvaBlService.java:321-329`

`nonReprises()` compte uniquement les traces dont `lg_FAMILLE_ID` est nul. Le calcul du bon exclut également les produits désactivés ou sans stock actif dans l'emplacement.

**Scénario.** Un produit reconnu à l'import perd son stock actif avant la création. Il disparaît du calcul TVA et du bon, mais son montant n'est pas expliqué dans les lignes hors commande.

**Test.** Désactiver le stock après import, ouvrir « Créer BL » et comparer le nombre de lignes exclues et leur TVA avec les lignes effectivement créées.

### 7. Modification inutile de la date de mise à jour de la fiche

**Gravité faible — Introduit dans le nouveau parcours.**

- `FicheArticleServiceImpl.java:498-507`
- `order/action/add.js:1209-1223`

Lorsque l'utilisateur choisit de conserver le taux actuel de la fiche, `changerTva()` est tout de même appelé et modifie `dt_UPDATED`.

**Scénario.** Fiche à 18 %, fichier à 0 %. L'utilisateur choisit 18 %. Aucun changement de TVA n'est nécessaire, pourtant la date de modification change.

**Test.** Comparer toutes les colonnes de `t_famille` avant et après ce choix, notamment `dt_UPDATED`, ainsi que les événements d'historique.

## 2. Écran « Créer BL »

### 8. Hauteur calculée forfaitairement et cumul des agrandissements

**Gravité moyenne — Fragilité préexistante accentuée.**

- `cmde_passees/ControleTva.js:125-139`
- `cmde_passees/action/add.js:278,360,487,665`

Les nouveaux messages ajoutent chacun 15 pixels. Cette estimation suppose une seule ligne par message. Les autres fonctionnalités augmentent indépendamment la hauteur de la fenêtre.

Le plafonnement au viewport effectué par `ControleTva` ne protège pas nécessairement contre un agrandissement ultérieur effectué ailleurs.

**Scénario.** Écran de 600 pixels de hauteur, frais d'expédition, fiches corrigées, lignes absentes, refus TVA et motif visible. Une partie du texte ou des boutons risque de sortir de la zone utile.

**Test.** Combiner ces états à 1280 × 600, 1024 × 600 et avec zoom à 125 %. Mesurer les rectangles de chaque message, du motif et des boutons, ainsi que les débordements verticaux.

Il s'agit d'un risque à reproduire visuellement, pas d'une coupure constatée à l'exécution.

## 3. Faiblesses du test E2E TVA

Fichier `src/test/e2e/suite2712/test-tva-fichier-bl-2812.js`.

| Ligne | Gravité et origine | Problème et test révélateur |
|---|---|---|
| 53-62 | **Élevée — Introduit** | Le nettoyage restaure les taux et le compteur global sans distinguer une modification concurrente légitime. Créer une autre commande pendant le test et vérifier que son compteur est conservé. |
| 57 | **Élevée — Introduit** | Suppression des événements depuis `DEBUT` pour les produits sélectionnés, y compris ceux d'une autre opération. Effectuer une modification indépendante pendant le scénario et vérifier que sa trace subsiste. |
| 37-38, 53 | **Élevée — Introduit** | Un seul détail est sauvegardé et restauré alors que le service parcourt tous les détails du parent. Tester une boîte avec deux détails initialement au même taux. |
| 43, 148, 159 | **Moyenne — Introduit** | `BILAN()` compare une sélection de prix, stocks et mouvements. Il ne démontre pas l'intégrité de toutes les autres colonnes ni des détails. Ajouter une comparaison complète des fiches avant et après. |
| 124-129 | **Moyenne — Introduit** | La détection de texte coupé examine essentiellement la largeur. Un texte tronqué verticalement peut passer. Vérifier également `scrollHeight`, `clientHeight` et les limites des parents. |
| 152-155 | **Moyenne — Introduit** | Le lot est validé par le taux de D et une expression régulière sur la réponse. Contrôler le statut HTTP, le succès métier, l'identifiant du BL et les montants réellement enregistrés. |
| 70-155 | **Moyenne — Introduit** | Le parcours principal utilise UBIPHARM. Il ne démontre pas les autres modèles, l'import en masse réel, le mobile, les commandes concurrentes, les taux contradictoires et l'annulation transactionnelle. Prévoir des scénarios dédiés. |

Le commit ultérieur `cbbf25ef2` ajoute les droits temporaires nécessaires au test de création en lot. J'en ai tenu compte.

## 4. Bandeau ticket monnaie

### 9. Ancien solde conservé lors d'un changement de client en erreur

**Gravité moyenne — Préexistant.**

- `VenteCtr.js:4854-4893`

Le changement de client réinitialise les données internes sans masquer immédiatement le bandeau précédent. La requête dispose d'un traitement de succès, sans traitement d'échec.

**Scénario.** Le client A possède 750 F. Sélectionner B puis provoquer une erreur réseau. Le solde de A peut rester affiché pour B.

**Test.** Intercepter la requête `tickets-monnaie/disponibles` du second client, retourner HTTP 500, puis vérifier la disparition du bandeau et l'impossibilité d'engager l'ancien ticket.

### 10. Réajustement incomplet lorsque le contenu du bandeau change

**Gravité moyenne — Introduit, risque d'affichage.**

- `VenteCtr.js:4881-4924`
- `VenteVNO.js:1351-1359`

`montrerBandeauMonnaie()` déclenche le recalcul de grille lorsque la visibilité du bandeau change. `majBandeauMonnaie()` remplace la case par « en espèces seulement » sans vérifier si la hauteur du contenu a changé.

**Scénario.** Un client possède plusieurs tickets avec des numéros longs. Le passage au mobile money réduit la largeur disponible pour le solde. Le texte peut revenir à la ligne sans nouveau dimensionnement de la grille par cette méthode.

**Test.** Utiliser cinq à dix tickets, deux opérateurs et deux codes à 1280 × 600. Passer successivement des espèces au mobile money puis revenir aux espèces, en mesurant le bandeau et les commandes d'encaissement.

### 11. Assertion permissive au retour aux espèces

**Gravité faible — Introduit.**

- `test-place-paiement-mobile-2812.js:51`

La condition `!f.bandeau || (...)` accepte la disparition complète du bandeau. Le test peut donc réussir sans avoir vérifié le retour de la case « Utiliser ».

**Test.** Vérifier explicitement que le client est toujours sélectionné et possède un solde, puis exiger la présence du bandeau et de la case.

## 5. Points vérifiés sans anomalie certaine

- **Paramètres SQL** — `TraceImportGrossiste.java:147-153` lie correctement les onze paramètres, notamment `?10` pour le rang et `?11` pour le taux.
- **Taux nul et exonération** — `TauxTvaBl.java:21-39` distingue correctement `NULL` et 0 %, et écarte les taux contradictoires ou inconnus.
- **Import seul** — les nouveaux appels à `taux()` alimentent la trace sans appliquer directement la correction aux fiches.
- **Cache** — les fiches effectivement retenues pour correction sont rafraîchies sous verrou pessimiste. La réserve concerne la présélection antérieure au verrouillage.
- **Ticket monnaie** — la logique nominale masque correctement la case hors espèces et conserve l'affichage du solde.

## Conclusion

Je traiterais en priorité les points **1 à 5**, puis je sécuriserais le nettoyage du test E2E avant toute exécution sur une base partagée.

La régression la plus directement démontrable est l'effacement des taux importés des autres commandes lors d'une correction manuelle. Le cas boîte/détail constitue également une incohérence déterministe entre le calcul annoncé et les fiches finalement enregistrées.