# Capitale, du 02/12 au 04/12/2026 (surtout le 04/12) : analyse des journaux

Analyse faite le 05/12/2026, à partir du dossier `CAPITALE_04122026` :

- les `server.log` et `gc.log` des 7 Payara ;
- les événements du support (`event-*.log`) et les fichiers du surveillant (`watchdog`) ;
- `journal_support_20261204.xls` (généré le 04/12 à 23:31) ;
- `journal_mariadb.rar` : `SERVEURHP.err` et `SERVEURHP-slow.log` (MariaDB 10.8.5), extraits hors du projet ;
- la capture d'écran du 04/12 à 09:01.

Aucune base n'a été lue ni modifiée. Le texte des messages, les noms des patients, des clients et des utilisateurs ne
sont pas repris. Le document « certificat » joint au dossier n'a pas été ouvert : il est hors sujet et peut contenir
des données de santé.

Correspondance des dossiers et des postes (d'après les URL, les IP et les journaux MariaDB) :

| Dossier | Poste | Adresse |
|---|---|---|
| `SERVEUR` | SERVEURHP (MariaDB et Payara principal) | — |
| `CAISSE1` | poste « SERVEUR » | 192.168.1.81 |
| `CAISSE5` | CAISSE5 | 192.168.1.69 |
| `CAISSE2` à `CAISSE6` | caisses 2 à 6 | — |

Heures : celles des journaux (UTC, qui est aussi l'heure locale de l'officine).

Statut :

- « constaté » : visible dans les journaux ;
- « confirmé » : prouvé par un test ou reproduit ;
- « suspecté » : cohérent avec les pièces et le code, mais pas reproduit.

## 1. La version installée et les redémarrages

**Version** : les 7 postes tournent toujours sur le build **« 2026-12-02 04:12 UTC »**. On le voit dans les fichiers du
surveillant (`version=`) et dans chaque ligne du journal du support. Aucun déploiement n'a eu lieu le 03/12 ni le 04/12.

Conséquence : **aucune correction faite depuis le 02/12 n'est installée**, en particulier :

- les polices dans le WAR (`4639585fb`, fusion `3b7116bb7`) ;
- le client assuré sans principale (`2a5886ce8`, fusion `2322e8f89`) ;
- `OGrid is undefined` des étiquettes (`564203bce`) ;
- la disposition du tableau de bord (`4b29edf3d`).

La question du 02/12 reste ouverte : quel WAR exact a été installé (empreinte SHA-256) ?

**Redémarrages du 03/12 et du 04/12**

| Poste | Moment | Cause selon le surveillant | Lecture |
|---|---|---|---|
| CAISSE4, CAISSE5, CAISSE6 | 03/12, arrêt à 08:36, reprise à 08:41–08:42 | coupure de courant (Windows, événement 41 Kernel-Power) | constaté ; CAISSE4 avait perdu la base 1 min avant (3 `Communications link failure`, 08:35:42–08:36:24) |
| CAISSE2 | 03/12 à 20:10, reprise le 04/12 à 07:01 (~651 min) | « arrêt forcé, sans erreur visible » | fermeture du soir sans arrêt propre du serveur |
| CAISSE6 | 04/12, reprise à 07:55 (~3 min) | « extinction normale de la machine » | démarrage du matin, classé à tort en incident |
| CAISSE2 | 04/12 à 20:26, reprise à 21:01 (~35 min) | « arrêt forcé, sans erreur visible » | même cas que la veille |

Les autres postes n'ont pas redémarré depuis le 02/12 :

- SERVEURHP depuis le 02/12 à 06:17 ;
- le poste SERVEUR depuis 07:16 ;
- CAISSE3 depuis 07:09.

MariaDB n'a pas redémarré depuis le 02/12 à 06:16.

Les « connexions coupées » de MariaDB du 03/12 entre 10:34 et 10:37 (CAISSE4, 5, 6 et 192.168.1.61) arrivent **2 h
après la coupure de courant**. C'est le délai du maintien de connexion TCP de Windows : MariaDB ferme alors les
connexions des postes éteints brutalement. Ce n'est pas un nouvel incident.

**Activité** : il y a eu de l'activité sur tous les postes le 04/12. Par exemple :

- 1 661 lignes de journal pour CAISSE4 et 1 259 pour CAISSE5 ;
- des entrées de BL et des ventes ;
- un tableau de bord consulté.

Seule CAISSE3 est presque inactive : 6 lignes le 03/12 et 158 le 04/12. L'absence d'erreurs ne vient donc pas d'une
journée vide.

## 2. En bref

| Sujet | 01/12 | 02/12 | 03/12 | 04/12 | Statut |
|---|---|---|---|---|---|
| Interblocages MariaDB | 28 | 0 | 0 | **1** (17:01, rattrapé par la reprise) | constaté |
| Attentes de verrou de 50 s | oui | 3 (00:10–00:12, avant `V7.6.51`) | 0 | 0 | constaté |
| Ventes en attente de la veille retirées | — | — | 4, sans attente | 3, sans attente | constaté |
| Requêtes SQL de plus de 2 s, entre 07:00 et 21:59 | 41 | 11 | 6 | 27, dont 18 à 20 h (CAISSE5) | constaté |
| Requête SQL la plus lente en journée | — | 2,6 s | 2,8 s (rappels d'habitude, 07:13) | **9,6 s** (tableau de bord, 14:15) | constaté |
| Requêtes HTTP de plus de 5 s | plusieurs | plusieurs (dont 40 s à 09:21) | 2 | 3 (7,0 s, 8,6 s et 15,4 s) | constaté |
| Blocages signalés (`event-BLOCAGE`) | 1 | 1 | **0** | **0** | constaté |
| Déconnexions de plus de 5 s | 1 et plus | 1 | **2** | 0 | constaté, cause non établie |
| Erreurs d'écran | — | 1 | 1 | 3 | constaté |
| Plantages Java côté métier (hors bruit) | — | NPE du client assuré (×4) | 0 | NPE du montant de commande (×2) | constaté |
| Pause GC la plus longue | — | — | 0,46 s | 0,46 s (SERVEURHP, GC forcé chaque heure) | constaté |

**Conclusion** : la journée du 04/12 est saine sur l'essentiel.

- Pas de blocage, pas d'attente de verrou, un seul interblocage, rattrapé sans erreur visible.
- Pas de pression mémoire.
- Les lenteurs restantes viennent d'écrans de **statistiques sur de longues périodes** (tableau de bord sur 11 mois,
  articles vendus sur 5 mois, ventes terminées sur 27 mois). Il reste aussi deux traitements lents par conception :
  la facturation des groupes et le traitement des suggestions réserve.

## 3. Ce qui a changé depuis l'analyse du 02/12

| Point du 02/12 | État au 04/12 |
|---|---|
| **A. PDF réserve, police absente (CAISSE5)** | Aucun échec le 03 et le 04 : pas de PDF de la réserve sur CAISSE5. Corrigé sur integration, **non installé** : le défaut reste présent sur CAISSE5. |
| **B. Ventes en attente : attente de 50 s** | **Résolu en pratique** par `V7.6.51`. Le passage de **06:10** a retiré 4 ventes le 03/12 et 3 le 04/12, sans attente de verrou ni ligne « expiration ». Le retrait se fait à 06:10, et non à 07:10 comme annoncé. |
| **C. NPE du client assuré (CAISSE4)** | Pas revu. Corrigé sur integration, **non installé**. Les 48 clients concernés restent exposés tant que le paquet n'est pas installé ou que le script de reprise n'est pas lancé (après accord). |
| **C bis. Déconnexion lente** | **Toujours présente**. Le 03/12 à 09:19 : 8,2 s, une seule tentative, HTTP 200 (relevé à la connexion suivante, à 09:39). Le 03/12 à 15:24 : plus de 5 s (« poste MULTI »). Aucune le 04/12. Rien dans les journaux à ces minutes : pas de SQL lent, pas de pause GC, pas de ligne serveur. **Cause toujours non établie.** |
| **D. Facturation des groupes lente** | **Toujours présente** : 20,5 s le 03/12 à 19:03 (CAISSE5). La cause est maintenant lue dans le code (§ 4, L2). |
| **E. SMS Orange** | Toujours refusés : `POL0001` (contrat expiré), 6 fois du 03/12 10:23 au 04/12 20:16 ; une fois `HTTP_401` (jeton expiré) le 03/12 à 15:00 ; envois suspendus 60 min le 03/12 à 20:25. Mis de côté. |
| **F. Ticket non imprimé sur SERVEURHP** | **Toujours présent**, et plus seulement pour le ticket Z : 4 **tickets de vente** non imprimés le 04/12 (10:26, 10:44, 10:46, 11:14). Les ventes sont bien enregistrées. |
| **G. `OGrid is undefined` (étiquettes)** | **Revu** le 03/12 à 14:37 (`addBis.js:446`). Corrigé sur integration le 04/12, **non installé**. Une erreur de la même famille apparaît sur un autre écran (§ 6). |
| **H. Petits points** | La protection après plusieurs mots de passe faux a joué 14 fois en 3 jours (dont une fois depuis CAISSE2 elle-même). Contrôles de nuit stables, aucun nouveau cas : 500 commandes sans ligne (plafond de l'échantillon), **271** lots périmés non marqués (274 le 02/12), 10 dossiers de règlement sans détail, 1 vente sans mouvement de caisse (09/09). |

Autres changements :

- **Le journal du support a été purgé à la main** le 03/12 à 01:02, par le compte support : 59 événements. Les
  comparaisons avec le 02/12 reposent donc sur les journaux des serveurs, pas sur le fichier xls.
- **La capture de 09:01** montre le tableau de bord avec une zone vide à droite des cartes. Les chiffres affichés sont
  cohérents entre eux : parts en % = montant / total, HT + TVA = TTC par taux, total TVA 18 % = 18 % du HT. La disposition
  est corrigée sur integration (`4b29edf3d`, plan 04/12 point 8), mais **pas installée**.

## 4. Erreurs groupées par cause (02/12 au 04/12)

Les lignes de code renvoient au code installé (`b3e3fcfc5`) de `D:\projet\p3\prestige-integration`.

| # | Erreur | Nombre | Heures | Poste | Classe / méthode | Cause dans le code | Gravité | Statut |
|---|---|---|---|---|---|---|---|---|
| L1 | Interblocage sur le battement d'une vente en saisie | 1 | 04/12 17:01:00 | SERVEUR (.81) | `VenteSaisieService.signal` (UPDATE `saisie_signal`), appelé par `VenteSaisieRessource.signal:101` via `BattementSaisie.avecReprise` | Voir le détail sous le tableau | faible | constaté |
| L2 | `NullPointerException` | 2 | 04/12 09:53:26 et 09:53:51 | SERVEUR (.81) | `OrderServiceImpl.getCommandeAmount:1223` | Voir le détail sous le tableau | faible | suspecté (chemin lu dans le code) |
| L3 | `NoResultException` journalisée en GRAVE | 51 (12 le 04/12) | toute la journée | tous | `SnapshotManager.getDalyTMouvementprice:1428` | Voir le détail sous le tableau | bruit | constaté |
| L4 | `NoResultException` (même usage) | 5 / 4 / 3 / 1 | 02/12 et 03/12, et 04/12 17:15–17:17 (CAISSE5) | divers | `CommandeServiceImpl.findByProductAndOrder:1486` (lignes réconciliées de commande) ; `tierspayantManagement.checkTiersPayantIsExitst:2092` (création d'un tiers payant) ; `familleManagement` ; `GestionPerimesServiceImpl` | Recherche d'existence par `getSingleResult()` | bruit | constaté |
| L5 | `Communications link failure` | 6 | 02/12 08:42 ; 03/12 08:35–08:36 | CAISSE4 | `dal.JdbConnexion.getConnection:82` (écrans JSP) | Le 03/12 : réseau perdu juste avant la coupure de courant | environnement | constaté |
| L6 | `NoSuchFileException` | 13 (1 le 04/12) | 04/12 23:31 | SERVEURHP | `SupportEventServiceImpl.readLogContent:221` | Voir le détail sous le tableau | faible | constaté |
| L7 | « Ticket non imprimé : pas d'imprimante par défaut » | 6 (4 le 04/12) | 04/12 10:26–11:14 | SERVEURHP | impression du ticket | Aucune imprimante par défaut sous le compte du service Payara | moyenne (ticket client absent) | constaté |
| L8 | « Filling time : N » en GRAVE | 3 | 04/12 07:26 et 12:37 | SERVEUR, CAISSE5 | `bll.report.JsonDataSourceApp` (l. 109, 147, 463) | `System.err.println` d'une durée de remplissage Jasper | bruit | constaté |
| L9 | `JRFontNotFoundException` | 5 | 02/12 08:04–08:23 uniquement | CAISSE5 | `ReserveReportBuilder.buildParNom:88` | Point A du 02/12 | moyenne | constaté, absent ensuite |
| L10 | `PessimisticLockException` (50 s) | 3 | 02/12 00:10–00:12 uniquement | SERVEURHP | `VenteSaisieService.lire:126` | Point B du 02/12 (avant `V7.6.51`) | — | disparu |
| L11 | NPE du client assuré | 4 | 02/12 17:16 uniquement | CAISSE4 | `ClientServiceImpl.updateOrCreateClientAssurance:1551` | Point C du 02/12 | moyenne | confirmé, corrigé sur integration |

**L1. Interblocage sur le battement d'une vente en saisie**
- La vente en cours de clôture fait un UPDATE complet de `t_preenregistrement` (écriture JPA, vente créée à
  17:00:30). Le battement de la même vente fait un UPDATE de `saisie_signal`.
- Les deux transactions prennent les verrous dans l'ordre inverse sur `PRIMARY` et sur l'index unique
  `lg_PREENREGISTREMENT_ID`. Cet index double la clé primaire : c'est probablement lui qui ouvre ce deuxième chemin.
- La reprise J28-4 a rejoué le battement. Aucune erreur 500 n'a suivi, ni aucun événement au journal du support.
- Le conteneur EJB journalise malgré tout l'exception en AVERTISSEMENT.

**L2. `NullPointerException` sur le montant de la commande**
- `order` vaut `null` : `find` ne trouve plus la commande.
- `removeItem` (l. 1201–1207) supprime la commande quand on retire sa **dernière ligne**.
- L'écran `commandemanagement/order/action/add.js` (`onRemoveClick`, l. 1915) redemande ensuite le montant de cette
  commande supprimée.
- Le serveur répond `{}` : les montants de l'en-tête ne sont pas remis à jour.
- Une entrée de BL a eu lieu à 09:49 sur le même poste.

**L3. `NoResultException` journalisée en GRAVE (`SnapshotManager`)**
- Chemin : enregistrement d'une fiche article (`FicheArticleRessource.enregistrerArticle:964`), puis
  `familleManagement.update:4127`, puis `SaveMouvementPrice:1354`.
- `getSingleResult()` sert à tester l'existence d'un mouvement de prix du jour, puis `e.printStackTrace()`.
- Sans effet sur les données : le mouvement est créé ensuite.

**L6. `NoSuchFileException` à la lecture d'un événement**
- On ouvre au journal du support un événement dont le fichier a été écrit par un **autre poste** ou a été purgé.
- `logRef` est un chemin local au Payara qui a créé l'événement.
- L'extrait conservé en base est rendu à la place.

**Bruit à ne pas traiter**
- Certificat SSL de la console d'administration expiré : 57 avertissements par poste et par jour.
- `ThreadLocal` au redéploiement du 02/12 : 103.
- Messages de démarrage de SLF4J et d'Hibernate (métamodèle, « Function template »).
- E-mail d'officine et expéditeur non réglés : 23.
- Classement des arrêts du matin en « crash ».

## 5. Lenteurs

### 5.1 Requêtes HTTP de plus de 5 s (`event-PERFORMANCE`)

| Date et heure | Poste | Requête | Durée | Cause |
|---|---|---|---|---|
| 04/12 14:15 | SERVEUR (.81) | `GET tableau-board/tableau` (01/01 → 04/12, par mois) | **15,4 s** | Voir le détail sous le tableau |
| 04/12 14:09 | CAISSE6 | `GET ventestats/article-vendus-recap` (01/07 → 04/12) | 8,6 s | Voir le détail sous le tableau |
| 04/12 08:18 | CAISSE6 | `PUT suggestion-reserve/…/traiter` | 7,0 s | Voir le détail sous le tableau |
| 03/12 19:03 | CAISSE5 | `POST groupe-tierspayant/facturation-groupe` | **20,5 s** | Voir le détail sous le tableau |
| 03/12 11:51 | SERVEUR (.81) | `POST anomalies` | 8,7 s | Aucun SQL lent à cette heure : beaucoup de petites lectures (suspecté), à mesurer |
| 02/12 21:20 | SERVEUR (.81) | `GET etat-control-bon/tableau-bord` (01/01 → 02/12) | 16,1 s | Déjà relevé le 02/12 |

**Tableau de bord sur 11 mois (15,4 s)**
- Deux requêtes SQL : 9,6 s et 5,4 s, chacune sur environ 1,5 million de lignes examinées.
- Elles agrègent `mvttransaction`, `t_preenregistrement` et une sous-requête sur toutes les lignes de vente de
  l'année.

**Articles vendus sur 5 mois (8,6 s)**
- Deux requêtes Hibernate : un comptage de 3,3 s, puis une page de 5,2 s (1,2 million de lignes examinées).

**Traitement d'une suggestion réserve (7,0 s)**
- 84 lignes, donc 84 déplacements (`ReserveServiceImpl.doMove`), faits l'un après l'autre de 08:18:38,27 à
  08:18:43,72 : environ **65 ms par ligne**. La durée croît avec le nombre de lignes. Même cas le 01/12 (8,75 s).
- Le diagnostic automatique joint (`event-COMMANDE`) parle à tort de lenteur « à l'ouverture ». Il vérifie les index
  des lignes de vente, sans rapport avec ce traitement. Sa conclusion « cause non identifiée » égare donc.

**Facturation des groupes (20,5 s), cause lue dans le code**
- Dans `GroupeTierspayantController.createInvoices` (l. 864–880), chaque bon lance une requête JPQL `findItems`
  (l. 995) dans la même transaction, après des `merge` sur les bons précédents.
- Le blocage du 02/12 montre le fil occupé dans `QueryImpl.performPreQueryFlush`, puis `calculateChanges` :
  avant chaque requête, EclipseLink compare tous les objets déjà chargés.
- Le coût croît donc comme le carré du nombre de bons.

### 5.2 MariaDB : requêtes lentes (journal lent, seuil d'environ 2 s)

Requêtes lentes par jour, sur 24 h : 103 le 02/12, 30 le 03/12, 54 le 04/12.

**En journée**
- **04/12, 20:14–20:23, CAISSE5** : 18 requêtes de 2,0 à 2,7 s. C'est la liste des ventes terminées sur la période
  **du 04/09/2024 au 04/12/2026** (27 mois). Le comptage et la page sont rejoués à chaque recherche ou changement de
  page (9 fois), avec 447 000 à 894 000 lignes examinées à chaque fois. C'est la période choisie qui coûte, pas un
  défaut.
- **Chaque matin vers 07:13** : `UPDATE t_rappel_habitude` (rappels d'habitude), 2,8 à 3,3 s, plus une lecture de
  2,3 s. Cela tombe pendant l'ouverture.
- **Évolution du CA** (`SELECT YEAR, MONTH, SUM … FROM t_preenregistrement`) : 2,0 à 2,4 s, 7 fois en 2 jours, depuis
  plusieurs postes.
- **04/12, 14:09–14:15** : les requêtes du tableau de bord et des articles vendus (§ 5.1).

**Hors ouverture**
- 00:25–00:27 : les courbes « À suivre » calculées d'avance. 60 à 100 requêtes de 4,5 à 6,8 s, en tout 115 à 122 s par
  nuit.
- 02:37 : les prévisions de commande (10 800 produits en 6 à 7,4 s).
- 04:15 : les contrôles de cohérence.

**Interblocages et erreurs** (`SERVEURHP.err`)
- Un seul interblocage en 3 jours (04/12 17:01, § 4 L1), contre 28 le 01/12.
- Aucune erreur InnoDB.
- Connexions coupées :
  - le 03/12 : 24 entre 10:34 et 10:37 (suite de la coupure de courant, § 1) et 8 pour CAISSE2 à 20:11 ;
  - le 04/12 : 8 pour CAISSE6 à 07:52 et 8 pour CAISSE2 à 20:27.

  Toutes correspondent aux arrêts du § 1.

### 5.3 Pauses GC et mémoire

- **Caisses et poste SERVEUR** : aucune collecte complète (Full GC) depuis le redéploiement du 02/12. Sur le 04/12 :
  - pause la plus longue : **0,10 s** (poste SERVEUR, 14:16:30, pendant le tableau de bord) ;
  - tas après GC : au plus 789 Mo sur 3 Go (poste SERVEUR) et 561 Mo sur 2 Go (CAISSE4) ;
  - relevé du surveillant à 23:4x : 0,74 à 1,57 Go utilisés.

  Pas de pression mémoire.
- **SERVEURHP** : une **Full GC forcée (`System.gc()`) chaque heure à hh:21**, de 0,18 à 0,46 s (24 le 04/12 ; la plus
  longue à 13:21, 0,46 s).
  - L'intervalle est exactement de 3 600 s : c'est le GC distribué de RMI (`sun.rmi.dgc.server.gcInterval`).
  - Il existait déjà le 01/12. Effet : une demi-seconde de gel par heure.
- Au démarrage, une pause de 0,14 à 0,29 s (« Metadata GC Threshold ») : normal.

## 6. Erreurs côté écran (`event-FRONTEND`, journal du support)

| Date et heure | Poste | Erreur | Où | Cause probable | Statut |
|---|---|---|---|---|---|
| 04/12 14:32 | navigateur 192.168.1.88, SERVEURHP | `TypeError: can't access property "setValue", me.down(...) is null` | `etiquetagepro/ImpressionPrestige.js:109`, dans le rappel de `impression/reglages` (`EtiquetagePro.js:154`) | Voir le détail sous le tableau | suspecté |
| 04/12 12:05 et 17:19 | CAISSE6 | `HTTP 400 « Bon introuvable. »` sur `POST pointage-bons/pointer` | `PointageBonService.pointer` (l. 445–467) | Voir le détail sous le tableau | suspecté, à reproduire |
| 03/12 14:37 | navigateur 192.168.1.88, poste SERVEUR | `OGrid is undefined` | `etiquette/action/addBis.js:446` | Point G du 02/12 | corrigé sur integration (`564203bce`), non installé |

**`me.down(...) is null` (étiquetage)**
- Parcours : panier d'étiquettes, « Imprimer », « Oui ». L'onglet Étiquetage Pro s'ouvre, puis l'utilisateur clique
  sur « Générer le PDF » et revient à « Gestion étiquette » en 7 s.
- Le composant est détruit ou remplacé avant la réponse des réglages, et le rappel ne vérifie pas que l'écran existe
  encore.
- C'est la même famille que `OGrid is undefined`, sur un autre écran. Aucun correctif sur integration.

**« Bon introuvable » au pointage des bons**
- Le bon pointé n'existe plus dans `t_preenregistrement_compte_client_tiers_payent`.
- 20 s plus tôt, la même session avait modifié le client ou le tiers payant d'une vente
  (`POST vente/updateclientortierpayant`, 12:04:56).
- Probable : les lignes de bons de la vente ont été remplacées, mais la ligne pointée gardait l'ancien identifiant.

## 7. Blocages (`event-BLOCAGE`)

Aucun blocage le 03/12 ni le 04/12. Les deux fichiers fournis sont plus anciens :

- **Poste SERVEUR, 02/12 09:21** : la facturation des groupes (déjà relevée). Sa pile donne la cause du point D
  (§ 5.1).
- **CAISSE5, 01/12 14:54** : `GET horloge/public`, 40,9 s. Le fil HTTP attendait une connexion JDBC tenue par un fil
  EJB (`__ejb-thread-pool14`) occupé à une requête. C'est hors de la période et antérieur à `V7.6.51` ; il ne s'est pas
  reproduit depuis.

## 8. Corrections proposées, par priorité

1. **Installer un paquet d'integration validé**, après votre accord.
   - Il contient déjà A (polices), C (client sans principale), G (`OGrid`) et la disposition du tableau de bord.
   - Pour C : décider si le script `outils/officine/reprendre-principal-clients-assures.sql` est lancé (lancement
     manuel, après accord).
   - Relever l'empreinte du WAR installé.
2. **Facturation des groupes (D)** :
   - lire les lignes de toutes les ventes du lot en **une seule requête** avant la boucle, ou passer `findItems` en
     `FlushModeType.COMMIT` ;
   - tests : test de délai avec 50, 200 et 500 bons sur le banc ; rapprochement facture (montants, remises, nombre de
     bons) avant et après.
3. **Ticket non imprimé sur SERVEURHP (F)** : régler une imprimante par défaut sous le compte du service Payara. C'est
   une action sur place, à transmettre à la pharmacie.
4. **Déconnexion lente (C bis)** : mettre en place la mesure par étape déjà proposée le 02/12 (indicateur, pointage, nom
   du poste, afficheur), et le test de délai par le vrai chemin de l'écran. Sans elle, la cause restera inconnue.
5. **Tableau de bord sur l'année (15,4 s) et articles vendus sur plusieurs mois (8,6 s)** :
   - mesurer sur le banc peuplé ;
   - servir les mois clos depuis un agrégat mensuel, et ne calculer en direct que le mois en cours ;
   - test de rapprochement agrégat et calcul direct, test de délai.
6. **Écrans fermés avant la réponse** : protéger les rappels de `ImpressionPrestige.ouvrir` (et des autres rappels
   d'Étiquetage Pro), en vérifiant que le composant existe encore, comme pour `addBis.js`. Test d'écran : fermer ou
   changer d'onglet pendant le chargement.
7. **Pointage « Bon introuvable »** :
   - d'abord un test qui reproduit : modification du client ou du tiers payant d'une vente, puis pointage du bon depuis
     la liste ;
   - ensuite, selon le résultat : retrouver le bon par la vente et l'organisme, ou recharger la liste après la
     modification.
8. **Montant d'une commande supprimée (L2)** :
   - côté serveur : répondre `success: false` et des montants à 0 quand la commande n'existe plus ;
   - côté écran : après le retrait de la dernière ligne, revenir à la liste des commandes ;
   - test d'écran du retrait de la dernière ligne.
9. **Traitement des suggestions réserve (7 s pour 84 lignes)** :
   - mesurer la part de `doMove` par ligne, puis regrouper les écritures ;
   - corriger le diagnostic automatique, qui parle d'« ouverture » et vérifie des index sans rapport avec ce
     traitement.
10. **Battement de saisie et clôture (L1)** :
    - suspendre le battement pendant la clôture de la vente ;
    - examiner l'index unique `lg_PREENREGISTREMENT_ID`, qui double la clé primaire de `t_preenregistrement` (à vérifier
      sur une copie) ;
    - attraper l'interblocage dans le service, pour que le conteneur ne le journalise plus en AVERTISSEMENT.
11. **Bruit des journaux** :
    - remplacer les `getSingleResult()` de test d'existence (L3, L4) par `getResultList()`, sans pile ;
    - passer « Filling time » au niveau FINE ;
    - lire le fichier d'un événement depuis le poste qui l'a écrit, ou n'afficher que l'extrait en base (L6) ;
    - classer « extinction normale » et « arrêt forcé du soir » à part des vrais plantages.
12. **GC forcé chaque heure sur SERVEURHP** : allonger `sun.rmi.dgc.server.gcInterval` ou ajouter
    `-XX:+ExplicitGCInvokesConcurrent`. C'est un réglage du serveur de production : la décision vous revient. Le gain est
    faible (0,4 s par heure).
13. **Liste des ventes terminées** : proposer par défaut une période courte (le mois). Sur 27 mois, chaque page coûte
    plus de 2 s.

## 9. À décider

1. Installer un paquet d'integration validé (A, C, G, tableau de bord) ? Lancer le script de reprise des 48 clients ?
2. Faire en premier la facturation des groupes (D), puis la mesure de la déconnexion (C bis) ?
3. Transmettre à la pharmacie le réglage de l'imprimante par défaut de SERVEURHP (F) ?
4. GC forcé sur SERVEURHP : modifier le réglage, ou le laisser tel quel ?
