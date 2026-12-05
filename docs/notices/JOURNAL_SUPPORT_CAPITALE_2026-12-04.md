# Journal du support de capitale : contrôle ligne par ligne (04/12/2026)

Source : `journal_support_20261204.xls`, généré le 04/12 à 23:31, dossier `CAPITALE_04122026`. Le journal compte
**28 événements**, du 03/12 à 01:02 au 04/12 à 21:01. Tous viennent de la version installée le 02/12 (`2026-12-02 04:12
UTC`).

Ce document reprend chaque événement et dit où il est traité dans `ANALYSE_JOURNEE_CAPITALE_2026-12-04.md`. Il ajoute
ce qui n'y était pas analysé : les 4 événements « Configuration de la supervision » (§ 3).

Les noms des employés ne sont pas recopiés. Aucune donnée de patient n'est lue.

## 1. Bilan

| Famille | Événements | Traités dans le rapport du 04/12 | Ajoutés ici |
|---|---|---|---|
| Arrêts de poste (surveillant) | 5 | 5 | — |
| Configuration de la supervision | 4 | **0** | 4 (§ 3) |
| SMS Orange | 4 | 4 | — |
| Erreurs à l'écran | 3 | 3 | — |
| Requêtes lentes et diagnostic | 7 | 7 | — |
| Contrôles de nuit (cohérence) | 4 | 4 | — |
| Purge du journal | 1 | 1 | — |
| **Total** | **28** | **24** | **4** |

## 2. Les 28 événements

« Occ. » est le nombre d'occurrences regroupées sur la ligne. « § » renvoie au rapport du 04/12.

| # | Quand | Occ. | Poste | Événement | Ce qu'en dit le rapport | État |
|---|---|---|---|---|---|---|
| 1 | 04/12 07:01 → 21:01 | 2 | CAISSE2 | Supervision : 1 anomalie sur 15 points | **non traité** | voir § 3 |
| 2 | 04/12 21:01 | 1 | CAISSE2 | Arrêt brutal, « arrêt forcé », ~35 min | § 2 : fermeture du soir sans arrêt propre du serveur, pas un plantage | constaté |
| 3 | 03/12 20:11 → 04/12 20:16 | 5 | — | SMS d'administration refusé par Orange (`POL0001`) | point E : contrat Orange expiré | mis de côté (à renouveler) |
| 4 | 04/12 12:05 → 17:19 | 2 | CAISSE6 | HTTP 400 « Bon introuvable » au pointage des bons | § 6 et action 7 : `PointageBonService.pointer` | suspecté, à reproduire |
| 5 | 04/12 14:32 | 1 | SERVEURHP | `me.down(...) is null` dans `ImpressionPrestige.js:109` (étiquetage pro) | § 6 et action 6 : écran fermé avant la réponse, même famille que `OGrid` | suspecté, pas de correctif |
| 6 | 04/12 14:15 | 1 | SERVEUR | Requête lente : tableau de bord (01/01 → 04/12, par mois) | § 5.1 : 15,4 s | constaté |
| 7 | 04/12 14:09 | 1 | CAISSE6 | Requête lente : articles vendus (01/07 → 04/12) | § 5.1 : 8,6 s | constaté |
| 8 | 04/12 08:18 | 1 | CAISSE6 | Diagnostic : « suggestion lente à l'ouverture, cause non identifiée » | § 5.1 : le diagnostic parle à tort d'ouverture, c'est le traitement | constaté |
| 9 | 04/12 08:18 | 1 | CAISSE6 | Requête lente : traitement d'une suggestion réserve | § 5.1 : 7,0 s | constaté |
| 10 | 03/12 08:42 → 04/12 07:55 | 2 | CAISSE6 | Supervision : 1 anomalie sur 15 points | **non traité** | voir § 3 |
| 11 | 04/12 07:01 | 1 | CAISSE2 | Arrêt brutal, « arrêt forcé », ~651 min (03/12 20:10 → 04/12 07:01) | § 2 : la nuit, poste éteint sans arrêt propre du serveur | constaté |
| 12 | 03/12 → 04/12 04:15 | 1 | — | Contrôle de nuit : 1 vente terminée sans mouvement de caisse | point H : stable, aucun nouveau cas | ancien |
| 13 | 03/12 → 04/12 04:15 | 271 | — | Contrôle de nuit : lots périmés non marqués | point H : 271 (274 le 02/12) | ancien, en baisse |
| 14 | 03/12 → 04/12 04:15 | 10 | — | Contrôle de nuit : dossiers de règlement sans détail | point H : stable | ancien |
| 15 | 03/12 → 04/12 04:15 | 500 | — | Contrôle de nuit : commandes sans ligne | point H : 500 = plafond de l'échantillon | ancien |
| 16 | 03/12 20:25 | 1 | — | Forfait SMS Orange expiré : envois suspendus 60 min | point E | mis de côté |
| 17 | 03/12 19:03 | 1 | CAISSE5 | Requête lente : facturation des groupes | point D et § 5.1 : 20,5 s, cause lue dans le code (une lecture par facture) | constaté, correctif proposé |
| 18 | 03/12 09:39 → 15:24 | 2 | poste MULTI | Déconnexion lente (> 5 s) | point C bis : 8,2 s à 09:19 ; rien dans les journaux à ces minutes | constaté, cause non établie |
| 19 | 03/12 15:00 | 1 | — | SMS d'administration refusé (`HTTP_401`, jeton expiré) | point E | mis de côté |
| 20 | 03/12 14:37 | 1 | SERVEUR | `OGrid is undefined` (`addBis.js:446`, étiquettes) | point G : corrigé sur integration (`564203bce`) | corrigé, **non installé** |
| 21 | 03/12 11:51 | 1 | SERVEUR | Requête lente : enregistrement d'une anomalie | § 5.1 : 8,7 s, aucun SQL lent | suspecté, à mesurer |
| 22 | 03/12 10:23 | 1 | — | SMS à un client refusé par Orange (`POL0001`) | point E | mis de côté |
| 23 | 03/12 08:42 | 1 | CAISSE6 | Arrêt brutal : coupure de courant, ~6 min | § 2 : coupure de courant de 08:36 | constaté |
| 24 | 03/12 08:41 | 1 | CAISSE5 | Supervision : 2 anomalies sur 15 points | **non traité** | voir § 3 |
| 25 | 03/12 08:41 | 1 | CAISSE5 | Arrêt brutal : coupure de courant, ~5 min | § 2 : coupure de 08:36 | constaté |
| 26 | 03/12 08:41 | 1 | CAISSE4 | Supervision : 1 anomalie sur 15 points | **non traité** | voir § 3 |
| 27 | 03/12 08:41 | 1 | CAISSE4 | Arrêt brutal : coupure de courant, ~5 min | § 2 : coupure de 08:36 | constaté |
| 28 | 03/12 01:02 | 1 | — | Purge manuelle du journal : 59 événements supprimés | § 3 : faite par le compte support | constaté |

## 3. Ce qui manquait : la configuration de la supervision (#1, #10, #24, #26)

À chaque démarrage, Prestige vérifie 15 points de sa propre configuration (`job/SupportPreflight.java`). Il inscrit
au journal les anomalies trouvées. Les journaux des postes donnent le détail.

**Anomalie 1, sur les 7 postes : destinataire des notifications.**

> notification activée mais `SUPPORT_EMAIL` est vide : aucun incident critique ne sera signalé

- Elle est relevée au dernier démarrage de chacun des 7 postes : SERVEUR, CAISSE1 à CAISSE6. Les journaux de CAISSE5
  la montrent déjà le 30/11.
- Conséquence : les incidents critiques (arrêt brutal, blocage) restent dans le journal, mais personne n'est prévenu.
  C'est le même constat que pour providence le même jour.
- **À faire (paramètre, sans mise à jour)** : remplir `SUPPORT_EMAIL` avec l'adresse du support, ou mettre
  `SUPPORT_NOTIFY_ENABLED` à 0 si personne ne doit être prévenu.

**Anomalie 2, sur CAISSE5 seule : réglage du pool de connexions.**

> pool `laborex_pool` : vérification activée ; manque : délai de connexion (`connectTimeout`) ; délai de lecture
> (`socketTimeout` : sans lui, une coupure fige la caisse) ; `tcpKeepAlive`

- Ce réglage a été passé sur les autres postes, pas sur CAISSE5.
- Conséquence : si le réseau coupe la liaison entre CAISSE5 et le serveur, la caisse peut rester figée au lieu de
  rendre une erreur. C'est le défaut constaté sur CAISSE44 le 18/11.
- **À faire, sur CAISSE5, PowerShell en administrateur, dossier `outils\officine` de Prestige** :
  `.\1-configurer-payara.ps1 -PoolSeulement`, puis redémarrer le domaine de CAISSE5, hors des heures d'ouverture.

## 4. Points à suivre, du plus urgent au moins urgent

1. **Installer la version de l'intégration à capitale.** Elle contient les correctifs déjà prêts : `OGrid` (#20),
   client sans principale, polices, et ceux du 04/12 et du 05/12.
2. **CAISSE5 : réglage du pool** (§ 3). Une commande, puis un redémarrage.
3. **`SUPPORT_EMAIL`** (§ 3), sur les 7 postes.
4. **Facturation des groupes lente** (#17) : correctif proposé dans le rapport du 04/12, pas encore fait.
5. **« Bon introuvable » au pointage** (#4) et **`ImpressionPrestige.js:109`** (#5) : suspectés, à reproduire puis
   corriger.
6. **Déconnexion lente** (#18) : mesurer chaque étape pour trouver la cause.
7. **Orange** (#3, #16, #19, #22) : renouveler le contrat. C'est à l'officine de le faire.
8. **Arrêts du soir de CAISSE2** (#2, #11) : éteindre le poste après avoir arrêté le serveur. Côté surveillant, les
   classer à part des vrais plantages, comme le propose le rapport du 04/12.
