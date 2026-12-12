# Sanwi, 12/12/2026 : lenteur de frappe à partir de 11 h

## Données disponibles

- Journaux Payara des caisses 2 à 5 et du serveur, journal MariaDB (`serveur.err`), journal du support (xls), fichiers
  `event-*.log` du support.
- Relevés de la sonde intégrée au WAR (caisses 2, 3, 4 et serveur), mais seulement à partir de 11:58.
- Ni profil Firefox ni relevé Tampermonkey.
- Heures en UTC, ce qui correspond à l'heure locale.
- Version du WAR : « 2026-12-11 05:40 UTC » partout, installée le 11/12 au soir. Le 12/12 est sa première journée complète.

Les noms des dossiers ne correspondent pas aux noms des postes :

| Dossier | Poste | Payara | Mémoire Java max |
|---|---|---|---|
| caisse2 | DESKTOP-T6O78JJ | 5.2022.5 | 2 Go |
| caisse3 | CAISSE4 | 5.2022.3 (JDK 11.0.9) | 1 Go |
| caisse4 | CAISSE2 | 5.2022.5 | 1 Go |
| caisse5 | CAISSE5 | 5.2022.5 | **512 Mo** |

Chaque caisse fait tourner son propre Payara : Firefox appelle `127.0.0.1`. Toutes les caisses travaillent sur la même
base centrale, `laborex_v1_db`, sur le serveur.

## Conclusion

**Ni le serveur central ni la base n'expliquent la lenteur de 11 h** (prouvé) :
- Entre 11:28 et 11:46, le serveur était au repos : aucune requête en cours, processeur Payara entre 0 et 0,6 %,
  processeur de la machine entre 1 et 4,5 %, mémoire Java entre 17 et 25 %, 40 connexions à la base.
- Aucune requête de plus de 5 s sur aucun poste après 07:43.
- Aucun interblocage, aucune attente de verrou, aucun manque de connexions.
- Aucune sauvegarde, aucun import, aucune synchronisation vers 11 h.
- Aucun redéploiement dans la journée.
- Les deux arrêts forcés du Payara du serveur (11:46 et 11:56, 2 à 3 min chacun) viennent après le début de la lenteur.
  Ils ressemblent à des relances à la main. Et l'écho des touches d'une caisse passe par son propre Payara, pas par le
  serveur.

**La cause la plus probable est la mémoire des postes eux-mêmes** (supposé : la tranche 11 h – 11 h 58 n'a pas été
mesurée).
- **CAISSE5** :
  - Java plafonné à 512 Mo.
  - Mémoire épuisée au démarrage, le 11/12 à 20:26 puis le 12/12 à 07:42 (`OutOfMemoryError: Java heap space`
    pendant la préparation des scripts des écrans, `EcransScriptsRessource.chaine:216`).
  - Arrêt propre demandé à 12:05, puis mémoire à 87 % à 12:45 et à 93 % à 13:00.
  - Le diagnostic au démarrage signale déjà « mémoire maximale 512 Mo, minimum attendu 1 536 ».
- **CAISSE4** :
  - Java à 1 Go et Payara plus ancien (5.2022.3).
  - Seulement 317 à 456 Mo de mémoire vive libre la veille au soir.
  - Le 12/12, son Payara a sauté 5 de ses relevés de 2 minutes entre 11:26 et 12:08, contre un seul le reste de la
    journée. La machine ou son Payara calait précisément pendant la période signalée.
  - Coupures de la liaison avec la base à 11:01 et à 12:41.
- **CAISSE2** : Java à 1 Go (minimum attendu : 1 536 Mo). Rien d'anormal dans ses journaux.

Sur un poste qui fait tourner Firefox et Payara avec peu de mémoire vive, Windows bascule sur le disque, et l'écho des
touches devient lent. Le WAR du 11/12 prépare au démarrage un paquet de scripts des écrans de 2,7 Mo, ce qui demande
plus de mémoire à l'ouverture. Avec 512 Mo, ce paquet suffit à épuiser la mémoire.

**Après 12:00, la frappe est revenue à la normale** (prouvé) : 293 frappes mesurées sur trois caisses, et 693 sur le
relevé de 13:19, toutes affichées en moins de 100 ms (au pire 83 ms). Les quelque 1 000 « gels » d'environ 1 s relevés
par la sonde intégrée sont des pages cachées : aucune frappe pendant ces relevés.

## Autres constats

- **Coupures de la liaison avec la base sur DESKTOP-T6O78JJ** : à 07:42 (« dernier paquet reçu 43,6 s plus tôt »,
  `GET /api/v1/officine` en 5,9 s), à 08:47 et à 09:42. Même chose la veille. Le pool `laborex_pool` des cinq Payara n'a
  ni vérification avant emploi, ni délai de connexion, ni délai de lecture, ni maintien TCP : une connexion morte est
  donnée à la requête suivante.
- **Réseau** : entre 11:32 et 11:34, MariaDB passe des adresses 192.168.1.18 et .124 aux noms de deux postes
  (changement de DHCP ou de DNS sur le réseau local, sans coupure). MariaDB résout les noms des postes : l'option
  `skip-name-resolve` est absente, ce qui peut ralentir chaque nouvelle connexion si le DNS tarde.
- **Sondes de port** : chaque Payara ouvre 3 connexions TCP vers MariaDB toutes les 2 min, sans s'authentifier. Elles
  sont apparues avec le WAR du 11/12 et donnent environ 6 800 lignes « Aborted connection … unauthenticated » par jour
  dans `serveur.err`. C'est sans gravité, mais ce bruit masque les vraies erreurs.
- **Coupures de courant** : CAISSE4 (Kernel-Power 41) le 11/12 à 19:56 et le 12/12 à 06:54.
- **Divers** : adresse SUPPORT_EMAIL vide, expéditeur des e-mails non configuré, certificats SSL expirés. Contrôles de
  cohérence de 06:03 : aucun nouveau cas, sauf la valorisation du 11/12 absente (machine éteinte la nuit).

## À faire sur place (exploitation)

1. CAISSE5 : porter la mémoire Java à au moins 1,5 Go, si la machine a au moins 4 Go de mémoire vive. Sinon, 1 Go au
   minimum.
2. CAISSE2 et CAISSE4 : porter la mémoire Java à 1,5 Go si la mémoire vive le permet. Sur CAISSE4, noter la mémoire vive
   totale et libre de Windows, et passer Payara à la même version que les autres postes.
3. Appliquer le réglage du pool (vérification avant emploi, délais, maintien TCP) sur les cinq Payara :
   `1-configurer-payara.ps1 -PoolSeulement -Redemarrer`.
4. À la prochaine lenteur : activer la sonde Tampermonkey (ou au moins garder l'onglet Prestige visible), et relever la
   mémoire libre de Windows et `about:memory` dans Firefox sur le poste lent.

## Suite possible côté Prestige (non faite)

- La préparation des scripts des écrans au démarrage ne devrait pas pouvoir épuiser la mémoire d'un petit poste. Par
  exemple : la sauter, ou la reporter, quand la mémoire Java maximale est inférieure à 1 Go. Ce n'est pas encore prouvé
  par un test qui échoue.
- Les 3 sondes de port toutes les 2 min remplissent le journal de MariaDB. À alléger : une seule sonde, ou une sonde qui
  s'authentifie.
