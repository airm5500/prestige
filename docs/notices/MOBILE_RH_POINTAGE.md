# Application de pointage : appareil autorisé et demandes RH

Plan du 03/12/2026, point 21. Cette notice est destinée à la session de l'application mobile (« Prestige Pointage »).
Elle décrit ce que le serveur Prestige attend et renvoie. Rien d'autre n'est demandé à l'application.

## 1. Résumé

| Sujet | Règle |
|---|---|
| Connexion | Tout utilisateur actif peut se connecter, sans changement : `POST v1/user/auth` (session cookie), ou `POST v1/mobile/connexion` (jeton). |
| Appareil | Il est **obligatoire** pour pointer. L'application envoie l'identifiant de l'appareil à chaque appel `v1/rh/moi*` (en-tête `X-Appareil`). |
| Nouvel appareil | Il est enregistré au premier appel et arrive **« en attente »** : l'utilisateur est connecté, mais il ne peut pas pointer. |
| Autorisation | Le responsable autorise l'appareil dans Prestige (Ressources humaines, onglet « Pointage mobile », bouton « Autoriser »). |
| « Déconnecter tous les téléphones » | Chaque appareil autorisé repasse **en attente**. Chacun doit être autorisé de nouveau avant de pointer. |
| Appareil retiré | La connexion `v1/mobile` est refusée et le pointage aussi, jusqu'à la réactivation. |
| Demandes RH | L'utilisateur fait **ses propres** demandes (permission, congé…) **sans choisir de personne**. Il voit ses demandes en cours et traitées, avec leur résultat. |

Les téléphones déjà enregistrés et actifs avant la mise à jour restent autorisés.

## 2. Identifiant de l'appareil

- **`X-Appareil`** : identifiant stable de l'appareil, 80 caractères au plus. C'est la même valeur que le champ
  `appareil` de `v1/mobile/connexion`. Exemple : l'empreinte `SHA-256(ANDROID_ID + paquet)` déjà utilisée pour
  `v1/appareil/nom`. Elle ne doit pas changer d'une connexion à l'autre : un nouvel identifiant correspond à un nouvel
  appareil, qui devra être autorisé.
- **`X-Appareil-Nom`** (facultatif) : nom lisible de l'appareil, 80 caractères au plus. Exemple : « Samsung A15 de la
  caisse ». Il est affiché au responsable dans la liste des téléphones.

Ces deux en-têtes sont à envoyer sur **tous** les appels `v1/rh/moi`, `v1/rh/moi/pointages` et `v1/rh/moi/demandes`.
Sur `v1/mobile/*`, l'appareil est déjà connu par le jeton.

## 3. État de l'appareil : `GET v1/rh/moi`

Avec la session, et les en-têtes `X-Appareil` et `X-Appareil-Nom`. Le corps est le même qu'avant, avec un objet
`appareil` en plus. `GET v1/mobile/moi` et la réponse de `POST v1/mobile/connexion` portent le même objet.

```json
{
  "success": true,
  "utilisateur": {"id": "…", "login": "awa", "nom": "Awa K."},
  "employe": {"id": "…", "matricule": "E012", "nom": "KONE Awa"},
  "droits": {"pointage": true, "photos": false},
  "pointage": {"qr": true, "gps": false},
  "appareil": {
    "enregistre": true,
    "statut": "EN_ATTENTE",
    "autorise": false,
    "message": "Votre téléphone attend l'autorisation de l'officine : demandez au responsable de l'autoriser (Ressources humaines, onglet « Pointage mobile »)."
  }
}
```

| `appareil.statut` | `autorise` | Écran à montrer |
|---|---|---|
| `ACTIF` | `true` | Le bouton « Pointer » est actif. |
| `EN_ATTENTE` | `false` | Bandeau orange avec `message`, bouton « Pointer » grisé, bouton « Vérifier de nouveau » (rappelle `GET v1/rh/moi`). |
| `REVOQUE` | `false` | Bandeau rouge avec `message`. |
| `null` (`enregistre: false`) | `false` | `X-Appareil` absent : l'application doit l'envoyer. |

`droits.pointage` garde son sens d'avant : un employé est rattaché au compte, et le pointage mobile est activé à
l'officine. Le pointage n'est possible que si **`droits.pointage` et `appareil.autorise`** sont vrais tous les deux.

## 4. Pointer : `POST v1/rh/moi/pointages`

Les en-têtes `X-Appareil` et `X-Client-Ref` sont obligatoires. Le corps ne change pas :
`{sens?, code?, latitude?, longitude?, precision?, motif?}`.

Nouveau refus (HTTP 200), avant tous les contrôles d'avant (QR, position, 2 minutes) :

```json
{"success": false, "msg": "Votre téléphone attend l'autorisation de l'officine : …", "message": "…", "appareil": "EN_ATTENTE"}
```

`appareil` vaut `EN_ATTENTE`, `REVOQUE` ou `null` (aucun appareil reçu, ou appareil inconnu). Rien n'est enregistré.
Afficher `msg` tel quel. `POST v1/mobile/pointages` suit la même règle.

## 5. Mes demandes RH

Ce sont les mêmes demandes que l'écran Ressources humaines de Prestige (onglet « Absences »). Le responsable les valide
ou les refuse là, avec le droit « valider les congés ». Aucun droit RH n'est demandé à l'utilisateur : la session
suffit, et il ne voit que ses demandes, celles de **son** employé.

### 5.1 Lister : `GET v1/rh/moi/demandes`

Fenêtre : un an en arrière, un an en avant.

```json
{
  "success": true,
  "enCours": [
    {"id": "…", "type": "PERMISSION", "debut": "2026-12-10", "fin": "2026-12-10", "demiJournee": "APRES_MIDI",
     "motif": "Rendez-vous médical", "statut": "DEMANDE", "resultat": "En attente", "jours": 0.5,
     "demandeLe": "2026-12-03 09:12", "demandePar": "Awa KONE", "decidePar": "", "decideLe": "", "employe": "KONE Awa"}
  ],
  "traitees": [
    {"id": "…", "type": "CONGE", "debut": "2026-11-02", "fin": "2026-11-06", "demiJournee": "", "motif": "",
     "statut": "VALIDE", "resultat": "Validée", "jours": 5, "demandeLe": "2026-10-20 08:30",
     "decidePar": "Jean TRAORE", "decideLe": "2026-10-21 11:02", "employe": "KONE Awa"}
  ],
  "types": ["CONGE", "PERMISSION", "REPOS", "MALADIE", "AUTRE"],
  "demiJournees": ["MATIN", "APRES_MIDI"]
}
```

- `enCours` : statut `DEMANDE`, de la plus récente à la plus ancienne.
- `traitees` : statut `VALIDE` (« Validée ») ou `REFUSE` (« Refusée »), de la plus récemment décidée à la plus
  ancienne. La décision est donnée par `decidePar` et `decideLe`.
- Compte non rattaché à un employé actif : `{success:false, msg}`.

### 5.2 Demander : `POST v1/rh/moi/demandes`

Les en-têtes `X-Client-Ref` (une demande, une seule fois) et `X-Appareil` sont attendus. Corps :

```json
{"type": "PERMISSION", "debut": "2026-12-10", "fin": "2026-12-10", "demiJournee": "APRES_MIDI", "motif": "Rendez-vous médical"}
```

- `type` : une valeur de `types`. Libellés à afficher :
  - `CONGE` : Congé ;
  - `PERMISSION` : Permission ;
  - `REPOS` : Repos ;
  - `MALADIE` : Maladie ;
  - `AUTRE` : Autre.
- `debut`, `fin` : dates `AAAA-MM-JJ`, avec `fin ≥ debut`.
- `demiJournee` : facultatif, `MATIN` ou `APRES_MIDI`, seulement si `debut = fin`.
- `motif` : facultatif, 250 caractères au plus.
- **Ni `employeId` ni `id` ne sont lus** : la demande va toujours à l'employé de la session, et elle est toujours
  nouvelle.

Réponse : `{success:true, id, message:"Demande enregistrée : elle attend d'être validée."}`. Refus (200,
`success:false`, `msg`) :
- type inconnu ;
- dates absentes ou inversées ;
- demi-journée sur plusieurs jours ;
- motif trop long ;
- chevauchement avec une demande non refusée (« Chevauche une absence déjà saisie : … »).

### 5.3 Retirer une demande en attente : `DELETE v1/rh/moi/demandes/{id}`

Seule une demande de l'utilisateur encore en attente (`DEMANDE`) peut être retirée. Sinon : `{success:false, msg}`.
Dans l'écran, la confirmation se fait dans le bouton lui-même : un premier appui affiche « Confirmer le retrait ? »,
le second retire la demande. Aucune fenêtre surgissante.

## 6. Écrans conseillés

1. **Accueil** : le nom, l'état de l'appareil (bandeau, voir §3), le bouton « Pointer », et le bouton « Mes demandes »
   avec le nombre de demandes en cours.
2. **Mes demandes** : deux onglets.
   - « En cours » : type, dates, demi-journée, motif, « En attente », et un bouton « Retirer ».
   - « Traitées » : type, dates, résultat (Validée en vert, Refusée en rouge), décidée par, le.
3. **Nouvelle demande** : type (liste), du, au, demi-journée (si un seul jour), motif, puis « Envoyer ». Aucun choix
   de personne. Après l'envoi, retour à « En cours », qui est rechargé.

## 7. Refus communs

- Session absente ou expirée : **401** → reconnecter.
- Refus métier : **200** `{success:false, msg}` → afficher `msg`.

## 8. Côté Prestige (pour information)

- Ressources humaines, onglet « Pointage mobile », grille « Téléphones enregistrés » :
  - colonnes : utilisateur, appareil, enregistré le, dernière activité, statut (autorisé / en attente / retiré),
    autorisé par et le, action ;
  - boutons d'action : « Autoriser » et « Retirer » pour un appareil en attente, « Retirer » pour un appareil
    autorisé, « Réactiver » pour un appareil retiré ;
  - le titre indique le nombre d'appareils en attente.
- « Déconnecter tous les téléphones » : tous les jetons sont invalidés, et les appareils autorisés repassent en
  attente.
- Données en base :
  - `t_mobile_terminal` : statut `ACTIF`, `EN_ATTENTE` ou `REVOQUE`, avec `autorise_par` et `autorise_le` (migration
    V8.2.1) ;
  - demandes : `t_absence`, avec le nouveau type `PERMISSION`.
