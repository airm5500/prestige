# Rapport — lenteur à la connexion (14/10/2026)

**Constat remonté** : la connexion d'un utilisateur est plus longue que d'habitude.
**Question associée** : la mesure de l'expérience utilisateur (RUM) a-t-elle un coût sur l'exploitation ? Ralentit-elle
Prestige ?

## 1. Ce qu'il faut retenir

| | Avant | Après |
|---|---|---|
| Allers-retours avec la base pour **se connecter** (administrateur, 219 droits) | 272 | **42** |
| Allers-retours avec la base pour **se connecter** (caissier, 71 droits) | 132 | **41** |
| Allers-retours pour **la connexion complète** (jusqu'au tableau de bord affiché) | 518 | **223** |
| Allers-retours pour **un envoi RUM** (20 mesures) | 116 | **9** |
| Lignes RUM en base | 1 par minute | 1 par **5 minutes** |

**Cause principale.** Chaque poste a son propre Payara, qui interroge la base **centrale par le réseau**. Chaque
requête SQL coûte donc un aller-retour réseau. Sur le banc d'essai, la base est sur la même machine, et la lenteur ne
se voit pas. Deux défauts multipliaient ces allers-retours :

1. **Les droits de l'utilisateur étaient chargés un par un**, à raison d'une requête par droit. Un administrateur en a
   219, et chaque nouveau menu en ajoute : 57 à 81 droits ont été créés depuis mi-septembre. C'est l'explication directe
   de « plus long que d'habitude », et le défaut empirait à chaque mise à jour.
2. **Chaque requête SQL empruntait puis rendait la connexion.** C'est le comportement par défaut d'Hibernate avec
   Payara. À chaque emprunt, Payara lit puis remet à zéro les « informations client » de la connexion, soit 4 échanges
   de plus avec la base. Une requête coûtait donc **5 allers-retours au lieu d'un**, dans toute l'application et pas
   seulement à la connexion.

**Le RUM n'était pas la cause de la lenteur**. Il ajoutait environ 30 ms à l'ouverture de l'application, ce qui reste
dans le bruit de mesure, et il fait un seul envoi par minute. Son écriture en base était en revanche inutilement
coûteuse : elle a été corrigée (voir § 4).

## 2. Méthode

Toutes les mesures ont été faites sur le banc d'essai, par le vrai écran de connexion (navigateur automatisé),
**sans jamais toucher la base de production**.

| Piste | Test | Résultat |
|---|---|---|
| Écrans ajoutés, RUM (côté navigateur) | Même mesure sur 8 versions successives de l'interface, de mi-septembre à aujourd'hui (7 essais chacune) | Ouverture de 609 ms à 733 ms : +120 ms en un mois (957 fichiers au lieu de 883), dont +30 ms pour le RUM. Écart faible, **pas la cause**. |
| Cache du navigateur | Connexions répétées dans le même navigateur | Les fichiers sont gardés 24 h : 949 sur 949 viennent du cache. Correct. |
| Première connexion après mise à jour ou redémarrage | Redéploiement puis 3 connexions | +600 ms la première fois seulement (compilation des pages). Ponctuel, normal. |
| Nom du poste (DNS inverse) | Lecture du code | Déjà limité à 300 ms et mis en cache. **Pas la cause.** |
| Requêtes lourdes avec beaucoup de données | `EXPLAIN` des 23 requêtes du tableau de bord et des compteurs | Toutes passent par un index. **Pas la cause.** |
| **Nombre d'allers-retours avec la base** | Journal SQL du banc pendant une connexion | **518 requêtes pour une connexion complète, dont 211 pour les droits et environ 300 d'échanges techniques.** |
| Effet du réseau | Rejeu des 518 requêtes réelles à travers un relais qui simule le délai du réseau local | voir tableau ci-dessous |

Temps passé en base pour **une** connexion, selon la qualité du réseau entre le poste et la base centrale :

| Réseau | Avant (518 requêtes) | Après (223 requêtes) |
|---|---|---|
| Aucun (base sur la même machine) | 0,09 s | 0,03 s |
| Bon réseau filaire (aller-retour 0,5 ms) | 0,5 s | **0,19 s** |
| Réseau ordinaire (1 ms) | 0,8 s | **0,31 s** |
| Réseau chargé (2 ms) | 1,35 s | **0,55 s** |
| Wi-Fi (5 ms) | 2,9 s | **1,24 s** |

Le temps passé en base à la connexion est divisé par environ 2,5, quel que soit le réseau. Le temps est quasiment
proportionnel au nombre d'allers-retours. Les postes en Wi-Fi, ou sur un réseau chargé, sont
les plus touchés.

## 3. Corrections

1. **Droits chargés en une seule requête** (`UserServiceImpl.getAllPrivilege`). Le résultat est identique : droits
   actifs des rôles de l'utilisateur, rôle par rôle. La liste des liens rôle-droit portée par chaque droit
   (`TPrivilege`) est désormais chargée à la demande. Elle n'est lue nulle part dans le code.
2. **Une connexion par transaction, et non une par requête** (`persistence.xml` :
   `hibernate.connection.handling_mode = DELAYED_ACQUISITION_AND_RELEASE_AFTER_TRANSACTION`). Les 4 échanges
   techniques de Payara sont payés une fois par transaction au lieu de l'être à chaque requête. Ce gain vaut pour
   **tous les écrans**, pas seulement pour la connexion.
3. **RUM** :
   - tout un envoi est écrit en une seule requête, au lieu d'une par mesure ;
   - le paramètre d'activation est lu dans la même transaction ;
   - la purge des mesures de plus de 14 jours est faite une fois par heure, au lieu d'à chaque envoi ;
   - les mesures sont regroupées par tranches de 5 minutes.

## 4. Coût du RUM sur l'exploitation (après correction)

| | Coût |
|---|---|
| Navigateur | Quelques microsecondes par appel (une addition en mémoire). Le chargement des fichiers n'est pas mesuré : Ext JS ne passe pas par les appels interceptés. |
| Réseau | 1 envoi par minute et par poste, environ 4 Ko |
| Serveur et base | 1 transaction par envoi, 9 allers-retours |
| Volume en base | 1 ligne par poste, utilisateur, écran ou appel, et tranche de 5 minutes. Gardée 14 jours. |
| Arrêt | Paramètre `SUPPORT_RUM_ACTIF = 0` : les navigateurs cessent d'envoyer dès leur envoi suivant |

Ordre de grandeur pour une grosse officine (20 postes actifs 8 h par jour) : au plus quelques dizaines de milliers de
lignes par jour, soit quelques dizaines de Mo sur 14 jours, et 5 fois moins qu'avant le regroupement par 5 minutes.

## 5. Ce qui reste possible (non fait, à décider)

- **Pilote MariaDB** : les « informations client » viennent du pilote MariaDB 2.x installé dans Payara. Le changer
  supprimerait aussi les 4 échanges par transaction. C'est un changement sur chaque installation, pas dans
  l'application : à tester sur un poste avant de le généraliser.
- **Appels en double au démarrage de l'interface** : `user/account`, `type-reglements/mobile-money` et
  `type-reglements/client-requis` sont appelés deux fois chacun. C'est un petit gain.
- **Écrans chargés d'avance** : l'interface charge 957 fichiers au démarrage. Un chargement à la demande réduirait la
  première connexion sans cache. C'est un chantier plus lourd.

## 6. Non-régression

### Résultat final, sur la base peuplée (3 ans de données)

- **Tests unitaires : 1433 sur 1433.**
- **Tests d'écran : 91 sur 91.**
  - Ils ont été lancés un par un, sans aucun autre test en parallèle.
  - **89 sur 91** au passage complet. Les 2 échecs ont été corrigés, puis chaque test relancé seul :
    - `mobile/test-info-articles-rapide` : `checkproduit` sur tout le catalogue prenait 20,3 s pour un seuil de 20 s.
      Corrigé : il prend maintenant 14 à 16 s (voir § 7.2). Le test passe à 10 sur 10.
    - `retours/test-mouvement-prix-commande` : les deux mouvements de prix étaient bien enregistrés et datés, mais ils
      tombaient dans la même seconde, et le test attendait un ordre précis. Le test cherche maintenant le mouvement par
      sa valeur. Il passe à 8 sur 8.
- Le passage précédent comptait 83 sur 91. Les 8 échecs venaient de tests qui supposaient une base presque vide, sauf
  deux vrais défauts, corrigés : le PDF des factures subrogatoires (597 s) et l'impression vide des articles dormants
  (voir § 8).

### Avant le peuplement

Tests unitaires : 1432 sur 1432. Tests d'écran : 85 sur 91. Les 6 échecs existaient déjà sur la version précédente.
Ils sont tous corrigés depuis.

**Point trouvé en passant, sans lien avec cette correction** : la migration « libellés courts » du 12/10 avait
remplacé le libellé de menu « Points fidélité » (demande du 10/10) par « Suivi fidélité ». Décision du 14/10 : on garde
« Points fidélité » (migration V6.9.150).

## 7. Mesures avec 3 ans de données (demande du 14/10)

La base de l'officine est trop volumineuse pour être envoyée. Le banc a donc été **peuplé avec 3 ans d'activité
réaliste** par `outils/banc/peupler_banc.py`. Le peuplement a été fait uniquement sur le banc, jamais sur une base
de production.

| | Banc peuplé |
|---|---|
| Période | octobre 2023 à aujourd'hui |
| Ventes | **418 745** (22 % assurées, avec tiers payant), 877 363 lignes |
| Chiffre d'affaires | ~1,1 M/jour il y a 3 ans, **~2,3 M/jour** sur les 30 derniers jours (2,5 à 2,8 M en semaine, creux le dimanche) |
| Ventes par jour | ~510 en ce moment, panier moyen ~4 500 FCFA |
| Mouvements de stock | 940 000 ; réapprovisionnement par 5 468 bons de livraison et leurs commandes |
| Autres | 3 000 assurés, 15 tiers payants, ouverture et clôture des caisses chaque jour |
| Base | 5 Go, réglages MariaDB des officines (`innodb_buffer_pool_size` = 3,5 Go…) |

Chaque bon de livraison généré produit aussi son **entrée en stock** (date, quantité, péremption entre 10 et 36 mois),
comme à la réception réelle : « dernière entrée », articles dormants et périmés travaillent donc sur 52 000 entrées.

Le générateur recopie de vraies lignes du banc (même format que l'application) et ne fait varier que les identifiants,
dates, produits, quantités et montants. Le stock du jour reste inchangé : l'historique est reconstruit en remontant le
temps. Tout se retire avec `--retirer`.

### 7.1 Ce qui reste rapide avec ce volume

- **Connexion** : application prête en 2,2 à 2,6 s, dont l'essentiel est le chargement des fichiers. Les appels du
  tableau de bord prennent moins de 100 ms côté serveur. La connexion n'est pas sensible au volume.
- **Recherche de produit à la caisse** : 20 à 70 ms.
- **122 écrans sur 128** (tous les écrans du menu administrateur, ouverts un par un) : moins de 2 s.
- **Tâches automatiques** (surveillance, pool, notifications…) : 0,06 s de travail en base en 5 minutes. C'est
  négligeable, même multiplié par 20 postes.

### 7.2 Lenteurs trouvées et corrigées

Les réponses ont été comparées avant et après chaque correction (JSON ou texte du PDF) : elles sont identiques.

| Écran / action | Avant | Après | Cause |
|---|---|---|---|
| **Audit & rapprochements** | 30 s, **écran vide** (délai du navigateur dépassé ; 68 s côté serveur) | **1,4 s** | Contrôle « vente comptant sans mouvement de caisse » : un `OR` empêchait les index, et toute la table des mouvements de caisse était relue pour chaque vente (62 s → 21 ms). Il manquait aussi deux index : date de clôture des ventes, et (produit, emplacement, heure) pour le dernier mouvement de chaque produit (3,5 s → 0,11 s). |
| **Recherche dans les ventes terminées** (par produit, référence, ticket, sur 30 jours) | 6,3 à 6,7 s | **0,13 à 0,37 s** | La requête partait de tous les produits et de toutes leurs lignes de vente depuis 3 ans. Elle part maintenant des ventes de la période. |
| **Relevé PDF des factures subrogatoires** (2 mois, 6 792 bons) | **597 s (10 min)** | **2,7 s** | Coût **quadratique** : une requête par bon dans la même transaction, et Hibernate revérifiait avant chacune tous les objets déjà chargés. Les tiers payants sont maintenant lus par paquets de 500. |
| **Ticket Z** | 1,6 à 3,4 s | 0,12 à 1,1 s | Date comparée à travers une fonction (index inutilisable), `IN (…)` sur 846 000 lignes de vente, et une requête par vente. |
| États de TVA | 1 à 1,5 s | 0,2 à 1 s | Même `IN (…)` sur les lignes de vente. |
| **Application mobile : fiche produit (`v1/info`, `checkproduit`)** | 57 s et 61 s | **13 s et 14 à 16 s** | La dernière vente de chaque produit, par emplacement, était cherchée en deux passages sur 3 ans de lignes de vente. Elle est trouvée en un seul passage (11,6 s → 2,5 s par lot de 500 produits). En plus, `checkproduit` chargeait les produits **un par un** : 1 793 requêtes, donc 1 793 allers-retours réseau chez l'officine. Ils sont maintenant chargés avec leur stock, en une seule requête (2 170 → 376 requêtes, dont l'essentiel pour la connexion). Les réponses sont identiques octet par octet avant et après. |
| **Comparaison stock : export Excel / CSV** (1 643 articles en stock ; journal de l'officine du 15/10, « BLOCAGE DETECTE » à 32 s) | **327 s** | **7,2 à 7,9 s** | Six lectures **par article** (consommations sur 6 mois, bons de livraison, inventaire, dernière vente) alors que le fichier ne montre que la dernière vente. Elle est lue en une requête par lot de 500 articles ; « Créer un inventaire » depuis cet écran ne lit plus que les identifiants. Dates identiques (échantillon de 40 articles comparé en SQL). |
| **Comparaison stock : impression PDF** (1 643 articles ; consommations sur 6 mois, dernier bon, inventaire, dernière vente) | **311 s** | **16,4 s** | Même cause : cinq à six lectures par article, maintenant par lots de 500 (aussi pour « Suggestion » depuis cet écran). PDF comparé ligne à ligne avant/après : 1 639 lignes identiques ; 4 articles livrés par plusieurs bons le même jour prenaient un bon au hasard, c'est maintenant le dernier saisi. |
| **Export des ventes vers l'ERP** (`v1/whareouse-vno`) | 1 semaine (3 085 ventes) : **836 s** ; 1 mois : plus de 30 min, arrêté | 1 semaine : **8 à 13 s** ; 1 mois (13 260 ventes) : **48 s** | Deux requêtes par vente et une par ligne ; avant chacune, Hibernate revérifiait tous les objets déjà chargés (coût quadratique). Lignes, paiements et mouvements de stock lus par lots de 500 ventes. Export d'une semaine **identique octet pour octet** (5,8 Mo). |
| **Suivi des mouvements d'articles** (grille complète, grille, Excel, PDF ; septembre, 1 779 articles) | **1 079 s / 1 122 s / 1 062 s** | **3,1 s / 3,0 s / 1,6 s** | Pour chaque article : lecture du stock, puis chargement de chacun de ses mouvements du mois avec leurs objets liés (utilisateur, ligne de vente…). Les totaux par type sont calculés par la base, par lots de 500 articles. Grille complète identique octet pour octet ; grille : mêmes valeurs pour chaque article (deux articles de même nom échangent leur place, ordre non fixé avant). |
| Export du catalogue vers l'ERP (`v1/stock`) | **erreur 500** (article détail sans indicateur) ; 7,7 s une fois corrigé | **1,1 à 2,5 s** | Fournisseurs, stocks et article détail lus par lots. Même contenu ; l'ordre des fournisseurs d'un article n'a jamais été fixé (HashSet), il varie d'un appel à l'autre avant comme après. |
| Articles en surstock (grille et PDF) | 8,3 s | 4,9 s | Consommations lues par lots. Réponse identique octet pour octet. |
| Unités vendues (grille et PDF ; septembre, 1 751 articles) | 11,9 s | 10,1 s | Stock lu par lots. Stock identique pour chaque article. Colonnes « Nbre.VNO / Nbre.VO » corrigées ensuite (demande du 16/10) : la requête prenait le type d'une vente au hasard parmi celles de l'article ; 1 282 articles sur 1 751 étaient faux en septembre. |
| **Impression « Liste des caisses »** (septembre, 16 565 mouvements, 8 caissiers) | **39 s** | **0,8 à 2,7 s** | Chaque mouvement était chargé entier avec, un par un, sa vente liée et les liens de celle-ci (règlement, client…). Seules les colonnes utiles sont lues ; clients par lots. Données remises à l'impression identiques (empreinte MD5 de chaque caissier et totaux). |
| Balance âgée détaillée | 2,8 s | 2,8 s | 161 requêtes inutiles retirées (recherche du client « %% »). Le reste vient de l'ancien calcul mois par mois (voir 7.3). |

La migration **V6.9.151** crée les deux index « en ligne », sans bloquer les tables. Sur le banc, elle a pris 3,3 s
pour 420 000 ventes et 940 000 mouvements. Chez une officine plus grosse, il faut compter quelques secondes de plus au
démarrage qui suit la mise à jour.

### 7.3 Lenteurs restantes (à décider)

| Écran | Temps | Pourquoi | Piste |
|---|---|---|---|
| **Comparaison CA familles** | 6,7 s (jusqu'à ~28 s au premier accès du matin) | Additionne 2 années de lignes de vente (~600 000). | Un index « couvrant » le ramène à 3,3 s, mais alourdit chaque vente enregistrée. Mieux : un cumul mensuel par famille, calculé la nuit. |
| **Balance âgée détaillée** | 2,8 s (plus le réseau : ~800 allers-retours) | Ancien code : 8 requêtes par tiers payant, construites par concaténation (risque d'injection SQL). | Une seule requête groupée en API REST, en reproduisant exactement les filtres anciens. |
| Application mobile : tout le catalogue (`v1/info`, `checkproduit`) | 13 à 16 s | Chaque appel relit les 3 ans de lignes de vente pour trouver la dernière vente de chaque produit. Lire ces lignes prend déjà 2 s par lot de 500 produits ; deux autres façons d'écrire la requête ont été essayées, avec le même résultat mais plus lentes. | Tenir à jour une table « dernière vente par produit et emplacement », mise à jour à la clôture de chaque vente : l'appel tomberait sous 2 s. Cela touche à l'enregistrement des ventes, donc à décider. |
| Pilotage | 0,9 s ; 1,7 s à froid | Correct. Le premier balayage, juste après le chargement des données, donnait 47 s : le cache disque était vide. | — |
| Écrans de l'ancien code (EclipseLink) | — | Chaque requête de l'ancien code reprend une connexion et paie les 4 échanges techniques de Payara. Le réglage fait pour Hibernate ne les concerne pas. | Passer ces écrans en API REST au fil de l'eau, ou changer le pilote MariaDB (voir § 5). |

### 7.4 Premier accès du matin

Après un redémarrage du serveur, les données ne sont pas encore en mémoire. Les premières ouvertures d'écrans
d'analyse sont donc plus lentes : Pilotage passe de 0,9 s à 1,7 s, le tableau de bord met 1,2 à 1,4 s par requête au
lieu de 0,1 s. C'est normal et ça ne dure pas : avec `innodb_buffer_pool_size` = 3,5 Go, la partie utile de la base
reste ensuite en mémoire.

## 8. Tests ajoutés

- Tests rendus **indépendants du volume** (ils supposaient une base presque vide) : chacun crée ses propres données
  quand la base n'en offre plus, et les retire à la fin.
  - `test-audit-analyse`, `test-audit-rapports`, `test-audit-regularisations` : créent leur produit sans mouvement.
  - `test-suppression-vente-origine`, `test-import-clients` : créent leur utilisateur.
  - `test-tableau-bord-impression` : une carte vide garantie.
  - `test-proforma` : client standard, le seul proposé par la recherche de l'écran.
  - `test-facture-subrogatoire-api`, `test-recap-caisse-modes` : dates calculées et non plus fixes.
- Défaut d'affichage trouvé au passage : l'impression des **articles dormants sans résultat** perdait l'en-tête et
  les filtres. Elle les garde maintenant, comme les autres états.

- `src/test/e2e/support/test-connexion-allers-retours.js`, par l'écran de connexion :
  - administrateur et caissier temporaire : au plus 70 allers-retours ;
  - menu affiché identique aux droits du rôle en base ;
  - mauvais mot de passe refusé ;
  - nettoyage en fin de test.
- `src/test/e2e/support/test-rum-veille.js` : un envoi de 20 mesures fait au plus 11 allers-retours ; regroupement par
  5 minutes sans perte de mesure.
- `RumTest.tranchesDeCinqMinutes` : test unitaire du découpage en tranches.

## 9. Test de charge des connexions (retours du 13/10, point 20)

Script : `outils/charge/charge-connexion.js` (à lancer seul, sur une copie de travail).

Chaque utilisateur simulé :
- sur le poste, se connecte (`POST api/v1/user/auth`) puis charge son premier écran, c'est-à-dire les 20 appels
  relevés dans le navigateur entre la connexion et le tableau de bord (menu, compte, officine, tuiles, alertes,
  encaissements, cloche…), 6 à la fois comme un navigateur ;
- sur Prestige Mobile (Android), se connecte (`POST api/v1/mobile/connexion`) puis lit son profil.

Un « témoin », déjà connecté, envoie une requête légère toutes les 300 ms : il mesure ce que ressent la personne qui
travaille pendant que les autres se connectent.

Mesures du 14/10/2026, sur le banc (3 ans de données, 4 cœurs, MariaDB 10.11, Payara 5), sans autre test en cours :

| Simultanés (poste + tél.) | Durée | Échecs | Connexion poste médiane / 95 % | Connexion + 1er écran 95 % / max | Connexion tél. médiane / 95 % | Témoin médiane / 95 % / max |
|---|---|---|---|---|---|---|
| 1 + 1 | 58 ms | 0 | 22 / 22 ms | 58 / 58 ms | 17 / 17 ms | 25 / 25 / 25 ms |
| 5 + 5 | 224 ms | 0 | 44 / 78 ms | 223 / 223 ms | 49 / 68 ms | 42 / 42 / 42 ms |
| 10 + 10 | 461 ms | 0 | 76 / 137 ms | 459 / 459 ms | 75 / 123 ms | 36 / 124 / 124 ms |
| 20 + 20 | 969 ms | 0 | 158 / 257 ms | 964 / 965 ms | 144 / 244 ms | 113 / 231 / 231 ms |
| 40 + 40 | 1745 ms | 0 | 236 / 425 ms | 1737 / 1741 ms | 174 / 422 ms | 466 / 478 / 478 ms |

Appel le plus lent à chaque palier : le menu (`ws_tree_menu.jsp`, ancienne JSP) — 31 ms seul, 631 ms à 40 + 40.

**Lecture**
- Aucun refus, aucune erreur, jusqu'à 80 connexions simultanées (40 postes + 40 téléphones).
- Le temps croît à peu près linéairement : le serveur met les demandes en file, il ne s'effondre pas.
- La personne déjà connectée garde moins d'un quart de seconde jusqu'à 20 + 20. À 40 + 40, elle attend environ
  0,5 s, seulement pendant les 2 s du pic.
- Une officine réelle (5 à 15 postes, quelques téléphones) reste dans les deux premières lignes du tableau.
- Ces mesures ne comptent pas le temps du navigateur. Seul, il met environ 3 s entre le clic « Connexion » et le
  tableau de bord affiché, chargement des scripts compris.

**À refaire sur le poste de l'officine** (données réelles, autre matériel) :
`node outils/charge/charge-connexion.js 1,5,10,20,40`, puis le nettoyage affiché à la fin.

**Piste si le pic devient gênant :** le menu est recalculé à chaque connexion par l'ancienne JSP. Le mettre en
cache par profil, en REST, est le gain le plus net. Ce n'est pas fait : il faut une décision, car cela touche
l'ancienne JSP.

## Requêtes lentes relevées par la série de non-régression du 15/10 (banc de 3 ans)

Source : Centre de support, alertes « Requête lente (> 5 s) » créées pendant les séries de tests du 15/10 (01 h à 04 h).
**Réserve importante** : une partie de ces alertes date de la période où le serveur était engorgé (opérations
Hazelcast retardées de plus de 10 s, redéploiement bloqué), avant son redémarrage vers 02 h 25. Elles signalent des
routes à mesurer seules, pas une lenteur établie.

| Alertes | Route |
|---:|---|
| 26 | `GET etat-control-bon/list` |
| 20 | `GET info` |
| 19 | `GET checkproduit` |
| 16 | `GET balance/balancesalecash/analyse` |
| 14 | `GET ventestats/article-vendus-recap` |
| 9 | `POST suggestion-pharmaml/{id}` (test d'envoi PharmaML) |
| 7 | `GET analyse-commande/demande` |
| 3 | `GET analyse-article/matrice` |
| 1 à 2 | `ventestats/annulations`, `stats-recette-caisse/data`, `evaluation-vente/data`, `produit/stats/vente-annuellep`, `analyse-commande/recalculer`, `facture-tiers-payant/details-vente`, `famille-grossiste` |

**À faire** : mesurer chacune seule, serveur au repos, sur le banc puis sur la copie `laborex_v1_db`, avant toute
optimisation. Les routes nouvelles du 15/10 ont été mesurées : état des rayons d'un inventaire < 300 ms, routes de
comptage (`…/nombre`) quelques dizaines de millisecondes.

## Activité des équipes : onglet Analyses (19/10)

Mesure de `GET v1/activite-equipes/analyses` sur le banc (3 ans, environ 16 500 ventes par mois), serveur au repos,
une requête à la fois :

| Période | Durée |
|---|---:|
| un mois (septembre 2026) | 1,1 s |
| douze mois | 8,8 s |

La route lit les ventes et les BL de la période, puis ceux de la période précédente de même durée (comparaison des
tuiles). Elle n'est appelée qu'à l'ouverture de l'onglet Analyses ou sur « Actualiser », et la période est limitée à
366 jours. L'écran affiche « Calcul des analyses… » pendant le calcul. Si douze mois s'avèrent trop lents en
officine, la piste est d'agréger les ventes par jour en SQL plutôt que de les lire une par une.

## Statistique famille (19/10)

`GET v1/statfamillearticle` (ANALYSE DE GESTION > « Statistique famille », et son impression PDF), banc de 3 ans :

| Cas | Avant | Après |
|---|---:|---:|
| Septembre 2026, sans filtre | 10,6 s | 2,8 s |
| Septembre, filtre rayon | 7,2 s | 3,0 s |
| Septembre, recherche par libellé | 16,6 s | 3,0 s |
| Une semaine | 5,9 s | 2,5 s |

**Cause** : écrites en critères JPA, les sommes laissaient MariaDB partir des 1 794 articles et relire toutes leurs
lignes de vente depuis l'origine, au lieu de partir des ventes de la période (index sur la date). Le cumul de l'année
était en plus relu famille par famille. Les requêtes sont maintenant en SQL natif, ventes lues d'abord
(`STRAIGHT_JOIN`), cumul de l'année en une seule requête. Réponses comparées octet pour octet sur 8 cas (filtres,
périodes, période vide) : identiques. Les routes par rayon et par grossiste (`statisticrayons`,
`statisticprovider`), qui partagent le total HT, donnent aussi des réponses identiques (14 cas). Elles restent autour
de 10 s par appel : leur temps se passe ailleurs, à traiter à part.

## CA par emplacement et CA par grossiste (19/10)

`GET v1/statfamillearticle/statisticrayons` et `statisticprovider` (ANALYSE DE GESTION > « CA par emplacement » et
« CA par grossiste », et leurs impressions PDF), banc de 3 ans :

| Cas | Avant | Après |
|---|---:|---:|
| Emplacements, septembre 2026 | 15,9 s | 3,6 s |
| Grossistes, septembre 2026 | 13,0 s | 2,9 s |
| Emplacements, juillet à septembre | 19,1 s | 4,2 s |
| Grossistes, juillet à septembre | 13,0 s | 4,3 s |
| Septembre, filtre grossiste, famille ou recherche | 10,2 à 12,9 s | 2,9 à 3,5 s |
| Septembre, emplacements filtrés sur un emplacement | 2,3 s | 1,4 s |
| Septembre, grossistes filtrés sur un emplacement | 6,6 s | 3,1 s |
| Une semaine | 5,8 à 6,4 s | 2,6 à 2,8 s |

**Cause** : la même que pour « Statistique famille » : des sommes en critères JPA qui partaient des articles, puis une
requête par emplacement (ou par grossiste) pour le cumul de l'année. **Correction** : la même, à savoir du SQL
natif qui lit d'abord les ventes de la période, et le cumul de l'année en une seule requête. Exception : quand l'écran
n'affiche que trois lignes au plus et qu'elles portent moins du quart des articles, chaque cumul est lu seul, par
l'index de l'article (1,1 s au lieu de 2,5 s pour le cumul de tous). Les réponses ont été
comparées octet pour octet sur 14 cas : elles sont identiques. Test d'écran : `perf/test-statistique-rayon-grossiste.js`
(14/14). Sur l'ancien code, ses 12 premières vérifications donnaient 8/12 (de 7 à 13 s).

## Pilotage, onglet « À suivre » (19/10)

Journal de l'officine : « BLOCAGE DETECTE : requete en traitement depuis 26s : GET /prestige/api/v1/pilotage/onglet/asuivre ».
Sur le banc de 3 ans, premier calcul (le résultat est ensuite gardé 5 minutes) :

| Période | Avant | Après |
|---|---:|---:|
| Mois en cours | 3,7 s | 3,3 s |
| Mois vs an dernier | 4,3 s | 4,2 s |
| Cumul annuel | 28,4 s | 6,8 s |
| Glissant 12 mois | 32,6 s | 6,3 s |

**Cause** : les lignes de vente de la période étaient relues quatre fois (CA total, CA par emplacement, CA par
famille, ventes à perte), en partant des articles et de toutes leurs lignes depuis l'origine. **Correction** :
- emplacements et familles : les ventes de la période sont lues d'abord (`STRAIGHT_JOIN`) ;
- CA total : c'est la somme des emplacements, ce qui économise une lecture ;
- emplacements, familles et ventes à perte : chacune tourne sur son propre fil et sa propre connexion pendant le
  reste du calcul, comme la balance des ventes. Si le lancement échoue, la lecture est refaite en direct.

Les réponses ont été comparées octet pour octet sur les 4 périodes : elles sont identiques. Test d'écran :
`perf/test-pilotage-a-suivre.js` (4/4) ; il échoue sur l'ancien code (29 s).

**Appel depuis l'application mobile.** Le journal de l'officine vient de l'application mobile. Le journal de blocage
n'écrit pas les paramètres, et sans période le serveur prend le mois en cours. J'ai mesuré ce cas sur le banc, base
froide (MariaDB redémarrée, caches du système vidés), au premier appel :
- ancien code : 5,5 s ;
- nouveau code : 6,0 s, l'écart restant dans le bruit de la mesure.

Le gain du correctif porte sur l'année et les 12 mois glissants, pas sur le mois. Les 26 s de l'officine sur le mois
ne se reproduisent pas sur le banc. Pour savoir quelle période le mobile a demandée, il faut lire la ligne « Query : »
de l'événement de lenteur du support, à la même heure.

## Lignes d'un BL demandées en une fois par l'application mobile (23/10)

Journal du 21/10 : « Requete lente (5,5 s) : GET /prestige/api/v1/commande/bon/items/{id}?limit=9999 », appel de
l'application mobile de réception, qui demande tout le bon d'un coup. Sur le banc, le plus gros BL (492 lignes) :

| Appel | Avant | Après |
|---|---:|---:|
| Toutes les lignes (limit=9999) | 43 à 47 s | 1,8 à 3,2 s |
| Page de 10 lignes (écran « Gestion des entrées ») | 0,3 s | 0,07 à 0,1 s |
| Recherche, tri, BL de 43 lignes | 0,6 à 0,8 s | 0,17 à 0,24 s |

**Cause** : pour chaque ligne, une petite requête (lots, code article du grossiste, stock) faisait d'abord revérifier
par Hibernate toutes les lignes et tous les produits déjà chargés, ce qui donne un temps qui croît comme le carré du
nombre de lignes. **Correction** : la lecture ne modifie rien, donc cette vérification est suspendue le temps de la
lecture. Réponses comparées octet pour octet sur 6 cas : elles sont identiques. Test : `perf/test-lignes-bl-mobile.js`
(5/5).

## Anomalies par employé : coût mesuré (24/10)

Question posée : l'enregistrement des anomalies alourdit-il Prestige ? Mesure faite sur le banc peuplé (3 ans de
données), navigateur connecté en admin, avec 100 envois successifs et 3 à 5 lectures par cas. Les lignes de mesure ont
été retirées.

| Opération | Médiane | 95 % |
|---|---:|---:|
| Enregistrer une anomalie (POST, fil de 25 actions) | 7 ms | 11 ms |
| Onglet Anomalies, un jour | 20 ms | 25 ms |
| Onglet Anomalies, 30 jours | 0,30 s | 0,37 s |
| Onglet Anomalies, un an | 5,1 s | 7,0 s |
| Onglet Analyses (existant), un an, pour comparaison | 11,2 s | 13,6 s |
| Détail d'une anomalie (« ce qu'il a fait avant ») | 9 ms | 17 ms |

- **Pendant le travail normal**, rien n'est écrit : le fil d'actions reste en mémoire dans le navigateur. Une écriture
  n'a lieu que lorsqu'une anomalie survient. Elle part sans attendre de réponse et ne bloque pas l'écran. Elle est
  limitée à 60 par page et à 120 par heure et par employé.
- **Table** `t_anomalie_employe` : indexée par (employé, date) et par date. Elle est purgée chaque jour au-delà de
  180 jours.
- **Sur un an**, le temps de l'onglet vient des comptes déjà existants (ventes, ventes longues, annulations,
  modifications), pas de la nouvelle table. Il reste deux fois plus court que l'onglet Analyses sur la même période.

## Ancien menu « Gestion étiquette » : ouverture (25/10, point 9)

**Cause trouvée** : sans date saisie, la première page de la liste lisait toutes les étiquettes depuis 1970. Elle les
comptait toutes, avec un filtre texte vide appliqué sur 5 colonnes, dont 3 du produit.

**Correction** :
- la période par défaut est celle des 7 derniers jours (dates affichées dans les champs) ;
- le filtre texte n'est appliqué que si une recherche est tapée ;
- dates vidées : toute la liste, comme avant.

**Mesure sur le banc**, admin, ouverture du menu jusqu'à la liste affichée :

| | Étiquettes lues | Requête de la liste | Ouverture complète |
|---|---:|---:|---:|
| Avant | 3 273 (toutes) | 46 ms | 1,0 s |
| Après | 31 (7 jours) | 50 ms | 1,0 s |

Le banc n'a que 3 273 étiquettes : à ce volume, la lenteur ne se voit pas, et la mesure ne montre pas de gain. Le gain
dépend du nombre d'étiquettes de l'officine. Avec la correction, la liste ne lit que les étiquettes de la semaine,
quel que soit l'historique. À confirmer par une mesure sur le poste où la lenteur a été vue.
Test : `retours/test-etiquette-ancien-menu.js` (7/7).

## Export ERP et liste complète des lots (30/10)

Mesures sur la copie de l'officine (`laborex_v1_db`), du clic jusqu'à la réponse reçue :

| Adresse | Volume | Avant | Après | Réponse |
|---|---:|---:|---:|---|
| `v1/stock` (export ERP) | 22 112 articles | 112,9 s | 4,3 s (3,7 s dans le test) | même contenu, même ordre des articles |
| `v1/lot/lots` | 144 688 lots, 32 Mo | 41,4 s | 1,8 s | identique octet pour octet |

- **Export ERP :** l'export ne fait que lire, mais Hibernate vidait la session avant chacune des quelque 90 requêtes
  par lots. Les requêtes passent en `FlushModeType.COMMIT`. Seul l'ordre des fournisseurs à l'intérieur d'un
  article peut varier, comme avant : il n'a jamais été fixé.
- **Lots :** la requête SQL prend 0,13 s. Le reste partait dans la conversion par réflexion d'org.json, qui lève
  une exception interne par accesseur et par lot. Le JSON est maintenant construit directement, avec les mêmes clés.
  Les valeurs nulles restent absentes. L'adresse n'est pas découpée en pages, pour qu'un appelant extérieur
  continue de tout recevoir.

Contrôles :

- `perf/test-erp-catalogue-export.js` : 3/3 ;
- `retours/test-saisie-api.js` sur les 19 lectures `v1/lot` : 6/6, limite de 30 s, aucune alerte au Centre de
  support ;
- 1 587 tests unitaires : aucun échec.

## Impression : le PDF reprend les données de l'écran (02/11)

Avant, chaque bouton d'impression relançait le calcul que l'écran venait de faire. Maintenant, le serveur garde pendant
5 minutes le résultat affiché par l'écran. Ce résultat est rangé par session, par état et par filtres
(`CacheEtats`). L'impression le reprend si les filtres sont les mêmes. Sinon, elle calcule comme avant : dates
changées sans relancer la recherche, autre session, ou plus de 5 minutes écoulées. La réponse porte l'en-tête
`X-Donnees-Ecran` (1 : repris).

Mesures sur `laborex_v1_db`, du clic sur « imprimer » à la réponse :

| État | Recalculé | Repris |
|---|---:|---:|
| Balance vente/caisse (mois en cours et précédent) | 3,4 s | 0,1 s |
| Articles en sur-stock (2 344 lignes) | 5,1 s | 3,1 s (le reste est la mise en page du PDF) |
| Statistique famille | 1,2 s | 0,1 s |

Le cache ne s'applique pas tel quel à tous les états :

- Comparaison stock, unités vendues, liste des caisses et suivi des mouvements : l'écran ne lit qu'une page (15 à
  18 lignes) en SQL, le PDF lit tout. Il n'y a rien à reprendre sans ralentir l'écran.
- Valorisation : l'écran affiche des totaux, le PDF le détail, par deux calculs différents.
- Liste des caisses : le PDF demande en plus le nom des clients (`findClient`), l'écran non.

Taille bornée : environ 64 Mo de résultats JSON et 32 listes au plus. Les entrées de plus de 5 minutes sortent.

Contrôles :

- `CacheEtatsTest` : 10/10 ;
- `retours/test-cache-edition-balance.js` : 7/7 ;
- `retours/test-cache-edition-etats.js` : 7/7.

## Connexion juste après un déploiement (05/11)

**Constat remonté** : après un déploiement, une fois les identifiants saisis, la page reste figée avant que le
chargement ne commence, puis l'accueil s'affiche longtemps après.

**Mesure** (domain2, connexion par le vrai formulaire juste après le redéploiement de la recette `be6cf76ee`) :

| Temps après le clic | Juste après le déploiement | À chaud |
|---|---:|---:|
| Identifiants acceptés (`POST user/auth`) | 0,8 s | 0,5 s |
| Page d'accueil demandée | 1,6 s | 0,6 s |
| Page d'accueil construite (DOMContentLoaded) | **13,4 s** | 1,7 s |
| Menu rempli | 14,7 s | 2,3 s |

Entre 1,6 s et 13,4 s, la page reste blanche. Elle attend `GET api/v1/ecrans/scripts.js` (11,5 s, contre 0,75 s à
chaud), chargé en tête de `general/index.jsp`. Ce paquet réunit les 1 095 scripts d'écran (rapport de charge du
29/10, § 4.6). Il était assemblé **à la première demande**, donc par le premier utilisateur connecté après chaque
déploiement ou redémarrage. La factory JPA des anciens écrans, préparée en arrière-plan au démarrage, était déjà
prête à ce moment-là (7 s sur domain1, 4,5 à 22 s sur domain2) : elle n'est pas en cause.

**Correction** : le paquet est assemblé au démarrage, en arrière-plan (`AppContextListener`, fil
`prechauffage-scripts-ecrans`), comme la factory JPA. Un utilisateur qui arrive pendant l'assemblage en attend la fin,
sans le refaire. Le journal indique « Scripts des ecrans prepares en … ms » (1,0 à 1,3 s). Le contenu servi ne change
pas.

**Vérification** : quatre redéploiements en alternance sur domain2, machine calme (06:29-06:35), connexion lancée dès
que l'application répond :

| Temps après le clic | Sans correction (2 essais) | Avec correction (2 essais) |
|---|---:|---:|
| Identifiants acceptés (`POST user/auth`) | 2,5 et 2,1 s | 2,2 et 2,2 s |
| Paquet des scripts | 0,67 et 0,59 s | 0,16 et 0,15 s |
| Page d'accueil construite | 4,2 et 3,6 s | 3,3 et 3,1 s |
| Menu rempli | 5,0 et 4,3 s | 4,1 et 3,9 s |

Sur une machine calme, l'assemblage à la demande ne coûte que 0,5 s : le gain de la correction est d'environ 0,5 à
0,9 s. Les 11,5 s de la première mesure (03:03) venaient surtout de la charge de la machine à ce moment-là :
plusieurs sessions y construisaient et déployaient, la factory JPA avait mis 22 s au lieu de 3,4 s, et le disque D:
était plein à 98 %. Le premier utilisateur payait l'assemblage au pire moment ; il ne le paie plus.

**Identifiants acceptés lentement (suite du 05/11)** : la première acceptation des identifiants après un déploiement
prenait 2,1 à 2,5 s sur machine calme (3 à 7 s sous charge), contre 0,05 s ensuite ; le sablier « Connexion en
cours… » tournait pendant ce temps. Les captures des fils du serveur pendant cette connexion montrent `user/auth`
bloqué sur le verrou de `dal.dataManager` : la reconnaissance des profils spéciaux (`util.RolesSpeciaux`, appelée pour
choisir l'écran d'accueil) lisait la base par la factory EclipseLink des anciens écrans, que le préchauffage du
démarrage tient verrouillée pendant sa construction (3 s à machine calme, 12 s sous charge). Correction : lecture
directe par la source de données `jdbc/__laborex_pool`, même requête, même résultat ; plus aucune attente de ce
verrou sur le chemin de la connexion (captures refaites).

| Juste après un redéploiement de domain2 | identifiants | page construite | menu rempli |
|---|---|---|---|
| sans cette correction, machine calme | 3,5 s | 4,5 s | 5,2 s |
| avec, machine calme | 0,29 s | 1,1 s | 2,2 s |
| avec, par curl seul | 0,29 s | | |
| sans, sous charge (factory 11,7 s) | 7,5 s | 10,9 s | 13,8 s |
| avec, sous charge (factory 12,3 s) | 2,4 s | 4,8 s | 8,5 s |

Sous charge, les 2,4 s restants sont du temps de calcul ordinaire d'une machine saturée, sans attente de verrou.

Après la page, les tuiles du tableau de bord restent lentes au premier passage (alertes 8,8 s, tuiles 6,7 s,
valorisation 4,5 s) : la base n'a pas encore ses données en mémoire (§ 7.4). Elles se remplissent après l'affichage.

Contrôles :

- `EcransScriptsRessourceTest` : 5/5 ;
- `RolesSpeciauxTest` : 3/3 (lecture rendue sans attendre le verrou des anciens écrans, en échec sur l'ancien code ;
  3 000 cas au hasard à graine fixe sur le rangement des profils par droit ; lecture en échec qui garde la dernière
  liste) ;
- `perf/test-connexion-apres-deploiement.js`, à lancer pendant un déploiement : paquet reçu en moins de 3 s, page
  construite moins de 5 s après le clic. 4/4 dans les quatre essais. Sur une machine calme, il passe aussi sans la
  correction : il ne départage les deux versions que sous charge. Depuis, il contrôle aussi l'acceptation des
  identifiants en moins de 1 s : en échec sur l'ancien code dans les deux essais (3,5 s et 7,5 s), réussi à machine
  calme avec la correction (0,29 s).

## Caisses aux heures de pointe : lenteurs aléatoires (08/11)

**Constat remonté** : à l'ajout d'un produit ou à la validation d'une vente, « en cours de chargement » s'affiche et
tourne, de façon aléatoire, en forte affluence (une officine qui tourne bien fait 1 700 à 2 000 ventes par jour) et
parfois aussi aux heures normales.

**Heures de pointe réelles** (ventes terminées sur un an, copies de mesure, date de création de la vente seule) :

| Officine | Ventes/jour (moyenne / record) | Heure la plus chargée | Heures de pointe |
|---|---|---|---|
| appaul | 847 / 1 807 (10 jours à plus de 1 500) | 184 ventes, 5 caissiers (15/11/2025, 11 h) | 11 h-12 h, 17 h-19 h |
| laborex | 735 / 1 376 | 147 ventes, 4 caissiers | 17 h-19 h |
| zanzan | 456 / 1 319 | 129 ventes, 3 caissiers | 10 h-11 h, 17 h-18 h |

Une heure normale compte 60 à 90 ventes. L'heure de 923 ventes de laborex le 29/10 est l'essai de charge de ce jour-là,
écartée.

**Méthode** : `perf/charge-officine.js` rejoue la vraie heure de pointe d'appaul (`REJOUER='2025-11-15 11:00'`) : les
184 ventes, avec leurs articles et quantités, chaque caissier de l'époque sur son poste, à l'instant de l'époque divisé
par 2 (`ACCELERATION=2`, soit 325 à 368 ventes à l'heure : au-delà du pic d'une officine à 2 000 ventes par jour).
Gestes par le vrai écran (scan du CIP et Entrée, montant reçu, « Terminer la vente »). Deux sauvegardes complètes
lancées par le bouton « Sauvegarder maintenant » pendant le rejeu. Base `appaul_perf` (20 Go), domain2 à 5 fils HTTP
(réglage par défaut, domain1 en a 100), version d'intégration 28e7ffad8. Pour chaque geste de plus de 2 s : ses trois
requêtes les plus longues avec l'attente du serveur, et les fils du serveur.

**Mesures** (184 ventes sur 184 terminées) :

| Geste | Médiane | 90 % | 99 % | Max |
|---|---|---|---|---|
| article ajouté (439) | 0,56 s | 0,81 s | 1,36 s | 1,9 s (hors scan perdu, corrigé depuis) |
| vente terminée (184) | 1,55 s | 1,94 s | 4,3 s | 4,9 s |

| Pendant une sauvegarde complète | Article ajouté (médiane / 90 %) | Vente terminée (médiane / 90 %) |
|---|---|---|
| non | 0,52 / 0,75 s | 1,52 / 1,79 s |
| oui | 0,63 / 0,89 s | 1,70 / 2,06 s |

- Le serveur ne fige pas : dans les ventes « lentes » (2 à 4,9 s), la clôture `vente/cloturer/vno` prend 0,3 à 0,55 s
  côté serveur. Le reste est du temps de l'essai (réponse aux boîtes de dialogue) ou une attente dans le navigateur.
- **Sauvegarde automatique** : une sauvegarde complète d'appaul dure 4 à 8 min (8 min 07 s pour celle de 16:05,
  1,66 Go compressés) et revient chaque heure à :05. Elle ralentit les caisses d'environ 0,1 s (médiane) à 0,3 s
  (90 %) : visible, mais pas un gel.
- **Appels périodiques de chaque poste** : `notifications-centre/compteurs` 0,42 à 0,68 s de serveur et
  `horloge/etat` 0,3 à 0,58 s, sur chaque poste et en continu. Ils occupent les 5 fils de domain2 aux côtés des ventes.
- **Connexion** : le tableau de bord demande `tableau-bord/alertes` (5,7 s), `evolution` (3,8 s) et `tuiles` (2,8 s)
  à la première ouverture.

**Défaut : scan perdu** *(reproduit par un test, puis corrigé ; le mécanisme d'abord supposé était faux)*. Le premier
mécanisme supposé (Entrée pendant la recherche) ne se reproduit pas : le test passe sur l'ancien code avec une liste
lente jusqu'à 2 s. La chronologie des appels a montré deux défauts réels, tous deux liés à la charge :

1. **Même article scanné de nouveau** : Entrée retrouvait le code dans la liste laissée par la recherche précédente ;
   l'écran passait dans « QD » sans rien ajouter, puis la recherche lancée par la frappe (une demi-seconde après la
   dernière touche) rouvrait la liste et ramenait le curseur dans la recherche (ExtJS remet le focus à l'ouverture de
   la liste). C'est l'état de la capture du rejeu : liste ouverte sur l'article, curseur dans la recherche, rien
   d'ajouté. Le cas survient dès que findone + ajout dépassent 0,5 s ; avec un serveur rapide, la liste est vidée avant.
   Correction : un code tapé, liste fermée, suit toujours le chemin de la douchette (ajout direct d'une boîte, comme au
   premier scan) et la recherche en attente est annulée. Le choix dans la liste, puis « QD », est inchangé.
2. **Code tronqué** : le rechargement des lignes, revenu pendant la frappe du code suivant, remettait le curseur dans la
   recherche en sélectionnant tout son texte ; la suite du code remplaçait les chiffres déjà tapés (« 26179 » pour
   « 2026179 »). findone cherchant par début de code, l'article n'était pas trouvé, ou un autre l'aurait été.
   Correction : le curseur n'est remis, texte sélectionné, que si aucune saisie n'est en cours.

Test : `src/test/e2e/vente/test-scan-pendant-recherche.js`, par le vrai écran ; les temps de réponse du serveur sont
imposés au navigateur (retards fixes par appel, rafale de scans à retards tirés au hasard à graine fixe, rechargement
des lignes retenu jusqu'au milieu de la frappe). Même serveur (domain2, copie appaul), version d'intégration 28e7ffad8
avant, la même plus les deux corrections après :

| | avant | après |
|---|---|---|
| scans répétés, serveur rapide ou liste lente (2 s) | 10/10 ajoutés | 10/10 |
| scans répétés, findone 0,4 s + ajout 0,5 s | 2/5 ajoutés | 5/5 |
| scans répétés, 1 s partout | 2/5 ajoutés | 5/5 |
| rafale de 20 (avant) / 40 (après) scans, retards 0 à 1,5 s | 18 perdus sur 20 | 0 perdu sur 40 |
| lignes rechargées pendant la frappe | code tronqué (« 6179 »), rien d'ajouté (2 cas) | code entier, ajouté (2 cas) |
| choix à la main dans la liste, « QD » 2 | 2 boîtes | 2 boîtes |
| contrôles | 33/46, puis 7/11 pour la frappe | 51/51 |

Non-régression : `ui-clavier-caisse-detail.js` (choix dans la liste, « QD », cellule de quantité, stock insuffisant)
6/6 avant et après sur domain2. Ce test vise `localhost:8080` en dur : lancé tel quel, il échoue sur un autre serveur
que celui de sa base ; il a été relancé en réécrivant l'adresse. La vente en dépôt (`VenteEnDepotCtr`) contient le
même code de recherche produit : traitée ensuite, voir ci-dessous.

**Vente en dépôt** (même test, `SCAN_ECRAN=depot`, dépôt d'essai créé puis retiré). Avant (28e7ffad8) : 35/52, mêmes
deux défauts (scans répétés perdus sous charge, code tronqué « 6179 »), 15 scans perdus sur 20 en rafale. Mêmes
corrections dans `VenteEnDepotCtr`. Après : 53/53, 0 perdu sur 40, ventes bien sur le dépôt. Non-régression sur la même
version : vente au comptant 51/51, caisse au clavier 6/6, numérotation des ventes (officine et dépôt) 13/13.

**Non reproduit** : aucun « en cours de chargement » de plusieurs secondes côté serveur au pic réel rejoué deux fois
plus vite, sauvegarde comprise. Ce que l'essai ne reproduit pas encore : des états lourds lancés pendant le pic
(suggestion, Ticket Z long ; voir le rapport de charge du 29/10, § 4.1 et 4.2 : 5 fils seulement), un poste client
lent ou un réseau lent, et les ventes à crédit (tiers payant), rejouées ici au comptant.

Contrôles :

- premier rejeu cassé côté essai (seconde touche Entrée non frappée, poste de test à 0,2 Go de mémoire libre) : écarté ;
- second rejeu : 184/184 ventes, 1 scan perdu, 0 interblocage, tas Java ≤ 2,1 Go, 2 sauvegardes réussies ;
- scan perdu : reproduit par test (avant 33/46), corrigé (après 51/51), non-régression clavier 6/6 ;
- vente en dépôt : reproduit (35/52), corrigé (53/53), non-régression 51/51, 6/6, 13/13.

## Plantages au relevé de nuit, à la sauvegarde et aux SMS : appaul (11/11)

**Demande** : « Serveur arrêté » et « caisses figées » chez appaul, réglée en `KEY_VALORISATION_ECRITURE_JSON = 0`,
`KEY_VALORISATION_SOURCE = TABLE`, `KEY_VALORISATION_JOURNALIERE = 1`, souvent aux heures des SMS ou des sauvegardes.

**Méthode** : copie `appaul_perf` (20 Go, données du 27/10) passée aux réglages d'appaul, plus `KEY_SMS_CLOTURE_CAISSE
= 1` et SMS récapitulatif à 0, 9, 13, 18, 19 et 20 h. Domaine Payara à part (version d'intégration 66cadaf0d, 5 fils
HTTP), horloge de la JVM décalée (`-Duser.timezone`) pour amener 00:05 et 13:05/13:20 sans toucher au poste. Pendant
chaque essai : rejeu de l'heure de pointe réelle d'appaul (`charge-officine.js`, 15/11/2025 11 h, 5 caissiers, vitesse
réelle) et `perf/surveiller-serveur.js` (sonde HTTP toutes les 2 s, JVM vivante, tas, requêtes en cours dans la base,
journal ; verdict ECHEC si la JVM disparaît, si le serveur ne répond pas 10 s, en cas d'OutOfMemoryError, d'arrêt ou
d'erreur du relevé).

| Essai | Ce qui coïncide | Ventes | Article ajouté (méd. / 90 %) | Pire sonde | Verdict |
|---|---|---|---|---|---|
| nuit, 3 Go | SMS récap 0 h ; à 00:05 relevé (95 s, 33 s à vide) + valorisation + sauvegarde (594 s, 1,66 Go) | 184 | 0,68 / 1,15 s ; pendant le relevé 1,10 / 1,70 s | 6 s (poste de test à 0,8 Go libre) | OK |
| jour, 3 Go | sauvegarde de 13:05 (213 s), SMS de 13:20 | 184 | 0,49 / 0,71 s | < 2 s | OK |
| SMS, 3 Go | 20 SMS réellement envoyés à un fournisseur qui accepte la connexion et ne répond jamais, sauvegarde de 17:05 | 119 | 0,48 / 0,70 s | < 2 s | OK |
| nuit, 512 Mo | comme l'essai de nuit, mémoire Java d'un Payara neuf | 132 | 0,47 / 0,70 s | 2 s | OK (5 GC complets) |

- **Le défaut n'est pas reproduit** : ni arrêt, ni gel, ni attente de verrou, ni erreur grave (hors SLF4J au
  démarrage). Pas de correction sans reproduction.
- Relevé de 00:05 sous charge : 95 s au lieu de 33 s, caisses ralenties d'environ 0,4 s pendant ce temps.
- Sauvegarde : lecture de la base sans verrou (`--single-transaction`), 1 à 2 requêtes de lecture de 2 à 3 min.
- SMS : chaque envoi reste bloqué 30 s (délai de lecture) en gardant une transaction, sur un seul fil asynchrone ; après
  7 échecs le coupe-circuit suspend les envois. Aucun effet sur les caisses.
- Un scan perdu dans l'écran (1 sur 439, nuit, pendant la sauvegarde) : aucune requête d'ajout envoyée, serveur au
  repos à ce moment. Non reproduit ensuite (0 sur 717). L'essai relève désormais, pour un geste en échec, toutes les
  requêtes parties (même sans réponse) et le parcours du scan dans l'écran.
- La copie n'a pas l'historique de vie du serveur d'appaul (`t_serveur_vie` est postérieure au 27/10) : la mémoire Java
  et la cause des arrêts chez eux restent inconnues.

**Pour aller plus loin, il faut chez appaul** : le `server.log` d'une nuit de plantage, la table `t_serveur_vie`
(démarrages, arrêts et leur cause, options de la JVM : aucune donnée de patient) et la mémoire Java configurée.

**Rejouer** (domaine d'essai, copie aux réglages d'appaul) :
`BASE=… SERVEUR_PID=… PAYARA_DOMAINE=… DB_TEST=appaul_perf MARIADB_OPTIONS=… DUREE_MIN=75 node perf/surveiller-serveur.js`
en même temps que `ROLES=caisse PALIERS=5 REJOUER='2025-11-15 11:00' node perf/charge-officine.js` ; code de sortie 1 si
le verdict est ECHEC.

## Lenteurs chez appaul (journal du 12/11)

Rapport dédié : [RAPPORT_LENTEURS_APPAUL_2026-11-12.md](RAPPORT_LENTEURS_APPAUL_2026-11-12.md).

- `ca-all` passe de 6,4 s à 0,02 s, et `ca-achats-ventes` de 4,8 s à 0,45 s : la date est filtrée sans `DATE()`, l'index sert à nouveau.
- La fiche article n'est plus calculée deux fois à l'ouverture du détail, et la touche Entrée ne lance plus deux recherches.
- Les sauvegardes se font sur le serveur seul, aux horaires choisis, avec un verrou dans la base. Avant, chaque poste lançait un dump à hh:05 et marquait « interrompues » les sauvegardes des autres.
- Tableau de bord : alertes de 4,6 s à 0,1 s, tuiles de 2,6 s à 0,1 s (« non vendus » limité aux ventes de la période, ruptures calculées une fois). Cloche : compteur des avoirs de 0,4–2 s à 3 ms.
- Balance d'un mois : 0,98 s juste après le tableau de bord, au lieu de 4,2 à 5 s. Il reste une condition : un mois de ventes occupe environ 3,7 Go de pages (UUID aléatoires), donc la mémoire tampon de MariaDB d'appaul doit faire au moins 4 à 5 Go (réglage du serveur, à décider).

## État de contrôle des achats : liste des en-têtes, détail d'un bon à la demande (14/11)

Mesure de l'utilisateur sur son poste : 709 ms d'attente pour un seul BL du jour (BL 95623, plus de 130 lignes).
`GET etat-control-bon/list` renvoyait tout le bon : chaque ligne et son produit, pour chaque BL de la page. La grille
n'en affiche que l'en-tête ; seules la fenêtre « Voir le détail du contrôle » et quatre valeurs de l'en-tête (statut du
contrôle, avoir, écart, nombre de lignes) se servaient des lignes.

Correction :

- l'écran demande `list?lignes=0` : en-têtes seuls, les quatre valeurs étant agrégées en base (une requête par paquet
  de 500 BL, mêmes règles que le calcul Java, `ResumeLignes`) ;
- `GET etat-control-bon/{id}/lignes` : lignes d'un bon, en une requête, quand on ouvre son détail ;
- l'impression, l'export Excel, le nombre et le tableau de bord passent eux aussi par les en-têtes seuls ;
- sans le paramètre `lignes`, la réponse de `list` est inchangée (applications mobiles) ;
- la liste est triée par date du BL, puis par date d'entrée et identifiant : la date du BL n'ayant pas d'heure, des BL
  du même jour pouvaient paraître sur deux pages, ou sur aucune.

Mesures sur domain3 (copie `laborex_audit`), test `achats/test-controle-bons-a-la-demande.js` :

| Cas | Avant | Après |
|---|---|---|
| Jeu d'essai, page de 20 BL dont un de 150 lignes (écran) | 617 ms, 211 093 octets | 354 ms, 17 478 octets |
| 21/12/2023, 15 BL dont un de 445 lignes (écran) | 2 416 ms, 1 868 410 octets | 338 ms, 12 792 octets |
| 12 au 23/10/2026, page de 20 BL (écran) | 563 ms, 198 283 octets | 341 ms, 17 776 octets |
| 12 au 23/10/2026, 253 BL et 1 952 lignes d'un coup (impression, export, tableau de bord) | 2 932 ms, 2 302 674 octets | 362 ms, 225 906 octets |
| Détail à la demande, BL de 445 lignes | (dans la liste) | 267 ms, 208 065 octets |
| Détail à la demande, BL de 150 lignes | (dans la liste) | 255 ms, 68 105 octets |
| Détail à la demande, BL de 98 lignes | (dans la liste) | 181 ms, 47 425 octets |

Les temps « écran » vont du clic sur Rechercher à la grille affichée ; ceux du détail, du clic sur l'icône aux lignes
affichées.

Rejoué le 16/11 sur l'intégration (`integration/recette-2026-10-29`, 1991fe41c, puis la même avec la correction) :
21/12/2023 à l'écran, 2 197 ms et 1 868 410 octets avant, 324 ms et 13 317 octets après ; 12 au 23/10/2026 à
l'écran, 541 ms et 203 760 octets avant, 324 ms et 18 476 octets après ; détail d'un BL de 445 lignes : 322 ms.

## Plan du 21/11, lot 2 : prévision, analyse des tiers payants, recherche des périmés (21/11)

Branche `plan/21112026`. Deux séries de mesures :

- **copie d'appaul** (port 3306, base `appaul`) : requêtes SQL rejouées en lecture seule avec le client `mariadb` ;
  ancienne et nouvelle forme rendent le même résultat (empreinte MD5 identique) ;
- **domain4** sur la base de test `laborex_audit` : appels de l'écran mesurés par `perf/mesure-plan2111-lot2.js` (un
  appel à froid, puis la médiane de 3 avant et de 5 après). Les réponses avant / après ont été comparées une à une :
  mêmes lignes et mêmes totaux partout ; seul change l'ordre des ex aequo, désormais départagés par le nom.

### 4.3 Prévision : « Dernière vente » d'un produit très vendu

La fenêtre d'un produit lisait toutes ses ventes depuis l'origine pour n'en garder qu'une. Elle lit maintenant la
dernière ligne de vente par l'index (produit, date) puis, au besoin, les ventes clôturées depuis cette date.

| Copie d'appaul, produit le plus vendu (81 235 lignes) | Avant | Après |
|---|---|---|
| Dernière vente, à froid | 15,9 s | 2,3 ms |
| Dernière vente, à chaud | 5,6 s | 2,3 ms |

Sur `laborex_audit` (peu de ventes par produit), la fenêtre passe de 160-176 ms à 138-148 ms. Test :
`achats/test-prevision-derniere-vente-2111.js` (25 produits variés et deux cas limites contre l'ancienne requête).

### 14 Analyse des tiers payants

La requête gardait ses tables, ses jointures et ses conditions, mais MariaDB partait des utilisateurs et relisait
toutes les ventes depuis l'origine. L'ordre de lecture est maintenant imposé, au choix selon les volumes :

- par la date de la vente ;
- par les rattachements des tiers payants visés (identifiant, nom cherché, groupe) ;
- par tous les rattachements, quand il y en a moins que de ventes sur la période (cas de `laborex_audit`).

Le nom du tiers payant de l'état est lu sur sa fiche au lieu de recalculer l'analyse. L'onglet du PDF s'ouvre dans
le clic : Firefox ne demande plus d'autorisation.

| Copie d'appaul (requête SQL) | Avant | Après |
|---|---|---|
| Liste, un mois | 2 952 ms | 212 ms |
| Liste, un an | 17,7 s à froid, 4,4 à 4,7 s à chaud | 2,3 s |
| Parts des tiers payants, un an | 3 414 ms | 1 363 ms |
| Détail d'un gros tiers payant, un mois | 3 073 ms | 134 ms |
| Détail d'un gros tiers payant, un an | 3 670 ms | 603 ms |
| Détail d'un petit tiers payant, un mois | 7 ms | 6 ms |

| `laborex_audit`, appel de l'écran (médiane) | Avant | Après |
|---|---|---|
| Liste, un mois | 414 ms | 242 ms |
| Liste, un an | 1 438 ms | 1 234 ms |
| Recherche « MUGEF », un mois / un an | 306 / 589 ms | 173 / 274 ms |
| Détail MUGEFCI, un mois / un an | 180 / 246 ms | 110 / 231 ms |
| CSV, un an | 1 292 ms | 1 246 ms |
| Excel, un mois (à froid) | 708 ms (2 908 ms) | 257 ms (261 ms) |
| PDF, un mois (à froid) | 563 ms (3 287 ms) | 300 ms (284 ms) |
| PDF du détail, un an | 1 848 ms | 377 ms |

Une première version, lisant toujours par la date sans filtre, rendait la liste d'un an plus lente sur
`laborex_audit` (1,4 s → 2,7 s) : le choix du chemin a été étendu à ce cas avant la livraison. Test :
`analyse/test-analyse-tierspayant-lenteur-2111.js` (23 cas contre l'ancienne requête, écran, CSV, Excel, PDF).

### 17 Recherche des périmés

Sur la copie d'appaul, la plupart des lots n'ont pas de date de péremption : MariaDB partait des fiches de stock et
relisait tous les lots de chaque produit, trois fois par appel (nombre, totaux, page). Les lots sont maintenant lus en
premier (STRAIGHT_JOIN posé par l'inspecteur `OrdreLectureVentes`, requêtes des périmés seulement), et le nombre et
les totaux en une seule requête. Le badge de la cloche reste un simple compte.

| Copie d'appaul (requêtes SQL) | Avant | Après |
|---|---|---|
| Appel de l'écran : nombre + totaux + page | 806 + 773 + 872 ms | 23 + 20 ms |
| Badge (6 mois) | 0,6 ms | 0,6 ms |

| `laborex_audit`, appel de l'écran (médiane) | Avant | Après |
|---|---|---|
| Page 1 (à froid) | 57 ms (124 ms) | 14 ms (30 ms) |
| Péremptions à 6 mois | 35 ms | 16 ms |
| CSV | 24 ms | 11 ms |

Test : `retours/test-perimes-lecture-2111.js` (13 cas contre l'ancienne requête : lots, ordre, nombre, totaux, badge,
produits, CSV).

## Balance comparative et CA par emplacement / famille : appaul et capitale (29/11)

Demande du 29/11 : mesurer « Balance Vente/Caisse2 » (onglets « Analyse comparative » et « Évolution par mode de
paiement ») sur « 6 derniers mois » et « 3 dernières années », et « CA emplacement / famille » (par zone, par famille,
zone puis famille) sur les mêmes périodes.

Méthode : version de l'intégration du 29/10 (637beb7da), domaine d'essai isolé (5 fils HTTP, -Xmx3g), instance MariaDB
d'essai (buffer pool 2,1 Go), copies `appaul_perf` (27/10) et `capitale_perf` (copie du 29/11, envois coupés). Lecture
seule. Chaque mesure va du clic sur la liste jusqu'à l'écran prêt (réponse, masque retiré, grille remplie) ; chaque
calcul est refait 3 fois en alternant les périodes. Le temps est presque entièrement côté serveur (écart navigateur
< 0,5 s).

Volumes : appaul 108 685 ventes sur 6 mois, 693 356 sur 3 ans ; capitale 128 k sur 6 mois, 490 k sur 3 ans.

| Écran / calcul | appaul 6 mois | appaul 3 ans | capitale 6 mois | capitale 3 ans |
|---|---|---|---|---|
| Balance, analyse comparative | 5,3 – 7,4 s | 26 – 34 s | 1,7 – 2,0 s | 12,4 – 15,6 s |
| Balance, évolution par mode | 4,5 – 7,6 s | 31 – 38 s | 1,9 – 2,7 s | 13,6 – 15,6 s |
| CA par famille | 2,8 – 5,3 s | 18,5 – 19,7 s | 3,4 – 3,8 s | 11,0 – 11,5 s |
| CA zone puis famille | 3,4 – 4,9 s | 21,7 – 22,8 s | 3,5 – 4,2 s | 11,5 – 15,2 s |
| CA par zone | 2,6 – 3,7 s | 18,0 – 20,5 s | 3,9 – 5,1 s | 12,9 – 18,1 s |

Ouverture des onglets (3 dernières semaines) : 0,3 – 0,7 s. Aucun message d'erreur, aucune erreur JavaScript, grilles
remplies partout (« Par famille » donne 2 lignes sur appaul : la base n'a que deux familles). Verdicts au plafond de
15 s : appaul CA 10/13 (les trois « 3 ans » au-dessus), capitale 17/21 (les « 3 ans » au-dessus) ; balance « 3 ans »
d'appaul au-dessus de 25 s à chaque passage.

Observations :
- la balance « 3 ans » calcule une balance par tranche plus une par mois (≈ 36) ; l'onglet « Évolution par mode »
  rappelle la même API avec les mêmes paramètres, donc refait tout le calcul ;
- le CA « 3 ans » est une seule requête qui parcourt environ 2 millions de lignes de détail (appaul) ;
- appaul est 2 à 3 fois plus lent que capitale sur la balance pour un volume comparable ; la cause n'est pas encore
  analysée.

Pistes (non faites, à décider) : réutiliser dans l'onglet « Évolution par mode » le résultat déjà calculé par
« Analyse comparative » ; agrégats journaliers ou mensuels des ventes pour les périodes longues (balance et CA).

Rejouer : `src/test/e2e/perf/test-perf-balance-ca-emplacement.js` (variables BASE, DB_TEST + E2E_BASE_LIBRE=1,
REPET, PLAFOND_S, ECRANS=balance,ca, SORTIE pour le JSON des mesures).

### Optimisation (29/11, suite)

Causes mesurées sur la copie d'appaul :
- balance « 3 ans » : la requête annuelle de la balance (9 à 22 s par année) refaisait le travail des 36 mois déjà
  calculés pour le graphique, et sa table de travail par vente débordait de la mémoire (un mois : 0,4 s) ;
- l'onglet « Évolution par mode » rappelait la même analyse avec les mêmes paramètres ;
- CA « 3 ans » : une seule requête, lue sur un seul cœur.

Corrections :
- les lignes brutes de la balance (sommes SQL, avant conversion) sont lues mois par mois (jour par jour pour
  « 3 semaines »), et chaque tranche est calculée sur la fusion de ses sous-périodes (`SourceBalance.fusionner`) :
  conversions et règles de la balance appliquées une fois, sur les sommes fusionnées ;
- l'onglet « Évolution par mode » reprend la réponse que l'autre onglet vient de calculer pour la même période
  (moins de 5 minutes) ; redemander la même période dans le même onglet recalcule ;
- le CA d'une période d'au moins 4 mois est lu en 6 morceaux de mois entiers, en parallèle, puis additionné ligne à
  ligne dans l'ordre d'un GROUP BY (`CaZoneGeoServiceImpl.lignesParMorceaux`).

Mesures (même méthode, 3 passages, min – max) :

| Écran / calcul | appaul avant | appaul après | capitale avant | capitale après |
|---|---|---|---|---|
| Balance, analyse comparative, 6 mois | 5,3 – 7,4 s | 4,5 – 5,4 s | 1,7 – 2,0 s | 2,0 – 2,3 s |
| Balance, analyse comparative, 3 ans | 26 – 34 s | **12,0 – 13,4 s** | 12,4 – 15,6 s | **4,5 – 5,1 s** |
| Balance, évolution par mode, 3 ans | 31 – 38 s | **0,1 s** (reprise) | 13,6 – 15,6 s | **0,1 s** (reprise) |
| CA par famille, 3 ans | 18,5 – 19,7 s | **5,2 – 6,4 s** | 11,0 – 11,5 s | **3,5 – 3,8 s** |
| CA zone puis famille, 3 ans | 21,7 – 22,8 s | **4,9 – 6,3 s** | 11,5 – 15,2 s | **3,7 – 3,9 s** |
| CA par zone, 3 ans | 18,0 – 20,5 s | **6,6 – 7,8 s** | 12,9 – 18,1 s | **3,6 – 3,7 s** |
| CA, 6 mois | 2,6 – 5,3 s | 1,3 – 3,7 s | 3,4 – 5,1 s | 1,1 – 1,4 s |

Test de performance : appaul 21/21, capitale 21/21 (plafond 15 s ; avant : 16/21 et 17/21).

Vérifications :
- avant / après (`perf/compare-reponses.js`) : réponses de l'API de l'ancienne version (637beb7da) et de la nouvelle
  comparées valeur par valeur, balance et CA, 6 mois, 3 ans, période en cours : appaul 12 réponses, capitale 12,
  0 écart (un premier passage a relevé l'étiquette de zone d'une ligne « par famille » prise sur une autre ligne :
  corrigé par le tri des lignes fusionnées) ;
- rapprochement à l'écran (`perf/test-rapprochement-analyse-balance.js`) : chaque année et chaque semaine de l'analyse,
  et quatre mois du graphique, comparés champ par champ (14 indicateurs, chaque mode, mobile) à l'onglet « Balance »
  recherché sur les mêmes dates ; nombre de ventes de chaque année contre la base ; onglet « Évolution par mode »
  contre l'analyse. 22/22 sur l'ancienne version (appaul), 22/22 sur la nouvelle (appaul, capitale) ;
- cohérence : `SourceBalanceFusionCoherenceTest` (5 000 cas : fusion de périodes disjointes = somme unique, valeurs
  nulles, décimales) et `CaZoneGeoMorceauxCoherenceTest` (5 000 découpages sans trou ni recouvrement, 3 000 fusions) ;
  chacun échoue si la fusion additionne des valeurs tronquées. Tests unitaires : 2 761, 0 échec.

Déploiement : nouvelles méthodes d'EJB (`lireSourceAsync`, `lignesAsync`) : supprimer `generated/policy/prestige`
entre le retrait et le déploiement (politique JACC figée).

## Classification ABC, 20/80, feuille de match, produits annulés, suggestion (29/11)

Branche `PRES-/lenteurs-abc-suggestion-2911`. Mesures sur **appaul** (domain4, port 11090, branché sur appaul) avec le
WAR de référence (ancien code) puis avec celui de la branche. Les tests d'écran ont été lancés un par un. D'autres
sessions chargent appaul en même temps : les temps varient de 30 % d'un passage à l'autre.

### Principe repris

Les deux écrans rapides servent de modèle :

- **Articles vendus, récapitulatif** (`OrdreLectureVentes`). Les ventes de la période sont lues d'abord, par leur
  date. La requête impose cet ordre avec `STRAIGHT_JOIN` et filtre la colonne brute (`dt_UPDATED >= du AND
  dt_UPDATED < au + 1 jour`), pas `DATE(dt_UPDATED)`. Sans cela, MariaDB part des utilisateurs de l'emplacement et
  relit toutes leurs ventes depuis l'origine.
- **Garde** (`CalculGardeCache`). Le calcul est gardé 5 minutes : les pages suivantes, le PDF et les exports le
  reprennent au lieu de le refaire. Pour les états, la même idée passe par `CacheEtats` : même session, mêmes
  filtres, 5 minutes au plus.

Une règle s'y ajoute, constatée ici. MariaDB fusionne une table dérivée (un `SELECT` dans le `FROM`) avec la requête
qui l'entoure, et l'ordre imposé est alors perdu. Le regroupement se fait donc dans la requête plate elle-même. Sur
appaul, on passe de 3 s à 0,2 s, avec les mêmes lignes.

### Ce qui change

| Écran | Changement |
|---|---|
| Classification ABC | Les procédures `analyse_abc_par_*` lisent les ventes par leur date (migration **V7.6.44**). Le résultat de l'écran est gardé (`CacheEtats` « classification-abc ») ; les pages 2 et suivantes, le PDF, les exports et la suggestion le reprennent. |
| 20/80 | Les procédures `analyse_20_80_par_*` lisent les ventes par leur date et départagent les ex aequo par l'identifiant du produit (V7.6.44). Le résultat est gardé (« vingt-quatre-vingt ») ; le PDF, le CSV et la suggestion le reprennent. |
| Feuille de match | Même procédure que l'ABC par quantité, même cache. Les achats de la période sont lus sur la colonne brute. À l'impression détaillée, la « vente hebdo » est lue en une seule fois, au lieu d'une lecture de 3 s par lot de 900 produits. Un index (produit, date) sur les lignes de BL (migration **V7.6.45**) sert à la dernière entrée et aux achats de la période. |
| Produits vendus annulés | Les ventes de la période sont lues par leur date et le filtre caissier est passé en paramètre. Une seule lecture (« produits-vendus-annules ») donne le nombre, la page et l'édition ; les pages suivantes la reprennent. |
| Suggestion (depuis l'ABC, la feuille de match ou le 20/80) | Les produits retenus et leurs couples produit-grossiste sont lus par lots de 500, au lieu d'une à trois requêtes par produit. L'ancienne recherche reste faite pour un produit qui a plusieurs couples actifs (2 sur capitale, 0 sur appaul), ou si la lecture groupée échoue. |

Au-delà de **3 ans (1 095 jours)**, chaque procédure lance la même requête sans ordre imposé. Sur une période aussi
longue, presque toutes les ventes sont lues de toute façon, et l'ordre que choisit MariaDB reste le plus rapide. Sur
appaul, en partant des ventes plutôt qu'avec l'ordre choisi par MariaDB :

| Période | 20/80 par CA | ABC par CA |
|---|---|---|
| 2 ans | 11,6 s → 11,7 s | 7,2 s → 5,7 s |
| 3 ans | 13,0 s → 13,3 s | 8,6 s → 8,4 s |
| 4 ans | 15,9 s → 20,2 s | 11,8 s → 12,7 s |
| Tout l'historique (2016 → 2026) | 28,7 à 30,4 s → 32,7 à 38,6 s | 19,5 s → 19,1 s |

Les deux branches de chaque procédure sont identiques au `STRAIGHT_JOIN` près ; un script l'a vérifié pour les six.

### Défaut corrigé en passant

**Produits annulés** : « Rechercher » rechargeait la page courante au lieu de la page 1. Après avoir feuilleté
jusqu'à la page 4, une nouvelle période s'ouvrait donc à la page 4, ou sur une page vide si elle comptait moins de
lignes. Le défaut est confirmé : le contrôle « Rechercher affiche la page 1 » échoue sur l'ancien code (page 4, puis
page 7) et passe une fois la correction faite (`ProuduitsVenteAnnulesCtr.js`, `loadPage(1)`).

**20/80, filtre famille** : la grille et la suggestion envoyaient `codeFamile`, alors que la ressource lit
`codeFamillle`. Le filtre était donc perdu pour elles, mais appliqué au PDF (la servlet lit `codeFamile`) et au CSV.
Avec la famille « MEDICAMENTS » sur un mois, la grille montrait 960 produits, alors que le PDF et le CSV en donnaient
724. Le défaut est confirmé : le cas « mois, quantité, famille » du test du 20/80 échoue sur l'ancien code (grille
960 lignes contre 724 en base, CSV et PDF différents de la grille) et passe après la correction
(`VingthManagerCtr.js` : `buildParams` et `doBeforechange` envoient `codeFamillle`). La suggestion faite depuis la
grille filtrée retient maintenant ces 724 produits.

### Mesures avant / après (écran, du clic à l'affichage)

| Écran (appaul) | Avant | Après |
|---|---|---|
| ABC, affichage (trimestre, mois, an, grossiste) | 3,6 à 5,2 s | 0,5 à 3,3 s |
| ABC, page 2 | 3,7 à 5,0 s | 0,12 à 0,14 s |
| ABC, PDF (5 265 lignes, 110 pages) | 8,0 à 10,4 s | 4,1 à 4,6 s |
| ABC, CSV | 7,4 à 10,4 s | 3,9 à 4,9 s |
| 20/80, affichage | 1,6 à 5,5 s | 0,6 à 4,0 s |
| 20/80, PDF | 4,1 à 9,9 s | 0,27 à 0,73 s |
| 20/80, CSV | 4,0 à 8,7 s | 0,25 à 0,38 s |
| Feuille de match, affichage | 3,6 à 6,2 s | 0,55 à 3,7 s |
| Feuille de match, page 2 | 3,6 à 5,9 s | 0,14 à 0,28 s |
| Feuille de match, impression détaillée | 21 à 41 s | 4,7 à 12,0 s |
| Feuille de match, impression simple | 4,7 à 6,4 s | 0,43 à 1,25 s |
| Produits annulés, affichage | 5,5 à 5,8 s | 0,15 à 0,28 s |
| Produits annulés, page suivante | 5,7 à 6,5 s | 0,06 à 0,08 s |
| Produits annulés, édition (servlet) | 2,9 s | 0,05 s |
| Suggestion (ABC, feuille de match, 20/80) | 5,6 à 5,8 s | 0,6 à 1,0 s |

Un affichage qui dépasse 1 s est celui d'une année, ou du 20/80 sur un trimestre. Ce temps est celui du calcul de la
procédure : il est fait une fois, puis repris. Le PDF de l'ABC garde 4 à 5 s pour la mise en page des 5 265 lignes.

Procédures seules (appaul, ancien → nouveau) :

| Période | ABC | 20/80 |
|---|---|---|
| Un mois | 2,9 à 3,2 s → 0,43 à 0,60 s | — (aucune ligne hors emplacement) |
| Trimestre | 3,3 à 4,1 s → 0,74 à 1,9 s | 3,6 à 3,9 s → 1,1 à 1,6 s |
| Un an | 4,9 à 6,0 s → 3,0 à 4,0 s | 7,3 à 8,2 s → 4,9 à 6,1 s |
| Plus de 3 ans | même plan qu'avant | même plan qu'avant |

Pour l'impression détaillée (5 265 produits), la « vente hebdo » passe de 19 966 ms à 194 ms. Avec l'index V7.6.45,
la dernière entrée des 5 265 produits passe de 5,0 s à 2,4 s, et les entrées des 3 derniers mois de 1,2 s à 0,37 s.

### Tests

Les tests d'écran passent par les clics de l'écran : menu, Du / Au, Filtres, Rechercher, page suivante, boutons
d'impression et d'export. Ils retirent leurs données. Chaque test échoue sur l'ancien code, puis passe sur le nouveau.

| Test (`src/test/e2e/lenteurs-2911/`) | Rapprochement | Cohérence | Délai (plafond) | Ancien code | Nouveau |
|---|---|---|---|---|---|
| `test-abc-lenteur-2911.js` | pages 1 et 2, CSV complet et PDF = ancienne procédure, ligne par ligne (CIP, classe, quantité, CA, marge, part, cumul) | A + B + C = total, parts = 100 %, cumul final 100 %, classes dans l'ordre | affichage < 3 s (un an : 6 s), page 2 < 1 s, PDF < 10 s, CSV < 6 s | 30/34 | 34/34 |
| `test-2080-lenteur-2911.js` | grille = ancienne procédure, ex aequo comparés par groupe ; CSV = grille ligne par ligne ; chaque CIP dans le PDF | tri par le critère, CA de la liste ≤ 80 % du CA de la période, stock total = stock + réserve | affichage < 4 s (un an : 12 s), PDF < 4 s, CSV < 3 s | 16/24, et 25/29 avec le cas famille | 29/29 |
| `test-feuille-match-lenteur-2911.js` | pages 1 et 2 = ancienne procédure ; fréquence, quantité achetée et UG = base selon l'ancienne définition de la période ; chaque produit dans les deux impressions | quantités achetées décroissantes avec ce tri, UG et quantités ≥ 0 | affichage < 3 s (un an : 5 s), page 2 < 1,5 s, détaillée < 15 s, simple < 5 s | 27/31 | 31/31 |
| `test-produits-annules-lenteur-2911.js` | pages 1 à 4 et total = ancienne requête ; chaque CIP dans le PDF (« SAUTÉ » faute de modèle, voir plus bas) | aucun doublon, ordre alphabétique, quantités > 0, page 1 après « Rechercher » | affichage < 1,5 s (un an : 3 s), page suivante < 0,5 s, PDF < 5 s | 13/19 | 27/27 |
| `test-suggestion-lenteur-2911.js` (bilan avant / après) | lignes écrites = liste de l'ancienne procédure (produit, grossiste, quantité, prix d'achat) ; nombre annoncé = lignes écrites | montant = quantité × prix d'achat, quantité > 0 | < 3 s | 25/28 | 37/37 |
| `test-procedures-lecture-par-date.js` (procédures du fichier V7.6.44, appaul et capitale) | ancienne = nouvelle : mêmes lignes, même ordre | parts, cumuls, classes, plafond de 80 % ; 10 cas tirés avec une graine fixe | ≤ 100 jours < 3 s, ≤ 400 jours < 8 s, au-delà ≤ ancien + 25 % | 3/5 (appaul et capitale) | 5/5 (appaul : 18 cas, 185 044 lignes ; capitale : 246 463 lignes) |
| `test-vente-hebdo-feuille.js` | nouvelle lecture = ancienne lecture par lots, produit par produit | valeurs ≥ 0, somme ≤ total des 28 jours / 4 | < 1 s | 11/12 (`CODE=ancien`) | 12/12 |
| `ProduitsAnnulesPaginationCoherenceTest` (unitaire) | — | milliers de listes et de tailles de page tirées au hasard (graine fixe) : les pages mises bout à bout redonnent la liste, sans doublon ni perte ; taille 0 = tout | — | nouvelle méthode | 1/1 (suite complète : 2 757 tests, 0 échec) |

Bilan de la suggestion, en base : une suggestion « is_Process » par grossiste retenu, une ligne par produit retenu,
autant de couples produit-grossiste créés que de produits retenus sans couple, aucune autre suggestion modifiée. Le
test retire ensuite les suggestions, leurs lignes et les couples créés (13 suggestions retirées).

Cas variés :

- périodes : un jour, un mois, un trimestre, un an, 3 ans, 4 ans, tout l'historique, une période sans vente, et
  10 périodes tirées avec une graine fixe (de 1 jour à 2 ans) ;
- tris : chiffre d'affaires, quantité, marge, quantité achetée ;
- filtres : grossiste, famille, rayon, plusieurs filtres combinés, un caissier ;
- emplacement de l'utilisateur, toute la pharmacie ;
- produits déconditionnés avec leur parent, produits désactivés, liste d'un seul produit ;
- ex aequo à la limite des 80 % ;
- suggestion vers un seul grossiste, vers 11 grossistes, et filtrée sur une famille (9 grossistes) ;
- 20/80 filtré sur une famille (grille, PDF, CSV, suggestion).

Où chaque donnée apparaît, et quel test la compare :

| Donnée | Endroits | Test |
|---|---|---|
| Classement ABC | grille, PDF, CSV, procédure en base, suggestion | test-abc, test-suggestion, test-procedures |
| Liste 20/80 | grille, PDF, CSV, procédure, suggestion | test-2080, test-suggestion, test-procedures |
| Feuille de match | grille, impression détaillée, impression simple, base | test-feuille-match, test-vente-hebdo |
| Produits annulés | grille, total, PDF, base | test-produits-annules, ProduitsAnnulesPaginationCoherenceTest |
| Suggestion créée | message de fin, `t_suggestion_order` et ses lignes, `t_famille_grossiste` | test-suggestion |

### Limites et suites

- « Créer suggestion » demande encore confirmation par `Ext.MessageBox.confirm`.
- `inventaire/produit-annules` garde sa propre requête, qui n'a pas été reprise.
- Le modèle `article_inventaire.jrxml` manque dans `D:\CONF\LABOREX\REPORTS` et dans le dépôt. Sur ce poste,
  l'édition des produits annulés ne produit pas de PDF, avant comme après. Le test mesure la servlet et marque le
  contrôle du contenu « SAUTÉ ».
- `scr_report_pdf` pointe vers le dossier de domain1 : sur domain4, l'onglet du PDF répond 404. Le test lit alors le
  fichier sur le disque.
- Les codes sont coupés dans les PDF, à 10 caractères (14 pour la feuille de match simple). Le test compare sur
  cette largeur.
- ABC : le filtre grossiste de la barre d'outils se trouve dans « Filtres ».
- Au-delà de 3 ans, il n'y a aucun gain : toutes les ventes sont lues.
- L'impression détaillée de la feuille de match prend encore 5 à 12 s, à cause de la mise en page Jasper et de la
  dernière entrée.
- Suggestion : appaul n'a aucun produit retenu sans couple produit-grossiste. La création d'un couple reprend
  l'ancien code, mais ce cas n'est pas exercé sur cette base.
- 20/80 « toute la pharmacie » (emplacement vide) : aucune ligne, avant comme après, mais 0,26 s au lieu de 0,03 s.
- Les numéros V7.6.44 et V7.6.45 sont à vérifier contre les branches des autres sessions avant la fusion.
- Appaul a reçu par Flyway une version de V7.6.44 antérieure au seuil des 3 ans. Les procédures y ont été
  réinstallées depuis le fichier. La somme de contrôle Flyway diffère, sans conséquence (`validateOnMigrate`
  désactivé).

## Journal des ventes en saisie : ouverture, et nettoyage au changement de jour (29/11)

**Cause.** `GET v1/vente-saisie/journal` relisait tout `vente_journal_saisie` et recalculait chaque empreinte, à chaque
ouverture, chaque recherche, chaque CSV et chaque PDF : environ 200 000 lignes par an. Pendant ce temps, le verrou du
service faisait attendre les gestes des caisses (mise en attente, Retour…).

**Correction 1 : point de contrôle** (`util.vente.ControleChaine`, table `vente_journal_controle`, migration V7.6.49).
- L'ouverture ne vérifie plus que trois choses : la ligne du point de contrôle, les lignes écrites depuis, et celles de
  la période affichée.
- Le bouton « Contrôle complet » relit tout. Sa confirmation se fait dans le bouton.
- Une rupture relance le contrôle complet. La ligne désignée est donc la même qu'avant, et le point est effacé.
- L'en-tête, le CSV et le PDF donnent la date du dernier contrôle complet.
- Limite : une ligne ancienne, hors période, retouchée sans toucher à la chaîne n'est vue que par le contrôle complet.

Mesures du banc appaul (604 000 lignes, 3 ans), serveur au repos, vrai clic sur le menu :

| Geste | Avant | Après |
|---|---|---|
| Ouverture de l'écran (menu → en-tête rempli) | 8,8 à 10,6 s | 1,6 s |
| « Rechercher » (même période) | 8,4 s | 0,08 s |
| Ouverture après 1 300 gestes ajoutés dans la journée | 10,6 s | 1,6 s |
| Contrôle complet (bouton) | (inexistant) | 7,7 s |
| PDF du journal | 9 s et plus (contrôle complet) | 0,35 s |

**Correction 2 : nettoyage au changement de jour** (`util.vente.NettoyageJournal`, `job.JournalSaisieNettoyage`).
- Ce qui est retiré : les lignes des ventes clôturées sans incident (seulement `DEBUT_SAISIE`), des jours passés.
- Ce qui est gardé : tout le reste, en particulier :
  - les mises en attente, Retours, reprises, interruptions, abandons et expirations ;
  - les refus ;
  - le jour courant.
- Avant tout retrait, le passage contrôle toute la chaîne, par morceaux de 5 000 lignes sous le verrou de lecture : une
  retouche, où qu'elle soit, arrête le passage (rien n'est retiré) et est signalée au Centre de support. Ajouté le 30/11
  après l'essai de bout en bout : une retouche placée avant la première ligne à retirer n'arrêtait pas le passage.
- Les lignes gardées sont rescellées par paquets de 2 000 :
  - chaque paquet est vérifié avant toute écriture ;
  - une ancre rend la chaîne vérifiable entre deux paquets.
- Le nettoyage est lancé à 00:10 ou au rattrapage du démarrage, et couvre tous les jours non traités.
- Ventes en attente : tous les jours depuis le dernier passage (31 au plus), au lieu de la seule veille.

Tests :
- Délai et rapprochement : `vente/test-journal-saisie-lenteur-2911.js`, 18/18. Il comporte 5 ruptures provoquées, toutes
  désignées, et compare écran, CSV, PDF et base.
- Cohérence, à graine fixe :
  - `ControleChaineCoherenceTest` (9 000 journaux) ;
  - `NettoyageJournalCoherenceTest` (4 000 journaux, paquets de 1 à 200 lignes, gestes écrits entre deux paquets) ;
  - `AttentesExpireesJoursTest` (20 000 cas).
- Ces tests échouent sur des versions volontairement fautives :
  - période non relue ;
  - rupture sans contrôle complet ;
  - paquet sans vérification, où la retouche est blanchie ;
  - nettoyage sans ancre.
- Bout en bout du nettoyage : `vente/test-journal-saisie-nettoyage-2911.js`, **18/18 sur appaul (30/11)**. Il simule un
  serveur éteint 3 jours puis redémarré, une vente pendant le nettoyage, le second passage et une retouche qui bloque.
  - Ancien code (integration 95cda6434) : échoue, aucune ligne retirée en 9 min, vente en attente de J-3 restée.
  - Premier passage du nouveau code : 16/18, la retouche placée avant les lignes à retirer n'arrêtait pas le passage
    (32 lignes retirées, aucun incident) ; corrigé, voir plus haut.
- Délai rejoué sur le WAR final (30/11, appaul) : 18/18, première ouverture sans point 10,8 s, contrôle complet 9,6 s,
  réouverture 1,6 s, « Rechercher » 0,06 s, PDF 0,55 s.

Mesures du nettoyage sur appaul (banc de 3 ans, 250 ventes par jour, serveur éteint 3 jours) :

| Mesure | Avant (ancien code) | Après |
|---|---|---|
| Lignes du journal | 364 863, rien retiré | 145 368 (219 495 retirées, 60 %) |
| Démarrage (redéploiement) | 38,9 s | 39,5 s |
| Première vente après le démarrage | 5,7 s | 5,6 s |
| Vente saisie pendant le nettoyage | — | 5,4 s ; début de saisie journalisé en 26 ms |
| Durée du nettoyage (tâche de fond) | — | 2 min 21 s |
| Ouverture de l'écran ensuite | — | 1,65 s (10 lignes contrôlées) |
| Vente en attente de J-3 | restée en base | expirée, tracée, retirée |

- **À faire** : non-régression `vente/test-journal-saisie-2511.js` et `vente/test-ventes-saisie-2411.js` : appaul n'a pas
  les droits des ventes en saisie, ces tests ne tournent que sur laborex_v1_db, après accord.

## Import de BL en masse : fichiers DPCI réels sur providence (02/12)

Demande de l'utilisateur : « tester l'importation sur la base providence et analyser les delais et le temps mis ; je pense
qu'il y a un peu de lenteur ». Deux fichiers DPCI du 01/12 : 20 BL et 1 416 lignes, puis 18 BL et 826 lignes, tous les
produits reconnus.

Les essais sont faits sur une copie, `zz_essai_providence`, sans écriture dans `providence`. Au déploiement, Flyway a
migré la copie de V7.6.49 à V8.0.1. Mesure par l'écran : `import-bl/mesure-import-dpci-0212.js`. Pour chaque fichier, elle
relève :
- le temps du clic à l'affichage ;
- le temps serveur de la requête ;
- le nombre de requêtes SQL, d'après les compteurs de MariaDB (nombres seulement).

Constats :
- **`providence` est en V7.6.49 : il lui manque l'index du code article grossiste (V7.6.54).** La recherche du code
  parcourt alors toutes les fiches à chaque ligne.
  - Rejouée sur les 2 242 codes des deux fichiers : 11,9 s avant migration (5,3 ms par ligne), 0,84 s après
    (0,4 ms par ligne).
  - C'est la lenteur principale sur une base non migrée. Elle disparaît quand le paquet de l'officine est déployé, car
    Flyway applique alors V7.6.54.
- **Un domaine Payara usé par les redéploiements double les temps** : 13,9 s au lieu de 7,4 s pour le premier fichier.
  - Après plusieurs redéploiements sans redémarrage, la bibliothèque native du port série (jSerialComm) reste aussi
    prise par l'ancien chargeur de classes : la connexion répond alors 500.
  - Sans effet en officine, où le serveur redémarre ; les mesures ci-dessous sont prises sur un domaine redémarré.
- **Hibernate vidait toute la session avant chaque requête native** : 3 vidages par ligne importée (recherche du code,
  correspondance validée, trace de la ligne).
  - Ces trois requêtes ne lisent que des tables que l'import ne modifie pas : elles passent désormais en
    `FlushModeType.COMMIT`.
  - La recherche de la ligne déjà présente dans la commande n'est plus jouée deux fois.
  - Le résultat écrit est identique ligne à ligne : 4 442 lignes comparées, lignes de commande (produit, quantité, UG,
    prix, lots) et traces, ancienne contre nouvelle version, 0 écart.
- **Analyse** : 0,5 à 0,9 s pour 1 416 lignes, 0,35 à 0,4 s pour 826. Une requête par code, aucun point lent.
- **Affichage du bilan** : 1 à 10 ms. La fenêtre affiche « Import terminé » ; « OK » revient à la liste.

| Import (domaine redémarré, 2 passes) | 20 BL, 1 416 lignes | 18 BL, 826 lignes |
|---|---|---|
| Avant | 7,4 s, puis 6,6 s | 3,6 s, puis 3,4 s |
| Après | 6,9 s, puis 5,3 s | 3,1 s, puis 2,8 s |

Pistes restantes, environ 3,7 ms et 6,6 requêtes par ligne :
- par ligne, environ 4,5 SELECT, 2 INSERT, 1 INSERT…SELECT de trace et 1 UPDATE ;
- l'UPDATE suit l'insertion de la ligne de commande, vraisemblablement à cause de la colonne JSON `lots` vue comme
  modifiée au vidage ;
- `em.find` du lien grossiste charge ses relations.

## Facturation des groupes (capitale, 03/12 à 19 h 03 : 20,5 s) — mesure sur copie, 05/12/2026

Cause : `GroupeTierspayantController.createInvoices` relisait les lignes de chaque vente par une requête JPQL, une par
bon ; avant chacune, EclipseLink écrivait tout ce qui était en attente et comparait tous les objets suivis (coût en carré
du nombre de bons). Correction : lignes lues avant la boucle, par paquets de 500 ventes, sans écriture anticipée, et
seulement pour les parts à 100 % d'un organisme avec remise.

Méthode : copie `capitale_fg0512` de la base locale `capitale` (05/12, envois coupés), domain6 redémarré avant chaque
version, même WAR des deux côtés sauf la classe corrigée. Mesure par l'écran (« Factures », « Créer », « Par groupes et
compagnies d'assurances », groupe CNAM, 01/11 au 30/11/2026, « Tous sélectionner », « Générer facture »), du clic à la
question « Voulez-vous imprimer ? ». Script : `src/test/e2e/facturation/mesure-facturation-groupe-copie-0512.js` ; la
copie est remise dans son état d'avant après chaque passe (empreintes des parts et des paramètres, nombres de factures,
lignes et rattachements vérifiés).

| CNAM, 916 bons, 2 organismes | 1re passe (domaine redémarré) | 2e passe |
|---|---|---|
| Avant | 11,7 s | 9,7 s |
| Après | 4,1 s | 2,0 s |

Factures identiques dans les quatre passes : 914 dossiers / 6 280 887 et 2 dossiers / 12 393, remise 0 ; empreinte des
916 lignes (référence, brut, remise, net, taux) identique. Reste environ 2 s (chargements différés et fusions).

## Facturation par tiers payant (hors groupe) — 05/12/2026

Même cause que la facturation des groupes, dans `factureManagement.createInvoices` : une requête par bon pour lire les
lignes de la vente, chacune précédée d'une écriture anticipée de toute la facture en cours. Elle ne joue que pour un
organisme **avec remise** (`dbl_POURCENTAGE_REMISE > 0`) et des bons à 100 % : aucun organisme actif n'en a aujourd'hui
dans `capitale` ni dans `laborex_v1_db`, la lenteur était donc latente. Correction identique : lignes lues avant la
boucle, par paquets de 500 ventes, sans écriture anticipée.

Mesure par l'écran (« Factures », « Créer », « Par tiers payant »), domain6, 600 bons à 100 % d'un organisme à 10 % de
remise : 5,6 s avant, 1,4 s après ; 30 bons : 1,5 s avant, 0,26 s après. Factures identiques (600 dossiers, brut
3 553 815, remise 178 007, net 3 375 808). Test : `src/test/e2e/facturation/test-facturation-tp-remise-delai-0512.js`
(plafond 3 s).

Défaut latent corrigé au passage : la remise d'un bon n'était pas remise à zéro ; un bon à 100 % dont la vente porte
déjà une remise reprenait celle du bon précédent. Par l'écran, une vente à 100 % n'a jamais de remise de vente (elle
s'applique à la part client, nulle) et aucune facture des deux bases n'est touchée ; vérifié par
`FactureTiersPayantRemiseCoherenceTest`, qui échoue avec l'ancienne logique.

## Connexion : relevé du 06/12/2026 (domain1) et courbe de l'accueil

**Relevé de l'utilisateur** (domain1, `laborex_v1_db`) : `/prestige/general/` 4,66 s d'attente, `ws_tree_menu.jsp`
2,14 s, tableau de bord : tuiles 3,96 s, évolution 4,85 s, valorisation 2,26 s ; 83 requêtes, 21,6 Mo (7,2 Mo
transférés), DOMContentLoaded 6,0 s, fin à 38,65 s.

**Mesure** (`perf/mesure-connexion-0612.js`, vrai formulaire, domain10 sur la même base, machine calme) :

| Après le clic | Juste après redémarrage (ancien) | Juste après déploiement (nouveau) | Cache serveur chaud |
|---|---:|---:|---:|
| Page construite (DOMContentLoaded) | 2,9 s | 1,8 s | 0,35 à 0,39 s |
| Menu rempli | 4,0 s | 2,8 s | 0,56 à 0,62 s |
| Dernière carte du tableau de bord reçue | 5,2 s | 4,1 s | 0,69 à 0,74 s |
| `tableau-bord/evolution` (attente serveur) | 1,06 s | 1,19 s | 3 à 5 ms |
| `ws_tree_menu.jsp` | 0,92 s | 0,87 s | 13 à 41 ms |

Requêtes du tableau de bord sur la base seule : évolution (deux années) 0,8 s, ruptures 0,21 s, dormants 0,17 s,
le reste sous 0,1 s. Les durées du relevé (4 à 5 s) sont celles du **premier passage** : serveur redémarré ou
redéployé, base pas encore en mémoire (§ 7.4 et section du 05/11), toutes les cartes demandées en même temps. Sur
domain1, les déploiements fréquents de la session principale et la charge du poste les allongent encore. Les 7,2 Mo
transférés sont le paquet des scripts et les bibliothèques à cache vide ; à cache chaud, 50 ko.

**Lenteur corrigée** : à chaque expiration de son cache court (3 minutes), la courbe « Évolution du chiffre
d'affaires » de l'année en cours relisait deux années de ventes (0,8 s sur la copie ; 0,92 s mesurées par le vrai
écran). Le premier utilisateur connecté après chaque expiration la payait. Les mois clos (janvier N-1 au mois en
cours exclu) sont maintenant gardés en cache long, comme une année close ; seul le mois en cours est relu (26 ms
sur la base). Même résultat : les deux parties sont disjointes et se somment. L'annulation d'une vente ne change pas
les mois clos (la vente d'origine garde sa date, la contre-vente négative est exclue par `int_PRICE > 0`).
« Actualiser » relit tout. Contre-vérification de Codex : une vente close redatée (`updateVenteDate`), importée ou
supprimée dans un mois clos aurait été comptée deux fois ou manquée jusqu'à 6 h. L'empreinte des ventes closes des
mois clos (nombre et somme des dates, lus sur l'index `idx_preenr_statut_date` seul : 85 ms) est donc relue avec le
mois en cours ; si elle change, les mois clos sont relus.

| 2e connexion, 3 min après (cache court expiré) | Ancien code | Nouveau |
|---|---:|---:|
| `tableau-bord/evolution` (attente serveur) | 923 ms | 176 ms (empreinte comprise) |

**Pistes écartées** : un index couvrant pour la courbe (la table `t_preenregistrement` porte déjà 35 index, mis à
jour à chaque vente) ; la précompilation des JSP au déploiement (allonge chaque déploiement pour gagner moins d'une
seconde une fois).

**Tests** : `TableauBordEvolutionCoherenceTest` (2 500 jeux tirés au hasard, graine fixe : courbe = calcul entier
mois par mois, ventes à minuit pile et à 23:59:59 autour de la coupure, seul le mois en cours relu après 3 min,
cache court respecté, « Actualiser » relit tout, changement de mois et d'année, année close sur l'ancien chemin,
partie en échec non gardée ; 2 000 ventes redatées, importées ou supprimées dans les mois clos) : 4/4 ; sur
l'ancienne logique, 3 échecs ; sans l'empreinte, échec du cas « vente supprimée » ; `perf/test-evolution-connexion-0612.js`
(rapprochement écran = base aux deux connexions et après « Actualiser », somme des mois = total de l'année, délai à
la 2e connexion, carte entière à 1280×600, 1366×768 et 1920×1080) : 11/12 sur l'ancien code (délai 923 ms), 12/12
sur le nouveau.

### Tableau de bord lancé pendant le menu (06/12)

Le tableau de bord attendait la fin du menu (`ws_tree_menu.jsp`) avant de demander ses lectures, car certaines
cartes dépendent des droits du menu. Ses trois lectures lentes (tuiles, courbe « Évolution », valorisation) partent
maintenant dès l'ouverture de l'accueil, en même temps que le menu ; le tableau reste construit après le menu (droits
inchangés) et reprend les réponses déjà reçues, sans les relire. Une carte retirée par « Personnaliser » n'est pas
lue d'avance ; une avance en échec (réseau ou `success:false`) est relue normalement ; « Actualiser » relit tout.

| Menu retardé de 2,5 s (domain10) | Ancien code | Nouveau |
|---|---:|---:|
| Lectures du tableau demandées | après le menu (+0,1 s) | avant le menu (3,3 s plus tôt) |
| Tableau complet après l'arrivée du menu | 2,4 s | 1,3 s |
| Lectures de chaque route à l'ouverture | 1 | 1 |

**Tests** : `perf/test-tableau-bord-avec-menu-0612.js` (vrai formulaire de connexion ; avance avant le menu, une
seule lecture par route, tableau complet au plus 1,5 s après le menu, tuile CA et courbe = API, carte « Activité »
selon le droit, avance en `success:false` relue, carte retirée non lue puis remise, « Actualiser » en `frais=1`,
écran entier à 1280×600, 1366×768 et 1920×1080, préférence remise à l'identique) : 13/15 sur l'ancien code, 17/17
sur le nouveau. Non-régression : menu lent 26/26, disposition 26/26, ticket monnaie inactif 11/11, lot 3 51/51,
courbe de connexion 12/12 ; impression 10/11 (ordre `tva`/`emplacements` sur le papier, même échec sur l'ancien code).

**Contre-vérification de Codex** : l'avance reçue en `success:false` était réutilisée (« Données indisponibles »
sans nouvelle lecture) : prouvé par le test (cas 5b) et corrigé. Préexistants, non corrigés ici : une réponse tardive
de la courbe peut écraser N−1 ou « Actualiser » ; menu au-delà de 5 s : deux constructions, donc une lecture en
double ; une réponse d'avance non reprise reste en mémoire jusqu'à la fermeture de l'écran.

## 09/12 soir : moaye (vente) et capitale (caisse1)

Rapport complet : [RAPPORT_LENTEUR_MOAYE_CAPITALE_0912.md](RAPPORT_LENTEUR_MOAYE_CAPITALE_0912.md).
- Moaye : aucune requête de plus de 5 s après 13:13 ; 5 fils HTTP (script de configuration jamais passé), pool non réglé, machine éteinte six fois dans la journée, MariaDB ouverte sur internet.
- Capitale : aucune lenteur côté serveur le 09/12 ; le 08/12, 256 appels d'interactions de 6,2 s sur caisse1 (V8.3.7 non livré) ; le nom réseau de caisse1 est « SERVEUR ».
