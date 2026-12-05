# Pour l'équipe mobile : opérations saisies hors ligne (serveur du 05/12/2026)

Branche serveur : `PRES-/synchros-terminaux-4a2cfa`. Rien n'est cassé côté mobile : aucune route n'est retirée ou
renommée, aucun champ n'est retiré d'une réponse. **Sans les nouveaux en-têtes, le serveur se comporte exactement comme
avant.** Analyse complète : `SYNCHRONISATIONS_TERMINAUX.md`.

## Pourquoi

Un même téléphone saisit hors ligne à l'officine A, se déplace à l'officine B et s'y connecte. En vidant sa file, il
enregistre à B des ventes et des retours saisis à A. Chaque officine a son propre serveur : la clé `X-Client-Ref` ne
protège pas, car B ne l'a jamais vue.

## 1. À la connexion : lire l'identité de l'officine

`GET v1/app-vente/capacites` (session habituelle) annonce maintenant :

```json
{"synchronisation": true, "synchronisationVersion": 1,
 "officine": {"id": "3f2a…(32 caractères hexadécimaux)", "nom": "Pharmacie …"}}
```

- `synchronisation` absent ou `false` : ancien serveur. N'envoyez pas les nouveaux en-têtes.
- Gardez `officine.id` avec chaque opération **au moment où elle est mise en file**, pas au moment de l'envoi.
- L'identifiant est propre à chaque base. Il ne change pas.

## 2. Pour chaque opération envoyée depuis la file : les en-têtes

| En-tête | Valeur | Obligatoire |
|---|---|---|
| `X-Officine` | `officine.id` lu à la connexion **où l'opération a été saisie** | oui, pour être protégé |
| `X-Saisie-Le` | heure de la saisie : ISO avec décalage (`2026-12-05T08:15:30Z`) ou millisecondes depuis 1970 | conseillé |
| `X-Officine-Nom` | `officine.nom` de cette même officine, encodé en URL | facultatif (affiché dans le suivi) |
| `X-Appareil` | empreinte de l'appareil (SHA-256 hexadécimal, comme pour `v1/appareil/nom`) | conseillé |
| `X-Poste` | nom de l'appareil (déjà envoyé) | conseillé |
| `X-Client-Ref` | clé anti-doublon (déjà envoyée) | oui, comme avant |

Pour `add-lot` et `retourfournisseur/add-item`, envoyez aussi `X-Client-Ref`, même si `clientEventId` est déjà dans le
corps : sans lui, le suivi ne sait pas reconnaître un renvoi (« déjà reçue »).

N'envoyez pas `X-Officine` ni `X-Saisie-Le` sur une opération faite en ligne : elle serait comptée comme une
synchronisation dans le suivi (aucun autre effet).

## 3. Les réponses

| Cas | Statut | Corps | Conduite à tenir |
|---|---|---|---|
| Même officine | comme avant | réponse habituelle de la route | retirer de la file si `success` |
| Renvoi d'une clé déjà reçue | comme avant | la première réponse (`X-Client-Ref`) | retirer de la file |
| **Autre officine** | **409** | `{"success": false, "code": "AUTRE_OFFICINE", "garder": true, "msg", "msgAppli", "synchronisation": true}` | **garder l'opération** ; afficher `msgAppli` ; ne pas relancer à ce serveur ; la renvoyer quand le téléphone est connecté à l'officine dont l'identifiant est `X-Officine` |
| **Trop ancienne** (plus vieille que l'âge maximal de l'officine : 72 h par défaut, réglable, 0 = aucune limite) | **409** | `{"success": false, "code": "TROP_ANCIENNE", "garder": false, "msg", "msgAppli", "synchronisation": true}` | sortir l'opération de la file, la montrer à l'utilisateur comme « non enregistrée, à reprendre à la main » |
| `X-Officine` mal formé (autre chose que lettres, chiffres, tiret ; 40 au plus) | 409 | `AUTRE_OFFICINE` | même conduite : le serveur ne peut pas prouver que c'est la même officine |
| Heure du serveur fausse | 423 | `horlogeBloquee` (inchangé) | garder, renvoyer plus tard |

Dans tous les cas de refus 409, **rien n'est écrit** sur le serveur : ni vente, ni stock, ni caisse, ni clé.

## 4. À chaque connexion : annoncer la file

`POST v1/app-vente/synchronisation/etat` (session habituelle), en-têtes `X-Appareil` (ou à défaut `X-Poste`) et
`X-Officine` de l'officine où le téléphone vient de se connecter :

```json
{"enAttente": 4, "plusAncienne": "2026-12-05T07:10:00Z", "parType": {"VENTE": 3, "RETOUR_FRS": 1}}
```

- `enAttente` : entier de 0 à 100 000, **0 aussi** quand la file est vide (le menu montre alors que le terminal est à
  jour).
- `plusAncienne` : heure de saisie de la plus ancienne opération en attente (facultatif).
- `parType` : nombre par type (facultatif). Clés en majuscules (`VENTE`, `ANNULATION_VENTE`, `RETOUR_FRS`,
  `RECEPTION_BL`, `AJUSTEMENT`, `ORDONNANCE_CLIENT`, `RESERVE`, `POINTAGE`, `PAIEMENT`, `INVENTAIRE`…), 20 types au plus.
- Seulement des nombres et des heures : jamais le contenu des opérations.
- Réponse 200 `{"success": true, "officine": {"id"}, "memeOfficine": true|false|null}`. `memeOfficine: false` : la
  file contient des opérations d'une autre officine ; le menu du serveur le signale.
- 400 `REQUETE_INVALIDE` (ni appareil ni poste, `enAttente` absent ou hors bornes) ; 404 `INDISPONIBLE` (ancien
  serveur) : ne rien faire.

## 5. Ce que voit l'officine

Menu « Synchronisations des terminaux » (MENU PHARMACIEN) :

- chaque envoi venu d'une file, avec l'appareil, l'utilisateur, l'heure de saisie, l'heure de réception et le résultat
  (reçue, déjà reçue, refusée avec son motif) ;
- l'état annoncé par chaque terminal à sa dernière connexion.

## 6. Questions à l'équipe mobile

1. **Liste réelle de la file hors ligne** : quelles opérations le téléphone met-il en file aujourd'hui ? Merci de
   donner la route exacte de chacune. L'utilisateur pense « ventes et retours ». Le serveur, lui, sait rejouer sans
   doublon les opérations listées dans `SYNCHRONISATIONS_TERMINAUX.md` (§ 1.2).
2. La file garde-t-elle l'officine de saisie (identifiant du serveur, ou au moins son adresse) ? Si oui,
   `X-Officine` est simple à ajouter.
3. Une opération refusée `AUTRE_OFFICINE` peut-elle rester en file pendant des jours sans bloquer les suivantes ?
4. L'heure de saisie est-elle gardée dans la file ? Sinon, `X-Saisie-Le` ne peut pas être envoyé, et la limite d'âge
   ne s'applique pas.
5. La file se vide-t-elle **toute seule au retour du réseau**, ou l'utilisateur doit-il la lancer ? Le serveur
   n'attend aucune validation : il enregistre chaque envoi dès réception. Souhait de l'officine : envoi automatique
   dès que la connexion revient, sans action de l'utilisateur, avec le nombre d'opérations en attente visible et les
   refus montrés (`msgAppli`).
