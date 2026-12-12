# Gels et journaux : moaye, capitale, appaul (11/12/2026 et matin du 12/12)

Pièces déposées dans `C:\Users\AIRMAN\Downloads\analyses\analyses` :

| Officine | Pièces |
|---|---|
| moaye | Journaux Payara et GC du serveur, relevés de la sonde intégrée (11 et 12/12), export Tampermonkey de 07:23, profil Firefox |
| capitale | Journaux Payara et GC du serveur et des caisses 1 à 3, sonde intégrée de ces quatre postes, exports Tampermonkey des caisses 1, 2, 3, 4 et 6, journal du support |
| appaul | Journal du support seul : le dossier `appaul` est vide |

Analyse en lecture seule : aucune base touchée. Les postes sont désignés par leur nom de caisse ou leur adresse, jamais par le nom de la personne.

Statut des constats :
- **prouvé** : établi par les chiffres des pièces ;
- **hypothèse** : cohérent avec les pièces, mais à démontrer par un test.

## 1. En bref

1. **Le serveur n'est pas la cause des gels de la journée.** Les vrais gels (≥ 1 s) viennent tous du navigateur : des mises en page ExtJS en rafale sur l'écran de vente. Les appels REST en cours sont courts. Aucun gel ne coïncide avec une pause mémoire ou une erreur serveur. *Prouvé, moaye et capitale.*
2. **Le gel après chaque vente, corrigé le 11/12, a disparu à moaye.**
   - 601 clôtures, en 238 ms en moyenne, 580 ms au pire.
   - `resetAll` ne figure plus dans aucun gel.
   - Le profil Firefox montre ce qui reste après une clôture : environ 0,3 s, réparti en 7 mises en page. Celles-ci viennent des réponses des 4 appels lancés en même temps après la clôture (ticket, règlements, types de vente, natures). *Prouvé.*
3. **La sonde intégrée au WAR compte de faux gels** : 99,4 % à moaye, 99,7 % à capitale. Quand un onglet Prestige est en arrière-plan, Firefox ralentit son minuteur à 1 s, et la sonde y voit un « gel » de 1 000 ms à chaque seconde. Ses totaux (59 802 gels à moaye, 191 153 à capitale) sont donc à ignorer. La sonde Tampermonkey 1.5, qui écarte les pages cachées, donne les vrais chiffres. *Prouvé ; défaut confirmé dans le code (§ 5.1).*
4. **Trois causes de vrais gels sont identifiées dans l'écran de vente** :
   - une deuxième Entrée sur la quantité fait reconstruire tout l'écran ;
   - la relecture d'une vente assurance déclenche ses mises en page une à une ;
   - une rafale de frappes dans « montant reçu » relance le calcul à chaque touche.

   Voir le § 3.
5. **Trois animations CSS infinies dans l'en-tête et l'écran de vente** font redessiner toute la page 100 fois par seconde, même au repos. Elles occupent **21 à 29 % du fil principal** du navigateur en continu. *Prouvé par le profil Firefox de moaye, sur un poste rapide (i5-13500).*
6. **Capitale : les seules attentes serveur de la journée viennent de coupures réseau**, chacune entre un seul poste et la base. Le réglage « reprise du pool » des Payara les aggrave : jusqu'à 1 à 3 min de blocage. Ce réglage manque toujours, et caisse1 n'a aucun délai. *Prouvé ; la cause réseau exacte est une hypothèse.*
7. **Nette amélioration à capitale depuis le 01/12** :

   | Mesure | 30/11 | 11/12 |
   |---|---|---|
   | Ajout d'une ligne | 2,2 à 2,7 s | 0,3 à 0,4 s |
   | Validation | 5 à 7,4 s | 0,43 s |
   | Interblocages | 40 | 0 |
   | Clôtures en échec | 10 | 0 |
   | « Host blocked » | 24 540 | 0 |

8. **Appaul (support seul)** :
   - un interblocage à la suppression d'une suggestion à 13:45 (HTTP 500) ;
   - des requêtes triviales à plus de 5 s groupées à la connexion ;
   - forfait SMS Orange expiré ;
   - un poste encore sur l'ancien code de l'écran.

## 2. Versions installées

| Officine | WAR | Preuve |
|---|---|---|
| moaye | Build du 11/12, installé à 04:31 par la console d'administration, redémarré à 04:33. Il contient la correction de `resetAll` (`e400f21d2`) et la sonde intégrée, mais **pas** `d1c9f22f4` (05:40) : l'EJB `MajRapideDocuments` n'est pas chargé. Aucun autre déploiement jusqu'au 12/12 07:13. | `server.log_2026-12-11T12-42-14`, `gc.log.4` |
| capitale | `d1c9f22f4`, déployé de 06:39 à 06:50 sur les quatre Payara. | Colonne « Version » du support, `server.log` |
| capitale, détail | Le domaine du **serveur a été redéployé sans redémarrage**, sa JVM tourne depuis le 08/12. Le tas vivant passe de 390 à 550 Mo, la métaspace de 272 à 360 Mo, et les pauses montent jusqu'à 0,59 s. Ce n'est pas encore bloquant, mais chaque redéploiement à chaud en ajoute. | `serveur_capitale/gc.log` |
| appaul | `d1c9f22f4` (version `2026-12-11 05:40 UTC`). CAISSE44 et l'écran officine portaient encore `2026-12-06 23:46` jusqu'à 12:37 : page non rechargée, ou Payara de caisse pas encore mis à jour. | Journal du support |

## 3. Vrais gels : où passe le temps

### 3.1 Moaye : poste serveur (127.0.0.1), le seul qui vend

Le tri des 59 802 gels de la sonde intégrée laisse **33 gels de travail** :

| Poste | Gels | Écran |
|---|---|---|
| poste serveur | 19 | vente |
| 192.168.1.221 | 9 | suggestions et familles |
| 192.168.1.6 | 4 | |
| autre poste | 1 | |

Aucun gel de démarrage, aucun la nuit.

Les 19 gels du poste serveur ont deux origines :

| Type | Gels | Chaîne mesurée (sonde Tampermonkey, `ouLeTemps` et `actionsAvant`) |
|---|---|---|
| **A. Deux Entrée sur la quantité** | 11 | La 2e Entrée trouve le produit déjà vidé par le 1er ajout. `onQtySpecialKey` appelle alors `recoverVenteView`, qui détruit et recrée tout l'écran de vente (116 à 127 ms), puis relit la vente : `loadClientAssurance` 529 à 735 ms, `apresAjout` 156 à 377 ms. Mises en page : 1,1 à 1,5 s. |
| **B. Ouverture d'une vente en attente ou assurance** | 8 | `onRedirectTo`, puis `loadClientAssurance` (388 à 620 ms) et `rafraichirColonnesReferenceTp`. Mises en page : 0,6 à 1,4 s. |

- **Part du serveur dans les 25 opérations lentes : 201 à 751 ms. Part du navigateur : 627 à 1 915 ms.**
- `recoverVenteView` est un chemin de secours, prévu pour un « écran de vente corrompu ». Il a reconstruit l'écran **53 fois en une journée**.
- **Touches lentes** : 151 de 300 ms ou plus, toutes sur l'écran de vente du poste serveur, dont 22 d'une seconde ou plus. Elles tombent dans le champ quantité (100) et le champ produit (24). Les autres postes n'en ont aucune au-dessus de 228 ms.
- **Cumul par fonction** (appels de 20 ms ou plus, du 11/12 11:35 au 12/12 07:23) :

| Fonction | Appels | Total | Pire |
|---|---|---|---|
| mises en page | 21 784 | 676 s | 148 ms |
| `montantRecuChangeListener` | 5 909 | 187 s | 94 ms |
| `apresAjout` | 920 | 120 s | 492 ms |
| `showAssureContainer` | 86 | 33 s | 661 ms |
| `onTypeVenteSelect` | 58 | 30 s | 791 ms |
| `resetAll` | 526 | 28 s | 116 ms |

### 3.2 Capitale

- **Vrais gels** : un seul est vu par les deux sondes, à caisse2 à 17:32:59 (1,09 s, écran de vente). Le serveur-poste a enregistré 12 082 touches, aucune au-dessus de 100 ms.
- **Caisse2, 17:32:59.** Une rafale d'environ 40 caractères arrive en moins d'une seconde dans « montant reçu », soit 34 ms par touche, la cadence d'une douchette. Chaque touche relance `montantRecuChangeListener`, `montantRecuChangeCore` et `montantRecuHandler`, puis une mise en page. Au total, 590 ms de mises en page, et 43 touches attendent entre 1,0 et 1,35 s.
  - La rafale de 14:33 a le même profil : 17 touches tombent sur le bouton « Annuler » de l'alerte de montant.
  - Douchette dans le mauvais champ : *hypothèse*.
- **Vente assurance : 0,3 à 0,5 s de navigateur à chaque action.**

  | Poste | Fonction | Coût moyen |
  |---|---|---|
  | caisse3 | `onTypeVenteSelect` | 421 ms |
  | caisse3 | `choisirClientAssurance` | 367 ms |
  | caisse3 | `showAssureContainer` | 314 ms |
  | caisse2 | `loadClientAssurance` | 413 ms |

  C'est la principale source des touches de 300 ms à 1 s.
- **Opérations de vente.**
  - 4 834 relevées, dont **8 lentes (0,17 %)**.
  - Dans 7 de ces 8 opérations, le navigateur pèse 0,8 à 1,1 s.
  - La seule vraie attente serveur est la validation de caisse1 à 17:21:15, 14,4 s, pendant une coupure (§ 4).

### 3.3 Profil Firefox (moaye, poste serveur, 12/12 de 07:15 à 07:24, une vente)

Le nom du fichier dit « 11/12 16.18 », mais ses horodatages vont du 12/12 07:15:10 à 07:23:51.

- **Aucune tâche d'1 s ou plus, aucune touche lente** : 8,7 ms au plus au clavier. La sonde n'a rien relevé non plus sur cette fenêtre.
- **Pires tâches : 220 à 315 ms**, toutes de la même forme. Une réponse Ajax ou un clic lance un rappel de Prestige, puis `updateLayout`, puis une mise en page de tout l'écran de vente.
  - Le choix du type de règlement (`typeReglementSelectEvent`) prend 315 ms.
  - La suppression d'une ligne prend 285 ms.
  - Chaque ajout d'article prend 220 à 280 ms (`apresAjout`, `afficherInteractions`, `afficherContreIndications`).
- **Après la clôture** : 7 mises en page en 292 ms. La première vient de `resetAll` (81 ms, une seule, puisque la remise à zéro suspend les mises en page). Les suivantes viennent des rappels de `montantRecuHandler`, `refreshBtnClientComptant` et `fitGridToPanel`, et des 4 appels parallèles.
- **Fond permanent : le navigateur redessine 99,7 fois par seconde pendant tout l'enregistrement**, même au repos.
  - 94 % de ces passages servent à « mettre à jour les animations ».
  - Chaque passage repeint toute la page : l'icône des listes déroulantes 259 605 fois, chaque icône de pagination 52 914 fois.
  - Coût : **environ 2,2 ms de dessin toutes les 10 ms**, soit 21 à 29 % du fil principal. Chaque frappe et chaque mise en page doivent se glisser entre deux dessins.
  - Animations en cause :

  | Animation | Fichier | Propriété animée |
  |---|---|---|
  | `hdrLetterWave` | `header.css` l. 240 | `filter: drop-shadow` et `text-shadow` |
  | `hdrBellBeat` | `header.css` l. 689 | |
  | `seg-clignote` | `vente-theme.css` | `box-shadow` |

  Firefox ne peut confier aucune de ces propriétés à la carte graphique. Le dépôt compte d'autres animations infinies : `avoirPulse`, `vp-focus-beat`, `vp-bouton-beat`, `pilotage-clignote`…
  - Sur un poste plus lent que cet i5-13500, ce fond pèse d'autant plus. *Hypothèse, à mesurer sur une caisse lente.*

## 4. Journaux serveur

| Sujet | moaye | capitale |
|---|---|---|
| Verrous | 0 attente de verrou, 0 interblocage depuis l'installation | 0 dans Payara (journaux MariaDB non fournis) |
| Mémoire (GC) | 19 pauses en 26 h, 133 ms au pire, aucun Full GC hors redéploiement | Pas de tas plein. Pire pause : 0,59 s au serveur, après le redéploiement à chaud (§ 2). Full GC horaires (`System.gc()`). |
| Pool et base | Rien depuis le 09/12 22:59 | **3 coupures, chacune sur un seul poste pendant que les autres vendent** (tableau ci-dessous) |
| Exceptions (bruit) | `NoResultException` dans `SnapshotManager.getDalyTMouvementprice` (×5), NPE dans `OrderServiceImpl.getCommandeAmount` l. 1231 | Les mêmes (×13 et ×2), plus « Filling time » écrit en GRAVE |
| Divers | Certificat SSL expiré signalé à chaque démarrage ; adresse mail d'officine absente | Idem ; adresse mail du support vide sur les 7 postes |

Les trois coupures de capitale :

| Heure | Poste | Ce qui se passe | Pièce |
|---|---|---|---|
| 11:49 | CAISSE5 | Fil arrêté à l'ouverture d'une connexion, `horloge/public` bloquée 3 min 07 | Journal du support (pas de journal Payara fourni pour ce poste) |
| 16:02 à 16:05 | caisse2 | 481 « Communications link failure », pool saturé, `common/reglement` bloquée 1 min 09. Caisse1 vendait dans la même minute. | `caisse2_capitale/server.log*` |
| 17:21 | caisse1 | Validation de 14,4 s, réponse perdue (la vente est bien clôturée), `vente/search` à plus de 5 s | `caisse1_capitale/server.log` |

Comme chaque coupure ne touche qu'un poste à la fois, ce n'est pas MariaDB qui tombe, mais **le réseau entre ce poste et la base** (*prouvé*). La cause (câble, commutateur, Wi-Fi, veille de la carte réseau) reste une *hypothèse*.

Ces coupures durent parce que la **reprise du pool** n'est pas réglée : 6 essais espacés de 10 s, et le pool entier jeté sur une connexion morte. C'est le blocage de 1 min 09 vu à caisse2. Caisse1 n'a même ni délai de connexion, ni délai de lecture, ni maintien des connexions. Le diagnostic de démarrage de Payara le signale sur chaque poste.

## 5. Défauts relevés et corrections proposées

Rien n'est corrigé dans ce rapport. Chaque point de code devra, selon la règle, être prouvé d'abord par un test qui échoue.

| # | Défaut | Statut | Impact | Où | Correction proposée |
|---|---|---|---|---|---|
| 1 | Reconstruction de tout l'écran de vente sur une 2e Entrée dans la quantité | Chaîne prouvée ; « produit vidé par le 1er ajout » : hypothèse | 11 des 19 gels de moaye, 22 touches de 1 s ou plus, 53 reconstructions par jour | `VenteCtr.js`, `onQtySpecialKey` (appel de `recoverVenteView` l. 2359) | Si aucun produit n'est sélectionné, ignorer l'Entrée et remettre le curseur sur le produit. Garder la reconstruction pour un composant réellement détruit. |
| 2 | Relecture et passage en vente assurance sans suspension des mises en page | Prouvé | 8 gels à moaye ; 0,3 à 0,7 s par action dans les deux officines | `VenteCtr.js` : `loadClientAssurance`, `showAssureContainer`, `onTypeVenteSelect`, `choisirClientAssurance`, `onSelectClientAssurance` | `Ext.suspendLayouts()` puis `Ext.resumeLayouts(true)` dans un `finally`, comme `resetAll` (l. 6507). Compter les mises en page avant et après. |
| 3 | Animations CSS infinies : dessin de toute la page à 100 Hz | Prouvé (profil) | 21 à 29 % du fil principal en continu | `header.css` (`hdrLetterWave`, `hdrBellBeat`…), `vente-theme.css` (`seg-clignote`…) | Ne plus animer `filter`, `text-shadow` ni `box-shadow` (opacité ou transformation seulement). Jouer l'animation un nombre limité de fois. Respecter `prefers-reduced-motion`. Vérifier par un nouveau profil : presque plus de dessin au repos. |
| 4 | Sonde intégrée : faux gels des pages cachées | Prouvé dans le code : le minuteur de 100 ms (`sonde-gels.js` l. 277) ne regarde pas `document.hidden` | Relevés faussés à 99,4–99,7 % ; fichier de caisse3 à 13,7 Mo sur un plafond de 20 Mo | `src/main/webapp/general/resources/js/sonde-gels.js` | Reprendre le filtre de la version Tampermonkey 1.3 : ignorer l'écart si la page est ou a été cachée, marquer les 30 premières secondes, ne pas envoyer depuis une page cachée. |
| 5 | Sonde intégrée : champ `poste` toujours « SERVEUR » | Prouvé | Seule l'adresse distingue les postes | `SondeGelsRessource` l. 87 (identifiant du serveur, pas de la caisse) | Prendre l'identifiant envoyé par le poste. |
| 6 | Calcul relancé à chaque frappe dans « montant reçu » | Prouvé (coût) ; douchette : hypothèse | 43 touches de 1 s ou plus à caisse2 ; 187 s de cumul à moaye | `VenteCtr.js` : `montantRecuChangeListener`, `montantRecuHandler` | Regrouper les frappes rapprochées. Ne refaire `setValue` et `enable` que si la valeur change. Détecter une rafale de douchette avant l'alerte. |
| 7 | Après la clôture, 4 appels parallèles déclenchent chacun leur mise en page | Prouvé (profil) | ≈ 0,2 s | `VenteCtr.js` : `apresSucces` après `cloturer` | Une seule mise en page à la fin des 4 appels. Gain estimé : 290 ms ramenées vers 100 ms (hypothèse). |
| 8 | `barre-horizontale.js` `parcourir`, toutes les 600 ms | Prouvé (325 ms sur 9 min) | Faible | `barre-horizontale.js` l. 144 | Espacer, ou déclencher par un observateur. |
| 9 | Bruit dans les journaux | Prouvé | Aucun effet sur les lenteurs | `SnapshotManager.getDalyTMouvementprice` (`getSingleResult` puis `printStackTrace`) ; `OrderServiceImpl.getCommandeAmount` l. 1231 (commande nulle) | Traiter l'absence de résultat ; protéger le cas nul. |

### Exploitation (sans code)

- **Capitale** :
  - lancer `outils\officine\1-configurer-payara.ps1 -PoolSeulement -Redemarrer` sur le serveur et les caisses 2 et 3, puis vérifier les caisses 4, 5 et 6 ;
  - faire la configuration complète sur caisse1 ;
  - vérifier le réseau de CAISSE5, caisse2 et caisse1 (câble, commutateur, veille de la carte réseau) ;
  - redémarrer le domaine du serveur hors ouverture, et à l'avenir redémarrer après chaque redéploiement.
- **Tous les postes** : une seule page Prestige par poste. La seconde page, cachée, interroge le serveur chaque minute (`horloge/etat`, environ 180 ms) et remplit le relevé de faux gels.
- **Appaul** :
  - renouveler le forfait SMS Orange (envois suspendus depuis 10:28) ;
  - recharger les postes encore sur la version du 06/12 (Ctrl+F5) ;
  - fournir les journaux Payara et la sonde pour une analyse comme celle des deux autres officines.

## 6. Appaul : journal du support (33 lignes)

| Type | Occurrences | Détail |
|---|---|---|
| Interblocage (`Deadlock found`) | 2 + 1 échec Ajax 500 | 11/12 à 13:45, `DELETE /api/v1/suggestion/suggestion/…` |
| Requêtes de plus de 5 s | 31 | Endpoints sans calcul : `app/info` ×8, `user/auth` ×7, `pointage-affichage` ×3, `app-params/value/...` ×6, `officine`. Ils se groupent vers 07:27 et vers 14:33-14:37. S'y ajoutent `vente/search` et `reglement-facture/do-reglement` à 09:46, `ventestats` à 13:48, `balancesalecash/analyse` à 18:41. |
| SMS | 21 | Refus Orange POL0001, forfait expiré |
| Supervision | 19 | Réglages du pool ou des notifications incomplets sur CAISSE11, 22, 33, 44, 55, SERVEUR et SERVEURLENOVO |
| Cohérence (contrôle de 04:15) | 7 types | Commandes sans ligne ≥ 500, lignes d'inventaire sans stock ≥ 500, dossiers de règlement sans ligne 121, factures sans ligne 104, suggestions sans ligne 34 ; aucun nouveau cas |
| Sauvegarde | 2 | Lecture complète de la base à 08:35 et 19:15 |

Lecture :
- **L'interblocage** tombe sur le chemin mis en cause pour le blocage de SEMOIS le 11/12. Supprimer une suggestion déclenche, depuis V8.4.2, la procédure `proc_indicateur_sugges`, qui met à jour `t_famille`. Deux suppressions simultanées, ou une suppression pendant une vente qui met à jour les mêmes fiches, peuvent s'interbloquer.
  - *Hypothèse* : sans journal MariaDB (`SHOW ENGINE INNODB STATUS`) ni journal Payara, la cause n'est pas prouvée.
  - La correction SEMOIS du 12/12 ne change pas ce chemin.
- **Les requêtes triviales à plus de 5 s groupées** montrent un serveur ou un pool momentanément figé, pas une requête lourde. Le support signale en même temps les réglages du pool incomplets.
  - *Hypothèse* : même mécanisme qu'à capitale. Les journaux Payara sont nécessaires pour conclure.

## 7. Comment les chiffres ont été obtenus

- **Sonde intégrée** : une ligne JSON par minute et par page (`sonde-gels-*.log`). Les faux gels sont écartés par leur signature :
  - durée de 1 000 à 1 050 ms ou d'environ 2 010 ms, en série ;
  - aucune frappe pendant la période ;
  - plafond de 50 gels par envoi atteint.
- **Exports Tampermonkey** (`lentes-sonde-*.txt`) : ils servent de référence, parce qu'ils écartent les pages cachées et marquent le démarrage. Ils donnent la chaîne des fonctions (`ouLeTemps`) et les gestes qui précèdent (`actionsAvant`).
- **Profil Firefox** : format « processed ». Analyse du fil principal du processus qui porte Prestige : marqueurs, échantillons et piles.
- **Journaux** : Payara (`server.log*`), GC (`gc.log*`) et support (`.xls`), croisés à la minute avec les gels.
- Les scripts d'analyse, qui ne contiennent aucune donnée, sont restés dans le dossier temporaire de la session.
