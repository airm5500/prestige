# Journal du support de capitale : contrôle ligne par ligne (07/12/2026)

Sources, dossier `capitale_07122026` :

- `journal_support_20261207_capitale.xls`, généré le 07/12 à 22:22 ;
- `logmariadb.rar` : `SERVEURHP.err`, `SERVEURHP-slow.log` et `SERVEURHP.pid` (MariaDB 10.8.5 du poste SERVEURHP),
  extraits hors du projet.

Le journal compte **30 lignes et 78 occurrences**, du 06/12 à 19:25 au 07/12 à 20:54. Niveaux : 5 ERROR, 22 WARN,
3 INFO, aucun FATAL. Toutes les lignes viennent de la version installée le 02/12 (`2026-12-02 04:12 UTC`) : **rien n'a
été installé depuis**.

Le 07/12 à 07:00, une **purge manuelle** a supprimé 35 événements (tous niveaux) : les contrôles de nuit du 05 au 07/12
et tout ce qui s'est passé le 05/12 et le 06/12 ont disparu du journal. Le journal de MariaDB permet d'en retrouver une
partie (§ 4).

Le code cité est celui de `D:\projet\p3\prestige-integration`, branche `integration/recette-2026-10-29`, à jour
(`0e746d9e3`, 07/12 15:21).

Les noms des employés ne sont pas recopiés. Aucune donnée de patient ni texte de message n'est lu. Le numéro
d'administration des SMS, masqué dans le journal, n'est pas recopié. Aucune base n'a été lue.

Statut :

- « constaté » : visible dans les journaux ;
- « cause lue dans le code » : le chemin est établi par la pile d'appel et le code, sans test ;
- « suspecté » : cohérent avec les pièces, ni reproduit ni prouvé.

Postes (d'après le rapport du 04/12 et MariaDB) : SERVEURHP porte MariaDB et le Payara principal ; le poste « SERVEUR »
est une autre machine (192.168.1.81 au 04/12). CAISSE4 a son propre Payara (adresse `127.0.0.1` dans les erreurs).
192.168.1.90 est très probablement CAISSE3 : ses connexions tombent à la seconde de l'arrêt de CAISSE3 (07:27:59), et
avec celles de CAISSE2 aux arrêts du soir (06/12 19:23, 07/12 20:40 et 22:04).

## 1. Bilan

| Famille | Lignes | Occ. | Traité au § |
|---|---|---|---|
| Incidents de connexion à la base (07:22–07:28 et 11:04–11:14) : pool, blocages, erreurs, lenteurs | 16 | 54 | 3.1, 3.2 |
| Requêtes lentes hors incident (monographie) | 1 | 8 | 3.6 |
| Arrêts de poste (surveillant) | 5 | 5 | 3.4 |
| Configuration de la supervision | 5 | 7 | 3.5 |
| SMS Orange | 1 | 5 | 3.7 |
| Purge du journal | 1 | 1 | 3.7 |
| Contrôles de nuit | 0 | — | purgés (§ 3.7) |
| **Total** | **30** | **78** | |

## 2. Les 30 lignes

« Occ. » : nombre d'occurrences de la ligne. « Quand » : première → dernière apparition. « Poste » : celui du journal ;
« — » quand le journal ne le nomme pas.

| # | Quand | Occ. | Niveau | Poste | Événement | Cause | État |
|---|---|---|---|---|---|---|---|
| 1 | 07/12 07:07 → 20:54 | 2 | WARN | CAISSE2 | Supervision : 1 anomalie sur 15 (NOTIFICATION) | `SUPPORT_EMAIL` vide (§ 3.5) | connu, paramètre |
| 2 | 07/12 20:54 | 1 | WARN | CAISSE2 | Arrêt brutal « arrêt forcé », ~14 min (20:40 → 20:54) | Arrêt du soir sans arrêt propre du serveur (§ 3.4) | connu (04/12) |
| 3 | 06/12 19:25 → 07/12 20:53 | 3 | WARN | CAISSE3 | Supervision : 1 anomalie (NOTIFICATION) | `SUPPORT_EMAIL` vide | connu, paramètre |
| 4 | 07/12 14:31 → 20:30 | 5 | WARN | — | SMS d'administration refusé par Orange (`POL0001`, contrat expiré) | Contrat Orange | mis de côté |
| 5 | 07/12 11:14 | 12 | ERROR | — | « Réparation automatique du pool échouée » ; détail illisible (fichier sur un autre poste) | Pool d'un poste refusant de servir alors que le port de MariaDB répondait (§ 3.2) | **nouveau** ; défauts B et C (§ 3.3) |
| 6 | 07/12 11:12 | 2 | ERROR | CAISSE4 | `TransactionRolledbackLocalException : Client's transaction aborted` sur `GET horloge/etat` | `HorlogeService.etat` : lecture d'un paramètre en échec, transaction condamnée (§ 3.3 A) | **nouveau**, non corrigé |
| 7 | 07/12 11:12 | 1 | WARN | — | Lent : `horloge/etat` | Même minute que #6 | symptôme |
| 8 | 07/12 11:12 | 1 | ERROR | CAISSE4 | HTTP 500 à l'écran sur `horloge/etat`, après la clôture d'une prévente (fil d'Ariane) | Conséquence de #6 | **nouveau** |
| 9 | 07/12 11:12 | 2 | WARN | — | Lent : `retourfournisseur/en-attente/nombre` | Pendant l'incident de 11:04–11:14 | symptôme |
| 10 | 07/12 11:07 | 1 | INFO | — | Fin de blocage : `POST support/rum`, **2 min 42 s** (début 11:04:37) | Envoi des mesures d'écran en attente de la base (§ 3.2) | symptôme |
| 11 | 07/12 11:07 | 2 | WARN | — | Lent : `vente/quantites-vente/…` | Pendant l'incident | symptôme |
| 12 | 07/12 11:07 | 1 | WARN | — | Lent : `vente/deatails` | Pendant l'incident | symptôme |
| 13 | 07/12 11:07 | 2 | WARN | — | Lent : `PUT prix-reference/vente/…/ligne/…` | Pendant l'incident | symptôme |
| 14 | 07/12 11:07 | 1 | WARN | — | Lent : `vente/net/assurance` | Pendant l'incident | symptôme |
| 15 | 07/12 07:26 → 11:07 | 3 | ERROR | — | « MariaDB ne répond pas : les ventes sont impossibles jusqu'à son retour » ; détail illisible | MariaDB n'a **pas** cessé de répondre (§ 4) : un poste a perdu le chemin vers la base, ou fausse alerte de la version installée (§ 3.3 D) | **nouveau** ; défaut D corrigé sur integration (`cc294ccb4`), **non installé** |
| 16 | 07/12 11:07 | 1 | WARN | — | Lent : `POST anomalies` | Pendant l'incident | symptôme |
| 17 | 07/12 08:01 → 08:02 | 8 | WARN | — | Lent : `monographie/fiche/<article>` (8 fois le même article) | Site des monographies lent ou injoignable, délai de 8 s par appel (§ 3.6) | suspecté, faible |
| 18 | 07/12 07:29 | 1 | WARN | CAISSE3 | Arrêt brutal « arrêt forcé », ~1 min (arrêt 07:27:51) | Serveur de CAISSE3 arrêté à la main pendant l'incident du matin (§ 3.1) | constaté |
| 19 | 07/12 07:27 → 07:28 | 8 | ERROR | CAISSE4 | `PoolingException` : « In-use connections equal max-pool-size and expired max-wait-time » sur `pointage-affichage` (`MobileServiceImpl.premier:422`) | Pool de CAISSE4 saturé (§ 3.1) | **nouveau** (symptôme) |
| 20 | 07/12 07:27 → 07:28 | 6 | WARN | — | Lent : `pointage-affichage` | Même cause | symptôme |
| 21 | 07/12 07:27 | 6 | WARN | — | Lent : `horloge/public` (page de connexion) | Même cause | symptôme |
| 22 | 07/12 07:27 | 1 | WARN | — | Lent : `officine` | Même cause | symptôme |
| 23 | 07/12 07:27 | 1 | INFO | — | Fin de blocage : `GET horloge/public`, **5 min 19 s** (début 07:22:21) ; la ligne FATAL du début manque | Même cause ; l'alerte du début n'a pas pu s'écrire en base (§ 3.3 E) | **nouveau** ; E connu (appaul 05/12) |
| 24 | 07/12 07:11 | 1 | WARN | CAISSE4 | Supervision : 1 anomalie (NOTIFICATION) | `SUPPORT_EMAIL` vide | connu, paramètre |
| 25 | 07/12 07:10 | 1 | WARN | CAISSE5 | Supervision : 2 anomalies (NOTIFICATION, **POOL**) | `SUPPORT_EMAIL` vide ; pool de CAISSE5 toujours sans délais | connu (04/12), **non fait** |
| 26 | 07/12 07:10 | 1 | WARN | CAISSE5 | Arrêt brutal « coupure de courant ou arrêt brutal de la machine », ~556 min (06/12 21:54 → 07/12 07:10) | Machine coupée à la fermeture du 06/12 (§ 3.4) | constaté |
| 27 | 07/12 07:08 | 1 | WARN | SERVEUR | Supervision : 1 anomalie (NOTIFICATION) | `SUPPORT_EMAIL` vide | connu, paramètre |
| 28 | 07/12 07:08 | 1 | WARN | SERVEUR | Arrêt brutal « coupure de courant ou arrêt brutal », ~554 min (06/12 21:54 → 07/12 07:08) | Même coupure que #26 | constaté |
| 29 | 07/12 07:07 | 1 | WARN | CAISSE2 | Arrêt brutal « arrêt forcé », ~703 min (06/12 19:24 → 07/12 07:07) | Arrêt du soir sans arrêt propre du serveur | connu (04/12) |
| 30 | 07/12 07:00 | 1 | INFO | — | Purge manuelle : 35 événements supprimés, y compris ceux liés à un ticket | Faite par un compte nommé (non recopié) | constaté, à éviter (§ 3.7) |

## 3. Les causes

### 3.0 Tableau des causes

| Cause | Lignes | Gravité réelle | Où dans le code | État |
|---|---|---|---|---|
| Perte du chemin vers la base sur un ou deux postes, à 07:21–07:28 et à 11:03–11:14 (adresses qui changent ou machine qui quitte le réseau) | #5, #9–#16, #18–#23 | **Élevée** : ventes lentes ou impossibles plusieurs minutes, CAISSE3 relancée | Réseau des postes (§ 4.3) ; le code ne fait que subir | **nouveau**, constaté (heures) ; cause suspectée |
| A. `horloge/etat` en 500 quand une lecture de la base échoue | #6, #7, #8 | Moyenne : message d'erreur à l'écran de caisse | `HorlogeService.java` l. 55–63 et 130 | **nouveau**, cause lue dans le code, non corrigé |
| B. Incidents du serveur (pool, base) sans poste et sans détail lisible ; heure = heure de publication | #5, #15 | Moyenne : diagnostic à distance impossible | `SupportEventServiceImpl.recordServerIncident` l. 364–405 ; `PoolReparation` l. 227, 257 | **nouveau**, cause lue dans le code, non corrigé |
| C. Alerte « pool irréparable : redémarrer le serveur » jamais émise dans un incident qui dure | #5 | Moyenne : personne n'est invité à redémarrer | `PoolReparation.verifier` l. 236–242 | **nouveau**, cause lue dans le code, non corrigé |
| D. « MariaDB ne répond pas » à tort quand le pool d'une caisse donne l'adresse par `serverName` | #15 (possible) | Moyenne : fausse piste, aucune réparation tentée | `PoolReparation.urlDuPool` (version installée) | corrigé sur integration (`cc294ccb4`, 03/12, V8.0.9), **non installé** |
| E. Alerte de blocage perdue quand la base est injoignable | #23 (FATAL absent) | Moyenne | `SupportEventServiceImpl.insererOuCompter` (écriture en base seulement) | connu (appaul 05/12, § 4.2), non corrigé |
| Pool de CAISSE5 sans délais de connexion et de lecture | #25 | Moyenne à élevée : une coupure peut figer CAISSE5 | Réglage du poste | connu (04/12), **toujours pas fait** |
| `SUPPORT_EMAIL` vide | #1, #3, #24, #25, #27 | Moyenne : personne n'a été prévenu des incidents du 07/12 | `SupportPreflight.verifierNotification` | connu, paramètre à remplir une fois |
| Arrêts du soir et machines coupées à la prise | #2, #26, #28, #29 | Faible (usage) | `CauseArret` | connu (04/12) |
| Arrêt de CAISSE3 à 07:27:51 | #18 | Faible en soi ; signe de l'incident | `CauseArret` l. 353 (`ARRET_FORCE`) | constaté |
| Monographie lente | #17 | Faible | `MonographieServiceImpl.lire` l. 226–250 (délai 8 s) | suspecté (site externe) |
| Contrat SMS Orange expiré | #4 | Mis de côté | — | à renouveler par l'officine |
| Purge manuelle du matin | #30 | Moyenne : 35 événements perdus, dont les contrôles de nuit | — | usage à changer |

### 3.1 Matin, 07:22–07:28 (constaté ; cause suspectée)

Déroulé, heures du journal et de MariaDB :

| Heure | Source | Fait |
|---|---|---|
| 07:08–07:11 | support | SERVEUR, CAISSE5, CAISSE4 redémarrent après la coupure de la veille |
| 07:10:32 et 07:11:40 | MariaDB | connexions depuis deux adresses jamais vues avant, 192.168.1.227 et .235 |
| 07:20:34 et 07:21:41 | MariaDB | dernières connexions de .227 et .235 |
| 07:22:21 | support | début d'un blocage de `horloge/public` (page de connexion), 5 min 19 s |
| 07:26:22 | MariaDB | 32 connexions ouvertes d'un coup depuis une nouvelle adresse, .230 (démarrage d'un pool) |
| 07:26 | support | 1re « MariaDB ne répond pas » (#15) |
| 07:27:51 | support | le serveur de CAISSE3 s'arrête sans erreur, machine non redémarrée (#18) |
| 07:27:58–07:28 | support | CAISSE4 : 8 `PoolingException`, pool plein (#19) |
| 07:27:59 | MariaDB | les 8 connexions de .90 (CAISSE3) sont coupées net |
| 07:28:04–07:28:14 | MariaDB | .235 ouvre une connexion et ne termine pas l'échange en 10 s |
| 07:28:10 | MariaDB | 32 connexions ouvertes depuis une autre nouvelle adresse, .240 |
| 09:20–09:22 | MariaDB | les connexions de .227 et .235 sont coupées, 2 h pile après leur dernière activité |

Lecture :

- MariaDB n'a ni redémarré, ni ralenti : aucune requête lente entre 04:15 et 09:19, aucune erreur, aucun interblocage
  (§ 4). « MariaDB ne répond pas » est vrai **vu d'un poste**, pas du serveur.
- Une connexion coupée 2 h après sa dernière activité, c'est le délai de maintien de connexion de Windows : la machine
  d'en face a quitté le réseau sans fermer ses connexions. Elle n'a pas été éteinte proprement. Elle peut avoir été
  débranchée, ou avoir changé d'adresse.
- Le même motif revient à 11:03–11:05 (§ 3.2) et à 14:35 (.228, coupée à 16:33–16:36). Les adresses .227, .235, .230,
  .240, .209 et .228 n'apparaissent dans aucun journal avant le 07/12. Elles n'ont pas de nom dans le DNS de la box.
- Hypothèse (suspecté) : une ou deux machines de l'officine changent d'adresse ou perdent le réseau (Wi-Fi, câble,
  baux DHCP après la coupure du 06/12 au soir). Leurs connexions restent bloquées jusqu'au délai de lecture. Les pages
  qui en dépendent attendent, puis le pool sature. Les machines ne sont pas identifiées : le journal de MariaDB ne donne
  que l'adresse.
- CAISSE3 a été relancée à 07:27:51, sans doute à la main parce que l'écran ne répondait plus (suspecté).

### 3.2 Fin de matinée, 11:03–11:14 (constaté ; cause suspectée)

| Heure | Source | Fait |
|---|---|---|
| 11:03:33 | MariaDB | dernière connexion de .240 |
| 11:04:37 | support | début du blocage de `POST support/rum`, 2 min 42 s (#10) |
| 11:05:37 | MariaDB | dernière connexion de .230 |
| 11:05:56–59 | MariaDB | 18 connexions depuis une nouvelle adresse, .209 |
| 11:07:20 | MariaDB | 32 connexions depuis .228 (démarrage d'un pool) |
| 11:07 | support | ventes lentes : `quantites-vente`, `deatails`, `prix-reference`, `net/assurance`, `anomalies` (#11–#16) ; dernière « MariaDB ne répond pas » (#15) |
| 11:12:41–51 | support | CAISSE4, après une prévente clôturée : `horloge/etat` lent puis 500 (#6–#8), `retourfournisseur/en-attente/nombre` lent (#9) |
| 11:14 | support | **12** « Réparation automatique du pool échouée » publiées dans la même minute (#5) |
| 13:03–13:05 | MariaDB | connexions de .230 et .240 coupées, 2 h après leur dernière activité |

Lecture des 12 réparations échouées (cause lue dans le code, `job/PoolReparation.java`) :

- Le contrôle passe chaque minute (l. 199). Après 2 échecs de suite **avec le port de MariaDB joignable**, le pool est
  vidé. C'est 3 essais par heure au plus (l. 44).
- Tant que le pool ne sert pas, l'incident reste en mémoire. Il ne s'écrit en base qu'au retour du pool (`noter`,
  l. 66–72).
- 12 lignes écrites dans la même minute, c'est donc environ 4 heures d'échec sur un poste (3 par heure), de 07:2x à
  11:14. Ou plusieurs postes revenus dans la même minute. Le journal ne permet pas de trancher (défaut B).
- Un pool « plein » (`In-use connections equal max-pool-size`, #19) ne se répare pas en le vidant : le vidage ne
  touche pas aux connexions occupées par des requêtes bloquées. C'est cohérent avec l'échec du vidage (suspecté).
- `POST support/rum` (#10) n'est que l'envoi des mesures d'écran. Il attend la base comme le reste
  (`RumRessource.rum`, l. 76) : c'est un symptôme.

### 3.3 Défauts du code relevés (nouveaux sauf E)

**A. `horloge/etat` rend 500 quand une lecture de la base échoue** (cause lue dans le code ; à prouver par un test)
- `src/main/java/rest/service/impl/HorlogeService.java` :
  - `parametre` (l. 55–63) attrape l'erreur de `em.find` et rend la valeur par défaut ;
  - mais l'erreur JPA a déjà condamné la transaction du conteneur (Hibernate la marque « à annuler ») ;
  - `veille.etatActuel()` (l. 130) appelle ensuite un autre EJB dans cette transaction condamnée ;
  - d'où `TransactionRolledbackLocalException : Client's transaction aborted` dans `useClientTx`, et un 500.
- Effet : la caisse affiche une erreur interne au lieu d'un état « inconnu ». Ici sur CAISSE4 à 11:12:51, juste après
  la clôture d'une prévente. La vente elle-même n'est pas touchée.
- Même risque sur `etatPublic` (l. 194, page de connexion) et sur `HorlogeVeille.parametre` / `repere`, qui attrapent
  aussi l'erreur dans la transaction en cours.
- Code identique sur integration. La branche `PRES-/import-bl-horloge-0712` (`4ce53c33c`) touche ce fichier, mais pas
  ce point.
- Correction proposée : lire l'horloge hors transaction (`@TransactionAttribute(NOT_SUPPORTED)` sur `etat` et
  `etatPublic`), ou dans une transaction à part ; rendre un état « base indisponible » au lieu d'une exception.
- Test qui doit échouer d'abord : base coupée pendant l'appel (pool vidé sur une copie, ou `em.find` qui lève) →
  aujourd'hui 500 ; attendu : 200 avec un état lisible.

**B. Les incidents du serveur ne disent ni le poste, ni le détail, ni l'heure réelle** (cause lue dans le code)
- `SupportEventServiceImpl.recordServerIncident` (l. 364–405) :
  - la signature est `SERVEUR|<code>`, et le code est `pool-repare-<date>` ou `base-injoignable-<date>`
    (`PoolReparation` l. 227 et 257) : **le nom du poste n'y est pas**. Les incidents de tous les postes se fondent en
    une ligne. Les codes `preflight-<poste>` et `crash-<poste>` le portent, eux ;
  - le détail (hôte, port, cause de l'échec, vidage fait ou non) n'est écrit que dans un fichier, sur le disque du
    poste (`writeLogFile`, l. 395). `stackExtrait` n'est pas rempli, alors que `buildEvent` le fait pour les autres
    événements (l. 741–745, rapport du 13/11, point 7). D'où « Fichier de détail introuvable » sur #5 et #15 ;
  - les incidents mis en attente (`PoolReparation.noter`) prennent l'heure de leur écriture : 11:14 pour des échecs
    survenus depuis 07:2x.
- Correction proposée : nom du poste dans le code de l'incident, détail gardé en base comme pour les autres
  événements, heure de l'incident dans le détail.
- Test : un incident constaté sur une caisse est relu depuis le serveur avec son poste, son détail et son heure.

**C. L'alerte « Pool de connexions irréparable : redémarrer le serveur » ne sort jamais dans un incident qui dure**
(cause lue dans le code)
- `PoolReparation.verifier`, l. 236–242 : l'alerte FATAL n'est notée que si `echecs == 2`.
- Or, dans un même incident, les 3 vidages se font aux échecs 2, 3 et 4. Un vidage raté ne remet pas le compteur à zéro
  (l. 253). On arrive donc à « trop de réparations » avec `echecs` ≥ 5 : l'alerte n'est jamais écrite.
- Effet constaté le 07/12 : 12 ERROR « réparation échouée », aucun FATAL, aucune consigne « redémarrer le serveur ».
- Test unitaire qui doit échouer d'abord : suite de `verifier` avec un pool en échec et la base joignable ; attendu :
  une alerte FATAL après le 3e vidage raté.

**D. Fausse alerte « MariaDB ne répond pas » sur une caisse** (corrigé sur integration, non installé)
- Dans la version installée, `PoolReparation` ne lisait l'adresse de la base que dans la propriété `url` du pool. Si
  le pool d'une caisse la donne par `serverName`, la caisse testait `127.0.0.1:3306` : pas de MariaDB en local, donc
  « ne répond pas », et aucun vidage tenté.
- Corrigé par `cc294ccb4` (03/12, « adresse du pool lue depuis l'url », V8.0.9), présent dans integration, **non
  installé** à capitale.
- Pour #15, on ne peut pas dire si c'est ce cas ou une vraie perte du réseau (§ 3.1) : le poste et le détail manquent
  (défaut B).

**E. Alerte de blocage perdue** (connu)
- #23 dit « le blocage avait été signalé une fois », mais la ligne FATAL de 07:2x n'est pas dans le journal.
- Le signalement s'écrit en base. La base était injoignable pour ce poste : il s'est perdu. Constat déjà fait à appaul
  le 05/12 (§ 4.2, « erreur Java perdue quand la base est injoignable ») : non corrigé.

### 3.4 Arrêts (#2, #18, #26, #28, #29)

| Poste | Arrêt | Reprise | Classement | Lecture |
|---|---|---|---|---|
| CAISSE2 | 06/12 19:24 | 07/12 07:07 | arrêt forcé | fermeture du soir sans arrêt propre du serveur, comme le 03 et le 04/12 |
| CAISSE5, SERVEUR (et CAISSE4, vu par MariaDB) | 06/12 21:54 | 07/12 07:08–07:10 | coupure de courant (CAISSE5, SERVEUR) | les trois machines s'éteignent dans la même minute, à la fermeture. Ce sont des machines coupées à la prise, ou une coupure du soir. SERVEURHP n'a pas redémarré (§ 4) |
| CAISSE3 | 07/12 07:27:51 | ~1 min après | arrêt forcé | relancé pendant l'incident du matin (§ 3.1) |
| CAISSE2 | 07/12 20:40 | 20:54 | arrêt forcé | arrêt à la main du soir ; CAISSE3 (.90) s'arrête à la même minute et redémarre à 20:53 |

MariaDB montre aussi, le 06/12, 4 rafales de connexions coupées de **CAISSE6** : 42 à 16:15, 32 à 16:22, 41 à 17:26 et
32 à 17:43. Le serveur de CAISSE6 a été arrêté brutalement ou a perdu le réseau 4 fois en 1 h 30. Les événements
correspondants ont été purgés le 07/12 à 07:00 : cause non établie.

### 3.5 Configuration de la supervision (#1, #3, #24, #25, #27)

- **NOTIFICATION** sur SERVEUR, CAISSE2, CAISSE3, CAISSE4 et CAISSE5 : `SUPPORT_EMAIL` est toujours vide. Les
  incidents du 07/12 n'ont été signalés à personne. C'est un paramètre de la base commune : **une seule saisie** dans
  l'écran des paramètres suffit pour tous les postes.
- **POOL sur CAISSE5** : toujours sans `connectTimeout`, `socketTimeout` ni `tcpKeepAlive`, comme le 04/12. Avec les
  coupures de réseau du 07/12, c'est le poste le plus exposé au gel.
  - Action, sur CAISSE5, PowerShell en administrateur, dossier `outils\officine` :
    `.\1-configurer-payara.ps1 -PoolSeulement`, puis redémarrer le domaine, hors ouverture.

### 3.6 Monographie lente (#17)

- 8 appels lents en 2 minutes, à 08:01–08:02, sur la même fiche d'article : un utilisateur ouvre plusieurs rubriques.
- `MonographieServiceImpl.lire` (l. 226–250) interroge le site des monographies avec un délai de 8 s par appel
  (paramètre du délai, 8 par défaut).
- Aucune lenteur de MariaDB à cette heure. Lecture : site externe lent ou injoignable (suspecté). Gravité faible.

### 3.7 SMS, purge, contrôles de nuit

- **SMS (#4)** : seuls les SMS d'administration sont refusés (`POL0001`, contrat expiré), 5 fois de 14:31 à 20:30.
  Aucun refus de SMS aux clients dans ce journal. Mis de côté : le contrat Orange est à renouveler par l'officine.
- **Purge (#30)** : 35 événements supprimés le 07/12 à 07:00, par un compte nommé (pas le compte du support).
  - Ont disparu : les contrôles de nuit du 05 au 07/12 (la requête de 04:15 a bien tourné chaque nuit, d'après le
    journal lent de MariaDB), les arrêts de la nuit, et les incidents de CAISSE6 du 06/12.
  - À demander à l'officine : ne plus purger, ou exporter le journal avant.

## 4. MariaDB (`SERVEURHP.err`, `SERVEURHP-slow.log`)

Période : du 30/11 à 03:19 au 07/12 à 22:06. MariaDB 10.8.5, cache InnoDB de 11,9 Go.

### 4.1 Redémarrages

| Moment | Type |
|---|---|
| 30/11 03:19 | premier démarrage d'un dossier de données neuf (n° de journal 45 452) : réinstallation, puis chargement des données |
| 30/11 04:27, 21:58, 23:17 | arrêts propres et redémarrages |
| 02/12 06:16 | arrêt propre et redémarrage (fichier `.pid` du 02/12 06:16) |

**Aucun redémarrage, aucune reprise après arrêt brutal depuis le 02/12 à 06:17.** SERVEURHP n'a donc pas subi la
coupure du 06/12 à 21:54 (onduleur, ou autre circuit).

### 4.2 Erreurs, verrous, tables

- **Aucune ligne `[ERROR]`**, aucune table corrompue ou marquée « crashed », aucun « Too many connections », aucune
  attente de sémaphore.
- **Interblocages** : 69 en tout. 40 le 30/11 et 28 le 01/12 (déclencheur `marquer_mois_vente`, corrigé par la version
  du 02/12), 1 le 04/12 à 17:01 (L1 du 04/12). **Aucun du 05 au 07/12.**
- **Requêtes lentes** (seuil d'environ 2 s) : 28 le 05/12, 27 le 06/12, 33 le 07/12, presque toutes la nuit :
  - courbes « À suivre » à 00:25–00:27 (jusqu'à 7,3 s) ;
  - prévisions à 02:37 (5,4 s) ;
  - contrôles de nuit à 04:15 ;
  - rappels d'habitude à 07:13 (3,4 s).
  - En journée : une seule par jour, l'évolution du CA (2,1 à 2,4 s, 06/12 17:14, 07/12 09:19 et 22:20).
  - **Rien de lent pendant les incidents de 07:22–07:28 et de 11:03–11:14** : la base n'était pas en cause.

### 4.3 Connexions coupées et adresses

| Jour | Coupures (`root`) | Ce qu'elles montrent |
|---|---|---|
| 05/12 | 28 | SERVEUR à 01:29, 07:53–07:55 et 09:54 ; CAISSE2 à 13:13 |
| 06/12 | 199 | CAISSE6 : 4 rafales de 16:15 à 17:44 (§ 3.4) ; fermeture CAISSE2 et .90 à 19:23 ; CAISSE4, CAISSE5, SERVEUR à 21:54–21:55 |
| 07/12 | 121 | .90 (CAISSE3) à 07:27:59 ; .227 et .235 à 09:20–09:22 ; .230 et .240 à 13:03–13:05 ; .228 à 16:33–16:36 ; fermetures à 20:40 et 22:04–22:06 |

- Les coupures du 07/12 en journée suivent toutes d'exactement 2 h la dernière connexion de l'adresse (§ 3.1) : des
  machines ont quitté le réseau sans fermer leurs connexions.
- Six adresses nouvelles le 07/12, sans nom dans le DNS : 192.168.1.209, .227, .228, .230, .235, .240. Les adresses
  vues du 30/11 au 02/12 (.50, .51, .60, .61, .69, .81) n'apparaissent plus ce jour-là.
- **Résolution inverse** : 60 418 avertissements « resolved to the host name … which resembles IPv4-address itself »
  (58 089 le 30/11, 516 le 07/12). C'est `skip-name-resolve` absent, comme à appaul.
- **Historique du 30/11** : 331 818 connexions ouvertes puis fermées **sans authentification**, de 08:28 à 21:58,
  environ 2 par seconde et par poste (.50, .51, .60, .61, .69, .90, CAISSE6, SERVEUR). Elles cessent au redémarrage de
  21:58 et ne reviennent plus (2 le 07/12, de .235). Ce sont des sondes du port. Elles ne figurent pas dans les rapports
  précédents. Origine non établie, sans effet depuis le 30/11.
- Sécurité : toutes les connexions des postes arrivent sous `root`, comme à appaul. Un compte dédié à Prestige reste à
  décider.
- Bruit : 2 « Access denied » de `root@localhost` le 30/11 à 03:22 (installation), 64 « could not be resolved » du 30/11
  au 02/12.

## 5. Comparaison avec le 04/12

| Signature du 04/12 | Le 07/12 | Lecture |
|---|---|---|
| Arrêts du soir de CAISSE2 (« arrêt forcé ») | **persiste** (#2, #29) | même usage |
| `SUPPORT_EMAIL` vide | **persiste** : un seul paramètre de la base commune, signalé par chacun des 5 postes à son démarrage | toujours pas rempli (une seule saisie suffit) |
| Pool de CAISSE5 non réglé | **persiste** (#25) | toujours pas fait |
| Orange `POL0001` (administration) | **persiste** (#4) | contrat |
| Orange : SMS aux clients refusés | disparu | aucun envoi refusé ce jour |
| Coupure de courant du 03/12 08:36 | disparu ; nouvelle coupure ou extinction à la prise le 06/12 21:54 | usage |
| « Bon introuvable » au pointage (CAISSE6) | absent | écran repris sur integration (`3455f0b96`, `e4602ae66`) ; défaut non reproduit |
| `ImpressionPrestige.js:109` | absent | toujours suspecté |
| `OGrid is undefined` | absent | corrigé sur integration (`564203bce`), non installé |
| Tableau de bord, articles vendus, suggestion lents | absents | tableau de bord repris sur integration (`f1040168a`) |
| Facturation des groupes lente (20,5 s) | absente | corrigé sur integration (`27bc632be`, `a997da312`), non installé |
| Déconnexion lente | absente | cause non établie |
| Contrôles de nuit | **purgés** | rien à comparer |
| Interblocages MariaDB | 0 du 05 au 07/12 (1 le 04/12) | stable |
| **Nouveau** : pool saturé, blocages, « MariaDB ne répond pas », réparations échouées | #5, #9–#16, #19–#23 | § 3.1 et 3.2 |
| **Nouveau** : `horloge/etat` en 500 | #6–#8 | défaut A |
| **Nouveau** : arrêt de CAISSE3 pendant l'incident, rafales de CAISSE6 le 06/12 | #18 ; MariaDB | § 3.4 |
| **Nouveau** : adresses inconnues qui changent dans la journée | MariaDB | § 4.3 |
| **Nouveau** : monographie lente | #17 | § 3.6 |

## 6. Points à suivre, du plus urgent au moins urgent

**Sur place (officine)**

1. **Identifier les machines aux adresses .209, .227, .228, .230, .235 et .240** : relever `ipconfig` sur chaque poste,
   puis vérifier les câbles et l'éventuel Wi-Fi. Donner à chaque poste une adresse fixe, ou une réservation DHCP dans la
   box. C'est la cause la plus probable des incidents du 07/12.
2. **CAISSE5 : régler le pool** (§ 3.5). Une commande, puis un redémarrage hors ouverture.
3. **`SUPPORT_EMAIL`** : une saisie dans les paramètres (base commune).
4. **Ne plus purger le journal du support**, ou l'exporter avant.
5. Relever `server.log` et `prestige/support/logs` de CAISSE4, CAISSE3 et CAISSE6 pour le 06/12 (16:00–17:45) et le
   07/12 (07:15–07:30, 11:00–11:15). Les détails des incidents #5 et #15 sont sur le disque du poste qui les a
   constatés (défaut B).
6. Fermeture du soir : arrêter le serveur avant d'éteindre CAISSE2, et ne pas couper les postes à la prise.
7. Renouveler le contrat Orange.

**Code (chacun : d'abord un test qui échoue, puis la correction, puis la contre-vérification par Codex)**

1. **Installer à capitale un paquet d'integration validé.** Il contient D (`cc294ccb4`), les polices, `OGrid`, la
   facturation des groupes et les correctifs du 04 au 07/12.
2. **Défaut B** : poste dans le code de l'incident serveur, détail gardé en base, heure réelle dans le détail
   (`SupportEventServiceImpl.recordServerIncident`, `PoolReparation.noter`). Sans lui, un incident de pool ne peut pas
   être analysé à distance.
3. **Défaut C** : alerte « pool irréparable » après le 3e vidage raté (`PoolReparation.verifier`, l. 236–242). Test
   unitaire sur une suite de vérifications.
4. **Défaut A** : `horloge/etat` et `horloge/public` sans 500 quand la base ne répond pas (`HorlogeService`, l. 55–63,
   130, 194).
5. **Défaut E** (connu) : écrire l'alerte dans le fichier local quand l'écriture en base échoue.
6. Pool plein : si le pool est plein de connexions occupées, le dire dans l'incident (« requêtes bloquées ») au lieu
   de le vider sans effet. À mesurer d'abord sur le banc : coupure du réseau d'une caisse pendant une vente.

## 7. À décider

1. Date d'installation du paquet d'integration à capitale (version du 02/12 depuis 5 jours).
2. Corriger B et C avant A ? (B et C conditionnent toute analyse d'un prochain incident de pool.)
3. Transmettre à l'officine les actions sur place (adresses des postes, CAISSE5, `SUPPORT_EMAIL`, purge, fermeture du
   soir, Orange) ?
4. MariaDB de SERVEURHP : `skip-name-resolve` et compte dédié au lieu de `root`, comme proposé pour appaul ?
