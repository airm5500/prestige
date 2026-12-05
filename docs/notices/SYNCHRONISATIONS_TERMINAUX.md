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
5. **Âge maximal d'une opération en file** : paramètre `KEY_SYNCHRO_AGE_MAX_HEURES`. À 0 (valeur livrée), aucune
   limite et rien ne change. Au-dessus de 0, une opération dont `X-Saisie-Le` est plus ancienne est refusée (409,
   code `TROP_ANCIENNE`, rien d'écrit). Le pointage garde sa propre limite de 72 h.

### Questions ouvertes (posées à l'utilisateur, recommandation en gras)

- Opération de A arrivée à B : **refus simple, le téléphone la garde et la renvoie à A**. Il faudrait sinon que B
  stocke une opération de A et la transmette, alors que les serveurs ne se parlent pas. Le refus est tout de même
  journalisé à B.
- Limite d'âge d'une opération en file : livrée à 0 (aucune limite). **Recommandation : 72 h, comme le pointage.**
  Une vente saisie il y a plusieurs jours tomberait sur une caisse et un stock déjà clôturés.

## 3. Plan en lots

| Lot | Contenu | Tests |
|---|---|---|
| 1 | Migration V8.2.9 : paramètres, tables, droit, sous-menu. Filtre JAX-RS `SynchronisationTerminalFilter`, avec le refus `AUTRE_OFFICINE`, le refus `TROP_ANCIENNE` et une ligne de journal par envoi. Capacités : `officine`, `synchronisation`. | Unitaire : règles du filtre (en-têtes, âge, résultat). E2E routes : même officine acceptée ; autre officine refusée sans rien écrire (bilan) ; sans en-tête, inchangé ; renvoi = « déjà reçue » ; âge à 0 et à 1. |
| 2 | Route d'état `POST v1/app-vente/synchronisation/etat`. Routes de lecture du menu : journal, valeurs, terminaux. | E2E : annonce relue ; remplacement par appareil ; droits. |
| 3 | Écran ExtJS `SynchronisationsTerminaux`, déclaré dans `correctifs-affichage.js`, avec son icône. | E2E d'écran par le vrai chemin (échoue sur l'ancien code). Rapprochement journal = écran = base. Ergonomie à 1280 × 600, 1366 × 768 et 1920 × 1080. |
| 4 | Note pour l'équipe mobile : en-têtes, codes de refus, conduite à tenir, question sur la liste réelle de la file. | — |

Branche : `PRES-/synchros-terminaux-4a2cfa`. Domaine d'essai : domain9 (16090), base `laborex_v1_db`.
