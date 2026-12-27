# Transmission au mobile : suggestion « réserve » ou « rayon » par scan, CIP ou nom

**Date** : 27/12/2026
**Destinataire** : session mobile.
**Statut** : demande du pharmacien. Toutes les routes du § 3 existent déjà et servent au web : rien à attendre du serveur.
Le § 6 (mobile money) arrive avec la prochaine version du serveur.

---

## 1. Le but

Depuis le téléphone, devant le rayon ou la réserve : créer une suggestion, y ajouter les produits un par un en scannant,
en tapant le CIP ou le nom, corriger une quantité, retirer un produit. Le traitement (déplacer le stock) reste sur le web.

**Aucun stock ne bouge** pendant la saisie : une suggestion est une liste de ce qu'il faut déplacer.

## 2. Les mots

| Mot | Valeur envoyée | Sens |
|---|---|---|
| Suggestion rayon | `RAYON` | remplir le rayon, à partir de la réserve |
| Suggestion réserve | `RESERVE` | ranger en réserve, à partir du rayon |
| Produit géré en réserve | | case « réserve » cochée sur la fiche article : seuls ces produits entrent dans une suggestion |

Toute autre valeur de catégorie est comprise comme `RAYON` par le serveur : toujours envoyer l'une des deux, en majuscules.

## 3. Les routes

Session habituelle (cookie). Droits : `P_TRAITER_RESERVE` ou `P_SM_RESERVE` pour écrire. Sans le droit, le serveur
refuse : ne pas montrer le bouton de création à qui ne l'a pas.

### 3.1 Chercher un produit

`GET v1/reserve/recherche-produits?query=…&start=0&limit=10`

- cherche dans le **nom, le CIP, l'EAN 13 et les codes des grossistes**, seulement parmi les produits gérés en réserve ;
- réponse : `{total, data:[{lgFAMILLEID, intCIP, strNAME, strLIBELLEE, intNUMBERAVAILABLE, intPRICE, intPAF}]}` ;
- `intNUMBERAVAILABLE` est le stock **de la réserve**, pas celui du rayon.

**Après un scan** : un seul résultat → l'ajouter directement ; plusieurs → les montrer et laisser choisir ; aucun →
« Produit inconnu ou non géré en réserve ». Ne jamais prendre le premier résultat au hasard.

### 3.2 Les motifs

`GET v1/suggestion-reserve/motifs?categorie=RAYON` → `[{id, libelle, categorie}]`. Le motif est **obligatoire** à la
création. Préremplir avec le premier de la liste reçue.

### 3.3 Créer

`POST v1/suggestion-reserve/creer`, en-tête `X-Client-Ref: <identifiant unique tiré par le téléphone>`

```json
{ "categorie": "RAYON", "motifId": 1, "commentaire": "", "items": [ { "lg_FAMILLE_ID": "…", "int_QTE": 3 } ] }
```

- Il faut **au moins un produit** : une suggestion vide est refusée. Créer donc la suggestion au premier produit validé.
- Réponse : `{success, lg_SUGGESTION_RESERVE_ID, str_REF, lignes, ignorees, message}`.
- `ignorees` > 0 : des produits n'ont pas été pris. Le dire à l'utilisateur, ne pas l'ignorer.
- Refus : `{success:false, message, code}` avec `code` = `MOTIF_OBLIGATOIRE` s'il manque le motif.

### 3.4 Ajouter un produit

`POST v1/suggestion-reserve/{id}/lignes`, en-tête `X-Client-Ref`

```json
{ "produitId": "…", "quantite": 3 }
```

Attention : ici le produit s'appelle `produitId` et la quantité `quantite`, pas comme à la création.
Réponse : `{success, ligne:{…}}`.

| `code` du refus | Que faire |
|---|---|
| `DEJA_PRESENT` | ouvrir la ligne existante pour changer sa quantité (§ 3.5) |
| `NON_GERE_EN_RESERVE` | afficher le message |
| `SUGGESTION_CLOTUREE` | la suggestion passe en lecture seule |
| `SUGGESTION_OCCUPEE` | un autre poste l'a ouverte : afficher le message, garder la saisie, proposer de réessayer |
| `NON_PROPOSABLE` | afficher le message |

### 3.5 Relire, corriger, retirer

| Action | Route |
|---|---|
| Liste | `GET v1/suggestion-reserve/liste?categorie=RAYON&statut=A_TRAITER&start=0&limit=20` |
| Détail et lignes | `GET v1/suggestion-reserve/{id}` |
| Changer la quantité | `PUT v1/suggestion-reserve/ligne/{detailId}/quantite` avec `{"int_QTE": 5}` |
| Retirer une ligne | `DELETE v1/suggestion-reserve/ligne/{detailId}?motif=…` |

Une quantité **0 retire la ligne**. Le téléphone demande donc une confirmation dans le bouton avant d'envoyer 0.

Champs utiles d'une ligne : `lg_SUGGESTION_RESERVE_DETAIL_ID`, `int_CIP`, `str_NAME`, `int_QTE_PROPOSEE` (calculée par
le serveur), `int_QTE_RETENUE` (celle de l'utilisateur), `int_STOCK_RAYON`, `int_STOCK_RESERVE`, `str_ETAT`.

## 4. Le parcours attendu

1. Deux gros boutons : « Suggestion rayon » et « Suggestion réserve ».
2. Le lecteur est prêt tout de suite ; un champ permet de taper le CIP ou le nom.
3. Produit trouvé : nom, stock en réserve, quantité préremplie à 1, curseur sur la quantité.
4. Validation : la ligne s'ajoute, le lecteur est de nouveau prêt, sans autre geste.
5. Le même produit scanné une deuxième fois ouvre sa ligne ; il n'est jamais compté en double ni ajouté en silence.

## 5. Coupure du réseau

- Rejouer l'envoi avec le **même** `X-Client-Ref` : le serveur rend la même réponse et ne crée rien en double.
- Un nouveau produit = une nouvelle référence. Réutiliser une ancienne ferait perdre le nouveau produit.
- La saisie en attente se voit à l'écran tant que le serveur n'a pas répondu.

## 6. À part : les 4 derniers caractères d'un paiement mobile money

Avec la prochaine version du serveur, la vente peut garder les 4 derniers chiffres ou caractères de la transaction,
pour retrouver plus tard le paiement dans le relevé de l'opérateur.

- Réglage : `GET v1/app-params/value/KEY_CODE_TRANSACTION_MOBILE` ; `"1"` = actif, `"0"` par défaut. Clé absente = inactif.
- Champ : `codeTransaction` dans chaque élément de `reglements` payé par mobile money, à la clôture de la vente.
- On peut envoyer le numéro complet : le serveur garde les 4 derniers caractères, en majuscules, sans espace ni tiret.
- Réglage actif et code de moins de 4 caractères : clôture refusée avec `codeError: "CODE_MOBILE"`.
- Réglage actif et champ absent : la vente du téléphone **passe encore**, pour ne pas bloquer les applications déjà
  installées. L'application doit donc demander elle-même le code quand le réglage est actif.

## 7. À nous confirmer

1. La date prévue pour cette fonction.
2. Si le téléphone doit aussi **traiter** la suggestion (déplacer le stock) : ce n'est pas demandé aujourd'hui.
