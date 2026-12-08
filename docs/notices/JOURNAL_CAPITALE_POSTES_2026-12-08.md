# Capitale : journaux des postes, incidents du 06 et du 07/12 (08/12/2026)

Suite du rapport `JOURNAL_SUPPORT_CAPITALE_2026-12-07.md` (§ 6, point 5). Analyse en lecture seule : aucune base,
aucun code, aucun déploiement. `logmariadb.rar` et `D:\CONF\LABOREX\CONF` n'ont pas été ouverts ; les heures MariaDB
citées viennent du rapport du 07/12.

## 0. Sources et conventions

| Dossier | Contenu lu |
|---|---|
| `Downloads/capitale_07122026/capitale_logs/caisse2, caisse3, caisse5` | `server.log*`, `gc.log*` |
| `scratchpad/capitale-logs-extraits/caisse1, caisse4, caisse6` | `server.log*`, `gc.log*` (archives extraites) |
| `capitale_logs/caisse1..6/prestige/support/` | `logs/2026/12/event-*.log`, `watchdog/`, `reglages-payara/domain1/` |

- Le dossier `caisse1` est le poste **SERVEUR** (ses incidents disent `preflight-SERVEUR`, `crash-SERVEUR`).
- Les références sont `dossier/fichier:ligne` (ligne de début de l'enregistrement dans le fichier).
- Les heures des journaux sont en `+0000`, la même horloge que le journal du support et celui de MariaDB (ex. coupure
  de CAISSE3 à 07:27:59 dans MariaDB, redémarrage de son Payara à 07:28:03 ici).
- Les noms des employés présents dans les fichiers sont remplacés par « [masqué] ». Aucune donnée de patient, aucun
  secret n'a été recopié.
- Statuts : **confirmé** (lu dans un journal), **déduit** (journal + code, sans test), **suspecté** (cohérent, non prouvé).
- Le code cité est celui du dépôt `D:\projet\p3\prestige` (branche de travail). La version installée à capitale est
  celle du 02/12 : les messages sont les mêmes, les numéros de ligne peuvent différer de quelques unités.

### Adresses des postes (confirmé)

Adresse annoncée par Payara au démarrage (`Data Grid … Address: /x:4900`) et dans les noms de fils (`RMI RenewClean-[x]`,
`H2 TCP Server (tcp://x)`) :

| Poste | Adresse principale | Autres adresses vues sur le poste | Preuve |
|---|---|---|---|
| SERVEUR (caisse1) | .81 | .50 (30/11 seulement) | `caisse1/server.log_2026-12-07T16-38-44:21088` |
| CAISSE2 | .51 | — | `caisse2/server.log_2026-12-08T07-30-54:12866` |
| CAISSE3 | .90 | — | `caisse3/server.log:7652` |
| CAISSE4 | .60 | **169.254.86.231** (01/12), **.235** et **.240** (07/12) | `caisse4/server.log:11304` (.235), `:11396` (.240) |
| CAISSE5 | .69 | **169.254.140.127** (01/12) | `caisse5/server.log_2026-12-02T16-24-24` (dump du 01/12 14:54) |
| CAISSE6 | .61 | — | `caisse6/server.log_2026-12-07T07-34-00:15095` |

CAISSE4 et CAISSE5 ont **deux cartes réseau**. La seconde n'avait pas d'adresse le 01/12 (169.254 : pas de DHCP). Le
07/12, elle reçoit des adresses 192.168.1.2xx qui changent dans la journée.

## 1. Question 1 : chronologie croisée

### 1.1 Qui a perdu la base, et combien de temps (confirmé)

Début = première connexion invalide (`RAR9000`) ou premier `Communications link failure` ; fin = dernière erreur de pool.

| Poste | Début | Fin | Durée | Preuve début → fin |
|---|---|---|---|---|
| CAISSE6 | 06/12 13:57:21 | 06/12 21:54:16 (machine éteinte) | ~8 h | `caisse6/server.log_2026-12-06T14-02-30:16635` → `caisse6/server.log_2026-12-07T07-34-00:10057` |
| CAISSE4 | 07/12 07:06:54 | 07:11:14 (démarrage) | 4 min 20 s | `caisse4/server.log_2026-12-07T07-25-35:16884` → `:18015` |
| CAISSE6 | 07/12 07:07:38 | **11:13:50** | **4 h 06** | `caisse6/server.log_2026-12-07T07-34-00:11471` → `caisse6/server.log:1369` |
| CAISSE5 | 07/12 07:07:47 | 07:10:28 (démarrage) | 2 min 40 s | `caisse5/server.log_2026-12-07T19-11-50:15657` → `:16707` |
| CAISSE4 | 07/12 **07:22:27** | 07:27:56 | 5 min 30 s | `caisse4/server.log_2026-12-07T07-25-35:18103` → `caisse4/server.log:9092` |
| CAISSE5 | 07/12 07:23:00 | 07:26:27 | 3 min 30 s | `caisse5/server.log_2026-12-07T19-11-50:16796` → `:17711` |
| CAISSE4 | 07/12 **11:03:47** | 11:07:07 | 3 min 20 s | `caisse4/server.log:9929` → `:14396` |
| CAISSE5 | 07/12 11:04:12 | 11:05:52 | 1 min 40 s | `caisse5/server.log_2026-12-07T19-11-50:17923` → `:18098` |
| SERVEUR, CAISSE2, CAISSE3 | — | — | **aucune erreur de base** le 06 et le 07/12 | — |

Nombre d'erreurs (06/12 13:00 → 07/12 12:00) : CAISSE6 21 812 `Communications link failure` et 17 312 « pool plein » ;
CAISSE4 767 et 483 ; CAISSE5 64 et 68.

### 1.2 Créneau 06/12, 16:00–17:45 (incident #5 de la veille, rafales MariaDB de CAISSE6)

| Heure | Poste | Source | Fait |
|---|---|---|---|
| 04/12 18:37 → 06/12 13:57 | CAISSE6 | `caisse6/server.log_2026-12-06T14-02-30:16632` → `:16635` | aucune ligne : poste inutilisé ; Payara tourne sans interruption (gc.log.3 continu du 04/12 07:53 au 06/12 21:33) |
| 13:57:21 | CAISSE6 | `…14-02-30:16635` | `RAR9000 : Custom validation detected invalid connection` : connexions du pool mortes |
| 13:57:27 | CAISSE6 | `…14-02-30:16641` | 1er `Communications link failure … driver has not received any packets` |
| 13:57:57 | CAISSE6 | `…14-02-30:16719` | 1er « max-pool-size … max-wait-time a expiré » |
| 14:00:15, 14:03:15, 14:06:15 | CAISSE6 | `…14-02-30:18858`, `…14-28-50:699`, `:4056` | 3 vidages du pool échoués ; « MariaDB répondait sur **127.0.0.1:3306** » |
| 14:15:45 / 14:20:00 | CAISSE6 | `event-SERVEUR-fc7c45bb…`, `event-SERVEUR-3f35d7dc…` | fichiers « réparation échouée » et « pool irréparable » écrits : le pool a servi un instant (voir § 4, C) |
| 14:19:58 | CAISSE6 | `event-BLOCAGE-535305f5…` | 6 requêtes `horloge/public` bloquées 78 à 144 s, fils dans `ConnectionPool.createSingleResource` (`Thread.sleep`) |
| 16:01:15, 16:04:15, 16:07:15 | CAISSE6 | `…16-15-32:4685`, `:7864`, `:11280` | vidages échoués |
| 16:15, 16:22, 17:26, 17:43 | (MariaDB) | rapport du 07/12 § 3.4 | rafales de connexions de CAISSE6 coupées (42, 32, 41, 32) |
| 16:15–17:45 | CAISSE6 | rotations `…16-15-32` à `…17-51-30` | ~440 `Communications link failure` et ~480 « pool plein » toutes les 10 min, sans interruption |
| 17:01:15, 17:05:15, 17:08:15 | CAISSE6 | `…17-13-32:7127`, `:10851`, `:13426` | vidages échoués |
| 16:00–17:45 | autres postes | tous les `server.log` | **aucune** erreur de base |

Lecture : le 06/12, seul CAISSE6 a perdu la base. Les rafales vues par MariaDB n'ont pas de trace propre dans CAISSE6
(rien de particulier à 16:15, 16:22, 17:26, 17:43). Elles sont cohérentes avec un lien intermittent : quelques connexions
passent, puis meurent (suspecté).

### 1.3 Créneau 07/12, 07:15–07:30 (incident #15, ventes du matin)

| Heure | Poste | Source | Fait |
|---|---|---|---|
| 07:06:30–07:07:11 | CAISSE4, CAISSE5, CAISSE2, CAISSE6 | lignes `JVM invocation` | démarrages de Payara après la coupure du 06/12 21:54 |
| 07:06:54–07:11:14 | CAISSE4, CAISSE5 | § 1.1 | base injoignable au démarrage (pas SERVEUR ni CAISSE2) |
| 07:10:32 / 07:11:40 | (MariaDB) | rapport du 07/12 | 1res connexions de .227 et .235 |
| 07:10:41 / 07:11:30 | CAISSE5 / CAISSE4 | `caisse5/…19-11-50:16753`, `caisse4/…07-25-35:18060` | Payara prêt après **228 s** et **299 s** (au lieu de ~45 s) |
| 07:14:43 | CAISSE6 | `caisse6/server.log_2026-12-07T07-34-00:13127` | `watchdog demarrage` en échec (base injoignable) : défaut F |
| 07:20:34 / 07:21:41 | (MariaDB) | rapport du 07/12 | dernières connexions de .227 et .235 |
| 07:22:11 | CAISSE6 | `…07-34-00:15092` | Payara prêt après **900 s** |
| **07:22:27** | **CAISSE4** | `caisse4/…07-25-35:18103` | `RAR9000` : connexion morte. **Premier poste touché** |
| 07:22:32 | CAISSE4 | `…07-25-35:18106` | 1er `Communications link failure` |
| 07:23:00 | CAISSE5 | `caisse5/…19-11-50:16796` | `RAR9000` (33 s après CAISSE4) |
| 07:23:01 | CAISSE4 | `…07-25-35:18141` | BLOCAGE `horloge/public` (38 s) ; le fil est dans `doFailAllConnectionsProcessing` → `PlainSocketImpl.waitForConnect` (le SYN n'a pas de réponse) |
| 07:23:51 | CAISSE4 | `…07-25-35:19148` | `SupportEventServiceImpl record` GRAVE : l'alerte de blocage n'est pas enregistrée (défaut E) |
| 07:24:20 | CAISSE4 | `…07-25-35:19473` | « MariaDB ne répond pas … Hôte **127.0.0.1**, port 3306 » (défaut D) |
| 07:25:22 | CAISSE5 | `caisse5/…19-11-50:16978` | idem, Hôte 127.0.0.1 |
| 07:25:49 | CAISSE6 | `…07-34-00:16671` | 1er vidage échoué du jour (12 jusqu'à 10:39) |
| 07:26:22 | (MariaDB) | rapport du 07/12 | 32 connexions depuis .230 |
| 07:26:27 | CAISSE5 | `…19-11-50:17711` | dernière erreur : CAISSE5 revient |
| 07:26:30 | CAISSE5 | `event-SERVEUR-09c44289…` | l'incident « MariaDB ne répond pas » est publié au retour du pool (#15, 1re occurrence) |
| 07:26:23–07:27:29 | CAISSE4 | `caisse4/server.log:1885` … `:8095` | `pointage-affichage`, `officine` en exception (#19, #22) |
| 07:27:40 | CAISSE4 | `caisse4/server.log:8900` | FIN DE BLOCAGE `horloge/public` après 5 min 19 s (#23) |
| 07:27:48–07:27:50 | CAISSE3 | `caisse3/server.log:5196`, `:5202` | sortie de **mise en veille** : « huge system clock jump », 42 431 530 ms (11 h 47) ; dernière ligne avant : 06/12 19:30:55 (`:5193`) |
| 07:27:56 | CAISSE4 | `caisse4/server.log:9092` | dernière erreur : CAISSE4 revient |
| 07:27:59 | (MariaDB) | rapport du 07/12 | les 8 connexions de .90 (CAISSE3) coupées |
| 07:28:03 | CAISSE3 | `caisse3/server.log:5205` | nouveau Payara (« arrêt forcé ~1 min », `:7618`), prêt à 07:29:14 |
| 07:28:10 | (MariaDB) | rapport du 07/12 | 32 connexions depuis .240 |

### 1.4 Créneau 07/12, 11:00–11:15 (incidents #5 à #16)

| Heure | Poste | Source | Fait |
|---|---|---|---|
| 11:03:33 | (MariaDB) | rapport du 07/12 | dernière connexion de .240 |
| **11:03:47** | **CAISSE4** | `caisse4/server.log:9929` | `RAR9000`. **Premier poste touché** |
| 11:03:52 | CAISSE4 | `:9938` | 1er `Communications link failure` |
| 11:04:12 | CAISSE5 | `caisse5/…19-11-50:17923` | `RAR9000` (25 s après CAISSE4) |
| 11:04:37 | CAISSE4 | journal du support #10 | début de `POST support/rum` |
| 11:05:01 | CAISSE4 | `caisse4/server.log:10275` | BLOCAGE `support/rum` (22 s) ; le dump montre `RMI RenewClean-[192.168.1.235:8686]` et `H2 TCP Server (tcp://192.168.1.240:…)` |
| 11:05:37 | (MariaDB) | rapport du 07/12 | dernière connexion de .230 |
| 11:05:51 | CAISSE4 | `:12270` | `record` GRAVE : alerte perdue (E) |
| 11:05:52 | CAISSE5 | `…19-11-50:18098` | dernière erreur : CAISSE5 revient |
| 11:05:56–59 | (MariaDB) | rapport du 07/12 | 18 connexions depuis .209 |
| 11:06:20 | CAISSE4 | `caisse4/server.log:13128` | « MariaDB ne répond pas », Hôte 127.0.0.1 (#15, 3e occurrence) |
| 11:07:05–08 | CAISSE4 | `event-PERFORMANCE-c8f722b1…`, `7601bb10`, `064eb92f`, `e34aec0e`, `5f80852f` | `anomalies` 65 s, `net/assurance` 95 s, `PUT prix-reference` **146 s**, `deatails` 50 s, `quantites-vente` 100 s ; utilisateur [masqué] |
| 11:07:07 | CAISSE4 | `:14396` | dernière erreur : CAISSE4 revient |
| 11:07:20 | CAISSE4 / MariaDB | `:14408` | FIN DE BLOCAGE `support/rum` 2 min 42 s ; MariaDB : 32 connexions depuis .228 |
| 11:12:50 | CAISSE4 | `:14420` | `RAR9000` : une connexion restée morte depuis 11:03 |
| 11:12:51 | CAISSE4 | `:14438`–`:14789`, `event-HORLOGE-4ba0d428…` | `horloge/etat` : `TransactionRolledbackLocalException` à `HorlogeService.java:130`, HTTP 500 à l'écran (défaut A) |
| 11:13:50 | CAISSE6 | `caisse6/server.log:1369` | dernière erreur : CAISSE6 revient, sans redémarrage |
| 11:14:01 | CAISSE6 | `event-SERVEUR-c18e053b…` | « Réparation automatique du pool échouée » publiée : les 12 échecs gardés en mémoire depuis 07:25 (#5) |

### 1.5 Redémarrages de Payara (confirmé)

| Poste | Arrêt / reprise | Source | Type |
|---|---|---|---|
| CAISSE4 | 06/12 12:21:12 | `caisse4/…07-25-35:15389` | ligne `JVM invocation` isolée, sans démarrage : tentative de lancement sur un domaine déjà actif (suspecté) |
| CAISSE3 | 06/12 19:24:41 → 19:25:59 | `caisse3/server.log:2712`, `:5153` | redémarrage du soir |
| SERVEUR, CAISSE2, CAISSE4, CAISSE5, CAISSE6 | 07/12 07:06–07:08 | § 1.3 | démarrages du matin |
| CAISSE3 | 07/12 07:28:03 → 07:29:14 | `caisse3/server.log:5205`, `:7649` | relance juste après la sortie de veille |
| CAISSE3, CAISSE2 | 07/12 20:52 / 20:53 | `caisse3/server.log:8655`, `caisse2/…:14146` | relances du soir |
| CAISSE6 | 07/12 22:06:01 | `caisse6/server.log:1666` | **arrêt propre** (`FileMonitoring shutdown`) |

Aucun redémarrage fait par un surveillant : le dossier `watchdog/` ne contient que `heartbeat-domain1.flag`. Aucune
relance de Payara pendant les incidents, sauf CAISSE3 (veille). Le Payara de CAISSE6 n'a jamais été relancé pendant
ses 4 h 06 de panne.

## 2. Question 2 : l'hypothèse des adresses qui changent

**Confirmée pour CAISSE4, très probable pour CAISSE5, infirmée pour SERVEUR, CAISSE2 et CAISSE3, indécidable pour
CAISSE6.** Elle doit être précisée : ce n'est pas l'adresse principale qui change, c'est celle d'une **seconde carte
réseau**, par laquelle passent les connexions vers SERVEURHP.

Preuves :

1. CAISSE4 porte lui-même .235 et .240 : `caisse4/server.log:11304` (`RMI RenewClean-[192.168.1.235:8686]`) et `:11396`
   (`H2 TCP Server (tcp://192.168.1.240:…)`), dans le dump de 11:05:01. **Confirmé.**
2. Concordance à la seconde avec MariaDB (déduit) :

   | Adresse MariaDB | Vue | Événement du poste | Poste |
   |---|---|---|---|
   | .227 | 1re 07:10:32, dernière 07:20:34 | Payara prêt 07:10:41 ; panne 07:23:00 | CAISSE5 |
   | .235 | 1re 07:11:40, dernière 07:21:41 | Payara prêt 07:11:30 ; panne 07:22:27 | CAISSE4 |
   | .230 | 32 connexions 07:26:22 ; dernière 11:05:37 | retour 07:26:27 ; panne 11:04:12 | CAISSE5 |
   | .240 | 32 connexions 07:28:10 ; dernière 11:03:33 | retour 07:27:56 ; panne 11:03:47 | CAISSE4 |
   | .209 | 18 connexions 11:05:56 | retour 11:05:52 | CAISSE5 |
   | .228 | 32 connexions 11:07:20 | retour 11:07:07 | CAISSE4 |

   Les « 32 connexions d'un coup » ne sont pas un démarrage de pool : c'est `fail-all-connections`, qui reconstruit tout
   le pool après la première connexion morte (pile `doFailAllConnectionsProcessing`, `caisse4/…07-25-35:18141`).
3. La seconde carte existait déjà le 01/12 sans adresse (169.254.86.231 sur CAISSE4, 169.254.140.127 sur CAISSE5) :
   elle n'avait pas de DHCP. Le 07/12, elle en a un (suspecté : Wi-Fi activé, câble branché, ou nouvelle borne).
4. CAISSE4 et CAISSE5 tombent ensemble (33 s puis 25 s d'écart) à 07:22 et à 11:03 : un événement commun du réseau
   (borne Wi-Fi, box, répéteur) plutôt qu'une panne de chaque machine (suspecté).
5. SERVEUR (.81), CAISSE2 (.51), CAISSE3 (.90) gardent la même adresse et n'ont **aucune** erreur de base. **Infirmé.**
6. CAISSE6 annonce toujours .61. Ses connexions échouent en 5 s (`connectTimeout` 5000) : le SYN reste sans réponse.
   Panne longue et intermittente, différente de CAISSE4/5, cause indécidable avec ces journaux. Elle se termine à
   11:13:50, juste après l'événement de 11:03–11:07 (suspecté : même cause réseau).
7. MariaDB reste hors de cause : les fils bloqués attendent l'établissement de la connexion TCP
   (`PlainSocketImpl.waitForConnect`), pas une réponse de la base.

## 3. Question 3 : l'inondation du server.log de CAISSE6

**Fait (confirmé)** : 24 rotations de 2 Mo le 06/12 de 14:02 à 21:43 (une toutes les ~19 min, ~6 Mo/h), puis 4 le
07/12 jusqu'à 10:30. L'inondation dure **toute la panne de CAISSE6** (13:57 → 21:54, puis 07:07 → 11:13), pas
seulement jusqu'à 20:26.

Volume d'un fichier type (`caisse6/server.log_2026-12-06T16-15-32`, 1,99 Mo, 20 min) :

| Part | Message | Nombre | Origine |
|---|---|---|---|
| 26 % | `RAR5038 … Communications link failure` | 859 | Payara : chaque essai de connexion échoué |
| 19,5 % | `SupportEventServiceImpl getParameterValue` GRAVE, pile complète | 28 | `SupportEventServiceImpl.java:984` |
| 16,4 % | `BLOCAGE DETECTE` + photographie de tous les fils (~80 Ko) | 4 | `filter/BlocageWatchdog.java:73` |
| 11,9 % | `SupportEventServiceImpl record` GRAVE, pile complète | 25 | `SupportEventServiceImpl.java:93` |
| ~19 % | `RAR5117`, `RAR5114`, `SqlExceptionHelper`, `HHH000327` (pool plein) | ~800 | Payara, Hibernate |

Sur `server.log_2026-12-07T08-49-56`, les dumps de blocage montent à 31 %, les deux GRAVE du support à 38 %.

Fréquences (heure 16 du 06/12) : 2 634 `RAR5038` (44 par minute : 1 727 par les fils HTTP, 904 par les tâches EJB),
658 `RAR5117`, 170 GRAVE du support, 12 dumps de blocage, 63 lignes `PoolReparation`.

Chaîne de cause (déduit) :

1. La page de connexion restée ouverte interroge `horloge/public` toutes les 30 s (`security/index.html` de la
   version installée, `setInterval(lire, 30000)`) ; les tâches EJB (ServeurVie toutes les 2 min, PoolReparation chaque
   minute, etc.) demandent aussi des connexions.
2. Chaque demande essaie 6 fois (`connection-creation-retry-attempts=6`, réglage du 30/11) avec 10 s d'attente
   (`ConnectionPool.createSingleResource:939`, `Thread.sleep` dans `event-BLOCAGE-535305f5…`) : 6 lignes `RAR5038`
   par demande, et des requêtes bloquées plusieurs minutes.
3. Chaque requête bloquée plus de 20 s déclenche, au plus toutes les 5 min, une photographie de tous les fils
   (`BlocageWatchdog.java:38`, `:40`, `:51`, `:73`).
4. Chaque erreur captée par le support échoue à s'écrire en base et journalise sa pile entière, deux fois
   (`getParameterValue`, l. 979–986, appelé par `getStorageBase` l. 961 ; puis `record`, l. 91–93).

Défaut G (confirmé, gravité moyenne) : une base injoignable produit ~6 Mo/h de journal. Les fichiers tournent vite et
les premières minutes de l'incident sont noyées. Corrections possibles : ne journaliser qu'une ligne (sans pile) quand
la cause est « Unable to acquire JDBC Connection », une fois par minute ; ne faire le dump complet de blocage qu'une
fois par incident.

## 4. Question 4 : défauts A, B, C, E et autres

### A. `horloge/etat` en 500 quand la base faillit : **confirmé**

- `caisse4/server.log:14420` : `RAR9000` à 11:12:50 (une connexion morte depuis 11:03).
- `:14438` : exception dans `HorlogeVeille.etatActuel()` ; `:14441` : `TransactionRolledbackLocalException`.
- `event-HORLOGE-4ba0d428…` : pile `HorlogeService.etat(HorlogeService.java:130)` ; `event-FRONTEND-bdc53a37…` :
  « HTTP 500 » à l'écran de CAISSE4.
- Précision : une **seule** connexion morte suffit, alors que le poste fonctionnait de nouveau depuis 11:07.

### B. Incident serveur sans poste, sans détail lisible, heure de publication : **confirmé**

- Les fichiers `event-SERVEUR-c18e053b…` (CAISSE6) et `event-SERVEUR-09c44289…` (CAISSE5) disent « Constaté par :
  WATCHDOG », code `pool-repare-2026-12-07` / `base-injoignable-2026-12-07` : **aucun nom de poste**. Le détail n'est que
  sur le disque du poste.
- Les heures sont celles de la publication : 11:14:01 pour des échecs du 07:25:49 au 10:39:10.
- Les 12 occurrences de #5 sont **les 12 vidages échoués de CAISSE6** du 07/12 (07:25, 07:32, 07:39, 08:30, 08:34,
  08:40, 09:26, 09:34, 09:38, 10:27, 10:34, 10:39 ; `caisse6/…07-34-00:16671` à `caisse6/server.log:291`), publiés
  d'un coup au retour du pool. Ce n'est pas plusieurs postes.
- Les 3 occurrences de #15 sont CAISSE4 07:24:20, CAISSE5 07:25:22, CAISSE4 11:06:20.

### C. Alerte « pool irréparable » jamais émise : **confirmé en partie, à nuancer**

- Émise 4 fois le 06/12 (14:18:20, 14:25:20, 15:31:20, 15:46:20 ; `caisse6/…14-28-50:13599`, `:16586`,
  `…15-32-56:17679`, `…15-56-04:10886`).
- **Plus jamais ensuite**, alors que 21 vidages échouent de 16:01 à 21:11 le 06/12 et 12 le 07/12. Conforme au code :
  l'alerte n'est notée que si `echecs == 2` (`PoolReparation.java:233`), et le compteur dépasse 2 dès que l'incident dure.
- Les 4 émissions du 06/12 s'expliquent par deux brefs retours du pool (14:15:45 et 14:20:00, où des fichiers
  d'incident ont été écrits : `noter` ne publie que si `poolOk()`, l. 64–69) qui remettent `echecs` à 0 (déduit).
- Même émise, l'alerte reste en mémoire tant que le pool ne sert pas (`noter`, l. 66–68) : celles de 15:31 et 15:46 ont
  été perdues à l'arrêt de 21:54 (déduit).
- Autre point (suspecté) : un passage de `verifier` dure ~3 min (vidages à 14:00:15, 14:03:15, 14:06:15) pour une
  tâche lancée chaque minute.

### D. « MariaDB ne répond pas » faux, hôte 127.0.0.1 : **confirmé sur 3 postes**

- CAISSE4 (`…07-25-35:19473`, `server.log:13128`) et CAISSE5 (`…19-11-50:16978`) : « Hôte 127.0.0.1, port 3306 ».
  L'adresse du pool n'est pas lue (`PoolReparation.java:104–113`, `:135` : seule la propriété `url` est cherchée).
- CAISSE6 : « MariaDB répondait sur 127.0.0.1:3306 » : **un service MariaDB local tourne sur CAISSE6**. La réparation
  vide donc le pool à tort, 3 fois par heure, au lieu de dire « base injoignable ».
- Corrigé sur integration (`cc294ccb4`), non installé.

### E. Alerte non écrite quand la base ne répond pas : **confirmé**

- CAISSE4 : BLOCAGE 07:23:01 (`…07-25-35:18141`) → `record` GRAVE 07:23:51 (`:19148`) ; BLOCAGE 11:05:01
  (`server.log:10275`) → GRAVE 11:05:51 (`:12270`).
- Aucun fichier `event-BLOCAGE` sur CAISSE4 en décembre : `record` échoue avant `writeLogFile`
  (`SupportEventServiceImpl.java:80`, base lue d'abord), donc **rien n'est gardé sur le disque** non plus.
- Volume perdu : 714 `record` en échec sur CAISSE6 (06–07/12), 26 sur CAISSE4.

### F. (nouveau) Surveillant de crash muet après un démarrage sans base : **confirmé**

- 07/12 07:14:43, CAISSE6 : `watchdog demarrage` GRAVE (`caisse6/…07-34-00:13127`). `demarrage()` lit un paramètre en
  base (`SupportWatchdog.java:85–86`) avant de fixer `heartbeatFile` (l. 93) ; l'exception (l. 122–123) laisse
  `heartbeatFile` à null, donc `battement()` ne fait plus rien de la journée (l. 132).
- Effets : l'arrêt de CAISSE6 du 06/12 21:54 n'a jamais été signalé ; le 08/12 à 07:16:35, CAISSE6 déclare un arrêt
  brutal de « ~2002 min » (`caisse6/server.log:4085`), alors qu'il a tourné le 07/12 de 07:07 à 22:06 et s'est arrêté
  proprement (`:1666`).
- Gravité : moyenne (diagnostic faux). Test à écrire : démarrage avec base coupée, puis retour de la base ; attendu :
  battement écrit, arrêt précédent signalé.

### G. (nouveau) Journal inondé : voir § 3. **Confirmé.**

### H. (nouveau) Réglages du pool qui allongent les blocages : **confirmé (mécanisme), effet suspecté**

- `fail-all-connections=true` : à la première connexion morte, un fil de requête reconstruit tout le pool
  (`doFailAllConnectionsProcessing` → `createResources`, `caisse4/…07-25-35:18141`) et attend chaque connexion.
- `connection-creation-retry-attempts=6`, intervalle 10 s : jusqu'à 60 s de `Thread.sleep` par connexion demandée
  (`event-BLOCAGE-535305f5…`).
- `socketTimeout` 600 000 ms (10 min) sur 5 postes : une requête en cours sur une connexion coupée peut attendre 10 min.
- Résultat : une coupure réseau de quelques secondes devient 2 à 5 min d'écran figé (`horloge/public` 5 min 19 s,
  `PUT prix-reference` 146 s). À mesurer sur le banc avant de changer quoi que ce soit.

### Autres constats

| Constat | Source | Statut |
|---|---|---|
| CAISSE3 en **veille** de ~19:40 (06/12) à 07:27:48 (07/12), Payara laissé ouvert | `caisse3/server.log:5193`, `:5202` | confirmé |
| Démarrages lents sans base : CAISSE4 299 s, CAISSE5 228 s, CAISSE6 900 s | § 1.3 | confirmé |
| `ejb.timer_exceeded_max_deliveries` pendant les pannes (CAISSE6 06/12 14h, 07/12 07h ; CAISSE4 07/12) | `records` | confirmé, conséquence |
| Aucune fuite de connexion signalée (`connection-leak-timeout` 300 s actif, aucun message) | tous les `server.log` | confirmé |
| Aucune `OutOfMemoryError` | tous les `server.log` | confirmé |
| Avertissements `ThreadLocal` de JasperReports aux redéploiements (02/12, 08/12) | SERVEUR, CAISSE4, 5, 6 | bruit, faible |
| Versions mêlées depuis le 08/12 : SERVEUR et CAISSE2 en version du 06/12 23:46, les autres en 02/12 | `watchdog/heartbeat-domain1.flag`, `caisse1/server.log:4730` | confirmé, hors créneau |

### GC et mémoire (gc.log de tous les postes) : **rien d'anormal**

- Pause la plus longue : 0,81 s, `Pause Full (System.gc())` de CAISSE4 le 02/12 04:51 (`caisse4/gc.log.3`), appel
  explicite de nuit. Les autres Full GC sont aussi des `System.gc()` (SERVEUR 02/12 04:46 et 08/12 07:01, CAISSE2 08/12
  07:31), 0,12 à 0,37 s.
- Aucune « to-space exhausted », aucune évacuation ratée. Pause jeune maximale pendant les incidents : 0,31 s
  (CAISSE4 07/12 07:17:51, `caisse4/gc.log.2:483`).
- Tas après GC : 250 à 520 Mo sur 2 à 3 Go. Le JVM de CAISSE6 a tourné sans arrêt du 04/12 07:53 au 06/12 21:33.
- La mémoire n'est pas en cause.

## 5. Question 5 : réglages Payara par poste

Fichiers `reglages-payara/domain1/` (script du 30/11) et contrôle de démarrage (`event-SERVEUR-*`, ligne « Pool de
connexions à la base »).

| Réglage | SERVEUR | CAISSE2 | CAISSE3 | CAISSE4 | CAISSE5 | CAISSE6 |
|---|---|---|---|---|---|---|
| Script appliqué | 30/11 04:53 | 30/11 04:54 | 30/11 04:55 | 30/11 04:51 | **30/11 08:25** | 30/11 04:52 |
| Résultat | `en-attente.json` | `en-attente.json` | `en-attente.json` | `dernier-resultat.json` 8/8 | `en-attente.json` | `dernier-resultat.json` 8/8 |
| Fils HTTP max | (non touché) | 5 → 50 | 5 → 50 | 5 → 50 | 5 → 50 | 5 → 50 |
| Vérification des connexions | activée | activée | activée | activée | **activée par le script** (`custom-validation`, `MySQLConnectionValidation`) | activée |
| `connectTimeout` | 5 000 ms | 5 000 ms | 5 000 ms | 5 000 ms | **absent** | 5 000 ms |
| `socketTimeout` | 600 000 ms | 600 000 ms | 600 000 ms | 600 000 ms | **absent** | 600 000 ms |
| `tcpKeepAlive` | oui | oui | oui | oui | **non** | oui |
| `fail-all-connections` | true | true | true | true | true | true |
| Reprise à la création | 6 × 10 s | 6 × 10 s | 6 × 10 s | 6 × 10 s | 6 × 10 s | 6 × 10 s |
| Détection de fuite | 300 s | 300 s | 300 s | 300 s | 300 s | 300 s |
| Mémoire (Xms = Xmx) | 4g → 3g | 3g | 3g | **3g → 2g** | 3g | 3g |
| JDK | AdoptOpenJDK 11.0.9.1 | idem | idem | Adoptium 11.0.31 | Adoptium 11.0.32 | AdoptOpenJDK 11.0.9.1 |

Sources : `caisse5/…/appliquer-20261130-082513.bat` et `.log` (« FIN 0 », toutes commandes réussies) ;
`caisse5/…/event-SERVEUR-a063925d…` (07/12 07:10:38) et `3afe6dd0…` (08/12 07:15:43) : « délai de connexion absent ;
délai de lecture absent ; tcpKeepAlive non ». Les autres postes ont ces délais depuis le 30/11 (04:44–07:01).

Lecture :

- **CAISSE5 est le seul poste sans `connectTimeout`, `socketTimeout` ni `tcpKeepAlive`.** Le script du 30/11 ne pose
  pas ces propriétés : elles ont été mises sur les autres postes par un autre moyen, pas sur CAISSE5. Une coupure en
  pleine requête peut figer CAISSE5 sans limite. Le 07/12, CAISSE5 s'en est mieux tiré que CAISSE4 (pannes plus
  courtes), sans doute parce qu'aucune requête n'était en cours (suspecté).
- Taille du pool : 32 connexions ouvertes en régime (relevés de CAISSE5, `event-SERVEUR-a8ff365e…` ; rafales de 32 vues
  par MariaDB). `max-pool-size` et `max-wait-time` ne figurent pas dans ces fichiers.
- `en-attente.json` sur 4 postes : la vérification après redémarrage n'a jamais été enregistrée, alors que les
  journaux d'application disent « FIN 0 ». À relire dans l'écran des réglages.

## 6. Synthèse des défauts

| Défaut | Statut | Gravité | Preuve principale | Suite |
|---|---|---|---|---|
| Réseau : seconde carte de CAISSE4/CAISSE5 qui change d'adresse | confirmé (CAISSE4), très probable (CAISSE5) | élevée | `caisse4/server.log:11304`, `:11396` ; § 2 | sur place |
| Réseau : CAISSE6 sans base 8 h le 06/12 et 4 h le 07/12 | confirmé (fait), cause indécidable | élevée | § 1.1 | sur place |
| A. `horloge/etat` en 500 | confirmé | moyenne | `caisse4/server.log:14438` | test puis correction |
| B. incident serveur sans poste ni heure réelle | confirmé | moyenne | `event-SERVEUR-c18e053b…` | test puis correction |
| C. alerte « irréparable » absente dès que l'incident dure | confirmé en partie | moyenne | 4 alertes avant 15:47, 0 ensuite | test puis correction |
| D. hôte 127.0.0.1 au lieu de celui du pool | confirmé (3 postes) | moyenne | `…07-25-35:19473` | corrigé sur integration, à installer |
| E. alerte perdue quand la base ne répond pas | confirmé | moyenne | `…07-25-35:19148` | test puis correction |
| F. surveillant de crash muet après démarrage sans base | confirmé, nouveau | moyenne | `caisse6/…07-34-00:13127`, `server.log:4085` | test puis correction |
| G. journal inondé (~6 Mo/h) | confirmé, nouveau | moyenne | § 3 | test puis correction |
| H. `fail-all-connections` + 6 reprises + `socketTimeout` 10 min | mécanisme confirmé, effet suspecté | moyenne | piles des dumps | mesure sur le banc d'abord |
| CAISSE5 sans délais de pool | confirmé | moyenne à élevée | `event-SERVEUR-3afe6dd0…` | sur place |
| CAISSE3 mise en veille, Payara ouvert | confirmé | faible à moyenne | `caisse3/server.log:5202` | sur place |
| MariaDB locale sur CAISSE6 | confirmé (port ouvert) | faible, trompeur | `event-SERVEUR-c18e053b…` | sur place |

Chaque correction de code suit la règle : d'abord un test qui échoue, puis la correction, puis la contre-vérification
par Codex.

## 7. Actions sur place (officine)

1. **CAISSE4 et CAISSE5** : relever `ipconfig /all`. Identifier la seconde carte (Wi-Fi ou deuxième câble). La
   désactiver, ou fixer son adresse et donner la priorité à la carte .60 / .69 (métrique). Vérifier l'option « adresses
   matérielles aléatoires » du Wi-Fi.
2. **Box / borne Wi-Fi** : relever les baux DHCP et les redémarrages vers 07:21 et 11:03 le 07/12.
3. **CAISSE6** : vérifier le câble et la prise réseau ; tester `Test-NetConnection SERVEURHP -Port 3306` en continu une
   journée. Dire pourquoi un service MariaDB tourne en local, et l'arrêter s'il ne sert pas.
4. **CAISSE5** : régler le pool (`1-configurer-payara.ps1 -PoolSeulement`), puis redémarrer le domaine hors ouverture.
5. **CAISSE3** : interdire la mise en veille (options d'alimentation) ; arrêter Payara proprement le soir ou laisser la
   machine allumée sans veille.
6. Garder la règle du 07/12 : ne plus purger le journal du support ; remplir `SUPPORT_EMAIL`.
