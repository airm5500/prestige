# Capitale : analyse des journaux du 18/12 au 24/12/2026 au matin

Lecture seule du dossier `kpitale` : SERVEURHP, CAISSE1, 2, 4, 5, 6 et journaux MariaDB. Les journaux de CAISSE3 n'y
sont pas. Noms de personnes retires. Heures des journaux (GMT).

## En bref
- Version du 11/12 jusqu'au 22/12 vers 00:30, version du 21/12 (15:07) les 22 et 23/12, version du 23/12 (22:35)
  installee le 24/12 entre 06:17 et 07:21. Aucun recul sur cette derniere (vue seulement jusqu'a 08:00).
- La base et la saisie vont nettement mieux.
- Il reste des coupures reseau, surtout sur CAISSE5, dont l'adresse change dans la journee.

## Evolution (constate)
| Mesure | Avant | Maintenant |
|---|---|---|
| Interblocages MariaDB | 40 le 30/11, 28 le 01/12 | 3 depuis (04/12, 08/12, 23/12) |
| Requetes SQL lentes, 07:00-21:59 | 41 le 01/12, 27 le 04/12, 75 le 08/12 | 17 le 22/12, 3 le 23/12 |
| Touches de plus de 300 ms | 100 sur 50 489 le 21/12 | 2 sur 41 156 le 23/12 |
| Connexions « coupees » notees par MariaDB | environ 15 000 par jour | 982 le 23/12 |
| Pire requete de Payara sur SERVEURHP | - | 2,7 s le 23/12 |

La mesure des touches vient de deux versions de la sonde : l'ordre de grandeur compte, pas le chiffre exact. Les
60 000 a 105 000 « gels » par jour de SERVEURHP avant le 22/12 ne sont pas retenus : un par seconde, jour et nuit,
sur l'ecran RH. C'est la signature d'un onglet en arriere-plan (deduit), pas d'un blocage.

## Coupures (constate)
- 22/12, 07:27-07:40 : CAISSE2 seule, sans base pendant 14 min.
- 23/12, 11:09-11:10 : tous les postes du dossier sauf SERVEURHP. 12:20 : CAISSE1, 2, 5 et 6. CAISSE1 note « No route
  to host ». MariaDB repondait sur SERVEURHP : la panne est entre les caisses et le serveur (switch, cable ou carte
  reseau du serveur, a verifier sur place).
- 23/12, CAISSE5 : 26 minutes de coupure (rapport du jour), de 07:31 a 18:22, requetes jusqu'a 162 s.

### CAISSE5 change d'adresse
MariaDB voit CAISSE5 en .69, puis .233, .222, .218, .214, .232, .213 et de nouveau .69 le 23/12. Le controle regulier
de ce poste (toutes les 10 min, a la minute 3) passe d'une adresse a l'autre. Des changements tombent sur les coupures
de 08:58, 11:10, 12:20 et 18:22. Deux cartes reseau avaient deja ete relevees sur ce poste le 08/12.

### Delais de connexion absents sur CAISSE1 et CAISSE5
L'auto-diagnostic du 24/12 le dit encore : ni delai de connexion, ni delai de lecture, ni maintien de connexion. Les
autres postes ont 5 s. Sur CAISSE5, chaque coupure fige donc les requetes 50 a 160 s. Sur SERVEURHP, CAISSE2, 4, 5 et 6,
il reste la reprise du pool a corriger (6 essais de 10 s).

## Erreurs applicatives
| Fait | Etat |
|---|---|
| 23/12 17:41, SERVEURHP : import de commande refuse (« 2315.0 » lu comme quantite) | Compatible avec la colonne UG retiree par UBIPHARM ; lecture par titre dans la version du 23/12, installee le 24/12. A confirmer en reimportant le fichier |
| 22/12 18:29-18:53, CAISSE1 : ecran de vente desorganise, 5 signalements | Rien le 23/12 ; a surveiller |
| 22/12 12:00, CAISSE4 : articles vendus en 14 a 18 s | Requetes de 9,7 s en base ; non repris le 23/12 |
| 22/12 20:14, CAISSE2 : cloture de billetage refusee une fois (donnees illisibles) | Un nouvel envoi est traite par le serveur a 20:15 ; cause inconnue |
| 23/12 07:30, CAISSE1 : un interblocage sur le signal d'une vente ouverte | MariaDB annule une des deux operations ; le code prevoit une reprise |
| Rappels d'habitude, chaque jour a 07:13 | 2,8 s le 03/12, 5,4 a 6,9 s du 21 au 24/12 : s'allonge |

Le journal du support compte aussi 248 signalements « lot perime non marque », 10 « dossier de reglement sans detail » et
500 « commande sans ligne ». Ce sont des compteurs d'occurrences, pas des produits.

## A faire sur place
1. CAISSE5 : garder une seule carte reseau active, avec une adresse fixe.
2. Sur chaque poste sauf SERVEURHP, hors ouverture, PowerShell en administrateur, dossier outils\officine :
   `.\1-configurer-payara.ps1 -PoolSeulement -Redemarrer`. D'abord CAISSE5 et CAISSE1. Pour SERVEURHP, la meme commande
   est celle que l'auto-diagnostic indique.
3. Verifier le switch, le cable et la carte reseau de SERVEURHP (11:09 et 12:20 le 23/12).
4. Renouveler le forfait SMS Orange (contrat expire) et renseigner l'adresse mail des alertes (vide).
5. CAISSE4 : 8 Go de memoire, 532 Mo libres au plus bas le 23/12.
