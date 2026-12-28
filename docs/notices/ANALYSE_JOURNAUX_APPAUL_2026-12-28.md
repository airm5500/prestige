# Appaul : analyse des journaux du 23 au 27/12/2026

Lecture seule du dossier `appaul_23-27decembre` ; le 22 et le 28/12 servent de comparaison. Chiffres comptés par script :
aucun doublon entre les fichiers tournants. Noms retirés. Code cité : `wt-retours-2812` (`11db1b7e4`).
**Mesuré** = lu dans les journaux ; **hypothèse** = explication probable, non prouvée.

## 1. L'essentiel

- Le serveur va bien : base joignable à chaque relevé du 23 au 27/12, aucune coupure, mémoire et disque à l'aise.
- Ce qui gêne vient surtout des écrans : 64 gels en 5 jours, dont 52 sur un seul poste de gestion (`auto-wxe04w78`), et
  41 le seul 24/12.
- Le 23/12 de 09:19 à 09:51, des clôtures de vente ont été très lentes sur CAISSE11 (jusqu'à 22,4 s) et CAISSE22. Le
  serveur était calme : la cause est à chercher sur ces caisses, dont les journaux ne sont pas dans le dossier.
- L'inventaire (6 321 lignes) s'est bien clôturé le 27/12 à 13:51, en 6,8 s. Mais 8 impressions ont échoué pendant
  l'inventaire, à cause de modèles PDF absents (4) ou, très probablement, trop anciens (4) sur le serveur.
- Version en place : celle du 28/12 (04:31 UTC), installée le 28/12 à 04:52.

## 2. Jour par jour (mesuré, serveur et postes de gestion)

| Jour | Gels pendant le travail | Pire gel | Touches (dont plus de 300 ms) | Requêtes de plus de 1 s | dont tablettes | Pire requête |
|---|---|---|---|---|---|---|
| 22/12 | 8 (+ 257 sur l'écran du support) | 2,1 s | 5 826 (78) | 47 | 21 | 14,5 s |
| **23/12** | 15 | 2,5 s | 4 922 (94) | 43 | 29 | 11,0 s |
| **24/12** | 41 | 9,3 s | 13 421 (52) | 59 | 42 | 10,5 s |
| **25/12** (aucune activité d'écran) | 0 | - | 0 | 0 | 0 | - |
| **26/12** | 8 | 7,3 s | 5 640 (54) | 18 | 2 | 5,7 s |
| **27/12** (inventaire) | 0 | - | 1 818 (0) | 2 | 0 | 6,8 s |
| 28/12 (jusqu'à 06:19) | 0 | - | 4 (0) | 6 | 0 | 3,2 s |

« dont tablettes » compte la seule adresse `commande/commande-en-cours-items`. Les gels de démarrage de page ne sont pas
comptés.

**Versions et arrêts du serveur (tous voulus)**

| Quand | Quoi | Indisponible |
|---|---|---|
| 22/12 01:52 | Installation de la version du 21/12 (15:07 UTC) | non mesuré |
| 26/12 13:04:55 | Installation de la version du 26/12 (00:04 UTC), juste avant l'inventaire (créé à 13:08) | environ 2 min |
| 28/12 04:49:50 | Installation de la version du 28/12 (04:31 UTC) | environ 2 min 30 |
| 28/12 06:17:50 | Réglages de Payara lancés depuis l'écran du support, puis redémarrage ; prêt à 06:19:48 | environ 2 min |

Aucun arrêt brutal du serveur. Payara tournait sans redémarrage depuis le 10/12.

## 3. Ce qui gêne les caissières et les postes de gestion

1. **Clôtures lentes le 23/12, 09:19 à 09:51 (mesuré).** 4 signalements sur CAISSE11 (le premier : 22,4 s) et 1 sur
   CAISSE22. La caissière voit « Veuillez patienter » et peut revalider. Au même moment, sur le serveur : base en 0,7 ms
   au plus, processeur à 10 % au plus. *Hypothèse* : réseau, connexions de la caisse ou verrou entre deux ventes.
2. **Lectures simples de plus de 5 s à la vente (mesuré).** Des réglages très courts à lire apparaissent encore les 23
   et 24/12 (`KEY_LIGNE_COMPTANT_VO` le 24 à 19:01, `KEY_PRIX_REF_CAISSE` à 14:23), ainsi que la fiche d'un produit
   (24/12 à 16:50). Rien de tel dans les journaux du serveur : *hypothèse*, attente entre la caisse et la base.
3. **Validation d'une MAJ rapide de la réserve (24/12, 16:04)** : écran figé 9,3 s puis 2,8 s. 25 des 41 gels du jour sont
   sur l'écran de la réserve.
4. **Tâches en attente** : 18 gels, jusqu'à 7,3 s à l'ouverture de la liste (26/12 à 09:40).
5. **Saisie sur `auto-wxe04w78`** : 199 des 200 touches lentes de la période, dont 188 dans la recherche d'article. Le poste `auto-kc0i0ilt`
   utilise le même écran et n'a aucune touche lente sur 13 438. *Hypothèse* : ordinateur trop lent.
6. **CAISSE55, 23/12 à 12:17 et 12:19** : écran de vente désorganisé ; la remise en page automatique n'a pas
   suffi la seconde fois.

Heures de pointe des gels, du 22 au 27/12, démarrages compris et hors écran du support : 16 h (25 gels), puis 08 h (11).

**Requêtes du serveur de plus de 1 s, du 23 au 27/12 (122 en tout)**

| Adresse (`api/v1/...`) | Nombre | Médiane | Max | Code |
|---|---|---|---|---|
| `commande/commande-en-cours-items` | 73 | 1,2 s | 2,0 s | `OrderServiceImpl.java:1250` |
| `tableau-bord/evolution` | 8 | 2,7 s | 2,8 s | `TableauBordRessource.java:189` |
| `reglement-facture/tierspayants` | 9 | 2,3 s | 2,4 s | `ReglementFactureRessource.java:1184` |
| `balance/balancesalecash/analyse` | 4 | 1,3 s | 11,0 s | `BalanceVenteRessource.java:179` |
| `fichearticle/comparaison` | 1 | - | 10,5 s | `FicheArticleRessource.java:192` |
| `balance/balancesalecash` | 5 | 1,5 s | 1,5 s | - |
| `reserve/maj-rapides/{id}/valider` | 2 | 3,7 s | 4,5 s | `MajRapidesRessource.java:125` |
| `commande/clotureinventaire/{id}` | 1 | - | 6,8 s | `CommandeRessource.java:152` |
| `tableau-bord/top-marges` | 1 | - | 5,7 s | `TableauBordRessource.java:650` |
| `facture-subrogatoire/liste` | 4 | 1,3 s | 1,4 s | `FactureSubrogatoireRessource.java:84` |

- L'analyse de la balance sur 3 ans prend 11 s. C'était 37 s début décembre. Pendant celle du 23/12 à 18:30, le
  processeur est à 100 % et deux petites requêtes attendent 3,9 et 5,3 s.
- **PDF** : 3 éditions de plus de 1 s, toutes l'analyse de la balance (1,3 à 1,4 s). Les PDF des anciennes pages
  (inventaire, réserve, factures) ne sont **pas chronométrés** : leur lenteur ne peut être ni confirmée ni écartée ici.

## 4. Erreurs à corriger dans le logiciel

| # | Défaut | Preuve | Où | État |
|---|---|---|---|---|
| 1 | **Validation d'une MAJ rapide** : chaque ligne du panier est modifiée une par une, et l'écran se remet en page à chaque fois (8,8 s de mise en page sur 9,3 s, par pas de 79 ms) | `sonde-gels-2026-12-24.log`, ligne 1012 | `MajRapideGrid.js:671-673` | Gel mesuré, cause lue dans le code. Suspendre la mise en page pendant la boucle |
| 2 | **Tâches en attente** : jusqu'à 2 000 lignes affichées d'un coup (47 276 éléments dans la page) | `sonde-gels-2026-12-26.log`, lignes 72, 77 et 95 | `TachesInternes.js:79` ; `TacheInterneService.java:176` (`LIMIT 2000`) | Idem. Paginer ou n'afficher que les lignes visibles |
| 3 | **3 modèles PDF utilisés par le code mais absents du WAR** : feuille de comptage des emplacements (3 échecs), fiche d'écarts sans stock par emplacement (1 échec), suggestion réserve par rayon (1 échec, le 21/12) | `server.log_2026-12-28T06-18-12`, lignes 4075, 4191, 4758 et 4556 ; `server.log_2026-12-22T16-24-57`, ligne 3838 | `ErpRessource.java:104` et `:118`, `ws_generate_pdf.jsp:126`, `ws_generate_pdf_suggestion.jsp:134` | Confirmé : fichiers absents de `src/main/resources/reports`. Les y ajouter |
| 4 | **PDF de l'analyse d'inventaire** : 4 échecs le 27/12 (10:28, 10:47, 10:48, 13:59), champ « emplacement » inconnu. Le modèle du serveur est ancien et passe avant celui du WAR | même journal, lignes 9911, 10049, 10187, 11594 et 10040 | `ReportUtil.java:117` ; `AnalyseInvExportServiceImpl.java:85` | Erreur mesurée ; modèle ancien déduit (le modèle actuel n'a pas ce champ). Se replier sur le modèle du WAR |
| 5 | **Suppression d'une suggestion** : interblocage, erreur 500, sans nouvel essai (15, 21 et 22/12 ; aucun du 23 au 27) | `server.log_2026-12-22T16-24-57`, lignes 4634 et 4640 ; journal du support, lignes 52, 61 et 95 | `SuggestionRessource.java:376`, `SuggestionImpl.java:2749` | Erreur mesurée, conflit exact non connu |
| 6 | **Produit sans stock actif retiré sans rien dire de la liste d'une suggestion** ; une pile d'erreur par produit (68 le 22/12) | `server.log_2026-12-22T16-24-57`, ligne 14148 | `SuggestionImpl.java:2380` et `:2597` | Suspecté : lu dans le code, effet à l'écran non vérifié |
| 7 | **Articles d'une commande** : le stock est relu produit par produit | `requetes-lentes-2026-12-24.log` (42 lignes) | `OrderServiceImpl.java:1270` | Suspecté comme cause des 1,2 s |
| 8 | **Application mobile 4.10.0** : erreur « Null check » à la recherche d'un produit (23/12 à 12:05, une fois) | journal du support, ligne 42 | `vente_product_search.dart:236` | À transmettre au mobile |
| 9 | Bruit : 317 lignes d'étoiles écrites en erreur GRAVE pendant l'inventaire | même journal que 3, dès la ligne 4313 | `InventaireManager.java:1803` | À retirer |

## 5. Réglages à faire sur place

1. **SERVEUR** : dans `D:\CONF\LABOREX\REPORTS`, remplacer `analyse_inventaire.jrxml` par le modèle actuel et retirer
   l'ancien `analyse_inventaire.jasper` s'il existe. Y copier `rp_emplacements_comptage.jrxml`,
   `rp_fiche_inventaire_ecart_agent_emplacement.jrxml` et `rp_suggestion_reserve_rayon.jrxml`. Puis refaire ces 4 PDF.
2. **CAISSE22, CAISSE33 et SERVEURLENOVO** : connexions à la base encore non réglées le 28/12. Hors ouverture, PowerShell
   en administrateur, dossier `outils\officine` : `.\1-configurer-payara.ps1 -PoolSeulement -Redemarrer`. Le SERVEUR est
   réglé depuis le 28/12.
3. **CAISSE11 et CAISSE22** : récupérer leurs journaux du 23/12 et vérifier câble et switch.
4. **Poste `auto-wxe04w78`** (192.168.1.46) : vérifier mémoire, processeur et programmes ouverts.
5. **Clavier** : une touche est restée enfoncée 10 min sur `auto-kc0i0ilt` le 22/12 (deux fois), et 57 s sur
   `auto-wxe04w78` le 23/12. Regarder ce qui est posé dessus, ou la douchette.
6. **Tablette `SUNMI V3_MIX_445`** : écran laissé ouvert, il interroge le serveur toutes les 30 min, même la nuit. Le fermer.
7. **SERVEUR, processeur occupé par un autre programme que Payara** : le 26/12 de 00:13 à 13:16 (environ 15 à 30 %) et
   le 27/12 de 10:51 à 13:53 (environ 30 %). Si cela revient, noter le programme dans le Gestionnaire des tâches.
8. **SMS** : forfait Orange expiré, 94 envois ignorés au dernier bilan. Le renouveler. Renseigner aussi l'adresse mail des
   alertes (`SUPPORT_EMAIL`) et celle de l'officine (`usermail`), toutes deux vides.
9. **Accès depuis Internet** : le serveur a reçu des connexions directes depuis des adresses publiques (22, 23, 24 et
   26/12). Vérifier la redirection de la box ; préférer un VPN et ne jamais exposer le port 4848.
10. **Horloge de `auto-kc0i0ilt`** : en retard d'environ 1 min sur le serveur. Activer la synchronisation Windows.

## 6. Normal, sans importance

- 257 gels le 22/12 de 01:38 à 01:43 : écran du support, un par seconde, la nuit. Sans doute un onglet en arrière-plan.
- 356 messages « No password credential found » le 28/12 de 06:17:50 à 06:18:22 : effet des réglages, réglé au redémarrage.
- Certificats expirés, « ThreadLocal », SLF4J et « static metamodel » à chaque installation.
- Contrôles de nuit : aucun nouveau cas (commandes sans ligne 500, plafond de l'échantillon ; factures 104 ; règlements
  123). Suggestions sans ligne : 13, contre 39 début décembre.
- Sauvegardes de 08:35 et 19:15 : 21 à 25 s, sans verrou.
- Mémoire de Payara : 1,75 Go au plus sur 5. Mémoire libre du serveur : 11,3 Go au moins. Disque : 45 Go libres. Pire
  minute du ramasse-miettes : 1,0 s le 25/12, sans activité.

## 7. Limites

- **Aucun journal des caisses** : le fichier « rapports-caisses » ne contient que SERVEUR. Les gels et lenteurs des
  caissières sont donc presque invisibles ici.
- Le journal du support (109 lignes) donne la première date, la dernière et un total : pas de compte par jour.
- `SERVEUR.rar` n'est pas une copie du dossier : il contient `SERVEUR.err` (104 Mo, sans doute le journal d'erreurs de
  MariaDB). Non extrait, selon la consigne : il pourrait éclairer les clôtures lentes et les interblocages.
- Requêtes lentes de MariaDB et pauses de mémoire : journaux désactivés jusqu'au 28/12.
- Sur les installations du 26/12 et du 28/12, la durée va de l'arrêt noté à la fin du déploiement.
- Rien n'a été reproduit : chaque correction demande d'abord un test qui échoue.
