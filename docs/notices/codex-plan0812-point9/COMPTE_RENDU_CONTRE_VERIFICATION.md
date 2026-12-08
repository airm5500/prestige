# Point 9 (une vente tenue par un seul onglet) : compte rendu de la contre-vérification Codex

Branche `PRES-/plan0812-point9-vente-unique`. Codex a relu en lecture seule le code par rapport à `d791dc7ab`. Son retour
est dans `RETOUR_CODEX.md`. Claude Code a repris chaque point dans le code, à l'endroit cité.

Règle appliquée : seul un point prouvé par un test qui échoue est corrigé. Les autres sont classés « suspecté » ou
« préexistant » et sont seulement signalés.

Bancs d'essai :
- domain8 (http 15090), base `laborex_audit` ;
- tests d'écran lancés un par un, sous le verrou du domain8.

WAR comparés :
- ancien code : `prestige-fusion-support-appaul-43686ebff.war`. Il est identique à `d791dc7ab`, sauf un fichier de test ;
- point 9 avant la contre-vérification : `1611871cb` ;
- point 9 corrigé : ce commit.

## Points, un par un

| # | Avis de Codex | Reconfirmation | Test | Correction |
|---|---|---|---|---|
| 1a | F5 et retour du signal : suspecté, introduit, majeur | F5 crée un nouvel onglet. La vente reste tenue par l'ancien jusqu'au `pagehide` (beacon d'interruption) ou jusqu'à la veille de 2 min. Ensuite, le rappel la reprend. C'est le comportement voulu par la décision du point 9 : un onglet rechargé est un autre onglet. Ce n'est pas un défaut prouvé. | Aucun test qui échoue | Aucune. Signalé, à faire trancher si une reprise immédiate après F5 est souhaitée. |
| 1b | Dépôt et beacon : confirmé, informatif | Exact. Le dépôt passe par le même suivi commun : `saisie-vente.js` est chargé après ExtJS et pose l'en-tête. | Aucun | Aucune (informatif) |
| 1c | Prévente `terminerprevente` sans garde d'onglet : suspecté, préexistant | La route est préexistante et n'a pas été modifiée. Une prévente prise en caisse n'est pas réservée par la saisie. Le point est hors du périmètre du point 9. | Aucun test qui échoue | Aucune. Signalé en suite à donner. |
| 1d | Déconnexion et beacon sans acteur : remarque, préexistant | Exact et préexistant. La vente est libérée par la veille (2 à 3 min). | `test-deconnexion-requetes-bloquees-0112` : 5/7 sur l'ancien code comme sur le nouveau | Aucune |
| 1e | Sessions longues, valeur tronquée à 64 caractères : suspecté, introduit | **Confirmé.** Une session plus longue que 63 caractères moins la longueur de l'onglet était comparée sur toute sa longueur au préfixe gardé : refus à tort. | `TenueSaisieCoherenceTest.sessionsAuxLimitesDeLaTroncature` : échoue avant, passe après | `tenue()` : à 64 caractères, la session se compare sur la partie gardée |
| 1f | Mobile : remarque, préexistant, hors périmètre | Exact. Les routes mobiles et applicatives ont leurs propres clôtures. | Aucun | Aucune |
| 2 | Écritures après dépossession par les routes sans garde : suspecté, majeur | **Confirmé.** Après « Reprendre ici », l'ancien écran pouvait encore changer le type de vente, le net, les tiers payants, le client et le médecin. | e2e `test-vente-rappel-unique-0812` étape 4b : sur `1611871cb`, le type de vente passe de 2 à 1 depuis l'ancien écran, en échec. Sur le code corrigé, voir ci-dessous. | Garde `refusTenueAilleurs` ajoutée sur 17 routes de `SalesRessource` (net vno et assurance, type, tiers payants, kits, ligne comptant, remise dépôt, net dépôt, client, médecin) |
| 3a | Course entre la garde et l'écriture : suspecté, introduit | La garde est lue avant l'écriture métier. Les clôtures comptant et assurance revérifient le statut sous `FOR UPDATE`, ce qui empêche le double encaissement. La fenêtre de course reste théorique : il faut une requête déjà passée par la garde au moment exact de la reprise. | Aucun test qui échoue | Aucune. Signalé : un verrou par vente sur toutes les écritures serait une refonte. |
| 3b | Deux reprises admises successivement : confirmé, introduit | **Confirmé.** C, qui voyait A comme titulaire, reprenait la vente à B sans le savoir, et deux écrans s'ouvraient. | e2e étape 5 : sur `1611871cb`, C est admis (journal 4\|3), en échec | L'écran envoie l'empreinte de la tenue vue (`tenue`, SHA-256 tronqué, sans révéler la session). Le serveur refuse si elle a changé : « Cette vente a changé de poste ou d'onglet depuis l'affichage ». Le refus est journalisé. |
| 4a | Les signaux de l'ancien onglet après transfert : confirmé | Exact. Le signal de l'ancien onglet est refusé avant toute écriture de `saisie_signal`. | e2e étape 4c : `saisie_signal` inchangé après les signaux de l'ancien onglet, vente toujours EN_COURS | Aucune (le test confirme) |
| 4b | Délai effectif proche de 3 min : confirmé, préexistant | Exact (veille chaque minute, seuil de 2 min). | e2e étape 6 : témoin vieilli de 30 s, toujours EN_COURS après 65 s | Aucune |
| 3b bis | (trouvé en rejouant l'étape 5) | **Confirmé.** Le motif du refus dans « Ventes en cours de saisie » était aussitôt remplacé par le résumé, au rechargement de la liste qui suit. La caissière ne voyait pas pourquoi rien ne s'ouvrait. Ce comportement est préexistant pour « Reprendre », mais nécessaire au point 9. | e2e étape 5 : sur le premier WAR corrigé, le serveur refuse bien (journal 3\|2), mais l'écran affiche « 1 en cours de saisie… » : en échec | `VentesEnCoursSaisie.js` : le motif reste affiché devant le résumé après le rechargement |
| 5a | Droits lus à la connexion : informatif | Exact, comme le reste de Prestige : un droit retiré prend effet à la reconnexion. | Refus sans le droit dans l'e2e | Aucune |
| 5b | Faux positif du bouton « Reprendre ici » : suspecté | Le drapeau est une invitation. Le serveur décide au second clic et refuse si la tenue a changé (point 3b). Le titulaire lui-même n'est pas refusé au rappel, donc le bouton ne lui est pas proposé. | Couvert par l'étape 5 | Aucune de plus |
| 6a | Empreinte et cause `AVANT <poste>` : informatif | Exact. | Bilan du journal dans l'e2e | Aucune |
| 6b | Libellé et filtre de `REPRENDRE_ICI` absents : suspecté, mineur | **Confirmé.** Le journal affichait le code brut. | `LibellesGestesJournalTest` : échoue avant, passe après | Libellé ajouté côté serveur (`GESTES`) et à l'écran (`JournalSaisieVente.js`) |
| 7a | Oracles partiels : confirmé | Exact. | e2e complété : 8 routes d'écriture rejouées depuis l'ancien écran (4b), signal de l'ancien onglet (4c), témoin avant le seuil (6), bilan exact du journal (8) | Tests complétés |
| 7b | Nettoyage `id > J0` trop large : suspecté | Sur `laborex_audit`, base de copie réservée au domain8 sous verrou, aucun autre producteur n'écrit pendant le test. Le risque reste théorique. | Aucun | Aucune. Signalé. |
| 7c | Ergonomie aux trois résolutions et `Ext.MessageBox` : remarque | Le bouton et le bandeau sont testés à 1280 × 600. La `MessageBox` du refus sans droit est préexistante (`PendingCtr`). | Aucun | Aucune. Signalé. |
| 8a | Identifiant d'onglet fourni par le client : suspecté | Exact : l'onglet sépare les écrans d'une même session, ce n'est pas une autorisation. L'authentification et les droits restent ceux de la session. | Aucun | Aucune. Signalé. |
| 8b | Garde de quantité sur `venteId` au lieu de la vente de la ligne : suspecté, introduit | **Confirmé** dans le code : la garde portait sur l'identifiant annoncé, et l'écriture sur la vente de la ligne. | e2e étape 4b (ligne annoncée avec une autre vente) | `update/item/vno` garde d'abord la vente de la ligne, puis la vente annoncée |
| 8c | `MessageBox` sans le droit et « a été reprise » : confirmé, partiellement préexistant | La `MessageBox` est préexistante. Le texte dit « reprise » même pour une vente ouverte ailleurs dès le départ : c'est une formulation, sans test qui échoue. | Aucun | Aucune. Signalé. |

## Résultats des tests

Tests unitaires (cohérence), lancés seuls :
- `TenueSaisieCoherenceTest` : 5/5. `sessionsAuxLimitesDeLaTroncature` et `empreinteDeLaTenue` échouaient avant la correction.
- `LibellesGestesJournalTest` : 1/1, en échec avant la correction.
- `EtatsSaisieVente` : vert.

Tests d'écran, un par un :

| Test | Ancien code (`43686ebff`) | Point 9 avant contre-vérification (`1611871cb`) | Point 9 corrigé |
|---|---|---|---|
| `vente/test-vente-rappel-unique-0812` (rapprochement écran / base / journal, bilan du journal) | sans objet (nouveau test) | **26/30** : 4b (type de vente changé par l'ancien écran), 5 (C admis après B), 8 (bilan 4\|3) | 29/30 au premier WAR (étape 5 : motif effacé), puis **30/30** |
| `journal/test-signal-interblocage` | 18/18 | 17/18 lors d'une première série (requête de signal lente), puis 18/18 | 18/18 |
| `vente/test-ventes-saisie-charge-2411` | 15/16 : même clic sur `#psv-action` (préexistant) | 10/12 (oracle du format de session, corrigé) | 15/16 : même échec que l'ancien code, préexistant |
| `vente/test-garde-de-nuit-0112` | 7/13 : la précondition d'heure (fin de garde après l'heure actuelle) échoue le soir | 10/13 | non rejoué : ce test dépend de l'heure |
| `connexion/test-deconnexion-requetes-bloquees-0112` | 5/7 | 5/7 | même échec, préexistant |
| `securite/test-migration-saisie-officine-2411` | 0/1 : la copie d'officine est déjà migrée | 0/1 | même échec, de précondition |

Endroits où la donnée de tenue apparaît :
- base : `saisie_session` et `saisie_signal` ;
- liste « Ventes en cours de saisie » (`tenueVue`, poste, bouton) ;
- bandeau de la vente ;
- journal de saisie (`REPRENDRE_ICI`, cause `AVANT <poste>`, chaîne d'empreintes).

Le test `test-vente-rappel-unique-0812` les compare ligne par ligne (étapes 5 et 8).

Bilan avant / après :
- la vente est intacte après les 8 écritures refusées (client, type, montant, médecin, tiers payants, lignes) ;
- `saisie_signal` ne change pas sous les signaux de l'ancien onglet ;
- le journal contient exactement 4 reprises, dont 2 refusées ;
- toutes les données du test sont retirées.

## Suites signalées (non corrigées, sans test qui échoue)

- 1a : F5 rend la main seulement après le beacon ou la veille. À trancher : faut-il proposer « Reprendre ici » à l'écran rechargé ?
- 1c : `terminerprevente` sans garde d'onglet (préexistant).
- 3a : fenêtre de course entre la garde et l'écriture. Il faudrait un verrou par vente sur toutes les écritures.
- 7b, 7c, 8a, 8c : nettoyage des tests, ergonomie aux trois résolutions, confiance dans l'identifiant d'onglet, texte du message.
