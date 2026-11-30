# Relevé réseau du 29/11 : capitale, sans activité

## Ce qui a été reçu

`cp.rar` : cinq fichiers `reseau-<POSTE>.csv`, produits par le script de
[TEST_RESEAU.md](../../../outils/officine/TEST_RESEAU.md) (étape 1). Chaque seconde, le script mesure le ping du
serveur et tente d'ouvrir le port 3306 de MariaDB.

Le relevé a été lancé **un dimanche, sans activité**, pour essayer le script. Il ne remplace pas la journée d'ouverture
prévue par la marche à suivre. Le serveur n'a pas de fichier : son propre relevé, vers le switch ou la box, manque.

| Poste | Période | Lignes | Pertes de ping | Échecs du port 3306 | Trous de plus de 5 s |
|---|---|---|---|---|---|
| CAISSE31 | 15:14 → 23:09 (7,9 h) | 27 960 | 0 | 0 | 0 |
| CAISSE4 | 14:48 → 23:09 (8,4 h) | 29 042 | 0 | 0 | 0 |
| CAISSE5 | 14:49 → 23:10 (8,3 h) | 29 219 | 0 | 0 | 0 |
| CAISSE6 | 14:55 → 23:10 (8,2 h) | 29 094 | 0 | 0 | 0 |
| DESKTOP-EONHOTA | 15:29 → 23:10 (7,7 h) | 26 435 | 0 | 0 | 0 |

Le script a tourné sans interruption : une ligne toutes les 1,02 à 1,05 s, aucun arrêt, donc aucune mise en veille
des postes pendant le relevé.

## Temps de réponse du serveur

| Poste | Médiane | 99 % des pings sous | Pire | Pings ≥ 3 ms | Pings ≥ 10 ms |
|---|---|---|---|---|---|
| CAISSE31 | 2 ms | 4 ms | 20 ms | 1 592 (5,7 %) | 5 |
| CAISSE4 | 2 ms | 5 ms | 19 ms | 2 081 (7,2 %) | 27 |
| CAISSE5 | 2 ms | 3 ms | 10 ms | 344 (1,2 %) | 2 |
| CAISSE6 | 1 ms | 3 ms | 20 ms | 304 (1,0 %) | 4 |
| DESKTOP-EONHOTA | 1 ms | 2 ms | 23 ms | 95 (0,4 %) | 8 |

Répartition des réponses :

| Poste | 0 ms | 1 ms | 2 ms | 3 ms et plus |
|---|---|---|---|---|
| CAISSE31 | 494 | 12 402 | 13 472 | 1 592 |
| CAISSE4 | 514 | 12 727 | 13 720 | 2 081 |
| CAISSE5 | 692 | 9 652 | 18 531 | 344 |
| CAISSE6 | 152 | 26 959 | 1 679 | 304 |
| DESKTOP-EONHOTA | 11 801 | 14 355 | 184 | 95 |

## Ce que montre le relevé

1. **Au repos, le réseau ne coupe pas.** Sur 8 heures et 5 postes, il n'y a eu aucune perte de ping et aucun échec du
   port 3306. Aucun temps de réponse ne dépasse 23 ms.
   - Les coupures du 27/11 (J28-1 : 200 coupures, blocages à 13:31, 14:38, 15:50 et 17:45) ne se reproduisent donc
     pas sans activité.
   - Il reste deux causes possibles :
     - un réseau qui sature ou décroche sous la charge des 19 postes ;
     - un défaut intermittent, par exemple les micro-coupures de courant de J28-2 sur un switch sans onduleur.
   - Ce relevé ne permet pas de choisir entre les deux.
2. **Deux groupes de postes (suspecté).**
   - DESKTOP-EONHOTA répond le plus souvent en 0 à 1 ms, et CAISSE6 en 1 ms : c'est le temps attendu d'un réseau local
     câblé.
   - CAISSE31, CAISSE4 et CAISSE5 répondent le plus souvent en 2 ms et dépassent plus souvent 3 ms.
   - **CAISSE4 a le plus de réponses lentes** : 2 081 pings de 3 ms ou plus, et 27 de 10 ms ou plus. C'est aussi le
     poste coupé seul le 13/11 et le 27/11 à 15:50.
   - Explications possibles :
     - ces trois postes passent par un switch de plus, branché à la suite ;
     - leur carte réseau est à 100 Mbps (câble ou prise abîmés) ;
     - leur carte est en mode économie d'énergie.
   - Ce n'est pas encore prouvé : au repos, l'écart (1 ms) ne gêne pas Prestige.
3. **Un léger ralentissement commun vers 20:24.** Entre 20:23:44 et 20:25:09, les cinq postes ont chacun un ou deux
   pings de 6 à 20 ms. C'est le seul moment où plusieurs postes ralentissent ensemble. Le ralentissement vient donc de
   ce qu'ils partagent : le serveur (une tâche planifiée à vérifier) ou le switch principal. Il reste sans effet ici :
   aucune perte.

## Suites

Ce sont les étapes déjà prévues par la marche à suivre, précisées par ce relevé.

1. Refaire le relevé **pendant une journée d'ouverture**, sur tous les postes **et sur le serveur**. Le serveur pinge le
   switch ou la box, pour savoir si la coupure se produit en amont des postes.
2. Sur CAISSE31, CAISSE4 et CAISSE5, puis sur CAISSE6 et DESKTOP-EONHOTA pour comparer, relever
   (`TEST_RESEAU.md`, étape 2) :
   - `LinkSpeed` (1 Gbps attendu) ;
   - les compteurs d'erreurs de la carte, aujourd'hui et le lendemain ;
   - le switch et le port sur lesquels chaque poste est branché.
3. Noter si le switch principal est branché sur un onduleur. J28-2 rapporte des coupures de courant sur CAISSE4, 5 et
   6 le 27/11.
4. Sur le serveur, chercher une tâche planifiée vers 20:24 : sauvegarde, mise à jour Windows, antivirus.
5. Le jour du relevé en ouverture, garder le `journal_support` du même jour pour comparer les heures de coupure aux
   erreurs de Prestige.

Aucune modification de Prestige ne découle de ce relevé.
