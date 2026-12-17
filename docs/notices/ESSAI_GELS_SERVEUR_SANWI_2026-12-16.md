# Gels du poste SERVEUR de Sanwi : essai comparatif des versions (16/12/2026)

## 1. Question

Le 15/12, à Sanwi, seul le navigateur du poste SERVEUR gèle (425 gels de 1 à 3 s), quand la vendeuse est sur l'écran
de vente (`doventemanager`). Les gels arrivent seulement pendant que le comptable travaille sur un autre poste : liste
des ventes, recherche dans la réserve, balance de l'année. La part serveur des appels reste à 70 ms, et aucun code
JavaScript mesuré ne tourne pendant les gels (rapport d'analyse du 16/12, sections 2, 3 et 5).

L'utilisateur affirme que vendre sur le serveur a toujours marché, et soupçonne une régression de nos versions récentes.
L'essai compare donc, dans la même situation, la version que Sanwi avait avant le 14/12 et la version actuelle.

## 2. Réponse

**Aucune régression n'apparaît dans les conditions testées.** Les gels massifs de Sanwi (425 en une journée) ne se
reproduisent avec aucune version. L'essai fait jouer une vendeuse au clavier pendant qu'un comptable charge le même
Payara et la même base. Dans ces conditions, l'ancienne version et la nouvelle se comportent de la même façon.

- **Série principale (3 passages par version) :** 0 gel pour l'ancienne, 1 pour la nouvelle.
  - Ce gel dure 1 285 ms (série 1, passage 3, fin à 20:48:45).
  - Moins de 3 s plus tard, un autre java de 2 Go disparaît du poste, et la mémoire libre remonte de 2,1 Go au relevé
    suivant. Le lien entre les deux est probable, mais pas prouvé : **ce gel reste compté dans le résultat de la
    nouvelle version.**
- **Variante sur 2 cœurs, rejouée poste calme :** 0 gel pour les deux versions (§ 3).
- **Version exacte de Sanwi** (`e2b0105df`, livrée le 14/12) : **0 gel en 3 passages**, contre 0 pour l'ancienne jouée en
  alternance le même après-midi (série 4, § 3). Elle n'a aucun arrêt de 250 ms ou plus, contre 86 par heure pour
  l'ancienne avec le comptable.
- **Frappes de plus de 1 s :** aucune, dans aucun passage.
- **Exceptions de la vendeuse :** aucune dans les passages de référence. La seule a eu lieu dans le passage dérangé
  par d'autres sessions (série 2, passage 4).
- **Opérations :** l'ajout, le net et la clôture ont des durées du même ordre, et la part serveur est identique.
  - Le 9e décile de l'ajout varie davantage d'un passage à l'autre que d'une version à l'autre.
  - Avec le comptable, il va de 362 à 612 ms pour l'ancienne (7 passages, moyenne 486 ms) et de 416 à 572 ms pour la
    nouvelle (5 passages non dérangés, moyenne 490 ms).
- **Frappe :** la nouvelle version est même plus rapide (5 à 6 ms au 9e décile, contre 20 à 26 ms pour l'ancienne).

**Ce que le comptable a fait, par passage :**
- 6 ou 7 balances de l'année, de 14 à 17 s chacune ;
- 66 à 72 recherches dans la réserve, mot de 5 lettres tapé lettre par lettre, soit 197 à 216 appels
  `reserve/articles` (environ 3 par mot) ;
- la liste des ventes de l'année : 198 184 à 198 187 ventes selon le passage pour les séries 1 à 3. Les ventes de la
  vendeuse s'y ajoutent au fil des séries : la série 4 part de 198 193 à 198 196 et monte jusqu'à 198 245 en cours de
  passage.

**Portée.** L'essai écarte un défaut systématique du code du 14/12 qui gèlerait la vente dès que le comptable
travaille. Il ne couvre pas tout :
- Le comptable tourne ici sur la même machine. À Sanwi, il travaille depuis un autre poste.
- La durée est de 30 à 40 minutes de comptable par version. Un phénomène rare n'est pas exclu.
- La machine du laboratoire a plus de marge que celle de Sanwi. La variante sur 2 cœurs la rapproche, sans
  l'égaler.

**La piste à suivre est donc la machine SERVEUR de Sanwi** (§ 4).

## 3. Chiffres

### Synthèse par version (3 passages chacune, première minute du témoin écartée)

| Version | Phase | Minutes | Ventes | Gels ≥ 1,05 s | Frappes > 1 s | Frappe d9 | Ajout d9 | Net d9 | Opérations ≥ 1 s |
|---|---|---|---|---|---|---|---|---|---|
| ancienne `d1c9f22f4` | témoin | 12,0 | 55 | **0** (0, 0, 0) | 0 | 24 ms | 431 ms | 215 ms | 0 |
| ancienne `d1c9f22f4` | comptable | 30,1 | 137 | **0** (0, 0, 0) | 0 | 24 ms | 465 ms | 193 ms | 0 |
| nouvelle `e4620e54c` | témoin | 12,0 | 55 | **0** (0, 0, 0) | 0 | 6 ms | 553 ms | 219 ms | 1 |
| nouvelle `e4620e54c` | comptable | 30,4 | 140 | **1** (0, 1, 0) | 0 | 6 ms | 552 ms | 196 ms | 2 |

Le 9e décile (d9) de l'ajout est la médiane des 9es déciles des trois passages (avec un nombre pair de passages,
la valeur haute des deux du milieu), et non le 9e décile de toutes les ventes réunies. D'un passage à l'autre, il varie de 362 à 616 ms dans
l'ancienne et de 431 à 574 ms dans la nouvelle. Cet écart suit l'état du poste (voir le tableau système), pas la
version.

### Par passage (ordre chronologique)

| Passage | Phase | Ventes | Gels | Pire arrêt | Arrêts ≥ 250 ms | Frappe d9 | Ajout méd. / d9 | Part serveur de l'ajout (méd.) | Net méd. / d9 | Clôture méd. |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 ancienne | témoin | 18 | 0 | 187 ms | 0 | 24 | 325 / 431 | 71 | 169 / 266 | 557 |
| 1 ancienne | comptable | 46 | 0 | 226 ms | 0 | 24 | 323 / 465 | 75 | 162 / 194 | 514 |
| 2 nouvelle | témoin | 19 | 0 | 153 ms | 0 | 5 | 317 / 434 | 79 | 162 / 233 | 533 |
| 2 nouvelle | comptable | 48 | 0 | 186 ms | 0 | 4 | 259 / 431 | 59 | 144 / 174 | 475 |
| 3 nouvelle | témoin | 18 | 0 | 328 ms | 24 | 6 | 401 / 574 | 48 | 182 / 219 | 590 |
| 3 nouvelle | comptable | 46 | **1** | 1 285 ms | 51 | 6 | 396 / 572 | 47 | 179 / 196 | 638 |
| 4 ancienne | témoin | 17 | 0 | 349 ms | 9 | 41 | 407 / 616 | 63 | 183 / 215 | 707 |
| 4 ancienne | comptable | 43 | 0 | 410 ms | 40 | 39 | 437 / 612 | 48 | 176 / 193 | 660 |
| 5 ancienne | témoin | 20 | 0 | 167 ms | 0 | 20 | 220 / 362 | 41 | 128 / 132 | 419 |
| 5 ancienne | comptable | 48 | 0 | 173 ms | 0 | 21 | 250 / 362 | 47 | 133 / 139 | 415 |
| 6 nouvelle | témoin | 18 | 0 | 282 ms | 6 | 7 | 390 / 553 | 51 | 183 / 216 | 623 |
| 6 nouvelle | comptable | 46 | 0 | 319 ms | 20 | 7 | 375 / 552 | 44 | 183 / 200 | 590 |

Les durées sont en millisecondes. Les arrêts de 250 à 400 ms tombent presque tous pendant l'affichage d'un ajout. On
en voit dans les deux versions (passages 3, 4 et 6), et ils manquent dans les deux (passages 1, 2 et 5). Ils
apparaissent dès le témoin et ne grandissent presque pas avec le comptable. Ils viennent donc de l'état du poste à ce
moment-là, pas de la version ni du comptable.

### Ce que montre la mesure système (moyenne / pire ; processeur en % d'un cœur)

| Passage | Phase | Payara de domain10 | mysqld | Firefox de la vendeuse | Autres java du poste (Payara, Maven…) | Machine (16 fils) | Mémoire libre min. | Pages lues sur disque /s (pire) |
|---|---|---|---|---|---|---|---|---|
| 1 ancienne | témoin | 12 / 99 | 9 / 102 | 71 / 126 | 267 / 365 | 31 % / 39 % | 350 Mo | 57 122 |
| 1 ancienne | comptable | 8 / 80 | 22 / 153 | 65 / 145 | 221 / 360 | 31 % / 46 % | **72 Mo** | 122 358 |
| 2 nouvelle | témoin | 10 / 70 | 15 / 102 | 45 / 140 | 143 / 359 | 27 % / 42 % | 1 472 Mo | 16 007 |
| 2 nouvelle | comptable | 11 / 90 | 24 / 115 | 45 / 133 | 77 / 355 | 20 % / 36 % | 1 070 Mo | 125 461 |
| 3 nouvelle | témoin | 5 / 89 | 9 / 195 | 57 / 125 | 214 / 708 | 23 % / 63 % | 381 Mo | 5 372 |
| 3 nouvelle | comptable | 5 / 41 | 32 / 204 | 54 / 150 | 153 / 889 | 24 % / 73 % | **51 Mo** | 62 315 |
| 4 ancienne | témoin | 9 / 57 | 5 / 99 | 93 / 133 | 20 / 106 | 11 % / 23 % | 4 001 Mo | 7 627 |
| 4 ancienne | comptable | 5 / 35 | 24 / 197 | 90 / 141 | 20 / 132 | 14 % / 38 % | 3 209 Mo | 5 852 |
| 5 ancienne | témoin | 6 / 97 | 7 / 141 | 66 / 137 | 19 / 80 | 10 % / 32 % | 2 026 Mo | 5 845 |
| 5 ancienne | comptable | 5 / 45 | 23 / 143 | 56 / 134 (*) | 19 / 85 | 12 % / 31 % | 1 587 Mo | 6 600 |
| 6 nouvelle | témoin | 12 / 89 | 8 / 100 | 80 / 161 | 24 / 376 | 12 % / 39 % | 1 809 Mo | 163 691 |
| 6 nouvelle | comptable | 6 / 93 | 23 / 201 | 72 / 137 | 20 / 140 | 12 % / 32 % | 1 271 Mo | 32 175 |

(*) Un relevé aberrant du compteur WMI (62 142 %, au moment où un processus de Firefox se ferme) est écarté.

- **Le travail du comptable se voit surtout dans mysqld.** Sa moyenne passe de 5–15 % à 22–32 % d'un cœur, avec des
  pointes à 2 cœurs pendant la balance. Le Payara du domaine ne monte qu'à 5–12 % en moyenne. **Sur une machine qui a
  de la marge, cette charge ne touche jamais le navigateur.**
- **La pression mémoire ne suffit pas non plus à geler la vendeuse.** Aux passages 1 et 3, le poste est descendu à
  72 Mo puis 51 Mo de mémoire libre (les autres sessions étaient chargées), avec jusqu'à 125 000 pages lues par
  seconde sur disque. Il n'y a eu aucun gel, sauf celui qui finit à 20:48:45, moins de 3 s avant la disparition d'un
  java de 2 Go (lien probable, non prouvé).
- Le Firefox de la vendeuse utilise 45 à 93 % d’un cœur en moyenne. Ce poste a 16 fils et n'est jamais saturé
  (73 % au pire).

### Variante « cœurs partagés » : Firefox de la vendeuse et Payara limités à 2 cœurs

Le poste SERVEUR de Sanwi est plus petit que celui du laboratoire. Pour s'en rapprocher, le Firefox de la vendeuse et
le Payara ont été limités aux cœurs 0 et 1 (affinité `0x3`), avec le même comptable. mysqld n'est pas limité.

| Série | Passage | Version | Poste | Gels (témoin / comptable) | Frappe d9 | Ajout d9 (comptable) | Net d9 (comptable) |
|---|---|---|---|---|---|---|---|
| 2 | 1 | nouvelle | autres sessions modérées | 0 / 0 | 5 | 416 | 157 |
| 2 | 2 | ancienne | autres sessions modérées | 0 / 0 | 24 | 442 | 161 |
| 2 | 3 | ancienne | autres sessions modérées | 0 / 0 | 24 | 484 | 170 |
| 2 | 4 | nouvelle | **dérangé** (voir plus bas) | 1 / 4 | 6 | 609 | 266 |
| 3 | 1 | nouvelle | calme au départ | 0 / 0 | 5 | 480 | 186 |
| 3 | 2 | ancienne | calme au départ | 0 / 0 | 26 | 510 | 170 |
| 3 | 3 | ancienne | calme au départ | 0 / 0 | 26 | 524 | 182 |

Le 4e passage prévu dans la série 3 (nouvelle version) n'a pas été joué : une campagne du validateur a occupé le poste
de 02:27 au matin, puis le poste a redémarré. Sur 2 cœurs, la nouvelle version compte donc un passage au calme et un
passage modéré, tous deux sans gel.

**Le passage 4 de la série 2 n'a pas tourné seul.**
- Pendant ce passage, d'autres sessions du poste faisaient tourner des constructions Maven, des tests et leurs
  Payara : les autres java occupaient jusqu'à 12 cœurs (1,1 cœur en moyenne pendant le témoin, 2,6 avec le comptable).
  La machine est montée à 99 %.
- Quatre des cinq gels tombent pendant que les autres java occupent 6 à 12 cœurs : à 00:50 (3,7 s, 1,5 s et 1,6 s)
  et à 00:53 (2,1 s). Celui du témoin (1,8 s, à 00:49) tombe avec une machine à 82 %, mais peu d'autres java.
- Le relevé ne donnant pas les lignes de commande, l'attribution à telle session reste une déduction. La
  coïncidence, elle, est nette.
- D'après la règle des mesures, ce passage a été rejoué dans la série 3 : chaque passage y attend que la machine reste
  sous 15 % pendant 1 minute avant de démarrer. Rejoué ainsi, la nouvelle version ne gèle plus (0 / 0).

Même sur 2 cœurs, les deux versions se comportent pareil. Le seul écart régulier est en faveur de la nouvelle : la
frappe est quatre à cinq fois plus rapide (5 à 6 ms au 9e décile, contre 24 à 26 ms).

**Ce que la variante montre en plus.** Les seuls gels répétés de tout l'essai coïncident avec **d'autres programmes**
qui prenaient plusieurs cœurs à une machine déjà limitée. Rejoué au calme, le même passage ne gèle plus. Sur le poste du laboratoire, deux de ces programmes ont
été vus pendant les attentes :
- l'antivirus (`avp`), jusqu'à 1,3 cœur ;
- TeamViewer, 1 cœur pendant une prise en main à distance.

Ce sont deux pistes à vérifier en premier sur le poste SERVEUR de Sanwi.

### Série 4 : version exacte de Sanwi contre l'ancienne (17/12, 15:06 à 17:36)

Le WAR de la version livrée à Sanwi (`e2b0105df`) est joué contre l'ancienne (`d1c9f22f4`), sans limite de cœurs.
L'ordre des passages est croisé (ancienne, Sanwi, Sanwi, ancienne, ancienne, Sanwi), et chaque passage attend que la
machine soit calme (moins de 15 %). Les passages durent 4 minutes de témoin et 10 minutes de comptable, et chacun se
termine sur 10 contrôles réussis sur 10, paramètres rendus compris.

| Version | Phase | Passages | Minutes | Ventes | Gels >= 1,05 s | Arrêts >= 250 ms par heure | Frappes > 1 s | Frappe d9 (ms) | Ajout d9 (ms) | Net d9 (ms) |
|---|---|---|---|---|---|---|---|---|---|---|
| ancienne | témoin | 3 | 12,0 | 57 | **0** (0, 0, 0) | 45,0 | 0 | 22 | 382 | 147 |
| ancienne | comptable | 3 | 30,1 | 140 | **0** (0, 0, 0) | 85,7 | 0 | 22 | 382 | 150 |
| Sanwi | témoin | 3 | 12,0 | 60 | **0** (0, 0, 0) | 0,0 | 0 | 5 | 377 | 139 |
| Sanwi | comptable | 3 | 30,2 | 150 | **0** (0, 0, 0) | 0,0 | 0 | 5 | 381 | 138 |

- **Avec le comptable**, le 9e décile de l'ajout va de 361 à 606 ms pour l'ancienne et de 362 à 389 ms pour la
  version de Sanwi.
- **Le comptable fait le même travail avec les deux versions** : 7 balances de l'année par passage (médiane de 13,9 à
  14,0 s pour Sanwi, de 14,3 à 14,4 s pour l'ancienne) et 71 ou 72 recherches dans la réserve (213 à 216 appels).
- **Les arrêts de 250 ms ou plus** n'existent qu'avec l'ancienne, surtout au passage 1. Dans ce passage, le Firefox de
  la vendeuse prenait plus de processeur : en moyenne 95 % d'un cœur pour le témoin et 87 % avec le comptable, contre
  42 à 68 % dans les autres passages.
- **Autres programmes :** l'antivirus (`avp`) a pris jusqu'à 2,25 cœurs pendant le passage 4 (ancienne), sans gel.

## 4. Ce que cela veut dire pour Sanwi

- Aucun défaut du code de la vente n'a été mis en évidence : il n'y a rien à corriger dans Prestige pour ces gels,
  sans preuve nouvelle venue de Sanwi.
- À Sanwi, le gel vient d'une ressource que le poste SERVEUR ne fournit plus au Firefox de la vendeuse pendant que
  Payara et MariaDB servent le comptable. Les candidats sont :
  - un cœur, le disque ou la mémoire ;
  - un autre programme qui prend des cœurs au même moment (antivirus, TeamViewer, sauvegarde), comme l'a montré la
    variante sur 2 cœurs ;
  - Firefox lui-même (autres onglets, version, accélération matérielle).

  Ce laboratoire ne peut pas départager : sa machine a de la marge partout.
- Pour le prouver sur place, il faut lancer le relevé de cet essai (`src/test/e2e/gels-serveur/releve-systeme.ps1`)
  sur le poste SERVEUR de Sanwi, de 10:30 à 13:00 et de 17:00 à 20:00 (point 5 du rapport). C'est un script
  PowerShell autonome, sans installation. Toutes les 2 s, il relève le processeur, la mémoire, les défauts de page et
  le disque de Firefox, java et mysqld. Il note aussi **tout autre programme qui prend au moins un demi-cœur** (lignes
  « autre » : antivirus, TeamViewer, sauvegarde…). Il suffit ensuite de rapprocher ses relevés des gels horodatés par
  la sonde 2.0.

  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File releve-systeme.ps1 -Sortie C:\releve-sanwi.csv -Arret C:\releve-sanwi.arret -Pas 2
  ```

  Pour arrêter le relevé, il suffit de créer le fichier `C:\releve-sanwi.arret`. Le script ne lit ni la base ni les
  pages : il ne relève que des compteurs Windows.

### Relevés du 17/12 sur un poste de caisse relié au serveur

L'utilisateur a récupéré les journaux d'un poste de caisse (sonde 2.0, de 12:05 à 14:54) et le journal d'erreurs de
MariaDB du serveur. Aucune adresse n'est reprise ici.

- **Sonde :** 0 gel et 0 frappe de plus de 1 s sur 1 862 frappes. Le badge affichait « gels 0 · lentes 0 · op. 14 ».
- **Les 14 opérations lentes** du dernier chargement de la page sont :
  - 10 « Net » de 1,00 à 1,26 s, dont environ 800 ms dans le navigateur, juste au-dessus du seuil de 1 s ;
  - 4 « Net » de 17 à 19,5 s à 14:21, côté serveur.
- **Ces 19 s ne viennent pas d'une charge.** Aux trois blocages de la journée (08:58, 12:27, 14:21), la garde voit le
  poste au repos : processeur entre 2 et 14 %, plus de 4,5 Go de mémoire libre, disque normal.
- **Hypothèse principale : la résolution inverse des noms par MariaDB.** La concordance à la seconde est un indice
  fort, mais pas une preuve. Il faudra la confirmer par une mesure directe, ou par l'essai du remède ci-dessous. Les
  observations qui la fondent :
  - Payara jette une connexion coupée (« RAR9000 invalid connection ») et en ouvre une neuve.
  - MariaDB cherche alors le nom du poste qui se connecte (résolution inverse de l'adresse) avant de l'accepter. Sur
    ce serveur réinstallé, cette recherche prendrait environ 19 s.
  - Le journal MariaDB contient 3 017 de ces recherches dans la journée. À 14:21:19, il accepte 5 nouvelles connexions
    du poste, à la seconde où les « Net » partis entre 14:20:55 et 14:21:01 se terminent. Le même enchaînement se
    retrouve à 12:27 et à 08:58.
- **Remède proposé, non appliqué (base de production) :**
  - ajouter `skip-name-resolve` dans la section `[mysqld]` du `my.ini` de MariaDB et redémarrer MariaDB hors
    ouverture ;
  - avant cela, vérifier que les comptes de `mysql.user` sont déclarés avec `%`, `localhost` ou des adresses IP,
    sinon ils ne pourront plus se connecter.

## 5. Méthode

### Versions

| Nom | Commit | Contenu |
|---|---|---|
| ancien | `d1c9f22f4` | intégration du 11/12, 05:40:05 : la version « 2026-12-11 05:40 UTC » de Sanwi avant le 14/12 |
| nouveau | `e4620e54c` | intégration du 16/12 : la version du 14/12 de Sanwi (`1627b170a`, champ Produit modifié, appels après ajout et net), plus le champ Produit du 15/12 et la sonde 2.0 |
| sanwi | `e2b0105df` | version exacte livrée à Sanwi le 14/12, jouée en série 4 (17/12) |

Entre les deux, côté vente : `VenteCtr.js` (+599 lignes), `correctifs-affichage.js`, `sonde-gels.js` (sonde 2.0),
`toasts-internes.js` (nouveau), et les appels de contre-indications, quantités vendues et péremption proche.

### Montage (poste local)

- **Payara « serveur » :** domain10 (JDK 17), base `laborex_v1_db`. C'est une copie de bonne taille : 199 440 ventes
  en 2026 et 918 226 lignes. Chaque version est déployée, puis le domaine redémarre. On attend ensuite la fin du
  préchauffage du Pilotage avant de mesurer.
- **Vendeuse :** Firefox avec fenêtre, comme à Sanwi (instance à part, page toujours visible). Elle enchaîne des
  ventes au comptant au clavier :
  - CIP tapé dans « Produit » (110 ms entre deux touches), puis Entrée ;
  - quantité, puis Entrée, pour 1 à 4 lignes ;
  - Entrée sur « Produit » vide (net), montant reçu tapé, puis Entrée (clôture) ;
  - « Imprimer le ticket ? » : Non ;
  - 3 s de pause client entre deux ventes.

  La sonde des gels de Prestige est active dans les deux versions (`SONDE_GELS_ACTIF = 1`).
- **Comptable :** un second navigateur (Chromium sans fenêtre), sur le même Payara. Il fait en boucle :
  - la liste des ventes terminées du 01/01 à ce jour, puis 3 pages suivantes ;
  - l'écran de la réserve, avec 10 recherches tapées lettre à lettre (un appel `reserve/articles` à chaque pause) ;
  - la balance des ventes du 01/01 à ce jour.
- **Un passage :** 5 min de **témoin** (la vendeuse seule, la première minute de mise en route écartée), puis 10 min
  avec le **comptable**.
- **Ordre :** ancien, nouveau, nouveau, ancien, ancien, nouveau. Chaque passage n'a démarré qu'en l'absence de
  campagne du validateur (verrou global et verrou de domain7 absents). Chacun a été lancé par `avec-verrou.sh domain10`.

### Mesures

- **Dans la page de la vendeuse**, une sonde d'essai est posée avant les scripts de Prestige, la même pour les deux
  versions :
  - battement de 10 ms : un arrêt du fil principal de plus de 60 ms est relevé ;
  - un **gel réel** est un arrêt d'au moins 1 050 ms, page visible, comme dans le rapport ;
  - délai de frappe : de la touche à l'image dessinée.
- **Durées des opérations :**
  - ajout : de l'Entrée de la quantité à la ligne dans la grille ;
  - net : de l'Entrée sur « Produit » vide au curseur dans le montant reçu ;
  - clôture.

  Pour chacune, la part serveur est la durée de la requête vue par le navigateur.
- **Système, toutes les 2 s, par processus :**
  - processeur, entrées-sorties, mémoire privée et défauts de page : Payara du domaine, mysqld, Firefox de la vendeuse,
    Chromium du comptable, autres Payara ;
  - pour la machine : processeur, mémoire disponible, pages lues sur disque, disque (inactivité, file d'attente).

### Outils (dans `src/test/e2e/gels-serveur/`)

- `essai-gels-serveur-1612.js` : la vendeuse et le comptable pour un passage. Il nettoie ensuite le jeu d'essai
  (marque ZZAUDIT, ventes de l'essai, paramètres remis).
- `releve-systeme.ps1` : le relevé système, par les classes WMI (noms indépendants de la langue de Windows).
- `lancer-passages.sh` : la série. Chaque passage a son propre verrou ; l'attente d'une campagne se fait hors verrou.
- `analyse-gels-serveur.js` : les tableaux ci-dessous.

### Précautions

- **Aucun envoi réel pendant l'essai :** les SMS, mails, campagnes et rappels sont mis à 0, puis remis à leur valeur.
  `KEY_SMS_AVOIR_IMMEDIAT` valait 1 dans la base.
- **Aucune impression :** l'imprimante par défaut du poste est une vraie imprimante de tickets, et
  `KEY_IMPRIMER_TICKET_CAISSE` valait 0 dans la base (ticket imprimé sans question). L'essai le met à 1 et répond Non.
