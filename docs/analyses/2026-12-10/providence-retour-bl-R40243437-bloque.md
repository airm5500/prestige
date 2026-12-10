# Providence : retour fournisseur refusé sur le BL R40243437

Copie `providence` chargée le 10/12/2026 à 09 h 28. Lecture seule, rien n'a été modifié.

## Message obtenu

« Quantité à retourner (3) supérieure à ce qui reste à retourner sur ce BL : 3 reçue(s), 3 déjà retournée(s) par
d'autres retours. »

## Ce que contient la base

BL R40243437, clos le 09/12/2026 à 17 h 09. Quatre retours y sont rattachés, tous à l'état `is_Process` (en saisie),
aucun validé, aucun mis en attente (`dt_ATTENTE` vide), rien n'est sorti du stock :

| Retour | Créé le 10/12 à | Lignes | Boîtes |
|---|---|---|---|
| 12143258 | 08 h 12 | 2 | 4 (dont les 3 boîtes du produit reçu par 3) |
| 34161495 | 08 h 34 | 0 | |
| 37317038 | 08 h 37 | 0 | |
| 48391592 | 08 h 48 | 0 | |

Dans toute la base : 19 retours validés, 5 en saisie (le cinquième, 35543875, du 04/12, sans ligne).

## Cause

`RetourFournisseurServiceImpl.controlerPlafond` additionne les boîtes de la même ligne de BL portées par tous les
autres retours, sauf ceux à l'état `delete`. Un retour seulement commencé (`is_Process`) compte donc comme un retour
fait. Le retour 12143258, jamais validé, réserve les 3 boîtes : tout nouveau retour de ce produit sur ce BL est refusé.

Deux défauts voisins dans la même règle :

- un retour abandonné (`is_Abandoned`) ou refusé (`is_Refused`) compte lui aussi : seul `delete` est écarté ;
- le message dit « déjà retournée(s) » alors que rien n'est retourné.

## Pourquoi un essai non validé reste en base

L'écran enregistre chaque ligne dès « Ajouter » (`v1/retourfournisseur/new` puis `add-item`), avec l'état
`is_Process`. Le bouton « Retour » de l'écran revient à la liste sans rien retirer. Le bouton « Abandonner » ne
s'applique qu'à un retour refusé. Rien ne retire donc un retour commencé puis quitté.

Les en-têtes sans ligne : `removeItem` retire la ligne et laisse l'en-tête. C'est une voie possible ; l'origine exacte
des trois en-têtes vides de 08 h 34 à 08 h 48 n'est pas établie (la création refusée, elle, annule tout).

## Suggestions de commande

Même constat : 4 suggestions à l'état `is_Process` (151 lignes), créées le 03/12 entre 18 h 48 et 18 h 56, à côté de
7 en attente (`pending`) et 2 automatiques.

## Contournement immédiat

Rouvrir le retour 12143258 dans la liste des retours : il porte déjà les 3 boîtes. Le valider, ou en retirer la ligne.

## Point à trancher avant correction

L'application mobile relit les retours en préparation (`v1/retourfournisseur/en-preparation`, demande D15). Retirer de
la base tout retour non mis en attente supprime cette reprise sur mobile.
