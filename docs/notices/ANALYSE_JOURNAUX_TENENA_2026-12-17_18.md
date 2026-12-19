# Analyse des journaux de tenena, 17 et 18/12/2026 (version installée le 17/12)

Source : `C:\Users\AIRMAN\Documents\tenena17-18`. Elle contient :
- les journaux de 5 postes (serveur, caisse1, caisse11, caisse33, caisse44) : server.log, sonde des gels, garde,
  requêtes lentes, événements du support, réglages Payara, gc ;
- les journaux de MariaDB du SERVEUR : `SERVEUR.err` (depuis le 22/10/2025) et `SERVEUR-slow.log`.

L'analyse a été faite en lecture seule. Les noms d'utilisateurs et les adresses externes ne sont pas repris ici.

## En bref

| # | Constat | Gravité | Statut |
|---|---|---|---|
| 1 | Le port MariaDB 3306 du SERVEUR était joignable depuis internet (DMZ du routeur) : environ 75 000 essais de mot de passe, et une connexion externe acceptée le 23/12/2025 | **Critique (sécurité)** | DMZ désactivée le 19/12 ; comptes et mot de passe root encore à contrôler |
| 2 | Caisse11 : 16 blocages de 19,2 à 19,5 s, des connexions à la base mortes côté réseau | Haute (caissière bloquée) | Cause réseau probable |
| 3 | Création d'inventaire du 17/12 à 08:18 : 5 min 38 s, et connexions bloquées 50 s | Haute | **Déjà corrigé** (fusion du 18/12, 0422f57cd), pas encore installé |
| 4 | Compteur des tâches internes : 2 à 3,5 s à chaque interrogation, le 17/12 de 07 h à 10 h (11,4 millions de lignes lues) | Moyenne | Suspecté, vérification à faire sur place |
| 5 | État de l'horloge : comptage de `mvttransaction` jusqu'à 8,4 s | Moyenne | Corrigé sur une branche pas encore fusionnée (horloge-index-createdat-1912) |
| 6 | Caisse1 : un arrêt complet du ramasse-miettes chaque heure (200 à 520 ms) | Faible | Réglage manquant |
| 7 | Réglages Payara : appliqués sur serveur, caisse1 et caisse11 ; rien sur caisse33 et caisse44 | Faible | À compléter |
| 8 | Bruit : 47 000 résolutions de nom par mois dans `SERVEUR.err` ; avertissements de certificat expiré dans Payara | Faible | Nettoyage |

Pas de gel du navigateur sur les deux jours : 3 gels de 1,4 s le 17/12 vers 11:10 sur caisse1, et 0 ailleurs. Aucune
frappe au-delà d'1 s sur aucun poste.

## 1. Critique : MariaDB ouverte sur internet

### Ce que montre `SERVEUR.err`

- **Environ 75 000 connexions refusées depuis 654 adresses publiques différentes,** du 24/10/2025 à aujourd'hui.
- Comptes essayés : root (73 883), admin (2 977), sa (1 338), puis dbuser, dbadmin, admindb, dbroot, etc. C'est un
  robot qui essaie des mots de passe.
- Par mois : 18 921 en novembre 2025, puis une baisse jusqu'à 947 en novembre 2026. En décembre 2026 :
  - environ 100 essais par jour du 1er au 8 ;
  - aucun du 9 au 14 ;
  - 3 le 15, 6 le 16, le dernier à 20:07 ;
  - **aucun du 17 au 19/12.**
- **Explication donnée le 19/12 :** la DMZ du routeur pointait vers le SERVEUR, ce qui l'exposait entièrement à
  internet. Elle a été désactivée. C'est ce qui a arrêté les essais. Il reste à vérifier qu'aucune redirection du
  port 3306 ne subsiste sur le routeur, et à faire les points 2 et 3 ci-dessous : la connexion acceptée le 23/12/2025
  veut dire qu'un compte ouvert existait, et il existe peut-être encore.
- **Connexion suspecte :** le 23/12/2025 à 18:49:35, une connexion venant d'internet (un fournisseur d'accès
  américain) apparaît avec l'utilisateur `mysql`. Elle ne figure pas en « unauthenticated ».
  - MariaDB n'écrit le nom d'utilisateur dans « Aborted connection » qu'une fois l'authentification réussie.
  - Aucun « Access denied » pour `mysql` dans tout le journal.
  - **Un compte `mysql`, ou un compte anonyme, a donc accepté une connexion venue d'internet.**

### À faire sur place, dans cet ordre

1. **Fermer le port 3306 vers internet :**
   - sur le routeur, supprimer toute redirection du port 3306 (ou d'un « DMZ ») vers le SERVEUR ;
   - dans le pare-feu Windows du SERVEUR, n'autoriser le port 3306 que depuis le réseau local 192.168.1.0/24.
2. **Contrôler les comptes MariaDB.** Requête en lecture seule, qui ne lit aucun mot de passe :
   ```sql
   SELECT user, host, JSON_VALUE(priv, '$.plugin') AS plugin,
          JSON_VALUE(priv, '$.account_locked') AS verrouille
     FROM mysql.global_priv ORDER BY user, host;
   ```
   - Supprimer les comptes anonymes (`user = ''`) et tout compte `mysql` inconnu.
   - Pour un compte dont `host` vaut `%`, le restreindre à `192.168.1.%`.
3. **Changer le mot de passe root** de MariaDB, puis le mettre à jour dans la configuration des postes. C'est à
   faire par la personne qui gère le poste : je ne lis pas cette configuration.
4. **Ensuite seulement, réduire le bruit avec `skip-name-resolve`.** Il y a eu 47 341 avertissements « IP address
   resolved » en décembre, et environ 1,13 million depuis l'origine : ce sont eux qui font grossir `SERVEUR.err`
   (189 Mo). Attention : avec ce réglage, un compte déclaré par nom de machine (par exemple `@'SERVEUR'` ou
   `@'LENOVO3'`) ne se connecte plus. Il faut d'abord vérifier les `host` au point 2.

## 2. Caisse11 : blocages de 19 s (connexions mortes)

- Sur caisse11, 16 requêtes ont pris **entre 19 202 et 19 465 ms**, toujours la même durée. Elles sont groupées par
  rafales :
  - 17/12 : 12:27 (ajout d'une assurance au client), 14:20 à 14:21 (4 ventes « net » et les messages internes) ;
  - 18/12 : 12:04, 12:36, et 19:03 (3 recherches de vente) ;
  - 19/12 : 09:57, et 10:22 (3 ventes « net »).
- À chaque rafale, Payara écrit « RAR9000 : Custom validation detected invalid connection » (36 fois en tout). La
  garde du poste note aussi « pas de réponse en 5 s » à 14:21 le 17/12, 12:36 le 18/12 et 09:58 le 19/12.
- **Côté MariaDB, sur le SERVEUR :** environ 5 min 30 s après chaque rafale, MariaDB note « Aborted connection … Got
  an error reading communication packets » pour l'adresse 192.168.1.51. C'est vrai 6 fois sur 6 :
  - 12:04 → 12:10 ;
  - 12:18 → 12:24 ;
  - 12:36 → 12:41 ;
  - 19:03 → 19:09 ;
  - 09:58 → 10:03 ;
  - 10:22 → 10:27.

  Il y a 91 interruptions de ce type pour cette adresse sur les trois jours, plus que pour tout autre poste.
- **Lecture :** des connexions du pool de caisse11 ne répondent plus, alors que ni MariaDB ni le serveur n'ont
  redémarré à ces heures. Les 19 s correspondent au délai au bout duquel Windows abandonne une connexion qui ne
  répond plus. Le contrôle des connexions, posé par les réglages du 17/12, repère alors la connexion morte et la
  remplace. Sans ce contrôle, la vente serait tombée en erreur au lieu d'attendre.
- **Seul caisse11 est touché.** Caisse1, caisse33 et caisse44 n'ont aucun blocage de ce genre. Sur caisse33, les
  RAR9000 tombent seulement au redémarrage de Payara (17/12, 14:02) et à l'arrêt de MariaDB (20:33) : c'est normal.
- **Ce que faisait la caissière à chaque blocage** (relevés de la sonde et requêtes lentes) :

  | Moment | Action | Durée |
  |---|---|---|
  | 17/12 12:27 | Ajout d'une assurance au client | 19,2 s |
  | 17/12 14:20 à 14:21 | Calcul automatique du net à payer (vente au comptant), qui part juste après l'ajout d'un produit (`autoComputeNetVno`), 4 fois de suite | 19,4 à 19,5 s |
  | 18/12 19:03, 19/12 09:57 | Recherche d'une vente | 19,3 s |
  | 19/12 10:22 | Calcul automatique du net à payer, 3 fois | 19,2 à 19,5 s |
  | 17/12, 18/12 et 19/12, en fond | Contrôle des messages internes | 19,2 s |

  L'ajout du produit lui-même n'a jamais bloqué : au plus 1,9 s. C'est le premier appel à la base qui tombe sur une
  connexion morte du pool qui attend, quelle que soit l'action.
- **Comment régler, dans l'ordre :**
  1. Mesurer : lancer le script `outils/diagnostic/reseau/surveiller-reseau.ps1` (voir son LISEZMOI) une journée
     sur caisse11, avec le mode Echo sur le SERVEUR. Il dit si le réseau perd des paquets, ou s'il coupe en silence
     les connexions inactives, et au bout de combien de minutes.
  2. Si la liaison tombe (pertes de ping, carte qui change d'état) : passer au câble si c'est du Wi-Fi, changer le
     câble ou la prise, interdire la mise en veille de la carte réseau.
  3. Si seules les connexions inactives sont coupées : chercher le pare-feu ou l'antivirus qui les coupe, sur le
     poste ou sur le serveur. En attendant, faire fermer par Payara les connexions inactives avant ce délai, avec
     `idle-timeout-in-seconds` du pool plus court que la plus petite durée coupée. Ce réglage serait ajouté à
     l'écran des réglages Payara, avec son test.
- **À vérifier sur caisse11 :**
  - câble ou Wi-Fi ;
  - mise en veille de la carte réseau (Gestionnaire de périphériques → carte → Gestion de l'alimentation : décocher
    « Autoriser l'ordinateur à éteindre ce périphérique ») ;
  - pare-feu ou antivirus qui coupe les connexions inactives.
- **Réglage ajouté (19/12, branche `PRES-/pool-idle-timeout-1912`, pas encore fusionné) :** « Fermeture des
  connexions inactives » dans l'écran des réglages Payara. 120 s conseillés sur une caisse : en temps normal, aucune
  connexion ne reste au repos plus de 4 min, contre 10 min aujourd'hui.

### Première mesure du script réseau (caisse11, 19/12 de 22:36 à 23:30, soir, hors ouverture)

| Mesure | Résultat | Lecture |
|---|---|---|
| Ping du serveur | 3 200 pings environ, 0 perdu ; 4 ms en moyenne, 10 ms au plus | Liaison stable pendant la mesure, mais lente : sur un réseau local sain, moins de 1 ms. |
| Port de la base (3306) | Aucune ligne | Le script n'écrit que les échecs et les connexions de plus d'1 s : aucun pendant l'heure. |
| Carte réseau | « Ethernet 2 » Realtek, **Up à 10 Mbps** ; la carte intégrée « Ethernet » est débranchée | **Anomalie.** Une carte gigabit liée à 10 Mbps, c'est presque toujours un câble abîmé ou mal serti, une prise murale ou un port du commutateur défaillant, ou l'économie d'énergie de la carte. |
| Mise en veille des cartes | « veille autorisée = Enabled » sur les deux cartes | Windows peut éteindre la carte pour économiser l'énergie : à interdire. |
| Connexions inactives | **Non mesurées** : « echo absent » | Le mode Echo ne tournait pas sur le SERVEUR, ou le port 3399 y était fermé par le pare-feu. C'est la mesure qui dit si les connexions au repos sont coupées. |

À faire sur caisse11, dans cet ordre :
1. Réparer la liaison à 10 Mbps :
   - changer le câble entre caisse11 et le commutateur ;
   - essayer un autre port du commutateur ;
   - vérifier que la vitesse de la carte est « Négociation automatique » (Gestionnaire de périphériques → carte →
     Avancé), et désactiver « Green Ethernet », « Energy Efficient Ethernet » ou « Économie d'énergie » ;
   - après coup, le script doit indiquer « Up 1 Gbps » ou « Up 100 Mbps ».
2. Interdire la mise en veille des deux cartes : Gestionnaire de périphériques → carte → Gestion de l'alimentation,
   décocher « Autoriser l'ordinateur à éteindre ce périphérique ».
3. Relancer la mesure pendant une journée d'ouverture :
   - sur le SERVEUR, `lancer-echo.bat`, après avoir ouvert le port 3399 au réseau local (commande `netsh` du
     LISEZMOI) ;
   - sur caisse11, `lancer-poste.bat`, en administrateur pour lire l'état de veille ;
   - la ligne de départ ne doit plus dire « echo absent ».

## 3. Création d'inventaire du 17/12 (déjà corrigée)

- 17/12 à 08:18, sur le serveur : `evaluation-vente/create-inventaire` a pris **338,5 s**. Le support a écrit un
  événement BLOCAGE à 34 s : le fil était dans le vidage de Hibernate.
- En même temps, 4 connexions (`user/auth`) ont attendu 50 s, bloquées sur une mise à jour de `t_user` (journal lent
  de MariaDB : 4 × 50 s).
- La correction a été fusionnée le 18/12 à 04:04 (0422f57cd). Sur le banc, 6 861 produits passent en 1,7 s au lieu
  de 439 s, et le verrou sur `t_user` tombe à 0,26 s. **Elle n'est pas dans la version installée le 17/12.** Elle
  arrivera avec la prochaine livraison.

## 4. Compteur des tâches internes (suspecté)

- Le 17/12 de 07 h à 10 h, le journal lent contient 140 fois la requête du compteur
  (`TacheInterneService`, ligne 271) :
  ```sql
  SELECT COUNT(*), ... FROM t_tache_interne t JOIN t_preenregistrement v ON v.lg_PREENREGISTREMENT_ID = t.vente_id
   WHERE t.statut = 'EN_ATTENTE' AND v.str_STATUT = 'is_Closed' ...
  ```
  - Elle prend de 2 à 3,5 s, pour 377 s en tout.
  - Elle lit **jusqu'à 11,4 millions de lignes**. Le nombre de lignes lues grandit avec le nombre de tâches en
    attente (31 000 au mieux).
  - Côté postes, cela fait 181 lenteurs de `taches-internes/compteur`, sur tous les postes, avec une médiane de 2,2 s.
  - Après 10 h, ces lenteurs disparaissent : les tâches ont sans doute été traitées.
- Sur la base plaque, le plan est bon : la table des tâches est lue d'abord, puis chaque vente par sa clé (une
  ligne). 11,4 millions de lignes lues voudrait dire qu'à tenena, chaque tâche relit toute la table des ventes. La
  cause la plus probable est une différence de jeu de caractères entre `t_tache_interne.vente_id` et
  `t_preenregistrement.lg_PREENREGISTREMENT_ID`. Cette table a été créée avec `DEFAULT CHARSET = utf8mb4`.
- **À vérifier sur place, en lecture seule :**
  ```sql
  SELECT table_name, column_name, character_set_name, collation_name FROM information_schema.columns
   WHERE table_schema = DATABASE() AND ((table_name='t_tache_interne' AND column_name='vente_id')
      OR (table_name='t_preenregistrement' AND column_name='lg_PREENREGISTREMENT_ID'));
  EXPLAIN SELECT COUNT(*) FROM t_tache_interne t JOIN t_preenregistrement v
      ON v.lg_PREENREGISTREMENT_ID = t.vente_id WHERE t.statut = 'EN_ATTENTE' AND v.str_STATUT = 'is_Closed';
  ```
  Si les jeux de caractères diffèrent, la correction est une migration qui aligne la colonne. Elle se fera avec son
  test, qui doit d'abord échouer.

## 5. État de l'horloge (corrigé, pas encore fusionné)

- `SELECT COUNT(*) FROM mvttransaction WHERE createdAt > ? AND typeTransaction <> 2` : 3 passages, jusqu'à 8,4 s, et
  1,33 million de lignes lues. C'est la veille de l'horloge.
- La branche `PRES-/horloge-index-createdat-1912` (19/12) compte par emplacement, avec l'index existant. Elle attend
  la fusion du prochain lot.

## 6. Ramasse-miettes

- **Caisse1 :** 54 arrêts complets « System.gc() », un par heure (à hh:23 le 19/12), de 200 à 520 ms. Pendant ce
  temps, la caisse ne répond pas.
  - Caisse1 a reçu 8 réglages le 17/12 à 02:24, mais pas « Ramasse-miettes demandé par le système : sans arrêt »
    (`gc-explicite`).
  - Caisse11 a reçu 10 réglages à 11:49, dont celui-ci, et n'a aucun arrêt complet.
  - **À faire :** relancer « Appliquer les réglages » sur caisse1. Il propose alors aussi la rotation du journal.
- **Serveur :** 126 pauses, au plus 176 ms, aucun arrêt complet. **Caisse11 :** 38 pauses, au plus 177 ms.
- **Caisse33 et caisse44 :** pas de journal du ramasse-miettes, car les réglages n'y sont pas appliqués.

## 7. Réglages Payara

| Poste | Appliqué le | Réglages pris | Remarque |
|---|---|---|---|
| serveur | 17/12 01:40 | 8 / 8 | 100 fils HTTP, mémoire 4 Go |
| caisse1 | 17/12 02:24 | 8 / 8 | Il manque gc-explicite et la rotation du journal (proposés ensuite) |
| caisse11 | 17/12 02:21, puis 11:49 | 10 / 10 | Vérifiés à 13:04 |
| caisse33 | (aucun journal d'application) | ? | « Unprocessed event jvm-options » à 14:02 : un changement attend un redémarrage ; pas de gc.log |
| caisse44 | (aucun) | 0 | Pool encore à 5 fils, sans contrôle des connexions |

Toutes les applications se sont terminées avec le code 0. Les erreurs « No password credential found » du pool
tombent toutes à un redémarrage du domaine : serveur 17/12 20:37, caisse11 13:40, caisse33 14:02. Elles ne se
reproduisent pas ensuite et n'ont pas eu d'effet sur les ventes.

## 8. Redémarrages et coupures

- **MariaDB** s'arrête chaque soir proprement, vers 20:30 à 21:00 (machine éteinte), et redémarre le matin ou le
  soir. Le 17/12 à 07:28, elle a dû se reprendre (« crash recovery ») après une coupure franche. Cela a fait 3 min
  sans base sur le serveur, de 07:26 à 07:28 (rapport du jour).
- **Payara** : le watchdog a écrit 13 événements « arrêt brutal ». Ce sont des extinctions de machines, des
  redémarrages de Windows, ou MariaDB arrêtée en même temps. Aucun plantage de Java.

## 9. Autres lenteurs (au-delà de 5 s)

| Poste | Route | Durée | Remarque |
|---|---|---|---|
| caisse44 | `ventestats/article-vendus-recap` | 21,6 s (17/12 08:30), 17,5 s (18/12 14:04) | Lecture de la base : requête Hibernate jusqu'à 11,2 s et 5,5 millions de lignes. À regarder plus tard |
| caisse44 | `fichearticle/comparaison/excel` | 14,5 s | Export |
| serveur | `balance/balancesalecash` | 10,9 s (18/12 11:32) | Période large |
| serveur | `tableau-board/tableau` | 10,3 s (17/12 19:32) | |
| serveur | `statfamillearticle/vingtQuatreVingt` | 6,9 s | |

Les messages internes (`messages-internes/a-signaler`) prennent souvent 1 à 3,5 s le 17/12 au matin. C'est la même
fenêtre que le compteur des tâches, sur une base déjà chargée.

## 10. Bruit dans les journaux (sans effet sur les ventes)

- « The SSL certificate has expired » : 80 à 209 fois par poste. C'est le certificat auto-signé livré avec Payara.
  Il est sans effet tant que l'accès se fait en http sur le réseau local.
- « Aucune adresse mail d'officine configurée » et « Auto-diagnostic du support : destinataire des notifications
  d'incident » : l'adresse mail de l'officine n'est pas renseignée, donc aucune alerte n'est envoyée.
- Contrôle nocturne du 19/12 à 04:15 : 4 événements sur les factures, commandes, suggestions et inventaires sans
  ligne. C'est une alerte d'information : rien n'a été modifié.

## Suites proposées

1. **Sur place, en urgence :** la DMZ est désactivée ; il reste à contrôler les comptes MariaDB et à changer le
   mot de passe root (point 1).
2. **Caisse11 :** lancer la surveillance du réseau une journée (`outils/diagnostic/reseau`), puis régler selon le
   résultat (point 2).
3. **Caisse1, caisse33, caisse44 :** relancer « Appliquer les réglages » depuis l'écran des réglages Payara.
4. **Prochaine livraison :** elle apportera la correction de la création d'inventaire (déjà fusionnée). La veille de
   l'horloge suivra après la fusion du lot en attente.
5. **Tâches internes :** passer les deux requêtes en lecture seule du point 4 à tenena. Si le jeu de caractères
   diffère, écrire le test qui échoue, puis la migration.
