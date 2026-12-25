# Contre-vérification des demandes 86, 87 et 88

**Avis global : fusion déconseillée en l’état.** Deux défauts potentiellement bloquants concernent le contrôle des écritures de la demande 88.

Branche vérifiée `PRES-/demandes-87-88-2212`, diff demandé de 19 fichiers. Relecture statique uniquement, conformément aux consignes. Aucun fichier modifié, aucune base consultée, aucune construction ni aucun déploiement.

Les anomalies ci-dessous sont suspectées à la lecture du code et restent à reproduire avant correction.

## 1. Demande 88 — Atomicité

**Réservation entre deux terminaux : favorable.**

- `ReceptionMobileService.java:436-454`, `V9.0.0__reservation_bl.sql:5-10` — La clé primaire et l’`INSERT ... ON DUPLICATE KEY UPDATE` sérialisent les réservations concurrentes du même BL.
- La première lecture cohérente intervient après acquisition du verrou. Sous `REPEATABLE READ`, le second terminal doit donc voir la réservation validée par le premier. [Documentation MariaDB](https://mariadb.com/docs/server/reference/sql-statements/transactions/transactions-repeatable-read).
- `ReceptionMobileService.java:439-441` — `setRollbackOnly()` est approprié sous EJB CMT pour annuler l’insertion du BL inconnu.

**Important — introduit — concurrence avec les anciennes applications.**

`ReceptionMobileService.java:360-393,436-454`

`POST presence` ne prend pas le verrou de réservation.

Scénario : A commence une réservation et lit les signaux. B enregistre simultanément une présence classique avant la validation de A. Les deux opérations peuvent réussir. L’exclusivité n’est garantie qu’entre utilisateurs de la nouvelle route.

**Interblocages :** aucun cycle certain identifié entre réservation et libération, qui prennent les tables dans le même ordre. La purge globale de `GET presence` (`:401`) et les écritures concurrentes restent à éprouver, notamment sur l’index `ix_session_signal` de `V7.1.3__reception_mobile.sql:100`.

## 2. Demande 88 — Écriture

### Bloquant — introduit — réservation ignorée pendant une écriture concurrente

`ReceptionMobileService.java:484-500,509-516`

La recherche du BL crée un instantané avant la lecture verrouillante. En cas de refus, le code relit ensuite les signaux sans verrou, donc potentiellement dans cet ancien instantané.

Scénario reproductible dans deux transactions :

1. B commence une écriture et lit l’identifiant du BL libre.
2. A réserve ce BL et valide sa transaction.
3. B exécute `LOCK IN SHARE MODE` et voit A.
4. B exécute `signauxVivants()` dans son ancien instantané, sans A.
5. B atteint `addBonItemCheckedQuantity()` malgré la réservation.

Le refus doit être décidé à partir de la lecture verrouillante, sans dépendre d’une seconde lecture susceptible de ne plus retrouver le détenteur.

### Bloquant — introduit — autre terminal du même utilisateur accepté

`ReservationBl.java:74-88`, `CommandeRessource.java:831-835`

Scénario : U réserve sur A. U écrit depuis B sans `appareil` ni `X-Appareil`. La méthode retourne `false` et autorise l’écriture.

Même problème avec une réservation `T-XXXXXX` et une empreinte d’en-tête non comparable. Le corps est également prioritaire sur un en-tête contradictoire.

Ce comportement est volontaire dans le code, mais affaiblit l’exclusivité demandée par couple utilisateur + appareil.

### Points favorables

- `ReservationBl.java:40-42,78-88` — La casse est ignorée. Le détenteur avec son empreinte correcte reste accepté.
- `ReceptionMobileService.java:26,39-40,487-500`, `OrderServiceImpl.java:53,56,3202-3210` — Les deux EJB utilisent le comportement transactionnel par défaut `REQUIRED`. Le verrou partagé doit rester détenu pendant l’écriture.
- Sans réservation vivante, le chemin métier d’écriture est conservé.

## 3. Demande 88 — `depuis`

**Favorable — défaut préexistant corrigé.**

`ReceptionMobileService.java:387-393`

L’ancienne affectation actualisait `dernier_signal` avant son utilisation pour calculer `depuis`. Le nouvel ordre corrige ce problème avec le comportement habituel de MariaDB.

Scénario : envoyer une présence, laisser expirer 122 secondes, puis renvoyer la présence. `depuis` doit repartir à l’heure du retour. La correction bénéficie également aux applications actuelles.

## 4. Demande 87 — Messagerie

| Contrôle | Résultat |
|---|---|
| Dernier message | Conforme à `fil`, y compris à date égale, grâce au départage par identifiant. `MessageInterneService.java:160-174,193` |
| Extrait | 80 points de code puis `…`, sans couper une paire UTF-16. `MessagesInternes.java:122-130` |
| Membres | Comptage des membres actifs conservé. `MessageInterneService.java:52-60` |
| Destinataires | Cohérent pour les identifiants canoniques avec `envoyer`. `MessageInterneService.java:116-148` |
| `ONLY_FULL_GROUP_BY` | Aucun champ non agrégé manifestement absent du regroupement. `MessageInterneService.java:55,171-172` |
| Journaux | Aucun nouvel enregistrement explicite du texte dans le service. |

**Mineur — introduit — comparaison des identifiants.**

`MessageInterneService.java:52`, `MessagesInternes.java:141`

Le SQL exclut l’expéditeur selon l’interclassement de la colonne, Java utilise `equals`, sensible à la casse.

Scénario : membre enregistré sous une variante de casse de l’identifiant de session. Le compteur et l’envoi peuvent diverger si la base accepte cette variante.

**Important — coût à mesurer.** `MessageInterneService.java:160-174` parcourt l’historique concerné avant le `LIMIT 500`. Le calcul de la clé date-identifiant ajoute un formatage par message. La récupération du texte reste limitée aux conversations retenues. Aucun temps d’exécution ni plan SQL vérifié.

## 5. Demandes 86.1 et 86.2 — Recherche

### Mineur — introduit — perte possible avec `_`

`ClientServiceImpl.java:250-260,291-295,362-367`, `RechercheClient.java:68-87`

L’ancienne recherche comparait aussi le prénom et le nom concaténés. Le nouveau traitement compare les champs séparément.

Scénario : prénom `AWA`, nom `KONE`, recherche `AWA_KONE` en mode contient. Auparavant `_` pouvait correspondre à l’espace de concaténation. Désormais aucun champ isolé ne correspond.

### Important — introduit — numéros composés de fragments courts

`RechercheClient.java:39-45,71-74`, `ClientServiceImpl.java:250-270`

Scénario : téléphone `0798765432`, recherche `98 54`. Le groupe devient `9854`, absent du téléphone. Chaque fragment isolé comporte moins de trois chiffres et n’est donc pas recherché dans le téléphone.

La recherche d’un numéro complet avec espaces fonctionne. Les fragments numériques courts non consécutifs ne bénéficient pas de la recherche indépendante par mot.

### Autres contrôles

- `SalesServiceImpl.java:5459-5460,5532-5551,5567` — Liste et comptage partagent les prédicats. Ordre et pagination conservés. L’exclusion volontaire de l’identifiant interne avec `%` est conforme.
- `RechercheClient.java:58-61` — `%` seul ne produit aucune condition. `_` conserve son rôle de joker SQL.
- `ClientServiceImpl.java:296-316,368-388` — Mode commence conservé.
- Les interclassements réels des colonnes produit et client restent à confirmer sur la base autorisée. Le code ne normalise pas lui-même les accents.

**Impact web réel.** `correctifs-affichage.js:2765-2784` impose `mode=contient` aux recherches concernées. Les parcours vente, devis, vente en dépôt et sélection de client sont donc concernés, notamment `VenteCtr.js:5039`, `DevisCtr.js:915`, `VenteEnDepotCtr.js:3225`, `RechercheClientAss.js:11`. Le parcours de création avec recherche préalable doit également être rejoué.

## 6. Demande 86.3 — Paramétrage SQL

**Favorable — défaut préexistant corrigé.**

- `OrderServiceImpl.java:1611-1617,1622,1635` — Commandes, liste et comptage utilisent un motif lié.
- `OrderServiceImpl.java:2279-2300,2314,2350-2355` — Même correction pour les lignes de BL.
- Les fragments de requête sont désormais constants. La saisie reste dans `setParameter`.
- La répétition du paramètre positionnel `?2` est cohérente avec Hibernate 5.4.3.Final (`pom.xml:129-130`). Exécution réelle non vérifiée.

Scénario de validation : rechercher `L'OREAL`, puis une valeur absente contenant une apostrophe, sur les deux listes et sur `/commande/list/passees`, en rapprochant lignes et totaux.

## 7. Tests et nettoyage

| Gravité | Fichier et lignes | Constat introduit |
|---|---|---|
| **Bloquant** | `test-demande88-reservation-2212.js:169-180` | Le test concurrent accepte toute écriture 202 effectivement enregistrée. Il ne démontre pas qu’elle précède la réservation. Le défaut du point 2 peut passer. |
| **Important** | `ReservationBlCoherenceTest.java:96-120`, `test-demande88-reservation-2212.js:150-157` | Les tests valident explicitement l’autorisation sans appareil du même utilisateur. Ils entérinent le contournement. |
| **Important** | `commun-8788.js:22-24`, tests 86 `:17-23`, 87 `:19-30`, 88 `:33-38,54` | Suppressions par préfixe avant le bilan initial. Une donnée préexistante portant ce préfixe peut disparaître sans échec du bilan. |
| **Important** | `test-demande86-recherche-2212.js:15-20,65-66` | Modification d’un produit existant. Une interruption avant restauration peut laisser sa fiche modifiée. |
| **Important** | `test-demande87-messagerie-2212.js:50-54,75-77,86-89` | Un échec d’envoi emoji peut être accepté quelle qu’en soit la cause. Les 60 envois aléatoires ne contrôlent pas individuellement leur succès. Un échec quelconque peut aussi satisfaire le cas zéro destinataire. |
| **Important** | Tests 86 `:77-78`, 87 `:111-112`, 88 `:186-187` | Un journal absent est assimilé à une chaîne vide. Les contrôles de confidentialité peuvent réussir sans journal effectivement lu. |
| **Mineur** | `RechercheClientTest.java:43-75` | La conservation des mots est contrôlée, sans vérifier les résultats SQL pour `_`, les fragments numériques courts et les noms concaténés. |

`MessagesInternesCoherenceTest.java:207-229` apporte une couverture utile des points de code. `ReservationBlCoherenceTest.java:38-94` vérifie le modèle séquentiel, mais ne reproduit pas l’isolation transactionnelle MariaDB.

**Cas prioritaires manquants :** concurrence avec arrêt contrôlé entre les deux lectures du point 2, réservation simultanée sur une ligne encore inexistante, présence classique concurrente, purge concurrente, seuil exact de 120 secondes, en-tête contradictoire, commandes passées et parcours web complets.

## Conclusion

- **86.3** — Avis favorable à la lecture.
- **87** — Avis favorable sous réserve des contrôles de coût, d’interclassement et de journalisation.
- **86.1 / 86.2** — Réserves sur les jokers et les fragments numériques.
- **88** — Avis défavorable avant reproduction et traitement des deux défauts bloquants d’écriture.

La reprise par responsable, facultative en 88.5, n’est pas implémentée dans ce diff.

Aucun de ces résultats ne constitue une validation d’exécution. Les tests, constructions et écritures en base ont été exclus conformément à `CONSIGNES_CODEX.md`.