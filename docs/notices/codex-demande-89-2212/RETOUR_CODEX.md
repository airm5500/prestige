# Contre-vérification — Demande mobile 89

**Avis global : corrections nécessaires avant validation.** J’ai relevé un point bloquant, trois points importants et trois points mineurs.

Revue effectuée en lecture seule sur `git diff 2da87acef` et les cinq nouveaux fichiers recensés par Git. Aucun fichier modifié.

## 1. Défauts relevés

### 🔴 Bloquant — Écriture concurrente avec la suppression d’un BL

**Défaut introduit.**

- `ReceptionMobileService.java:544-569,590-596`
- `OrderServiceImpl.java:2224-2239`
- `V9.0.3__explication_ecart_bl.sql:3-13`

La vérification de l’existence de la ligne s’effectue sans verrou. Le verrou de réservation protège la réservation, mais la suppression du BL ne prend pas ce même verrou. La nouvelle table ne possède aucune clé étrangère.

Scénario possible sous InnoDB avec `REPEATABLE READ` :

1. A vérifie que la ligne existe.
2. B supprime le BL, ses lignes et ses explications, puis valide.
3. A insère son explication.
4. A peut encore voir l’ancienne ligne dans sa lecture transactionnelle et répondre 200.

L’explication devient orpheline, invisible au GET ultérieur. Le mobile peut effacer sa copie locale.

**Correction recommandée** — Verrouiller les lignes concernées pendant l’écriture et garantir l’intégrité référentielle lors de la suppression.

### 🟠 Important — L’ancien chemin de suppression laisse des explications orphelines

**Défaut introduit par omission sur un chemin préexistant.**

- `src/main/webapp/webservices/commandemanagement/bonlivraison/ws_transaction.jsp:141-143`
- `src/main/java/bll/commandeManagement/bonLivraisonManagement.java:957-970`
- `OrderServiceImpl.java:2227-2229`

La suppression REST nettoie la nouvelle table. L’ancien traitement JSP en mode `disable` appelle directement `bonLivraisonManagement.deleteBonLivraison()`, qui supprime les détails et le BL sans supprimer leurs explications.

Les commentaires restent en base sans lecteur fonctionnel, puisque `ExplicationsBl.java:55-56` exige la présence de la ligne correspondante.

Le test E2E couvre uniquement la suppression REST.

### 🟠 Important — Une clé client peut être silencieusement ignorée

**Comportement préexistant, hérité par la demande 89.**

- `MobileClientRefService.java:113-133,196-198`
- `ReceptionMobileRessource.java:307-311,325-327`

Lorsque `mobile_client_ref` est indisponible ou que sa vérification échoue, `executer()` appelle directement l’opération métier.

Scénario :

1. A envoie une explication avec la clé K.
2. L’écriture réussit, mais la clé n’est pas enregistrée.
3. B remplace cette explication.
4. A réessaie avec K après une perte de réponse réseau.
5. L’ancienne explication écrase celle de B.

La garantie « même clé = même réponse » disparaît silencieusement.

**Correction recommandée** — Pour ces deux opérations, refuser temporairement l’écriture lorsqu’une clé est fournie et que son traitement idempotent est indisponible.

### 🟠 Important — Réponse 200 possible pour un mauvais BL lors d’un rejeu

**Défaut introduit.**

- `ReceptionMobileRessource.java:307-311,325-327,354-357`
- `MobileClientRefService.java:202-204`

Le contrôle du rejeu vérifie le type d’opération et le `detailId`, mais ne vérifie pas le `blId`.

Scénario :

- Premier PUT réussi sur `/B1/explications/D1` avec K.
- Deuxième PUT sur `/B2/explications/D1` avec K, alors que D1 appartient exclusivement à B1.

Le service peut retourner le succès mémorisé de B1 avec HTTP 200, sans vérifier B2.

Une requête visant une ligne étrangère au BL devrait être refusée conformément au contrat 404. Le même problème existe pour DELETE.

### 🟡 Mineur — Le test de rejeu DELETE peut réussir sans idempotence

**Défaut introduit dans les tests.**

`test-demande89-explications-2212.js:148-150`

Deux DELETE avec la même clé sont suivis d’un DELETE sans clé. Une suppression réellement exécutée trois fois donnerait également trois réponses 200 et le même état final.

Pour rendre le test discriminant, recréer l’explication entre les deux DELETE portant la même clé, puis vérifier que le rejeu conserve cette nouvelle explication.

### 🟡 Mineur — Vérification insuffisante du code `BL_OCCUPE`

**Défaut introduit dans les tests.**

`test-demande89-explications-2212.js:136-140`

Le test compare les réponses PUT et DELETE avec celle de la réservation et vérifie HTTP 409.

Si les trois traitements renvoyaient le même mauvais code métier, le test pourrait rester vert.

Ajouter une assertion indépendante sur `code === 'BL_OCCUPE'`, ainsi que sur les champs obligatoires du détenteur.

### 🟡 Mineur — Le contrôle du journal peut donner un faux positif

**Défaut introduit dans les tests.**

`test-demande89-explications-2212.js:64,227-228`

Le test accepte un fichier journal existant dont aucun nouvel octet n’a été lu. Une rotation du journal ou un mauvais fichier surveillé peuvent donc produire un succès trompeur.

Vérifier que le journal observé contient effectivement des événements de cette exécution.

## 2. Points conformes à la lecture du code

| Contrôle | Résultat |
|---|---|
| Une explication maximum par ligne | Conforme, clé primaire |
| Cinq motifs autorisés | Conforme |
| Ligne confondue facultative, distincte et du même BL | Conforme |
| Ligne confondue ignorée hors `CONFUSION` | Conforme |
| Commentaire limité à 200 caractères après nettoyage | Conforme, refus sans troncature |
| Modification et suppression après `is_Closed` | Conforme |
| Session obligatoire et droit `P_BL_MODIFIER_POINTAGE` | Conforme |
| BL et ligne inconnus, hors problème de rejeu | Conforme |
| Réservation et refus `BL_OCCUPE` | Logique de la demande 88 conservée |
| Capacité `explicationsEcartsV2` uniquement | Conforme |
| Neutralisation HTML du commentaire | Conforme, `Ext.String.htmlEncode` |
| Colonne, filtre et section PDF conditionnels | Conforme dans le code |
| Migration rejouable | Conforme, `CREATE TABLE IF NOT EXISTS` |

### Régressions recherchées

- **Quantité pointée — demande 88.** L’extraction de `refusOccupe()` conserve les paramètres, le verrou partagé et la condition d’écriture. Aucune régression fonctionnelle identifiée.
- **Commentaire d’inventaire.** Le nettoyage partagé conserve la troncature historique à 255 caractères dans `normaliser()`.
- **Édition de contrôle.** Les remarques sont ajoutées après le tableau concerné. Les calculs des totaux restent inchangés.
- **Journalisation.** Aucun commentaire explicitement envoyé au journal dans le nouveau code. La confidentialité effective lors des exceptions SQL reste à vérifier en exécution.

## 3. Vérifications réalisées et limites

| Vérification | Résultat |
|---|---|
| Diff Git et fichiers nouveaux | Examinés |
| `git diff --check 2da87acef` | Réussi |
| Syntaxe JavaScript de l’écran | Réussie |
| Syntaxe JavaScript du test E2E | Réussie |
| Compilation Java et JUnit | Non exécutés |
| Migration sur MySQL | Non exécutée |
| Concurrence transactionnelle réelle | Non reproduite |
| E2E, navigateur, PDF et journaux serveur | Non exécutés |

La consigne impose la lecture seule. Le test E2E crée et supprime des données, modifie des privilèges et renomme temporairement une table. Je ne l’ai donc pas lancé.

## Avis global

**Validation déconseillée en l’état.**

La logique métier principale est cohérente et les modifications des fonctionnalités existantes sont bien circonscrites. Les corrections prioritaires concernent l’intégrité des explications pendant la suppression d’un BL, la couverture de l’ancien chemin JSP et la fiabilité de `X-Client-Ref`.

Je recommande de corriger ces quatre premiers points avant livraison, puis de rejouer les tests des demandes 88 et 89 sur une base d’essai, avec un scénario concurrent supplémentaire de suppression du BL pendant un PUT.