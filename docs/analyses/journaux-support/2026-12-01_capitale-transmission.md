# Capitale, 30/11 et 01/12 : lenteurs, causes et actions (transmission à la session PRESTIGE V3 LOCAL CLAUDE)

Rédigé par la session « SUPPORT PRESTIGE » le 01/12/2026.

- Rapport détaillé : `docs/analyses/journaux-support/2026-11-30_capitale.md`.
- Fichiers cités : tous sur la branche `claude/new-session-x0r5ya`.
- Aucune modification n'a été faite sur la branche d'intégration.

## 0. Contexte

La nuit du 29 au 30/11, l'installation de la capitale a changé :

- La base a été déplacée sur **SERVEURHP**, avec MariaDB 10.8.5 en local. Son Payara a 6 Go de mémoire, 100 fils HTTP,
  et tourne en `application.mode=server`.
- L'ancien **SERVEUR** est devenu poste client. Il reste pourtant le relais Payara des postes de consultation et du
  terminal mobile (`http://serveur:8080`).
- La version « 2026-11-30 01:34 UTC », très probablement la fusion d'intégration `278fdc509`, est installée sur tous
  les postes.
- Les pools ont été reconfigurés (`1-configurer-payara.ps1 -PoolSeulement`, de 03:46 à 04:47). Les réglages Payara du
  Centre de support ont été appliqués de 04:23 à 08:25. Les postes ont été arrêtés par Windows à 05:04 et rallumés vers
  07:00.

Pièces analysées :

- `journal_support_20261130.xls` ;
- les journaux du support de 6 postes ;
- les relevés réseau de 5 postes ;
- les `server.log` et `gc.log` de 6 Payara ;
- `SERVEURHP.err` ;
- `SERVEURHP-slow.log`, du 30/11 04:27 au 01/12 08:06.

Adresses des postes :

| Adresse | Poste |
|---|---|
| 192.168.1.50 | SERVEUR |
| .51 | CAISSE2 |
| .90 | CAISSE3 |
| .60 | CAISSE4 |
| .69 | CAISSE5 |
| .61 | CAISSE6 |

## 1. Cause principale des gels du 30/11 : postes bloqués par MariaDB (J30-1, confirmée)

- **Symptôme** :
  - gels de 50 s à 1 min 09 s sur tous les postes clients ;
  - 238 alertes POOL_ATTENTE, 112 blocages, 81 PoolingException « max-pool-size » ;
  - le pool n'était pourtant pas plein (1 connexion utilisée, 3 libres).
- **Preuve** : les `server.log` contiennent 12 340 refus `Host '192.168.1.x' is blocked because of many connection
  errors` (`RAR5038`).

  | Poste | Bloqué de | Jusqu'à |
  |---|---|---|
  | CAISSE5 | 08:30:45 | 21:58 |
  | CAISSE6 | 08:34:51 | 21:58 |
  | SERVEUR | 09:09:17 | 21:55 |
  | CAISSE3 | 17:01:48 | 21:57 |
  | CAISSE2 | 17:04:43 | 21:58 |
  | SERVEURHP | jamais | — |

- **Origine** : le relevé réseau `outils/officine/TEST_RESEAU.md`, lignes 50 à 62.
  - Chaque seconde, il ouvre le port 3306 puis le referme sans s'identifier, soit 330 000 connexions sans
    authentification dans `SERVEURHP.err`.
  - Au-delà de `max_connect_errors` (100), MariaDB bloque l'adresse jusqu'à un `FLUSH HOSTS` ou un redémarrage.
  - Le relevé « sans activité » du 29/11 avait déjà bloqué CAISSE5, CAISSE6 et CAISSE2 dès 14:52.
- **Mécanisme côté Payara** : chaque nouvelle connexion est refusée, puis réessayée 6 fois à 10 s d'intervalle (J30-2).
  Les requêtes attendent ou tombent en PoolingException. La sonde du pool rend 50 s, qui sont en fait des échecs.
- **Écarté** :
  - le réseau : le port a répondu chaque seconde, et il n'y a eu qu'une seule perte de ping ;
  - la mémoire Java : pauses maximales de 38 ms sur les postes ;
  - la charge de la base : SERVEURHP, en local, n'a eu aucun refus ;
  - `wait_timeout` : 8 h.
- **Fait** :
  - relevé arrêté ;
  - MariaDB redémarré le 30/11 à 21:58, ce qui a vidé la liste des postes bloqués ; aucune connexion du relevé ensuite.
- **Correctif livré, à intégrer** : `scripts/correctifs/test-reseau/test-reseau-sans-port-3306.patch`.
  - Il s'applique sur `ffd99349d` (`git am`).
  - Le relevé teste le port 8080, ou le ping seul avec `-Port 0`. Le port 3306 est refusé.
  - La notice explique `FLUSH HOSTS`.
  - Le script a été exécuté avec PowerShell 7 : port 3306 refusé, ping seul, port ouvert, port fermé, résumé ;
    `Aborted_connects` reste à 0.
  - Le script et la notice complète sont dans le même dossier.

## 2. Aggravant : le conseil « reprise du pool » du Centre de support (J30-2, code)

- **Où** : `ConfigPayara.java:299-306` conseille `fail-all-connections=true` avec 6 essais toutes les 10 s.
- **Effet** :
  - Payara fait ces essais pendant la requête de l'utilisateur : un échec d'ouverture gèle le poste de 50 à 70 s ;
  - `fail-all-connections` jette tout le pool à la première connexion jugée morte, ce qui multiplie les ouvertures.
- **À décider** :
  - moins d'essais et un intervalle court (par exemple 1 ou 2 essais, 2 s) ;
  - ou ce réglage seulement sur le serveur ;
  - réexaminer `fail-all-connections` maintenant que la vérification avant emploi est en place.

## 3. Régression de la version du 30/11 : déclencheurs V7.6.48 (code, priorité haute)

> **Mise à jour du 02/12 : corrigé sur l'intégration** par `7466be3a9`, migration V7.6.51, avec le script
> `outils/officine/capitale-marquer-mois-vente-par-la-cle.sql` et le test `test-marquer-mois-vente-cle.js` (21/21).
>
> La vraie cause est plus grave que l'explication ci-dessous. Le paramètre de `marquer_mois_vente`, créé sur SERVEURHP,
> a pris le jeu de la **base** (`utf8mb4`), alors que la colonne est en `utf8mb3`. La clé n'était donc pas utilisée : le
> déclencheur lisait et verrouillait **toutes** les ventes, jusqu'à 986 507 verrous.
>
> L'explication par un verrou partagé sur une seule ligne était incomplète. Le constat sur le jeu de caractères de la
> base (point 6) en est la source, ce qui rend `ALTER DATABASE … utf8mb3` d'autant plus utile pour les procédures à
> venir.

- **Où** :
  - migration `V7.6.48__journal_mois_ventes_modifies.sql`, commit `95cda6434` du 29/11 21:23 (« Plan du 29/11,
    point 1 : balance vente/caisse et CA par emplacement sur 3 ans ») ;
  - déclencheurs sur `t_preenregistrement_detail` et `mvttransaction`, qui appellent `marquer_mois_vente`.
- **Défaut** :
  - `marquer_mois_vente` exécute `SET v_date = (SELECT dt_UPDATED FROM t_preenregistrement WHERE …)` ;
  - lancée depuis un déclencheur, cette lecture **pose un verrou partagé** sur la ligne de la vente ;
  - elle entre en conflit avec le battement de la vente en saisie (`SELECT … FOR UPDATE` sur la même ligne) et avec la
    numérotation (`reference`) ;
  - pour une vente du mois en cours, la procédure n'écrit **rien** : elle ne marque que les mois passés. Elle verrouille
    donc pour rien sur presque toutes les ventes.
- **Mesures** :
  - 40 interblocages le 30/11, **tous** dans `marquer_mois_vente`. 24 impliquent SERVEUR, 12 CAISSE2 et 4 CAISSE3 ;
  - par heure : 8 h : 5, 12 h : 9, puis 2 à 5 par heure jusqu'à 19 h ;
  - **clôture de vente en échec sur SERVEUR le 30/11 à 08:47:41** (`SalesServiceImpl` « Erreur à la clôture de la
    vente », interblocage avec CAISSE2 sur la numérotation) ;
  - battements annulés à 08:03, 08:12 et 08:45 (`VenteSaisieService`, `LockAcquisitionException`).
- **Proposé (option A, non fait)** :
  - ne plus faire de lecture verrouillante dans le déclencheur ;
  - par exemple, ne rien faire pour une ligne de vente du mois en cours, en tirant la date d'une valeur déjà disponible
    sans relire `t_preenregistrement` ;
  - ou déplacer le marquage hors de la transaction de vente.
  
  Test attendu : ajouts de lignes et battements concurrents sur une même vente, sans interblocage, et la balance des mois
  passés toujours juste.
- **Dépannage possible (option B, non fait)** : retirer à la main les déclencheurs sur les lignes de vente et
  `mvttransaction`. La balance et le CA par emplacement ne verraient alors plus les corrections faites sur les mois
  passés, en attendant A.
- **Nuit du 01/12, de 00:10 à 00:13** : 4 battements de vente venus de SERVEURHP (127.0.0.1) ont attendu 50 s
  (`innodb_lock_wait_timeout`). Cela coïncide avec le nettoyage du journal des ventes en saisie au changement de jour
  (`518a56679`, verrou d'écriture). À vérifier si l'officine fait des gardes de nuit.

## 4. Lenteurs signalées par la caissière de SERVEUR (30/11, de 07:30 à 08:45)

Ce créneau est avant le blocage MariaDB de SERVEUR (09:09). Ce que montrent les pièces :

- **Aucune requête SQL de vente de plus de 2 s** sur ce créneau (journal des requêtes lentes).
- **Aucune requête de plus de 5 s** sur SERVEUR avant 09:49 (module de support).
- Ce qu'on y voit :
  - les interblocages V7.6.48 de 08:03, 08:12 et 08:45 ;
  - la clôture en échec de 08:47:41 ;
  - la sauvegarde horaire de 08:05 à 08:07 (voir 5).

La lenteur ressentie est donc de 1 à 5 s par action, sous les seuils de mesure.

Facteurs propres à ce poste :

- **La base est désormais à distance** : chaque requête traverse le réseau, ce qui allonge aussi la durée des verrous.
  C'est un aggravant de 3, pas la cause.
- **Il sert de relais** à tous les postes de consultation et au mobile, et partage ses fils et ses connexions avec les
  états lourds (tableau de bord, statistiques).
- **Pics de ping** jusqu'à 315 ms, dont une douzaine à la seconde :32 : une tâche périodique sur cette machine. Aucune
  autre caisse ne dépasse 41 ms.
- Clôtures du 30/11 : SERVEUR 164 en 1 402 ms en moyenne, CAISSE2 133 en 1 799 ms.

Proposé (exploitation, non fait) :

1. **Faire de SERVEURHP le relais** des postes de consultation et du mobile (`http://serveurhp:8080`), en essayant
   d'abord avec un seul poste.
   - **Attention à l'impression** : `ChoixImprimante` imprime les tickets sur l'imprimante par défaut de la machine qui
     fait tourner Payara.
   - Aujourd'hui, les tickets demandés depuis les postes de consultation sortent sur l'imprimante de SERVEUR. Il faut
     savoir où ils doivent sortir après le changement.
2. **Mesurer une demi-journée avec des seuils abaissés** :
   - `SET GLOBAL long_query_time = 0.5;` sur SERVEURHP ;
   - `SUPPORT_SLOW_MS` à 2000.
3. **Sur SERVEUR** : vérifier `LinkSpeed` (1 Gbps attendu) et trouver la tâche de :32.

## 5. Sauvegardes de SERVEURHP

- Une **sauvegarde complète tournait toutes les heures à :05**, jour et nuit : 29 passages, d'environ 1 min 30 chacun.
  Elle partait de SERVEURHP lui-même (`::1`), avec la signature de `mariadb-dump`.
- Elle ne bloquait pas les écritures : aucune écriture lente à :05. Mais elle chargeait le serveur pendant l'ouverture.
- Ce n'est pas le planning de `5-planifier.ps1` (complète à 06:30 et 21:30, copie du journal binaire toutes les heures).
- `log-bin` est absent du `my.ini` : la copie horaire du journal binaire (`4-copier-journal.ps1`) ne peut pas
  fonctionner.
- **L'utilisateur a désactivé cette tâche le 01/12.** Il faut vérifier aujourd'hui qu'une sauvegarde de nuit existe.
  Sinon, réactiver la tâche à 06:30 et 21:30 au lieu de toutes les heures. Dernière sauvegarde vue : 01/12 08:05.

## 6. MariaDB de SERVEURHP : réglages et jeu de caractères

**`my.ini` corrigé** : `scripts/mariadb/my-serveurhp.ini`, relu sans erreur par MariaDB.

- Réglages du Centre de support repris.
- `max_connect_errors=1000000` (protection contre J30-1).
- `innodb_log_file_size=2048M`, déjà actif depuis 21:58.
- `innodb_log_buffer_size=64M` au lieu de 2048M.
- Repris de l'ancien serveur : `max_allowed_packet=1024M` et `lock_wait_timeout=5000`.
- `skip-name-resolve` laissé en commentaire, en attendant la vérification des comptes déclarés par nom de poste.
- À appliquer sans redémarrage : `SET GLOBAL max_connect_errors = 1000000; FLUSH HOSTS;`. Le reste au prochain
  redémarrage, hors ouverture.

**À ne pas reprendre de l'ancien `my.ini`** :

- `innodb-page-size=32768` : la base actuelle est en 16384, et cette ligne empêcherait le démarrage.
- `character-set-server=utf8`.

Le journal de transactions InnoDB n'est pas en cause : 366 Mo écrits en une journée, aucun avertissement de point de
contrôle.

**Jeu de caractères** :

- Tables : 370 en `utf8mb3`, 39 en `utf8mb4`, 2 en `latin1`. Ce mélange est voulu par les migrations (37 migrations
  créent leurs tables en `utf8mb4`, et `V6.9.7` les ventes ratées en `latin1`). La restauration l'a conservé.
- La **base** est en `utf8mb4_general_ci`, créée à la main avant la restauration. L'ancienne était en `utf8`.
- Conséquence : les migrations sans jeu précisé (21 dans l'historique, dont `V7.6.48`) créeront leurs tables en
  `utf8mb4`.
- Recommandé : `ALTER DATABASE laborex_v1_db CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci;`.
  - Ne change que le jeu des tables créées ensuite. Essayé en local.
  - À faire après deux lectures (migrations jouées depuis le 30/11, et jeu des procédures et déclencheurs), dont le
    résultat est attendu.
- Le serveur garde `utf8mb4`.

**Autres points** :

- Payara se connecte à MariaDB avec le compte `root`.
- MariaDB 10.8 n'est plus suivie : prévoir 10.6 ou 10.11.
- Le journal `.err` faisait 70 Mo en une journée à cause du relevé.

## 7. Autres anomalies de code du 30/11 (non corrigées)

| # | Défaut | Où | Occurrences |
|---|---|---|---|
| J30-3 | Diagnostics trompeurs : « connexions saturées » au lieu de « No password credential found » (reconfiguration du pool) ; « arrêt forcé » au lieu d'un arrêt de Windows (événement 1074) ; POOL_ATTENTE conseille d'agrandir le pool alors qu'il est vide | `SupportWatchdog`, `SupportPoolMonitor.evaluerAttente` | — |
| J30-4 | `json is undefined` quand la requête expire : `Ext.decode(undefined)` rend `undefined`, la suite n'est pas appelée et le choix du mode de règlement reste sans effet | `VenteEnDepotCtr.js:116` et `:150`, `VenteCtr.js:106` | 17 |
| J30-5 | NPE dans `getAccount`, parce que `getTRoleUser` avale l'exception du pool et rend `null` | `UserServiceImpl.java:356-357` | 8 |
| J30-6 | `TransactionRolledbackLocalException` sur `horloge/etat` (conséquence de J30-1) | `HorlogeService.etat:130` | 3 |
| J30-7 | Pointage des bons en mode groupe : 400 « Bon, organisme ou période manquant », puis `getRowStyleTableEl` | `PointageBons.js:250`, `:537` et `:555` | 9 |
| J30-8 | `me.down(...)` null dans le `success` après fermeture de la fenêtre (ligne ajoutée par J26-1) | `UpdateVenteClientTpForm.js:1354` | 1 |

## 8. État des actions

**Fait par l'utilisateur** :

- relevé réseau arrêté ;
- MariaDB redémarré le 30/11 à 21:58 (journal InnoDB passé à 2 Go, postes débloqués) ;
- sauvegarde horaire désactivée le 01/12.

**À faire en exploitation** :

1. `SET GLOBAL max_connect_errors = 1000000;`, puis le `my.ini` au prochain redémarrage.
2. Vérifier qu'une sauvegarde de nuit existe.
3. Faire les deux lectures, puis `ALTER DATABASE … utf8mb3`.
4. Passer `1-configurer-payara.ps1 -PoolSeulement` sur CAISSE5.
5. Renseigner `SUPPORT_EMAIL`.
6. Récupérer l'archive et le relevé réseau de CAISSE4.
7. Sur SERVEUR : `LinkSpeed` et la tâche de :32.
8. Essayer SERVEURHP comme relais avec un poste de consultation.
9. Abaisser les seuils une demi-journée.

**À décider ou coder (session PRESTIGE V3)** :

1. V7.6.48 (option A, ou B en dépannage) : priorité haute, des clôtures échouent.
2. Le conseil « reprise du pool » (J30-2).
3. Intégrer le patch TEST_RESEAU.
4. J30-3, J30-4, J30-5 et J30-8.
5. Les verrous du nettoyage de minuit (`518a56679`).
6. Mettre à jour `HISTORIQUE.md` avec J30-1 à J30-12. Les lignes proposées sont à la fin du rapport détaillé.

## 9. Fichiers (branche `claude/new-session-x0r5ya`)

- `docs/analyses/journaux-support/2026-11-30_capitale.md` : le rapport détaillé, poste par poste.
- `scripts/correctifs/test-reseau/` : le patch, la notice `TEST_RESEAU.md` et `surveiller-reseau.ps1`.
- `scripts/mariadb/my-serveurhp.ini`.
- `scripts/sql/diagnostic/serveurhp_connexions.sql` : requêtes de diagnostic, en lecture seule.
