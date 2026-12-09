# Clementine : produits sous leur seuil qui ne sont pas suggérés

Analyse du 09/12/2026, en lecture seule, sur la copie locale `clementine` (dernière vente le 08/12/2026 à 20:05,
schéma 6.9.35). Code lu à la version de l'officine (commit d'avant `75ff1d469`, 15/09/2026) et sur la tête de
l'intégration (`d791dc7ab`). Les causes sont établies par les données et par la lecture du
code.

## Réponse courte

- **Confirmé : 1 843 produits sont sous leur seuil et ne figurent dans aucune suggestion ni commande en cours.**
  Seuls 18 produits sous seuil sont couverts (6 en suggestion automatique, 12 en suggestion prise en main).
- **Confirmé : le produit cité (CIP 8482872) est dans ce cas.** Stock 3, seuil 9, quatre ventes sous le seuil le
  08/12, aucune ligne de suggestion, aucune commande en cours.
- **Confirmé : le mécanisme de suggestion fonctionne à la vente.** Les 6 produits vendus sous seuil après 19:45 le
  08/12 sont tous en suggestion automatique. Sur les 163 vendus sous seuil avant, 151 ne sont nulle part.
- **Confirmé par le code : un produit retiré d'une suggestion n'y revient qu'à sa prochaine vente.** Supprimer une
  ligne, supprimer une suggestion entière ou supprimer une commande ne recalcule rien.
- **Conséquence la plus grave : un produit en rupture ne revient jamais.** Sans stock, il n'y a pas de vente, donc
  pas de nouvelle suggestion. 1 573 des 1 843 produits ont un stock nul ou négatif.
- **Suspecté : les suggestions automatiques du 08/12 ont été vidées ou supprimées entre 19:30 et 19:45.** La base ne
  garde aucune trace de ces suppressions : je ne peux pas dire qui a fait quoi.
- **Confirmé : l'état affiché sur les fiches est faux pour la plupart des produits.** 2 588 fiches indiquent « en
  suggestion » alors que 18 produits le sont ; 277 indiquent « commande en cours » alors qu'une seule ligne de
  commande est ouverte. C'est le constat fait autrefois sur une autre base.

## Le produit cité : LUMETAR FORTE 80MG/480MG CPR B/6 (CIP 8482872)

| Date | Événement | Stock |
|---|---|---:|
| 23/11 | Dernières ventes de novembre, stock négatif | −3 |
| 08/12 à 08:47 | Commande de 10 (LABOREX-CI) | −3 |
| 08/12 à 08:54 | Réception des 10 | 7 |
| 08/12 à 12:06 | Vente | 6 |
| 08/12 à 14:13 | Vente | 5 |
| 08/12 à 15:33 | Vente | 4 |
| 08/12 à 15:48 | Vente | 3 |
| 08/12 à 20:05 | Fin de la copie : aucune suggestion, aucune commande en cours | 3 |

- Seuil 9, quantité de réapprovisionnement 9, option de l'officine « < » : le produit doit être suggéré dès que son
  stock passe sous 9.
- Dès la réception il est à 7, donc sous le seuil. La réception ne déclenche pas de suggestion : seule la vente de
  12:06 pouvait le faire.
- La fiche indique « en suggestion » (état 1), ce qui laisse penser qu'il y est entré. Il n'y est plus à 20:05.
- Il reviendra à sa prochaine vente, pas avant.

## Ce que fait le logiciel (version de l'officine)

Une suggestion automatique n'est calculée qu'au moment d'un mouvement du produit : vente surtout, et aussi
ajustement, déconditionnement, retrait de périmés. À ce moment-là seulement, le logiciel compare le stock au seuil
(`SuggestionImpl.makeSuggestionAuto`).

Ce qui ne déclenche aucun calcul :

- la réception d'une commande (un produit livré en quantité insuffisante reste sous son seuil sans être suggéré) ;
- la suppression d'une ligne de suggestion (`removeItem`) ;
- la suppression d'une suggestion entière (`deleteSuggestion`) ;
- la suppression d'une commande ou d'une ligne de commande ;
- la modification du seuil sur la fiche.

Autres règles lues dans le code :

- Un produit présent dans une suggestion « prise en main » (ouverte par un utilisateur) redevient suggérable : à sa
  prochaine vente, il entre dans une nouvelle suggestion automatique.
- Un produit présent dans une commande en cours non reçue n'est pas suggéré.
- Les suppressions de suggestion ne sont pas écrites dans le journal des événements (`t_event_log`).

La tête de l'intégration garde la même règle de déclenchement. Elle ajoute la réserve dans le stock comparé au seuil
et le bouton « Nettoyer la suggestion ».

## Mesures sur la base

### Produits sous seuil au 08/12 à 20:05

Produits actifs, suggérables, non déconditionnés, avec un seuil : 10 412. Stock strictement sous le seuil : 1 861.

| Situation | Produits |
|---|---:|
| Dans une suggestion automatique | 6 |
| Dans une suggestion prise en main | 12 |
| Dans une commande en cours | 0 |
| **Nulle part** | **1 843** |

Détail des 1 843 :

| Cas | Produits |
|---|---:|
| Stock nul ou négatif, vendu depuis 30 jours | 583 |
| Stock nul ou négatif, non vendu depuis 30 jours | 990 |
| En stock sous le seuil, vendu depuis 30 jours | 260 |
| En stock sous le seuil, non vendu depuis 30 jours | 10 |

- Ces produits ont représenté 8 616 unités vendues en 30 jours (843 produits vendus).
- 1 392 ont un seuil de 1 : ce sont des produits tombés à zéro.
- 1 511 ont LABOREX-CI comme grossiste.
- Une partie a pu être écartée volontairement par l'officine : la base ne permet pas de distinguer un retrait voulu
  d'une perte.

### Journée du 08/12

169 produits ont eu le 08/12 une dernière vente qui les laisse sous leur seuil.

| Heure de la dernière vente | Produits | En suggestion automatique | En suggestion prise en main | Nulle part |
|---|---:|---:|---:|---:|
| Avant 19:35 | 160 | 0 | 11 | 149 |
| De 19:35 à 19:45 | 3 | 0 | 1 | 2 |
| Après 19:45 | 6 | 6 | 0 | 0 |

Ce que montrent les suggestions présentes dans la base :

- La plus ancienne suggestion automatique date du 08/12 à 19:45:37. Rien d'antérieur n'existe.
- Une suggestion LABOREX-CI prise en main a été créée à 19:35:27 ; 11 de ses 12 lignes ont été créées à la même
  seconde, à 19:42:20, puis modifiées jusqu'à 19:46.
- Aucune commande n'a été créée après 16:21.

Lecture : la suggestion automatique qui contenait les produits vendus dans la journée a disparu entre 19:30 et 19:45,
sans devenir une commande. C'est **suspecté** : la base ne garde pas la trace d'une suppression. À demander à
l'officine : qu'a-t-on fait sur l'écran des suggestions le 08/12 entre 19:30 et 19:45 ?

Le cycle habituel fonctionne par ailleurs : 170 à 240 produits passent sous leur seuil à la vente chaque jour, et 166
produits ont été commandés le 08/12 (17 commandes, de 08:44 à 16:21).

### État affiché sur les fiches

La fiche garde un état de commande (`int_ORERSTATUS`), montré par les écrans de recherche de produits.

| État affiché | Fiches | Réellement en suggestion | Réellement en commande en cours |
|---|---:|---:|---:|
| Aucun | 4 054 | 0 | 0 |
| En suggestion | 2 588 | 18 | 0 |
| Commande en cours | 277 | 0 | 0 |
| Entrée en stock | 3 493 | 0 | 0 |

- L'état n'est pas remis à zéro quand la suggestion ou la commande disparaît.
- Sur le chemin de la vente (services REST), cet état n'est pas lu : il ne bloque pas la suggestion. Les 12 produits
  sous seuil affichés « commande en cours » ne sont donc pas bloqués par lui.
- L'ancien chemin (`suggestionManagement.isOnAnotherSuggestion`) le lit encore. Je n'ai pas tracé quels écrans
  l'appellent à la version de l'officine : effet **suspecté**, non prouvé.
- Aucune commande fantôme sur cette base : une seule commande est ouverte, avec une ligne, et aucune ligne de
  commande ou de suggestion n'est orpheline.

## Ce qui existe déjà : le diagnostic, essayé à l'écran

L'écran des suggestions a un bouton « Diagnostic produit », présent à la version de l'officine. Il a été essayé à
l'écran le 09/12, sur la copie `clementine` migrée (domain4, tête de l'intégration `d791dc7ab`). Test :
`essais/test-diagnostic-suggestion-clementine.js`.

| Essai | Résultat |
|---|---|
| Recherche du CIP 8482872 | Stock 3, seuil 9, « Aucun blocage : sera suggéré à la prochaine vente » |
| Produit coché, « Créer suggestion » | Entré dans la suggestion automatique LABOREX-CI, quantité 15 (9 − 3 + 9) |
| « Produits au seuil non suggérés » | 6 334 produits affichés, pour 1 854 réellement sous leur seuil |
| « Créer suggestion » sans rien cocher | « L'opération a échoué » au bout de 30 s ; le serveur continue |

- **Confirmé : produit par produit, le diagnostic fonctionne.**
- **Confirmé : sa liste ne suit pas le réglage de l'officine.** Elle prend les stocks inférieurs ou égaux au seuil,
  alors que `clementine` est réglée sur « strictement inférieur ». Sur la première page, 11 lignes sur 20 portent
  « Seuil non atteint ».
- **Confirmé : « tout créer » n'est pas utilisable.** L'écran abandonne au bout de 30 secondes, son délai par défaut.
  Le serveur traite toujours la demande 30 minutes plus tard, dans une seule transaction, sans rien avoir enregistré.
  Un utilisateur qui relance empile les traitements.

Le compte d'essai `e2e` a été créé sur la copie `clementine` pour cet essai.

## Pistes de correction

À décider, rien n'est codé :

1. Recalculer la suggestion d'un produit quand sa ligne de suggestion ou de commande est supprimée, et à la réception
   d'une commande qui le laisse sous son seuil.
2. Repasser chaque nuit sur les produits sous seuil qui ne sont nulle part, pour reprendre les ruptures.
3. Écrire dans le journal toute suppression de suggestion ou de ligne (qui, quand, combien de lignes).
4. Remettre à zéro l'état affiché sur la fiche quand la suggestion ou la commande disparaît, et corriger les
   2 588 + 277 fiches fausses.

## Limites

- Seul le diagnostic a été essayé à l'écran, sur la tête de l'intégration. Rien n'a été essayé à la version de
  l'officine.
- Depuis le 09/12 à 01:33, la copie `clementine` est migrée en 8.3.2 : les mesures de ce rapport ont été relevées
  avant.
- La version exacte installée en officine n'est connue que par le schéma (6.9.35) : le code lu est celui du dernier
  commit qui s'arrête à cette migration.
- La cause de la disparition des suggestions du 08/12 n'est pas prouvée.
- Les produits écartés volontairement ne sont pas séparables des autres.

## Fichiers

- `clementine-produits-sous-seuil-non-suggeres.xlsx` (non versé dans Git) : feuille « Sous seuil non suggérés »
  (1 843 produits, triés par ventes sur 30 jours) et feuille « Vendus le 08-12 sous seuil » (169 produits).

## Suite donnée : la liste « Sous seuil, à décider » (09/12)

Codée sur la branche `PRES-/sous-seuil-a-decider-0912` (commits `c03b550f8`, `602137d29`, `5ebb15d28`), essayée sur
cette copie (domain4). Non fusionnée : la fusion passe par la session principale.

- Écran des suggestions : bouton « Sous seuil, à décider (N) », N = produits vendus depuis 30 jours, sous leur seuil,
  dans aucune suggestion ni commande. Sur la copie : 775 vendus depuis 30 jours, 1 776 en tout.
- Trois décisions, confirmées dans le bouton : remettre en suggestion, reporter de 7 à 90 jours, ne plus suggérer.
- Un produit remis va dans la suggestion automatique du grossiste de sa fiche, créée si ce grossiste n'en a pas ;
  jamais dans la suggestion d'origine ni dans une suggestion prise en main. Le pied de la fenêtre nomme la destination.
- La raison est affichée quand elle est connue : retiré d'une suggestion, suggestion supprimée, commande supprimée
  (tracées depuis cette version), en rupture.
- Carte Alertes du pilotage : une ligne avec le même nombre.
- Diagnostic existant : la liste suit maintenant la règle de l'officine et le stock de la vente (1 823 produits au lieu
  de 6 334).
- Test d'écran 31/31 ; relecture Codex et reconfirmation dans
  `docs/notices/codex-sous-seuil-a-decider-0912/RETOUR_CODEX.md` de la branche.
