# Appaul, du 30/11 au 05/12/2026 : analyse des journaux du support et de MariaDB

Analyse faite le 05/12/2026, à partir du dossier `appaul_support` :

- `journal_support_20261205.xls` (généré le 05/12 à 00:52) ;
- les événements du support (`prestige/support/logs/2026/11` et `/12`, 37 fichiers `event-*.log`) ;
- `prestige/support/watchdog` et `prestige/support/reglages-payara` ;
- `SERVEUR.err` (32 Mo, 217 190 lignes), extrait hors du projet dans `D:\projet\p3\appaul-0512`. C'est le **journal
  d'erreurs de MariaDB 10.6.22** du poste SERVEUR, du 25/08 au 04/12 19:14. Ce n'est pas un journal de Payara.

Pièces non ouvertes :

- `prestige/config` (mots de passe) ;
- les 7 PDF de valorisation (27/11 au 03/12) : aucune anomalie de stock ne l'exige.

Aucune base n'a été lue ni modifiée. Les noms des employés, des clients et des patients ne sont pas repris : on désigne
chacun par son poste ou son rôle. Les numéros de téléphone masqués des refus SMS ne sont pas recopiés.

Le code cité est celui de `D:\projet\p3\prestige-plan05122026-pb`, à jour de `origin/integration/recette-2026-10-29`
(`eea223f9b`, 05/12 03:20). Le code installé est celui du WAR `4afc885b4` (voir § 1).

Statut :

- « constaté » : visible dans les journaux ;
- « cause lue dans le code » : le chemin est établi par la pile d'appel et le code ;
- « suspecté » : cohérent avec les pièces, mais ni reproduit ni prouvé.

Postes et adresses (d'après le journal du support et MariaDB) :

| Poste | Adresse | Rôle |
|---|---|---|
| SERVEUR | — | MariaDB et Payara `domain1` (5 Go de mémoire Java au plus) |
| CAISSE11 | 192.168.1.78 | caisse, son propre Payara |
| CAISSE33 | 192.168.1.79 | caisse, son propre Payara |
| CAISSE55 | navigateur local (127.0.0.1) | caisse, son propre Payara |
| CAISSE22, CAISSE44 | — | caisses |
| poste du pharmacien | 192.168.1.150 | navigateur, sur le Payara du SERVEUR |
| poste de la facturation | 192.168.1.89 | navigateur, sur le Payara du SERVEUR |

## 1. Bilan du journal du support

- **80 lignes**, 1 594 occurrences en tout. Mais les 7 contrôles de nuit comptent leurs **cas**, pas des occurrences :
  1 365 des 1 594.
- **Période** : du 30/11 à 02:01 (purge) et 04:15 (premier contrôle de nuit) au 05/12 à 00:49.
- **Purge manuelle** le 30/11 à 02:01, par le compte support : 129 événements supprimés, tous niveaux, y compris ceux
  liés à un ticket. Rien d'antérieur au 30/11 ne figure donc dans le fichier xls.
- **Niveaux** : 3 FATAL (blocages), 13 ERROR, 59 WARN, 5 INFO.

**Version installée : « 2026-11-21 06:14 UTC », c'est le WAR `4afc885b4`, sur toutes les lignes.** C'est la même
version qu'au journal du 29/11 (`docs/analyses/journaux-support/2026-11-29_appaul.md`). Le témoin du surveillant le
confirme. `heartbeat-domain1.flag` n'a pas de ligne `version=` : il est donc antérieur à `959a3166a` (N6, 22/11).

Conséquence : **aucune correction faite depuis le 21/11 au matin n'est installée chez appaul.** C'est le cas de N1,
N3, de la balance sur 3 ans, de J30-5, de A29-1 à A29-3 et de J28-3. Le paquet prévu le 21/11 au soir (`2f609bc4a`)
et le message du 01/12 (`MESSAGE_PHARMACIE_APPAUL_2026-12-01.md`, date encore à remplir) n'ont pas été suivis d'une
installation.

### 1.1 Les familles

| Famille | Lignes | Graves | Traité au § |
|---|---|---|---|
| Arrêts (surveillant) | 1 | 0 | 2.1 |
| Configuration de la supervision | 5 | 0 | 2.2 |
| Surveillant : mémoire, clôtures lentes, SQL long | 9 | 0 | 2.3 |
| Blocages (`event-BLOCAGE`) | 7 | 3 FATAL | 2.4 |
| Requêtes lentes (> 5 s) | 34 | 0 | 2.5 |
| Erreurs à l'écran (`FRONTEND`) | 9 | 7 ERROR | 2.6 |
| Erreurs Java (VENTE, USER, PREFERENCES, BILLETAGE) | 5 | 5 ERROR | 2.6 |
| Contrôles de nuit (cohérence) | 7 | 0 | 2.7 |
| SMS Orange | 2 | 0 | 2.8 |
| Purge du journal | 1 | 0 | ci-dessus |
| **Total** | **80** | | |

### 1.2 Les 80 lignes

« Occ. » : le nombre d'occurrences de la ligne (pour un contrôle de nuit : le nombre de cas). « Quand » : première →
dernière apparition. « Poste » : celui du journal ; « SERVEUR » quand l'événement vient du serveur sans poste nommé.

| # | Quand | Occ. | Poste | Événement | Cause | État |
|---|---|---|---|---|---|---|
| 1 | 02/12 22:42 → 05/12 00:49 | 3 | compte support | Lent : `tableau-bord/bfr` (11,1 s) | Essais du compte support, hors ouverture | constaté, sans suite |
| 2 | 01/12 09:38 → 04/12 21:20 | 44 | — | SMS à un client refusé par Orange (`POL0001`) | Contrat Orange expiré | mis de côté (contrat) |
| 3 | 30/11 14:35 → 04/12 19:13 | 48 | — | SMS d'administration refusé (`POL0001`) | Même cause | mis de côté (contrat) |
| 4 | 30/11 10:07 → 04/12 18:53 | 6 | CAISSE55 | Lent : `app-params/value/KEY_PRIX_REF_CAISSE` | Lecture d'un paramètre : lente seulement quand la base est chargée (§ 2.5) | suspecté |
| 5 | 01/12 17:58 → 04/12 13:41 | 2 | CAISSE55 | HTTP 500 sur `vente/update/item/vno` | Ligne retirée puis modifiée au même clic (#6, #63) | corrigé (N1), **non installé** |
| 6 | 04/12 13:41 | 2 | CAISSE55 | `StaleObjectStateException` sur une ligne de vente | N1 : `SalesRessource.updateItemVente` | corrigé (N1), **non installé** |
| 7 | 01/12 06:17 → 04/12 11:57 | 2 | SERVEUR | Fin de blocage : PDF de l'analyse de la balance, 55 s | Balance sur 3 ans (§ 2.4) | corrigé sur integration, **non installé** |
| 8 | 30/11 12:23 → 04/12 11:57 | 7 | SERVEUR (titulaire) | Lent : `balancesalecash/analyse/pdf` (37,8 s) | Même cause | idem |
| 9 | 01/12 06:16 → 04/12 11:57 | 2 | SERVEUR | **FATAL** blocage : PDF de la balance, 35 s | Même cause | idem |
| 10 | 30/11 12:22 → 04/12 11:53 | 7 | SERVEUR (titulaire) | Lent : `balancesalecash/analyse` (37,3 s) | Même cause | idem |
| 11 | 30/11 15:44 → 04/12 11:52 | 3 | caisse | Lent : `vente/cloturer/assurance` | Pendant la balance (§ 2.5) | suspecté |
| 12 | 04/12 11:52 | 1 | CAISSE44 | Clôture de vente anormalement longue | Pendant le PDF de la balance (11:52–11:57) | suspecté |
| 13 | 04/12 11:52 | 1 | pharmacien | Lent : `produit-search/fiche` (5,2 s) | Pendant la balance | suspecté |
| 14 | 04/12 11:09 | 1 | CAISSE11 | `UnknownHostException : serveur` sur `preferences/menu-navigation` | Le nom « serveur » ne se résout plus : pas de connexion à la base (§ 2.6) | constaté, action sur place |
| 15 | 04/12 11:09 | 1 | CAISSE11 | HTTP 500 sur `preferences/menu-navigation` | Même cause | constaté |
| 16 | 04/12 11:09 | 1 | CAISSE11 | HTTP 500 sur `user/account` | Même cause, puis NPE (#17) | corrigé (J30-5), **non installé** |
| 17 | 04/12 11:09 | 2 | CAISSE11 | `NullPointerException` dans `UserServiceImpl.getAccount:350` | Base injoignable, profil non lu | corrigé (J30-5), **non installé** |
| 18 | 30/11 07:24 → 04/12 07:38 | 25 | — | Lent : `app/info` (page de connexion) | Démarrage du matin (§ 2.4, § 2.5) | constaté, cause suspectée |
| 19 | 30/11 07:07 → 04/12 07:35 | 10 | CAISSE55 | Supervision : 1 anomalie sur 14 (NOTIFICATION) | `SUPPORT_EMAIL` vide | réglage sur place |
| 20 | 30/11 07:24 → 04/12 07:29 | 23 | — | Lent : `user/auth` (connexion) | Démarrage du matin | constaté, cause suspectée |
| 21 | 30/11 07:24 → 04/12 07:29 | 17 | — | Lent : `pointage-affichage` | Démarrage du matin | idem |
| 22 | 30/11 07:24 → 04/12 07:29 | 6 | — | Lent : `officine` | Démarrage du matin | idem |
| 23 | 30/11 07:08 → 04/12 07:12 | 6 | CAISSE11 | Supervision : 2 anomalies (NOTIFICATION, CONFIG_POSTE) | `SUPPORT_EMAIL` vide ; fichier `dicisms.properties` (§ 2.2) | réglage sur place |
| 24 | 30/11 07:13 → 04/12 07:12 | 5 | CAISSE22 | Supervision : 2 anomalies (NOTIFICATION, POOL) | Pool non réglé | réglage sur place |
| 25 | 30/11 07:09 → 04/12 07:11 | 5 | CAISSE33 | Supervision : 2 anomalies (NOTIFICATION, POOL) | Pool non réglé | réglage sur place |
| 26 | 30/11 07:08 → 04/12 07:11 | 5 | CAISSE44 | Supervision : 1 anomalie (NOTIFICATION) | `SUPPORT_EMAIL` vide | réglage sur place |
| 27 | 30/11 → 04/12 04:15 | 500 | — | Nuit : lignes d'inventaire comptées sans ligne de stock | Ancien inventaire, 0 nouveau (§ 2.7) | ancien, stable |
| 28 | 30/11 → 04/12 04:15 | 104 | — | Nuit : factures sans ligne de détail | 2020 à 10/2026, 0 nouvelle | ancien, stable |
| 29 | 30/11 → 04/12 04:15 | 39 | — | Nuit : suggestions sans ligne | En attente, 0 nouvelle | ancien, stable |
| 30 | 30/11 → 04/12 04:15 | 500 | — | Nuit : commandes sans ligne | Plafond de l'échantillon, 0 nouvelle | ancien, stable |
| 31 | 30/11 → 04/12 04:15 | 1 | — | Nuit : lot périmé (2020) avec 1 unité en stock | 0 nouveau | ancien, stable |
| 32 | 30/11 → 04/12 04:15 | 120 | — | Nuit : dossiers de règlement (bordereaux clos) sans détail | 0 nouveau | ancien, stable |
| 33 | 30/11 → 04/12 04:15 | 1 | — | Nuit : un inventaire « frais généraux » clos sans ligne | 0 nouveau | ancien, stable |
| 34 | 30/11 10:56 → 03/12 18:51 | 10 | CAISSE55 | Lent : `app-params/value/KEY_LIGNE_COMPTANT_VO` | Comme #4 | suspecté |
| 35 | 03/12 18:50 | 1 | CAISSE11 | HTTP 500 sur `ventes-ratees/compteur-jour` | Aucune erreur Java au journal (§ 2.6) | suspecté (base injoignable) |
| 36 | 01/12 19:13 → 03/12 18:50 | 2 | CAISSE11 | Lent : `POST anomalies` | Même minute que #35 | suspecté |
| 37 | 03/12 17:55 → 18:00 | 2 | SERVEUR | Surveillant : SQL en cours depuis 11 s | La requête par jour de la balance (§ 2.3) | constaté |
| 38 | 30/11 12:22 → 03/12 18:00 | 2 | caisse | Lent : `vente/add/vno` | Pendant la balance | suspecté |
| 39 | 30/11 12:22 → 03/12 17:59 | 4 | SERVEUR | Fin de blocage : analyse de la balance, 42 s | Balance sur 3 ans | corrigé sur integration, **non installé** |
| 40 | 02/12 10:14 → 03/12 17:59 | 5 | CAISSE55 | Lent : `fichearticle/comparaison` (10,3 s, recherche « m ») | Comparaison du stock : LE5 (`d87809888`, 22/11) | corrigé sur integration, **non installé** |
| 41 | 30/11 12:22 → 03/12 17:59 | 5 | SERVEUR | **FATAL** blocage : analyse de la balance, 22 s | Balance sur 3 ans | idem #39 |
| 42 | 30/11 12:21 → 03/12 17:59 | 3 | caisse | Lent : `vente/cloturer/vno` | Pendant la balance | suspecté |
| 43 | 03/12 17:59 | 1 | compte support | Lent : `app-params/value/KEY_NOTIFICATION_REFRESH_SECONDS` (6,7 s) | Pendant la balance | suspecté |
| 44 | 01/12 06:19 → 03/12 17:55 | 3 | SERVEUR (titulaire) | Lent : `tableau-board/tableau` (19,3 s, 01/01 → 01/12, par mois) | Tableau de bord sur 11 mois | constaté, non corrigé |
| 45 | 03/12 17:51 | 1 | CAISSE11 | Clôture de vente anormalement longue | Pendant la balance (17:50–17:51) | suspecté |
| 46 | 03/12 17:51 | 1 | SERVEUR | Fin de blocage : analyse de la balance, 1 min 00 | Balance sur 3 ans | idem #39 |
| 47 | 03/12 17:50 → 17:51 | 3 | CAISSE55 | Lent : `modereglement/clients-mobile-money` | Pendant la balance | suspecté |
| 48 | 03/12 17:50 | 1 | CAISSE33 | Clôture de vente anormalement longue | Pendant la balance | suspecté |
| 49 | 01/12 19:04 → 03/12 14:27 | 2 | CAISSE55 | Lent : `ventestats/preventes` | — | constaté, isolé |
| 50 | 03/12 14:25 | 1 | SERVEUR | Mémoire Java à 92 % (4 728 / 5 120 Mo) | § 2.3 | constaté, à suivre |
| 51 | 03/12 09:07 | 1 | pharmacien | HTTP 500 sur `billetage/cloture-data` | NPE (#52) | **non corrigé** |
| 52 | 03/12 09:07 | 2 | pharmacien | `NullPointerException` dans `BilletageServiceImpl.getUserCaisseData:173` | Solde de la caisse de l'utilisateur vide (§ 2.6) | cause lue dans le code, **non corrigé** |
| 53 | 03/12 07:30 | 1 | une caisse | Fin de blocage : `app/info`, 41 s | Démarrage du matin (§ 2.4) | constaté |
| 54 | 03/12 07:29 | 1 | une caisse | **FATAL** blocage : `app/info`, 20 s, avec 5 connexions en attente | Même cause | constaté, cause suspectée |
| 55 | 03/12 07:29 | 1 | — | Lent : `officine/principal` | Même minute que #54 | constaté |
| 56 | 02/12 16:15 | 1 | pharmacien | HTTP 400 sur `suggestion/item/update-qte-cmde` : « un nombre entier est attendu » | Contrôle de saisie | normal |
| 57 | 02/12 14:53 | 1 | pharmacien | Lent : `ventestats/suggerer` (7,2 s, 3 jours) | — | constaté, isolé |
| 58 | 01/12 13:30 → 02/12 11:42 | 2 | CAISSE55 | Lent : `app-params/value/KEY_PRIX_REF_BASE_PAR_TP` | Comme #4 | suspecté |
| 59 | 02/12 09:15 → 11:00 | 2 | SERVEUR | Mémoire Java à 85 % (4 388 Mo) | § 2.3 | constaté, à suivre |
| 60 | 30/11 16:55 → 02/12 07:41 | 7 | pharmacien (mobile) | Lent : `GET info?search=…` (13,2 s) | Analyse Article de Prestige Pharmacien | constaté, à mesurer |
| 61 | 01/12 19:13 | 1 | CAISSE33 | HTTP 500 sur `billetage/cloture` | Aucune erreur Java au journal (§ 2.6) | suspecté (base injoignable) |
| 62 | 01/12 19:04 | 1 | caisse | Lent : `common/natures` | Heure de fermeture | constaté, isolé |
| 63 | 01/12 17:58 | 2 | CAISSE55 | `StaleObjectStateException` sur une ligne de vente | N1, fil d'Ariane identique au défaut du 21/11 | corrigé (N1), **non installé** |
| 64 | 30/11 21:18 → 01/12 13:01 | 3 | facturation | Lent : `facture-tiers-payant/transaction` (9,1 s) | — | constaté, à mesurer |
| 65 | 01/12 10:26 | 1 | pharmacien | Lent : `commande/validerbl` (10,0 s) | Entrée en stock d'un BL (§ 2.5) | en partie amélioré sur integration |
| 66 | 01/12 09:35 → 10:23 | 2 | pharmacien | Lent : `commande/creerbl` (5,5 s) | — | constaté |
| 67 | 01/12 10:20 | 1 | pharmacien | Lent : `commande/validerbl` (9,2 s) | Comme #65 | idem |
| 68 | 01/12 10:14 | 1 | pharmacien | Lent : `commande/validerbl` (5,3 s) | Comme #65 | idem |
| 69 | 01/12 09:38 | 1 | pharmacien | Lent : `commande/validerbl` (9,9 s) | Comme #65 | idem |
| 70 | 01/12 08:10 | 1 | SERVEUR | Mémoire Java à 90 % (4 645 Mo) | § 2.3 | constaté, à suivre |
| 71 | 30/11 19:00 | 1 | facturation | `Ext.getCmp(...) is undefined` dans `detailProduct.js:230` (factures subrogatoires) | N3 : `Me` global réécrit par la fenêtre de détail | corrigé (N3, `bde7896ef`), **non installé** |
| 72 | 30/11 12:22 → 18:54 | 2 | CAISSE55 | Lent : `vente/update/item/vno` | Pendant la balance (12:22) | suspecté |
| 73 | 30/11 17:30 → 18:48 | 2 | SERVEUR (titulaire) | Lent : `tableau-bord/top-marges` (5,7 s) | — | constaté, faible |
| 74 | 30/11 15:44 | 1 | CAISSE11 | Clôture de vente anormalement longue | — | constaté |
| 75 | 30/11 14:30 | 1 | pharmacien | `removeCls`, `b is null` dans `ext-all.js` (relâchement de la souris) | A29-5 : bouton détruit entre l'appui et le relâchement | suspecté, sans effet |
| 76 | 30/11 12:21 | 1 | caisse | Lent : `vente/net/assurance` | Pendant la balance | suspecté |
| 77 | 30/11 12:21 | 1 | CAISSE55 | Clôture de vente anormalement longue | Pendant la balance (12:21–12:23) | suspecté |
| 78 | 30/11 09:25 → 11:01 | 3 | CAISSE55 | Lent : `app-params/value/KEY_PRISE_EN_CHARGE_TOTALE` | Comme #4 | suspecté |
| 79 | 30/11 07:13 | 1 | CAISSE22 | Arrêt brutal, « coupure de courant ou arrêt brutal », ~2 537 min | Arrêt du samedi midi, reprise le lundi (§ 2.1) | constaté |
| 80 | 30/11 02:01 | 1 | compte support | Purge manuelle : 129 événements | Maintenance | constaté |

## 2. Les familles

### 2.1 Arrêts

**#79, CAISSE22** (constaté)
- Le surveillant classe l'arrêt « coupure de courant ou arrêt brutal de la machine »
  (`rest/service/impl/serveur/CauseArret.java`, code `COUPURE_COURANT`). Il a donc vu l'événement Windows 41
  Kernel-Power : la machine s'est éteinte sans arrêt propre.
- Indisponibilité d'environ 2 537 min, soit environ 42 h : du samedi 28/11 vers 12:56 au lundi 30/11 à 07:13.
- MariaDB voit tous les postes couper leurs connexions entre 12:54 et 12:59 le 28/11 (192.168.1.41, .77, .79, .80 et
  .106). C'est la fermeture du samedi midi.
- Lecture : fermeture de fin de semaine, machine coupée au bouton ou à la prise. Ce n'est pas une panne de Prestige.
- **Action sur place** : éteindre Windows normalement le samedi. Le surveillant classe alors l'arrêt « extinction
  normale », en INFO.

**MariaDB** (constaté)
- Pas de redémarrage depuis le 12/11 à 04:34. Le fichier `SERVEUR.pid` date du même moment.
- Les 21 reprises après arrêt brutal (crash recovery) du journal datent du 08/09 au 13/10 (§ 3).

### 2.2 Configuration de la supervision (#19, #23 à #26)

Les anomalies sont relevées à chaque démarrage par `src/main/java/job/SupportPreflight.java`. Le journal ne donne que
leurs codes, dans l'adresse de la ligne (`serveur:preflight-<poste>-<codes>`). Le texte vient du code.

| Poste | NOTIFICATION | POOL | CONFIG_POSTE |
|---|---|---|---|
| CAISSE11 | oui | — | **oui** |
| CAISSE22 | oui | **oui** | — |
| CAISSE33 | oui | **oui** | — |
| CAISSE44 | oui | — | — |
| CAISSE55 | oui | — | — |
| SERVEUR | aucune ligne au journal | | |

**NOTIFICATION** (`verifierNotification`, l. 344)
- Message : « notification activée mais `SUPPORT_EMAIL` est vide : aucun incident critique ne sera signalé ».
- C'est le même constat qu'à capitale et à providence le 04/12.
- **Action (paramètre)** : remplir `SUPPORT_EMAIL`, ou mettre `SUPPORT_NOTIFY_ENABLED` à 0.
- **Une seule fois, pas poste par poste** : `SUPPORT_EMAIL` est une ligne de `t_parameters`, dans la base commune du
  serveur. Chaque caisse fait sa propre vérification au démarrage et relit la même ligne : c'est pourquoi l'anomalie
  apparaît sur chaque poste. Une saisie dans l'écran des paramètres suffit pour tous.

**POOL** (`evaluerPool`, l. 531), sur CAISSE22 et CAISSE33
- Le pool `laborex_pool` n'a pas ses délais de connexion et de lecture, ni le maintien de connexion.
- C'est R3, relevé dès le 18/11. Le réglage n'a toujours pas été passé sur ces deux caisses le 04/12 à 07:11.
- Le 21/11, l'anomalie POOL touchait aussi SERVEUR, CAISSE11, CAISSE44 et SERVEURLENOVO. CAISSE11 et CAISSE44 ne l'ont
  plus : le réglage y a été passé entre le 21/11 et le 30/11 (constaté). Le SERVEUR n'a aucune ligne de supervision dans
  ce journal.
- **Action sur place**, sur CAISSE22 puis CAISSE33, PowerShell en administrateur, dossier `outils\officine` :
  `.\1-configurer-payara.ps1 -PoolSeulement`, puis redémarrage du domaine, hors ouverture.

**CONFIG_POSTE** (`evaluerConfigurationPoste`, l. 563), sur CAISSE11
- Deux causes possibles d'après le code :
  - le poste se dit « server » alors que la base est sur une autre machine ;
  - ou deux fichiers `dicisms.properties` ne donnent pas le même mode.
- Le détail exact se lit dans l'onglet « Auto-diagnostic » de CAISSE11.
- Même poste que l'erreur « `UnknownHostException : serveur` » du 04/12 (§ 2.6).
- **Action sur place** : relever le détail, puis corriger le fichier.

**`reglages-payara/domain1`** : le dossier est vide.
- `SupportServeurRessource.dossierPayara` (l. 542) le crée à la première consultation de l'onglet Réglages du
  SERVEUR.
- Il ne contient ni script ni journal : aucun réglage de Payara n'a été lancé depuis l'écran sur le SERVEUR (suspecté).

### 2.3 Surveillant : mémoire, clôtures lentes, SQL long

**Mémoire Java du SERVEUR** (#50, #59, #70 ; constaté)
- 90 % le 01/12 à 08:10, 85 % le 02/12 de 09:15 à 11:00, et 92 % le 03/12 à 14:25, sur 5 120 Mo.
- Témoin du 05/12 à 00:54 : 677 Mo utilisés, 46 Go libres sur le disque, aucune requête en cours.
- La mémoire retombe la nuit : pas de fuite visible. Le relevé du surveillant compte aussi les objets qui attendent le
  ramasse-miettes.
- Il n'y a pas de `gc.log` dans le dossier : on ne peut pas trancher.
- Suspecté : les pics suivent les gros calculs du jour (balance sur 3 ans, tableau de bord sur 11 mois).
- **À relever sur place** : la mémoire de la machine SERVEUR. MariaDB y réserve 12,25 Go de cache et un tampon de
  journal de 2 Go (§ 3). Payara peut prendre 5 Go de plus. Si la machine a 16 Go, elle utilise la mémoire virtuelle.

**Clôtures lentes** (#12, #45, #48, #74, #77 ; constaté)
- 5 jours, 5 postes : CAISSE55 le 30/11 à 12:21, CAISSE11 le 30/11 à 15:44, CAISSE33 et CAISSE11 le 03/12 à 17:50 et
  17:51, CAISSE44 le 04/12 à 11:52.
- **Quatre sur cinq tombent pendant une balance sur 3 ans** (§ 2.4). C'est aussi le cas des requêtes lentes de vente
  du § 2.5.
- Le compteur vient de `src/main/java/job/SupportClotureMonitor.java` (seuil 5 s).

**SQL de 11 s** (#37, 03/12 17:55 ; constaté)
- C'est `TABLEAU_BOARD_SQL`, en version par jour (`BalanceServiceImpl.java`, l. 118), lancé par l'analyse de la
  balance de 17:50.
- Le surveillant montre que la connexion à MariaDB se fait sous le compte **`root`** (voir § 3).

### 2.4 Blocages (`event-BLOCAGE` ; #7, #9, #39, #41, #46, #53, #54)

**A. Analyse de la balance vente / caisse sur 3 ans** (constaté ; cause lue dans le code)

| Début | Requête | Durée | Pendant ce temps |
|---|---|---|---|
| 30/11 12:21 | `analyse` (`typePeriode=TROIS_ANS`) puis `analyse/pdf` | 37 s, puis 38 s | clôture lente CAISSE55, 5 requêtes de vente lentes |
| 01/12 06:16 | `analyse/pdf` | 55 s | avant l'ouverture |
| 03/12 17:50 | `analyse` | 1 min 00 | clôtures lentes CAISSE33 et CAISSE11, SQL de 11 s |
| 03/12 17:59 | `analyse` | 42 s | `cloturer/vno`, `add/vno`, paramètres lents |
| 04/12 11:53 | `analyse` puis `analyse/pdf` | 55 s | clôture lente CAISSE44, `cloturer/assurance` lent |

Le chemin, vu dans les photographies des fils :
- le fil HTTP attend dans `BalanceVenteRessource.obtenir` (l. 324 du code installé), appelé par `analyseBalance`
  (l. 214) ;
- pour le PDF, `imprimerAnalyseBalance` (l. 350) rappelle `analyseBalance` : le PDF **refait tout le calcul** ;
- pendant ce temps, **4 fils EJB** (`__ejb-thread-pool1, 3, 8, 10`) lisent la base en même temps, chacun dans
  `BalanceServiceImpl.fetchPreenregistrements` (l. 579) ou `fetchByModeReglements` (l. 1560), via
  `getBalanceVenteCaisseDataViewAsync` (l. 404) ;
- une analyse sur 3 ans lance donc plusieurs grosses requêtes à la fois. La base ralentit, et avec elle les clôtures
  des caisses (constaté par les heures ; le lien de cause est suspecté).

Ce qui est corrigé :
- c'est la signature « balance bloquée » du journal du 29/11 ;
- elle est **corrigée sur integration** par `0c9c3dc70` (balance sur 3 ans : 26–38 s → 5–13 s chez appaul) et
  `95cda6434` (mois passés repris tant qu'ils n'ont pas changé, `V7.6.48`) ;
- l'appel au PDF reste un nouveau calcul (`BalanceVenteRessource.java`, l. 463 sur integration), mais les mois passés
  y sont repris ;
- **non installé**.

**B. Page de connexion au démarrage d'une caisse, 03/12 07:29** (#53, #54 ; constaté ; cause suspectée)
- La caisse tourne sous Java 11.0.9.1 : ce n'est pas le SERVEUR, qui est en 11.0.32. Le journal ne la nomme pas.
- 6 requêtes en cours :
  - `GET app/info` (20 s) : le fil est dans `toolkits.utils.jdom.LoadRessource` (bibliothèque hors dépôt), appelé par
    `AppInfoRessource.info` (l. 32). Il tient le verrou du chargeur de classes de l'application ;
  - une connexion `POST user/auth` est **BLOQUÉE** derrière ce verrou, dans `util.NomDePoste.depuis` (l. 53,
    `gethostname4j`), via `UserServiceImpl.ouvrir` (l. 166) ;
  - trois autres connexions attendent MariaDB dans le `flush` de `UserServiceImpl.ouvrir` (l. 163), c'est-à-dire
    l'UPDATE de `t_user`.
- Lecture : c'est le premier démarrage du matin. Les classes se chargent, et 5 personnes se connectent dans la même
  minute.
- C'est cohérent avec les requêtes lentes de 07:24 à 07:38, chaque matin (#18, #20, #21, #22, #55).
- Cause du côté du code : `AppInfoRessource.info` relit le fichier de ressources XML **à chaque appel**
  (`InitRessource` puis `LoadRessource`). La page de connexion l'appelle à chaque affichage. Le code n'a pas changé
  sur integration.
- Non corrigé. Il faudra mesurer avant de corriger (§ 5).

### 2.5 Requêtes lentes (> 5 s)

Durées lues dans les fichiers `event-PERFORMANCE`, quand ils existent.

| Groupe | Lignes | Ce qui est constaté | Cause | État |
|---|---|---|---|---|
| Balance sur 3 ans | #8, #10 | 37 à 38 s | § 2.4 A | corrigé sur integration, non installé |
| Requêtes de caisse pendant la balance | #11, #38, #42, #43, #47, #72, #76 ; aussi #4, #34, #58, #78 | clôtures, ajouts, paramètres : lents aux heures des balances | base occupée (suspecté) | suivra la balance |
| Démarrage du matin | #18, #20, #21, #22, #55 | 07:24–07:38, du 30/11 au 04/12 | § 2.4 B | non corrigé, à mesurer |
| Tableau de bord sur 11 mois | #44 | 19,3 s (`tableau-board/tableau`, 01/01 → 01/12, par mois) | même cas qu'à capitale (15,4 s le 04/12) : agrégats de l'année sur `mvttransaction` et `t_preenregistrement` | non corrigé |
| Comparaison du stock | #40 | 10,3 s, recherche « m » | LE5 | corrigé sur integration (`d87809888`), non installé |
| Entrée en stock de BL | #65, #67–69, #66 | 5,3 à 10,0 s, 4 BL entre 09:38 et 10:26 le 01/12 | `CommandeRessource.cloturerBonLivration` (l. 101) | en partie amélioré : `c70c71201` (moins de lectures, index en double retirés, `V7.6.56`), non installé ; à mesurer ensuite |
| Analyse Article (mobile) | #60 | 13,2 s pour une recherche de 5 lettres | `InfoArticleRessource` → `InfoArticleService.fetchInfoArticles` (6 mois) ; demande 71 déjà installée | à mesurer |
| Facturation tiers payant | #64 | 9,1 s | `facture-tiers-payant/transaction` | à mesurer |
| Divers isolés | #1, #13, #36, #49, #57, #62, #73 | 5 à 11 s | — | sans suite pour l'instant |

**Lecture des « paramètres lents » (#4, #34, #43, #58, #78)**
- `app-params/value/<CLE>` lit une seule valeur. Ce n'est pas la requête qui coûte : quand elle dépasse 5 s, la base ou
  le poste est occupé (suspecté).
- #43 tombe à 17:59 le 03/12, pendant une balance (constaté).

### 2.6 Erreurs à l'écran et erreurs Java

| # | Date | Poste | Erreur | Classe ou écran | Cause | État |
|---|---|---|---|---|---|---|
| 5, 6, 63 | 01/12 17:58 ; 04/12 13:41 | CAISSE55 | 500 sur `vente/update/item/vno`, `StaleObjectStateException` | `SalesRessource.updateItemVente` (l. 718 installé, l. 806 integration) | fil d'Ariane : `remove/vno/item/<ligne>` puis `update/item/vno` sur la même ligne, à 17:58:01 | **corrigé (N1, `536b2c0ea`)**, non installé |
| 71 | 30/11 19:00 | facturation | `Ext.getCmp(...) is undefined` | `view/sm_user/journalvente/action/detailProduct.js:230`, appelé par `FactureSubrogatoireManager.js:371` | fenêtre « détail » ouverte, puis choix d'un tiers payant | **corrigé (N3, `bde7896ef`)**, non installé |
| 14–17 | 04/12 11:09 | CAISSE11 | `UnknownHostException : serveur`, « Unable to acquire JDBC Connection », puis NPE | `PreferenceUtilisateurServiceImpl.lire:19` ; `UserServiceImpl.getAccount:350` | voir ci-dessous | NPE **corrigée (J30-5, `1551d05dc`)**, non installée ; la cause est une action sur place |
| 51, 52 | 03/12 09:07 | pharmacien | NPE sur `billetage/cloture-data`, à l'ouverture de l'écran « Ouverture / clôture caisse » | `BilletageServiceImpl.getUserCaisseData:173` | voir ci-dessous | **non corrigé** |
| 35 | 03/12 18:50 | CAISSE11 | 500 sur `ventes-ratees/compteur-jour` | `VentesRateesRessource.compteurJour` (l. 110) | aucune erreur Java au journal | suspecté : base injoignable |
| 61 | 01/12 19:13 | CAISSE33 | 500 sur `billetage/cloture` (« Clôturer », « Oui », puis « VALIDER » à 19:13:25) | `BilletageServiceImpl` (clôture) | aucune erreur Java au journal ; CAISSE33 ferme ses connexions MariaDB à 19:14 | suspecté |
| 56 | 02/12 16:15 | pharmacien | 400 « un nombre entier est attendu » | suggestion, quantité à commander | saisie refusée | normal |
| 75 | 30/11 14:30 | pharmacien | `removeCls`, `b is null` (`ext-all.js`) | ExtJS, `onDocumentMouseUp` | A29-5 | suspecté, sans effet |

**CAISSE11 perd le serveur par son nom (#14 à #17)** (constaté ; cause suspectée)
- Le pool de CAISSE11 joint la base par le nom `serveur`. À 11:09 le 04/12, ce nom ne se résolvait plus : aucune
  connexion à la base n'était possible.
- MariaDB voit d'autres coupures de 192.168.1.78 : le 02/12 de 13:58 à 14:00, le 03/12 de 20:45 à 21:12, et le 04/12
  de 12:25 à 13:08.
- CAISSE11 a aussi l'anomalie CONFIG_POSTE (§ 2.2).
- **Action sur place** :
  - mettre l'adresse IP du SERVEUR dans l'URL du pool de CAISSE11, ou une ligne dans le fichier `hosts` du poste ;
  - vérifier le câble et le commutateur de ce poste.
- Côté code, integration relève déjà le trajet vers la base (TCP et `SELECT 1`) dans le surveillant (`cc294ccb4`).

**Erreurs 500 sans trace Java (#35, #61)** (suspecté)
- L'événement Java ne s'écrit qu'en base : `SupportEventServiceImpl.insererOuCompter`, un `INSERT` dans
  `t_application_event`.
- Si la base est injoignable au moment de l'erreur, l'écran signale bien son 500, mais l'erreur Java se perd.
- Pour #61, la caisse ferme ses connexions une minute après : arrêt du poste pendant ou juste après la clôture
  (suspecté).
- **À faire** : relever `server.log` et `prestige/support/logs` de CAISSE11 (03/12 18:50) et de CAISSE33 (01/12
  19:13).
- Pour #61, contrôler sur place que la caisse de cette vendeuse a bien un billetage le 01/12, depuis l'écran.

**NPE de `getUserCaisseData` (#52)** (cause lue dans le code ; donnée non vérifiée)
- Code : `src/main/java/rest/service/impl/BilletageServiceImpl.java`, l. 172–173.
  ```java
  return UserCaisseDataDTO.builder().userId(user.getLgUSERID()).caisseId(caisse.getLgCAISSEID())
          .solde(caisse.getIntSOLDE().longValue())
  ```
- `caisse` ne peut pas être nul : il est créé juste avant s'il manque. La seule valeur nulle possible à la ligne 173
  est donc `t_caisse.int_SOLDE` de cet utilisateur.
- Les autres chemins qui créent une `TCaisse` donnent un solde de 0. Une ligne ancienne, créée par une autre voie,
  peut l'avoir vide (suspecté).
- Effet : l'écran « Ouverture / clôture caisse » ne charge pas pour cet utilisateur.
- Le code est le même sur integration : **non corrigé**.

### 2.7 Contrôles de nuit (#27 à #33)

Ils passent chaque nuit à 04:15, du 30/11 au 04/12. Il n'y a **aucun cas nouveau** sur toute la période.

| Contrôle | Cas | Ce que disent les échantillons |
|---|---|---|
| `INVENTAIRE_LIGNE_SANS_STOCK` | 500 (plafond) | les 500 lignes de l'échantillon sont du même inventaire |
| `COMMANDE_SANS_DETAIL` | 500 (plafond) | toutes « clôturées » |
| `DOSSIER_REGLEMENT_SANS_DETAIL` | 120 | bordereaux clos |
| `FACTURE_SANS_DETAIL` | 104 | factures de 09/2020 à 10/2026, la plupart payées |
| `SUGGESTION_SANS_DETAIL` | 39 | suggestions en attente |
| `LOT_PERIME_AVEC_STOCK` | 1 | lot périmé en 2020, 1 unité restante |
| `INVENTAIRE_SANS_LIGNE` | 1 | inventaire « frais généraux » clos |

- Lecture : ce sont des restes anciens. Le contrôle des lots périmés compte **1 cas** chez appaul, contre 271 à
  capitale.
- Ce qui reste à décider : nettoyer les suggestions vides, et le lot périmé, par le bouton manuel du Centre de Support.
  Décision du 22/11 (`263a6f30d`).

### 2.8 SMS (#2, #3)

- 44 SMS aux clients et 48 SMS d'administration refusés, avec le code `POL0001`, « Expired contract », du 30/11 au
  04/12.
- C'est le contrat Orange de l'officine. Ces refus sont mis de côté, à la demande de l'utilisateur
  (`docs/analyses/journaux-support/HISTORIQUE.md`).
- **Action de l'officine** : renouveler le contrat.

## 3. `SERVEUR.err` (journal de MariaDB du SERVEUR)

Période : du 25/08 à 11:15 au 04/12 à 19:14. **Aucune ligne `[ERROR]`, aucun interblocage, aucune erreur InnoDB.**
Seuls les avertissements et les notes de démarrage figurent.

| Motif | Nombre | Première | Dernière | Origine | Gravité |
|---|---|---|---|---|---|
| « IP address … resolved to the host name …, which resembles IPv4-address itself » | 205 567 | 26/08 07:11 | 04/12 19:11 | une résolution DNS inverse à **chaque nouvelle connexion** : `skip-name-resolve` absent ; la box répond par l'adresse elle-même | bruit, mais coût à chaque connexion |
| `Aborted connection` « error reading communication packets » | 10 685 | 25/08 17:09 | 04/12 19:14 | connexions fermées sans adieu : arrêt d'un poste, coupure réseau, pool non réglé | voir détail |
| `Aborted connection` « error writing communication packets » | 97 | 27/08 19:07 | 21/11 17:30 | même famille | disparu depuis le 21/11 |
| `Aborted connection` « Too many connections » | 82 | 21/11 14:00 | 21/11 14:09 | saturation du 21/11 (R3) | grave, **non revu depuis** |
| `Aborted connection` « Got timeout reading » | 34 | 26/08 22:09 | 20/11 15:39 | connexions inactives coupées | disparu depuis le 20/11 |
| « closed normally without authentication » | 15 | 08/10 12:36 | 12/11 09:31 | sondes de port (192.168.1.51, .110, SERVEURLENOVO) | bruit |
| Démarrages de MariaDB | 28 | 25/08 | 12/11 04:34 | 21 avec **reprise après arrêt brutal** (08/09 → 13/10), 8 arrêts propres | ancien ; rien depuis le 12/11 |
| `innodb-log-buffer-size` : 2 147 483 648 ramené à 2 147 482 624 | 27 | — | 12/11 04:34 | réglage de `my.ini` : un tampon de journal de **2 Go** | réglage à revoir |
| « could not be resolved » / « does not resolve » | 6 | 14/09 | 08/10 | DNS | bruit |
| `Access denied` | 1 | 25/08 11:19 | 25/08 11:19 | installation | bruit |

**Connexions coupées : ce qui a changé**
- Par mois : 359 en août, 2 108 en septembre, 2 806 en octobre, 5 122 en novembre, 290 du 1er au 4 décembre.
- Le pic est du **16 au 25/11** : 101 à 760 par jour. Les adresses en cause sont 192.168.1.91 (1 066, du 21 au 23/11),
  .227 (441), .106 (255), CAISSE44 (212) et .62 (200).
- **Depuis le 26/11, 24 à 98 par jour, et seulement aux arrêts des postes** : 8 connexions par poste, le soir de 19:07
  à 21:12, le samedi 28/11 de 12:54 à 12:59, et 192.168.1.80 chaque matin vers 07:30.
- Il y a une exception : 192.168.1.78 (CAISSE11) en pleine journée (§ 2.6).
- Lecture : la saturation des connexions et les coupures de la fin novembre n'ont pas reparu depuis le 26/11. Cela
  correspond au réglage du pool passé sur une partie des postes (CAISSE44 n'a plus l'anomalie POOL).

**Réglages de MariaDB vus au démarrage** (constaté)
- Cache InnoDB de **12,25 Go** depuis le 12/11 (8,4 Go avant).
- Tampon de journal de **2 Go**, ce qui est sans utilité à ce volume.
- Le serveur de base porte aussi Payara (5 Go au plus). Voir § 2.3 : il faut relever la mémoire de la machine.

**Sécurité** (constaté)
- Toutes les connexions des postes arrivent sous le compte **`root`**, depuis le réseau local : 2 853 coupures de
  `root` depuis le 21/11, sur 19 adresses.
- Un compte dédié à Prestige, limité au réseau de l'officine et à la base `laborex_v1_db`, réduirait le risque. C'est
  une décision d'exploitation : elle touche le pool de chaque poste.

**Grave ou bruit**
- Grave, mais ancien :
  - les 21 reprises après arrêt brutal de septembre et d'octobre (coupures de courant probables, pas d'onduleur ?) ;
  - la saturation « Too many connections » du 21/11.
- À régler :
  - `skip-name-resolve`, après avoir vérifié que les droits ne sont pas donnés par nom de machine. 205 567 résolutions
    inverses, c'est une demande DNS par connexion ;
  - le tampon de journal de 2 Go.
- Bruit : sondes sans authentification, DNS, `Access denied` d'installation.

## 4. Corrigé, non corrigé, action sur place

### 4.1 Corrigé sur `integration/recette-2026-10-29`, **non installé** chez appaul

| Signature | Lignes | Commit |
|---|---|---|
| N1 : ligne retirée puis modifiée (`StaleObjectStateException`) | #5, #6, #63 | `536b2c0ea` |
| N3 : factures subrogatoires, `getStore` sur un `Me` réécrit | #71 | `bde7896ef` |
| J30-5 : `getAccount` sans NPE quand la base est injoignable (503 et nouvel essai) | #16, #17 | `1551d05dc` |
| Balance vente / caisse sur 3 ans (26–38 s → 5–13 s), mois passés repris | #7–#10, #39, #41, #46 et les lenteurs de caisse qui les accompagnent | `0c9c3dc70`, `95cda6434` (`V7.6.48`) |
| LE5 : comparaison du stock 5 à 7 fois plus rapide | #40 | `d87809888` |
| Entrée en stock des BL : moins de lectures, index en double retirés | #65–#69 (en partie) | `c70c71201` (`V7.6.56`) |
| N6 : redémarrage de mise à jour classé INFO ; version dans le témoin | (témoin) | `959a3166a` |
| Signatures du journal du 29/11, absentes de celui-ci : A29-1, A29-2, A29-3, J28-3 | — | `6a25aa541`, `c3887bffe`, `7f9bbc396` |

### 4.2 Non corrigé dans le code

| Point | Fichier | Statut |
|---|---|---|
| NPE à l'ouverture de « Ouverture / clôture caisse » quand le solde de la caisse est vide | `src/main/java/rest/service/impl/BilletageServiceImpl.java`, l. 173 | cause lue dans le code |
| Page de connexion : ressources XML relues à chaque appel ; contention au démarrage du matin | `src/main/java/rest/AppInfoRessource.java`, l. 31–32 ; `util/NomDePoste.java`, l. 53 | suspecté, à mesurer |
| Erreur Java perdue quand la base est injoignable (500 sans trace au journal) | `SupportEventServiceImpl.insererOuCompter` | suspecté |
| Tableau de bord sur l'année (19,3 s) | `BalanceServiceImpl` / tableau de bord (même proposition qu'à capitale le 04/12) | constaté |
| Analyse Article de Prestige Pharmacien (13,2 s) | `rest/InfoArticleRessource.java` → `InfoArticleService.fetchInfoArticles` | constaté, à mesurer |
| Interblocage à la suppression d'une ligne de suggestion (A29-4, 22/11) : pas revu ici, journal purgé | `rest/SuggestionRessource.java`, l. 115 | à surveiller |

### 4.3 Action sur place (réglage, matériel, contrat)

| Action | Poste | Lignes |
|---|---|---|
| Installer un paquet d'integration validé | tous | § 4.1 |
| Régler le pool (`1-configurer-payara.ps1 -PoolSeulement`) | CAISSE22, CAISSE33 | #24, #25 |
| Adresse IP du SERVEUR dans le pool, ou fichier `hosts` ; vérifier le réseau du poste | CAISSE11 | #14–#17, #35 |
| Corriger `dicisms.properties` (détail dans l'Auto-diagnostic) | CAISSE11 | #23 |
| Remplir `SUPPORT_EMAIL`, ou mettre `SUPPORT_NOTIFY_ENABLED` à 0 | tous | #19, #23–#26 |
| Éteindre Windows normalement le samedi midi | CAISSE22 | #79 |
| Relever la mémoire de la machine SERVEUR ; revoir le tampon de journal de 2 Go et `skip-name-resolve` dans `my.ini` | SERVEUR | § 3 |
| Compte MariaDB dédié au lieu de `root` (décision) | tous | § 3 |
| Renouveler le contrat SMS Orange | officine | #2, #3 |
| Conseil d'usage : lancer la balance sur 3 ans hors des heures de caisse, tant que le paquet n'est pas installé | titulaire | § 2.4 |

## 5. Points à suivre, du plus urgent au moins urgent

1. **Installer un paquet d'integration validé chez appaul.** Le WAR du 21/11 au matin tourne depuis 14 jours. Le
   paquet règle d'un coup N1, N3, J30-5, la balance sur 3 ans (la cause des blocages et des clôtures lentes), LE5, et
   les signatures du 29/11. Relever ensuite l'empreinte du WAR et la ligne `version=` du témoin.
2. **CAISSE11** : la résolution de `serveur`, l'anomalie CONFIG_POSTE et les coupures en journée. C'est la seule caisse
   qui perd encore la base pendant l'ouverture.
3. **Pool de CAISSE22 et CAISSE33.** C'est la cause de la saturation du 21/11, toujours ouverte sur ces deux postes.
4. **NPE de `getUserCaisseData`** (#52) :
   - d'abord un test qui échoue : un utilisateur dont la `TCaisse` a un solde vide ouvre « Ouverture / clôture
     caisse » ;
   - correction : solde vide lu comme 0 ;
   - test de cohérence du solde affiché (solde vide, 0, positif) ;
   - test de rapprochement écran = base ;
   - si le correctif écrit le 0 en base, un lecteur et un test qui le relit.
5. **`SUPPORT_EMAIL`**, une seule fois dans les paramètres (base commune) : aujourd'hui, personne n'est prévenu d'un blocage.
6. **500 sans trace** (#35, #61) : relever les journaux locaux de CAISSE11 et de CAISSE33 aux heures dites. Côté code,
   écrire l'erreur dans le fichier local quand l'insertion en base échoue.
7. **Démarrage du matin** (#18, #20–#22, #53–#55) :
   - mesurer chaque étape de la première connexion sur le banc ;
   - si la mesure le confirme, lire la version de l'application une seule fois au démarrage dans `AppInfoRessource`.
8. **Mémoire du SERVEUR et `my.ini`** (§ 2.3, § 3) : relever la mémoire de la machine, ramener le tampon de journal à
   une valeur normale, et décider de `skip-name-resolve`. Ce sont des réglages du serveur de production : la décision
   revient à l'officine.
9. **Tableau de bord sur l'année** (#44) et **Analyse Article mobile** (#60) : mesurer sur le banc peuplé. Pour le
   tableau de bord, servir les mois clos depuis un agrégat (même proposition qu'à capitale).
10. **Entrée en stock des BL** (#65–#69) : remesurer après l'installation de `c70c71201`.
11. **Contrôles de nuit** : nettoyer les 39 suggestions vides et le lot périmé, par le bouton du Centre de Support,
    après accord.
12. **Arrêt du samedi de CAISSE22** et **contrat Orange** : à transmettre à l'officine.
13. **Compte `root`** : proposer un compte MariaDB dédié lors d'une prochaine intervention.

## 6. À décider

1. Date d'installation du paquet chez appaul (message du 01/12 prêt, date à remplir).
2. Corriger d'abord la NPE du billetage (#52) ?
3. Transmettre à l'officine les actions sur place du § 4.3 (CAISSE11, pool de CAISSE22 et CAISSE33, `SUPPORT_EMAIL`,
   arrêt du samedi, contrat Orange) ?
4. Réglages de MariaDB du SERVEUR (`skip-name-resolve`, tampon de journal, compte dédié) : les modifier, ou les
   laisser tels quels ?
