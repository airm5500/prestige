# Tenena : analyse de la journée du 21/12/2026

Analyse faite en lecture seule sur le dossier `tenena_analyses` : SERVEUR, CAISSE1, caisse11, caisse33, caisse44 et
journaux MariaDB. Les heures sont celles des journaux (GMT). Les noms de personnes et les adresses ont été retirés.

Points contre-vérifiés à la main dans les fichiers :
- MariaDB démarre à 07:49:04, avec une « crash recovery » ;
- le préchauffage du pilotage est synchrone dans `PilotageAgregatScheduler.runOnStartup` (ligne 63).

## En bref

1. **Incident principal, confirmé : la base est restée absente 29 minutes après l'allumage.**
   - MariaDB a été coupé brutalement vers 06:07, sans « Normal shutdown ».
   - Au redémarrage de la machine, Payara était prêt à 07:20:20, mais MariaDB n'a démarré qu'à 07:49:04.
   - La récupération de MariaDB a duré 1 seconde : c'est le démarrage du service qui a tardé.
   - Aucune vente n'était possible sur les caisses de l'ouverture jusqu'à 07:49. La caisse 33, restée allumée, a été
     sans base de 06:08 à 07:48.
2. **Le code a aggravé la situation, confirmé.**
   - Le préchauffage du pilotage tourne pendant le déploiement, alors que la base est absente.
   - Il a bloqué la mise en route du SERVEUR pendant 11 min 19 s.
   - Il a écrit 9,4 Mo de piles d'erreurs, ce qui explique les 7 rotations de `server.log` (seuil resté à 2 Mo sur le
     SERVEUR).
   - La route `/horloge/public` est restée figée jusqu'à 287 s : elle attend le verrou de création du pool de
     connexions.
3. **L'arrêt a eu lieu le 21/12 vers 06:06–06:08, et non le 20/12 au soir.**
   - Les cinq postes ont pris leurs 1 440 mesures du 20/12, sans aucun arrêt.
   - L'arrêt a suivi le redéploiement de la nouvelle version sur les cinq postes, par la console d'administration,
     entre 06:02 et 06:06.
4. **Ni gel, ni souci de mémoire ou de GC.**
   - La caisse 11 reste deux fois plus lente que CAISSE1 sur les mêmes opérations.
   - Elle a subi une coupure de 19 s avec la base à 12:50.

## 1. Chronologie du 21/12

| Heure | Poste | Fait |
|---|---|---|
| 06:00 | SERVEUR | Sauvegarde mysqldump |
| 06:02–06:06 | les 5 postes | Redéploiement de la version du 20/12 (23:03 UTC) par la console d'administration |
| 06:06–06:07 | CAISSE1, caisse44, caisse11 | Leurs connexions à la base tombent : les machines s'éteignent |
| 06:07:25 | SERVEUR | Dernière ligne MariaDB, sans arrêt normal : MariaDB est tué |
| 07:20:20 | SERVEUR | La JVM de Payara démarre ; port 3306 refusé dès 07:20:38 |
| 07:23:56 | SERVEUR | Flyway abandonne après 9 essais (sans danger : migrations déjà passées à 06:04) |
| 07:24:25–07:35:44 | SERVEUR | Préchauffage du pilotage dans le fil de déploiement : 37 mois × 8 grandeurs en erreur. Le déploiement reste bloqué. |
| 07:30–07:35 | 4 caisses | Applications prêtes, mais sans base |
| 07:36:07 | SERVEUR | Application enfin prête, 16 minutes après la JVM |
| 07:38–07:49 | tous | « BLOCAGE » : `/horloge/public` bloqué de 21 s à 5 min |
| **07:49:04** | SERVEUR | **MariaDB démarre** ; récupération en 1 s, prêt à 07:49:06 |
| 12:50:39–12:50:58 | caisse11 | Liaison avec la base coupée 19 s ; un ticket met 19,5 s |
| 13:31–13:39 | CAISSE1 | 7 tickets en échec (« Invalid name of PrintService ») ; Payara tué puis redémarré |
| 20:00–20:05 | caisse44 | Arrêt forcé, indisponible environ 6 minutes |
| 20:09 | caisse44 | Réimpression en 16,3 s, dont 15,2 s dans le pilote de la Canon G3010 |

### Pourquoi `server.log` du SERVEUR a tourné 7 fois

**Le seuil de rotation est resté à 2 Mo sur le SERVEUR**, alors que le lot de réglages (20 Mo) a été appliqué sur les
caisses et jamais sur le SERVEUR.

13,2 Mo ont été écrits entre 07:20 et 07:50 :

| Origine | Volume | Part |
|---|---|---|
| `PilotageAgregats` : « une grandeur du mois n'a pas pu etre calculee », 328 fois, environ 26 Ko de pile chacune | 9,4 Mo | 71 % |
| Avertissements du pool | 1,3 Mo | |
| `SqlExceptionHelper` | 0,5 Mo | |
| Divers | le reste | |

Le défaut vient du code :
- `PilotageAgregatScheduler.runOnStartup()` appelle `agregats.prechauffer()` de façon synchrone pendant le déploiement,
  même quand la base est absente ;
- `PilotageAgregats.lireUneLigne()` journalise chaque grandeur en WARNING avec la pile complète, puis continue.

### Ce qui bloquait (event-BLOCAGE)

- **caisse11 à 07:49:06 et SERVEUR à 07:38:40.**
  - Les requêtes `GET /horloge/public` et d'autres fils sont BLOCKED sur `ConnectionPool.initPool`.
  - Le verrou est tenu par un fil qui crée les connexions initiales du pool, en `Socket.connect`, alors que la base
    n'écoute pas.
  - Ceux qui attendent passent par `HorlogeVeille.parametre`, `ServeurVieService.demarrer` ou
    `PoolReparation.poolOk`.
  - Une seule création de connexion bloquée gèle donc toutes les requêtes qui touchent la base.
- **caisse44** : son seul blocage date du 17/12. C'était une statistique lourde (`article-vendus-recap`, 40 s), sans
  lien avec le 21/12.

## 2. Gels et opérations par poste

| Poste | Touches | LENTE (≥ 300 ms) | GEL (≥ 1 s) |
|---|---|---|---|
| CAISSE1 | 15 557 | 0 | 0 |
| caisse11 | 11 156 | 5 (max 418 ms) | 0 |
| caisse33 | 202 | 0 | 0 |
| caisse44 | 1 187 | 0 | 0 |
| Back-office | 2 713 | 0 | 0 |

**Opérations, en moyenne :**

| Opération | CAISSE1 | caisse11 |
|---|---|---|
| ajout | 192 ms | **374 ms** |
| net | 255 ms | **425 ms** |
| validation | 320 ms | **704 ms** |

Ces temps sont stables par rapport au 18/12 : la version du 21/12 n'a pas fait régresser les temps.

**La caisse 11 a 64 opérations lentes, aucune autre caisse n'en a :**

| Action | n | Médiane | Part serveur (médiane) |
|---|---|---|---|
| ajout | 12 | 1 174 ms | 1 101 ms : allers-retours entre le Payara de la caisse et MariaDB, à travers le lien de la caisse |
| net | 50 | 1 131 ms | 387 ms ; 772 ms dans le navigateur du poste |
| validation | 1 | 2 439 ms | 2 264 ms |

**Requêtes lentes du back-office :**
- tableau de bord : 13–16 s ;
- balance vente caisse : environ 10,5 s ;
- TVA : environ 3 s.

C'est du même ordre que les 18 à 20/12. Aucune requête des caisses n'atteint le seuil du journal lent en journée.

## 3. Réseau de la caisse 11

- **Lien :** relevé à 10 Mbps, avec la mise en veille autorisée sur les deux cartes. Seule mesure disponible : le 19/12
  à 22:36.
- **Mode Echo :** jamais lancé sur le SERVEUR. Les tests des connexions laissées inactives sont donc sautés depuis le
  19/12.
- **21/12 :** le CSV s'arrête à 06:07, à l'extinction de la caisse. Le script n'a pas été relancé après le
  redémarrage : **aucune mesure pendant les heures d'ouverture.**
- **20/12 :**
  - 0,30 % de pings perdus, par rafales ;
  - deux échecs « Hôte inconnu » : c'est la résolution du nom SERVEUR qui échoue, pas une perte de paquets.
- **Deux régimes de temps de réponse de la base :**
  - environ 0,7 ms en mode normal, environ 4 ms en mode lent ;
  - passage en mode lent le 18/12 à 19:04 et le 19/12 à 12:48 ;
  - le mode lent ne disparaît qu'au redémarrage de la machine ; un simple redémarrage de Payara ne suffit pas ;
  - ces régimes sont confirmés. La cause (carte réseau, veille, lien à 10 Mbps) est seulement suspectée.
- **Coupure de 12:50 (confirmée) :** une connexion du pool était morte sans le signaler. Le serveur l'a attendue 19 s.

## 4. GC et mémoire

- Pauses maximales : 185 ms sur le SERVEUR, 128 ms sur CAISSE1, 83 ms sur caisse44.
- Tas après GC : au plus 601 Mo.
- **Le GC n'est pour rien dans la journée.**

## 5. Changements par rapport aux 18–20/12

- Coupures de la base : aucune les 18 et 20/12, deux courtes le 19/12. Le 21/12 : **14 à 16 minutes par poste, et
  88 minutes pour la caisse 33.**
- Réglages Payara :
  - appliqués sur les quatre caisses ;
  - **aucun lot pour le SERVEUR** : rotation des journaux à 2 Mo, et un pool sans délai de connexion, sans délai de
    lecture et sans `tcpKeepAlive`.
- Versions hétérogènes :
  - caisse44 en Payara 5.2022.3, les autres en 5.2022.5 ;
  - SERVEUR en JDK 11.0.9.1, caisses en JDK 17.
- Les arrêts brutaux se répètent : 17, 18, 19 et 21/12.

## 6. Causes, de la plus grave à la moins grave

| # | Gravité | Défaut | Statut |
|---|---|---|---|
| 1 | Critique | MariaDB tué vers 06:07, puis démarré seulement à 07:49, 29 minutes après Payara | Arrêt brutal confirmé ; démarrage tardif du service suspecté (manuel ou en échec ?) |
| 2 | Élevée | Mise en route du SERVEUR bloquée 11 min 19 s par le préchauffage synchrone du pilotage, base absente ; 9,4 Mo de piles d'erreurs | Confirmé |
| 3 | Élevée | Postes figés au lieu d'afficher « base indisponible » : `initPool` sérialisé, et `/horloge/public` lit la base à chaque appel | Confirmé |
| 4 | Moyenne | Mois du pilotage probablement enregistrés incomplets au retour de la base (2023-09 et 2023-11 probables) : l'erreur d'une grandeur est avalée et le mois est enregistré quand même | Séquence confirmée ; écriture en base suspectée |
| 5 | Moyenne | caisse11 : coupure de 19 s, mode lent intermittent, lien à 10 Mbps, veille de la carte, résolution du nom SERVEUR | Confirmé, sauf le 10 Mbps du 21/12 (aucune mesure) |
| 6 | Moyenne | Pool sans délai de connexion ni de lecture ni `tcpKeepAlive` sur SERVEUR, CAISSE1 et caisse44 | Confirmé |
| 7 | Faible | Machines éteintes sans arrêter MariaDB et Payara | Confirmé |
| 8 | Faible | Imprimante perdue sur CAISSE1 ; pilote Canon lent sur caisse44 | Confirmé |
| 9 | Bruit | Erreurs GRAVE `NoResultException` (vente non facturée), `NullPointerException` dans `getCommandeAmount`, certificat Baltimore expiré | Confirmé |

## 7. Actions recommandées

### Réglages et exploitation, sans code

1. **SERVEUR :** passer le service MariaDB en démarrage automatique, et rendre Payara dépendant de MariaDB. Regarder
   dans l'observateur d'événements Windows (journal « System », entre 07:19 et 07:49) pourquoi MariaDB a démarré si
   tard.
2. **Arrêts :** arrêter Payara puis MariaDB avant d'éteindre une machine. Mettre un onduleur sur le SERVEUR.
3. **Réglages Payara du SERVEUR, puis de CAISSE1 et caisse44 :**
   - rotation des journaux à 20 Mo ;
   - pool avec `connectTimeout` 5 s, `socketTimeout` (à valider contre les états longs) et `tcpKeepAlive=true` ;
   - taille initiale du pool réduite.
4. **Caisse 11 :**
   - désactiver la veille des cartes ;
   - vérifier le câble et le port pour obtenir 100 Mbps ou 1 Gbit/s ;
   - lancer le mode Echo sur le SERVEUR ;
   - faire relancer `lancer-poste.bat` à chaque démarrage, par une tâche planifiée ;
   - mettre le nom SERVEUR dans le fichier `hosts`.
5. **Matériel :**
   - CAISSE1 : vérifier l'imprimante de tickets ;
   - caisse44 : imprimer sur l'imprimante de tickets plutôt que sur la Canon, et passer en Payara 5.2022.5.
6. **Pilotage (avec accord) :** vérifier les mois 2023-09 à 2023-11 de `pilotage_agregat`, et les recalculer si besoin.

### Correctifs de code à étudier, chacun après un test qui échoue

- **`PilotageAgregatScheduler.runOnStartup` :** ne pas préchauffer pendant le déploiement si la base est absente.
  Faire le préchauffage en tâche de fond, et l'arrêter au premier échec de connexion.
- **`PilotageAgregats.lireUneLigne` et `calculerEtEnregistrer` :** ne jamais enregistrer un mois dont une grandeur a
  échoué. Quand la base est coupée, écrire une seule ligne, sans pile.
- **`HorlogeVeille` :** `/horloge/public` ne doit jamais attendre une connexion. Garder le dernier état connu quand la
  base est absente.
- **`SalesServiceImpl.checkChargedCompteClientPreenregistrement` :** le `NoResultException` est le cas normal et ne doit
  pas produire d'erreur GRAVE.
- **`OrderServiceImpl.getCommandeAmount` :** traiter le cas d'une commande absente.
