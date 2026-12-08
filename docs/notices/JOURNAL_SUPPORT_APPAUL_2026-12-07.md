# Journal du support d'appaul : contrôle ligne par ligne (07/12/2026)

Sources, dossier `appaul07122026` :

- `journal_support_20261207.xls`, généré le 07/12 à 23:13 ;
- `12_prestige/event-*.log` : 30 fichiers de détail, tous écrits par le SERVEUR (les détails des événements des caisses
  restent sur le disque de chaque caisse) ;
- `server.rar` : `server.log` du Payara `domain1` du SERVEUR, du 27/11 au 07/12 à 23:13 ;
- `appaul_mariadb.rar` : `SERVEUR.err` (journal d'erreurs de MariaDB 10.6, du 25/08 au 07/12 à 23:12), `SERVEUR.pid`
  et deux fichiers `aria_log` (non lus).

Les archives ont été extraites hors du projet. Rien n'a été exécuté. Aucune base n'a été lue ni modifiée.

Le journal compte **96 lignes et 1 683 occurrences**, du 30/11 à 02:01 (purge) au 07/12 à 23:12. Niveaux : 4 FATAL,
18 ERROR, 66 WARN, 8 INFO. Les 7 contrôles de nuit comptent leurs cas (1 365), pas des occurrences.

Par rapport à l'analyse du 05/12 (journal arrêté au 05/12 à 00:52) :

- **16 lignes nouvelles** ;
- **27 lignes revenues** : leur dernière apparition est postérieure au 05/12 à 00:52 ;
- 53 lignes inchangées, déjà traitées dans `ANALYSE_JOURNAUX_APPAUL_2026-12-05.md`. Elles ne sont pas reprises ici.

**Version installée : « 2026-11-21 06:14 UTC » sur les 95 lignes qui la portent** (la purge n'en a pas). C'est le WAR
`4afc885b4`, comme le 29/11 et le 05/12. Le `server.log` du SERVEUR ne montre aucun redémarrage ni redéploiement du
04/12 au 07/12. **Aucune correction faite depuis le 21/11 au matin n'est installée à appaul.** Tout point « déjà
corrigé » ci-dessous est donc corrigé sur integration, mais **non installé**.

Le code cité est celui de `origin/integration/recette-2026-10-29` (`0e746d9e3`, 07/12), sauf mention « installé »
(`4afc885b4`).

Les noms des employés ne sont pas recopiés : chacun est désigné par son poste ou son rôle. Les numéros masqués des refus
SMS ne sont pas recopiés. Aucun texte de message, aucune donnée de patient n'a été lu.

Statut :

- « constaté » : visible dans les journaux ;
- « cause lue dans le code » : le chemin est établi par la pile d'appel et le code, sans test ;
- « suspecté » : cohérent avec les pièces, ni reproduit ni prouvé.

Postes et adresses (journal du support, rapport du 05/12 et MariaDB) :

| Poste | Adresse | Remarque |
|---|---|---|
| SERVEUR | — | MariaDB et Payara `domain1` |
| CAISSE11 | 192.168.1.78 | son propre Payara |
| CAISSE22 | 192.168.1.76 | son propre Payara |
| CAISSE33 | nom `CAISSE33` dans MariaDB | son propre Payara |
| CAISSE44, CAISSE55 | probablement .75 et .80 (suspecté, d'après le nombre de démarrages) | CAISSE55 : navigateur en 127.0.0.1 |
| SERVEURLENOVO | nom `SERVEURLENOVO` dans MariaDB | Payara relié à la base de l'officine |
| poste du pharmacien | 192.168.1.150 | navigateur, sur le Payara du SERVEUR |

## 1. Bilan

| Famille | Lignes nouvelles ou revenues | Traité au § |
|---|---|---|
| Ligne de vente retirée puis modifiée (N1) | 4 | 3.1 |
| Balance vente / caisse : analyse sur 3 ans, PDF sur 11 mois, requêtes de caisse lentes pendant ce temps | 11 | 3.2, 3.3 |
| Règlement de groupe : récapitulatif impossible à imprimer | 1 (+ 2 GRAVE au `server.log`) | 3.4 |
| État de contrôle des achats : export CSV en échec, erreurs JS | 2 (+ 1 au `server.log`) | 3.5 |
| Démarrage du matin (page de connexion) | 4 | 3.6 |
| Paramètres lents sur CAISSE55 | 2 | 3.6 |
| Comparaison du stock (LE5) | 1 | 3.6 |
| Configuration de la supervision | 6 | 3.7 |
| Sauvegarde de la base pendant l'ouverture | 2 | 3.8 |
| SMS Orange | 2 | 3.8 |
| Contrôles de nuit | 7 | 3.8 |
| Lenteur du compte support (audit) | 1 | 3.8 |
| **Total** | **43** | |

## 2. Les 43 lignes nouvelles ou revenues

« # » : rang dans le fichier xls. « Occ. » : occurrences au 07/12 (entre parenthèses : au 05/12). « Quand » : première →
dernière apparition. « Poste » : celui du journal ou du détail ; « — » quand le journal ne le nomme pas.

| # | Quand | Occ. | Niveau | Poste | Événement | Cause | État |
|---|---|---|---|---|---|---|---|
| 1 | 07/12 23:12 | 1 | WARN | compte support | Lent : `audit/analyse` (10,6 s, 01/12 → 07/12) | Essai du support, hors ouverture | constaté, sans suite |
| 2 | 07/12 19:54 | 1 | INFO | SERVEUR | Fin de blocage : `balancesalecash/pdf`, 43 s (début 19:53:16) | PDF de la balance sur 11 mois (§ 3.3) | **nouveau**, non corrigé |
| 3 | 07/12 19:53 | 1 | WARN | SERVEUR | Lent : `balancesalecash/pdf` (30,0 s, 01/01 → 07/12) | Même cause | **nouveau** |
| 4 | 07/12 19:53 | 1 | FATAL | SERVEUR | Blocage : `balancesalecash/pdf`, 23 s ; le fil attend MariaDB dans `fetchByModeReglements` | Même cause | **nouveau** |
| 5 | 30/11 07:07 → 07/12 19:28 | 15 (10) | WARN | CAISSE55 | Supervision : NOTIFICATION | `SUPPORT_EMAIL` vide | connu, paramètre |
| 6 | 30/11 07:08 → 07/12 19:28 | 10 (6) | WARN | CAISSE11 | Supervision : NOTIFICATION, CONFIG_POSTE | `SUPPORT_EMAIL` ; `dicisms.properties` | connu, sur place |
| 7 | 30/11 07:08 → 07/12 19:28 | 8 (5) | WARN | CAISSE44 | Supervision : NOTIFICATION | `SUPPORT_EMAIL` vide | connu, paramètre |
| 8 | 30/11 07:09 → 07/12 19:28 | 9 (5) | WARN | CAISSE33 | Supervision : NOTIFICATION, POOL | Pool non réglé | connu, **toujours pas fait** |
| 9 | 30/11 07:13 → 07/12 19:28 | 9 (5) | WARN | CAISSE22 | Supervision : NOTIFICATION, POOL | Pool non réglé | connu, **toujours pas fait** |
| 10 | 30/11 14:35 → 07/12 19:19 | 64 (48) | WARN | — | SMS d'administration refusé (`POL0001`) | Contrat Orange expiré | mis de côté |
| 11 | 07/12 08:35 → 19:15 | 2 | INFO | SERVEUR | Sauvegarde en cours depuis 31 s, puis 46 s (compte `root`) | Sauvegarde externe à Prestige, pendant l'ouverture (§ 3.8) | constaté |
| 12 | 07/12 19:06 | 1 | WARN | facturation | Lent : `POST reglement-facture/groupe` (5,1 s) | Règlement enregistré ; le récapitulatif qui suit échoue (§ 3.4) | **nouveau** |
| 13 | 30/11 09:25 → 07/12 19:06 | 4 (3) | WARN | CAISSE55 | Lent : `app-params/value/KEY_PRISE_EN_CHARGE_TOTALE` | Lecture d'une valeur : poste ou base occupé (§ 3.6) | suspecté |
| 14 | 30/11 10:56 → 07/12 18:34 | 13 (10) | WARN | CAISSE55 | Lent : `app-params/value/KEY_LIGNE_COMPTANT_VO` | Même cas | suspecté |
| 15 | 01/12 17:58 → 07/12 17:38 | 5 (2) | ERROR | caisses | HTTP 500 à l'écran sur `vente/update/item/vno` | N1 (§ 3.1) | corrigé (N1), **non installé** |
| 16 | 07/12 17:38 | 2 | ERROR | CAISSE11 | `StaleObjectStateException` sur une ligne de vente | N1 | corrigé (N1), **non installé** |
| 17 | 30/11 12:23 → 07/12 15:32 | 8 (7) | WARN | SERVEUR | Lent : `balancesalecash/analyse/pdf` | Balance sur 3 ans (§ 3.2) | corrigé, **non installé** |
| 18 | 30/11 12:22 → 07/12 15:32 | 3 (2) | WARN | caisse | Lent : `POST vente/add/vno` | Pendant la balance sur 3 ans | suspecté |
| 19 | 07/12 15:32 | 1 | WARN | pharmacien | Lent : `suggestion/list/items` (13,5 s) | Pendant la balance sur 3 ans (§ 3.2) | **nouveau**, suspecté |
| 20 | 07/12 15:32 | 1 | WARN | pharmacien | Diagnostic « suggestion lente : cause non identifiée » (index en place, pas de doublon) | Même minute | **nouveau**, suspecté |
| 21 | 03/12 17:51 → 07/12 15:32 | 2 (1) | INFO | SERVEUR | Fin de blocage : `balancesalecash/analyse`, 1 min 00 | Balance sur 3 ans | corrigé, **non installé** |
| 22 | 30/11 12:22 → 07/12 15:31 | 8 (7) | WARN | SERVEUR | Lent : `balancesalecash/analyse` | Même cause | idem |
| 23 | 30/11 12:22 → 07/12 15:31 | 6 (5) | FATAL | SERVEUR | Blocage : `balancesalecash/analyse` (33 s le 07/12) | Même cause | idem |
| 24 | 07/12 15:31 | 1 | WARN | caisse | Lent : `vente/deatails` | Pendant la balance sur 3 ans | **nouveau**, suspecté |
| 25 | 07/12 14:28 | 2 | ERROR | CAISSE55 | `StaleObjectStateException` sur une ligne de vente | N1 | corrigé (N1), **non installé** |
| 26 | 01/12 09:38 → 07/12 13:20 | 55 (44) | WARN | — | SMS à un client refusé (`POL0001`) | Contrat Orange expiré | mis de côté |
| 27 | 07/12 11:56 | 2 | ERROR | CAISSE22 | `StaleObjectStateException` sur une ligne de vente | N1 | corrigé (N1), **non installé** |
| 28 | 30/11 07:24 → 07/12 07:34 | 28 (25) | WARN | — | Lent : `app/info` (page de connexion) | Démarrage du matin (§ 3.6) | non corrigé, suspecté |
| 29 | 30/11 07:24 → 07/12 07:33 | 25 (23) | WARN | — | Lent : `user/auth` | Même cause | idem |
| 30–36 | 30/11 → 07/12 04:15 | 1 365 cas | WARN | — | Contrôles de nuit (7 contrôles) | Restes anciens, **0 cas nouveau** (§ 3.8) | ancien, stable |
| 37 | 06/12 08:35 | 1 | INFO | SERVEUR | Sauvegarde en cours depuis 34 s | Comme #11 | constaté |
| 38 | 05/12 21:16 | 1 | WARN | SERVEURLENOVO | Supervision : NOTIFICATION, POOL | `SUPPORT_EMAIL` ; pool non réglé (§ 3.7) | **revient** (vu le 21/11) |
| 39 | 02/12 10:14 → 05/12 18:53 | 7 (5) | WARN | CAISSE55 | Lent : `fichearticle/comparaison` | LE5 (§ 3.6) | corrigé, **non installé** |
| 40 | 05/12 09:36:17 | 1 | ERROR | pharmacien | JS : `documentElement of undefined` (`ext-all.js`, `getPageXY`) | Suite de l'export CSV en échec (§ 3.5) | **nouveau**, suspecté |
| 41 | 05/12 09:36:01 | 1 | ERROR | pharmacien | JS : `documentElement, h is undefined` (même pile) | Même cause | **nouveau**, suspecté |
| 42 | 30/11 07:24 → 05/12 07:30 | 19 (17) | WARN | — | Lent : `pointage-affichage` | Démarrage du matin | non corrigé, suspecté |
| 43 | 30/11 07:24 → 05/12 07:24 | 7 (6) | WARN | — | Lent : `officine` | Démarrage du matin | idem |

## 3. Les causes

### 3.0 Tableau des causes

| Cause | Lignes | Gravité réelle | Où dans le code | État |
|---|---|---|---|---|
| N1 : ligne de vente retirée et modifiée au même clic | #15, #16, #25, #27 | Moyenne : 500 à l'écran de caisse, 3 fois le 07/12 sur 3 caisses | `SalesRessource.updateItemVente` (l. 718 installé) | **déjà corrigé** : `536b2c0ea` (21/11), integration, **non installé** |
| Analyse de la balance sur 3 ans (39 s) | #17, #21–#23 ; avec #18, #19, #20, #24 | Moyenne : 1 min de calcul, caisses et suggestion ralenties | `BalanceVenteRessource.analyseBalance` | **déjà corrigé** : `0c9c3dc70`, `95cda6434` (V7.6.48), integration, **non installé** |
| PDF de la balance (hors analyse) sur une longue période, recalculé en entier | #2–#4 | Moyenne : 30 à 43 s, une requête bloquée | `BalanceVenteRessource.imprimerBalance` l. 115–127 ; `BalanceServiceImpl.getBalanceVenteCaisseDataView` l. 392 → `fetchByModeReglements` l. 1754 | **non corrigé**, suspecté |
| Récapitulatif du règlement de groupe : modèle absent, erreur avalée | #12 ; `server.log` 07/12 19:06–19:07 | Moyenne : le récapitulatif ne s'imprime pas | `ws_rp_recap_reglement_groupe.jsp` l. 101–107 ; `reportManager.BuildReport` l. 75 et 85 | **nouveau**, cause lue dans le code, **non corrigé** |
| Export CSV de l'état de contrôle : numéro de BL avec « / » | #40, #41 ; `server.log` 05/12 09:35:58 | Moyenne : export impossible pour ce grossiste, page d'erreur | `orderManagement.ExportEtatCommandeByOrderCSV` l. 173 et 209 ; `DownloadFileServlet` l. 96–100 | **nouveau**, cause lue dans le code, **non corrigé** |
| Réconciliation d'une ligne de BL : erreur GRAVE pour un cas normal | `server.log` 05/12 09:22–09:25 (8 fois) | Faible : bruit au journal | `CommandeServiceImpl.findByProductAndOrder` l. 1479–1490 (journal GRAVE l. 1487) | **nouveau**, cause lue dans le code, **non corrigé** |
| Démarrage du matin | #28, #29, #42, #43 | Moyenne : connexion lente chaque matin | `AppInfoRessource.info` l. 31–32 | connu (05/12), **non corrigé**, à mesurer |
| Paramètres lents sur CAISSE55 | #13, #14 | Faible | — (une seule valeur lue) | connu, suspecté |
| Comparaison du stock (LE5) | #39 | Faible à moyenne | — | **déjà corrigé** : `d87809888`, **non installé** |
| `SUPPORT_EMAIL` vide | #5–#9, #38 | Moyenne : personne n'est prévenu | `SupportPreflight.verifierNotification` | connu, paramètre à remplir une fois |
| Pool non réglé sur CAISSE22, CAISSE33, SERVEURLENOVO | #8, #9, #38 | Moyenne à élevée (saturation du 21/11) | Réglage du poste | connu, **toujours pas fait** |
| CONFIG_POSTE sur CAISSE11 | #6 | Moyenne | Réglage du poste | connu, **toujours pas fait** |
| Sauvegarde à 08:35 et 19:15, pendant l'ouverture | #11, #37 | Faible à moyenne | Outil externe à Prestige | constaté |
| Contrat SMS Orange expiré | #10, #26 | Mis de côté | — | à renouveler |
| Messages techniques au `server.log` (EclipseLink) | `server.log` (12 fois) | Bruit | — | **déjà corrigé** : `08f38b2fa` (J28-7), **non installé** |

Les trois corrections du 07/12 de la branche `origin/PRES-/defauts-support-0712` (`ae5b1df69`, `85344dce8`, non
fusionnée) **ne concernent aucun événement d'appaul sur la période** :

- aucun `horloge/etat` en 500 ;
- aucun incident du pool (« réparation échouée », « MariaDB ne répond pas ») ;
- donc aucune alerte « pool irréparable » attendue.

`job/PoolReparation.java` est pourtant présent dans la version installée. Rien n'a déclenché la réparation du pool à
appaul du 30/11 au 07/12.

### 3.1 N1 : ligne de vente retirée puis modifiée (#15, #16, #25, #27)

- 07/12 : 3 erreurs, sur 3 caisses différentes : CAISSE22 à 11:56, CAISSE55 à 14:28, CAISSE11 à 17:38. Le compteur des
  500 à l'écran (#15) passe de 2 à 5 : chaque erreur a bien donné un 500 à la caisse.
- Signature identique au 01/12 et au 04/12 : `StaleObjectStateException` sur `TPreenregistrementDetail`, dans
  `POST vente/update/item/vno`. Le fil d'Ariane du 01/12 montre `remove/vno/item/<ligne>` puis `update/item/vno` à la
  même seconde.
- **Déjà corrigé** par `536b2c0ea` (N1, 21/11 au soir) :
  - l'écran n'envoie plus la modification d'une ligne retirée (`VenteCtr.js`) ;
  - le serveur répond « Ce produit n'est plus dans la vente » au lieu d'un 500 (`SalesRessource.updateItemVente`,
    l. 914–921 sur integration ; `LigneVenteRetiree`).
- Le commit est postérieur à la version installée (21/11, 06:14 UTC) : **non installé**. Le défaut revient chaque jour
  d'ouverture.

### 3.2 Analyse de la balance sur 3 ans (#17, #21–#23 ; #18, #19, #20, #24)

- 07/12 à 15:31 : `[PERF] analyse balance TROIS_ANS : 4 tranche(s) en 39077 ms`, puis le PDF à 15:32:29, 39 176 ms
  (`server.log`). Le surveillant signale un blocage de 33 s, puis la fin après 1 min 00.
- Dans les mêmes minutes (15:31–15:32) : `vente/deatails` et `vente/add/vno` lents sur une caisse, et l'ouverture d'une
  suggestion lente (13,5 s) sur le poste du pharmacien. Le diagnostic de la suggestion écarte ses deux causes connues
  (index en place, pas de doublon). Lecture : la base est occupée par les 4 tranches de la balance (suspecté, comme le
  30/11, le 03/12 et le 04/12).
- **Déjà corrigé** sur integration : `0c9c3dc70` (balance sur 3 ans, 26–38 s → 5–13 s) et `95cda6434` (mois passés
  repris tant qu'ils n'ont pas changé, `V7.6.48`). **Non installé.**
- Conseil d'usage, tant que le paquet n'est pas installé : lancer l'analyse sur 3 ans hors des heures de caisse.

### 3.3 PDF de la balance sur 11 mois, 07/12 19:53 (#2–#4) (nouveau ; cause suspectée)

- Requête : `GET balance/balancesalecash/pdf?dtStart=2026-01-01&dtEnd=2026-12-07`, 30,0 s pour l'utilisateur, 43 s
  pour le surveillant. Ce n'est **pas** l'analyse sur 3 ans : c'est l'édition de la balance simple.
- La photographie du blocage montre le fil HTTP seul, en lecture sur MariaDB, dans
  `BalanceServiceImpl.fetchByModeReglements` (l. 1560 installé), appelé par `construireBalances` (l. 167) et
  `getBalanceVenteCaisseDataView` (l. 249).
- Le PDF reprend les données de l'écran si l'écran vient d'être affiché avec les mêmes dates dans la même session,
  depuis moins de 5 min (`CacheEtats.edition`, `90e1fade4`, installé). Le `server.log` montre deux calculs de l'écran à
  19:49 et 19:50, puis un nouveau calcul complet par le PDF à 19:53 : le cache n'a pas servi (dates différentes à
  l'écran, ou autre cause ; suspecté).
- Sur integration, la reprise des mois passés (`95cda6434`) ne vaut que pour l'**analyse**. `imprimerBalance`
  (`BalanceVenteRessource`, l. 115–127) et `getBalanceVenteCaisseDataView` (`BalanceServiceImpl`, l. 392) recalculent
  toute la période : **non corrigé**.
- Test qui prouverait le défaut : sur le banc peuplé, PDF de la balance du 01/01 à aujourd'hui sans affichage préalable
  de l'écran. Il faut un délai mesuré avec un plafond (par exemple 10 s), et un rapprochement PDF = écran = base, ligne
  par ligne.

### 3.4 Récapitulatif du règlement de groupe, 07/12 19:06 (#12) (nouveau ; cause lue dans le code)

- 19:06:33 : règlement d'une facture de groupe enregistré (`POST reglement-facture/groupe`, 5,1 s ; mouvement de caisse
  « Règlements 1/3 pay. » écrit). Ce n'est pas un échec du règlement.
- 19:06:37 et 19:07:14 : deux essais d'impression du récapitulatif, deux erreurs GRAVE au `server.log` :
  `JRException : FileNotFoundException D:\CONF\LABOREX\REPORTS\rp_recap_reglement_groupe.jrxml`.
- Chemin :
  - `reglementGroup.js` (l. 1184) ouvre `ws_rp_recap_reglement_groupe.jsp` ;
  - la JSP (l. 101) charge le modèle depuis le dossier REPORTS du poste ;
  - `reportManager.BuildReport` (l. 75) lève l'erreur, mais l'**avale** (l. 85, `printStackTrace` seul) ;
  - la JSP redirige quand même vers un PDF qui n'a pas été écrit (l. 107) : l'utilisateur voit une page introuvable,
    sans explication.
- Le modèle `rp_recap_reglement_groupe.jrxml` n'est **dans aucun commit** du dépôt : il n'existe que dans le dossier
  REPORTS des postes qui l'ont reçu. Le paquet d'appaul ne l'a pas.
- **Non corrigé.**
  - Action sur place : copier le modèle dans `D:\CONF\LABOREX\REPORTS` du SERVEUR d'appaul.
  - Code : la JSP doit dire « modèle absent » au lieu de rediriger vers un fichier inexistant. Le modèle doit aussi
    suivre le paquet.
- Test qui prouverait le défaut : e2e, modèle retiré d'une copie du dossier REPORTS, clic sur l'impression du
  récapitulatif. Aujourd'hui : page introuvable. Attendu : message lisible. Puis, modèle présent : rapprochement du
  récapitulatif (montants versés, restants, total) avec la base.

### 3.5 Export CSV de l'état de contrôle des achats, 05/12 09:35–09:36 (#40, #41) (nouveau)

**Constaté au `server.log`**, 05/12 à 09:35:58 :

- `DownloadFileServlet` (`str_TYPE_ACTION=ETATCONTROLE`) appelle `orderManagement.ExportEtatCommandeByOrderCSV`.
- Le nom du fichier est `LIVRAISON_` suivi du numéro du BL, ici de la forme `GNA/nnnnnn`. La barre oblique fait du
  numéro un sous-dossier `LIVRAISON_GNA\`, qui n'existe pas.
- L'écriture échoue (`FileNotFoundException`), mais le code écrit quand même « Fichier csv généré avec succès ». La
  lecture du fichier lève ensuite l'exception (`DownloadFileServlet`, l. 100) : erreur 500.

**Cause lue dans le code** (identique sur integration) :

- `bll/commandeManagement/orderManagement.java` l. 173 : `title = "LIVRAISON_" + ...getStrREFLIVRAISON()`, sans
  nettoyage du numéro ;
- l. 209 : `filepath = jdom.path_export_csv + str_NAMEFILE` ;
- les exceptions sont avalées (l. 192–194 et 217–218) ;
- `EtatControleManager.js` l. 944 lance l'export par `window.location = '../DownloadFileServlet?...'` : la page de
  Prestige est remplacée par la page d'erreur.

**Lien avec #40 et #41** (suspecté) :

- même poste (pharmacien), même écran (« État de contrôle Achats »), 3 et 19 s après l'échec ;
- la pile est dans `ext-all.js`, `getPageXY` sur un document absent : un événement de souris traité pendant que la
  page se décharge vers l'erreur ;
- aucune autre trace n'explique ces deux erreurs.

**Non corrigé.** Tout BL d'un grossiste dont le numéro contient « / » ne s'exporte pas en CSV.

Test qui prouverait le défaut :

- unitaire : `ExportEtatCommandeByOrderCSV` sur un BL numéroté `GNA/123`. Aujourd'hui, aucun fichier n'est écrit.
  Attendu : un fichier dans le dossier d'export, une ligne par ligne du BL ;
- e2e : export depuis l'écran, puis rapprochement CSV = BL = base (CIP, désignation, prix, quantité reçue), avec
  plusieurs lignes, une quantité supérieure à 1, et un numéro avec et sans « / ».

**Même matinée, 09:22–09:25 : 8 erreurs GRAVE `NoResultException`** (`server.log` seul)

- Chemin : `CommandeRessource.reconcilierLigne` (l. 532 installé) → `addLigneReconciliee` →
  `findByProductAndOrder`.
- C'est le cas normal d'un produit du BL absent de la commande : la méthode rend `null`, et la ligne est créée.
- Mais l'exception est journalisée en GRAVE (`CommandeServiceImpl`, l. 1487 sur integration). Ce n'est que du bruit,
  sans effet pour l'utilisateur. **Non corrigé.**

### 3.6 Démarrage du matin, paramètres lents, comparaison du stock

**Démarrage du matin** (#28, #29, #42, #43 ; connu, suspecté)

- `app/info` +3 et `user/auth` +2, le dernier le lundi 07/12 à 07:33–07:34.
- MariaDB montre les caisses qui se reconnectent de 07:11 à 07:32 (§ 4).
- Même cause qu'au 05/12 (§ 2.4 B) : `AppInfoRessource.info` (l. 31–32) relit le fichier de ressources XML à chaque
  appel. Le code n'a pas changé sur integration. **Non corrigé**, à mesurer d'abord.

**Paramètres lents sur CAISSE55** (#13, #14 ; connu, suspecté)

- 4 nouvelles lenteurs du 05 au 07/12, dont une à 18:34 et une à 19:06 le 07/12.
- La lecture d'une seule valeur ne coûte rien. Quand elle dépasse 5 s, c'est le poste ou le trajet vers la base qui est
  occupé. Pas de cause dans le code.

**Comparaison du stock** (#39)

- 2 lenteurs de plus, la dernière le 05/12 à 18:53.
- **Déjà corrigé** : LE5, `d87809888` (22/11), **non installé**.

### 3.7 Configuration de la supervision (#5–#9, #38)

**Ce que montrent les compteurs**

- Les 5 caisses ont toutes une dernière supervision le 07/12 à **19:28**. Chaque ligne est notée au démarrage du
  Payara du poste (`SupportPreflight.auDemarrage`). Les 5 caisses ont donc redémarré à 19:27–19:28 (§ 4).
- Depuis le 05/12, il y a eu 4 démarrages pour CAISSE11, CAISSE22 et CAISSE33, 3 pour CAISSE44 et 5 pour CAISSE55.

**Anomalies**

- NOTIFICATION partout : `SUPPORT_EMAIL` est toujours vide. **Une seule saisie** dans l'écran des paramètres (base
  commune) suffit pour tous les postes. Le `server.log` du SERVEUR ajoute, deux fois par jour,
  `NotificationImpl : aucune adresse mail d'officine configurée (clé usermail)` : un autre paramètre vide, pour les
  notifications.
- POOL sur CAISSE22 et CAISSE33 : toujours pas réglé, comme le 21/11 et le 04/12.
- **SERVEURLENOVO** (#38, 05/12 21:16) : NOTIFICATION et POOL. Cette machine fait tourner un Payara relié à la base
  d'appaul : redémarré le 05/12 à 21:14–21:16, connexions coupées le 07/12 à 22:35–22:36. Son pool n'est pas réglé
  non plus.
- CONFIG_POSTE sur CAISSE11 : toujours présent. Le détail se lit dans l'onglet « Auto-diagnostic » du poste.

**Action sur place** : `.\1-configurer-payara.ps1 -PoolSeulement` sur CAISSE22, CAISSE33 et SERVEURLENOVO, puis
redémarrage du domaine, hors ouverture.

### 3.8 Sauvegarde, SMS, contrôles de nuit, audit

**Sauvegarde** (#11, #37)

- Le surveillant voit une lecture complète de la base sous `root` : 06/12 à 08:35 (34 s), 07/12 à 08:35 (31 s) et à
  19:15 (46 s). Il en voyait déjà les 27 et 28/11, aux mêmes heures.
- Aucune trace du service de sauvegarde de Prestige au `server.log` : c'est un outil externe, planifié sur le poste.
- 08:35 et 19:15 tombent pendant l'ouverture. Le message de Prestige recommande de la placer hors ouverture.

**SMS** (#10, #26)

- 16 refus d'administration et 11 refus de SMS aux clients de plus depuis le 05/12. Le dernier refus de SMS client
  date du 07/12 à 13:20.
- Le `server.log` compte 2 258 envois ignorés depuis le 21/11. Contrat Orange : mis de côté.

**Contrôles de nuit** (#30–#36)

- Ils ont passé les 05, 06 et 07/12 à 04:15. Mêmes cas qu'au 05/12 (500, 104, 39, 500, 1, 120, 1), **0 nouveau**.

**Audit** (#1)

- `audit/analyse` sur la semaine, 10,6 s, lancé par le compte support à 23:12, au moment de l'export du journal. Sans
  suite.

## 4. Journaux du SERVEUR hors journal du support (`server.log`, 05 au 07/12)

| Niveau | Nombre | Message | Lecture |
|---|---|---|---|
| GRAVE | 8 | `NoResultException` dans `findByProductAndOrder` (05/12 09:22–09:25) | § 3.5, bruit |
| GRAVE | 2 | `rp_recap_reglement_groupe.jrxml` introuvable (07/12 19:06–19:07) | § 3.4 |
| AVERTISSEMENT | 1 | `DownloadFileServlet` : CSV `LIVRAISON_GNA\…` introuvable (05/12 09:35) | § 3.5 |
| AVERTISSEMENT | 4 | `BlocageWatchdog` : balance analyse (15:31) et balance PDF (19:53) le 07/12 | § 3.2, 3.3 |
| AVERTISSEMENT | 3 | `SupportDatabaseMonitor` : sauvegarde en cours | § 3.8 |
| AVERTISSEMENT | 36 | `readLogContent` : fichier de détail introuvable, à l'export du journal (05/12 00:52, 07/12 23:12–23:13) | les détails des événements des caisses sont sur le disque des caisses ; bruit à chaque export |
| AVERTISSEMENT | 6 | `NotificationImpl` : clé `usermail` vide | § 3.7 |
| AVERTISSEMENT | 9 | `SmsImpl` : envois ignorés (`POL0001`) | § 3.8 |
| AVERTISSEMENT | 3 | `Http2Session` : « Unable to write GOAWAY » | bruit |
| INFO | 12 | Hibernate : indication `eclipselink.refresh` ignorée | J28-7, **corrigé** (`08f38b2fa`), non installé |

Ni redémarrage de Payara, ni erreur de mémoire, ni alerte de mémoire du 05 au 07/12. La dernière alerte de mémoire
date du 03/12.

## 5. MariaDB (`SERVEUR.err`, 05 au 07/12)

- **Aucune ligne `[ERROR]`**, aucun interblocage, aucun « Too many connections » depuis le 21/11. Aucun redémarrage
  depuis le 12/11 à 04:34 (`SERVEUR.pid`).
- Résolution inverse à chaque connexion : 2 036, 2 847 et 2 729 avertissements les 05, 06 et 07/12. Il manque toujours
  `skip-name-resolve`.
- Connexions coupées (`root`, « error reading ») : 56 le 05/12, 0 le 06/12, 88 le 07/12. Toutes par rafales de
  8 (le pool d'un poste) :

| Moment | Postes | Lecture |
|---|---|---|
| 05/12 07:24, puis reconnexion à 07:28 | .80 | redémarrage du matin, comme chaque jour depuis le 26/11 |
| 05/12 13:11 | CAISSE33, .76, .78, .80 | fermeture du samedi midi ; .76, .78 et .80 se reconnectent à 13:16–13:21 et tournent jusqu'au lundi |
| 05/12 15:16 et 15:20 | .78 (CAISSE11) | 8 connexions coupées en pleine journée, sans erreur au journal du support. Déjà vu le 04/12 (12:25–13:08) |
| 05/12 21:14 | SERVEURLENOVO | redémarrage (supervision à 21:16, #38) |
| 07/12 07:06–07:09, puis 07:28 | .78, .76, CAISSE33, .75, puis .80 | arrêt des Payara restés allumés depuis samedi, reconnexion à 07:11–07:32 |
| **07/12 19:19–19:20** | **les 5 caisses** | arrêt simultané, reconnexion simultanée à **19:27** ; supervision des 5 à 19:28 |
| 07/12 22:35–22:36 | SERVEURLENOVO | arrêt |

**L'arrêt simultané des 5 caisses à 19:19** est un fait nouveau (constaté ; cause non établie) :

- le SERVEUR n'a pas redémarré (`server.log` continu) ;
- aucun « arrêt brutal » n'a été noté. Le surveillant ne note pas un arrêt propre de Payara, ni une extinction normale
  de Windows (`SupportWatchdog`, l. 109–129 installé). C'est donc un arrêt propre, ou une extinction normale de
  Windows ;
- hypothèses : redémarrage de Windows (mises à jour), commande lancée sur tous les postes, ou coupure courte avec
  onduleurs (suspecté) ;
- à relire : l'historique des arrêts de chaque poste (`t_serveur_vie`, onglet du Centre de Support), pour le 07/12 de
  19:15 à 19:30.

## 6. Comparaison avec l'analyse du 05/12

| Signature | Le 05/12 | Du 05 au 07/12 | Lecture |
|---|---|---|---|
| N1 : `StaleObjectStateException`, 500 à l'écran | 01/12, 04/12 | **revient** : 3 fois le 07/12, 3 caisses | corrigé (`536b2c0ea`), non installé |
| Balance sur 3 ans : blocages, caisses lentes | 30/11 → 04/12 | **revient** : 07/12 15:31–15:32, 39 s ×2 | corrigé (`0c9c3dc70`, `95cda6434`), non installé |
| Démarrage du matin (`app/info`, `user/auth`, …) | chaque matin | **revient** : 05/12 et 07/12 | non corrigé, à mesurer |
| Paramètres lents CAISSE55 | oui | **revient** | suspecté |
| Comparaison du stock (LE5) | 02 et 03/12 | **revient** : 05/12 | corrigé, non installé |
| `SUPPORT_EMAIL`, POOL CAISSE22 et CAISSE33, CONFIG_POSTE CAISSE11 | oui | **revient** à chaque démarrage | toujours pas fait |
| SMS Orange | oui | **revient** | contrat |
| Contrôles de nuit | 0 nouveau | 0 nouveau | stable |
| Coupures en journée de CAISSE11 | 02, 03 et 04/12 | **revient** : 05/12 15:16–15:20 | réseau du poste, à vérifier sur place |
| **Nouveau** : PDF de la balance sur 11 mois, 43 s | — | 07/12 19:53 | § 3.3, non corrigé |
| **Nouveau** : récapitulatif du règlement de groupe impossible | — | 07/12 19:06 | § 3.4, non corrigé |
| **Nouveau** : export CSV de l'état de contrôle, BL avec « / », et 2 erreurs JS | — | 05/12 09:35–09:36 | § 3.5, non corrigé |
| **Nouveau** : suggestion lente, cause non identifiée | — | 07/12 15:32 | pendant la balance sur 3 ans, suspecté |
| **Nouveau** : SERVEURLENOVO dans la supervision | vu le 21/11 | 05/12 | pool non réglé |
| **Nouveau** : arrêt simultané des 5 caisses | — | 07/12 19:19 | § 5, cause non établie |
| **Nouveau au journal** : sauvegarde pendant l'ouverture | (`server.log` 27 et 28/11) | 06 et 07/12 | § 3.8 |
| Mémoire Java du SERVEUR à 85–92 % | 01, 02 et 03/12 | **disparu** | rien depuis le 03/12 |
| Clôtures de vente anormalement longues | 30/11 → 04/12 | **disparu** | elles suivaient les balances |
| `UnknownHostException : serveur` sur CAISSE11, NPE `getAccount` | 04/12 | **disparu** | NPE corrigée (`1551d05dc`), non installée ; cause réseau |
| NPE `billetage/cloture-data` | 03/12 | **disparu** (non reproduit) | **toujours non corrigé** (`BilletageServiceImpl`, l. 173) |
| 500 sans trace (`compteur-jour`, `billetage/cloture`) | 01 et 03/12 | **disparu** | — |
| Tableau de bord sur l'année, BL lents, Analyse Article, facture tiers payant | 01 → 04/12 | **disparu** | non relancés |
| N3 (`getStore`), `removeCls` | 30/11 | **disparu** | N3 corrigé (`bde7896ef`), non installé |
| Arrêt brutal de CAISSE22 | 30/11 | **disparu** | — |

## 7. Points à suivre

**Sur place (officine)**

1. **Installer un paquet d'integration validé.** La version du 21/11 tourne depuis 16 jours. Le paquet règle N1, la
   balance sur 3 ans, LE5, J28-7, N3 et J30-5.
2. **Copier `rp_recap_reglement_groupe.jrxml`** dans `D:\CONF\LABOREX\REPORTS` du SERVEUR.
3. **Pool** de CAISSE22, CAISSE33 et SERVEURLENOVO ; **CONFIG_POSTE** de CAISSE11.
4. **`SUPPORT_EMAIL`**, et la clé `usermail`, une seule fois dans les paramètres.
5. **Arrêt des 5 caisses le 07/12 à 19:19** : demander ce qui a été fait, et relire l'historique des arrêts des postes.
6. Déplacer la sauvegarde externe de 08:35 et 19:15 hors des heures d'ouverture.
7. Réseau de CAISSE11 (coupures en journée), contrat Orange.

**Code** (chacun : d'abord un test qui échoue, puis la correction, puis la contre-vérification par Codex)

1. Export CSV de l'état de contrôle avec un numéro de BL contenant « / » (§ 3.5).
2. Récapitulatif du règlement de groupe : message lisible si le modèle manque ; le modèle doit suivre le paquet (§ 3.4).
3. PDF de la balance sur une longue période : reprise des mois passés, comme l'analyse (§ 3.3). Mesurer d'abord.
4. NPE de `getUserCaisseData` (§ 6), démarrage du matin (`AppInfoRessource`), journal GRAVE de
   `findByProductAndOrder`.

## 8. Listes finales

### 8.1 Points déjà corrigés

- **N1**, ligne de vente retirée puis modifiée (`StaleObjectStateException`, 500 sur `vente/update/item/vno`), #15,
  #16, #25, #27 : `536b2c0ea`, sur `origin/integration/recette-2026-10-29` ; **non installé** (version installée du
  21/11, 06:14 UTC).
- **Analyse de la balance sur 3 ans** (blocages de 33 s à 1 min, et les lenteurs de caisse et de suggestion qui
  l'accompagnent), #17, #21–#23 (et #18, #19, #20, #24) : `0c9c3dc70` et `95cda6434` (`V7.6.48`), integration ;
  **non installé**.
- **LE5**, comparaison du stock lente, #39 : `d87809888`, integration ; **non installé**.
- **J28-7**, indications EclipseLink au `server.log` : `08f38b2fa`, integration ; **non installé**.
- Aucun événement de la période ne relève des corrections de `origin/PRES-/defauts-support-0712` (`horloge/etat` en
  500, incidents du pool sans poste, alerte « pool irréparable »).

### 8.2 Points non corrigés

- **Export CSV de l'état de contrôle**, BL dont le numéro contient « / » (05/12 09:35 ; #40, #41 en conséquence,
  suspecté) :
  - défaut : le numéro devient un sous-dossier, le fichier n'est pas écrit, 500 et page d'erreur ;
  - code : `src/main/java/bll/commandeManagement/orderManagement.java`, l. 173 et 209 ;
    `fileupload/DownloadFileServlet.java`, l. 96–100 ;
  - test : unitaire sur `ExportEtatCommandeByOrderCSV` avec le numéro `GNA/123` (fichier attendu) ; e2e d'export depuis
    l'écran, avec rapprochement CSV = BL = base.
- **Récapitulatif du règlement de groupe** (07/12 19:06 ; #12) :
  - défaut : modèle `rp_recap_reglement_groupe.jrxml` absent du poste et du dépôt ; erreur avalée, puis redirection vers
    un PDF inexistant ;
  - code : `src/main/webapp/webservices/configmanagement/groupe/ws_rp_recap_reglement_groupe.jsp`, l. 101–107 ;
    `src/main/java/report/reportManager.java`, l. 75 et 85 ;
  - test : e2e, modèle retiré d'une copie de REPORTS → message lisible attendu (aujourd'hui page introuvable) ; modèle
    présent → rapprochement récapitulatif = base.
- **PDF de la balance sur une longue période recalculé en entier** (07/12 19:53, 43 s ; #2–#4 ; suspecté) :
  - code : `src/main/java/rest/BalanceVenteRessource.java`, l. 115–127 ;
    `src/main/java/rest/service/impl/BalanceServiceImpl.java`, l. 392 → `fetchByModeReglements`, l. 1754 ;
  - test : délai du PDF du 01/01 à aujourd'hui sans écran préalable, sur le banc peuplé, avec un plafond ;
    rapprochement PDF = écran = base.
- **Journal GRAVE pour un cas normal de réconciliation de BL** (05/12 09:22–09:25, 8 fois ; `server.log`) :
  - code : `src/main/java/rest/service/impl/CommandeServiceImpl.java`, l. 1479–1490 (l. 1487) ;
  - test : unitaire, produit absent de la commande → `null` et aucune ligne GRAVE au journal.
- **Démarrage du matin** (#28, #29, #42, #43 ; suspecté) :
  - code : `src/main/java/rest/AppInfoRessource.java`, l. 31–32 ;
  - test : délai de la première connexion de 5 postes en même temps sur le banc, avec un plafond.
- **NPE à l'ouverture de « Ouverture / clôture caisse »**, solde de caisse vide (03/12, non revue depuis) :
  - code : `src/main/java/rest/service/impl/BilletageServiceImpl.java`, l. 173 ;
  - test : utilisateur dont la caisse a un solde vide → écran chargé, solde 0 ; cohérence du solde (vide, 0, positif).
