# Compte rendu : gels de l'écran de vente et sonde intégrée (12/12/2026)

Branche `PRES-/gels-vente-1212`, partie de l'intégration `a893fafff`. Analyse d'origine :
`ANALYSE_GELS_JOURNAUX_2026-12-12.md` (§ 3 et § 5), sondes de moaye et capitale du 11/12.

Tous les tests ont été joués sur domain8 (base `laborex_v1_db`, copie du poste), un par un, par les gestes de
l'utilisateur (clavier, souris). « Avant » = WAR d'intégration `a893fafff` ; « après » = WAR de la branche.

## 1. Seconde Entrée sur la quantité (reconstruction de tout l'écran)

- **Défaut** : après un ajout, le premier ajout a déjà vidé le produit ; une seconde Entrée dans la quantité ne trouve
  plus d'article et `onQtySpecialKey` appelle `recoverVenteView`, qui reconstruit tout l'écran.
- **Correction** : `produitVideIntact` ; produit intact et vide : Entrée ignorée, curseur rendu au produit. La
  reconstruction reste pour un champ produit, une liste ou un magasin réellement détruits.
- **Test** : `gels-vente/test-double-entree-quantite-1212.js` (cas A, B, C, C2, D ; rapprochement grille = base ; bilan).
- **Avant / après** :
  - seconde Entrée dans la fenêtre de moaye : 29 mises en page et une reconstruction, puis 13 (comme un ajout simple) ;
  - Entrée sans produit : 16 mises en page et 304 ms, puis 0 ;
  - délai (Chromium ralenti 4 fois) : seconde Entrée +1 252 ms, puis −75 ms ; Entrée sans produit 1 131 ms, puis 0.
- **Origine** :
  - `recoverVenteView` dans `onQtySpecialKey` : commit `ac79976ee` du 11/06/2026 (« plantage touche entree ») ;
  - mais jusqu'au 02/12, chaque ajout ouvrait la boîte modale « En cours de traitement », qui avalait la seconde
    Entrée. Le commit `e30748294` du 02/12 (paramètre `VENTE_EFFET_CHARGEMENT`, « mieux » par défaut : ajout sans
    boîte ni voile) l'a retirée : depuis, la seconde Entrée atteint la quantité vide et reconstruit l'écran.
  - **Conclusion : nouveau depuis le 02/12** (chaîne du 11/06 rendue accessible par le 02/12).

## 2. Vente assurance sans suspension des mises en page

- **Correction** : `showAssureContainer`, `hideAssureContainer`, `onTypeVenteSelect`, `loadClientAssurance`,
  `choisirClientAssurance`, `onSelectClientAssurance` et la relecture d'une vente (`appliquerVenteRelue`) passent par
  `enUneMiseEnPage` (suspension, `finally`, hauteur de la grille mesurée une fois l'écran posé). Corps d'origine inchangés.
- **Test** : `gels-vente/test-assurance-mises-en-page-1212.js` (segments, client à deux tiers payants 70 % et 20 %, bon,
  deux produits, mise en attente, reprise ; écran repris comparé champ par champ ; pire appel unitaire contrôlé).
- **Avant / après** (mises en page par geste) : 19, 16, 19, 23 et 46 (reprise), puis 1, 2, 1, 9 et 21 ;
  `loadClientAssurance` 22, puis 1. Délais : choix du client 1 694 ms, puis 791 ; reprise 3 788 ms, puis 1 863.
- **Origine** : les corps n'ont jamais suspendu les mises en page (2020). Ce qui s'y est ajouté :
  - `appliquerLibellesTiersPayant` dans `showAssureContainer` : `913f6aa52`, 23/08/2026 ;
  - `rafraichirColonnesReferenceTp` : `56d5ed14c`, 03/11 ; `rafraichirColonneComptant` : `3e6843c17`, 03/11 ;
  - `loadClientAssurance` refait (client fantôme) : `9e302f995`, 10/10 ; bascule vers le comptant : `efddea49b`, 14/11.
  - **Conclusion** : coût qui grandit par ajouts successifs (août à novembre) ; pas mesuré avant le 10/12.

## 3. Animations CSS sans fin

- **Correction** : plus aucune animation sans fin au repos ; vague des lettres et cloche rejouées toutes les 30 s
  (rien si la page est cachée) ; champ actif, boutons et point du type de vente battent 3 fois puis gardent un signal
  fixe ; `prefers-reduced-motion` respecté.
- **Test** : `gels-vente/test-animations-repos-1212.js` (inventaire des animations, recalculs de style au repos,
  signaux visibles, captures).
- **Avant / après** (repos, Chromium) : 60 recalculs de style/s, 28 mises en page/s, 92 à 94 ms de tâches/s, puis
  1, 1 et 6 à 7. Firefox : animé 100 % du temps, puis 0.
- **Origine** :
  - lettres de l'en-tête (`hdrLetterWave`, `filter` et `text-shadow`) : `298847e49`, 17/06/2026 ;
  - cloche (`hdrBellBeat`) et avoir (`avoirPulse`) : `1ddff6b27`, 16/06 ;
  - champ actif (`vp-focus-beat`) : `e44ac5855`, 07/07 ; boutons (`vp-bouton-beat`) : `913f6aa52`, 23/08 ;
  - point du type de vente (`seg-clignote`) : `0c012a928`, 30/09 ;
  - bouton « nouvelle vente » en continu : `3c9996de7`, 02/12.
  - **Conclusion** : présent depuis juin pour l'essentiel ; jamais mesuré avant le profil du 11/12.

## 4. Montant reçu recalculé à chaque frappe

- **Correction** : frappes à moins de 60 ms regroupées (première traitée tout de suite, la dernière à la fin de la
  rafale ; champ vide toujours traité tout de suite) ; Entrée, sortie du champ et clôture vident l'attente ; calcul
  sauté si rien n'a changé ; monnaie et bouton TERMINER modifiés seulement s'ils diffèrent.
- **Test** : `gels-vente/test-montant-recu-rafale-1212.js` (40 chiffres, 5000 en rafale, frappe ordinaire, rafale puis
  Entrée avec clôture, alerte annulée puis effacement et collage ; rapprochement monnaie = 5000 − net = base ; bilan).
- **Avant / après** : avant, l'alerte s'ouvrait en pleine rafale et le champ ne gardait que 5 chiffres ; après, 40
  chiffres gardés, calcul fait 2 fois. Délai du calcul pendant la rafale : 500 et 801 ms, puis 54 et 64 ms.
- **Origine** :
  - contrôle anti-douchette : `input`, `keyup`, `paste` et `change` relancent tous le calcul : `159839690`, 21/02/2026 ;
    confirmation à 5 chiffres : `0b5f2d0c7`, 17/02 ;
  - volet ticket monnaie recalculé à chaque frappe : `203b5bf8b`, 03/12.
  - **Conclusion** : triple calcul depuis février ; le volet du 03/12 alourdit chaque frappe.

## 5. Sonde intégrée

- **Corrections** (comportement des versions Tampermonkey 1.3 à 1.5) : page cachée ignorée et rien envoyé depuis
  elle ; gels des 30 premières secondes comptés à part ; un relevé par onglet, onglet dupliqué détecté ; chronométrage
  des mises en page et des gestionnaires de `control()` sans remplacer les fonctions d'origine ; mot de passe sans
  caractère. Champ `poste` : nom « Ce poste » (en-tête X-Poste) ou nom réseau, au lieu de l'identifiant du serveur
  (gardé à part dans `serveur`).
- **Tests** : `gels-vente/test-sonde-integree-1212.js` (Chromium piloté sans Playwright : vraie page cachée) et
  `SondeGelsJournalTest` (4 000 résumés tirés au hasard, graine fixe).
- **Avant / après** : avant, un onglet en arrière-plan comptait ses minuteurs ralentis comme des gels (99 % des
  relevés de moaye) ; après, 0 gel pour 2 minutes cachées, et la sonde intégrée donne les mêmes touches (39/39), touches
  lentes (1/1) et gels ([1279, 1795] contre [1264, 1764] ms) que la version Tampermonkey (cas H).
- **Origine** : sonde ajoutée le 10/12 ; elle ne regardait pas `document.hidden` (relevés faussés à 99 %).

## 6. Frappe lente après un ajout d'article (régression du 02/12, trouvée par bisection)

- **Constat de l'utilisateur** : depuis le début de décembre, les lettres et chiffres tapés à la caisse s'affichent en
  retard ; avant, non.
- **Test** : `gels-vente/test-frappe-affichage-1212.js`. Il tape au clavier comme la caissière et mesure, pour chaque
  touche, le délai jusqu'à la première image après l'arrivée du caractère :
  - A. un début de nom d'article dans « Produit » ;
  - B. des quantités, sans valider ;
  - C. une vente de 12 lignes tapée d'un trait : CIP, Entrée, quantité, Entrée, ligne suivante 250 ms plus tard.

  Conditions : Chromium ralenti 4 fois, `VENTE_EFFET_CHARGEMENT` = `mieux` comme à capitale et moaye (la base des
  tests était à `simple`, rendue à la fin). Les cas A et B n'écrivent rien en base ; le cas C retire sa vente
  (jeu d'essai ZZAUDIT).
- **Bisection** : 127 commits d'intégration du 01/12 au 11/12, puis 74 commits de la fusion `plan/03122026`. Ancien code
  d'écran servi avec le serveur du jour ; critère : au moins 3 touches de plus de 150 ms sur 12 lignes (`simple`).

  | Code d'écran | Touches > 150 ms (12 lignes) |
  |---|---|
  | 30/11 `a4793a79e` | 0 (au plus 22 ms) |
  | 02/12 `126fa8395` (dernier normal) | 0 |
  | **02/12 `e30748294`** (premier lent) | **9** |
  | 11/12 `a893fafff` (intégration) | 8 à 10 |

- **Cause** : `e30748294` (paramètre `VENTE_EFFET_CHARGEMENT`, « mieux » par défaut : ajout sans boîte modale).
  - Avant, la boîte « En cours de traitement » avalait les touches frappées pendant l'ajout : 158 caractères arrivés
    au lieu de 173.
  - Depuis, ces touches arrivent au champ, mais attendent derrière la réponse de l'ajout. Celle-ci remet les champs à
    zéro, pose le total, recharge la grille et recalcule le net, avec 2 à 4 mises en page de tout l'écran (230 ms par
    ajout, processeur ralenti 4 fois).
- **Correction** :
  - la réponse de l'ajout (`addVenteVno` comptant, `addVenteAssuarnce` assurance) et `apresAjout` passent par
    `enUneMiseEnPage` ;
  - la file des scans en attente repart après cette mise en page (`apresMiseEnPage`), de sorte qu'un refus est affiché
    avant le scan suivant, comme avant.
- **Avant / après** (cas C, 12 lignes, `mieux`) :

  | Mesure | Avant | Après |
  |---|---|---|
  | Touches de plus de 50 ms | 11 | 2 à 4 |
  | Touche la plus lente | 138 à 245 ms | 111 à 120 ms |
  | Temps dans `apresAjout` | 2 772 ms | 137 ms |
  | Mises en page pour 12 ajouts | 281 | 191 |

  Plafonds du test : au plus 5 touches au-dessus de 50 ms, aucune au-dessus de 150 ms.
- **Préexistant, noté à part** : les 1 à 3 premiers chiffres du CIP suivant, tapés 250 ms après l'Entrée de la
  quantité, sont perdus, le 30/11 comme aujourd'hui.
  - Mécanisme confirmé par Codex : la quantité passe en lecture seule pendant l'ajout, et le curseur ne revient au
    produit qu'à la réponse (+ 100 ms).
  - Le cas C le relève (contrôle en échec). À décider : déplacer le curseur au produit dès l'Entrée.

## 7. Ce qui est nouveau et ce qui date d'avant le 01/12

- **Nouveau depuis le 02/12** (`e30748294`) : la frappe qui attend derrière chaque ajout (§ 6) et la seconde Entrée qui
  reconstruit l'écran (§ 1).
- **Nouveau depuis les 02 et 03/12** : le bouton « nouvelle vente » animé en continu (`3c9996de7`) et le volet ticket
  monnaie recalculé à chaque frappe (`203b5bf8b`).
- **D'avant le 01/12, commit en cause cité dans chaque section** : animations sans fin (juin à septembre), triple
  calcul du montant reçu (février), mises en page de la vente assurance (alourdies d'août à novembre).

## 8. Contre-vérification par Codex (quatre passes, lecture seule)

Consignes et retours : `docs/notices/codex-gels-vente-1212/` (`CONSIGNES_CODEX*.md`, `RETOUR_CODEX*.md`). Chaque point a
été relu à l'endroit cité. Seul un point prouvé par un test rouge a été corrigé.

### Passe 1 (commit `380e35340`)

| Point de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| Liste du produit seule détruite : le secours ne reconstruit plus l'écran (introduit) | Confirmé, `Picker` réutilise la liste mémorisée | cas C2 de `test-double-entree-quantite-1212.js`, rouge sur `380e35340` | `713cafb34` : `produitVideIntact` vérifie aussi la liste |
| Montant reçu : effacement puis collage de la même valeur en moins de 60 ms après une alerte annulée, champ bloqué (introduit) | Confirmé | cas E de `test-montant-recu-rafale-1212.js`, rouge sur `380e35340` | `713cafb34` : un champ vide est toujours traité tout de suite |
| Saisie manuelle du complément absente de la clé du calcul (introduit) | Confirmé à la lecture | couvert par les deux tests de paiement mixte (13/13 et 27/27) | `713cafb34` : `extraModeManualAmount` dans la clé |
| Sonde : vrai gel masqué par la marge de 100 ms au retour au premier plan (introduit) | Confirmé | cas E et E2 de `test-sonde-integree-1212.js`, rouges sur `380e35340` | `713cafb34`, puis `17d738c65` (passe 2) |
| Sonde : `fetch` rejeté sans secours (introduit) ; deux onglets qui se cèdent l'identifiant (introduit) | Confirmé | cas F du test de la sonde (onglet dupliqué, fermeture) ; secours Beacon relu seulement (quota `keepalive` non provoquable au navigateur piloté) | `713cafb34` : `sendBeacon` en secours ; seul le plus ancien garde l'identifiant |
| Test de la sonde : nettoyage trop large du journal (introduit dans le test) | Confirmé | relu | `a9eb987c9` : borné aux onglets du test et à son nom de poste |
| Test des mises en page : un total peut masquer un appel à deux mises en page (introduit dans le test) | Confirmé | relu | `a9eb987c9` : contrôle du pire appel (`pire <= 1`) |
| `A.nettoyer()` borné au compte et à la date, pas aux ventes notées | Confirmé, **préexistant** (utilitaire commun) | — | non corrigé ici (voir § 10) |
| `toRecalculate` posé par l'Entrée ignorée ; animations qui peignent pendant leurs 3 battements ; cloche réarmée page cachée ; `_changeConfirmedForValue` qui survit à la vente suivante ; relevé local des touches ; nom saisi dans « Ce poste » écrit au journal ; formes vérifiées sans provenance | Mineurs ou préexistants ; « Ce poste » voulu (nom de la caisse) | — | non corrigés, listés au § 10 |

### Passe 2 (commit `713cafb34`)

| Point de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| Sonde : blocage qui commence après le retour visible mais avant le premier battement visible, encore masqué (préexistant dans le cas, réel) | Confirmé | cas E2 de `test-sonde-integree-1212.js`, rouge sur `713cafb34`, vert sur `17d738c65` | `17d738c65` : au retour au premier plan, le minuteur repart de cet instant |
| Test de la sonde : deux exécutions sous le même libellé de poste s'effacent | Confirmé | relu | `2d71d430c` : nom de poste propre à chaque exécution |
| Beacon refusé si le quota `keepalive` reste saturé ; réécriture du journal par Node en course avec Java (test) | Préexistants, faible fréquence | — | listés au § 10 |
| Corrections de la passe 1 | Confirmées par Codex | — | — |

### Passe 3 (frappe lente, commit `369741f51`)

| Point de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| Second argument du rappel `success` = configuration de la requête (porte `succesAjout`) | Confirmé (ExtJS 4.2, `Connection.onComplete`) | toute la campagne | — |
| Focus, sélection, grille : aucune régression sur le trajet nominal | Confirmé | `test-vente-curseur-perdu-0512`, `test-vente-effet-chargement-0212`, `test-scan-pendant-recherche` | — |
| Refus métier avec un scan en file : la boîte « Produit non ajouté » attend la fin de la mise en page, le scan suivant partait avant (introduit, moyen) | Confirmé à la lecture (`MessageBox` reporté à `resumelayouts`) | aucun test dédié : la correction rend l'ordre d'avant | `a6969281f` : `apresMiseEnPage`, la file repart après la mise en page |
| Réponse 2xx vide ou non JSON : exception, `creationVenteEnCours` peut rester posé | Confirmé, **préexistant** (important) | — | proposé à part (§ 10) |
| Veto `beforerequest` : attente non levée | Préexistant, faible | — | listé |
| Mesure du test = approximation ; plafonds fragiles ; 6 lignes trop peu | Confirmé | — | 12 lignes par défaut (`a6969281f`), seuils calés sur 11 contre 2 à 4 |

### Passe 4 (`369741f51..1a7b889de` : `apresMiseEnPage`, validateur, tests)

| Point de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|
| `Ext.resumeLayouts` qui lève une exception : la suite de l'ajout n'est jamais jouée, la file des scans reste bloquée (introduit, majeur) | Confirmé : la boucle était hors du `finally` | cas E de `test-double-entree-quantite-1212.js` (panne injectée une fois) : rouge sur l'écran `a6969281f` (après la panne, ajout en cours bloqué, une suite en attente, article suivant non ajouté en 10 s), vert sur `2e4bae382` (ajouté en 167 ms) | `2e4bae382` : suites jouées dans un `finally` (`jouerSuitesApresMiseEnPage`) |
| Une suite qui lève une exception arrête les suivantes (introduit, moyen) | Confirmé à la lecture ; une seule suite par réponse sur le trajet normal | couvert par le même cas | `2e4bae382` : chaque suite isolée, erreur relancée à part pour rester visible |
| Tiers payants perdus quand l'ajout crée la vente | **Écarté** par Codex : ils partent dans la requête de création et sont enregistrés avant la réponse | `tp-retrait` 111/111 trois fois de suite seul (§ 9) | — |
| Réponse périmée qui libère la file : un scan peut viser une autre vente | Préexistant (moyen) | — | listé au § 10 |
| `VALIDATEUR_DEBUT` hérité par un lancement direct : test sans verrou | Confirmé, faible : la variable n'est posée que par le validateur pour ses enfants | — | non corrigé |
| Verrou abandonné : attente sans fin | Préexistant au mécanisme des verrous | — | non corrigé |
| Cas A déclenché à `requestfinished` : ordre non garanti, échec intermittent possible | Suspecté ; 4 passages sur 4 verts, rouge sur `a893fafff` (reconstruction, 26 mises en page au lieu de 13) | — | — |

## 9. Résultats (domain8, base `laborex_v1_db`, WAR `2e4bae382`)

Campagne complète de 35 tests d'écran, un par un, après le dernier changement du contrôleur, puis relance seule de
chaque test en échec, et comparaison avec l'ancien écran (scripts de `a6969281f` servis par `E2E_SOURCES`, même code
serveur) pour classer chaque écart.

| Test | Résultat | Classement |
|---|---|---|
| frappe et affichage (`test-frappe-affichage-1212`, nouveau au validateur) | 13/13 | — |
| double Entrée (cas A à E) | 23/23 seul ; cas E rouge sur `a6969281f`, vert ici | corrigé (§ 8, passe 4) |
| animations au repos, montant reçu en rafale | 13/13, 20/20 | — |
| sonde intégrée, sonde des gels, coût de la sonde | 30/30, 38/38, 20/20 | — |
| mises en page de clôture, montant reçu, bascule assurance, 2e assurance, double Entrée clôture, effet de chargement, Entrée net, modification de ligne, curseur perdu, Entrée après validation, scans, délais ajout clôture, rappel unique | tous au vert (149/149 pour l'effet de chargement) | — |
| détail TP au règlement | 43/43 sur `2e4bae382` ; 43/43 seul sur le WAR d'intégration `e20faf362` et sur `a6969281f` | échec d'une campagne antérieure : perturbation |
| retrait du TP de la dernière ligne | 111/111 (trois fois seul) ; un échec antérieur pendant les clôtures de domain7 sur la même base | perturbation |
| rapprochements ticket, base par TP, ligne comptant, paiement mixte (et ligne), carnet dépôt, création client | tous au vert | — |
| mises en page assurance, étape 6 (reprise d'une vente en attente) | 26/27 : `rafraichirColonnesReferenceTp` appelé 3 fois, 4 mises en page | **même échec sur l'écran `a6969281f`**, qui passait 27/27 plus tôt dans la journée (2 appels, 0 mise en page) : changement d'environnement (données de la base partagée), suspecté, à suivre (§ 10) |
| délais des gels, segments « Au comptant » et « reprise assurance » | 18/20 (223 à 229 ms pour 200 ; 2748 à 2980 ms pour 2600) | chemins non touchés, plus lents encore sur l'ancien écran (reprise 4667 ms), 20/20 dans la campagne au calme : mesure faussée par la charge de la machine (validateur de domain9, domain7, domain10) |

**Cas A de la double Entrée.** La réponse groupée dure 70 à 92 ms (64 ms avant) : il restait environ 20 ms avant le
minuteur de 100 ms qui rend le curseur au produit, et le test, qui attendait le changement de la grille, manquait la
fenêtre de moaye. La seconde Entrée part désormais à la fin de la requête d'ajout (`requestfinished`) : verte sur le
nouveau code et sur `17d738c65`, rouge sur `a893fafff` (reconstruction de l'écran).

**Cas E.** La première version prenait un 6e produit tiré au hasard, dont la recherche ne donnait pas une liste à un seul
résultat : le test échouait au choix du produit sur l'ancien comme sur le nouveau code, sans rien prouver. Le cas E
reprend maintenant le 3e produit (quantité 1 → 2) et relève l'état après la panne : sur l'ancien écran
`{"ajoutEnCours":true,"suites":1}`, sur le nouveau `{"ajoutEnCours":false,"suites":0}`.

**Cas C** (curseur dans « Produit » après une Entrée sans produit) : 1 échec sur environ 8 passages ; l'Entrée précédente
du cas B n'est alors pas reçue par la quantité. Intermittent, non expliqué, suspecté.

## 10. Défauts préexistants relevés, non corrigés ici (suspectés, sauf mention)

- **Premiers chiffres du CIP suivant perdus** quand il est tapé dans les 250 ms qui suivent l'Entrée de la quantité
  (confirmé par le cas C du test de frappe, le 30/11 comme aujourd'hui) : la quantité est en lecture seule pendant
  l'ajout et le curseur ne revient au produit qu'à la réponse. Piste : curseur au produit dès l'Entrée. Contrôle prêt :
  `PERDUES_BLOQUANT=1`.
- **Réponse 2xx vide ou non JSON à un ajout** : exception dans le rappel, `creationVenteEnCours` peut rester posé et
  bloquer la file des scans (Codex, important).
- `A.nettoyer()` des tests (utilitaire commun) : borné au compte d'essai et à la date de début, pas aux seules ventes
  notées ; deux sessions sous le même compte sur la même base s'effacent (vu dans cette campagne : § 9).
- `_changeConfirmedForValue` (montant reçu) survit à la vente suivante ; veto `beforerequest` qui laisse l'attente ;
  `toRecalculate` posé par l'Entrée ignorée ; animations qui peignent pendant leurs trois battements ; cloche réarmée
  page cachée ; Beacon refusé si le quota `keepalive` est saturé ; réécriture du journal de la sonde par le test en
  course avec Java ; relevé local des touches dont on peut reconstituer un nom tapé.
- **Choix voulus, rappelés** : le nom saisi dans « Ce poste » est écrit au journal de la sonde (c'est le nom de la
  caisse) ; les formes des champs de la sonde sont vérifiées au serveur, pas leur provenance.

## 11. Avant de dire « fini »

| Exigence | Où |
|---|---|
| Endroits où la donnée apparaît, et rapprochement | grille = base (CIP, quantité) : `test-double-entree-quantite-1212` ; monnaie à l'écran = 5000 − net = règlement en base : `test-montant-recu-rafale-1212` ; ligne de gel caisse = ligne du serveur (onglet, heure, durée, moment, poste) et sonde intégrée = Tampermonkey : `test-sonde-integree-1212` ; ticket et base : `prix-reference/test-rapprochement-ticket` (19/19), `test-base-par-tp-rapprochement-ticket` (23/23), `ligne-comptant/test-rapprochement-ligne-comptant` (21/21) |
| Règles de calcul, et cohérence | journal de la sonde : `SondeGelsJournalTest` (4 000 résumés tirés au hasard, graine fixe) ; montant reçu (monnaie = reçu − net, jamais négative, TERMINER selon le montant) : cas A à E de la rafale ; délais : médiane, 9e décile et plafonds du test de frappe |
| Traces attendues, et bilan | ajout : une seule ligne par produit, à la bonne quantité, aucun règlement ni mouvement de stock tant que la vente n'est pas close (`test-double-entree-quantite-1212`, bilan) ; clôture : un seul règlement, monnaie juste (`test-montant-recu-rafale-1212`) ; stock inchangé sans clôture (`test-delais-gels-vente-1212`) ; jeu d'essai retiré (bilan de chaque test) |
| Cas variés | quantités 1, 2, 3 ; seconde Entrée dans la fenêtre, pendant la requête, sans produit, liste ou champ détruits, reprise des mises en page en panne (cas E) ; comptant, assurance, carnet ; 5000 en rafale, 40 chiffres, frappe ordinaire, alerte annulée puis collage ; page visible, cachée, onglet dupliqué ; Firefox et Chromium ; `VENTE_EFFET_CHARGEMENT` à `simple` et `mieux` |
| Non-régression au validateur | `gels-vente/test-frappe-affichage-1212.js`, module « delais » (mesure de temps) |

## 12. Touches perdues en début de ligne (13/12, branche `PRES-/gels-touches-debut-ligne-1212`, à partir de `eecae3cb7`)

**Défaut** (préexistant, déjà présent sur le code du 30/11). Après l'Entrée de la quantité, le curseur restait dans la
quantité, passée en lecture seule pendant l'appel d'ajout. Les premiers chiffres du CIP suivant, tapés aussitôt,
étaient perdus. Mesure faite sur `eecae3cb7` avec `PERDUES_BLOQUANT=1` : 11 lignes sur 12 ont perdu leur début.

**Correction** (`0d96c41ad`) :
- le curseur passe à « Produit » dès l'envoi de l'ajout, seulement depuis l'Entrée de la quantité : la douchette et le
  rejeu de la file ne sont pas touchés, et le mode `actuel` garde sa fenêtre modale ;
- une Entrée sur l'article dont l'ajout est en cours est ignorée, de même qu'une Entrée sur « Produit » vide pendant
  150 ms après la réponse (seconde Entrée de moaye) ;
- au retour différé du curseur, les chiffres déjà tapés ne sont plus resélectionnés.

**Tests** (rouges sur `eecae3cb7`, verts sur la correction) :
- `test-frappe-affichage-1212`, 15/15 : les touches perdues sont bloquantes, et la première touche de chaque nouvelle
  ligne est mesurée à part (au plus 400 ms avec le processeur ralenti 4 fois ; 21 ms au plus au calme). Cette touche
  était perdue avant, donc jamais mesurée ;
- `test-double-entree-quantite-1212`, 27/27, dont le nouveau cas F : ajout ralenti de 1,5 s, puis CIP et quantité 3
  tapés pendant l'attente. Sur `eecae3cb7`, le CIP est perdu et la quantité n'est pas ajoutée (25/27) ; sur la
  correction, les deux quantités arrivent en entier ;
- `vente/test-creation-vente-coherence-1911` (banc repris de `3cac96d65`, nouvelles méthodes chargées) : 16/16.

**Campagne de la vente sur `0d96c41ad`** : 35 tests, un par un, sur domain8.
- 31 au vert du premier coup.
- `test-delais-gels-vente-1212` : 18/20 au calme. Les deux mêmes écarts apparaissent, aux mêmes valeurs, sur l'écran
  de `eecae3cb7` (segment « Au comptant » 224 ms pour 200 ; reprise d'une vente assurance en attente 2,9 s pour 2,6 s).
  Ils ne viennent pas de la correction.
- Assurance, étape 6 : même écart que sur l'ancien écran (voir § 10).
- `test-mises-en-page-montant-recu` : 20/20, rejoué seul après l'attente du verrou global.
- Incident d'environnement : domain8 avait été redéployé par une autre session à 03:36 (ma note le disait libre).
  Les mesures prises sur ce WAR étranger ont été écartées et `0d96c41ad` a été redéployé.

**Codex, 5e passe** (`RETOUR_CODEX_5.md`), reconfirmée point par point :

| Point | Avis de Codex | Reconfirmation | Test, correction |
|---|---|---|---|
| 1. Rejeu de la file qui reprend le texte du champ | confirmé, préexistant | préexistant (chemin de la file inchangé) | aucun test qui échoue sur la correction : suite à donner (§ 10) |
| 2. Entrées absorbées par le filtre | confirmé, moyen | voulu pour le net pendant l'ajout et dans les 150 ms (seconde Entrée de moaye). Même CIP rescanné pendant son propre ajout : perdu aussi avant (chiffres dans la quantité en lecture seule) | aucune régression prouvée : pas de correction |
| 3. Échec réseau : curseur non rendu à la quantité | suspecté | le produit garde le CIP sélectionné, Entrée refait l'ajout ; panne rare | suspecté, suite à donner |
| 4. Liste du produit ouverte pendant l'ajout : quantité perdue | suspecté, moyen | éprouvé par le cas F | **non reproduit** : 27/27 sur la correction, rouge sur l'ancien code |
| 5. Couverture du test de frappe | confirmé | une première touche manquante est déjà détectée comme touche perdue (bloquant) ; `apresAjout` absent passait | test durci : `apresAjout` mesuré à chaque ligne (`5763986eb`) |
| 6. Cas A peu discriminant | confirmé | une seule Entrée au journal passait | journal de « Produit » ajouté ; le cas A exige les deux Entrées reçues (`5763986eb`) |

**Stocks remis après un nettoyage interrompu** (12/12, 22:53) : 13 fiches remises à l'instantané `stock_snapshot_day`
du 12/12 à 00:05, égal au dernier `qteFinale` de `hmvtproduit`, sans mouvement depuis. Défaut du banc à suivre : quand
une lecture en base revient vide, `A.nettoyer` plante (`UPDATE … undefined`) et transmet une « origine » de stock fausse
au passage suivant.
