# Providence, journée du 04/12/2026 : analyse des journaux

Analyse faite le 05/12/2026, à partir du dossier `providence_04122026` :

- serveur : `server.log` de Payara et ses 22 rotations du 01/12 au 04/12 (archive `logs.rar`), `SERVEUR.err` et
  `SERVEUR-slow.log` (MariaDB 10.8.5), événements du support (`prestige/support/logs`) ;
- caisse 1 : `server.log` (du 04/12 11:11 au 04/12 20:18) et événements du support ;
- caisse 2 : `server.log` et ses 3 rotations du 04/12, événements du support.

La sauvegarde de base (`BD_PROVIDENCE_BKE_*.rar`) et les fichiers `config/*.properties` n'ont pas été ouverts. Aucune base
n'a été lue. Les noms des utilisateurs et des clients, les numéros et le texte des messages ne sont pas repris.

Les heures sont celles des journaux. Payara écrit en UTC ; en Côte d'Ivoire, c'est aussi l'heure locale.

Statuts :

- « constaté » : visible dans les journaux ;
- « confirmé » : prouvé par un test qui échoue, ou reproduit ;
- « probable » : cohérent avec les pièces, mais pas reproduit ;
- « suspecté » : défaut lu dans le code, sans test.

## 1. Version installée et redémarrages

**Logiciels** : Payara 5.2022.5, JDK 17.0.20 (Adoptium), MariaDB 10.8.5, tampon InnoDB de 4,4 Go.

**Mémoire Java** :

- caisses 1 et 2 : `-Xmx3g` (elles avaient 512 Mo le 02/12) ;
- **serveur : `-Xmx512m`**. L'auto-diagnostic du support le signale à chaque démarrage : « 512 Mo seulement, sous le
  minimum attendu de 1536 Mo ».

**Version de Prestige**

- Jusqu'à 18:08, le serveur tournait sur le build **« 2026-12-02 08:22 UTC »**. C'est la boîte noire de l'arrêt de
  11:54 qui le dit.
- À **18:09**, un nouveau WAR a été envoyé par la console d'administration du serveur. Il a été installé ensuite sur la
  caisse 2 (18:20) et sur la caisse 1 (18:22).
- Son numéro n'est pas écrit dans les journaux. Il contient le relevé TCP vers la base (`job.TrajetBase`, commit
  `cc294ccb4` du 03/12 15:25 UTC, `V8.0.9`) : les ouvertures de connexion sans identification apparaissent dans
  `SERVEUR.err` dès 18:16 depuis le serveur, 18:21 depuis la caisse 2 et 18:23 depuis la caisse 1. C'est donc
  **probablement un build postérieur au 03/12 15:25 UTC**.
- **À confirmer** : l'empreinte SHA-256 du WAR installé.

**Redémarrages du 04/12**

| Heure | Poste | Événement |
|---|---|---|
| 08:11 | caisse 2 | Démarrage du matin (machine éteinte depuis la veille). |
| ~10:50 à 11:11 | caisse 1 | Machine éteinte environ 22 min, puis Payara redémarre à 11:11 (déploiement fini à 11:14). |
| 10:54 à ~11:15 | caisse 2 | Base injoignable (voir C). Payara est relancé à 10:59 ; il met **531 s** à démarrer, car il attend la base 180 s, puis démarre sans migrations. |
| 11:52 | caisse 2 | Payara relancé (démarrage en 45 s). |
| 11:53:08 | serveur | `OutOfMemoryError` (voir A). |
| 11:54:46 | serveur | **Redémarrage de Windows demandé depuis la session** (événement 1074). MariaDB s'arrête proprement à 11:54:53 et repart à 11:55:21 ; Payara répond à 11:56:55. Le support l'a noté « arrêt brutal, mémoire épuisée, ~2 min ». |
| 11:55 | caisses 1 et 2 | Erreurs de pool pendant le redémarrage de MariaDB, puis reprise seule. |
| 18:08 à 18:14:48 | serveur | Retrait puis redéploiement de Prestige. Le déploiement se fige, Payara est tué puis relancé, et Prestige est déployé une seconde fois (voir B). Indisponibilité d'environ **6 min 30 s**. |
| 18:20 | caisse 2 | Redéploiement à chaud, sans redémarrage du domaine. |
| 18:22 | caisse 1 | Redéploiement à chaud, sans redémarrage du domaine. |
| 20:04 / 20:17 | caisse 1 | Arrêt, puis redémarrage. |
| 20:07 / 20:13 | caisse 2 | Arrêt, puis redémarrage. |

## 2. En bref

| Sujet | 04/12 | Gravité | Statut |
|---|---|---|---|
| Mémoire du serveur saturée : 92 à 98 % de 512 Mo toute la journée, **16 `OutOfMemoryError`**, redémarrage de Windows à 11:54 | 16 OOM (23 le 02/12, 12 le 03/12) | **haute** | constaté |
| Paquet des scripts d'écran (`EcransScriptsRessource`) : il n'a jamais pu se construire sur le serveur, et chaque essai sature la mémoire | 2 OOM au démarrage, au moins 2 à l'ouverture d'une page | **haute** | constaté ; défaut suspecté |
| Relevé TCP vers MariaDB toutes les 2 min (`TrajetBase`) : 486 ouvertures du port 3306 sans identification en 2 h. C'est le même mécanisme que le blocage J30-1 de la capitale | 972 lignes, soit 93 % de `SERVEUR.err` | **haute (risque)** | constaté ; blocage non observé |
| Afficheur client : une ligne GRAVE par caractère envoyé, jusqu'à 40 par affichage. Il explique les rotations du journal de la caisse 2 | 13 840 (serveur), 12 120 (caisse 2), 1 320 (caisse 1) | moyenne | constaté |
| Redéploiement de 18:08 : déploiement figé, Payara tué, 3 erreurs 500 au redémarrage | ~6 min 30 s sans Prestige sur le serveur | moyenne | constaté |
| Coupure entre 10:53 et ~11:15 : caisse 1 éteinte, caisse 2 sans base, serveur sans internet | ~20 min sans ventes à la caisse 2 | moyenne | constaté ; cause probable |
| SMS Orange : contrat expiré (`POL0001`) | 0 SMS envoyé, 6 refus | moyenne | constaté |
| Pools des 3 postes sans vérification ni délais, `SUPPORT_EMAIL` vide | signalés à chaque démarrage | moyenne | constaté |
| MariaDB : plantage, table corrompue, interblocage, connexion refusée | **aucun** le 04/12 ; 1 interblocage le 03/12 (`t_rum`) | basse | constaté |
| Requêtes lentes MariaDB (`SERVEUR-slow.log`) | **aucune** depuis le 30/11 | — | constaté |
| Double demande de clôture | 2, bien traitées (aucune vente encaissée deux fois) | — | constaté |

Activité du jour : 102 ouvertures du tableau de bord (56 ms au plus), 4 entrées en stock de BL (150 lignes en 1,4 s au
plus), 21 lignes ajoutées par rapprochement de BL, des ventes et des clôtures sur les deux caisses. L'absence d'autres
erreurs ne vient donc pas d'une journée vide.

## 3. Points relevés, du plus important au moins important

### A. Serveur : mémoire Java de 512 Mo saturée, 16 `OutOfMemoryError` (constaté ; gravité haute)

**Ce qu'on voit**

- Le serveur reste entre 87 et 98 % de 512 Mo du 04/12 00:10 à 19:05. Le support a envoyé 56 alertes, une toutes les
  15 min jusqu'à 11:40.
- La boîte noire de 11:54 donne la mémoire relevée toutes les 2 min : de 458 à 503 Mo sur 512. Le processeur est
  presque au repos (0,1 à 0,7 %). La machine a encore 4,3 à 5,1 Go de mémoire libre.
- Il n'y a pas de journal du ramasse-miettes (pas d'option `-Xlog:gc`). Une JVM pleine à 95 % passe son temps à
  ramasser : c'est ce qui explique les lenteurs B et G.
- Les 16 `java.lang.OutOfMemoryError: Java heap space` :
  - **API REST**, journalisées par `filter.SupportExceptionMapper` : 07:46, 07:56, 08:30, 11:53, 14:01 (2 fois),
    18:15, 18:17 (2 fois), 18:30, 18:54, 19:12, 19:15 et 20:07 ;
  - **préchauffage** des scripts d'écran (fil `prechauffage-scripts-ecrans`) : 11:57:04 et 18:14:48, juste après les
    deux démarrages.
- Trois piles d'appel sont complètes. Elles passent toutes par `rest.EcransScriptsRessource.construire` (ligne 186),
  ou par `chaine` (ligne 206), sous `scripts()` (ligne 76) ou `prechauffer()` (ligne 102). Les autres OOM n'ont pas de
  pile : la JVM les lève sans pile quand elle n'a plus de mémoire. Leur origine est donc **probablement** la même.
- Le message « Scripts des ecrans prepares » n'apparaît **jamais** sur le serveur entre le 01/12 et le 04/12. Il
  apparaît à chaque démarrage des caisses, qui ont 3 Go : paquet de 2,5 Mo compressé, construit en 2 à 11 s.

**Cause dans le code**

- `EcransScriptsRessource.construire` assemble les 1 123 fichiers de `general/app`, soit 16 Mo de JavaScript.
  - Elle réserve un `StringBuilder` de 16 M caractères, qui grandit au-delà.
  - Puis `toString()` fait une copie complète, `getBytes(UTF-8)` une autre, et le gzip une troisième.
  - Le pic dépasse 100 Mo. Sur un tas de 512 Mo déjà occupé à 470 Mo, cela ne passe pas.
- Le paquet n'est gardé que s'il a été construit. Après un échec, `lot` reste vide : **chaque nouvelle ouverture de
  `index.jsp` sur le serveur relance la construction**, et donc un nouvel OOM.
- L'écran se replie bien sur le chargement fichier par fichier (`scripts-groupes.js`). Mais l'OOM peut frapper
  n'importe quel autre fil au même moment : vente, minuterie, envoi de SMS.
- À 11:53, l'utilisateur a fini par redémarrer Windows.
- Ce n'est pas une régression du 04/12. Le serveur a eu 23 OOM le 02/12 et 12 le 03/12, dès l'installation du build du
  02/12.

**Gravité** : haute. Le serveur porte la base, et un OOM peut interrompre une opération en cours.

**Défaut** : suspecté. Le code se comporte ainsi par lecture, mais aucun test ne le reproduit encore.

### B. Redéploiement de 18:08 sur le serveur : déploiement figé, Payara tué, erreurs 500 (constaté ; gravité moyenne)

- **18:08:20** : Prestige est retiré. Six `ThreadLocal` ne sont pas libérés (commons-collections, JasperReports,
  jsoup) : l'ancien chargeur de classes reste donc en mémoire.
- **18:09:04** : le WAR est envoyé par la console d'administration. Le déploiement s'arrête après l'enregistrement des
  EJB, à 18:09:53 : plus aucune ligne pendant 2 min 45 s. C'est **probablement** la saturation de la mémoire de 512 Mo,
  qui contient encore l'ancienne application.
- **18:12:38** : Payara est relancé. Avant cela, aucun arrêt propre n'est journalisé, et MariaDB note 5 connexions du
  serveur coupées net à 18:12. Le processus a donc été tué.
- **18:12:56 à 18:13:04** : `Error while installing policy provider: PolicyWrapper not found` puis `MultiException`
  au démarrage du conteneur web. Résultat : **3 erreurs 500** sur `/prestige/security/index.jsp`.
  - C'est le même symptôme que celui de la note « politique JACC figée au redéploiement » : une page demandée pendant
    que Payara démarre, avant que Prestige soit déployé.
- **18:14:48** : Prestige est déployé (84 s). Le préchauffage des scripts finit aussitôt en OOM (point A).
- **18:22:46 à 18:22:48** : 5 erreurs « HTTP 503 Prestige indisponible » d'un même poste (modules MOBILE, VENTE et
  STOCK). Elles tombent pendant le redéploiement à chaud de la caisse 1 (fini à 18:23:03). C'est **probablement**
  ce poste-là qui était appelé.

### C. Coupure de 10:53 à ~11:15 (constaté ; cause probable : coupure de courant ou de réseau)

**Ce qu'on voit**

- **10:53** : MariaDB coupe les 8 connexions de la caisse 1, qui s'éteint (« Extinction normale de la machine,
  indisponibilité ~22 min »).
- **10:54** : MariaDB coupe les 8 connexions de la caisse 2. Côté caisse 2, à 10:54:51 : « Communications link
  failure », la dernière réponse datant de 51 s.
- **10:55 à 11:15** : la caisse 2 ne peut plus ouvrir de connexion (« The driver has not received any packets »). Ses
  ventes sont impossibles pendant ce temps.
- **10:54:08** : le serveur ne résout plus `api.orange.com` (`UnknownHostException`) : il n'a plus d'internet.
- Au même moment, sur le serveur, `NotificationJob` (SMS de point d'activité) puis `SupportEventServiceImpl.record`
  tombent sur une connexion de pool **inutilisée depuis 143 648 s (40 h)** et fermée depuis longtemps par MariaDB.
- MariaDB, elle, ne s'est pas arrêtée.

**Ce qu'on en tire**

- La cause est **probablement** une coupure de courant ou de réseau qui a touché la caisse 1, le commutateur et la
  box. Le serveur et MariaDB sont restés en marche, peut-être grâce à un onduleur.
- La connexion périmée du serveur vient des pools **sans vérification avant emploi**. L'auto-diagnostic le signale sur
  les 3 postes : « vérification désactivée, délai de connexion absent, délai de lecture absent, tcpKeepAlive non ».

**Défaut annexe** (constaté, déjà corrigé dans le code d'intégration)

- `PoolReparation` a annoncé « MariaDB ne répond pas : Hôte **127.0.0.1**, port 3306 » à 10:55 et 11:12, alors que la
  caisse 2 vise le serveur.
- Avec le build du 02/12, l'adresse du pool n'était pas lue dans `domain.xml`, et la valeur par défaut
  `127.0.0.1:3306` était annoncée et testée à la place.
- Le commit `cc294ccb4` (03/12) lit désormais l'adresse dans l'URL du pool. Le build de 18:09 l'applique : ses
  relevés atteignent bien MariaDB depuis CAISSE1 et CAISSE2.

### D. Relevé TCP vers MariaDB toutes les 2 min : `SERVEUR.err` inondé, risque de blocage des postes (constaté ; défaut suspecté ; gravité haute)

**Ce qu'on voit**

- Depuis le déploiement de 18:14, `SERVEUR.err` reçoit toutes les 2 min, pour chaque poste, 3 paires de lignes :
  « Aborted connection … db: 'unconnected' user: 'unauthenticated' (Got an error reading communication packets) » et
  « This connection closed normally without authentication ».
- Cela fait **486 connexions sans identification entre 18:16 et 20:10** : 174 depuis le serveur, 153 depuis la
  caisse 1, 159 depuis la caisse 2. C'est 972 des 1 042 lignes du 04/12.

**Cause dans le code**

- `job.SupportWatchdog.battement()` tourne toutes les 2 min (`@Schedule minute="*/2"`). Il appelle
  `job.TrajetBase.tcpVersLaBaseMs()`, qui ouvre 3 sockets TCP vers le port de MariaDB (`ESSAIS = 3`) et les referme sans
  s'identifier.
- C'est **le mécanisme exact de J30-1 à la capitale (29-30/11)** : MariaDB compte chaque ouverture sans identification
  comme une erreur de connexion.
- Au-delà de `max_connect_errors` sans connexion réussie depuis le même hôte, MariaDB bloque l'hôte (« Host … is
  blocked because of many connection errors »). Payara ne peut alors plus ouvrir de connexion.
- Le relevé réseau de l'officine avait été corrigé pour ne plus toucher le port 3306 (commit `f865c3515`). Le relevé du
  watchdog réintroduit la même sonde dans Prestige, sur les 3 postes, **y compris le serveur lui-même**.

**Ce qui n'a pas été observé** : aucun blocage en 2 h, aucune erreur 1129 dans les journaux. La valeur de
`max_connect_errors` de ce serveur n'est pas connue.

**Défaut** : suspecté. C'est une régression probable de J30-1, à prouver par un test.

### E. Afficheur client : une ligne GRAVE par caractère, d'où les 3 rotations du journal de la caisse 2 (constaté ; gravité moyenne)

**Ce qu'on voit**

- `util.Afficheur` écrit « This port appears to have been shutdown or disconnected. » au niveau GRAVE :
  - 13 840 fois sur le serveur (et déjà 16 280 le 02/12, 20 800 le 03/12) ;
  - 12 120 fois sur la caisse 2, de 18:21 à 20:07 ;
  - 1 320 fois sur la caisse 1, de 18:48 à 19:47.
- Ces lignes arrivent par rafales de 40, en moins de 20 ms : il n'y a donc pas de lenteur. Le serveur en a 346, la
  caisse 2 en a 306.

**Cause dans le code**

- `UserServiceImpl.afficheur` (connexion, fermeture de caisse), `SalesServiceImpl` (lignes 5948 et 5963) et
  `GenerateTicketServiceImpl` envoient chacun 2 lignes de 20 caractères à l'afficheur.
- `Afficheur.affichage` appelle `communique` pour chaque caractère. Si le port est fermé, `communique` journalise
  `SEVERE`, ferme le port, et recommence au caractère suivant. Cela fait 40 lignes d'environ 260 octets par affichage.

**Pourquoi les caisses ont commencé à 18:21**

- C'est juste après leur **redéploiement à chaud**. À 18:21:12 (caisse 2) et 18:48:12 (caisse 1), on lit
  `FileNotFoundException …\Temp\jSerialComm\2.11.0\jSerialComm.dll (le fichier est utilisé par un autre processus)`,
  dans `Afficheur.getPort` (ligne 42).
- La bibliothèque native est encore tenue par l'ancien chargeur de classes : c'est le cas déjà noté « redémarrer le
  domaine après redéploiement ». Le port reste inutilisable jusqu'au redémarrage de 20:13 ; après celui-ci, aucune
  erreur.

**Sur le serveur**

- Les erreurs continuent après le redémarrage complet de Windows à 11:55. L'afficheur y est donc réellement absent ou
  mal déclaré.
- `KEY_ACTIVATE_DISPLAYER` = 1, avec un port COM renseigné, mais pas d'afficheur branché.

**Les 3 rotations du journal de la caisse 2** (rotation à 2 Mo)

| Rotation | Ce que contient le fichier qui se ferme |
|---|---|
| 10:56:51 | Le fichier couvrait du 29/11 au 04/12. C'est une rotation normale, au bout de 5 jours. |
| 18:26:58 | 7 h 30 : coupure de 10:54 (pool, base et EJB en échec : 38 %), trois démarrages et un déploiement (34 %, dont 13 % d'avertissements « certificat SSL expiré » répétés à chaque démarrage), afficheur (15 %). |
| 19:13:58 | **47 minutes d'afficheur à 100 %.** |
| fichier courant (19:13 à 20:14) | Afficheur à 80 %, jusqu'au redémarrage de 20:13. |

**Conséquence** : la caisse 2 a écrit 3,2 Mo de lignes inutiles en 1 h 50. Sur le serveur, l'historique tient moins
d'une journée : 3 rotations le 04/12, 22 fichiers entre le 01/12 et le 04/12.

### F. SMS : contrat Orange expiré, aucun SMS envoyé (constaté ; gravité moyenne, exploitation)

- **6 essais le 04/12, tous refusés** :
  - SMS de point d'activité à l'administrateur, à 10:54, 18:00, 19:00 et 20:00 (serveur) ;
  - fermetures de caisse, à 19:47 (caisse 1) et 20:07 (caisse 2).
- Détail des refus :
  - 10:54 : `NO_TOKEN`, car il n'y avait plus d'internet (point C) ;
  - les 5 autres : `http=403, code=POL0001` (« Expired contract »).
- Le 03/12 aussi : 1 refus `POL0001`, plus 1 `UnknownHostException` à la caisse 1 à 19:40.
- **Il faut renouveler le forfait Orange.** Aucun envoi WhatsApp n'apparaît dans ces journaux.
- `NotificationImpl` : « Aucune adresse mail d'officine configurée (clé usermail) » (4 fois sur le serveur, 1 fois par
  caisse).
- `SUPPORT_EMAIL` est vide : aucun incident critique n'est signalé par courriel.

### G. Lenteurs (constaté)

| Heure | Poste | Appel | Durée | Contexte |
|---|---|---|---|---|
| 07:39:50 | serveur | `GET commande/bon/items/…` (`limit=9999`) | 5,8 s | Mémoire à 93 %. |
| 14:02:04 | serveur | `POST extranet/comptes/DPCI/connexion` | 5,3 s | 30 s après deux OOM (14:01:33 et 14:01:48). |
| 18:21:30 | caisse 2 | `POST user/auth` | 18,8 s | Première connexion après le redéploiement à chaud de 18:20:41. |
| 18:46:03 | caisse 2 | `POST vente/net/vno`, 2 fois | 10,5 s chacun | Deux demandes simultanées (calcul du net d'une vente au comptant), finies à la même milliseconde. Cela fait penser à une attente de verrou. Rien d'autre au journal à ce moment : **cause non établie**. |
| 11:08 | caisse 2 | Démarrage de Payara | 531 s | Attente de la base pendant la coupure. |

- **MariaDB** : `SERVEUR-slow.log` ne contient que ses deux en-têtes (30/11 et 04/12 11:55). Aucune requête n'a dépassé
  `long_query_time`.
- **Tableau de bord** : 11 à 56 ms. **Entrée en stock d'un BL de 150 lignes** : 1,4 s.

### H. MariaDB (`SERVEUR.err`)

- **Plantage** : aucun. Le seul arrêt est l'arrêt normal de 11:54:53, demandé par Windows (`SERVICE_CONTROL_SHUTDOWN`)
  au redémarrage de la machine. Reprise à 11:55:21.
- **Tables corrompues** : aucune. **Connexions refusées** (`Too many connections`, accès refusé) : aucune.
- **Interblocages** : aucun le 04/12.
  - Le 03/12 à 18:40:38, un interblocage a eu lieu sur `t_rum` : deux insertions multiples (`INSERT … ON DUPLICATE
    KEY UPDATE`) du même poste, avec les mêmes clés dans un ordre différent.
  - Cause dans le code : `RumService` remplit une `LinkedHashMap`, dans l'ordre reçu du navigateur. Il suffirait de
    trier les clés (`TreeMap`).
  - Défaut suspecté, gravité basse : ce n'est que de la mesure, et une seule occurrence.
- **Connexions coupées** (« Got an error reading communication packets ») :

| Heure | Hôte | Nombre | Cause |
|---|---|---|---|
| 10:53 | DESKTOP-7T9IG04 (caisse 1) | 8 | Coupure (point C). |
| 10:54 | DESKTOP-2JB62CQ (caisse 2) | 8 | Coupure (point C). |
| 11:54 | localhost | 8 | Redémarrage de Windows. |
| 18:12 | localhost | 5 | Payara tué (point B). |
| 20:04 | CAISSE1 | 8 | Arrêt de la caisse 1. |
| 20:07 | CAISSE2 | 8 | Arrêt de la caisse 2. |
| 18:16 à 20:10 | localhost, CAISSE1, CAISSE2 | 486 (972 lignes) | Relevé TCP (point D). |

- Les caisses changent de nom dans `SERVEUR.err` après le redémarrage de MariaDB de 11:55 : DESKTOP-… avant, CAISSE1
  et CAISSE2 après. Les machines ont **probablement** été renommées, ou bien c'est le cache des noms de MariaDB qui a
  été vidé. Ce n'est pas un défaut.

### I. Bruit de journal, sans effet sur les données (constaté ; gravité basse)

| Message | Nombre | Classe | Cause dans le code |
|---|---|---|---|
| `NoResultException: No entity found for query` | 21 (10:34 à 18:43) | `CommandeServiceImpl.findByProductAndOrder` (l. 1486), appelé par `addLigneReconciliee` (l. 1879) | Cas normal : la ligne n'existe pas encore dans la commande, et elle est créée. L'exception est journalisée `SEVERE`. |
| « FATAL ERROR … Impossible de creer un code article pour le grossiste sélectionné » | 23 | `bll.configManagement.familleGrossisteManagement.create` | Ce message est posé **avant** l'essai. Il est remplacé par « Opération effectuée avec succès », mais il reste au journal. |
| `NoResultException: getSingleResult() did not retrieve any entities` | 1 (17:20) | `SnapshotManager.SaveMouvementPrice` (l. 1428), à l'enregistrement d'une fiche article | Premier changement de prix du jour pour cet article : cas normal, journalisé par `printStackTrace`. |
| « The SSL certificate has expired » | 114 (serveur), 95 (caisse 1), 114 (caisse 2) | Payara | Racines expirées dans `cacerts.jks`. Environ 250 Ko par démarrage. |
| `HHH015007` (métamodèle), SLF4J NOP, avertissement Jersey `findAllClients` | à chaque démarrage | Hibernate, Jersey | Connu, sans effet. |
| `Connection reset by peer` à l'écriture d'une réponse | 1 (20:01:24, serveur) | Jersey | Le navigateur a quitté la page avant la réponse. |
| « Double demande de clôture » | 2 (18:28 caisse 2, 19:12 caisse 1) | `SalesServiceImpl` (l. 3257 à 3275) | Second clic sur une vente déjà encaissée : succès rendu **sans rien rejouer**. Comportement attendu. |
| « Purge du relevé journalier annulée : aucun relevé récent » | 2 | `StockSnapshotPurgeService` | Relevé journalier désactivé (`Daily stock disabled`) : la purge se retient. Comportement attendu. |

## 4. Événements du support (SMS, MOBILE, VENTE, STOCK, PERFORMANCE, SERVEUR, COMMANDE)

| Heure | Poste | Module | Événement |
|---|---|---|---|
| 00:10 | serveur | SERVEUR | Mémoire JVM à 92 % (475 Mo sur 512). |
| 04:15 | serveur | COMMANDE | Contrôle de nuit `SUGGESTION_SANS_DETAIL` : 3 suggestions « pending » sans aucune ligne, toutes nouvelles. |
| 07:39 | serveur | PERFORMANCE | `commande/bon/items` en 5,8 s. |
| 11:56 | serveur | SERVEUR | Arrêt brutal, cause « mémoire épuisée », ~2 min d'arrêt. En réalité, c'est un redémarrage de Windows demandé après l'OOM de 11:53. |
| 14:02 | serveur | PERFORMANCE | Connexion à l'extranet DPCI en 5,3 s. |
| 18:21 | caisse 2 | PERFORMANCE | `user/auth` en 18,8 s. |
| 18:22 | serveur | MOBILE (2), VENTE (2), STOCK (1) | Échecs AJAX « 503 Prestige indisponible » d'un même poste, pendant les redéploiements (point B). |
| 18:28 | caisse 2 | VENTE | Double demande de clôture, bien traitée. |
| 18:46 | caisse 2 | PERFORMANCE | 2 fois `vente/net/vno`, en 10,5 s chacun. |

- **SMS** : pas d'événement le 04/12. Les refus Orange sont au journal de Payara (point F). Le seul événement SMS du
  mois date du 03/12 19:40 à la caisse 1 (`UnknownHostException`).
- **Ventes en attente** : 2 ventes de la veille archivées puis supprimées par le traitement automatique ; les autres
  passages en ont trouvé 0.
- **Mêmes constats les 02 et 03/12** :
  - les deux caisses ont eu des OOM le 02/12, quand elles avaient encore 512 Mo ;
  - le support a noté des arrêts forcés le matin du 03/12 ;
  - l'auto-diagnostic a relevé 2 anomalies par caisse le 03/12 (`SUPPORT_EMAIL`, pool).

## 5. Corrections proposées, par priorité

1. **Exploitation, au plus tôt, sur le serveur**
   - Passer la mémoire Java de 512 Mo à 2 Go : `asadmin delete-jvm-options -Xmx512m` puis
     `asadmin create-jvm-options -Xmx2048m`. La machine a plus de 4 Go libres.
   - Ajouter `-XX:+HeapDumpOnOutOfMemoryError` et un journal du ramasse-miettes (`-Xlog:gc*:file=…`).
   - Redémarrer le domaine.
   - Sur les 3 postes : `outils\officine\1-configurer-payara.ps1 -PoolSeulement -Redemarrer`. Cela ajoute la
     vérification avant emploi, `connectTimeout`, `socketTimeout` et `tcpKeepAlive`.
2. **Code : relevé TCP du watchdog (`job.TrajetBase`)**
   - Ne plus ouvrir de socket brut vers le port de MariaDB. Mesurer le trajet par le pool (le `SELECT 1` de
     `ServeurVieService` le fait déjà), ou par le port de Payara du serveur, comme le relevé réseau corrigé pour J30-1.
   - Test : faire échouer d'abord un test qui compte les connexions non identifiées pendant N battements (attendu : 0).
3. **Code : paquet des scripts d'écran (`rest.EcransScriptsRessource`)**
   - Le construire en flux : chaque fichier est écrit directement dans un `GZIPOutputStream` et dans un `MessageDigest`,
     sans `StringBuilder` de 16 M caractères, sans `toString()`, sans `getBytes()`. La version brute ne sert qu'aux
     navigateurs sans gzip : la produire à la demande, ou la refuser.
   - Ne pas le construire si `Runtime.maxMemory()` est sous un seuil, par exemple 1 Go.
   - Après un échec, ne pas relancer la construction à chaque connexion : garder l'échec en mémoire et répondre 404,
     pour que l'écran se replie sur le chargement fichier par fichier, ce qui marche déjà.
   - Tests :
     - cohérence : le contenu est identique, octet pour octet, à celui de l'assemblage actuel, sur l'arborescence
       réelle ;
     - mémoire : la construction avec un tas limité ne lève plus d'OOM ;
     - bilan : un échec ne déclenche pas de seconde construction.
4. **Code : afficheur (`util.Afficheur`)**
   - Vérifier `openPort()` et `isOpen()` avant d'écrire, et abandonner tout l'affichage dès le premier échec, au lieu
     de 40 essais.
   - Journaliser une seule ligne `WARNING` par période (par exemple 1 par heure).
   - Si le port n'existe pas, désactiver l'afficheur jusqu'au prochain démarrage.
   - Étudier l'option de jSerialComm qui donne un nom unique à la DLL extraite, pour que le redéploiement à chaud ne
     bloque plus le port (à vérifier pour la version 2.11.0).
   - En attendant, sur le serveur : `KEY_ACTIVATE_DISPLAYER` à 0, puisqu'aucun afficheur n'y est branché.
5. **Procédure de mise à jour**
   - Toujours redémarrer le domaine après un redéploiement (jSerialComm, politique JACC). Sur le serveur, arrêter le
     domaine, déployer, puis démarrer, plutôt que redéployer à chaud avec 512 Mo.
6. **Exploitation**
   - Renouveler le forfait SMS Orange (`POL0001`).
   - Renseigner `SUPPORT_EMAIL` et l'adresse mail de l'officine (`usermail`).
7. **Code, priorité basse**
   - Ramener au niveau `FINE` les cas normaux journalisés en erreur : `findByProductAndOrder`, `SaveMouvementPrice`, le
     message préalable de `familleGrossisteManagement.create`.
   - Trier les clés de `RumService` (interblocage `t_rum` du 03/12).
   - Retirer de `cacerts.jks` les certificats racine expirés : environ 250 Ko de journal par démarrage.
   - Augmenter la taille de rotation de `server.log` sur le serveur : 22 fichiers de 2 Mo en 4 jours.

## 6. À vérifier

- L'empreinte SHA-256 du WAR installé à 18:09, et le commit dont il vient.
- `SHOW GLOBAL VARIABLES LIKE 'max_connect_errors'` et `SHOW GLOBAL STATUS LIKE 'Aborted_connects'` sur le serveur,
  en lecture seule, par l'officine : cela mesure l'écart avant un blocage des postes par le relevé TCP.
- La cause de la coupure de 10:53 : courant (onduleur du serveur ?) ou réseau (commutateur, box).
- Les deux `vente/net/vno` de 10,5 s à 18:46 sur la caisse 2. Le `SlowRequestFilter` ne donne pas le détail. Un relevé
  des verrous (`information_schema.innodb_lock_waits`) au moment d'une lenteur permettrait de conclure.
