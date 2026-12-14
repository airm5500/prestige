# Validateur : balayage d'ergonomie de tous les menus et campagne rapide (14/12)

Branche `PRES-/validateur-ergonomie-1412`, partie de `origin/integration/recette-2026-10-29` (7fe0dc961). Aucun code de
l'application n'est modifié : tests, lanceur et rapports du validateur seulement. Domaine d'essai domain4 (http 11090),
base clementine, WAR livré `prestige-officine-2026-12-14-7fe0dc961.war`.

## 1. Pourquoi la campagne ne voyait pas les défauts du 14/12

- Le validateur tournait sous **Chromium sans fenêtre** : Playwright le lance avec `--hide-scrollbars`, les barres de
  défilement n'y prennent aucune place et ne recouvrent rien. Les officines utilisent **Firefox** sous Windows 11, dont
  les barres sont **superposées** : au survol, elles recouvrent environ 12 px du bord droit (ou bas) de la zone.
- Aucun test ne jugeait l'aspect de tous les écrans : la recette des écrans vérifiait qu'ils s'ouvrent (hauteur, erreurs
  JavaScript), pas que leurs boutons sont visibles.

## 2. Chantier 1 : balayage d'ergonomie (`src/test/e2e/validateur/test-balayage-ergonomie.js`)

Parcours de **toutes les entrées de l'arbre de navigation** que voit le compte du test (menus de la base, droits, entrées
masquées ou remplacées par `correctifs-affichage.js` déjà retirées), chacune ouverte **par le vrai menu** (volet, rubrique,
entrée), sous Firefox (barres superposées), à **1280x600 et 1366x768** (`NAVS=firefox,chromium` ajoute Chromium).
Contrôles sur chaque écran, à son premier affichage :

| Famille | Contrôle |
|---|---|
| Bouton caché | chaque bouton visible (barres d'outils, pagination, onglets) entier dans la partie visible (fenêtre, parents qui masquent, barres de défilement déduites) et désigné par `document.elementFromPoint` en son centre ; refait souris posée sur chaque grille |
| Icône rognée | même contrôle pour chaque icône des colonnes d'action de la première ligne de chaque grille (l'écran peut être lui-même une grille) |
| Défilement horizontal | ni la page, ni la zone de contenu, ni un panneau, ni une barre d'outils ne défile en largeur |
| Premier affichage | écran « collé » : 95 % de sa zone ; autre écran : pas plus petit que sa zone en coupant son contenu, pas moins de 120 px, ne dépasse pas le bas de la fenêtre ; aussi l'écran ouvert à la connexion, et, avec un compte d'essai au profil chargé de commande, l'accueil puis le tableau de bord ouvert par la bulle |
| Erreurs | aucune erreur JavaScript, aucune réponse 500, l'écran s'ouvre par son menu |
| Grille large | grille plus large que l'écran : barre flottante voulue (25/10), listée pour information, jamais bloquante |

Gestes de l'utilisateur ajoutés pour que les grilles aient une première ligne : grille vide à l'ouverture → période
élargie à 12 mois et clic sur « rechercher » (lecture seule). Ne sont pas jugés : boutons désactivés ou sous le masque
d'une zone désactivée (ex. « Clôturer la caisse » quand la caisse est fermée), éléments sous un masque de chargement
(attendu jusqu'à 10 s).

Données : **aucune écriture** par les écrans (écritures interceptées, règle de `recette-ecrans.js`) ; seul le compte
d'essai `ZZE2E-ERGO` est créé puis retiré (utilisateur, rôle, sessions, journaux, préférences ; contrôlé à 0 ligne).

Exceptions : liste `EXCEPTIONS` commentée dans le test. Revue des 22 écrans à défilement horizontal : aucun défilement
voulu (barres d'outils trop larges comme Ajustement, zone de contenu débordée). Aucune exception posée ; toute ligne doit
venir d'une décision de l'utilisateur.

Rapports : `docs/validateur/ergonomie-1412/<version>/RAPPORT_ERGONOMIE.md` (défauts du 14/12 retrouvés, défauts par famille
avec statut « connu du 14/12 » ou « suspecté, à décider », résultat par menu et par taille) et `ergonomie.json` ; captures
des écrans en défaut, défauts encadrés de rouge, hors du dépôt dans `D:/projet/p3/validateur-journaux/2026-12-14/`.

### Preuve : échoue avant correction, passe après

| Version | Résultat | Durée |
|---|---|---|
| WAR 7fe0dc961 (tous les menus, 2 tailles, profil chargé de commande) | **4/4 défauts du 14/12 retrouvés** ; 322 écrans jugés, 127 en défaut (82 menus) | **12 min 16 s** |
| 7fe0dc961 + correctif `PRES-/retours-1412-tableau-bord` (sources locales) | Tableau de bord commande : OK aux deux tailles | 13 s |
| 7fe0dc961 + correctifs `PRES-/retours-1412-ecrans` (sources locales) | Retour fournisseur, Ajustement du Stock, Emplacement : OK aux deux tailles | 26 s |

Comment chaque défaut est reconnu (`CONNUS_1412`) :
- Retour fournisseur : icône « Imprimer le retour » de la colonne d'action visible 0x24 sur 24x24, son centre désigne le
  corps de la grille (coupée au bord droit, sous la barre) ;
- Emplacement : icône « Désactiver / Réactiver » visible 15x24 sur 24x24 (barre superposée) ;
- Ajustement du Stock : barre d'outils de 1575 px pour 1207 (1280x600) ou 1293 (1366x768), boutons « CSV », « Excel »,
  « Suggestion », « Inventaire » hors de vue ;
- Tableau de bord commande : 1247x123 dans une zone de 1247x499, contenu qui défile (bande étroite), zone de contenu
  débordée en largeur.

### Défauts suspectés, pour décision (WAR 7fe0dc961, détail dans le rapport)

| Famille | Écrans | Exemples |
|---|---|---|
| Icône d'action rognée au bord droit (barre superposée) | 29 | Factures, Liste des Règlements, Clients, Groupe et Compagnie d'Ass, Privilèges, Etat de contrôle Achats |
| Bouton caché ou rogné | 56 | barres d'outils trop larges (Liste de Caisse, Visualisation de la caisse, Tiers-payants, Contre-indications « Nouvelle règle »), pagination sous le bord de la fenêtre à 1280x600 |
| Écran qui dépasse le bas de la fenêtre | 40 | Grille de Remise, Catégorie Client, Gérer Famille, statistiques annuelles, accueil (tableau de bord, 95 px) |
| Défilement horizontal | 22 | barres d'outils de Liste des ventes dépôts, Liste de Caisse, Chiffre d'Affaires 20/80 ; zone de contenu de Modèles de notification, Workflow remise |
| Grille plus large que l'écran (information) | 20 | barre flottante voulue |

Le correctif général de `PRES-/retours-1412-ecrans` (place des barres superposées réservée dans la mise en page des
colonnes de grille) devrait faire tomber une grande partie des icônes rognées ; un balayage sur la version fusionnée le
dira.

### Balayage complet avec les deux correctifs réunis

Fusion locale (jamais poussée) de `origin/PRES-/retours-1412-ecrans` (bfdddfbe1) et `PRES-/retours-1412-tableau-bord`
(a1313afa1), servie en sources locales sur le WAR 7fe0dc961 ; les deux branches ne touchent que `general/` (JavaScript
et CSS). Rapport : `docs/validateur/ergonomie-1412/correctifs-reunis/`, 14 min 26 s.

| Famille | WAR 7fe0dc961 | Avec les correctifs |
|---|---|---|
| Écrans en défaut (menu x taille) | 127 sur 322 (82 menus) | 90 sur 322 (65 menus) |
| Icône rognée | 29 écrans | 7 écrans |
| Bouton caché | 56 | 56 |
| Défilement horizontal | 22 | 20 |
| Premier affichage | 40 | 38 |
| Défauts du 14/12 retrouvés | 4/4 | 0/4 (corrigés) |

Le tableau de bord commande ouvert par la bulle du profil chargé de commande passe aussi avec le correctif. Le point
incertain de Codex est donc levé : c'était le même défaut. Restent à décider :
- icônes rognées : Commande en cours, Etat de contrôle Achats, Gérer workflow remise, Gérer Grossistes, Achats mensuels
  fournisseurs, Evolution mensuelle ventes Société, Model Notification ;
- barres d'outils plus larges que l'écran : Liste des ventes dépôts, Liste des avoirs, Suivi dossier client,
  Contre-indications, Journal des ventes en saisie, Interactions, Visualisation de la caisse, Liste de Caisse, Articles
  vendus récap, Tiers-payants, Suivi mouvement article2, Travaux d'inventaire, Gestion des réserves, CA 20/80,
  Statistiques unités vendues, Classification ABC, Feuille de match ;
- zone de contenu plus large que l'écran : Gérer workflow remise, Rapport de Gestion2, Model Notification ;
- boutons du bas sous le bord de la fenêtre à 1280x600, et l'accueil (tableau de bord) qui dépasse de 95 px.

## 3. Chantier 2 : deux niveaux de campagne

- `MODE=complet` (défaut, la nuit, environ 3 h 30) : tout le catalogue, comme avant, plus le module `ergonomie`.
- `MODE=rapide` (`-Rapide` dans `outils/validateur/lancer-validateur.ps1`) : tous les tests unitaires Java (56 classes,
  91 s), les 26 tests d'écran critiques de la liste (25 lors de la campagne jouée, plus les lots du retour
  fournisseur ajoutés après Codex) `RAPIDE` de `catalogue.js` et le balayage d'ergonomie. Sortie
  `docs/validateur/<date>-rapide`, journaux `validateur-journaux/<date>-rapide` : jamais mêlée à la campagne de nuit.
- Tableau de bord : titre « campagne RAPIDE », bandeau orange « ce n'est PAS la campagne complète », colonne Mode et
  durée réelle ; modules sans test en mode rapide en **gris** (« non joué en mode rapide »), jamais verts ; table des
  tests rapides avec la raison de chaque choix. Une reprise (`REPRISE=1`) d'une campagne de l'autre mode est refusée.

Choix des tests (raison détaillée dans `RAPIDE`, `catalogue.js`) : historique des campagnes du 06 au 14/12
(`resultats.json` et `constats.json` de 17 campagnes, journaux `validateur-fusion-1112-*.log`). Retenus d'abord ceux qui
ont attrapé un vrai défaut (rudes stock : 6 défauts corrigés le 06/12 ; déconditionnement fiche : 2 ; liste de caisse ;
correction du billetage ; saisie des périmés PE-01/PE-03 ; vente assurance CA-03 ; bilan vente comptant), puis ceux qui
couvrent seuls un risque d'argent, de stock, de caisse ou de numérotation (ventes comptant, assurance, carnet ; ticket Z ;
réception, annulation et double clic de BL ; droits de clôture ; invariants de la base en dernier). Écartés du mode
rapide : recette des écrans (26 min, couverte par le balayage), activité multi-postes (8 min), délais d'affichage, fiche
article lot 9 (9 min), GS1, kits, commandes, saisie de fiche.

### Campagne rapide jouée en entier

Jouée le 14/12 de 04:03 à 08:05 sur domain4, base clementine, WAR 7fe0dc961 (le rapport affiche le commit de la branche
de test, f80b9edc4 : le WAR, lui, est 7fe0dc961). Résultats : `docs/validateur/2026-12-14-rapide/`.

| Durée | Valeur |
|---|---|
| Tests unitaires Java (56 classes, toutes vertes) | 1 min 31 s |
| 26 tests d'écran, premier passage | 25 min 28 s, dont le balayage 12 min 25 s |
| Échecs rejoués seuls (règle du 06/12) | 15 min 45 s |
| **Temps de test réel** | **environ 43 min** (27 min sans les rejeux) |
| Durée de bout en bout affichée au tableau de bord | 4 h 01 min : le reste est de l'attente du verrou global, tenu par les validateurs de domain7 et domain9 et par d'autres sessions |

Le tableau de bord affiche bien « campagne RAPIDE », le bandeau orange et 13 modules en gris « Non joué (mode rapide) ».
Décision : Rouge, à cause de 7 échecs, tous rejoués seuls avec le même résultat :

| Test | Échec | Classement |
|---|---|---|
| test-balayage-ergonomie | 193/323 (les écrans en défaut du point 2) | attendu : défauts ergonomiques du WAR 7fe0dc961 ; module non critique (orange) |
| test-rapprochement-ligne-comptant | ticket assurance, bloc client 8025 / net 3270 | suspecté, propre à clementine (21/21 sur capitale avec 7fe0dc961 le 13/12) |
| repro-carnet | solde du carnet d'essai 0 au lieu de 5 000, puis retour carnet en **erreur 500** | précondition de la base, puis 500 suspecté (10/10 sur capitale et plaque) |
| test-facturation-carnet-depot | arrêt au nettoyage initial (clé étrangère `vente_reglement`) | test qui dépend de la base : même arrêt sur plaque le 14/12 |
| test-correction-billetage-0312 | ticket Z du 23/11/2024 vide avant et après | précondition de la base (même échec sur plaque) |
| test-ticketz-balance-especes-0512 | jour d'essai sans vente hors CA ; CA du Z 8 009 213 / balance 8 022 341 | précondition, puis écart suspecté (même famille d'échec sur plaque) |
| invariants-base (campagne) | aucun mouvement de stock dans la période de la campagne | précondition : les tests de la campagne rapide ne laissent pas de mouvement de type 02 sur clementine |

Aucun de ces échecs ne vient du code de cette branche (validateur seulement) ; ils montrent que la campagne rapide doit
être jouée sur une base préparée pour le validateur (capitale), comme la campagne de nuit. Ils sont à confier aux
sessions concernées.

## 4. Contre-vérification Codex

Codex (lecture seule) : `docs/notices/codex-validateur-ergonomie-1412/RETOUR_CODEX.md`. Il a rejoué `test-jugement.js`
(14/14) et `node --check` (code 0). Reconfirmation point par point, avec la règle : on ne corrige que ce qu'un test prouve
en échec.

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1. Ce que le balayage peut manquer | confirmé : menus de débordement non déroulés, fenêtres flottantes, onglets inactifs, icônes hors des sélecteurs ou hors de la 1re ligne, moitié verrouillée d'une grille ; les 12 px déduits dès le repos peuvent créer des faux positifs (ex. « Actualiser la page » 24x0 sur Emplacement / Dépôt) | exact, lu aux lignes citées ; ce sont des limites de couverture, pas des erreurs de jugement sur les 4 défauts | gardées comme limites (section 5) ; les défauts douteux sont déjà « suspectés », jamais « confirmés » |
| 2. Lecture seule | infirmé en partie : la règle de `recette-ecrans.js` laisse passer un GET d'écriture hors `api/`, `webservices/` et `.jsp` (servlet `/Doublons`) ; le profil chargé de commande n'installe pas la route | exact : la route n'est posée que dans `balayer`. Vérifié : le tableau de bord commande ne fait que des GET (`api/v1/tableau-bord-commande/*`, tous `@GET`) ; aucun écran balayé n'appelle `/Doublons` ; seules écritures du profil : connexion du compte d'essai, retirée | aucune écriture prouvée : pas de correction |
| 3. Retrait de ZZE2E-ERGO | infirmé pour un arrêt forcé ; le contrôle final ne compte que `t_user` et `t_role_user` alors que le libellé cite 5 tables | exact. Vérifié après la campagne : 0 ligne pour le compte dans les 183 colonnes d'utilisateur ou d'identifiant de clementine | aucune trace : pas de correction ; un arrêt forcé est rattrapé par le nettoyage de début du passage suivant (`nettoyerCompte` avant l'insertion) |
| 4. Les 4 défauts reconnus pour la bonne raison | Retours, Emplacement, Ajustement, tableau de bord par le menu : confirmés ; la bulle (dépasse le bas de 1416 px) est rangée à tort sous le défaut connu | exact pour la bulle : la règle ne regarde que le menu et la famille. Le 4/4 tient par le menu seul | rejoué avec le correctif : la bulle passe aux deux tailles, c'était le même défaut |
| 5. Mode rapide | confirmé : jamais pris pour une campagne complète ; une reprise d'un ancien fichier sans `mode` est acceptée ; `test-ecran-retour-lots.js` (RF-05) manque | exact ; les anciens fichiers sans mode sont tous des campagnes complètes | `test-ecran-retour-lots.js` ajouté à `RAPIDE` (12 s) ; reprise : sans conséquence, pas de correction |
| 6. Lecture du bilan par `jugement.js` | confirmé : 323 cas, `193/323 ECHEC`, ok=false | conforme au journal | rien |

## 5. Reste à faire, pour décision

- Décider des défauts suspectés (corriger, ou poser une exception commentée).
- Limites connues du balayage (avis de Codex) : menus de débordement non déroulés, première ligne des grilles seulement,
  12 px de barre superposée supposés, lecture seule garantie par la règle de `recette-ecrans.js` (GET vers `api/`,
  `webservices/`, `.jsp`).
- Jouer la campagne rapide sur une base préparée pour le validateur : sur clementine, 6 tests échouent faute de données
  (section 3). La durée affichée inclut l'attente du verrou global.
