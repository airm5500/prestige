# Historique des anomalies des journaux support

## Mode d'emploi

À chaque nouveau journal `journal_support_AAAAMMJJ_<base>.xls`, on fait trois choses :

1. Analyser le journal dans `AAAA-MM-JJ_<base>.md`.
2. Mettre à jour le tableau ci-dessous :
   - colonne « Vu dans » : ajouter le journal ;
   - colonne « Statut » : la mettre à jour ;
   - colonne « Correctif » : la mettre à jour.
3. Une signature absente d'un journal n'est **pas** close pour autant. On ne la ferme qu'avec le commit du correctif
   et le test qui le prouve.

Les refus Orange POL0001 « Expired contract » sont ignorés, à la demande de l'utilisateur.

Pour un journal précédé d'une purge manuelle, les compteurs « nouveaux » de la veille de cohérence ne valent rien. On
compare alors les échantillons d'un journal à l'autre.

## Journaux reçus

| Journal | Base | Période | Version | Analyse |
|---|---|---|---|---|
| `journal_support_20261030_capitale.xls` | capitale | 13/08 → 30/10 | (sans colonne) | non faite ici (historique seulement) |
| `journal_support_20261115_capitale.xls` | capitale | → 15/11 | (sans colonne) | non faite ici (historique seulement) |
| `journal_support_20261119_capitale.xls` | capitale | → 19/11 | (sans colonne) | non faite ici (historique seulement) |
| `journal_support_20261118.xls` (appaul) | appaul | 16/11 → 18/11 | 2026-11-16 03:45 | `docs/notices/RAPPORT_SUPPORT_2026-11-18.md` |
| `journal_support_20261119_appaul.xls` | appaul | → 19/11 | — | non faite ici |
| `journal_support_20261126_capitale.xls` | capitale | 24/11 23:57 → 26/11 01:05 | 2026-11-24 02:30 | [2026-11-26_capitale.md](2026-11-26_capitale.md) |
| `journal_support_20261128.xls` + `capitale.rar` (journaux des postes) | capitale | 27/11 → 28/11 | — | [2026-11-28_capitale.md](2026-11-28_capitale.md) |
| `cp.rar` (relevé réseau de 5 postes, `TEST_RESEAU.md`) | capitale | 29/11 14:48 → 23:10, sans activité | — | [2026-11-29_capitale-reseau.md](2026-11-29_capitale-reseau.md) |
| `journal_support_20261129.xls` + `prestigeServeur29112026.rar` | appaul | 21/11 23:39 → 29/11 21:30 | 2026-11-21 06:14 (4afc885b4 ; paquet 2f609bc4a non posé) | [2026-11-29_appaul.md](2026-11-29_appaul.md) |

## Signatures suivies

| Signature | Code | Vu dans (capitale) | Statut | Correctif |
|---|---|---|---|---|
| `UpdateVenteClientTpForm` onSave : `wind.getData()` null | J26-1 | 30/10 (23/08), 19/11 (18/11), 26/11 (25/11) | **Confirmé** (test d'écran, 4 échecs sur l'ancien code) | branche `PRES-/journaux-support-j26-1` ; test `src/test/e2e/journal/test-enregistrer-tp-avant-chargement.js` |
| `VenteCtr` : `me.getCurrent()` null (`lgPREENREGISTREMENTID`) | — | 19/11 (17/11) | Suspecté | — |
| Mémoire JVM élevée, CAISSE5 (512 Mo) | J26-2 | 26/11 (×22) ; sans nom de poste : 30/10 (09/09, 16/09) | Confirmé (réglage) | réglage du poste |
| Alerte de job au texte d'avant le 14/10 : WAR ancien | J26-3 | 26/11 | Suspecté (poste à trouver sur place) | détection ajoutée : point VERSION_POSTES de l'auto-diagnostic, branche `PRES-/journaux-support-j26-1` ; `VersionPostesPreflightTest`, `test-preflight-versions-postes.js` |
| Auto-diagnostic POOL (5 postes), CONFIG_POSTE (PARA) | J26-4 | 26/11 | Confirmé (réglage) | réglage des postes |
| SMS admin trop long (SVC0280, 940 caractères) | J26-5 | 26/11 | **Confirmé** (test de cohérence, 3 échecs sur le défaut remis à l'essai) | branche `PRES-/journaux-support-j26-1` ; `SmsMessageLongCoherenceTest` |
| Arrêt brutal à la pose d'une version (témoin d'un WAR d'avant le 22/11, sans version) | J26-6 | 26/11 (CAISSE31, DESKTOP-EONHOTA) ; 30/10 et 19/11 (serveur) | **Confirmé** (test d'écran, 6 échecs sur l'ancien WAR) | branche `PRES-/journaux-support-j26-1` ; `CauseArretPremiereMiseAJourTest`, `test-arret-mise-a-jour.js` (C, D, E) |
| Lenteur `POST inventaire/creation` | J26-7 | 30/10, 15/11, 19/11, 26/11 | Mesuré : 3,9 à 4,3 s pour 11 678 produits (curseur de `proc_inventaire`), sans défaut | proposé : `INSERT … SELECT` (non fait) |
| Lenteur `GET modereglement/all` (QR codes en tableaux d'octets, 5,7 Mo) | J26-7 | 30/10, 15/11, 19/11, 26/11 ; appaul 19/11 | **Confirmé** (test d'écran, 2 échecs sur l'ancien WAR) | branche `PRES-/journaux-support-j26-1` ; `ModeReglementListeCoherenceTest`, `test-modes-reglement-qrcode.js` |
| Cohérence : 4 ventes terminées sans mouvement de caisse (mêmes identifiants) | J26-8 | 30/10 (5), 15/11 (5), 19/11 (4), 26/11 (4) | Confirmé, stable | — |
| Cohérence : lots périmés non marqués | J26-8 | 15/11 (222), 19/11 (221), 26/11 (221) | Confirmé, stable | — |
| Cohérence : 500 commandes et 10 dossiers de règlement sans détail | J26-8 | 15/11, 19/11, 26/11 | Confirmé, stable | — |
| Blocage de connexion sur `POST user/logout` | — | 19/11 (×4, depuis le 15/11) ; absent le 26/11 (après purge) | Suspecté | — |
| 404 `vente/findone/<url scannée>` | — | 19/11 ; absent le 26/11 (après purge) | Suspecté | — |
| Pertes du réseau local postes ↔ serveur (CAISSE4 13:31, 15:30, 15:50 ; tous les postes 14:38, 17:45) : lenteur « fiche article » | J28-1 | 28/11 (27/11, 200 coupures) ; 13/11 (CAISSE4) ; coupures quotidiennes depuis le 15/11 ; relevé du 29/11 sans activité : aucune perte sur 5 postes, CAISSE4, 31 et 5 plus lents (2 ms) que CAISSE6 et DESKTOP-EONHOTA (1 ms) | Confirmé (journal MariaDB du serveur, journaux des postes) | exploitation : réseau ; `skip-name-resolve` ; réglage du pool |
| Coupures de courant CAISSE4, 5, 6 | J28-2 | 28/11 (27/11 12:46) | Confirmé (journaux) | exploitation |
| `ventestats/{id}` : refresh d'une vente absente (500) | J28-3 | 28/11 (×12) | **Confirmé** (`VenteAbsenteTest`, 3 échecs sur l'ancien code) | branche `PRES-/journaux-support-j26-1` ; `VenteAbsenteTest`, `test-vente-absente.js` (e2e à lancer) |
| `vente-saisie/{id}/signal` : interblocage remonté en erreur (bandeau « erreur interne » sur la vente) | J28-4 | 28/11 (×1) | **Confirmé** (`test-signal-interblocage.js`, 9 échecs sur l'ancien code) | `BattementSaisie` : rejoué une fois, puis battement sauté sans erreur ; `BattementSaisieCoherenceTest` |
| `t_anomalie_employe.fil` refuse les émojis (anomalie perdue) | J28-5 | 28/11 (×8) | **Confirmé** (erreur reproduite ; `AnomalieEmojiCoherenceTest`, 2 échecs sur l'ancien code) | `AnomalieRegles` retire les caractères de 4 octets (connexions en utf8 3 octets) ; `V7.6.42` ; `test-anomalie-emoji.js` |
| Requêtes lentes secondaires (peremption-proche, vingtQuatreVingt limit=99999, vente annuelle) | J28-6 | 28/11 | **Confirmé** pour la vente annuelle (`test-vente-annuelle-j28-6.js` : 10,4 à 11,6 s par page et 4 défauts d'affichage sur l'ancien code) ; péremption et 20/80 non reproduits | une lecture pour la page et le total, ventes par la date ; `qtygrid.js` (décembre, code au détail, rayon « Tous », page 1) ; `VenteAnnuelleTotalCoherenceTest` |
| Bruit des journaux (indices eclipselink ignorés, System.out) | J28-7 | 28/11 | **Confirmé** (`test-journal-sans-bruit.js` : 18 indications et 12 dates sur l'ancien code) | indications retirées ; `util.JourHeure` remplace `date.getDate(jour, heure)` ; `JournalSansBruitTest`, `JourHeureCoherenceTest` |
| Déconnexion sans réponse en 30 s (« Le serveur ne répond pas ») sur les postes clients | J28-8 | signalé le 29/11 ; aucune trace dans les journaux du 28/11 | Suspecté (aucune trace ; désormais mesurée) | `Header.js` : seconde demande après 15 s, état dans le bouton, note au journal support (module DECONNEXION) ; `test-deconnexion-lente.js` |
| `VenteCtr.updateStockField` : réponse de `vente/findone` après la sortie de l'écran de vente | A29-1 | appaul 29/11 (×3, CAISSE44) | **Confirmé** (`test-scan-vente-quittee.js`, 1 échec sur l'ancien code) | branche `PRES-/journaux-support-j26-1` : réponse ignorée si l'écran est fermé (`checkDouchette`, `lireGs1`, `updateStockField`) |
| Saisie de périmés : erreur du serveur sans `message`, `object.message.match` plante | A29-2 | appaul 29/11 (×1) | **Confirmé** (`test-saisie-perime-sans-message.js`, 3 échecs sur l'ancien code ; `SaisiePerimeEchecMessageCoherenceTest` en échec sur l'ancien code) | branche `PRES-/journaux-support-j26-1` : stock introuvable ou erreur → refus avec message ; `add.js` tolère un message absent |
| 405 sur `POST client/ayant-droits/` avec un identifiant vide, après « Modifier infos client » en vente (ancien lien client–assurance désactivé : `vente/tp` en échec, client vidé à l'écran) | A29-3 | appaul 29/11 (×1) | **Confirmé** (`test-ayant-droit-apres-modif-client.js`, cas 3 et 4 en échec sur l'ancien code) | branche `PRES-/journaux-support-j26-1` : `vente/tp` prend le lien actif ; l'écran garde le client sur un refus ; aucun envoi sans identifiant |
| Interblocage sur `SuggestionRessource.delete` | A29-4 | appaul 29/11 (×1) | Confirmé (trace), isolé | à surveiller |
| `ext-all` `removeCls` sur un composant détruit (mouseup) | A29-5 | appaul 29/11 (×1) | Suspecté | à surveiller |

## Sujets à surveiller en priorité

Les modifications du 26/11 (`23c292694` et suivants) :

- ticket combiné : lignes « Crédit » et « Comptant » en gras ;
- rappel par numéro d'une vente en attente, avec contrôle serveur, à l'écran de vente et à l'écran de dépôt.

Elles ne sont **pas encore en service** dans le journal du 26/11, qui tourne sur la version du 24/11 02:30. Il faudra
les rechercher dans le premier journal où la version sera postérieure au 26/11.
