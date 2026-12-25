# Contre-vérification des filtres JSP → REST du 24/12

**Verdict — validation partielle. Je déconseille la fusion en l’état**, principalement à cause des cas de facturation encore incorrects et du nettoyage trop large de certains tests.

J’ai relu le diff `e322fde4e..e8babea2d`, consulté l’historique Git, les anciennes JSP et les méthodes BLL correspondantes, puis effectué des contrôles SQL en lecture seule sur `capitale`.

Les six tests Java réussissent. Les parcours écran restent non validés pour les raisons détaillées ci-dessous.

## 1. Anomalies fonctionnelles

### 1.1. La sélection manuelle peut encore facturer des organismes non sélectionnés

**Gravité critique — préexistant, correction incomplète.**

- `src/main/java/rest/FactureTiersPayantRessource.java:740-758`
- `src/main/webapp/general/app/view/sm_user/editfacture/action/add.js:620-639, 1600-1607, 1726-1747`

Le nouveau filtre `parNom` est appliqué aux modes `ALL` et `OTHERS`. Le mode `SELECTED` conserve son ancienne logique.

Lorsque `uncheckedList` contient des éléments, le serveur recharge tous les organismes de la période et appelle la génération pour chaque organisme différent de chaque élément décoché. Il ignore alors `recordsToSend` et la recherche.

Avec deux exclusions distinctes, chaque organisme est nécessairement différent d’au moins une exclusion. Des organismes exclus peuvent donc être facturés et certains appels de génération peuvent être répétés.

Le changement de la case « Tous sélectionner » ne réinitialise pas `uncheckedList`.

**Test qui échouerait** — prendre quatre organismes A, B, C et D, sélectionner tout, décocher B et C, désactiver la sélection globale, sélectionner uniquement A puis générer. Vérifier que seul A est facturé, une seule fois.

Le nouveau test de facturation ne couvre pas cette branche.

### 1.2. La recherche transmise à la génération peut différer de la liste affichée

**Gravité élevée — introduit dans la nouvelle gestion de la recherche, avec un risque de facturation préexistant.**

- `src/main/webapp/general/app/view/sm_user/editfacture/action/add.js:231-234, 1571-1579`
- `src/main/java/rest/FactureTiersPayantRessource.java:719-721, 760-762`

Le proxy reçoit `search_value` dans `beforeload`, donc avant la réussite du chargement. La génération relit ce paramètre sans vérifier que le chargement est terminé et réussi.

J’ai reproduit avec les fonctions JavaScript isolées le cas où la grille conserve une ligne mais où le proxy contient déjà une recherche vide. La génération envoie alors une recherche vide.

Les dates et le type de tiers payant sont également relus directement depuis les champs à la génération, lignes 1548-1565.

**Tests qui échoueraient**

- Afficher une recherche restrictive, l’effacer, relancer en retardant la réponse, puis générer pendant le chargement.
- Faire échouer le deuxième chargement en conservant la grille précédente.
- Modifier la période sans relancer la recherche, puis générer.

La génération devrait être impossible pendant un chargement ou après son échec, et reprendre les critères du dernier résultat effectivement affiché.

### 1.3. Les bornes temporelles de la facture restent différentes

**Gravité élevée — préexistant.**

- `FactureTiersPayantRessource.java:589-595, 701-707, 841-847`
- `src/main/java/bll/facture/factureManagement.java:785-786, 822-826`

La liste utilise une fin à `23:59`, alors que la génération utilise `23:59:59`. La requête de génération des dossiers utilise également une borne inférieure strictement exclusive, contrairement à celle de l’assiette.

Sur `capitale`, j’ai trouvé un bon historique dans les dernières secondes de la journée, déjà facturé.

**Test qui échouerait** — deux dossiers éligibles pour le même organisme, l’un à `00:00:00`, l’autre à `23:59:30`. Comparer le nombre et le montant affichés avec les dossiers effectivement facturés.

### 1.4. Bons par organisme — le nom recherché ne correspond pas toujours à l’ancienne JSP

**Gravité élevée — préexistant, correction incomplète.**

- `src/main/java/rest/service/impl/ListDesBonServiceImpl.java:47-49, 80-82`
- `src/main/java/bll/report/JournalVente.java:987-994`

L’ancienne recherche utilise les champs `str_FIRST_NAME_CUSTOMER` et `str_LAST_NAME_CUSTOMER` de la vue `v_facture_subrogatoire`. J’ai vérifié la définition de cette vue dans `capitale`. Ces champs proviennent de la vente.

La nouvelle recherche utilise les noms actuels de `t_client`, alias `clt`.

Sur le périmètre SQL contrôlé dans `capitale` :

- 81 368 lignes examinées.
- 1 841 lignes présentent une différence entre les noms enregistrés sur la vente et ceux de la fiche client.
- Pour 600 lignes, le premier champ nominatif historique, utilisé comme recherche, ne correspond à aucun des critères du nouveau filtre.

Cette différence est particulièrement importante pour les ventes concernant un bénéficiaire distinct du titulaire.

**Test qui échouerait** — créer une vente dont les noms enregistrés diffèrent de ceux du titulaire, chercher le nom enregistré sur la vente, puis comparer liste, nombre, montant et éditions.

Le test actuel construit son résultat attendu avec `t_client`. Il reproduit donc la nouvelle règle et ne détecte pas cette perte.

### 1.5. Liste des ventes aux dépôts — le montant total reste incorrect

**Gravité élevée — préexistant, non couvert par la correction.**

- `src/main/webapp/general/app/controller/StatVenteDepotCtr.js:175-192, 279-291`
- `src/main/webapp/general/app/view/vente/depot/StatVenteDepot.js:345-355`
- `src/main/java/rest/SalesStatsRessource.java:1639-1653`
- `SalesStatsServiceImpl.java:3092-3108`

La grille envoie correctement le type de dépôt. En revanche, `fetchAmount()` appelle `depot-amount` sans transmettre les critères.

De plus, le JavaScript attend `result.success`, alors que le serveur renvoie uniquement `amount`. Enfin, l’affectation `me.amount = result.amount` ne met pas à jour le champ d’affichage.

J’ai reproduit les deux premiers problèmes par exécution isolée du contrôleur JavaScript.

Le calcul serveur additionne aussi les lignes de détail. Une recherche par produit peut donc limiter la somme à certaines lignes d’une vente.

**Test qui échouerait** — reprendre les trois ventes du nouveau test et contrôler directement le composant `#amount`.

| Sélection | Montant attendu |
|---|---:|
| Tous | 8 100 |
| Dépôt agréé | 1 100 |
| Dépôt extension | 7 000 |

Le test actuel additionne lui-même les montants des lignes de la grille. Il ne vérifie jamais le montant affiché en bas.

Par ailleurs, sans type choisi, le SQL natif conserve toutes les ventes de nature dépôt, alors que l’ancien BLL limite les types à 4 et 5 (`Preenregistrement.java:9104-9109, 9245-9249`). J’ai trouvé une vente supplémentaire de 6 160 dans `capitale` selon ce critère.

### 1.6. Gestion de caisse — la règle historique des sept jours n’est pas restaurée

**Gravité moyenne — écart préexistant, nouvelle règle introduite pour « Au » seul.**

- `src/main/webapp/webservices/sm_user/gestcaisse/ws_data.jsp:112-128`
- `src/main/java/util/PeriodeSaisie.java:20-30`
- `CaisseRessource.java:290-298`
- `Balance.java:526-542`

L’ancienne JSP fixe le début à sept jours avant la date de fin lorsque le début est vide.

| Saisie | Ancienne JSP | Commit audité |
|---|---|---|
| Dates vides | Aujourd’hui − 7 à aujourd’hui | Aujourd’hui |
| « Au » seul | Au − 7 à Au | Au uniquement |
| « Du » seul | Du à aujourd’hui | Du à aujourd’hui |
| Deux dates | Période saisie | Période saisie |

Sur le jour choisi par le test, mon contrôle SQL donne **40 caisses selon l’ancienne règle contre 7 selon la nouvelle**.

Le correctif harmonise bien la période utilisée par l’écran et le PDF. L’écart avec l’ancienne JSP reste à arbitrer. Il était déjà signalé dans la notice d’audit, ligne 50.

**Test qui échouerait** — attendre `debut = fin.minusDays(7)` lorsque « Du » est vide, dans `PeriodeSaisieCoherenceTest`, puis vérifier les 40 caisses dans la liste et l’édition.

### 1.7. Réserve — la recherche EAN et code grossiste est plus large que l’ancienne règle

**Gravité moyenne — introduit pour les nouveaux champs recherchés.**

- `ReserveServiceImpl.java:49-51, 99, 271, 326`
- `src/main/java/bll/stockManagement/StockManager.java:1417-1422, 1886-1891`

Le paramètre commun est construit sous la forme `%texte%`.

L’ancien BLL utilisait `texte%` pour les codes. Le nouveau test attend lui aussi une recherche par préfixe pour l’EAN et le code grossiste, ligne 64 de `test-filtres-articles-2412.js`.

Sur les 595 articles de réserve du périmètre contrôlé, la recherche `123` trouve quatre articles supplémentaires uniquement parce que cette suite est située au milieu de l’EAN.

Le nouveau filtre impose également `gr.str_STATUT = 'enable'`, condition absente de l’ancienne recherche par code grossiste.

**Test qui échouerait** — rechercher un fragment situé exclusivement au milieu d’un EAN ou d’un code grossiste, dans les trois onglets et dans l’export Excel. Vérifier séparément un ancien code désactivé.

### 1.8. Évaluation des ventes — « Suggérer » utilise le texte en cours de saisie

**Gravité élevée — correction incomplète.**

- `EvaluationVenteRessource.java:99-108`
- `src/main/webapp/general/app/view/stockmanagement/suivistockvente/EvaluationVenteMoyenneManager.js:299-305, 414-425, 436-449`
- `EvaluationVenteServiceImpl.java:92-100, 173-180`

Le serveur prend désormais en compte `query`. C’est correct lorsque l’utilisateur vient de lancer sa recherche.

Mais le bouton « Suggérer » relit les champs courants. Effacer le CIP sans appuyer sur Entrée laisse la grille filtrée et transmet une recherche vide à la génération. J’ai reproduit cette construction de requête avec la fonction JavaScript isolée.

**Test qui échouerait** — afficher un seul produit, effacer le texte sans relancer la recherche, puis cliquer sur « Suggérer ». Intercepter initialement la requête pour éviter une génération massive.

Le comportement devrait être cohérent avec la protection recherchée pour la facturation.

### 1.9. Commandes, suggestions et proformas — la description historique reste absente

**Gravité moyenne — préexistant.**

- `OrderServiceImpl.java:1615-1618`
- `SuggestionImpl.java:90-92`
- `SalesStatsServiceImpl.java:552-563`

Les versions historiques recherchaient `strDESCRIPTION` :

- `28c202ed3^`, `orderManagement.java:1784-1794`.
- `7137ebcf1^`, `suggestionManagement.java:409, 431`.
- `Preenregistrement.java:4966, 7255`.

Les nouvelles recherches utilisent `str_NAME`.

Sur `capitale`, aucun article ne présente de différence entre ces deux champs. Cette copie ne permet donc pas de détecter la perte.

**Test qui échouerait** — utiliser un article dont le nom et la description sont distincts, puis rechercher uniquement le début de la description.

La liste des BL prend correctement en compte les deux champs.

### 1.10. Autres écarts préexistants

| Gravité | Fichier et lignes | Écart et test révélateur |
|---|---|---|
| Élevée | `BilletageServiceImpl.java:473-489` et `bll/teller/caisseManagement.java:1200-1209` | Les fonds de caisse ne reprennent pas la restriction historique par emplacement. Tester un utilisateur sans privilège global avec deux emplacements. |
| Élevée | `ListCaisseServiceImpl.java:164-173, 296-306` | Avec une seule heure renseignée, aucune condition temporelle n’est ajoutée. Appeler directement l’API et l’export avec une seule heure. |
| Moyenne | `ListCaisseServiceImpl.java:165-168, 297-301` | Une fin à `23:59` exclut les secondes suivantes. J’ai compté 30 mouvements concernés sur `capitale`. Tester `23:59:30`. |
| Moyenne | `OrderServiceImpl.java:2328-2333, 2352-2353` | Le détail BL ne limite pas les statuts à `enable` et `is_Closed`, contrairement à `bonLivraisonManagement.java:325-346`. Ajouter une ligne supprimée. |
| Moyenne | `FactureSubrogatoireCtr.js:196-209`, `SaisiePerimeManager.js:683-687` | Les URL des éditions concatènent le texte sans encodage. Tester une recherche contenant `&`, `+` ou `#`, puis comparer écran et PDF. |
| Moyenne | `DevisListCtr.js:249-258` | Une nouvelle recherche ne force pas explicitement la première page. Tester une recherche restrictive depuis la page 3. |

## 2. Contrôle des requêtes et des 17 corrections

Je n’ai trouvé **aucun nouveau trou dans les paramètres numérotés ni d’alias manquant** dans les requêtes modifiées.

La conversion aux paramètres nommés des bons par organisme est cohérente entre la liste et les totaux.

J’ai extrait les requêtes SQL du service et exécuté les 16 combinaisons possibles des quatre filtres facultatifs sur `capitale`, avec des valeurs SQL de contrôle.

| Combinaison | Lignes | Total serveur attendu | Montant concordant |
|---|---:|---:|---|
| Aucun filtre | 89 | 89 | Oui |
| Recherche seule | 1 | 1 | Oui |
| Organisme seul | 23 | 23 | Oui |
| Type seul | 83 | 83 | Oui |
| Groupe seul | 23 | 23 | Oui |
| Recherche + organisme | 1 | 1 | Oui |
| Quatre filtres | 1 | 1 | Oui |

Les neuf autres combinaisons concordent également. Ce contrôle valide le SQL et ses conditions de sélection. Il ne valide pas directement la liaison des paramètres par Hibernate.

### Bilan par écran

Les fichiers de services du tableau sont sous `src/main/java/rest/service/impl/`.

| Écran | Référence | Conclusion |
|---|---|---|
| Commandes en cours | `OrderServiceImpl.java:1615-1626` | Grossiste et EAN rétablis. Agrégation de la commande entière correcte. Réserve sur la description. |
| Suggestions | `SuggestionImpl.java:90-121` | Sous-requête commune à la liste et au total. Quantités et montants entiers. Réserve sur la description. |
| Liste BL | `OrderServiceImpl.java:2012-2035` | Recherche par produit correcte, sans multiplication des BL. |
| Détail BL | `OrderServiceImpl.java:2307-2318` | Combinaisons `ALL`, `QTEZERO`, `PRIX` et contrôle de péremption conformes à l’ancien BLL. |
| Périmés saisis | `FicheArticleServiceImpl.java:1611-1618` | Recherche « contient » et grossiste rétablis. Jointure gauche appropriée. |
| Tiers payants | `TiersPayantServiceImpl.java:451-471` | Nom complet ajouté correctement, pour les deux statuts. |
| Bons par organisme | `ListDesBonServiceImpl.java:67-95, 139-197` | Paramètres corrigés. Écart historique sur l’identité recherchée. |
| Liste de caisse et export | `ListCaisseServiceImpl.java:174-193, 307-319` | Mouvements hors vente rétablis. Réserve de performance. |
| Gestion de caisse et PDF | `PeriodeSaisie.java:20-30` | Écran et édition harmonisés. Règle historique différente. |
| Fonds de caisse | `BilletageServiceImpl.java:480-486` | Recherche du nom complet correcte. Restriction par emplacement toujours absente. |
| Ventes dépôts | `SalesStatsServiceImpl.java:3448-3449, 3764-3765` | Type appliqué à la liste et au comptage. Montant total non corrigé. |
| Proforma | `SalesStatsServiceImpl.java:552-563` | `EXISTS` supprime correctement les doublons. |
| Produits | `FicheArticleServiceImpl.java:783-795, 1427-1430` | `ALL` correct pour rayon et grossiste. Critères partagés avec la sélection massive. |
| Réserve | `ReserveServiceImpl.java:49-51` | EAN et code grossiste retrouvés. Recherche trop permissive. |
| Pilotage | `PilotageService.java:710-721` | Normalisation correcte de `ALL`, y compris avec espaces. Cohérence de la clé de cache. |
| Évaluation des ventes | `EvaluationVenteRessource.java:103` | Recherche transmise. Risque si la saisie diffère du résultat affiché. |
| Création de facture | `FactureTiersPayantRessource.java:660-676, 716-767` | Correction valable pour `ALL` et `OTHERS` après chargement réussi. Risques décrits en section 1. |

### Valeur `ALL`

Elle est correctement traitée dans les filtres explicitement corrigés pour les produits, le pilotage et le détail BL.

Il reste des paramètres qui interprètent littéralement `ALL`, notamment `tiersPayantId`, `typeTierspayant` et `typeDepotId`. Ce comportement doit être testé pour les clients d’API qui transmettent cette valeur. Les listes déroulantes examinées n’utilisent pas toutes cette convention.

## 3. Performances

Mesures SQL sur la copie locale, sans déploiement et sans génération de documents.

| Requête | Avant | Après | Observation |
|---|---:|---:|---|
| Recherche BL par préfixe produit | 0,006 s | 0,019 s | 598 BL retrouvés. Sous-requête matérialisée, index produits utilisés. |
| Caisse espèces, deux ans, comptage corrélé | 3,14 à 3,64 s | 4,94 à 5,16 s | Ralentissement reproductible sur mes mesures. |
| Caisse espèces, comptage selon le SQL d’export | — | 2,21 s | Même nombre de mouvements que le comptage écran lors de la comparaison. |

**Gravité moyenne — ralentissement introduit dans le chemin Criteria de la caisse.**

`ListCaisseServiceImpl.java:176-193`

`EXPLAIN` montre un passage de `FirstMatch(m)` à `DEPENDENT SUBQUERY` après introduction du `OR`.

La sous-requête Criteria contient déjà une égalité sur `m.pkey`, puis son résultat est utilisé dans un `IN` portant sur cette même clé. Le SQL d’export utilise une sous-requête non corrélée.

Sur la période de deux ans, les deux séries de mesures retrouvent exactement 2 530 mouvements supplémentaires. La copie évoluait entre les séries, avec trois mouvements de différence sur les totaux bruts.

Sur le jour du test de caisse, j’ai retrouvé séparément :

- 833 mouvements de vente.
- 10 mouvements hors vente.
- **843 mouvements au total.**

**Test de performance recommandé** — comparer les deux plans sur un jour, un mois et deux ans, avec trois passages alternés, puis chronométrer la route complète incluant les totaux. Le comptage seul ne représente pas le coût total de la page.

## 4. Autres appelants et mobile

| Appelant | Vérification |
|---|---|
| Commandes passées, `CommandeRessource.java:529-534` | Utilise également `OrderService.fetch`. La recherche grossiste/EAN et les totaux complets s’y appliquent. |
| Mobile, `CommandeRessource.java:389-394, 689-694, 741-752` | Les signatures et valeurs par défaut des routes de consultation sont conservées. Vérifier recherche avec apostrophe, `ALL`, pagination et contrôle de date. |
| Réception mobile, `ReceptionMobileService.java:520` | Le chemin de validation des quantités utilise une autre méthode, inchangée. |
| Préventes dépôt, `SalesStatsRessource.java:404-424` | Partagent la nouvelle sous-requête des proformas. Le test de devis ne les couvre pas. |
| Ventes terminées Excel et PDF, `SalesStatsRessource.java:658-662, 711-722, 748-751` | Le nouveau paramètre de type de dépôt est transmis au même service de liste. |
| Réserve Excel et mise à jour rapide, `ReserveServiceImpl.java:727-731, 874-913` | Héritent de la recherche élargie. Tester les scans exacts et les codes partiels. |
| Périmés CSV, Excel et inventaire, `FicheArticleServiceImpl.java:2520, 2564, 2606` | Réutilisent la recherche modifiée. Le périmètre de création d’inventaire est donc également élargi. |
| Liste de caisse, visualisation et PDF, `BalancePdfServlet.java:135-165, 390-420` | Réutilisent les nouveaux critères de règlement. |
| PDF des bons, `ListBonsServlet.java:57-77` | Réutilise correctement `listAllBons` par `buildBonsPdf`. Réserve sur l’encodage de l’URL. |

Aucune rupture de signature mobile identifiée dans les sources disponibles. Le comportement du client mobile lui-même n’a pas été exécuté.

## 5. Qualité et sécurité des tests

### 5.1. Le nettoyage des suggestions peut supprimer des données étrangères au test

**Gravité critique — introduit.**

`src/test/e2e/filtres/test-filtres-articles-2412.js:11-22, 81-89, 108-109`

Le test copie intégralement les deux tables de suggestions. Lors du nettoyage, il supprime toutes les lignes absentes de la sauvegarde et remet toutes les colonnes des lignes existantes à leur ancienne valeur.

Conséquences possibles :

- Suppression d’une suggestion créée par une autre session.
- Annulation d’une modification légitime intervenue pendant le test.
- Réutilisation d’une sauvegarde abandonnée lors d’un précédent échec.
- Absence de restauration d’une ligne préexistante supprimée pendant le test.

Le verrou du domaine protège les exécutions qui le respectent. Il ne protège pas toutes les écritures possibles sur la base.

**Test qui échouerait** — créer une suggestion indépendante et modifier une ligne indépendante entre `garder()` et `remettre()`. Vérifier leur conservation.

### 5.2. Le nettoyage des factures peut supprimer une facture étrangère et réinitialiser le compteur à tort

**Gravité critique — introduit.**

`src/test/e2e/facturation/test-facture-recherche-2412.js:14-35, 69-74, 94-95`

`nouvelles()` retient toutes les factures dont l’identifiant n’existait pas au démarrage. `retirer()` demande ensuite leur suppression, sans vérifier leur appartenance à l’essai.

Le compteur est remis à sa valeur initiale même si des factures subsistent ou si une autre session en a créé.

Enfin, si une exception survient après génération mais avant `retirer()`, le nettoyage final restaure le compteur sans garantir la suppression des factures créées.

**Test qui échouerait** — créer une facture indépendante pendant le parcours, puis provoquer une exception immédiatement après la génération de la facture d’essai. Vérifier la conservation de la facture indépendante, l’absence de facture d’essai et la cohérence du compteur.

### 5.3. Autres défauts de démonstration

Tous les points suivants sont introduits dans les nouveaux tests.

| Gravité | Fichier et lignes | Ce que le test ne démontre pas |
|---|---|---|
| Élevée | `test-filtres-commandes-2412.js:59, 69-72` | Le contrôle des suggestions accepte une inversion entre quantité et nombre de lignes, voire deux valeurs identiques. Aucun montant d’achat ou de vente n’est lu. Tester 3 lignes, quantité 17 et montants distincts. |
| Élevée | `test-filtres-caisse-2412.js:23-52` | Aucun contrôle des totaux monétaires de pied de grille, aucun téléchargement CSV ou Excel. Une erreur sur les montants peut passer au vert. |
| Élevée | `test-filtres-caisse-2412.js:73-83` | Le PDF est contrôlé uniquement sur son en-tête de période. Un PDF contenant d’autres caisses passerait. Une édition inaccessible peut devenir « SANS OBJET ». |
| Élevée | `test-filtres-ventes-depot-devis-2412.js:33-40` | La somme calculée par le test ne valide pas `#amount`. |
| Moyenne | `test-filtres-ventes-depot-devis-2412.js:10, 13, 66-67` | Nettoyage par préfixe potentiellement trop large. Le bilan ne contrôle que le nombre et la somme d’une journée. |
| Moyenne | `test-filtres-commandes-2412.js:13-18, 123` | Identifiants fixes supprimés avant création. Le bilan omet l’en-tête du BL. |
| Moyenne | `test-filtres-commandes-2412.js:40, 49` | L’attendu ne prend que `is_Process`. La route inclut également `pharma`. |
| Moyenne | `test-filtres-perimes-tp-bons-2412.js:62-73` | Le SQL de référence des bons ne reprend pas exactement le périmètre de la requête du service. Aucun organisme sélectionné ni combinaison type/groupe n’est testé. |
| Moyenne | `test-filtres-articles-2412.js:59-66` | Des cas absents peuvent être ignorés. L’attendu EAN/code grossiste diffère du SQL réel. |
| Moyenne | `test-filtres-articles-2412.js:98-106` | Le pilotage compare une somme avec tolérance. Les tuiles, le nombre de bons et la répartition détaillée peuvent rester incorrects. |
| Moyenne | `test-facture-recherche-2412.js:71-72, 79-94` | Plusieurs factures du même organisme sont acceptées. Les deux derniers scénarios interceptent la requête sans génération réelle. |
| Moyenne | `jsp-rest-2412-commun.js:21-25, 35-39` | Le composant peut être ouvert directement. Le contrôle commun n’exige pas une réponse HTTP réussie. |
| Moyenne | `jsp-rest-2412-commun.js:61-69` | Les erreurs comptent comme échec, mais les cas « SANS OBJET » ne figurent pas dans le dénominateur du bilan. |

Les tests utilisent réellement Playwright, les grilles ExtJS et les routes de l’application. Certaines sélections sont néanmoins effectuées directement par `p.evaluate`, notamment le caissier, et la facturation ouvre le composant sans passer par le menu.

### 5.4. Le lanceur peut annoncer un faux succès

**Gravité élevée — préexistant dans le lanceur externe.**

`jouer.sh:7` — boucle d’exécution.

Le pipeline se termine par `cut` puis `head`. Sans `pipefail`, `$?` correspond à la dernière commande du pipeline. Un échec Node peut donc être suivi de `code 0`.

Il faut vérifier le bilan propre à chaque script et conserver le véritable code de retour du processus de test.

## 6. Tests effectivement rejoués

### Java

J’ai recompilé les classes de test dans un dossier temporaire extérieur au dépôt, utilisé les classes applicatives déjà compilées et lancé JUnit Platform directement, sans Maven et sans écriture dans `target`.

| Test | Résultat |
|---|---:|
| `FiltresJspRestCoherenceTest` | 4/4 réussis |
| `PeriodeSaisieCoherenceTest` | 1/1 réussi |
| `FactureParNomTest` | 1/1 réussi |
| **Total** | **6/6 réussis** |

La compilation a signalé un accès refusé lors de la fermeture d’une archive de dépendance. Les trois classes de test ont bien été générées, leur provenance temporaire a été vérifiée et les exécutions JUnit répétées avec succès.

Le dossier temporaire a été supprimé.

Ces tests valident les méthodes et fragments de requêtes ciblés. Ils ne prouvent pas la validité des requêtes Hibernate complètes ni les règles historiques qui diffèrent des résultats attendus dans les tests.

### Parcours écran

| Script | Résultat |
|---|---|
| `test-filtres-commandes-2412.js` | Tenté, bloqué avant Node, expiration du délai avec code 124 |
| `test-filtres-perimes-tp-bons-2412.js` | Non lancé, même verrou inaccessible |
| `test-filtres-caisse-2412.js` | Non lancé, verrou inaccessible et chemin PDF interdit |
| `test-filtres-ventes-depot-devis-2412.js` | Non lancé, même verrou inaccessible |
| `test-filtres-articles-2412.js` | Non lancé, même verrou inaccessible |
| `test-facture-recherche-2412.js` | Non lancé, même verrou inaccessible |

Le bac à sable refuse explicitement la création de `D:\projet\p3\verrou-tests-ecran-domain9`. J’ai vérifié ce refus lorsque les verrous étaient libres. Je n’ai pas contourné le mécanisme de verrouillage.

Le lanceur fourni définit également `E2E_DOSSIER_EDITIONS` dans `domain1`. Le scénario de caisse pourrait y lire puis supprimer un fichier, ce qui contredit les consignes de la contre-vérification.

**Bilan écran personnel : 0 parcours exécuté sur 6.** Je ne reprends pas les résultats annoncés dans la notice comme résultats de mon propre rejeu.

### Contrôles complémentaires

- Syntaxe JavaScript des neuf fichiers modifiés ou ajoutés validée.
- `git diff --check` sans anomalie.
- Contrôle SQL des seize combinaisons des bons réussi.
- Contrôles SQL de caisse, réserve, BL et périodes effectués.
- Exécution isolée des fonctions JavaScript de génération de facture, suggestion et montant dépôt effectuée.

## 7. Conclusion

Je retiens quatre priorités avant validation définitive.

1. **Sécuriser la facturation**, notamment `SELECTED`, les exclusions persistantes et la synchronisation avec la dernière liste chargée.
2. **Limiter les nettoyages des tests à leurs propres données**, particulièrement pour les suggestions et les factures.
3. **Corriger ou arbitrer les écarts historiques** concernant les noms des bons, les sept jours de gestion de caisse et les recherches de codes en réserve.
4. **Vérifier les véritables montants affichés et les éditions**, puis rejouer les six parcours sous verrou dans un environnement autorisé.

Le commit corrige effectivement plusieurs pertes de filtres et d’agrégation. Les contrôles réalisés ne permettent toutefois pas de certifier les dix-sept corrections dans leur totalité.

**État final du dépôt** — branche `PRES-/audit-filtres-jsp-rest-2412`, commit `e8babea2d`, arbre de travail propre. Aucun fichier du dépôt modifié, aucun déploiement, aucune écriture dans `target`, aucune modification en base, aucun accès aux domaines interdits ni au répertoire de configuration interdit.

# Deuxième relecture (corrections faites après la première)

- **Critique — `test-facture-recherche-2412.js:77`** : le nouveau nettoyage de secours peut supprimer une facture créée simultanément par un autre poste pour le même organisme et la même période.
- **Moyenne — `test-facture-recherche-2412.js:97`** : `!envoye || …` valide le test même si le clic ne déclenche aucune demande à cause d’une erreur JavaScript.
- **Moyenne — `test-filtres-caisse-2412.js:49`** : `barre.some(...)` valide le test si un autre montant de la barre correspond au montant attendu, même lorsque le total contrôlé est faux.

Aucun autre défaut introduit démontrable sur le seul diff. Le risque de multiplication des ventes dans `montantDepot` reste indéterminable sans le corps de `buildWhereClose`.