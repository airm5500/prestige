# Contre-vérification des étapes C et D

**Avis défavorable à la mise en production en l’état.** Plusieurs défauts peuvent fausser l’origine d’un gel, faire apparaître des données nominatives dans le rapport ou compromettre le nettoyage du test e2e.

Revue statique du diff `e4620e54c..db9f2bf6d`, sur la branche demandée. Aucun fichier modifié, aucune connexion à un serveur, aucune écriture en base, aucun test exécuté. Le dossier de configuration interdit n’a pas été ouvert.

Les tests proposés ci-dessous sont des **contre-exemples déduits du code**, à exécuter ultérieurement dans un environnement de test.

Les références aux classes Java du rapport sont relatives à `src/main/java/rest/service/impl/serveur/`.

## 1. Filtre, surveillant et réglages

| Gravité | Origine | Constat et preuve à ajouter |
|---|---|---|
| **Bloquant** | Introduit | **Le filtre attend le disque.** `SlowRequestFilter.java:95,139-143` exécute la purge et l’écriture dans le `finally` de la requête. `JournalJour.java:70-85,93-99` prend un verrou, ouvre le fichier, lit sa fin et écrit. Un disque bloqué immobilise les requêtes lentes suivantes. **Test** — bloquer artificiellement l’écriture du journal et vérifier qu’une seconde requête terminée rend immédiatement la main. |
| À corriger | Introduit | **La journalisation peut déclencher une fausse alerte de lenteur.** `SlowRequestFilter.java:95-105` recalcule la durée après `noterLocal`. Le temps du disque entre donc dans le seuil du support. **Test** — requête de 1,9 s, seuil de 2 s, journalisation de 300 ms. Attendre zéro alerte. |
| À corriger | Introduit | **Échec TCP et absence de mesure sont indiscernables.** `TrajetBase.java:120-130`, `SupportWatchdog.java:240-241`, `outils/diagnostic/trajet-base-par-poste.sql:14-20`. Deux tentatives TCP échouées donnent le même `null` qu’un passage volontairement sans mesure. Avec un `SELECT 1` réussi, le diagnostic peut conclure « normal ». **Test** — six mesures TCP programmées toutes échouées, trente mesures SQL réussies à 2 ms. Refuser le verdict normal. |
| À corriger | Introduit | **Le cache de l’écran conserve aussi un échec et autorise plusieurs mesures simultanées.** `TrajetBase.java:137-150`. La connexion est effectuée hors verrou. Deux ouvertures concurrentes peuvent mesurer ensemble. Une panne transitoire peut rester affichée pendant une minute. **Test** — deux appels synchronisés à cache vide, puis un échec suivi d’un rétablissement à 15 s. Vérifier le nombre de connexions et la fraîcheur indiquée. |
| À corriger | Introduit sur mécanisme préexistant | **Seuil MariaDB décimal tronqué.** `ReglagesServeur.java:94,135-143,244-245` convertit la valeur en `long`. Une valeur de `1.900000` devient `1` et apparaît correcte. **Test** — fournir `long_query_time=1.900000` et attendre `A_AJUSTER`. |
| À corriger | Introduit | **La liste fermée asadmin autorise davantage de valeurs que le réglage proposé.** `ApplicationPayara.java:32-36,89-103` accepte toute rotation de 7 à 9 chiffres et tout historique de 1 à 3 chiffres. `ConfigPayara.java:55-58,477-482` produit seulement 20 Mio et éventuellement 30 fichiers. **Test** — exiger le refus de `rotationLimitInBytes=1000000` et d’un historique de `1` dans cette nouvelle commande. |

Le dernier constat concerne la validation des arguments. Je n’ai pas établi qu’un utilisateur de l’écran pouvait fournir directement une commande arbitraire.

**Points conformes**

- `SlowRequestFilter.java:115-146` intercepte les exceptions ordinaires et `LinkageError` de la nouvelle journalisation. Cela protège contre les erreurs d’écriture usuelles, sans garantir l’absence de ralentissement.
- `TrajetBase.java:97-130` espace effectivement les tentatives du surveillant et limite leur nombre à deux par mesure.
- `ReglagesServeur.java:246-250` et `MesuresServeurReglagesTest.java:57-68` maintiennent `skip_name_resolve` hors de l’application automatique par l’écran.
- `ApplicationPayara.java:89-103` conserve la vérification intégrale des formes de commandes.

## 2. Confidentialité et chemins de fichiers

### B1 — Une valeur SQL peut se retrouver dans le rapport

**Bloquant — introduit.**

`RapportJour.java:135-155` recherche la première occurrence de `FROM`, `INTO`, `UPDATE`, `TABLE` ou `JOIN` dans le texte SQL entier, sans distinguer les chaînes littérales et les commentaires.

Contre-exemple de test unitaire, avec une valeur fictive :

```java
assertEquals("SELECT t_client",
    RapportJour.nature("SELECT 'FROM DUPONT' AS x FROM t_client"));
```

Le résultat déduit du code est `SELECT dupont`.

Cette valeur est ensuite conservée dans le JSON (`RapportJour.java:629-632`) et publiée dans le HTML (`RapportJourHtml.java:124-127`).

Autre cas à tester :

```java
assertEquals("UPDATE t_client",
    RapportJour.nature("/* FROM DUPONT */ UPDATE t_client SET x=1"));
```

La garantie « jamais une valeur » n’est donc pas tenue.

### B2 — Les routes peuvent conserver du texte nominatif

**Bloquant — faiblesse préexistante, nouvelle exposition introduite.**

`RequetesLentesJournal.java:37-39,58-64` réutilise `SondeGelsJournal.java:134-184`. Ce dernier accepte comme segment un texte en minuscules conforme à `[a-z][a-z0-9_-]{0,40}`.

```java
assertFalse(RequetesLentesJournal
    .route("/prestige/api/v1/recherche/dupont")
    .contains("dupont"));
```

Cette assertion échoue d’après le code.

Les UUID sont bien remplacés par `{id}` et les paramètres sont retirés. La protection ne couvre toutefois pas les identifiants textuels ordinaires.

Le filtre historique utilise également l’URI brute pour certains événements du support, `SlowRequestFilter.java:171-189`. Cette dernière exposition est préexistante.

### Autres constats

| Gravité | Origine | Constat et test |
|---|---|---|
| À corriger | Préexistant, réutilisé | `SondeGelsJournal.java:458-468` vérifie l’adresse **avant** de supprimer les caractères interdits. `X-Poste` contenant `192.168.1.5!` devient `192.168.1.5`. Tester le refus après nettoyage. |
| À corriger | Introduit | `RequetesLentesJournal.java:25,56-64` autorise un login tel que `prenom.nom@exemple.fr`. `SondeGelsJournal.java:462-463` autorise également un nom de personne comme nom de poste. Tester ces valeurs si l’exigence « rien de nominatif » inclut les employés. La notice prévoit explicitement les comptes, ce périmètre doit donc être distingué des données patient. |
| À corriger | Introduit | `JournalJour.java:72-84`, `GardeJournal.java:102-117`, `RapportJourService.java:83-89` suivent les liens symboliques existants. Les noms sont maîtrisés, mais le confinement physique dans `logs` n’est pas garanti si un lien y existe déjà. Tester sur un répertoire temporaire isolé avec un fichier cible extérieur et vérifier qu’il reste intact. |

**Points conformes**

- `JournalJour.java:31,43-52` interdit la traversée de répertoires par le préfixe.
- `RapportJourHtml.java:16-40,43-64,75-149` échappe correctement les caractères HTML dans les cellules et les textes dynamiques examinés.
- `SlowRequestFilter.java:122-129` décode `X-Poste` et traite les erreurs de décodage.
- Le nouveau journal ne conserve directement ni le corps HTTP ni la chaîne de paramètres.

L’échappement HTML protège le rendu. Il ne corrige pas les fuites de valeurs décrites en B1 et B2.

## 3. Exactitude du rapport

### B3 — Les intervalles des gels sont inversés

**Bloquant — introduit.**

La sonde existante enregistre l’heure à laquelle elle **constate la fin** du blocage.

- `src/main/webapp/general/resources/js/sonde-gels.js:844-870` calcule l’écart déjà écoulé et enregistre `heure()`.
- `RapportJour.java:255-261,458-460,499-523` utilise cette heure comme début, puis ajoute la durée du gel.

Exemple reproductible :

| Événement | Horaire |
|---|---|
| Gel réel de 8 secondes | 10:00:02 → 10:00:10 |
| Heure enregistrée par la sonde | 10:00:10 |
| Requête Payara du même poste | 10:00:03 → 10:00:06 |
| Intervalle utilisé par le rapport | 10:00:10 → 10:00:18 |

Le rapport peut classer ce gel « navigateur » alors qu’une requête lente le recouvrait. Inversement, une requête ayant commencé après le gel peut être désignée comme origine.

**Test** — construire ces quatre valeurs et attendre `serveur`. Ajouter une deuxième requête commençant à 10:00:14 et vérifier qu’elle ne change pas l’origine.

La même erreur concerne les opérations lentes, `sonde-gels.js:548-552` et `RapportJour.java:486-489`.

### B4 — Une erreur du pool devient automatiquement une panne réseau

**Bloquant pour le diagnostic — introduit.**

`GardeMachine.java:125-158` renvoie `null` pour plusieurs situations différentes :

- pool absent ;
- appel précédent bloqué ;
- délai dépassé ;
- interruption ;
- exception SQL quelconque.

`GardeJournal.java:74-78` les transforme toutes en `coupure`. `RapportJour.java:329-340,506-508` classe ensuite le gel en `reseau`, avant toute autre vérification.

**Test** — simuler une erreur SQL locale sans panne réseau ou un pool indisponible, puis produire un gel dans la même minute. Attendre une origine inconnue ou une erreur de pool, sans compter une coupure réseau certaine.

Cette distinction est particulièrement importante dans une officine où chaque caisse dispose de son propre Payara.

### Autres défauts d’exactitude

| Gravité | Origine | Constat et test qui échoue |
|---|---|---|
| À corriger | Introduit | **Totaux MariaDB différents de la somme des postes.** `RapportJour.java:551-559,578,587-589`. Une requête dont le client n’a aucune ligne de poste reste dans le total général. Tester un client `192.168.1.81`, aucun relevé de ce client, machine `SERVEUR`. Total attendu égal à la somme des lignes. |
| À corriger | Introduit | **Les fenêtres perdent les gels après le 300e.** `RapportJour.java:46,526-530,663,700-708`. Les fenêtres sont calculées sur la liste déjà tronquée. Tester 300 gels le matin et 50 à 16:00. La fenêtre de 16:00 doit apparaître. |
| À corriger | Introduit | **Clients MariaDB absents des postes des fenêtres.** `RapportJour.java:717-720,736-738`. Une minute contenant seulement une requête MariaDB de `CAISSE4` affiche une liste de postes vide. Tester cette minute seule. |
| À corriger | Introduit | **Les redéploiements sont comptés comme redémarrages.** `RapportJour.java:295-301,668-675`. Tout événement autre qu’un arrêt propre est compté, même le libellé « redéploiement sans redémarrage ». Tester un seul redéploiement avec une JVM ancienne et attendre zéro redémarrage. |
| À corriger | Introduit | **Coupures dupliquées.** `RapportJour.java:329-340`. Deux mesures en coupure à 10:40 forment deux événements d’une minute, mais une seule minute dans l’ensemble. Tester deux mesures de la même minute et vérifier la somme des durées. |
| À corriger | Introduit | **Le cumul franchissant minuit recompte la veille.** `sonde-gels.js:225,969-974`, `RapportJour.java:421-442,532-549`. Un chargement ouvert avant minuit conserve son cumul. Tester dix gels avant minuit et aucun après, avec un nouveau relevé du même chargement à 00:05. Attendre zéro gel le deuxième jour. |
| À corriger | Introduit | **Le jour de réception remplace le jour de l’événement.** `SondeGelsRessource.java:104,119-126`, `RapportJour.java:97-105,421-425,458`. Un gel de 23:59:58 envoyé à 00:00:05 est rattaché à 23:59:58 du lendemain. Tester le franchissement de minuit et deux fuseaux distincts entre navigateur et Payara. |
| À corriger | Introduit | **Requêtes à cheval sur deux jours.** `RapportJour.java:213,255-261,354-357,382`. Une requête commencée à 23:59:55 pendant 15 s est absente des rapprochements du lendemain à 00:00:03. Tester cette requête avec un gel au début du deuxième jour. |
| À corriger | Introduit | **Journal MariaDB incomplet présenté comme complet.** `RapportJourService.java:45-46,205-210,234-246`, `RapportJour.java:634-637`. Seule la fin de 256 Mio est lue, sans indicateur de troncature. Tester un journal dont toutes les requêtes du jour recherché précèdent cette limite. Le rapport ne doit pas annoncer un zéro certain. |
| À corriger | Introduit | **Formats MariaDB non reconnus silencieusement.** `RapportJour.java:157-162,187-205,212-219`. L’heure dépend exclusivement de `SET timestamp=...;`. Une entrée avec `# Time:` exploitable mais sans cette instruction disparaît. Tester ce format et exiger soit une lecture, soit un avertissement explicite. |
| À corriger | Introduit | **Erreur sur une ligne MariaDB susceptible d’invalider toute la lecture.** `RapportJour.java:187-193`, `RapportJourService.java:205-210`. Une durée malformée correspondant à la regex provoque une exception de conversion. Tester deux entrées valides séparées par une entrée `Query_time: 1..2` et attendre la conservation des deux entrées valides. |
| À corriger | Introduit | **Chemin GC Windows avec lettre de lecteur mal extrait.** `RapportJourService.java:128-136`. La capture s’arrête au premier `:`. Tester une option `-Xlog:gc*:file=D:/diagnostic/gc.log:time` et attendre le chemin complet. Le script fourni contourne ce cas à `1-configurer-payara.ps1:157-165`. |
| À corriger | Introduit | **Appariement MariaDB trop affirmatif.** `RapportJour.java:509-513`. Toute requête MariaDB simultanée suffit, quel que soit son client. Tester un gel de CAISSE1 et une requête exclusivement issue de CAISSE2. La notice définit effectivement cette priorité temporelle, mais elle ne suffit pas à établir la causalité dans une base partagée. |
| Mineur | Introduit | **Le pire gel peut provenir du démarrage.** `RapportJour.java:451-462`. Un gel de démarrage de 20 s et aucun gel de travail donnent zéro gel avec un pire gel de 20 s. Tester la cohérence de ces deux colonnes. |

### Points vérifiés favorablement

- Le dédoublonnage des relevés identiques avec identifiant de chargement et séquence est présent, `RapportJour.java:425-437`.
- La règle du maximum entre détail et cumul est appliquée par chargement, `RapportJour.java:532-549`.
- Les gels exclusivement connus par cumul reçoivent une origine inconnue.
- Les totaux de gels, requêtes Payara et opérations lentes sont calculés par addition des postes, `RapportJour.java:566-589`.
- Le chemin relatif MariaDB est résolu contre `datadir`, `RapportJourService.java:214-222`.
- Les dates GC avec décalage horaire sont converties dans le fuseau local, `RapportJour.java:109-125`.
- Le seuil de pause notable est bien inclusif à 100 ms, `RapportJour.java:47,399-405`.

## 4. Concurrence, fichiers et robustesse

| Gravité | Origine | Constat et test |
|---|---|---|
| **Bloquant** | Introduit | **Fichier temporaire partagé entre producteurs du même rapport.** `RapportJourService.java:56-89`. Deux demandes concurrentes ou une demande pendant la tâche nocturne utilisent le même `.tmp`, avec troncature et remplacement. Tester deux producteurs synchronisés écrivant des JSON différents et vérifier que le fichier final est toujours un JSON complet provenant d’un seul producteur. |
| À corriger | Introduit | **Le déplacement n’est pas demandé atomique.** `RapportJourService.java:89` utilise seulement `REPLACE_EXISTING`. Tester une défaillance de remplacement avec un rapport précédent valide et exiger sa conservation. |
| À corriger | Introduit | **La méthode nocturne peut garder aujourd’hui.** `RapportJourService.java:75-80` ne vérifie pas que le jour est terminé. L’appelant actuel passe bien hier, `GardeMachine.java:110-115`. Tester directement `produireEtGarder(LocalDate.now())` et exiger l’absence de fichier. |
| À corriger | Introduit | **Un rapport incomplet peut rester définitivement en cache.** `RapportJourService.java:60-71,180-210`. Si MariaDB est inaccessible lors du premier calcul d’un jour passé, les consultations suivantes renvoient le rapport incomplet. Tester une première lecture en panne puis une deuxième avec le journal disponible. |
| À corriger | Introduit | **Les 20 Mio peuvent être dépassés.** `JournalJour.java:74-84`. La marque est ajoutée sans réservation préalable de son espace. Tester une première ligne occupant exactement le plafond, puis une seconde ligne. Vérifier `taille <= plafond`. Même faiblesse préexistante dans `SondeGelsJournal.java:541-556`. |
| À corriger | Introduit | **La purge des requêtes lentes dépend d’une nouvelle requête lente.** `SlowRequestFilter.java:118-121,150-157`, `GardeMachine.java:161-165`. Sans nouvelle lenteur, les anciens journaux peuvent rester indéfiniment. Tester un journal âgé de 31 jours et plusieurs passages du gardien sans requête lente. |
| À corriger | Introduit | **Un fil JDBC bloqué peut rester bloqué indéfiniment.** `GardeMachine.java:125-150`. Le délai borne l’attente du gardien, sans libérer la tâche en cours. Une connexion bloquée avant `setQueryTimeout` empêche toutes les mesures suivantes. Tester une acquisition de connexion bloquée qui ignore l’interruption, suivie d’un rétablissement simulé. |
| À corriger | Introduit | **Les opérations disque ne sont pas bornées.** `GardeMachine.java:88-105`, `GardeJournal.java:102-112`. Si `force(true)` reste bloqué, `enCours` reste vrai et les minutes suivantes disparaissent. Tester une écriture suspendue pendant trois passages et attendre des relevés signalant l’indisponibilité. |
| À corriger | Introduit | **L’arrêt dépend du disque avant de demander l’arrêt du fil.** `GardeMachine.java:77-83`. Si l’écriture de l’arrêt bloque, `shutdownNow()` n’est jamais atteint. Tester l’arrêt avec un journal bloqué. |
| Mineur | Introduit | **Changement de jour pendant une mesure.** `GardeMachine.java:92,99-100,168-170`. La date de la ligne est prise au début, celle du fichier à la fin. Tester une mesure démarrée à 23:59:58 et terminée à 00:00:03. La ligne se retrouve dans un fichier dont le rapport la rejettera. |

**Points conformes**

- `JournalJour.java:70-85` sérialise les écritures dans une même JVM et un même chargeur de classes, par préfixe.
- `JournalJour.java:135-150` limite la purge aux noms de fichiers reconnus et datés de plus de 30 jours.
- `GardeMachine.java:88-105` empêche bien deux exécutions simultanées de `minute()`.
- `GardeMachine.java:126-130` évite l’accumulation de nouvelles tâches JDBC derrière la première bloquée.
- `RapportJourService.java:56-71` ne lit ni ne garde normalement le rapport du jour courant par le chemin de consultation.

## 5. Scripts d’installation

### B5 — Le contrôle de `skip-name-resolve` peut accepter une configuration insuffisante

**Bloquant — introduit.**

Dans `outils/officine/10-mesures-mariadb.ps1:74-97`, `::1` suffit à valider un compte `localhost`, alors que le commentaire de la ligne 92 indique que Prestige se connecte en TCP sur `127.0.0.1`.

Contre-exemple à ajouter à `-Essai` :

```powershell
Verifier 'IPv6 seul ne couvre pas IPv4' `
    (JugerComptes @("outil`tlocalhost", "outil`t::1")).Count 1
```

Le code actuel retourne zéro raison de refuser.

Autre défaut, les comptes sont regroupés dans une table PowerShell `@{}` insensible à la casse, lignes 76-83. Deux identifiants différant seulement par la casse peuvent donc être confondus.

```powershell
Verifier 'comptes distincts par la casse' `
    (JugerComptes @("Outil`tlocalhost", "outil`t127.0.0.1")).Count 1
```

Enfin, la présence d’un autre compte du même nom sur `%` ou `127.0.0.1` ne démontre pas que ses droits et ses modalités d’authentification sont équivalents. La requête des lignes 145-152 ne lit que `user` et `host`.

### Autres défauts des scripts

| Gravité | Origine | Constat et test |
|---|---|---|
| **Bloquant** | Introduit | **Un refus ne retire pas une activation déjà présente dans le fichier.** `10-mesures-mariadb.ps1:156-170,183-187`. Si `my.ini` contient déjà `skip-name-resolve=1` et que les comptes sont jugés incompatibles, le script peut malgré tout redémarrer MariaDB. Tester avec un faux client, un faux service et cette configuration. Attendre que le redémarrage soit empêché. |
| À corriger | Introduit | **Lecture de comptes invalide acceptée.** `10-mesures-mariadb.ps1:77-80,120,162-166` ignore les lignes non découpables et considère une liste vide comme valide. Tester un résultat non vide mais malformé et exiger un refus. |
| À corriger | Introduit | **La lecture de `my.ini` peut afficher un secret existant.** `10-mesures-mariadb.ps1:100-101,137-139`. Le filtre recherche les mots-clés partout dans la ligne et affiche celle-ci entière. Tester `password=secret # slow_query_log` et vérifier que la sortie ne contient pas `secret`. |
| À corriger | Introduit | **Le nom du journal n’est pas validé.** `10-mesures-mariadb.ps1:33,145-149,159`. `$FichierLent` est interpolé tel quel dans SQL et dans la configuration. Tester uniquement la construction des chaînes avec une apostrophe ou un retour à la ligne, sans exécution SQL. Attendre un refus préalable. |
| À corriger | Introduit | **Les variantes commentées en fin de ligne peuvent produire un doublon.** `10-mesures-mariadb.ps1:47-55`. Une directive existante `skip-name-resolve # commentaire` ne correspond pas au motif. Tester cette directive puis l’application de `Regler` et compter les directives actives. |
| À corriger | Introduit | **`-Annuler` après `-Mesures` modifie des réglages étrangers aux mesures.** `1-configurer-payara.ps1:130-142`. Il remet également les fils HTTP et les paramètres JDBC à des valeurs fixes, retire les diagnostics et ne restaure pas l’historique précédent. Tester avec une configuration personnalisée et un faux `Asadmin`, puis comparer l’état avant et après le cycle. |
| À corriger | Introduit | **`-PoolSeulement` ne règle plus uniquement le pool.** `1-configurer-payara.ps1:144-146,194-196`. L’appel à `ReglerMesures` reste exécuté après la branche. Tester que cette option n’émet aucune commande JVM ou de rotation. |
| À corriger | Introduit | **Les options JVM négatives sont interprétées comme actives.** `1-configurer-payara.ps1:108-112` recherche seulement le nom de l’option. Tester `-XX:-ExplicitGCInvokesConcurrent` ou `-XX:-DisableExplicitGC` et attendre une correction. |
| Mineur | Introduit | **Historique annoncé de 30 fichiers mais seuil effectif de 20.** `1-configurer-payara.ps1:16-17,114-121`. Avec 25 fichiers, le script ne modifie rien. Tester la cohérence avec la valeur documentée. |

**Points conformes**

- Le mot de passe demandé au lancement n’est pas placé dans une variable PowerShell ni transmis explicitement comme argument, `10-mesures-mariadb.ps1:151-153`.
- La branche `-Essai` se termine avant la lecture de `my.ini` et l’appel MariaDB, lignes 104-136.
- La suppression des doublons classiques avec variantes tiret/souligné fonctionne dans `[mysqld]`, lignes 43-63.
- La branche `-Mesures` seule est distincte du réglage général, `1-configurer-payara.ps1:141-143`.

## 6. Écran « Rapport du jour »

Fichier `src/main/webapp/general/app/view/support/SupportServeur.js`.

### B6 — Une ancienne réponse remplace le détail sélectionné

**Bloquant pour la fiabilité de la consultation — introduit.**

Lignes 1167-1178, `rapportJourAffiche` empêche uniquement une nouvelle demande identique pendant son chargement. Le rappel remet cette variable à `null` sans vérifier que le jour est toujours sélectionné.

Scénario de test :

1. Sélectionner le 14 décembre.
2. Retarder sa réponse.
3. Sélectionner le 15 décembre.
4. Rendre la réponse du 15, puis celle du 14.
5. Vérifier que la grille sélectionne le 15 et que le résumé ainsi que les six grilles détaillées montrent toujours le 15.

Le code actuel permet au 14 de remplacer le 15.

Le même problème existe pour deux chargements successifs de périodes, lignes 1138-1163.

### Autres défauts d’affichage

| Gravité | Origine | Constat et test |
|---|---|---|
| À corriger | Introduit | **Les minutes difficiles n’affichent pas leur heure.** `RapportJour.java:264-266,697-699` fournit `HH:mm`. `SupportServeur.js:1074-1075` applique `substring(11)`, donc retourne une chaîne vide. Tester le rendu de `10:40`. |
| À corriger | Introduit | **Les bornes des coupures sont invisibles.** `RapportJour.java:332-336`, `SupportServeur.js:1180-1182`. Même découpage incorrect des champs `debutMinute` et `finMinute`. Tester une coupure de 10:40 à 10:43. |
| À corriger | Introduit | **La mention « 300 plus longues » est fausse.** `SupportServeur.js:1209-1210`. `RapportJour.java:383,600-607,625-633` conserve les 300 premières chronologiquement. Tester 301 requêtes avec la plus lente en dernière position. |
| À corriger | Introduit | **Un échec de détail laisse les anciennes données visibles.** `SupportServeur.js:1173-1177`. Le rappel retourne sans vider ni signaler l’erreur. Tester un premier jour réussi suivi d’un deuxième jour en erreur. |
| À corriger | Introduit | **Un refus de période laisse l’ancienne consultation affichée.** `SupportServeur.js:1142-1152`. Les grilles sont vidées uniquement après succès. Tester une consultation valide suivie d’une période refusée. |
| Mineur | Introduit | **Le téléchargement ne présente pas le refus dans l’écran.** `SupportServeur.js:1227-1238`, `SupportServeurRessource.java:405-417`. Un lien est déclenché directement, sans traitement applicatif de l’erreur HTTP. Tester le téléchargement d’une période excessive. |

**Points conformes**

- Le plugin `champperiode` est correctement référencé avec le champ de début et le bouton déclencheur, `SupportServeur.js:1009-1015`, `ChampPeriode.js:29-33,114-119,277-285`.
- Le contrôle serveur limite effectivement la période traitée à 31 jours inclusifs, `SupportServeurRessource.java:349-364`.
- Les trois nouvelles ressources appellent le contrôle d’accès, `SupportServeurRessource.java:370-417`.
- Le téléchargement utilise un lien temporaire, sans ouverture explicite d’une nouvelle fenêtre.
- Les éléments dynamiques du résumé passent par `me.esc`, `SupportServeur.js:1212-1214`.

La visibilité réelle des composants à 1280 × 600 reste à vérifier dans un navigateur.

## 7. Tests et nettoyage e2e

### B7 — Le test e2e cherche une route que le producteur ne peut pas écrire

**Bloquant — introduit.**

Dans `src/test/e2e/sondes/test-rapport-jour-1612.js:41,53,118-123`, la route attendue est :

```text
api/v1/support/serveur/historique
```

Or `SondeGelsJournal.java:155-160,173-184`, appelé par `RequetesLentesJournal.java:37-39`, conserve seulement deux segments ordinaires après `api/v1`.

La route effectivement produite est :

```text
api/v1/support/serveur
```

Test de contrat minimal :

```java
assertEquals("api/v1/support/serveur/historique",
    RequetesLentesJournal.route(
        "/prestige/api/v1/support/serveur/historique"));
```

Cette assertion échoue par construction.

Cela compromet à la fois la recherche de la ligne provoquée et son nettoyage. Le test ne peut pas démontrer le rapprochement annoncé avec les fichiers de cette révision.

### B8 — Le nettoyage e2e n’identifie pas exclusivement ses propres traces

**Bloquant — introduit.**

Dans `test-rapport-jour-1612.js:50-60,114-123,199-207`, la suppression dépend seulement du login, de la route et de la position après le cliché initial.

L’identifiant `sondeId` est pourtant disponible à la ligne 114.

Deux conséquences :

- une requête concurrente du même compte et de la même route peut être supprimée ;
- une ligne ajoutée par Payara entre la lecture et `writeFileSync` peut être perdue.

**Test** — utiliser un journal temporaire contenant une ligne du test et une ligne concurrente de même login et même route avec un autre `sondeId`. Exiger la conservation intégrale de la seconde. Ajouter une écriture concurrente entre lecture et remplacement.

La discordance de route décrite en B7 empêche actuellement le nettoyage normal. Après correction de cette discordance, le défaut de sélection subsistera.

### Tests qui peuvent passer à tort

| Test | Gravité | Ce qu’il ne prouve pas |
|---|---|---|
| `RapportJourCoherenceTest.java:264-271` | À corriger | Vérifie l’origine réseau et l’appartenance aux origines autorisées. Remplacer toutes les autres origines par `navigateur` peut laisser ces assertions vertes. Ajouter des cas déterministes pour base, serveur, navigateur et absence de recouvrement. |
| `RapportJourCoherenceTest.java:292-300` | À corriger | Compare MariaDB à `parClient`, pas à la somme des lignes `postes`. Le défaut des clients inconnus reste invisible. |
| `RapportJourCoherenceTest.java:89-91,305` | À corriger | Incrémente le compteur attendu pour chaque démarrage, y compris les redéploiements. Le test reproduit le défaut du calcul. |
| `RapportJourCoherenceTest.java:334-364` | À corriger | Le secret est placé après la vraie table et recherché avec sa casse initiale. `nature()` convertit la capture en minuscules. Tester un secret avant le véritable `FROM`, avec recherche insensible à la casse. |
| `MesuresServeurReglagesTest.java:130-147` | À corriger | Refuse des commandes manifestement étrangères, mais ne vérifie pas les valeurs numériques non conseillées que la nouvelle regex accepte. |
| `TrajetBaseEspacementTest.java:105-118` | À corriger | Vérifie 60 connexions sur une heure en appels séquentiels réussis. Ne vérifie ni les appels concurrents ni le cache après échec. |
| `10-mesures-mariadb.ps1:117-120` | À corriger | Considère normal qu’une liste vide de comptes autorise le réglage et ne teste pas la différence IPv4/IPv6 ou la casse des utilisateurs. |
| `test-rapport-jour-1612.js:84,101` | À corriger | Compare seulement l’existence du rapport avant et après. Un rapport d’aujourd’hui déjà présent, puis réécrit, satisfait l’assertion. Tester son absence effective. |
| `test-rapport-jour-1612.js:168-170` | À corriger | Recherche séparément identifiant, route et durée dans tout le HTML. Ces valeurs peuvent appartenir à trois lignes différentes. Vérifier une seule ligne complète. |
| `test-rapport-jour-1612.js:170` | À corriger | L’expression `SELECT ... FROM` ne détecte pas une valeur SQL isolée, les autres verbes, ni les valeurs nominatives conservées par erreur. |
| `test-rapport-jour-1612.js:195` | Mineur | Vérifie les fenêtres ExtJS au dernier instant seulement. Une fenêtre apparue puis refermée échappe au contrôle. |

### Le bilan avant/après de la base est incorrect

**À corriger — introduit.**

`test-rapport-jour-1612.js:79-83` accorde le privilège avant de relever l’empreinte de référence. Les lignes 203-209 retirent ensuite le privilège avant de comparer cette empreinte.

Si le compte ne possédait pas le privilège initialement, un nettoyage correct change le nombre de lignes par rapport à la référence et provoque un faux échec.

À l’inverse, si le retrait échoue, l’empreinte peut rester identique. Les erreurs de nettoyage ajoutées à `erreurs` après l’assertion de la ligne 196 ne sont pas toutes transformées en échecs du test.

`src/test/e2e/support/privilege-essai.js:16-28` confirme le fonctionnement de cette attribution temporaire.

**Test** — simuler un compte initialement sans privilège, puis deux scénarios de restauration, l’un réussi et l’autre en erreur. Seul le premier doit être vert.

Enfin, `test-rapport-jour-1612.js:201-211` ne protège pas toute la séquence de nettoyage. Une exception dans `retirerLignes()` peut empêcher la restauration du paramètre, du privilège et la libération du verrou.

## Priorités de correction

| Priorité | Travaux |
|---|---|
| **P0** | Empêcher la conservation de valeurs SQL et de segments nominatifs. Sécuriser le refus de `skip-name-resolve`. Corriger l’identification et le nettoyage des traces e2e. |
| **P1** | Sortir la journalisation du chemin bloquant des requêtes. Corriger les intervalles des gels, la qualification des coupures, le changement de jour et les réponses ExtJS désordonnées. |
| **P2** | Fiabiliser les producteurs concurrents de rapports, le plafond, la purge, la lecture des journaux incomplets et les totaux par poste. |
| **P3** | Corriger les libellés, les assertions trop permissives et les incohérences de réglages et d’annulation. |

**Conclusion.** L’architecture fournit les sources nécessaires à un diagnostic rétrospectif, mais les rapprochements temporels ne sont pas encore suffisamment fiables pour attribuer un gel à une cause. Surtout, les tests existants ne permettent pas de certifier les garanties de confidentialité, de non-régression et de nettoyage annoncées dans la notice.