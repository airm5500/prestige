# Contre-vérification — Réserve, clôture et suggestions automatiques

**Branche** `PRES-/reserve-cloturer-2112`  
**Ancien code** `a6897d742`  
**Code examiné** `e28b73e74`  
**Référence fonctionnelle** `b85cf28fc:docs/notices/RAPPORT_PLAN_2026-12-20.md`, points 1 et 4.b.

Comparaison effectuée sur les 13 fichiers du diff, avec lecture des services, ressources REST, entités, migrations, écrans, rapports et tests associés.

**Verdict : corrections fonctionnelles pertinentes, mais intégration déconseillée en l’état.**

La clôture explicite répond au problème des deux suggestions de plaque dans le parcours normal. Le changement de créateur automatique est également correct dans son principe. Plusieurs défauts de concurrence, de cohérence et de sécurité des tests restent à corriger.

Vérification exclusivement statique, en lecture seule. Aucun test exécuté, aucune modification du dépôt, aucune connexion à la base. Les scénarios de concurrence ci-dessous résultent de la lecture du code et restent à reproduire expérimentalement.

## Synthèse des défauts

| N° | Gravité | Défaut | Origine |
|---|---|---|---|
| 1 | Élevée | Traitement possible de produits jamais vus par l’utilisateur | Introduit |
| 2 | Élevée | Finalisation d’un traitement susceptible d’écraser une clôture | Préexistant, exposé par la nouvelle clôture |
| 3 | Élevée | Modification possible des lignes après clôture | Préexistant, aggravé |
| 4 | Élevée | Produit susceptible de ne plus être proposé après un retrait automatique | Préexistant, exposition élargie |
| 5 | Élevée | Absence de garantie contre les doublons lors de ventes concurrentes | Préexistant |
| 6 | Moyenne | Comptage erroné dans la confirmation après un retrait partiel | Introduit |
| 7 | Moyenne | Verrou conservé après clôture par retrait de la dernière ligne | Introduit |
| 8 | Moyenne | Incohérence entre compte rendu, CSV, Excel et PDF après clôture | Préexistant, rendu visible par la correction |
| 9 | Moyenne | Créateur système mal présenté dans l’historique, le filtre et le tri | Introduit ou aggravé |
| 10 | Élevée | Les deux nouveaux tests Excel lisent un format incorrect | Introduit |
| 11 | Élevée | Tests modifiant et pouvant supprimer des données étrangères au jeu d’essai | Introduit et préexistant |
| 12 | Élevée | Les privilèges accordés par les tests peuvent rester attribués | Introduit et repris de l’ancien test |
| 13 | Moyenne | Couverture de non-régression incomplète et assertions incorrectes | Introduit |

---

# 1. Concurrence et interblocages

## 1.1. Une suggestion peut recevoir puis traiter un produit jamais affiché

**Gravité élevée — Régression introduite.**

Fichiers concernés :

- `TSuggestionReserve.java:30`
- `SuggestionReserveServiceImpl.java:592-637, 713-741, 1115-1148, 2697-2728, 2889-2908`
- `traitementSuggestion.js:524-529, 688-711, 888-910, 1062-1073`

Le nouveau mécanisme autorise les ajouts automatiques lorsque le verrou de saisie expire après vingt minutes.

Le navigateur conserve cependant les lignes chargées à l’ouverture. Aucune actualisation périodique de ces lignes, aucune version du contenu et aucune comparaison des identifiants confirmés ne protègent le traitement.

### Scénario reproductible

1. À 10 h 00, un utilisateur ouvre une suggestion automatique `A_TRAITER` contenant P1 et P2.
2. Il laisse la fenêtre ouverte sans intervenir.
3. À 10 h 21, une vente déclenche une proposition pour P3.
4. `saisieLibre` considère le verrou comme périmé.
5. P3 est ajouté à la suggestion.
6. La fenêtre contient toujours uniquement P1 et P2.
7. L’utilisateur clique sur « Traiter la suggestion » et confirme deux lignes.
8. `preparerTraitement` recharge toutes les lignes en base, y compris P3.
9. Les trois produits peuvent faire l’objet d’un mouvement de stock.

Le bouton détermine le nombre affiché à partir du store local, tandis que le serveur détermine les lignes à traiter à partir de la base.

L’ancien critère `dtOUVERTURE IS NULL` empêchait cet ajout après ouverture.

### Variante sans attendre vingt minutes

Deux onglets du même utilisateur et du même poste ouvrent la suggestion. Le premier se ferme et appelle `libererVerrou`. Le deuxième reste ouvert avec son contenu initial.

Une vente peut immédiatement ajouter P3 puisque le verrou a été rendu par le premier onglet.

### Correction recommandée

Transmettre au serveur les identifiants des lignes confirmées et leurs quantités, ou une version fiable du contenu.

Sous verrou, comparer cette information au contenu courant. En cas de changement, refuser le traitement avant tout mouvement, recharger la suggestion et demander une nouvelle confirmation.

Ce défaut est bloquant pour l’intégration.

## 1.2. Ordre des verrous

**Gravité faible pour l’ordre direct de la nouvelle clôture.**

| Opération | Fichier et lignes | Ordre observé |
|---|---|---|
| `cloturer` | `SuggestionReserveServiceImpl.java:968-995` | Suggestion puis lignes |
| `supprimerSuggestion` | `:894-930` | Suggestion puis comptage |
| `majQuantiteRetenue` | `:794-815, 871-875` | Lecture initiale, suggestion puis ligne |
| `supprimerLigne` | `:833-855, 871-875` | Lecture initiale, suggestion puis ligne |
| `traiterLigneIsolee` | `:1176-1229, 1264-1279` | Suggestion, tentatives, stock, écriture de ligne |
| `ouvrirPourTraitement` | `:595-606` | Lecture initiale, suggestion puis lecture des lignes |
| `annulerLigneIsolee` | `:2272-2313` | Stock puis écriture de ligne, sans verrou explicite de suggestion |
| `rattacher` | `:2706-2728, 2889-2896` | Recherche puis verrou de suggestion et insertion |

La clôture explicite prend bien le verrou de l’en-tête avant celui des détails. Elle ne demande aucun verrou de stock.

Je ne relève pas d’inversion directe systématique entre `cloturer`, `supprimerSuggestion`, `majQuantiteRetenue` et `supprimerLigne`.

La protection ajoutée à `traiterLigneIsolee`, lignes 1198-1200, empêche correctement un traitement de ligne de démarrer lorsque l’en-tête relu sous verrou est déjà `TRAITEE`.

Cette protection reste insuffisante pour garantir la cohérence de toute l’opération.

## 1.3. La finalisation peut écraser une clôture

**Gravité élevée — Défaut préexistant exposé par la nouvelle fonctionnalité.**

`SuggestionReserveServiceImpl.java:1084-1110, 1115-1148, 1153-1155, 1502-1531`

Le traitement utilise plusieurs transactions indépendantes.

`finaliserStatut` relit la suggestion par un simple `em.find`. Il ne prend pas le verrou pessimiste et ne protège que le statut `SUPPRIMEE`.

Il ne protège ni `TRAITEE`, ni `ANNULEE`.

### Scénario

1. Un traitement est lancé sur une suggestion déjà partiellement traitée.
2. Un autre onglet du même poste effectue la clôture.
3. Les lignes suivantes du traitement refusent correctement de déplacer le stock.
4. `executer` ignore leurs réponses et appelle quand même `finaliserEtCompteRendu`.
5. `finaliserStatut` réécrit l’utilisateur de traitement, les dates et potentiellement l’utilisateur de clôture.

Même sans concurrence stricte, un appel REST à `/traiter` sur une suggestion déjà clôturée peut atteindre cette finalisation. `preparerTraitement` ne refuse pas `TRAITEE`.

Un cas supplémentaire existe en présence d’une ligne `ANNULEE`. Le code de finalisation compte cette ligne parmi les lignes restantes, contrairement à `ClotureSuggestionReserve.resolue`. Il peut donc remettre la suggestion à `EN_COURS`.

**Correction recommandée :** refuser les états terminaux après relecture sous verrou dans la préparation et dans la finalisation. Employer la même définition des lignes résolues dans tous les chemins.

## 1.4. Risque de réécriture lors de la libération du verrou

**Gravité élevée — Préexistant.**

`SuggestionReserveServiceImpl.java:649-667`

`libererVerrou` effectue une lecture simple, modifie les champs du verrou puis fusionne l’entité.

L’entité `TSuggestionReserve` ne possède pas de champ `@Version`.

Une fermeture de fenêtre ayant lu l’ancien en-tête peut donc entrer en concurrence avec une clôture. Selon le SQL effectivement généré par Hibernate, une mise à jour complète peut réécrire des valeurs anciennes.

Ce risque doit être vérifié avec le scénario de concurrence déjà employé dans `test-suggestion-concurrence-1612.js:338-365`, adapté à la clôture.

Une mise à jour conditionnelle limitée aux quatre champs du verrou serait préférable.

## 1.5. Vente et clôture simultanées

**Gravité faible dans le parcours normal de clôture explicite.**

`TSuggestionReserve.java:30`  
`SuggestionReserveServiceImpl.java:985-995, 2716-2725, 2889-2908`

Une suggestion explicitement clôturable est `EN_COURS`. Une suggestion susceptible de recevoir une vente doit être `A_TRAITER`.

De plus, `libreAuxAjouts` relit l’en-tête sous verrou pessimiste.

Le cas ordinaire est donc correctement protégé. Une vente qui attend la clôture et constate ensuite le statut `TRAITEE` ne doit pas insérer sa ligne dans cette suggestion.

Le traitement initial d’une suggestion `A_TRAITER` reste plus délicat. Son verrou de saisie protège normalement la période comprise entre la préparation et la finalisation, avec les exceptions du verrou expiré et des onglets multiples décrites au §1.1.

## 1.6. Interblocage possible avec les retraits automatiques

**Gravité moyenne — Risque préexistant, augmenté par le nouveau verrou de rattachement.**

`SuggestionReserveServiceImpl.java:2646-2663, 2675-2686, 2716-2725, 2784-2795, 2889-2896`

`ecarterSensInverse` exécute un `UPDATE ... JOIN` sur les détails et les suggestions avant la sélection verrouillée de la suggestion de destination.

Une transaction évaluant plusieurs produits peut conserver des verrous sur des lignes précédentes avant de demander un autre en-tête.

Autres chemins concernés :

- `ListeReserveService.java:332-342, 455-467`
- `DecochageReserve.java:63-67`

Ces opérations ne suivent pas toutes l’ordre explicite suggestion puis détail.

Il existe donc un risque de cycle selon les produits concernés, les suggestions sélectionnées et le plan d’exécution MariaDB.

Je ne peux pas affirmer qu’un interblocage déterminé se produit systématiquement sans observation des verrous SQL.

En revanche, la gestion des exceptions n’apporte pas de garantie suffisante. `libreAuxAjouts` intercepte toute exception et renvoie `false`. Une exception transactionnelle peut avoir déjà condamné la transaction. Ouvrir ensuite une autre suggestion dans cette même transaction ne garantit pas son enregistrement.

`evaluerApresVente`, lignes 2567-2581, et le traitement après validation, lignes 2548-2557, journalisent les erreurs sans reprise garantie.

La vente est déjà validée. Le risque porte principalement sur la disparition de la proposition automatique.

---

# 2. Clôture, refus, restitution et annulation

## 2.1. Les refus de clôture n’écrivent pas de données métier

**Conforme dans la méthode examinée.**

`SuggestionReserveServiceImpl.java:968-995`

| Refus | Résultat |
|---|---|
| Suggestion inexistante | Retour avant modification |
| Emplacement différent | Retour avant modification |
| `DEJA_CLOTUREE` | Retour avant `verifierVerrou` |
| `NON_CLOTURABLE` | Retour avant `verifierVerrou` |
| `SUGGESTION_OCCUPEE` | Retour dans `verifierVerrou` avant `prendreVerrou` |

Les lectures pessimistes prennent des verrous transactionnels, sans modification explicite des données métier.

`verifierVerrou`, lignes 723-740, ne renouvelle le verrou de saisie qu’après les contrôles.

La correction est correctement ordonnée.

Attention toutefois au comportement de l’écran. Après un refus métier, `traitementSuggestion.js:940-944` appelle `charger()`, qui effectue un nouveau `PUT /ouvrir`. Cette seconde requête peut prendre ou renouveler un verrou si la suggestion est encore modifiable.

La garantie d’absence d’écriture doit donc distinguer la requête `/cloturer` du parcours complet de l’écran.

## 2.2. Traitement des états de ligne

**Conforme pour la clôture explicite.**

`ClotureSuggestionReserve.java:20-66`  
`SuggestionReserveServiceImpl.java:995-1019`

| État initial | État final | Quantité retenue | Motif |
|---|---|---|---|
| `TRAITEE` | Inchangé | Inchangée | Inchangé |
| `SUPPRIMEE` | Inchangé | Inchangée | Inchangé |
| `ANNULEE` | Inchangé | Inchangée | Inchangé |
| `PROPOSEE` | `SUPPRIMEE` | 0 | Motif de clôture |
| `MODIFIEE` | `SUPPRIMEE` | 0 | Motif de clôture |
| `ECHEC` | `SUPPRIMEE` | 0 | Motif de clôture |

Le code d’échec est conservé. La proposition initiale, la quantité déplacée et les références de mouvement ne sont pas modifiées.

Aucun appel de déplacement ou d’annulation de stock dans `cloturer`.

Les dates, l’utilisateur de clôture et la restitution du verrou sont correctement renseignés. `dt_TRAITEE` est conservée lorsqu’elle existe déjà.

Une suggestion `EN_COURS` avec des lignes traitées et aucune ligne restante peut également être clôturée. C’est nécessaire pour les anciennes suggestions déjà bloquées.

## 2.3. Une ligne retirée par clôture peut redevenir modifiable

**Gravité élevée — Préexistant, aggravé par la nouvelle clôture.**

`SuggestionReserveServiceImpl.java:713-741, 794-828, 833-855`

`majQuantiteRetenue` refuse les lignes `TRAITEE` et `ANNULEE`, mais accepte `SUPPRIMEE`.

`verifierVerrou` refuse un parent `SUPPRIMEE`, mais accepte les parents `TRAITEE` et `ANNULEE`.

### Scénario

1. Un utilisateur clôture une suggestion.
2. Une ancienne ligne `ECHEC` devient `SUPPRIMEE`, retenue à zéro.
3. Une requête de saisie tardive provenant d’un autre onglet arrive avec une quantité positive.
4. `relireSousVerrou` voit correctement la nouvelle situation.
5. Aucun contrôle ne refuse cette situation.
6. La ligne repasse `MODIFIEE` avec une quantité positive.
7. La suggestion reste `TRAITEE`.

On obtient une suggestion clôturée contenant une ligne à traiter. Le compte rendu devient incohérent.

Autre problème, `supprimerLigne` refuse uniquement `TRAITEE`. Un `DELETE` direct peut transformer une ligne `ANNULEE` en `SUPPRIMEE`, effaçant la distinction entre mouvement défait et simple retrait.

`ajouterLigneSaisie`, lignes 753-787, contrôle le statut avant la relecture effectuée par `verifierVerrou`. Une clôture intervenant entre les deux contrôles présente un risque similaire.

**Correction recommandée :** après verrouillage, vérifier systématiquement le statut modifiable du parent et l’état modifiable de la ligne.

## 2.4. Lecture des données écrites

| Support | Références | Résultat |
|---|---|---|
| JSON de détail | `SuggestionReserveServiceImpl.java:2973-2988, 3033-3036` | Statut, dates, utilisateurs, motif et code présents |
| Fenêtre | `traitementSuggestion.js:418-428, 500-512` | Statut, utilisateur de clôture et motif présents. Date de clôture absente de l’en-tête |
| Compte rendu serveur | `SuggestionReserveServiceImpl.java:1547-1619` | Lignes retirées, motif et raison relus |
| Compte rendu écran | `traitementSuggestion.js:554-609` | Dates et utilisateurs présents, incohérences décrites ci-dessous |
| Excel | `SuggestionReserveServiceImpl.java:1633-1671` | Statut, auteur, date, état, code et motif relus |
| PDF | `ws_generate_pdf_suggestion.jsp:151-173` et `rp_suggestion_reserve_compte_rendu_geo.jrxml:22-36, 211-221` | En-tête et motifs relus, réserve sur certains états |
| Liste | `SuggestionsGrid.js:62-64, 380-421` | Données présentes dans le store, clôturant et date de clôture non affichés dans les colonnes |
| CSV | `traitementSuggestion.js:659-665` | État incorrect dans un cas et absence d’en-tête métier |

La règle de relecture est satisfaite pour les champs principaux côté serveur. Le rapprochement visuel complet ne l’est pas.

## 2.5. Ancienne ligne « Sans objet » mal restituée après clôture

**Gravité moyenne — Défaut préexistant rendu visible par la correction.**

`traitementSuggestion.js:35-36, 562-574, 659-665`  
`SuggestionReserveServiceImpl.java:1667-1671`  
`rp_suggestion_reserve_compte_rendu_geo.jrxml:27-31`

Une ligne portant le code `RIEN_A_ENVOYER` devient `SUPPRIMEE` à la clôture et conserve son code.

Les différents lecteurs ne suivent pas la même règle.

- La grille vérifie correctement que l’état est encore `ECHEC`.
- Excel vérifie également l’état.
- Le compte rendu HTML affiche « Sans objet » sur le seul code conservé.
- Le CSV remplace l’état `SUPPRIMEE` par `SANS OBJET`.
- Le PDF affiche « Retiree » mais masque ce code historique.

Le CSV peut donc contredire directement la base et Excel.

Par ailleurs, `raisonNonTraitee` reprend le motif d’une ligne supprimée. Le compte rendu HTML affiche à la fois le motif brut et la raison contenant ce même motif. Il peut ainsi présenter deux fois « Clôturée avec 3 lignes non traitées ».

Le PDF ne prévoit pas de branche spécifique `ANNULEE`. Cette ligne est affichée « Non traitee », alors qu’un mouvement a bien été exécuté puis défait.

**Correction recommandée :** conditionner « Sans objet » à `ECHEC` et au code correspondant dans tous les lecteurs. Présenter distinctement les états retiré et annulé.

## 2.6. Annulation ultérieure d’une suggestion clôturée

**Comportement normal globalement cohérent, avec une réserve importante.**

`SuggestionReserveServiceImpl.java:2387-2447`

Le chemin normal fonctionne ainsi :

- Seules les lignes `TRAITEE` sont annulables.
- Les lignes `SUPPRIMEE` ne produisent aucun mouvement inverse.
- Si toutes les lignes traitées sont annulées, la suggestion devient `ANNULEE`.
- Si certaines restent traitées, elle repasse `EN_COURS` et ses informations de clôture sont effacées.

Le nouveau bouton permet de clôturer de nouveau cette suggestion partiellement annulée, même avec zéro ligne restante à retirer.

### Défaut en cas d’annulation refusée

**Gravité moyenne à élevée — Préexistant.**

`SuggestionReserveServiceImpl.java:2217-2235, 2366-2378, 2439-2447`

Le recalcul peut être exécuté alors qu’aucun mouvement n’a été annulé.

Exemple : toutes les annulations sont refusées pour stock insuffisant.

Il reste des lignes `TRAITEE`, le statut initial est `TRAITEE`, donc `recalculerStatutApresAnnulation` remet la suggestion `EN_COURS` et efface date et auteur de clôture.

La clôture peut ainsi disparaître à la suite d’une opération entièrement refusée.

Il faudrait conditionner le recalcul modifiant l’en-tête à une annulation effectivement réussie.

---

# 3. Clôture par retrait de la dernière ligne

## 3.1. Appelants identifiés

`SuggestionReserveRessource.java:343-362, 397-413`  
`SuggestionReserveServiceImpl.java:813-815, 833-859`

Deux chemins applicatifs directs sont identifiés :

- `PUT ligne/{detailId}/quantite` avec `int_QTE = 0`.
- `DELETE ligne/{detailId}`.

Les deux atteignent `supprimerLigne`, puis `terminerSiPlusRienAFaire`.

Les autres retraits automatiques par SQL ne passent pas par cette méthode, notamment `ecarterSensInverse`, `rattacherAuBon`, `ListeReserveService.retirer` et `DecochageReserve`.

Ils peuvent encore laisser une suggestion partiellement traitée sans travail restant. Le nouveau bouton permet néanmoins de terminer manuellement cette situation.

## 3.2. Règles de finalisation

**Conforme.**

`ClotureSuggestionReserve.java:51-61`

| Situation après retrait | Finalisation |
|---|---|
| `TRAITEE + SUPPRIMEE` | Oui |
| `TRAITEE + ANNULEE + SUPPRIMEE` | Oui |
| `TRAITEE + ECHEC` | Non |
| `TRAITEE + MODIFIEE` | Non |
| `SUPPRIMEE + SUPPRIMEE` | Non |
| `ANNULEE + SUPPRIMEE` | Non |
| Aucune ligne traitée | Non |

La présence d’au moins une ligne `TRAITEE` est bien obligatoire.

Pour `ANNULEE + SUPPRIMEE`, la méthode ne crée pas artificiellement un statut `TRAITEE`. Si l’en-tête était déjà incohérent et `EN_COURS`, il reste toutefois dans cet état.

## 3.3. Verrou non rendu après clôture automatique

**Gravité moyenne — Introduit.**

`SuggestionReserveServiceImpl.java:1036-1058`

Contrairement à `cloturer`, la méthode `terminerSiPlusRienAFaire` ne vide pas les champs suivants :

- `lg_USER_VERROU_ID`
- `dt_VERROU`
- `str_POSTE_VERROU`
- `str_POSTE_VERROU_NOM`

Le retrait a pourtant renouvelé le verrou via `verifierVerrou`.

Le rechargement de la suggestion clôturée ne le libère pas. `ouvrirPourTraitement`, lignes 618-625, renvoie directement le mode consultation.

Le verrou ne sera normalement rendu qu’à la fermeture ultérieure de la fenêtre. Un appel REST direct ou une interruption du navigateur peut le laisser en base.

Le test `test-suggestion-cloturer-2112.js:267-269` ne vérifie pas ce champ pour S2.

**Correction recommandée :** mutualiser la finalisation et la restitution du verrou entre les deux chemins de clôture.

## 3.4. Lecture potentiellement ancienne des autres lignes

**Gravité moyenne — Introduit.**

`SuggestionReserveServiceImpl.java:834-838, 871-875, 1040-1045`

Le retrait relit sous verrou le parent et la ligne modifiée. En revanche, le contrôle des autres lignes utilise `chargerLignes`, sans verrou explicite.

Dans une transaction en `REPEATABLE READ`, une ligne traitée pendant l’attente du verrou peut rester visible dans son ancien état lors de cette lecture ordinaire.

La clôture automatique peut alors ne pas se déclencher malgré le retrait de la dernière ligne restante.

La clôture explicite prend déjà la précaution nécessaire. Il serait cohérent de l’appliquer également à ce chemin.

Autre observation, la totalité des entités de détail est maintenant chargée à chaque retrait. Sur une suggestion importante, des retraits successifs entraînent des relectures répétées. Une projection des seuls états réduirait ce coût.

---

# 4. Créateur automatique « Système »

## 4.1. Créateur et emplacement

**Conforme.**

`SuggestionReserveServiceImpl.java:160-177, 2640-2648, 2778-2782, 2911-2945`

`ouvrirSuggestionAuto` conserve bien :

```java
s.setLgEMPLACEMENTID(user.getLgEMPLACEMENTID());
s.setLgUSERCREATEURID(createurAuto(user));
```

Le calcul des propositions utilise toujours l’utilisateur de l’opération. Le rattachement des suggestions de BL passe également par cette méthode.

Le compte `00` ne détermine donc pas l’emplacement du mouvement ni le stock utilisé pour les calculs.

L’implémentation est adaptée à une officine comportant plusieurs emplacements, sous réserve d’un test réel hors emplacement 1.

Les suggestions automatiques existantes gardent leur créateur initial. Aucune migration ni fusion n’est effectuée.

## 4.2. Compte `00` désactivé ou absent

**Gravité faible.**

`SuggestionReserveServiceImpl.java:2919-2927, 3127-3139`  
`TUser.java:61-97`  
`TSuggestionReserve.java:105-107`  
`V6.5.12__t_suggestion_reserve.sql:45-60`

La recherche par `em.find(TUser.class, "00")` ne filtre pas les comptes désactivés.

L’entité `TUser` ne présente pas de restriction générale imposant un statut actif pour cette recherche.

La migration examinée déclare l’identifiant du créateur comme une colonne `VARCHAR` nullable, sans contrainte de statut.

Aucun défaut identifié du seul fait que le compte existe et soit désactivé.

Si le compte manque, le repli sur l’utilisateur de l’opération fonctionne lorsque `find` renvoie `null`.

Une exception technique de persistance ne garantit toutefois pas que la transaction puisse continuer, même si elle est interceptée.

## 4.3. Cloche, notifications, tableau de bord et mobile

**Aucune régression liée au créateur identifiée.**

| Fonction | Référence | Conclusion |
|---|---|---|
| Liste en attente | `SuggestionReserveServiceImpl.java:367-393` | Filtrage par emplacement et statut |
| Compteur | `SuggestionReserveServiceImpl.java:396-408` | Aucun filtre créateur |
| Notifications | `NotificationsCentreServiceImpl.java:191-193` | Réutilise le compteur |
| Cloche | `Header.js:1475-1490` | Référence, sens, nombre, statut et date |
| Tableau de bord | `TableauBordServiceImpl.java:626-630, 776-785` | Aucun filtre créateur |
| Mobile | `SynchroTerminalRegles.java:203-205` | La nouvelle route relève de `RESERVE` |

Un défaut préexistant subsiste dans le détail « rayon » du tableau de bord. La requête des lignes 778-782 filtre les statuts des suggestions sans exclure les détails `SUPPRIMEE` ou `ANNULEE`.

Une suggestion encore ouverte peut ainsi présenter des produits retirés.

Autre point mineur introduit, `traitementSuggestion.js:264-273` recharge la grille après clôture par quantité zéro sans appeler `refreshNotificationBadge`, contrairement à la clôture explicite, lignes 952-954. La pastille reste potentiellement ancienne jusqu’au prochain rafraîchissement.

## 4.4. Filtre utilisateur et tri par créateur

**Gravité moyenne — Régression fonctionnelle partielle.**

`SuggestionReserveServiceImpl.java:258-262, 540-547`  
`SuggestionsGrid.js:99, 155, 194, 835`  
`ReserveServiceImpl.java:2196-2209`

Le filtre serveur cherche l’utilisateur dans les trois rôles :

- Créateur.
- Traitant.
- Clôturant.

La disparition des nouvelles suggestions automatiques dans le filtre de la caissière ayant déclenché la vente est conforme à la nouvelle règle.

En revanche, les valeurs proposées par la liste déroulante sont obtenues depuis `t_mouvement_reserve`.

Le compte système désactivé, simple créateur de suggestion, n’a pas nécessairement de mouvement de réserve. Il peut donc être impossible de sélectionner « Système » dans le filtre.

Le tri utilisateur utilise encore :

```java
ORDER BY s.lgUSERCREATEURID.strFIRSTNAME ASC
```

Le nom utilisé pour le classement est celui enregistré dans `TUser`, tandis que le nom présenté est « Système ».

Le classement alphabétique visible peut être incorrect.

**Correction recommandée :** inclure le créateur système dans les valeurs du filtre et appliquer le même libellé métier dans le tri.

## 4.5. Historique des lignes

**Gravité moyenne — Introduit.**

`SuggestionReserveServiceImpl.java:1427`  
`ExplicationSuggestionReserve.java:334-336, 418-425`  
`traitementSuggestion.js:77-85`

L’historique utilise directement :

```java
s.getLgUSERCREATEURID().getStrLOGIN()
```

La bulle d’historique affiche donc le login technique du compte `00` comme opérateur de création.

Elle ne bénéficie pas du traitement effectué dans `nomUtilisateur`.

L’en-tête peut afficher « Système » tandis que l’historique de la même suggestion affiche son login technique.

Le traitement spécifique de l’identifiant `00` doit également être appliqué à cet endroit.

## 4.6. Opérateur du BL

**Conforme dans le parcours normal.**

`CommandeServiceImpl.java:576, 667-676`  
`SuggestionReserveServiceImpl.java:308-313, 335-354`  
`test-suggestion-bl-info-1512.js:149-161, 178-190`

L’utilisateur de l’entrée en stock est enregistré sur le BL. La nouvelle requête récupère correctement cet utilisateur.

La bulle conserve donc l’opérateur humain lorsque le créateur de la suggestion devient `00`.

Réserve mineure pour les anciens BL dont l’utilisateur serait absent. Le repli sur le créateur peut afficher « Système » comme opérateur. Un libellé « Opérateur inconnu » serait plus exact pour ce cas.

---

# 5. Réutilisation des suggestions automatiques

## 5.1. Choix de la suggestion

**Conforme dans les scénarios séquentiels ordinaires.**

`TSuggestionReserve.java:30`  
`SuggestionReserveServiceImpl.java:2867-2908`

| Situation | Comportement |
|---|---|
| Suggestion ouverte puis fermée sans modification | Réutilisée |
| Suggestion avec verrou actif | Exclue |
| Verrou de plus de vingt minutes | Réutilisable |
| Verrou exactement à vingt minutes | Encore actif selon la règle Java |
| Suggestion récente `EN_COURS` et ancienne `A_TRAITER` libre | Ancienne réutilisée |
| Plusieurs suggestions libres | Plus récente sélectionnée |
| Aucune suggestion libre | Nouvelle suggestion |
| Suggestion identifiée comme provenant d’un BL | Exclue du rattachement des ventes |

Le scénario principal de plaque est donc corrigé.

Deux remarques secondaires :

- Deux suggestions créées à la même seconde peuvent avoir un ordre indéterminé, faute de deuxième critère de tri.
- Si la suggestion choisie devient occupée entre la recherche et le verrouillage, le code ouvre directement une nouvelle suggestion sans rechercher une autre suggestion libre.

Ce dernier cas peut produire une suggestion supplémentaire malgré la présence d’une autre candidate utilisable.

## 5.2. Produit perdu après retrait automatique

**Gravité élevée — Défaut préexistant, exposition élargie.**

`SuggestionReserveServiceImpl.java:162-164, 214-219, 2675-2686, 2706-2728, 2735-2750`  
`TSuggestionReserveDetail.java:36`

Les deux contrôles de présence ne répondent pas à la même question.

`dejaProposeDansSuggestionOuverte` recherche uniquement les états :

- `PROPOSEE`
- `MODIFIEE`
- `ECHEC`

`ligneExiste` recherche toutes les lignes du produit dans la suggestion, sans condition d’état.

### Scénario

1. S1 contient une proposition pour P1.
2. Une évolution du stock conduit `ecarterSensInverse` à passer P1 en `SUPPRIMEE`.
3. S1 reste `A_TRAITER`.
4. Une nouvelle vente rend de nouveau nécessaire le réapprovisionnement de P1.
5. `dejaProposeDansSuggestionOuverte` renvoie `false`.
6. S1 est sélectionnée.
7. `ajouterLigne` trouve l’ancienne ligne `SUPPRIMEE` et renvoie `null`.
8. Aucun autre rattachement n’est tenté.

P1 n’est alors proposé nulle part.

Le défaut existait déjà pour une suggestion jamais ouverte. La nouvelle règle l’étend aux suggestions ouvertes puis libérées.

**Correction recommandée :** gérer explicitement la présence d’une ancienne ligne résolue. Si son historique doit être conservé, rechercher une autre suggestion admissible ou créer une nouvelle proposition distincte sans écraser la trace.

## 5.3. Doublon lors de ventes simultanées

**Gravité élevée — Préexistant, non garanti par la correction.**

`SuggestionReserveServiceImpl.java:2706-2728, 2735-2750`  
`V6.5.12__t_suggestion_reserve.sql:99-104`

La vérification d’existence est effectuée avant la prise du verrou de la suggestion.

L’index `idx_sugg_res_det_sugg_famille` est un index ordinaire. Il ne garantit aucune unicité.

Deux ventes concurrentes d’un même produit peuvent constater simultanément qu’il n’existe aucune proposition active.

En particulier, en l’absence de suggestion ouverte, chacune peut créer son propre en-tête puis sa propre ligne.

Même en présence d’un en-tête commun, il faut vérifier le résultat de la seconde recherche ordinaire sous `REPEATABLE READ`, car elle peut conserver une vue ancienne des lignes.

La nouvelle protection améliore le contrôle du verrou de saisie. Elle ne garantit pas l’unicité des propositions concurrentes.

Il faut sérialiser la décision de rattachement pour le produit, le sens et l’emplacement concernés, puis refaire le contrôle sur une lecture à jour.

---

# 6. Écran « Clôturer »

## 6.1. Visibilité, droits et confirmation

**Conforme sur le parcours principal.**

`traitementSuggestion.js:475-490, 765-790, 919-962`  
`SuggestionReserveRessource.java:115-117, 490-525`

| Situation | Bouton |
|---|---|
| `A_TRAITER` | Masqué |
| `EN_COURS` sans ligne traitée | Masqué |
| `EN_COURS` avec ligne traitée et saisie autorisée | Visible |
| Consultation seule | Masqué |
| `TRAITEE` | Masqué |
| `ANNULEE` | Masqué |
| `SUPPRIMEE` | Masqué |

La route reprend les mêmes contrôles de droits que `traiter`.

La confirmation utilise bien `PrestigeConfirmation.bouton`.

`correctifs-affichage.js:2940-2942, 3060-3090` confirme :

- Premier clic avec passage au rouge.
- Protection contre le double-clic inférieur à 400 ms.
- Désarmement après cinq secondes.
- Exécution au second clic admissible.

Le bouton est désactivé pendant la requête.

Aucune nouvelle fenêtre de confirmation n’est introduite pour la clôture. Aucune nouvelle JSP n’est créée.

Le traitement et l’annulation existants utilisent encore des fenêtres surgissantes, notamment `traitementSuggestion.js:816-826, 901-909`. Ce comportement est antérieur au commit.

## 6.2. Nombre annoncé incorrect après un retrait

**Gravité moyenne — Introduit.**

`traitementSuggestion.js:259-275, 773-779, 924-930`

`me.lignesACloturer` est recalculé uniquement au chargement de la suggestion.

Lorsqu’une ligne est retirée sans terminer la suggestion, le store est mis à jour localement. Le compteur ne l’est pas.

### Scénario

1. La suggestion présente une ligne traitée et trois lignes restantes.
2. L’utilisateur retire une ligne avec `0 + Entrée`.
3. Deux lignes restent à traiter.
4. Il clique sur « Clôturer ».
5. Le bouton annonce encore trois lignes à retirer.
6. Le serveur en retire deux et écrit le motif correspondant à deux lignes.

La confirmation ne correspond pas à l’action réalisée.

Il faut recalculer le nombre à partir du store complet après `toutAfficher()` au moment du clic, puis protéger également la version serveur du contenu.

## 6.3. Erreurs et refus

**Fonctionnement principal correct, avec une faiblesse introduite.**

`traitementSuggestion.js:935-959`  
`correctifs-affichage.js:3184-3199`

Les refus métier avec `success:false` et les réponses `interdit` sont affichés. Les erreurs HTTP, dont les 403, utilisent `PrestigeErreur.texte`.

En revanche :

```javascript
var res = Ext.JSON.decode(response.responseText, true) || {};
```

Une réponse HTTP 200 vide ou contenant un contenu non JSON donne `{}`.

Le code n’exige pas `res.success === true` pour afficher le succès. Il peut donc annoncer une clôture réussie sans avoir reçu de confirmation valide du serveur.

**Gravité faible à moyenne — Introduit.**

Il convient d’exiger explicitement une réponse positive.

---

# 7. Tests de rapprochement, de cohérence et de bilan

## 7.1. Tests unitaires à graine fixe

**Bonne couverture des règles pures.**

`ClotureSuggestionReserveCoherenceTest.java:42-97, 99-149, 151-175`

Le fichier comporte :

- 20 000 combinaisons de clôture, graine `20261220`.
- 5 000 combinaisons de retrait, graine `4242`.
- 10 000 configurations de verrou, graine `7`.
- Des contrôles à la limite exacte des vingt minutes.
- Des vérifications du singulier et du pluriel.
- Une vérification de la requête nommée.
- Une vérification du libellé système.

Ces tests sont utiles pour la logique pure.

Limites :

- La simulation `apresCloture` reproduit une partie de la logique attendue sans exécuter la méthode métier réelle.
- Aucun contrôle des transactions, des écritures JPA ou des verrous réels.
- Le contrôle de la requête vérifie la présence de fragments de texte JPQL.
- Sur l’ancien code, la classe et certaines méthodes appelées n’existent pas. Une erreur de compilation ne constitue pas à elle seule une reproduction fonctionnelle du défaut.

## 7.2. Les deux nouveaux tests Excel emploient le mauvais format

**Gravité élevée — Défaut certain introduit.**

Fichiers :

- `test-suggestion-cloturer-2112.js:225-231`
- `test-suggestion-auto-systeme-2112.js:213-223`
- `SuggestionReserveRessource.java:802-817`
- `ReportExcelExportService.java:82-86, 137-138`

Le serveur génère :

```java
new HSSFWorkbook()
```

Il renvoie un fichier nommé `compte_rendu_suggestion.xls` avec le type `application/vnd.ms-excel`.

Les deux tests l’enregistrent avec l’extension `.xlsx` puis exécutent `unzip` pour chercher :

```text
xl/sharedStrings.xml
xl/worksheets/sheet1.xml
```

Un `HSSFWorkbook` écrit un fichier binaire Excel `.xls`. Ces fichiers XML n’y existent pas.

Les exceptions sont interceptées et remplacées par une chaîne vide. Les assertions sur le titre et le motif échoueront donc avec la réponse produite par ce code.

Même avec un véritable `.xlsx`, compter les occurrences du motif dans `sharedStrings.xml` ne permettrait pas de compter les cellules utilisant une même chaîne partagée.

Une méthode correcte existe déjà dans le dépôt :

`src/test/e2e/stock/test-reserve-inventaire-controle-0312.js:333-345`

Elle lit les cellules du `.xls` avec `xlrd`.

**Les nouveaux tests de rapprochement Excel ne peuvent pas être considérés comme valides en l’état.**

## 7.3. Assertion incorrecte sur les motifs visibles

**Gravité moyenne — Défaut introduit.**

`test-suggestion-cloturer-2112.js:191-194, 207-208`  
`traitementSuggestion.js:419-428`

Le test attend trois cellules exactement égales à :

```text
Clôturée avec 3 lignes non traitées
```

Or le renderer ajoute le code d’échec lorsqu’il existe.

Deux lignes attendues par le test conservent explicitement leurs codes. Leurs cellules doivent donc contenir respectivement :

```text
[RIEN_A_ENVOYER] Clôturée avec 3 lignes non traitées
[STOCK_RESERVE_INSUFFISANT] Clôturée avec 3 lignes non traitées
```

L’assertion `x === MOTIF` ne peut pas reconnaître ces deux cellules avec le renderer examiné.

Le test doit comparer chaque ligne à sa représentation attendue, code compris.

## 7.4. Rapprochement incomplet et bilan

`test-suggestion-cloturer-2112.js:185-253, 255-275, 279-305`

Points positifs :

- Passage par la fenêtre réelle.
- Vérification du premier et du second clic.
- Comparaison des états et motifs avec la base.
- Comparaison des stocks avant et après.
- Vérification du nombre de mouvements et de tentatives.
- Vérification des quantités effectivement déplacées.
- Refus d’une seconde clôture.
- Retrait de la dernière ligne au clavier.
- Vérification de plusieurs tailles d’écran.

Points insuffisants :

1. Le PDF contrôle principalement l’en-tête, sans rapprochement des lignes, quantités et motifs.
2. Le test du compte rendu accepte plusieurs occurrences du motif, y compris celles dupliquées par le renderer.
3. La liste est contrôlée dans le store ExtJS, sans vérifier que la date et l’auteur sont visibles.
4. Le contrôle d’absence d’écriture ne compare pas toutes les dates, ni tous les champs du verrou.
5. La conservation de la valeur exacte de `dt_TRAITEE` n’est pas vérifiée.
6. Le verrou après clôture automatique n’est pas vérifié.
7. Aucune ligne `ANNULEE` n’est présente dans le scénario de clôture réelle.
8. S2 contient une ligne artificiellement `TRAITEE`, sans mouvement associé.
9. Aucun test de clôture concurrente avec traitement, modification ou annulation.
10. Le bouton armé avec son texte long n’est pas contrôlé aux trois tailles d’écran.
11. Aucun rapprochement du CSV.
12. Aucun contrôle du PDF avec le créateur système.

Le bilan de conservation du stock est pertinent, mais la preuve de non-régression reste partielle.

## 7.5. Les tests prouvent-ils le défaut sur l’ancien code ?

**Partiellement, par inspection des assertions. Exécution non attestée.**

Le test `test-suggestion-cloturer-2112.js:171-187` rencontrerait l’absence du bouton sur l’ancien code.

Le scénario de retrait de la dernière ligne, lignes 255-275, doit également échouer avec l’ancienne implémentation.

Le test automatique, lignes 113-114 et 151-154, doit constater :

- Un créateur différent de `00`.
- La création d’une seconde suggestion après ouverture et fermeture de S1.

Le test BL, lignes 158-159, distingue également l’ancien créateur du nouveau.

Ces assertions correspondent bien aux défauts annoncés.

Cependant, le diff ne démontre pas que ces tests ont effectivement été exécutés avant correction. Les erreurs Excel et l’assertion sur les cellules empêchent également de conclure que les nouveaux tests passent intégralement sur le code corrigé.

## 7.6. Perte d’un cas de non-régression de l’ancien test

**Gravité moyenne — Introduit.**

Ancien fichier `test-suggestion-ouverte-nouvelle-1512.js:123-128`.

Le scénario « 4 bis » forçait une ligne à l’état `ECHEC`, effectuait une nouvelle vente et vérifiait qu’aucune seconde proposition n’était créée.

Le nouveau test `test-suggestion-auto-systeme-2112.js:173-176` vérifie uniquement un produit encore proposé.

Le changement de règle du 15/12 justifie le remplacement du scénario d’ouverture. Il ne justifie pas la suppression du contrôle spécifique à `ECHEC`.

Il faut rétablir cette vérification.

## 7.7. Sécurité des tests et nettoyage des données

### A. Test automatique

**Gravité élevée — Introduit pour le remplacement des verrous.**

`test-suggestion-auto-systeme-2112.js:57-86, 89-107, 237-243`

La fonction `parquer()` sélectionne les suggestions automatiques déjà existantes de l’emplacement 1, y compris celles `EN_COURS`.

Elle remplace leurs quatre champs de verrou et place une date de verrou dans le futur.

Ces suggestions ne portent pas la marque propre au jeu d’essai.

Le test modifie donc délibérément les suggestions préexistantes de la base de travail.

Le `try/finally` commence seulement après :

- L’attribution des droits.
- L’ouverture éventuelle de caisse.
- La modification des produits.
- L’insertion des stocks de réserve.
- Le remplacement des verrous.
- La connexion au navigateur.

Une erreur pendant cette préparation peut laisser les suggestions existantes verrouillées et les fiches modifiées.

`C.nettoyer()` ne connaît pas la liste locale `parquees` associée à ce nouveau test.

Le fichier temporaire contenant les verrous sauvegardés facilite une éventuelle restauration manuelle, mais ne garantit pas son exécution.

### B. Test de clôture

**Gravité élevée — Introduit.**

`test-suggestion-cloturer-2112.js:45-53, 65-97, 310-316`

Les neuf produits sont choisis parmi les fiches existantes. Le test modifie leurs paramètres et quantités de stock.

Les suggestions et détails créés portent bien une marque `ZZE2E`.

En revanche, le nettoyage des mouvements utilise notamment :

```sql
DELETE FROM t_mouvement_reserve
WHERE lg_FAMILLE_ID IN (...)
AND dt_CREATED >= ...
```

Même principe pour `HMvtProduit` et `t_famille_history`.

Les suppressions ne sont pas limitées aux identifiants des mouvements créés par le test.

Un mouvement étranger concernant un produit retenu, créé pendant l’essai, peut être supprimé.

La remise complète des anciennes fiches peut également écraser une modification concurrente légitime.

Autre risque, `creer()` supprime les tables de sauvegarde existantes avant d’en créer de nouvelles. Une reprise après interruption peut donc perdre les sauvegardes du lancement précédent.

### C. Test BL et utilitaires communs

**Gravité moyenne à élevée — Préexistant.**

`test-suggestion-bl-info-1512.js:71-93`  
`audits/commun.js:71-81, 232-238, 254-257`

Des produits existants sont également modifiés puis restaurés. Certaines suppressions utilisent un produit, un utilisateur et une date au lieu des seuls identifiants créés par l’exécution.

### Conclusion sur les données

**La condition « nettoyage limité aux données du test marquées ZZE2E » n’est pas satisfaite.**

Les scripts écrivent sur des données préexistantes lorsqu’ils sont exécutés.

Cela ne démontre aucune écriture en production, puisque les tests ne sont pas exécutés dans cette contre-vérification. Cela interdit toutefois de garantir une absence de modification de données réelles dans une copie de travail partagée.

Les tests doivent utiliser des produits et un emplacement dédiés, ou une base d’essai isolée. Le nettoyage doit suivre les identifiants effectivement créés et commencer à être protégé dès la première écriture.

## 7.8. Les droits accordés ne sont pas retirés

**Gravité élevée — Introduit dans le test de clôture, repris de l’ancien test automatique.**

`test-suggestion-cloturer-2112.js:117, 312-313`  
`test-suggestion-auto-systeme-2112.js:90, 239-241`  
`support/privilege-essai.js:14-28`

Les deux tests accordent les droits avec :

```javascript
d.accorder()
```

Ils terminent par :

```javascript
d.remettre()
```

Or l’utilitaire distingue deux couples :

| Action | Annulation correcte |
|---|---|
| `retirer()` | `remettre()` |
| `accorder()` | `reprendre()` |

`remettre()` ne supprime pas les privilèges ajoutés par `accorder()`.

Si le rôle ne possédait pas initialement les droits concernés, les lignes `E2E-ACCORD-...` peuvent rester en base après le test.

Le test BL utilise correctement `reprendre()` à la ligne 298.

Les deux nouveaux tests doivent être corrigés, avec des blocs de nettoyage indépendants pour qu’une erreur de restauration des données n’empêche pas la restitution des droits.

## 7.9. Test de sécurité REST

**Couverture utile mais incomplète.**

`test-droits-serveur.js:29-34, 94`

L’ajout de la route `/cloturer` dans les requêtes refusées vérifie bien le contrôle du droit de traitement.

L’identifiant inexistant permet de vérifier que le contrôle de droit intervient avant la recherche métier.

Il reste à tester spécifiquement :

- Droit de traitement présent, droit `P_RESERVE_SUGGESTION` absent.
- Suggestion réelle appartenant à un autre emplacement.
- Suggestion réelle occupée par un autre poste.
- Absence de modification des champs d’une suggestion existante lors du refus.

Le contrôle actuel portant sur les créations de mouvements et de suggestions ne détecterait pas toutes les modifications d’un en-tête existant.

---

# 8. Autres défauts et recommandations

## 8.1. Contrôle d’emplacement inégal entre les opérations

**Gravité élevée — Préexistant.**

`SuggestionReserveServiceImpl.java:557-560, 794-815, 833-845, 894-897, 969-972, 1115-1128`

La nouvelle clôture vérifie correctement `memeEmplacement`.

Plusieurs chemins existants de modification, suppression ou traitement ne reproduisent pas explicitement cette protection.

Pour la cohérence métier de l’application multi-emplacement, le contrôle doit être mutualisé dans les opérations d’écriture, après acquisition du verrou approprié.

## 8.2. Commentaires devenus contradictoires

**Gravité faible — Introduit par le changement de règle.**

`SuggestionReserveServiceImpl.java:310, 629`

Deux commentaires indiquent encore :

- Que l’opérateur du BL provient de la suggestion.
- Qu’une suggestion ouverte ne reçoit plus de produits automatiques.

Les deux affirmations sont désormais contraires au code.

## 8.3. Absence de migration

**Conforme à la demande.**

Le diff ne crée ni migration, ni nouvelle JSP.

Les colonnes existantes permettent de représenter le statut de clôture, son auteur, sa date, les motifs et les verrous.

La garantie d’unicité concurrente reste néanmoins à résoudre au niveau applicatif si aucune migration supplémentaire n’est souhaitée.

---

# Corrections prioritaires avant intégration

| Priorité | Correction |
|---|---|
| P1 | Empêcher tout mouvement sur une ligne que l’utilisateur n’a pas confirmée |
| P1 | Empêcher la modification ou la réouverture involontaire d’une suggestion clôturée |
| P1 | Sécuriser `finaliserStatut` contre les clôtures concurrentes |
| P1 | Garantir le rattachement d’un produit précédemment retiré automatiquement |
| P1 | Corriger les lectures Excel des deux nouveaux tests |
| P1 | Isoler les données des tests et restituer correctement les privilèges |
| P2 | Rendre le verrou après clôture par retrait |
| P2 | Recalculer le nombre de lignes annoncé dans la confirmation |
| P2 | Harmoniser les états et codes entre HTML, CSV, Excel et PDF |
| P2 | Corriger le filtre, le tri et l’historique du compte système |
| P2 | Réintroduire les tests d’échec, d’annulation et de concurrence |
| P3 | Actualiser les commentaires et le rafraîchissement de la pastille |

## Tests complémentaires indispensables

1. Suggestion ouverte, verrou expiré, vente d’un nouveau produit puis traitement depuis la fenêtre ancienne.
2. Deux onglets du même poste, fermeture du premier, vente puis traitement depuis le second.
3. Clôture pendant un traitement suspendu entre deux transactions.
4. Saisie positive, retrait et ajout mobile arrivant après une clôture.
5. Clôture avec `TRAITEE`, `ANNULEE`, `SUPPRIMEE`, `ECHEC` et `MODIFIEE` réunies.
6. Annulation totale, partielle et entièrement refusée après clôture.
7. Retrait successif de plusieurs lignes avec contrôle du nombre annoncé à chaque confirmation.
8. Vérification des quatre champs du verrou après clôture automatique.
9. Produit retiré automatiquement puis redevenu nécessaire.
10. Deux ventes simultanées d’un même produit, avec et sans suggestion préexistante.
11. Vente et BL sur un emplacement différent de celui du compte `00`.
12. Compte système absent et compte système désactivé.
13. Rapprochement ligne par ligne entre base, grille, compte rendu, CSV, véritable fichier `.xls` et PDF.
14. Vérification du nettoyage après erreur volontaire pendant la préparation du jeu d’essai.
15. Vérification des droits avant et après chaque test.

---

# Conclusion finale

Pour **SR-RAY-7VJ3Q** et **SR-RES-261208-192600**, la clôture explicite proposée est adaptée au défaut métier décrit dans le rapport du 20/12. Elle conserve les mouvements déjà effectués et retire les lignes restantes sans déplacer de stock supplémentaire dans le parcours normal.

Pour les suggestions automatiques, le créateur `00`, la conservation de l’emplacement de l’opération, l’opérateur du BL et la réutilisation après fermeture sans saisie sont correctement implémentés dans le parcours séquentiel.

**Le principal défaut introduit reste le traitement possible d’un produit ajouté après expiration ou libération du verrou, sans que l’utilisateur l’ait vu ni confirmé.**

Les défauts de lecture Excel et de restitution des privilèges sont également établis directement par le code.

**Avis final : ne pas intégrer `e28b73e74` avant correction des points P1 et validation des tests de concurrence et de rapprochement corrigés.**

`git diff --check a6897d742 HEAD` ne signale aucune anomalie de formatage.

Aucun fichier modifié. Aucun test lancé. Aucune écriture en base. Aucune intervention sur les deux suggestions de plaque.
