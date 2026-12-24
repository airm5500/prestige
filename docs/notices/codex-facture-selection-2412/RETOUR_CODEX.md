# Contre-vérification du 24/12 — Créer une facture

**Verdict : les quatre scripts passent, mais je ne validerais pas encore la garantie « uniquement ce qui est coché et affiché ».**

Les corrections principales fonctionnent sur les parcours testés. Il reste notamment un risque de facturation d’une sélection devenue invisible après rechargement, un écart entre les critères de facturation des bons et un problème sur les groupes sans identifiant explicite.

J’ai distingué les anomalies constatées dans le code des scénarios effectivement reproduits pendant cette contre-vérification.

## 1. Résultats des exécutions

Exécution directe en PowerShell, dans l’ordre demandé, avec les sept variables d’environnement indiquées, sur `domain9` et `capitale`.

| Script | Résultat | Code de sortie |
|---|---:|---:|
| `test-facture-selection-2412.js` | 57/57 | 0 |
| `test-facture-recherche-2412.js` | 20/20 | 0 |
| `test-creer-facture-boutons-1911.js` | 16/16 | 0 |
| `test-creer-facture-disposition.js` | 7/7 | 0 |
| **Total** | **100/100** | **0** |

Les bilans de nettoyage intégrés aux scripts sont passés. Leur portée est toutefois limitée, comme détaillé plus bas.

Aucun fichier du dépôt modifié par mes soins, aucun déploiement, aucun recours à `avec-verrou.sh`. Je n’ai pas ouvert le répertoire de configuration interdit. L’état Git final présente les mêmes fichiers modifiés et non suivis qu’au départ.

## 2. Synthèse des anomalies

| Réf. | Gravité | Origine | Constat |
|---|---|---|---|
| F1 | **Critique** | Préexistant, insuffisamment corrigé | Une sélection manuelle invisible peut encore être facturée |
| F2 | **Haute** | Préexistant, exposé par le changement | Critères différents pour les bons selon le mode |
| F3 | **Haute** | Préexistant | Un membre désactivé peut être affiché puis ignoré |
| F4 | **Haute** | Introduit pour la recherche | Groupe d’identifiant zéro traité comme un groupe précis |
| F5 | **Haute** | Préexistant | Sélection manuelle de groupe insuffisamment contrôlée |
| F6 | **Moyenne** | Préexistant | Restauration des coches par correspondance partielle |
| F7 | **Moyenne** | Préexistant | Pagination sans ordre garanti et filtres relus |
| F8 | **Moyenne** | Préexistant | Première liste sans dates et filtres de secours |
| F9 | **Moyenne** | Préexistant | Numérotation groupée différente selon le chemin |
| F10 | **Moyenne** | Préexistant et nouveau coût serveur | Volumes importants et taille des demandes |
| F11 | **Haute si encore utilisées** | Préexistant | Anciennes JSP non corrigées |
| T1 | **Haute** | Nouveau dispositif de test | Nettoyage insuffisamment isolé |
| T2 | **Moyenne** | Nouveau dispositif de test | Bilan agrégé et couverture incomplète |

Les gravités correspondent aux conséquences possibles. Les scénarios supplémentaires proposés ci-dessous sont issus de la relecture et n’ont pas été exécutés.

---

## 3. Relecture fonctionnelle

### F1 — Une sélection devenue invisible peut encore être facturée

**Gravité critique — préexistant, non couvert par le correctif.**

Fichiers principaux :

- [add.js:85-103](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L85)
- [add.js:489-499](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L489)
- [add.js:1115-1137](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1115)
- [add.js:1228-1245](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1228)
- [add.js:1315-1337](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1315)
- [FactureTiersPayantRessource.java:741-746](src/main/java/rest/FactureTiersPayantRessource.java#L741)
- [GroupeTierspayantController.java:1322-1343](src/main/java/bll/configManagement/GroupeTierspayantController.java#L1322)

`viderSelectionFacture()` remet correctement les tableaux à zéro au changement de mode. Mais une nouvelle recherche, une nouvelle période effectivement rechargée ou un changement d’organisme dans la sélection par bons ne réinitialisent pas systématiquement `listProductSelected`.

Le contrôle avant génération accepte également une sélection mémorisée lorsque la grille ne contient aucune coche.

Côté serveur, la sélection explicite massive parcourt directement les identifiants transmis. Pour les bons, `getGroupeSelectedBons()` retrouve chaque bon par son identifiant, puis applique `bonFacturable()`. Il ne vérifie ni son appartenance à la période demandée, ni son organisme, ni sa correspondance avec la recherche affichée.

**Scénario qui devrait échouer**

1. Afficher les bons d’un premier organisme.
2. Cocher un bon.
3. Choisir un deuxième organisme et attendre le rechargement.
4. Cocher un bon du deuxième organisme.
5. Générer.
6. Vérifier que seul le bon du deuxième organisme apparaît dans les détails créés.

Même scénario en sélection massive, avec une recherche qui fait disparaître la première ligne cochée.

**Correction recommandée.** Conserver les sélections entre pages d’une même recherche, les invalider lorsque le périmètre change et vérifier côté serveur l’intersection entre les identifiants reçus et les éléments admissibles de la liste.

C’est le point que je traiterais en premier.

### F2 — Les critères des bons changent selon le parcours

**Gravité haute — divergence préexistante, désormais sollicitée par le nouveau chemin de recherche.**

Références dans [GroupeTierspayantController.java](src/main/java/bll/configManagement/GroupeTierspayantController.java) :

- `getGroupeBons()` — lignes 615-628.
- `getGroupeBonsInterval()` — lignes 1259-1279.
- `bonFacturable()` — lignes 1312-1319.
- `findAllBons()` — lignes 1384-1397.
- `getGoupBons()` — lignes 1565-1584.
- Génération — lignes 1479, 1711, 1780 et 1847-1858.

Nouveau chemin dans [GroupeTierspayantRessource.java:778-788](src/main/java/rest/GroupeTierspayantRessource.java#L778).

| Critère | `findAllBons` | `getGoupBons` / `getGroupeBons` | `bonFacturable` | Massive |
|---|---|---|---|---|
| Vente clôturée | Oui | Oui | Oui | Oui |
| Ligne clôturée | Non | Non | Oui | Oui |
| Ligne impayée | Oui | Oui | Oui | Oui |
| Vente non annulée | Oui | Oui | Oui, accepte aussi `null` | Oui |
| Montant vente positif | Oui | Oui | Oui | Oui |
| Montant ligne positif | Oui | Oui | Non | Non |
| Vente sans bon exclue | Non | Non | Non | Oui |
| Période contrôlée | Oui | Oui | Non | Oui |
| Organisme contrôlé | Si fourni | Si fourni | Non | Oui selon le chemin |

Avec une recherche, le nouveau code transforme « Tous » en sélection explicite de bons. Les bons résultant de `findAllBons()` passent alors par `bonFacturable()`.

Une ligne impayée dont la vente est clôturée mais dont la ligne ne l’est pas peut donc être affichée, puis éliminée lors de cette deuxième vérification.

Inversement, une sélection explicite ancienne peut conserver une ligne dont le montant est devenu nul.

J’ai effectué une vérification agrégée en lecture seule sur `capitale`, sans afficher d’identifiant ni de nom.

Sur le périmètre général des bons impayés, vente clôturée non annulée et montants positifs :

- **0** ligne dont le statut de ligne diffère du statut clôturé ;
- **1** ligne associée à une vente marquée sans bon ;
- **1** ligne associée à un membre de groupe dont le statut diffère de `enable`.

La première divergence n’est donc pas illustrée par les données actuelles de cette copie. Les deux autres existent effectivement dans les données.

**Tests qui devraient échouer**

- Une ligne impayée non clôturée, affichée par `findAllBons()`, puis « Tous » avec recherche.
- Un bon coché dont le montant de ligne passe à zéro avant génération.
- Une même période comparée entre sélection massive et sélection par bons avec une vente marquée sans bon.

Le dernier cas nécessite de confirmer la règle métier attendue.

### F3 — Groupe affichant un membre désactivé

**Gravité haute — préexistant.**

- [GroupeTierspayantController.java:1558-1584](src/main/java/bll/configManagement/GroupeTierspayantController.java#L1558)
- [GroupeTierspayantController.java:369-377](src/main/java/bll/configManagement/GroupeTierspayantController.java#L369)
- [GroupeTierspayantController.java:1683-1695](src/main/java/bll/configManagement/GroupeTierspayantController.java#L1683)
- [GroupeTierspayantRessource.java:660-672](src/main/java/rest/GroupeTierspayantRessource.java#L660)

`getGoupBons()` ne limite pas la liste aux membres actifs.

Les deux méthodes qui recherchent les membres pour les modes « Tous » et « Tous sauf » imposent en revanche `strSTATUT = 'enable'`.

La nouvelle intersection ne résout pas cette différence puisque son ensemble de départ contient déjà uniquement les membres actifs.

**Test qui devrait échouer.** Afficher un groupe contenant un membre désactivé possédant un bon admissible, cocher « Tous », puis comparer exactement les membres affichés et les membres facturés.

Le jeu de données agrégé de `capitale` indique que cette situation mérite un test ciblé.

### F4 — Recherche de groupe avec identifiant zéro

**Gravité haute — introduit dans le nouveau traitement de recherche.**

- [GroupeTierspayantRessource.java:597-617](src/main/java/rest/GroupeTierspayantRessource.java#L597)
- [GroupeTierspayantRessource.java:636-674](src/main/java/rest/GroupeTierspayantRessource.java#L636)
- [GroupeTierspayantController.java:763-790](src/main/java/bll/configManagement/GroupeTierspayantController.java#L763)
- [GroupeTierspayantController.java:1672-1685](src/main/java/bll/configManagement/GroupeTierspayantController.java#L1672)

La valeur par défaut de l’identifiant de groupe est `0`.

Pour la liste, `idGroup > 0` conditionne le filtre. Zéro signifie donc une recherche couvrant plusieurs groupes.

Le mode 0 historique sait également regrouper les membres par groupe.

Avec une recherche non vide, le nouveau code impose le mode 1 et appelle la surcharge qui cherche un groupe déterminé, y compris lorsque l’identifiant vaut zéro.

Cette surcharge ne conserve pas la sémantique multigroupe.

**Test qui devrait échouer.** Demander la liste avec `lg_GROUPE_ID=0`, une recherche donnant des correspondances, puis générer avec « Tous ». Vérifier que les correspondances sont facturées dans leurs groupes respectifs.

Je n’ai pas établi que ce parcours soit accessible systématiquement par l’interface actuelle. L’incohérence du contrat REST est présente.

### F5 — Sélection manuelle de groupe insuffisamment contrôlée

**Gravité haute — préexistant.**

- [GroupeTierspayantController.java:800-802](src/main/java/bll/configManagement/GroupeTierspayantController.java#L800)
- [GroupeTierspayantController.java:1105-1119](src/main/java/bll/configManagement/GroupeTierspayantController.java#L1105)
- [GroupeTierspayantController.java:5077-5101](src/main/java/bll/configManagement/GroupeTierspayantController.java#L5077)

Le mode 2 charge les membres par identifiant, puis les regroupe selon leur groupe réel.

Il ne vérifie pas que chacun appartient encore au groupe affiché, correspond à la recherche et possède le statut attendu.

Le nouveau code de filtrage REST exclut explicitement le mode 2 de son traitement.

**Test qui devrait échouer.** Cocher un membre, relancer une recherche qui le masque, cocher un deuxième membre et générer. Comparer les factures aux seules coches du nouveau périmètre.

Il faut également tester le changement d’appartenance d’un membre entre l’affichage et la génération.

### F6 — Restauration des coches par préfixe

**Gravité moyenne — préexistant.**

- [add.js:1124](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1124)
- [add.js:1177](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1177)
- [add.js:1237](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1237)
- [ext-all-debug.js:74160-74179](src/main/webapp/general/ext/ext-all-debug.js#L74160)
- [ext-all-debug.js:23636-23649](src/main/webapp/general/ext/ext-all-debug.js#L23636)

Les trois restaurations utilisent `findRecord()` sans demander une correspondance exacte.

Dans la version ExtJS embarquée, cela construit une recherche par préfixe, insensible à la casse par défaut.

Si un identifiant est le préfixe d’un autre, une coche peut être restaurée sur la mauvaise ligne alors que le tableau envoyé conserve l’identifiant initial.

**Test qui devrait échouer.** Deux identifiants synthétiques `12` et `123`, avec `123` placé en premier. Cocher `12`, recharger et comparer les cases visibles aux identifiants transmis.

La probabilité dépend du format réel des identifiants. `findExact()` éliminerait cette ambiguïté.

### F7 — Pagination et changement de périmètre

**Gravité moyenne — préexistant.**

- [add.js:262-264](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L262)
- [add.js:900-912](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L900)
- [add.js:1059-1079](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1059)
- [GroupeTierspayantController.java:1397-1409](src/main/java/bll/configManagement/GroupeTierspayantController.java#L1397)
- [GroupeTierspayantController.java:1580-1594](src/main/java/bll/configManagement/GroupeTierspayantController.java#L1580)
- [factureManagement.java:779-788](src/main/java/bll/facture/factureManagement.java#L779)

Deux problèmes distincts subsistent.

**Filtres relus.** La pagination des groupes et des bons reprend les valeurs courantes des champs. La sélection massive reprend également la recherche courante.

Une modification de champ suivie d’un changement de page déclenche donc une nouvelle recherche, tout en conservant potentiellement les sélections précédentes.

**Ordre des résultats.** Les requêtes de liste des bons et des groupes ne définissent pas d’ordre stable avant application de la pagination. Une succession de pages ne garantit donc pas rigoureusement l’absence de doublons ou d’omissions.

**Tests manquants**

- Sélectionner sur les pages 1 et 2, revenir en page 1 puis générer.
- Modifier la période sans rechercher, passer en page 2 et vérifier la cohérence des coches.
- Comparer l’union des identifiants de toutes les pages au résultat complet de la même recherche.

### F8 — Chargement initial sans dates

**Gravité moyenne — préexistant, protection incomplète.**

- [add.js:6](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L6)
- [add.js:1283-1289](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1283)
- [add.js:1567-1574](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1567)
- [FactureTiersPayantRessource.java:590-593](src/main/java/rest/FactureTiersPayantRessource.java#L590)

Le premier chargement utilise une URL sans dates explicites.

Le serveur initialise alors le début à la date courante suivie de `23:59`, et la fin à l’heure courante.

La génération utilise les valeurs des champs lorsque `filtresAffiches` ne contient pas les dates.

En pratique, la première assiette risque surtout d’être vide. Mais la protection consistant à conserver les filtres réellement affichés n’est pas complète sur ce chemin.

**Test qui devrait échouer.** Ouvrir la fenêtre avec des données du jour, sans cliquer sur « Rechercher », et comparer les bornes de la première liste à celles de la génération.

---

## 4. Numéro de facture groupée

**Gravité moyenne — différence préexistante entre les modes.**

Références :

- [GroupeTierspayantController.java:771-779](src/main/java/bll/configManagement/GroupeTierspayantController.java#L771)
- [GroupeTierspayantController.java:2305-2317](src/main/java/bll/configManagement/GroupeTierspayantController.java#L2305)
- [GroupeTierspayantController.java:2444-2448](src/main/java/bll/configManagement/GroupeTierspayantController.java#L2444)
- [GroupeTierspayantController.java:5091-5100](src/main/java/bll/configManagement/GroupeTierspayantController.java#L5091)
- [GroupeTierspayantController.java:5224](src/main/java/bll/configManagement/GroupeTierspayantController.java#L5224)

| Chemin | Code de regroupement |
|---|---|
| Mode 0, tous | Compteur brut |
| Mode 1, exclusions | Compteur brut |
| Mode 2, sélection explicite | Préfixe annuel si paramétrage actif |
| Nouveau « Tous » avec recherche | Mode 1, compteur brut |

**Je ne constate pas de changement de format introduit par le passage du mode 0 au mode 1 dans ce diff.** Les deux chemins utilisent le compteur brut.

En revanche, la différence historique avec le mode 2 demeure.

La vérification en lecture seule de `capitale` n’a trouvé aucun paramètre `KEY_CODE_NUMERARTION_FACTURE` actif à `1`. Les tests rejoués ne peuvent donc pas démontrer la cohérence de la numérotation annuelle.

Autre point : en mode 1, le compteur est incrémenté avant de vérifier que la collection produit effectivement une facture. Une recherche ne conservant finalement aucun membre peut consommer un numéro.

**Tests manquants**

- Même groupe et mêmes membres facturés par les modes 0, 1 et 2 avec numérotation annuelle activée.
- Recherche suivie de l’exclusion de tous les résultats, puis contrôle du compteur.
- Vérification du code de regroupement retourné et enregistré, en plus de l’identifiant du groupe.

Le test actuel vérifie le rattachement au groupe à la ligne 133, sans vérifier ce numéro.

## 5. Bornes de dates et autres appelants

### Minuit et fin de journée

**Correction validée sur le parcours testé.**

- [factureManagement.java:823](src/main/java/bll/facture/factureManagement.java#L823) — passage de `>` à `>=`.
- [FactureTiersPayantRessource.java:592](src/main/java/rest/FactureTiersPayantRessource.java#L592) — fin de liste à `23:59:59`.
- [FactureTiersPayantRessource.java:704](src/main/java/rest/FactureTiersPayantRessource.java#L704) — même borne pour la génération.
- [test-facture-selection-2412.js:81-91](src/test/e2e/facturation/test-facture-selection-2412.js#L81).

Le test modifie réellement deux dates dans la copie, à `00:00:00` et `23:59:30`, compare les résultats puis restaure les dates.

La colonne de `capitale` est de type `datetime` sans précision fractionnaire déclarée. La borne `23:59:59` convient à cette copie.

Je compléterais néanmoins par `23:59:59` exactement et `00:00:00` du lendemain.

### Autres appelants de `getListVenteTiersPayantBIS`

Le changement métier s’applique également à :

- [factureManagement.java:840-848](src/main/java/bll/facture/factureManagement.java#L840), `createFactureTiersPayantBIS()` ;
- [FactureTiersPayantRessource.java:833-836](src/main/java/rest/FactureTiersPayantRessource.java#L833) ;
- [ws_transaction.jsp:102-182](src/main/webapp/webservices/sm_user/facturation/ws_transaction.jsp#L102).

Je n’ai trouvé aucun autre appel de `createFactureTiersPayantBIS()` dans les sources recherchées.

Le passage à une borne inclusive impacte donc aussi la JSP historique. Je n’ai pas identifié de consommateur reposant explicitement sur l’exclusion de minuit.

La modification de l’assiette REST concerne aussi des références dans les écrans de règlement, notamment [factureregle/action/add.js:694-703](src/main/webapp/general/app/view/sm_user/factureregle/action/add.js#L694). Les quatre scripts ne couvrent pas ces parcours.

### F11 — Anciennes JSP

**Gravité haute si ces routes sont encore utilisées — préexistant.**

- [ws_data_detail_tiers_payant.jsp:70-97](src/main/webapp/webservices/sm_user/facturation/ws_data_detail_tiers_payant.jsp#L70) conserve une fin à `23:59`.
- [ws_transaction.jsp:58](src/main/webapp/webservices/sm_user/facturation/ws_transaction.jsp#L58) génère jusqu’à `23:59:59`.
- [ws_transaction.jsp:133-160](src/main/webapp/webservices/sm_user/facturation/ws_transaction.jsp#L133) conserve l’ancienne logique `SELECTED` avec exclusions.
- [ws_selectedBons.jsp:63](src/main/webapp/webservices/configmanagement/groupe/ws_selectedBons.jsp#L63) appelle directement la génération.
- [ws_facturation.jsp:66](src/main/webapp/webservices/configmanagement/groupe/ws_facturation.jsp#L66) fait de même pour les groupes.

Les nouveaux traitements de recherche sont placés dans les ressources REST. Les JSP contournent cette logique.

Il existe encore des références à la route historique de transaction, notamment dans [BuyDiffere.js:761](src/main/webapp/general/app/view/sm_user/diffclient/action/BuyDiffere.js#L761). Leur présence ne démontre pas que les modes défectueux sont toujours accessibles depuis ces écrans.

**Test qui devrait échouer.** Rejouer directement sur les anciennes routes les scénarios « Tous décoché puis sélection explicite », recherche par bons et bon à `23:59:30`.

Ces JSP n’ont pas été rejouées.

---

## 6. `afterRequest` du proxy ExtJS

J’ai vérifié le code ExtJS livré dans le dépôt.

### Ordre réel des opérations

- [ext-all-debug.js:71468-71489](src/main/webapp/general/ext/ext-all-debug.js#L71468) construit une demande avec ses propres paramètres.
- [ext-all-debug.js:71505-71544](src/main/webapp/general/ext/ext-all-debug.js#L71505) traite la réponse.
- [ext-all-debug.js:73372-73404](src/main/webapp/general/ext/ext-all-debug.js#L73372) met à jour le store et déclenche `load`.
- [add.js:59-65](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L59) mémorise les filtres.

L’ordre est le suivant :

1. Lecture de la réponse.
2. Détermination du succès de l’opération.
3. Exécution du callback du store.
4. Chargement des enregistrements et événements `load`.
5. Exécution de `afterRequest`.

| Situation | `afterRequest` appelé ? | Conséquence |
|---|---|---|
| Réponse réussie | Oui | Les filtres sont mémorisés |
| Échec HTTP normal | Oui | Les anciens filtres restent |
| Réponse métier avec `success:false` | Oui | `wasSuccessful()` empêche le remplacement |
| Pagination ordinaire | Oui | Les paramètres de la page sont mémorisés |
| Chargement annulé avant émission | Non | Aucune nouvelle réponse à mémoriser |
| Exception non interceptée dans le traitement ou un écouteur | Pas garanti | Les filtres peuvent rester anciens |
| Deux chargements simultanés | Oui, pour chaque réponse normalement traitée | La dernière réponse traitée l’emporte |

### Deux chargements en vol

**Le nouveau mécanisme améliore ce cas.** Il utilise les paramètres de la demande concernée, au lieu de relire les derniers `extraParams` du proxy partagé.

Si A est lancée, puis B, puis B termine avant A :

- B remplit la grille et mémorise les filtres B ;
- A remplit ensuite la grille et mémorise les filtres A.

En fonctionnement normal, les filtres restent cohérents avec les données présentes dans le store. En revanche, l’ancienne recherche A peut remplacer la recherche B pourtant demandée en dernier.

Il n’y a pas de protection contre les réponses obsolètes.

### Échec et exception

La distinction importante est que `afterRequest` n’est pas placé dans un `finally`.

Une exception dans le traitement de la réponse ou dans un écouteur `load` peut interrompre l’exécution avant la mémorisation des filtres. La grille peut alors avoir été remplacée avec conservation des filtres précédents.

**Gravité moyenne — fragilité du nouveau mécanisme.**

Le test [test-facture-recherche-2412.js:91-101](src/test/e2e/facturation/test-facture-recherche-2412.js#L91) valide bien la génération pendant qu’une réponse est retenue. Il ne couvre pas deux réponses terminant dans l’ordre inverse.

**Tests complémentaires indispensables**

- Réponse HTTP 500 après une liste valide.
- Réponse HTTP 200 avec échec métier.
- Deux recherches A puis B, réponses B puis A.
- Page suivante avec modification préalable d’un filtre.
- Exception volontaire dans un écouteur `load`, en vérifiant que la génération est bloquée en cas d’état incohérent.

---

## 7. Limite de taille d’une demande

**Gravité moyenne — risque de volumétrie préexistant, avec un nouveau coût côté serveur.**

Références :

- [add.js:1371-1379](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1371)
- [add.js:1452-1460](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1452)
- [add.js:1606-1615](src/main/webapp/general/app/view/sm_user/editfacture/action/add.js#L1606)
- [GroupeTierspayantRessource.java:660-672](src/main/java/rest/GroupeTierspayantRessource.java#L660)
- [GroupeTierspayantRessource.java:778-786](src/main/java/rest/GroupeTierspayantRessource.java#L778)
- [GroupeTierspayantController.java:1686-1695](src/main/java/bll/configManagement/GroupeTierspayantController.java#L1686).

### Taille HTTP

Le nouveau « Tous avec recherche » ne transmet pas tous les identifiants trouvés au navigateur puis au serveur. La liste complète est reconstruite côté serveur.

C’est favorable à la taille de la demande.

En revanche, les sélections et exclusions manuelles sont toujours sérialisées dans les paramètres de formulaire. Je n’ai trouvé ni plafond explicite dans ces ressources, ni surcharge explicite de limite POST/formulaire dans la configuration de `domain9` consultée.

**Je ne peux donc pas certifier une limite effective en octets.** L’absence de surcharge explicite ne signifie pas que le serveur accepte une taille illimitée.

### Coût serveur

Pour une recherche de bons, le serveur :

1. Charge toutes les correspondances.
2. Construit une collection d’identifiants.
3. Convertit cette collection en tableau JSON.
4. Recharge les bons individuellement dans `getGroupeSelectedBons()`.

Pour les groupes, il construit une exclusion pour chaque membre non retenu, puis ajoute successivement des prédicats `notEqual`.

Cela peut devenir coûteux pour de grands ensembles.

**Tests manquants.** Mesurer séparément les demandes de 1 000, 5 000 et 10 000 identifiants, les recherches larges, le temps serveur et la taille encodée, avec vérification qu’un refus ne crée aucune facture partielle.

Je n’ai pas réalisé d’essai de charge pendant cette session.

---

## 8. Les tests prouvent-ils ce qu’ils annoncent ?

### Parcours réel

**Oui, pour une partie importante des contrôles.**

[creer-facture-2412-commun.js:25-53](src/test/e2e/facturation/creer-facture-2412-commun.js#L25) :

- ouvre le véritable composant de gestion des factures ;
- clique sur « Créer » ;
- utilise les champs du formulaire ;
- clique sur les cases dans le DOM ;
- contrôle les classes visuelles des cases ;
- clique sur le véritable bouton de génération ;
- attend la réponse REST.

Les vérifications en base portent ensuite sur les factures et leurs détails.

Une nuance concerne l’ouverture de l’écran de gestion, effectuée par appel au contrôleur ExtJS à la ligne 28. Le clic de navigation depuis le menu principal n’est donc pas couvert.

### Facturation réelle ou interception

| Scénarios | Niveau de preuve |
|---|---|
| Sélection massive 1, 2 et 3 | Génération réelle et vérification en base |
| Bornes horaires 5 | Génération réelle et vérification en base |
| Bons 6, 6b et 8 | Génération réelle et vérification des détails |
| Groupes 7 et 8b | Génération réelle et vérification en base |
| Période/type 4 à 4d | Demande interceptée |
| Aller-retour et sélection 9, 9b, 9c | Demande interceptée |
| Recherche massive et tous, cas principaux | Génération réelle |
| Recherche modifiée ou réponse retenue | Demande interceptée |
| Boutons et disposition | Interface et présentation |

La distinction est visible dans [test-facture-selection-2412.js:142-177](src/test/e2e/facturation/test-facture-selection-2412.js#L142).

À partir de la ligne 144, Playwright renvoie lui-même une réponse simulée. Ces assertions démontrent le contenu envoyé par l’écran. Elles ne démontrent pas le résultat de la génération serveur.

Le cas 9 accepte même l’absence de demande via `!e`, ce qui convient à un contrôle de non-sur-facturation mais ne garantit pas qu’une sélection valide reste facturable.

### T1 — Nettoyage insuffisamment isolé

**Gravité haute pour la sécurité des données de test — nouvel auxiliaire.**

- [creer-facture-2412-commun.js:11-22](src/test/e2e/facturation/creer-facture-2412-commun.js#L11)
- [creer-facture-2412-commun.js:57](src/test/e2e/facturation/creer-facture-2412-commun.js#L57)
- [test-facture-recherche-2412.js:25-26](src/test/e2e/facturation/test-facture-recherche-2412.js#L25)
- [test-facture-recherche-2412.js:111](src/test/e2e/facturation/test-facture-recherche-2412.js#L111).

Le premier script identifie les nouvelles factures en fonction :

- de leur absence de l’ensemble initial ;
- de leur date de création ;
- de leur date de début appartenant aux jours d’essai.

Cela ne constitue pas une preuve de propriété par le test.

Une facture concurrente créée sur une journée utilisée par le test pourrait être supprimée par `retirer()`.

L’autre script ajoute un contrôle d’organisme. Il reste possible qu’une facture concurrente corresponde aux mêmes critères.

`remettreEncours()` présente un problème analogue. Il prend une photographie de comptes correspondant à une période récente de 200 jours, puis restaure les comptes dont les valeurs ont changé. Il ne restreint pas cette restauration aux comptes effectivement affectés par les factures du test.

Enfin, la restauration du compteur vérifie qu’aucune facture supplémentaire ne reste, mais ne prouve pas que chaque mouvement du compteur provient de la session.

**Test qui devrait échouer.** Sur une copie dédiée, créer une donnée témoin indépendante pendant le parcours, sur la même journée, et vérifier après nettoyage qu’elle est encore présente avec ses valeurs intactes.

Je n’ai volontairement pas introduit de donnée concurrente pendant le rejeu demandé.

Le verrou fourni réduit le risque pendant cette exécution. Il ne transforme pas ces critères en mécanisme d’identification exclusive.

### T2 — Le bilan est utile mais ne prouve pas une restauration intégrale

**Gravité moyenne.**

[creer-facture-2412-commun.js:9](src/test/e2e/facturation/creer-facture-2412-commun.js#L9) calcule notamment :

- le nombre et la somme des factures ;
- le nombre de détails ;
- le nombre de rattachements aux groupes ;
- les nombres et sommes des restes par statut ;
- les sommes des encours et des indicateurs d’utilisation des comptes.

Ce bilan détecte beaucoup de dérives. Il peut néanmoins laisser passer :

- deux modifications opposées d’encours ;
- une permutation de statuts entre deux bons ;
- un remplacement de détail conservant le même nombre de lignes ;
- une modification des dates sans variation des agrégats ;
- une modification du compteur, absent de cette empreinte ;
- des écritures annexes, notamment les journaux métier.

Les deux dates temporaires sont restaurées explicitement, y compris dans le nettoyage final à [test-facture-selection-2412.js:179](src/test/e2e/facturation/test-facture-selection-2412.js#L179). C’est un bon point. Il manque une assertion indépendante confirmant leur valeur après restauration.

**Test qui devrait échouer.** Modifier deux encours en sens opposés ou permuter deux statuts à somme constante, puis vérifier que le bilan détecte la modification. L’empreinte actuelle peut rester identique.

### Tests Java

[SelectionFactureCoherenceTest.java:39-69](src/test/java/util/SelectionFactureCoherenceTest.java#L39) vérifie utilement :

- la suppression des doublons ;
- la conservation de l’ordre des coches ;
- l’application des exclusions ;
- la reconstruction de l’ensemble attendu.

Ces tests couvrent les opérations ensemblistes de [SelectionFacture.java](src/main/java/util/SelectionFacture.java). Ils ne démontrent pas la cohérence des requêtes JPA, la numérotation, les chargements concurrents ou le nettoyage.

Je les ai relus, sans lancer de compilation ni de suite Maven.

## 9. Conclusion et priorité

Les corrections suivantes sont convaincantes sur les parcours effectivement rejoués :

- abandon des exclusions résiduelles après décochage de « Tous » ;
- utilisation des identifiants explicitement sélectionnés en mode `SELECTED` ;
- suppression des doublons dans cette sélection ;
- respect de la recherche pour les bons et pour un groupe explicitement choisi ;
- inclusion de minuit et de la dernière minute de la journée ;
- suppression de l’erreur JavaScript à la première coche massive ;
- remise à zéro lors des changements de mode testés ;
- absence de régression détectée sur les boutons et la disposition.

Avant validation définitive, je traiterais dans cet ordre :

1. **Empêcher la facturation d’identifiants devenus invisibles après une nouvelle recherche ou un changement d’organisme.**
2. Harmoniser les critères de `findAllBons`, `getGoupBons`, `bonFacturable` et de génération.
3. Corriger le traitement du groupe zéro et vérifier la numérotation annuelle.
4. Ajouter les tests de pagination, d’échec et de réponses inversées.
5. Isoler strictement le nettoyage et renforcer le bilan ligne par ligne.
6. Décider explicitement du maintien ou du retrait des anciennes JSP.

**Bilan final : 100 contrôles sur 100 réussis, avec des réserves fonctionnelles importantes.** Le correctif résout les incidents ciblés, mais les tests actuels ne suffisent pas à garantir qu’aucune ligne extérieure à la sélection affichée ne puisse encore être facturée.

---

# Deuxième passe

**F1 — Grave, préexistant, réponse de la notice fausse.**  
`add.js:1135,1188,1391,1627` ; `FactureTiersPayantRessource.java:745` ; `GroupeTierspayantController.java:801`.

- Sélection massive → Rechercher → cocher A → rechercher le nom de B avec Entrée → cocher B → Générer facture.
- Par groupes → choisir un groupe → cocher A → rechercher le nom de B avec Entrée → cocher B → Générer facture.

Reproduit sur domain9 dans les deux modes : **1 case visible cochée, 2 organismes envoyés**. Le serveur traite aussi A. La réponse « la case reste visible ou rien n'est facturé » est fausse.

**F2 — Grave, introduit par la correction F1.**  
`add.js:275-283`.

- Sélection massive → Rechercher.
- Par Sélection de bons → Rechercher → changer de période → Rechercher.
- Avant la réponse, revenir en Sélection massive → cocher A.
- Attendre la réponse des bons → cocher B → Générer facture.

Reproduit en retardant la réponse des bons : **2 cases visibles cochées, 1 organisme envoyé**. La réponse de la grille désormais masquée efface la sélection commune sans décocher A à l'écran.

**F3 — Grave, préexistant, date de fin vide.**  
`GroupeTierspayantRessource.java:608-611,648-650,708-711,766-768`.

- Par Sélection de bons → saisir une date de début ancienne → effacer « Au » → Rechercher → Tous → Générer facture.
- Même défaut par groupes.

La liste prend aujourd'hui comme fin, la génération prend la date de début. Reproduit par bons avec 2 596 résultats affichés et une date de fin vide envoyée.

**Test demandé — 62/62 OK**, code retour 0, aucune erreur JavaScript, bilan final identique. Cas 10, 10b et 10c réussis. Les vérifications complémentaires ont intercepté les demandes de génération sans créer de facture. Aucun fichier modifié.

---

# Troisième passe

**Un défaut introduit, reproduit sur domain9 — gravité faible.**

`src/main/webapp/general/app/view/sm_user/editfacture/action/add.js:277`

1. Factures → Créer → Par Sélection de bons.
2. Cliquer sur « Rechercher ».
3. Cliquer sur « Retour » avant la première réponse des bons.

À réception, la fenêtre est détruite et `Ext.getCmp('detailfacturevente')` vaut `undefined`. Erreur JavaScript constatée en retardant la réponse réseau : `Cannot read properties of undefined (reading 'getLayout')`.

**Test demandé — 66/66 OK**, code retour 0. Bilan des données identique après nettoyage. Le scénario de fermeture ci-dessus échoue dans un contrôle complémentaire.

Aucun fichier modifié.


---

# Quatrième passe (réponses tardives)

### Défaut prouvé — gravité critique, introduit

**Cases visibles mais ignorées lors de la facturation.**

- Ouvrir « Créer une facture » et laisser « Filtrer par » vide.
- Avant la réponse du chargement initial, choisir une période comportant plusieurs organismes et cliquer sur « Rechercher ».
- Attendre les deux réponses, cocher une seule ligne puis cliquer sur « Générer facture ».

**Reproduit sur domain9** avec la première réponse retardée. Six lignes affichées, une cochée, demande envoyée en `OTHERS`, sans `recordsToSend`. Le serveur facturerait les six. Demande interceptée avant exécution.

Le nouveau filtrage (`add.js:67-71`) abandonne aussi le rappel initial qui masque les cases (`1314-1317`). Le traitement `OTHERS` préexistait (`1690-1705`, `FactureTiersPayantRessource.java:748-755`), mais le changement rend les cases durablement visibles dans ce scénario.

**Autres défauts introduits prouvés : aucun.** Masque, `isLoading()`, échec HTTP, pagination, changements de mode et autres utilisateurs des listes vérifiés.

### Tests rejoués

| Test | Résultat |
|---|---:|
| `test-facture-selection-2412.js` | 85/85 OK |
| `test-facture-recherche-2412.js` | 20/20 OK |

Cas 14 à 17c réussis. Le défaut ci-dessus échappe aux deux suites.

Aucun fichier modifié.

---

# Cinquième passe

**Deux défauts préexistants prouvés sur domain9. Aucun défaut introduit identifié.**

1. **Grave — `add.js:439-446`**  
   Créer → afficher une liste → Sélection massive → Par groupes, sans choisir de groupe → cocher une ligne → Générer facture.  
   Les cases restent visibles. La requête interceptée envoie `OTHERS`, sans `recordsToSend` : la sélection est ignorée.

2. **Grave — `add.js:776-784`**  
   Créer → Tous les tiers payant → flèche de la colonne Montant → Colonnes → cocher la dernière entrée sans libellé.  
   Les cases apparaissent hors sélection massive. Inversement, en sélection massive, décocher cette entrée fait disparaître les cases.

**Réponse écartée à tort :** aucun cas prouvé. La correction de `loadStore` tient pour les cas 18 et 18b.

**Tests rejoués successivement**
- `test-facture-selection-2412.js` — **88/88 OK**
- `test-facture-recherche-2412.js` — **20/20 OK**

Bilans de données identiques après nettoyage. Aucun fichier modifié.

---

# Sixième passe

**Relecture du diff : aucun défaut introduit et atteignable depuis l’écran identifié.**

Test E2E rejoué deux fois sur domain9 : **90/91**, échec aux deux passages.
- Cas 19 : réussi.
- Cas 19b : exception pendant le parcours du menu des colonnes. La correction reste donc non validée par ce test.
- Bilan après nettoyage : réussi.

Aucun fichier modifié.
