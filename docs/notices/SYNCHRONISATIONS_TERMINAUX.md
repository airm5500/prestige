# Synchronisations des terminaux : analyse et plan (05/12/2026)

Côté serveur Prestige seulement. L'application mobile est un autre projet ; ce qu'on attend d'elle est décrit dans
`SYNCHRONISATIONS_TERMINAUX_EQUIPE_MOBILE.md`.

## 1. Constat

### 1.1 Ce que le serveur sait aujourd'hui d'un envoi hors ligne

Rien de plus qu'un envoi en ligne. La file hors ligne vit dans le téléphone, et aucun menu ne la montre.

Le serveur ne garde que la clé anti-doublon des créations réussies, dans `mobile_client_ref` (`ref`, `type`,
`entity_id`, `reference`, `reponse`, `created_at`). Code : `MobileClientRefService`. Relecture :
`GET v1/app-vente/client-ref/{ref}`. Purge à 90 jours : `MobileClientRefPurgeScheduler`.

Il ne garde ni l'appareil, ni l'utilisateur, ni l'heure de saisie, ni les refus. Une opération refusée ne laisse
aucune trace.

### 1.2 Opérations rejouables depuis une file (vu dans le code du serveur)

Une opération est « rejouable sans doublon » quand le serveur reconnaît un second envoi de la même clé et rend la
première réponse sans rien refaire.

| Opération | Route | Clé |
|---|---|---|
| Vente comptant, assurance, dépôt | `POST v1/vente/add/vno`, `add/assurance`, `add/depot` | `X-Client-Ref` (`mobile_client_ref`, type VENTE) |
| Annulation de vente | `POST v1/vente/{id}/annuler` | `X-Client-Ref` (ANNULATION_VENTE) |
| Retour fournisseur : création | `POST v1/retourfournisseur/new` | `X-Client-Ref` (RETOUR_FRS) |
| Retour fournisseur : ligne | `POST v1/retourfournisseur/add-item` | `X-Client-Ref` ou `clientEventId` dans le corps |
| Réception BL : lot | `POST v1/commande/add-lot` | `X-Client-Ref` ou `clientEventId` dans le corps |
| Validation du BL | `POST v1/commande/validerbl/{id}` | `X-Client-Ref` |
| Ajustement : création, clôture | `POST v1/ajustement/creeation`, `v1/ajustement/{id}` | `X-Client-Ref` (AJUSTEMENT, CLOTURE_AJUSTEMENT) |
| Ordonnance et mesures du client | `POST v1/ordonnance-client/enregistrer`, `client/{id}/mesures` | `X-Client-Ref` |
| Réserve | `v1/reserve/assort`, `reassort`, `v1/suggestion-reserve/creer` et ajout de ligne | `X-Client-Ref` |
| Envoi PharmaML d'une suggestion | `POST v1/suggestion-pharmaml/{id}/envoi` | `X-Client-Ref` |
| Pointage avec la session, demande RH, empreintes | `v1/rh/moi/pointages`, `moi/demandes`, `employes/{id}/empreintes` | `X-Client-Ref` |
| Pointage de la borne | `v1/borne-pointage/…` | `id` du pointage, obligatoire ; refus au-delà de 72 h |
| Paiement mobile | `POST v1/paiements-mobile` | `X-Client-Ref` |
| Ticket monnaie (remboursement, inventaire, gestion) | `v1/ticket-monnaie/…` | `X-Client-Ref`, obligatoire |
| Versement d'un comptage d'inventaire | `POST v1/inventaire/{id}/versement` | `cle` dans le corps |

La transmission du 24/11 à l'équipe mobile parle déjà d'« une opération mise en file (avec `X-Client-Ref`) ».
L'utilisateur pense que le téléphone met en file les ventes et les retours. Le serveur ne peut pas le vérifier :
la question est posée à l'équipe mobile dans la note qui lui est destinée.

### 1.3 Risque confirmé : l'officine A, puis l'officine B

Un même terminal saisit hors ligne à l'officine A. Il se déplace à l'officine B, s'y connecte et vide sa file.

Chaque officine a son propre serveur et sa propre base. La clé anti-doublon ne protège pas : B ne l'a jamais vue.
L'opération de A est donc enregistrée dans B : vente, stock, caisse et retour faux dans les deux officines.

## 2. Décisions

1. **Identité de l'officine.** Chaque base reçoit un identifiant stable et aléatoire à la migration, dans le
   paramètre `KEY_OFFICINE_IDENTIFIANT`. Le serveur l'annonce dans `GET v1/app-vente/capacites` avec le nom de
   l'officine. Le téléphone le lit à la connexion et l'attache à chaque opération mise en file (`X-Officine`).
   - En-tête présent et différent : **refus 409, code `AUTRE_OFFICINE`**, rien d'écrit. Le téléphone garde
     l'opération.
   - Sans en-tête : comportement actuel, inchangé. Aucun téléphone existant n'est cassé.
   - L'identifiant n'est pas lié à `lg_OFFICINE_ID` : cette valeur est la même dans les bases copiées d'un modèle.
2. **Journal des synchronisations** (`t_synchro_terminal`) : une ligne par envoi marqué « depuis la file » (en-tête
   `X-Officine` ou `X-Saisie-Le`). Elle porte l'appareil (nom `X-Poste`, 12 premiers caractères de l'empreinte
   `X-Appareil`), l'utilisateur, le type d'opération, la route, la clé, l'heure de saisie (`X-Saisie-Le`, fournie par
   le téléphone), l'heure de réception, l'officine d'origine annoncée, et le résultat :
   - « reçue » ;
   - « déjà reçue » : clé déjà connue, rien de refait ;
   - « refusée », avec son code et son motif.

   Jamais le corps de la requête, ni le texte des messages, ni les demandes des patients. Pour les routes de
   l'ordonnance et des mesures du client, seul le code du refus est gardé, jamais son texte. Aucun secret.
3. **État annoncé par les terminaux** (`t_synchro_terminal_etat`) : à chaque connexion, le téléphone annonce le
   nombre d'opérations en attente dans sa file et l'heure de la plus ancienne
   (`POST v1/app-vente/synchronisation/etat`). Une ligne par appareil, remplacée à chaque annonce.
4. **Menu « Synchronisations des terminaux »**, déclaré dans `correctifs-affichage.js`, droit
   `P_SM_SYNCHRO_TERMINAUX` (administrateur, super administrateur, pharmacien, compte admin). Il contient :
   - un champ « période » Du / Au, des filtres appareil et résultat ;
   - la liste des envois et l'état annoncé par chaque terminal ;
   - en tête, l'identifiant de l'officine.

   Lecture seule.
5. **Âge maximal d'une opération en file** : paramètre `KEY_SYNCHRO_AGE_MAX_HEURES`, **72 h par défaut** (V8.3.0,
   décision du 05/12 ; V8.2.9 l'avait livré à 0). À 0, aucune limite. Au-dessus de 0, une opération dont `X-Saisie-Le` est plus ancienne est refusée (409,
   code `TROP_ANCIENNE`, rien d'écrit). Le pointage garde sa propre limite de 72 h.

### Questions ouvertes (posées à l'utilisateur, recommandation en gras)

- Opération de A arrivée à B : **refus simple, le téléphone la garde et la renvoie à A**. Il faudrait sinon que B
  stocke une opération de A et la transmette, alors que les serveurs ne se parlent pas. Le refus est tout de même
  journalisé à B.
- Limite d'âge d'une opération en file : **décidé le 05/12 : 72 h par défaut** (V8.3.0), réglable dans « Gestion des
  paramétrages » (0 : aucune limite).
  Une vente saisie il y a plusieurs jours tomberait sur une caisse et un stock déjà clôturés.

## 3. Plan en lots

| Lot | Contenu | Tests |
|---|---|---|
| 1 | Migration V8.2.9 : paramètres, tables, droit, sous-menu. Filtre JAX-RS `SynchronisationTerminalFilter`, avec le refus `AUTRE_OFFICINE`, le refus `TROP_ANCIENNE` et une ligne de journal par envoi. Capacités : `officine`, `synchronisation`. | Unitaire : règles du filtre (en-têtes, âge, résultat). E2E routes : même officine acceptée ; autre officine refusée sans rien écrire (bilan) ; sans en-tête, inchangé ; renvoi = « déjà reçue » ; âge à 0 et à 1. |
| 2 | Route d'état `POST v1/app-vente/synchronisation/etat`. Routes de lecture du menu : journal, valeurs, terminaux. | E2E : annonce relue ; remplacement par appareil ; droits. |
| 3 | Écran ExtJS `SynchronisationsTerminaux`, déclaré dans `correctifs-affichage.js`, avec son icône. | E2E d'écran par le vrai chemin (échoue sur l'ancien code). Rapprochement journal = écran = base. Ergonomie à 1280 × 600, 1366 × 768 et 1920 × 1080. |
| 4 | Note pour l'équipe mobile : en-têtes, codes de refus, conduite à tenir, question sur la liste réelle de la file. | — |

Branche : `PRES-/synchros-terminaux-4a2cfa`. Domaine d'essai : domain9 (16090), base `laborex_v1_db`.

## 4. Réalisation (05/12/2026)

Commits : lot 1 `37050bfa1`, lot 2 `2693cb9bf`, lot 3 `40ab56eea`, lot 4 (notes). Essais sur domain9 (16090),
base `laborex_v1_db`.

| Élément | Fichiers |
|---|---|
| Migration | `V8.2.9__synchronisation_terminal.sql` (paramètres, 2 tables, droit, sous-menu) |
| Règles | `rest/service/mobile/SynchroTerminalRegles.java` |
| Base | `rest/service/mobile/SynchroTerminalService.java` |
| Contrôle et journal | `filter/SynchronisationTerminalFilter.java` (après l'authentification) |
| Routes | `MobileCapacitesRessource` (officine), `MobileSynchronisationRessource` (annonce), `SynchroTerminauxRessource` (menu) |
| Écran | `app/view/terminaux/SynchroTerminaux.js`, `correctifs-affichage.js`, `metro-icones.js`, `app.js` |

Défaut trouvé par les essais : le premier libellé du sous-menu dépassait 100 caractères (`t_sous_menu.str_VALUE`) et
la migration échouait. Corrigé avant le premier commit.

### Tests

| Test | Ce qu'il vérifie | Ancien code | Nouveau code |
|---|---|---|---|
| `SynchroTerminalReglesTest` (cohérence) | refus selon l'officine et l'âge sur 20 000 cas tirés au hasard (graine fixe) ; résultat d'une réponse sur 10 000 cas ; âge à 0 et à 1 ; jamais le texte d'un refus sur une route de patient | — (classe nouvelle) | 7/7 |
| `synchro/test-synchro-terminaux-routes.js` | même officine reçue ; renvoi = déjà reçue ; autre officine 409 sans rien écrire (vente, clé, stock) ; sans en-tête inchangé, sans ligne ; âge 1 h refusé, 0 accepté ; retour fournisseur ; refus métier ; bilan : 11 envois = 11 lignes | 6/24 : la vente de l'autre officine est enregistrée | 24/24 |
| `synchro/test-synchro-terminaux-annonce.js` | annonce relue en base, remplacée, 6 requêtes invalides sans écriture, lectures du menu = base, sans session refusé | route absente | 20/20 (un échec isolé de « rien d'écrit pour les annonces invalides » sur un premier passage juste après le déploiement, non reproduit sur deux passages) |
| `synchro/test-synchro-terminaux-ecran.js` (écran entier) | vrai chemin du menu ; en-tête = base ; 57 envois sur 2 pages = base ligne par ligne ; compteurs ; filtres ; onglet Terminaux = base ; 1280 × 600, 1366 × 768, 1920 × 1080 ; consultation sans écriture | 1/3 : l'écran ne s'ouvre pas | 28/28 |
| Non-régression | `retours/test-mobile-h4-client-ref.js`, `retours/test-annulation-vente-double.js` | — | 15/15, 11/11 |

### Où la donnée apparaît, et qui la compare

- Journal d'un envoi : en base (`t_synchro_terminal`), dans la route du menu et à l'écran. Comparés par le test
  d'écran (ligne par ligne, deux pages) et par le test des routes (champ par champ).
- Annonce d'un terminal : en base, dans la route, à l'écran (onglet Terminaux). Comparés par les tests d'annonce et
  d'écran.
- Traces attendues : une ligne par envoi venu d'une file, aucune sans en-tête, rien d'autre sur un refus (test des
  routes, bilan).

### Reste à décider (utilisateur)

- Opération de A arrivée à B : refus simple (fait), ou la garder à B pour A ?
- Âge maximal : **décidé le 05/12, 72 h par défaut** (voir § 5).
- Réponse de l'équipe mobile aux questions de `SYNCHRONISATIONS_TERMINAUX_EQUIPE_MOBILE.md`.

## 5. Âge maximal à 72 h par défaut (05/12/2026)

Demande de l'utilisateur : 72 h par défaut plutôt que 24 h. Une opération refusée pour son âge sort de la file du
terminal et doit être ressaisie ; 72 h couvrent une fin de semaine, un pont ou une coupure d'un jour.

- `V8.3.0__synchro_age_max_72h.sql` : la valeur livrée (0) devient 72 ; une autre valeur déjà réglée est gardée.
- `SynchroTerminalRegles.ageMax` : paramètre absent, vide, illisible ou négatif : 72 ; 0 réglé exprès : aucune limite.
- Réglage : écran « Gestion des paramétrages », clé `KEY_SYNCHRO_AGE_MAX_HEURES` (saisie au crayon). Relu à chaque
  envoi, sans redéploiement.

| Test | Ancien code | Nouveau code |
|---|---|---|
| `SynchroTerminalReglesTest` (+ `ageMaximalLuDuParametre` : 5 000 valeurs tirées, absent, vide, négatif, décimal, 71 / 72 / 73 h) | ne compile pas | 8/8 |
| `synchro/test-synchro-terminaux-routes.js` (+ 72 h en base, 73 h refusée sans rien écrire, 71 h reçue) | 26/27 : valeur en base « 0 » | 27/27 |
| `synchro/test-synchro-terminaux-ecran.js` (+ en-tête « 72 h » = base) | — | 29/29 |
| `synchro/test-synchro-terminaux-annonce.js` | — | 20/20 |
| Non-régression `retours/test-mobile-h4-client-ref.js` | — | 15/15 |

L'âge maximal apparaît en base, dans la route du menu, dans l'en-tête de l'écran et dans le message du refus
(« plus de 72 heures ») : comparés par les tests d'écran et des routes.
