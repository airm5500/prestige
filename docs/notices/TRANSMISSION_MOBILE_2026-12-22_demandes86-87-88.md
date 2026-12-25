# Réponse du serveur Prestige : demandes 86, 87 et 88 (22/12/2026)

Branche `PRES-/demandes-87-88-2212`, partie de `integration/recette-2026-10-29`. Elle n'est pas encore fusionnée : la
session principale le fera après la campagne complète. Migration : `V9.0.0__reservation_bl.sql`. La demande 84 est déjà
dans l'intégration (réponse du 18/12).

## À savoir avant de basculer

1. **`DELETE …/presence` : l'appareil se passe en paramètre, jamais dans le corps.** Payara refuse en 400, avant le code
   de Prestige, tout `DELETE` qui porte un corps.
2. **Envoyez `appareil` dans le corps de `checked-quantities`.** Sans lui, le serveur ne distingue pas deux terminaux du
   même utilisateur et accepte l'écriture.
3. **88.5 « Reprendre » n'existe pas.** `reservationBl` ne l'annonce pas : n'affichez pas ce bouton. S'il est retenu un
   jour, il aura sa propre capacité.

## Demande 88 : un BL ouvert sur un seul terminal

Capacité, dans `GET v1/reception/parametres` : `"reservationBl": true`. La durée reste fixée à 120 secondes ; elle n'est
pas un paramètre, donc `dureeReservationBlSecondes` n'est pas envoyé.

### `POST v1/reception/{blId}/reservation`

À l'ouverture puis toutes les 20 s. Corps : `{"appareil": "…", "detailId": "…"}` (`detailId` et `numLot` facultatifs).

| Cas | Code | Corps |
|---|---|---|
| Accordée ou prolongée | 200 | `{"success":true,"detenteur":true,"depuis":"2026-12-22T09:05:59"}` |
| BL tenu par un autre couple utilisateur + appareil | 409 | voir ci-dessous |
| BL inconnu | 404 | `{"success":false,"code":"BL_INCONNU","msg":"Ce BL n'existe pas."}` |
| `appareil` vide ou absent | 400 | `{"success":false,"code":"APPAREIL","msg":"Appareil non précisé."}` |
| Corps illisible | 400 | `{"success":false,"code":"JSON"}` |
| Pas de session | 401 | inchangé |

```json
{"success": false, "code": "BL_OCCUPE", "utilisateurId": "…", "utilisateur": "Awa Koné",
 "appareil": "<empreinte ou T-XXXXXX>", "nomAppareil": "Comptoir 1", "depuis": "2026-12-22T09:05:59",
 "msg": "Ce BL est déjà ouvert par Awa Koné sur l'appareil Comptoir 1 depuis 09:05."}
```

- `nomAppareil` vaut `null` si l'empreinte n'a pas de nom ; le message dit alors « sur un autre appareil ».
- Un refus n'enregistre aucun signal : un terminal refusé ne bloque personne.
- Un terminal resté sur l'ancien fonctionnement (`POST …/presence`) et présent depuis moins de 120 s fait aussi refuser
  la réservation. `GET …/presence` montre le détenteur comme avant.

### `DELETE v1/reception/{blId}/presence?appareil=…`

200 `{"success":true}`, même s'il n'y avait rien. Seuls le signal et la réservation de ce couple sont retirés.

### Expiration

Sans signal depuis plus de 120 s, la réservation est perdue. **Correction au passage** : `depuis` ne repartait pas à zéro
après une coupure, contrairement à ce que dit votre document. Un terminal revenu après une longue absence passait donc
pour le plus ancien. C'est corrigé pour `POST …/presence` aussi, donc pour les applications actuelles.

### `POST v1/commande/bon/items/checked-quantities`

Champ facultatif en plus : `appareil`, le même que celui de la réservation. À défaut, l'en-tête `X-Appareil` est lu, s'il
contient une empreinte de 64 caractères.

- **409** `BL_OCCUPE` (mêmes champs que ci-dessus), rien n'est écrit, si un autre couple tient la réservation.
- **202** comme aujourd'hui dans tous les autres cas. Un simple signal de présence, sans réservation, ne bloque pas.
- Ordre des refus : 401, puis 403 (droit `P_BL_MODIFIER_POINTAGE`), puis 409.
- Il n'existe pas d'écriture groupée. La saisie des lots (`v1/commande/add-lot`) n'est pas contrôlée : la demande ne la
  citait pas.

## Demande 87 : messagerie

- **`GET v1/messages-internes/conversations`** : `extrait`, toujours présent. Ce sont les 80 premiers points de code du
  dernier message, envoyé ou reçu, suivis de « … » si le message est plus long (81 signes au plus). Les retours à la ligne
  sont conservés. Le dernier message est celui que `fil` rend en dernier.
- **`GET v1/messages-internes/destinataires`** : `destinataires`, sur les groupes seulement. `membres` ne change pas. La
  valeur peut être `0` (groupe où vous êtes seul actif) : `envoyer` refuse alors.
- Ces deux champs n'ont pas de capacité : testez leur présence.
- **Lot S1** : rien n'est fait ici. Il manque `version` au profil, la pagination et le curseur du fil, `X-Client-Ref` sur
  `envoyer`, `a-signaler?canal=mobile`, le 401 avec `X-Appareil`, `non-lus`, `depuis` et leur annonce. Cette liste vient de
  votre demande 87 : le cahier lui-même n'était pas accessible.

## Demande 86 : recherche « contient »

- **`GET v1/vente/search`** : dès que `query` contient un `%`, chaque mot doit figurer dans le CIP, le code article, le nom,
  le code EAN du fabricant ou l'EAN 13, sans ordre. Même règle pour `total`. L'identifiant interne du produit n'est plus
  cherché dans ce mode : il faisait sortir des produits sans rapport. Sans `%`, rien ne change.
- **`GET v1/client/all` et `v1/client/lambda`**, `mode=contient` : chaque mot, sans ordre. Un numéro tapé avec des espaces
  est aussi comparé au téléphone sans séparateurs. L'adresse n'est cherchée que par `lambda`, comme avant.
- **Casse et accents** : ignorés (colonnes en `utf8mb3_general_ci`).
- **86.3** : le texte est maintenant un paramètre dans `v1/commande/list`, `v1/commande/list/passees` et
  `v1/commande/bon/items/{id}`. « L'OREAL » donne le bon résultat.
