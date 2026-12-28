# Capitale : analyse des journaux du 23 au 27/12/2026

Lecture seule du dossier `capitale_23-27decembre` : serveur (SERVEURHP), caisses 1, 2 et 3, journal du support et
journaux MariaDB. Comparaison avec les 21, 22 et 28/12 et avec `ANALYSE_CAPITALE_2026-12-24.md`. Heures des journaux
(GMT). **[F]** = fait mesuré, **[H]** = hypothèse.

## 1. L'essentiel
- **Oui, ça va mieux.** Du 23 au 27/12, aucun gel d'écran n'est relevé, et une seule touche sur environ 103 000 a
  dépassé 300 ms (21/12 : 117 sur 49 399, avec l'ancienne sonde). [F]
- **Le seul vrai arrêt pour les caisses est le réseau, le 23/12** : environ 1 minute à 11:09 et 25 secondes à 12:20, sur
  les trois caisses en même temps. Le serveur, lui, n'a rien vu. Aucune coupure sur ces postes du 24 au 27/12. [F]
- Le serveur n'a jamais été indisponible pendant l'ouverture : il a de la marge (45 Go de mémoire libre au minimum). [F]
- **Un effet indésirable est apparu avec la version du 23/12** : Prestige ouvre sans cesse des connexions vides vers
  MariaDB, 1 606 lignes au journal le 23/12, 55 178 le 24/12. Pas de lenteur visible, mais à corriger. [F]
- La version du 28/12 vient d'être installée : aucune journée de vente ne la juge encore.

### Version installée [F]
| Version (UTC) | Serveur | Caisses 1, 2, 3 |
|---|---|---|
| 21/12 15:07 | 22/12, 00:30 | 22/12, 00:41 à 00:45 |
| 23/12 22:35 | 24/12, 06:18 | 24/12, 07:08 (1), 07:10 (2), 07:57 (3) |
| 28/12 04:31 | 28/12, 04:52 | 28/12, 05:40 à 05:41 |

## 2. Tableau par jour [F]
« Ventes » = validations vues par les écrans des quatre postes du dossier (caisses 4, 5 et 6 absentes).

| | 22/12 | 23/12 | 24/12 | 25/12 | 26/12 | 27/12 |
|---|---|---|---|---|---|---|
| Activité | ouvert | ouvert | ouvert | fermé | matin (fin vers 13:20) | fermé, caisse 3 utilisée vers 20:50 |
| Ventes validées | 776 | 801 | 753 | 0 | 275 | 0 |
| Durée moyenne d'une validation | 374 ms | 362 ms | 364 ms | - | 344 ms | - |
| Gels d'écran | 0 (300 avant 00:30, ancienne sonde) | 0 | 0 | - | 0 | 0 |
| Touches | 44 780 | 42 868 | 42 347 | - | 18 009 | 29 |
| dont plus de 300 ms | 1 | 1 | 0 | - | 0 | 0 |
| Requêtes de plus de 1 s | 129 | 75 | 57 | 0 | 8 | 3 |
| dont pendant une coupure | non séparé | 13 | 0 | 0 | 0 | 0 |
| Coupures de la base | caisse 2 : 14 min | caisses 1, 2, 3 : 2 fois | 0 | 0 | 0 | 0 |
| SQL de plus de 2 s, 07 h-22 h | 17 | 3 | 1 | 6 (dont 5 de la sauvegarde) | 1 | 2 |

### Arrêts et redémarrages
- **Voulus** : les installations ci-dessus, 1 à 2 min chacune, avant l'arrivée des clients. Les caisses 1 et 2 ont aussi
  été redémarrées à 07:19 le 24/12. MariaDB a été arrêtée puis relancée proprement le 22/12 à 03:24 (12 s). [F]
- **Extinctions du soir** : le support les note « arrêt brutal » (caisse 2 : 2 119 min du 24 au 26/12). C'est le poste
  éteint pour Noël, pas une panne. [H, cohérent avec les heures]
- **Subi** : caisse 3, le 22/12 à 20:59, coupure de courant ou bouton maintenu (événement Windows 41). [F]

## 3. Ce qui gêne les caissières
1. **Coupures réseau du 23/12.** [F] À 11:09, les requêtes de la caisse 2 ont attendu jusqu'à 49 s, celles de la caisse 3
   48 s ; un ajout de produit sur la caisse 1 a échoué après 19 s. La caisse 1 note « No route to host » : le chemin vers
   le serveur a disparu. Switch, câble ou carte réseau du serveur. [H] 11 h est une heure chargée.
2. **Fermeture sur la caisse 3.** [F] La liste des ventes prend 2,5 s à chaque affichage : 28 fois le 22/12 et 11 fois le
   23/12, toujours entre 20 h et 21 h.
3. **Caisse 3 un peu moins vive.** [F] 2,2 % de ses touches prennent 100 à 300 ms le 23/12, contre 0,1 % sur les caisses
   1 et 2. Elle a le moins de mémoire (12 Go, 2,2 Go libres au plus bas). Lien probable [H], gêne faible.
4. **Quelques validations lentes** [F] : 5 en quatre jours entre 1 et 1,8 s, la pire le 24/12 à 16:30 sur la caisse 2.

**Heures de pointe** [F] : 10 h (82 ventes) et 18 h-20 h (170) le 23/12 ; midi (96) et 18 h-20 h (155) le 24/12 ;
10 h-12 h (139) le 26/12. Les temps de réponse n'y montent pas : les coupures gênent, pas la charge.

### Requêtes lentes du 23 au 27/12 (143 au total, 13 pendant les coupures) [F]
| Requête | Nombre | Médiane | Max | Source (code récent) |
|---|---|---|---|---|
| `tableau-bord/tuiles` | 76 | 1,3 s | 2,0 s | `TableauBordRessource.java:121`, cache de 60 s (ligne 36) |
| `ventestats` (liste des ventes) | 11 | 2,5 s | 2,7 s | `SalesStatsRessource.java:545` |
| `tableau-bord/alertes` | 10 | 1,2 s | 1,5 s | `TableauBordRessource.java` |
| `messages-internes/a-signaler` | 7 | 22,5 s | 48,3 s | 6 sur 7 pendant les coupures : victime, pas cause |
| `tableau-bord/evolution` | 6 | 2,5 s | 2,7 s | `TableauBordServiceImpl.java:327` |
| `vente/cloturer/vno` | 5 | 1,2 s | 1,8 s | validation d'une vente au comptant |
| `support/rum` | 3 | 29,4 s | 39,2 s | pendant les coupures |
| `commande/validerbl` | 3 | 2,4 s | 2,6 s | gros BL (environ 100 lignes) : normal |
| `support/serveur/rapports-caisses` | 2 | 20,8 s | 23,5 s | `SupportServeurRessource.java:475`, écran du support, à 05:02 |
| `suggestion-reserve/traiter` | 2 | 2,8 s | 2,9 s | serveur, le matin |

Hors coupures, **aucune requête d'un écran de vente n'atteint 5 s** sur ces postes.

## 4. Erreurs à corriger dans le logiciel
| Défaut | Preuve | Où | État |
|---|---|---|---|
| **Connexions vides vers MariaDB.** Même boutique fermée, chaque poste en ouvre environ 4 par minute : aux secondes 00 et 30, plus toutes les 30 s par la page de connexion restée ouverte. Le journal de MariaDB grossit de 4 à 12 Mo par jour (déjà 176 Mo) | `SERVEURHP.err` : 1 606 lignes le 23/12, 55 178 le 24/12, 68 270 le 27/12 ; encore présent le 28/12 après l'installation | `SondeBase.java:64` (réponse gardée 5 s), appelée par `MinuteurVeilleHorloge.java:31` et `security/index.html:850` ; ajoutée le 22/12 (`080cbd207`) | **À corriger** : passer par le pool, ou garder la réponse plus longtemps. Annule le gain obtenu le 22/12 |
| **Choix du client assuré** : erreur « getTypeVenteCombo() is undefined », le clic ne fait rien | Journal du support, ligne 22 : 24/12 09:04, caisse 4, une fois | `VenteCtr.js:7583` : la ligne n'est pas protégée, d'autres le sont (ex. 1920) | **Suspecté, encore dans le code** |
| **Fiche d'un client assuré refusée** : « rien n'a été enregistré », 4 essais de suite | `caisse3/server.log` lignes 98 à 1216, 23/12 17:51 à 17:53 | `ClientServiceImpl.java`, reprise du lien : ligne 1027 | Corrigé le 25/12 (`4c3a1100d`), à vérifier sur place |
| **Liste des bons vide** quand on cherche sans choisir d'organisme | `caisse3/server.log_2026-12-23T17-47-06` lignes 15090 et 15226, 22/12 14:13 | `ListDesBonServiceImpl.java:77` | Corrigé le 24/12, à vérifier sur place |
| **Import de commande** : « 2315.0 » refusé comme quantité | `serveur/server.log_2026-12-24T16-47-34` ligne 1, 23/12 17:41, une fois | `FileFormaManager.java:827` (ligne du journal) | Déjà décrit le 24/12 ; pas revu depuis |
| **Rappels d'habitude** à 07:13 : 5,3 à 6,9 s, tous les jours. Il s'allongeait, il est stable depuis le 24/12 | `SERVEURHP-slow.log` lignes 9877, 10276, 10416, 10626, 10794 | `RappelHabitudeServiceImpl.java:86` | À optimiser, sans urgence |
| **Fausses erreurs GRAVE** : vente non facturée ou prix sans mouvement, cas normaux écrits comme des erreurs | 51 fois (ventes) et 30 fois (prix) du 23 au 26/12 sur les 4 postes | `SalesServiceImpl.java:7317`, `SnapshotManager.java:1428` | Bruit à retirer : il cache les vraies erreurs |

Deux interblocages MariaDB, sans dégât connu : 23/12 07:30:28 (signal d'une vente ouverte, caisse 1) et 24/12 17:30:00
(relevé des réglages, caisse 2, `SupportWatchdog.java:275`). [F]

## 5. Réglages à faire sur place
1. **Serveur et switch** : vérifier le câble, le port du switch et la carte réseau de SERVEURHP (23/12, 11:09 et 12:20).
2. **Caisse 1** : délais de connexion toujours absents. Hors ouverture, PowerShell en administrateur, dossier
   `outils\officine` : `.\1-configurer-payara.ps1 -PoolSeulement -Redemarrer`. **Même commande sur les caisses 2 et 3**
   et sur le serveur, pour la reprise du pool (jusqu'à 60 s de gel par requête pendant une coupure).
3. **Les quatre postes** : le grand nettoyage de la mémoire Java arrête Prestige une fois par heure, jusqu'à 0,9 s sur le
   serveur et 0,6 s sur la caisse 1. La commande du point 2 pose aussi
   l'option qui évite cet arrêt : rien de plus à lancer. Contrôler ensuite que l'arrêt horaire a disparu.
4. **SMS** : contrat Orange expiré, envois refusés jusqu'au 26/12. Le renouveler.
5. **Alertes par mail** : adresse du support et adresse de l'officine vides ; aucune alerte ne part.
6. **Caisse 3** : onduleur, et mémoire à augmenter si possible.
7. **Caisse 4** : horloge décalée d'environ 16 s le 27/12. Sans effet aujourd'hui ; lancer `9-tache-heure.ps1`.
8. **Caisse 1** : processeur à 100 % par à-coups, même le jour de fermeture, alors que Prestige est au repos (médiane 0 %).
   Chercher dans le Gestionnaire des tâches : antivirus ou mise à jour Windows. [H]

## 6. Normal et sans importance
- Les dizaines de milliers de « gels » du 21/12 : onglet en arrière-plan, mal compté par l'ancienne sonde.
- « SSL certificate has expired », « ThreadLocal », « SLF4J », « HHH015007 » : écrits à chaque démarrage, sans effet.
- Calculs SQL de 2 à 6 s entre 00:25 et 00:27 : calcul de nuit prévu, personne n'attend.
- 248 lots périmés non marqués, 10 règlements sans détail, 500 commandes vides : anciens, **0 nouveau** le 28/12.
- « Trop d'essais » de connexion depuis un poste du réseau (21, 23 et 24/12) : mot de passe mal tapé, probablement. [H]
- **Mémoire et disque** : Java utilise au plus 3,3 Go sur 6 au serveur et 1,7 Go sur 3 aux caisses ; au moins 99 Go
  libres partout. Aucun manque de mémoire. [F]
- **Horloges** : serveur et caisses 1, 2, 3, 5 et 6 à 2 s près le 27/12. [F]

## 7. Limites
- Caisses 4, 5 et 6 absentes : on ne les voit que par MariaDB et le journal du support. La caisse 5, la plus touchée le
  23/12, n'est donc pas jugée ici.
- Le 26/12 est une demi-journée et le 27/12 est fermé : **la version du 23/12 n'a qu'une journée pleine, le 24/12.**
- Le journal du serveur ne contient rien du 22/12 02:10 au 23/12 17:41 (fichier manquant). Pas de rapport du jour du
  24/12 pour la caisse 3, ni du 24 et du 25/12 pour la caisse 2.
- Les 21 et 22/12 ne se comparent qu'en ordre de grandeur : la sonde a changé le 22/12.
- « Corrigé » veut dire présent dans le code relu, pas vérifié sur la version installée à capitale. Aucun test n'a été
  lancé et aucun défaut n'a été reproduit.
