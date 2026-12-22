# Demande 89 : contrat définitif du serveur (seconde réponse)

Pointage BL, explication des écarts gardée sur le serveur. Ce document remplace notre première réponse.
Le serveur est écrit et n'est pas encore livré : la capacité ci-dessous vous dira quand il l'est.

## 1. À confirmer de votre côté : le nom de la capacité

`GET v1/reception/parametres` annonce **`"explicationsEcartsV2": true`**, et non `explicationsEcarts`.

Raison : d'après votre réponse, la 5.19.0 ne distingue pas encore `409 BL_OCCUPE` de `409 BL_CLOS`. Nous en déduisons
qu'elle pourrait effacer une explication gardée sur le terminal quand le BL est tenu ailleurs. Or elle bascule dès que
`explicationsEcarts` est annoncée. Avec le nouveau nom, seule votre prochaine version bascule ; la 5.19.0 continue de
garder ses explications sur le terminal, sans rien perdre.

Si cette déduction est fausse, dites-le-nous : nous pouvons annoncer aussi `explicationsEcarts`.

## 2. Routes

```
GET    v1/reception/{blId}/explications
       200 {success:true, data:[{detailId, motif, detailConfonduId|null, commentaire, auteur, le}]}

PUT    v1/reception/{blId}/explications/{detailId}              X-Client-Ref
       corps {motif, detailConfonduId?, commentaire?, appareil?}
       200 {success:true, blId, data:{detailId, motif, detailConfonduId|null, commentaire, auteur, le}}

DELETE v1/reception/{blId}/explications/{detailId}?appareil=…   X-Client-Ref, sans corps
       200 {success:true, blId, detailId}     (aucune explication : 200 aussi)
```

- Une explication au plus par ligne ; `PUT` crée ou remplace.
- **Modifiable et effaçable après l'entrée en stock.** Il n'y a ni `BL_CLOS`, ni `pointageClos`.
- `commentaire` : `""` s'il est vide. `auteur` (prénom nom) vient de la session et `le` (`2026-12-22T21:05:09`) de
  l'heure du serveur ; envoyés dans le corps, ils sont ignorés.
- `detailConfonduId` : facultatif, avec `CONFUSION` seulement ; ignoré pour les autres motifs.

## 3. Commentaire

- 200 caractères au plus, comptés après nettoyage ; au-delà : 400, rien n'est enregistré, rien n'est tronqué.
- Nettoyage : retours à la ligne et caractères de contrôle remplacés par une espace, espaces répétées réduites, émojis
  retirés. Un commentaire fait seulement d'émojis : 400. Affichez le texte rendu par la réponse.
- Il n'est jamais écrit dans les journaux du serveur.

## 4. Refus

Toujours en JSON `{success:false, code, msg}` ; `msg` s'affiche tel quel (il manque au 401 `SESSION`).

| HTTP | `code` | Cas |
|---|---|---|
| 401 | `SESSION` | session absente |
| 403 | (`interdit:true`) | droit `P_BL_MODIFIER_POINTAGE` manquant, pour écrire et effacer ; la lecture reste permise |
| 404 | `BL_INCONNU`, `LIGNE_INCONNUE` | BL inconnu ; ligne inconnue ou d'un autre BL |
| 400 | `MOTIF`, `LIGNE_CONFONDUE`, `COMMENTAIRE`, `JSON`, `CLIENT_REF` | valeur refusée ; clé de plus de 64 caractères |
| 409 | `BL_OCCUPE` | BL tenu par un autre terminal ; mêmes champs qu'à la demande 88 ; rien n'est écrit |
| 409 | `CLIENT_REF` | clé déjà utilisée pour un autre BL, une autre ligne ou une autre opération |
| 500 | `ECHEC` ou aucun | rien n'est enregistré ; renvoyez avec la même clé |

**N'effacez la copie du terminal que sur un 200.** Un échec ne répond jamais 200.

## 5. `X-Client-Ref` et `appareil`

- Même clé, même ligne : la première réponse est rendue à l'identique, rien n'est rejoué, même si l'explication a changé
  depuis. Un refus ne consomme pas la clé. Les clés sont gardées 90 jours.
- `appareil` : le même identifiant que pour la réservation. S'il manque, le même utilisateur est accepté, un autre
  utilisateur est refusé tant que le BL est tenu.

## 6. Côté web

Écran « Etat de contrôle Achats », détail d'un BL : colonne « Motif » (motif, produit confondu, commentaire, auteur,
heure) et filtre « Lignes expliquées seulement ». L'édition de contrôle en PDF ajoute une section « Remarques du
pointage ». Les trois n'apparaissent que si le BL porte au moins une explication.

`t_reception_anomalie` et les routes D13 ne changent pas.
