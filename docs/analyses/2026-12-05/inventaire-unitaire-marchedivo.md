# Marché Divo : rattrapage de l'inventaire unitaire, rejoué sur la base du 04/12

Rapport du 05/12/2026. Copie locale `marchedivo` rechargée : dernière vente le 04/12/2026 à 18:55, schéma 5.9.6.
La copie n'a pas été modifiée. Le script a été rejoué sur une base jetable (cinq tables copiées), supprimée ensuite.
Ce rapport complète celui du 01/12 (`docs/analyses/2026-12-01/inventaire-unitaire-marchedivo.md`), qui décrit le défaut.

Inventaire : `16102712212465976322`, « Review annul », type unitaire, créé le 27/10/2026 à 12:21, clôturé le
30/10/2026 à 20:53.

## Réponse courte

- **Le rattrapage n'a toujours pas été joué en officine** au 04/12 : aucune table de trace, aucun ajustement de
  rattrapage.
- **Le script donne le même résultat que le 01/12** : 939 produits repérés, 938 corrigés, 1 exclu, −304 unités.
- **Rien de nouveau ne s'oppose à l'exécution** : depuis le 01/12, aucun de ces produits n'a reçu d'ajustement ni
  d'inventaire, et aucun inventaire n'a été créé ou clôturé.
- **Un point nouveau, à connaître avant de lancer** : sur une base dont les statistiques ne sont pas calculées, la
  première étape du script peut durer plus de dix minutes au lieu de trois secondes (voir « Durée »).

## Résultat de l'essai

| Contrôle | 04/12 | 01/12 |
|---|---:|---:|
| Produits repérés | 939 | 939 |
| Corrigés | 938 | 938 |
| Exclus | 1 | 1 |
| Unités nettes rendues | −304 | −304 |
| Ajustements négatifs écrits (type 07) | 654 (−1 204) | 654 (−1 204) |
| Ajustements positifs écrits (type 08) | 284 (+900) | 284 (+900) |
| Écarts au contrôle final | 0 | 0 |
| Stock total de l'officine | 28 313 → 28 009 | 28 613 → 28 309 |
| Stocks négatifs sur ces produits | 24 → 23 | 24 → 22 |
| Stocks négatifs de toute l'officine | 73 → 72 | non relevé |
| Valeur de l'écart au prix d'achat du jour | 624 493 F | 624 336 F |
| Second lancement | refusé | refusé |
| Durée du script | 3 secondes | non relevée |

Les ajustements sont datés du jour d'exécution (05/12 pour cet essai).

Détail des stocks négatifs sur les 938 produits corrigés :

- 22 produits négatifs aujourd'hui redeviennent nuls ou positifs ;
- 21 produits nuls ou positifs aujourd'hui deviennent négatifs ;
- 2 restent négatifs.

Les 23 produits négatifs après correction sont à compter : leur stock réel n'est pas connu. Ils se repèrent dans le
classeur en filtrant la colonne « Stock après rattrapage ».

Le produit exclu est le même : CIP 2010668D, ajusté à la main le 12/11. À vérifier à la main.

## Valorisation du stock avant et après

Stock de toute l'officine (9 269 lignes), aux prix et au stock du 04/12. Calcul en lecture seule.

| | Avant | Après | Différence |
|---|---:|---:|---:|
| Unités en stock | 28 313 | 28 009 | −304 |
| Valeur au prix d'achat | 66 219 913 F | 65 582 820 F | −637 093 F |
| Valeur au prix de vente | 92 895 155 F | 92 064 598 F | −830 557 F |

Ces totaux comptent les stocks négatifs en valeur négative. En les comptant à zéro :

| | Avant | Après | Différence |
|---|---:|---:|---:|
| Valeur au prix d'achat | 66 607 164 F | 65 892 785 F | −714 379 F |
| Valeur au prix de vente | 93 481 896 F | 92 529 483 F | −952 413 F |

Décomposition de la différence au prix d'achat, sur les 938 produits corrigés :

- stocks baissés (654 produits) : −2 690 670 F ;
- stocks remontés (284 produits) : +2 053 577 F.

Les 624 493 F du tableau de l'essai portent sur les 939 produits, produit exclu compris. Les 637 093 F portent sur
les 938 réellement corrigés ; la différence de 12 600 F est le produit exclu.

## Pourquoi le rattrapage fait baisser le stock

L'erreur a surtout gonflé le stock : le rattrapage retire ce qui a été ajouté à tort.

La clôture n'a pas mis les produits à zéro. Elle les a ramenés à leur stock du 27/10, jour de création de
l'inventaire. Or du 27 au 30/10 ces produits ont surtout été vendus (1 410 ventes contre 309 entrées). Leur stock
réel du 30/10 était donc le plus souvent plus bas que celui du 27/10, et la clôture l'a remonté.

Produit vendu (cas le plus fréquent) :

1. 27/10 : stock de 10.
2. 27 au 30/10 : 3 ventes, le stock réel est de 7.
3. 30/10, clôture : le logiciel remet 10. Il y a 3 unités en machine qui n'existent pas en rayon.
4. Rattrapage : −3.

Produit livré (cas inverse) :

1. 27/10 : stock de 2.
2. 28/10 : entrée de 5, le stock réel est de 7.
3. 30/10, clôture : le logiciel remet 2. Il manque 5 unités en machine.
4. Rattrapage : +5.

| Effet de la clôture | Produits | Unités | Rattrapage |
|---|---:|---:|---|
| Stock remonté à tort (produits surtout vendus) | 654 | +1 204 | à retirer |
| Stock baissé à tort (produits surtout livrés) | 285 | −903 | à rendre |
| Net | 939 | +301 en trop | −304 sur les 938 corrigés |

Le rattrapage ne fait pas perdre de stock : il retire des unités qui n'existent que dans la machine. Les 637 093 F
en moins correspondent à un stock que l'officine n'a pas en rayon.

La feuille « 30 écarts expliqués » du classeur détaille 30 produits réels : ventes seules, livraisons seules,
livraisons et ventes, ajustements manuels effacés par la clôture, déconditionnements, annulations de vente. Pour
chacun, le stock du 27/10 plus les mouvements donne exactement le stock réel d'avant la clôture. Ce recoupement
tombe juste pour 934 des 939 produits.

## Ce qui a bougé depuis la clôture

Sur les 939 produits, entre le 30/10 à 20:53 et le 04/12 :

| Mouvement | Nombre |
|---|---:|
| Ventes | 8 943 |
| Entrées en stock | 1 742 |
| Annulations de vente | 68 |
| Déconditionnements (sorties et entrées) | 101 |
| Retours fournisseur | 25 |
| Retraits de périmés | 2 |
| Ajustements manuels | 1 (le 12/11, produit exclu) |
| Inventaires | 0 |

93 produits n'ont eu aucun mouvement (100 le 01/12).

Inventaires de la copie : 255 ouverts (214 par emplacement, 41 unitaires), aucun créé depuis le 01/12, aucun clôturé
depuis le 30/10.

## Durée : un point à connaître

Au premier essai, la base jetable venait d'être copiée et ses statistiques n'étaient pas calculées. MariaDB a choisi
un mauvais index pour la recherche des produits déjà recomptés : il a relu les deux millions de mouvements pour
chacun des 939 produits. J'ai arrêté le script après dix minutes, à l'étape 1.

Après `ANALYZE TABLE` sur les tables copiées, le même script s'exécute en trois secondes.

Sur la copie `marchedivo` elle-même, le plan d'exécution est le bon (lecture seule, vérifié par `EXPLAIN`). Une base
en service a ses statistiques : le risque est faible en officine, mais il existe après une restauration.

Ce que cet essai a montré au passage :

- Un arrêt à l'étape 1 ne modifie aucun stock : la transaction n'est pas encore ouverte.
- La table de trace `rattrapage_inventaire_20261030` reste alors en place, vide. Il faut la supprimer avant de
  relancer, sinon le script refuse de repartir.

## Conditions d'exécution en officine

1. Sauvegarder la base.
2. Arrêter Prestige : le serveur garde des stocks en mémoire et pourrait réécrire l'ancienne valeur.
3. Lancer le script. Il commence par calculer les statistiques des trois tables lues (trois lignes « OK »), puis
   le premier contrôle doit s'afficher en quelques secondes et annoncer 939 produits.
   - S'il ne s'affiche pas au bout d'une minute : arrêter, supprimer la table de trace, me prévenir.
   - S'il annonce plus d'un exclu, c'est que des produits ont été ajustés depuis le 04/12 : c'est normal.
4. Lire le second contrôle : « ecarts » doit valoir 0.
5. Redémarrer Prestige, puis faire compter les produits négatifs.
6. Ne clôturer aucun inventaire unitaire avant la mise à jour de Prestige : l'ancienne version reproduirait le
   défaut et annulerait le rattrapage.

Le script (`rattrapage-inventaire-marchedivo.sql`, dans ce dossier) est celui du 01/12, avec une étape 0 ajoutée le
05/12 : le calcul des statistiques (`ANALYZE TABLE`), qui ne modifie aucune donnée. Essayé sur une base jetable
fraîchement copiée, sans statistiques : 6 secondes, mêmes chiffres, second lancement refusé sans changement de stock.

## Classeur

`inventaire-marchedivo-review-annul.xlsx` (non versé dans Git), régénéré sur la base du 04/12 :

- « Cochés et inventoriés » : 462 produits, dont 161 avec écart. Seule la colonne du stock du jour a changé.
- « Non cochés modifiés » : 939 produits, avec la correction, le stock après rattrapage calculé sur le stock du
  04/12, et la valeur de la correction au prix d'achat et au prix de vente.
- « Valorisation » : les tableaux de valeur ci-dessus.
- « 30 écarts expliqués » : 30 produits (16 remontés à tort, 14 baissés à tort), avec leurs mouvements du 27 au
  30/10 et une phrase d'explication.

## Limites

- Les chiffres valent pour la copie du 04/12 à 18:55. Le stock après rattrapage dépendra du stock du jour de
  l'exécution ; la correction par produit, elle, ne change pas.
- L'essai porte sur le schéma 5.9.6, celui de l'officine. Sur le schéma mis à jour, j'ai seulement vérifié le
  01/12 que les tables écrites par le script n'ont aucune nouvelle colonne obligatoire.
- La correction tombe à la date d'exécution : les états de stock d'octobre et de novembre déjà édités restent tels
  quels.
