# Fusion de suggestions (plan du 20/12, point 2) : retours de Codex et suite donnée

Branche `PRES-/fusion-suggestion-statut-2112`. Sorties brutes : `codex.log` (relecture 1, cible verrouillée),
`codex-2.log` (relecture 2, décision du 21/12 : cible modifiable + garde-fou), `codex-3.log` (relecture 3, corrections).

## Relecture 1 (cible verrouillée, avant la décision du 21/12)

| Point | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Deux méthodes `nombre(Object)` : ne compile pas | Confirmé (code relu) | Renommée `nombreAgrege` |
| 2 | Colonnes NULL non typées | Préventif | `CAST(NULL AS CHAR)` |
| 4.1, 4.2, 4.4, 4.5 | Verrou incomplet | Confirmé à l'époque | Sans objet depuis le 21/12 (plus de verrou de la cible) |
| 6 | Ancienne fusion `merge-suggestion` supprime les sources | Préexistant | Garde-fou désormais hérité (relecture 2, point 13) ; suppression des sources : inchangée, question ouverte |
| 7 | Deux fusions concurrentes | Préexistant | Non corrigé, ouvert |
| 8 | Le fichier CSV omet un produit sans code chez le grossiste | Préexistant (`getSuggestionDetail`, jointure interne sur `t_famille_grossiste`) | Non corrigé, ouvert |
| 9 | Dépassement des montants (int) | Préexistant | Non corrigé |
| 10 | Purge `JobCalendar.removeSuggestionO` après un mois, tous statuts | Préexistant | Durée de conservation à décider |
| 11 | `existAnotherSuggesstion` propose une fusion sans candidat admissible | Préexistant | Non corrigé |
| 12, 13, 8.7 | Faiblesses des tests | Confirmé | Tests complétés |

## Relecture 2 (décision du 21/12) : 21 points

Seul un point prouvé (test qui échoue, ou reproduit par Codex) est corrigé.

| Point | Avis | Reconfirmation | Test | Suite |
|---|---|---|---|---|
| 1.3 / 1.4 Export : 3e clic, ou deux clics avant la lecture du garde-fou | Introduit, reproduit par Codex (simulation) | Confirmé : l'armement attendait la réponse HTTP | Codex | Bouton désactivé pendant la lecture ; lecture faite à l'ouverture de l'écran |
| 1.5 Réponse tardive appliquée à une autre suggestion | Introduit, reproduit | Confirmé : `Me_Window.gardeFouLu` relu dans le rappel | Codex | Objet de l'ouverture capturé |
| 3.2 Bouton du bas : suggestion cochée hors page, sans garde-fou | Introduit, reproduit | Confirmé | Codex | Texte relu au serveur |
| 3.3 Bouton armé réutilisé après changement de sélection | Introduit, reproduit | Confirmé | Codex | Réarmé si la suggestion cochée change |
| 3.4 Icône CSV : autre ligne après actualisation | Préexistant aggravé, reproduit | Confirmé | Codex | L'enregistrement confirmé est gardé |
| 3.5 Fin de saisie : commande d'un seul « Oui » | Adaptation incomplète | Confirmé | e2e : échoue sur 23150e03a (`{"visible":false,"texte":"Oui"}`), passe ensuite | « Oui » en deux clics, dans le bouton |
| 3.6 Colonne facultative « Commander » sans garde-fou | Régression | Confirmé (code relu ; colonne masquée par défaut) | Pas de test d'écran (colonne masquée) | Garde-fou ajouté |
| 3.7 / 3.8A PharmaML et clonage : une fenêtre de plus après les deux clics | Adaptation incomplète | Fenêtres préexistantes (aperçu PharmaML, confirmation du clonage) | — | Gardées telles quelles : question ouverte |
| 3.8B Clonage : la copie perd le garde-fou | Préexistant aggravé | Confirmé | e2e : échoue sur 23150e03a, passe ensuite | Hérité |
| 3.9 Ancienne commande PharmaML liée reprise après fusion | Préexistant | Non reproduit | — | Ouvert |
| 3.10 Garde-fou côté écran seulement | Choix de conception | Exact : le serveur ne contrôle pas le second clic | — | Ouvert : contrôle serveur à décider (paramètre de confirmation sur `/commandee`, CSV, PharmaML) |
| 2.5 / 11 Quantité validée sans changement → MANUELLE | Introduit | Confirmé (code relu) | e2e ajouté ; sur 23150e03a il échoue, mais en cascade (la suggestion était déjà commandée par le défaut 3.5) : preuve indirecte | Marquage seulement si la valeur change |
| 2.6 / 10 Changement de grossiste sans MANUELLE | Introduit | Confirmé (code relu) | Pas de test d'écran | Corrigé (modification) |
| 2.7 Modification du seuil | Préexistant | Le seuil est celui du produit, pas de la suggestion | — | Non traité |
| 2.8 / 12 JSP : saisie et statut dans deux transactions | Introduit | Exact, risque faible | — | Ouvert |
| 2.9 Ramener partiel, nettoyage au nombre théorique | Préexistant | Exact | — | Ouvert |
| 13 Ancienne fusion perd le garde-fou | Préexistant aggravé | Confirmé (code relu) | Pas de test d'écran | Hérité |
| 14 Éclatement perd le garde-fou | Régression | Confirmé | e2e : échoue sur 23150e03a, passe ensuite | Hérité |
| 4.4 Reliquat de substitution sans garde-fou | Interaction nouvelle | Confirmé (code relu) | Pas de test d'écran | Hérité |
| 18 / 4.6 Colonne de 1 000 caractères | Introduit | Confirmé (20 caractères par commande) | — | TEXT (migration non encore appliquée en production) |
| 4.7 Texte long dans le bouton armé | Introduit | Exact pour de nombreuses dates | — | Ouvert (résumé à décider) |
| 4.8 Garde-fou porté par l'en-tête, pas par ligne | Conception | Exact | — | Ouvert |
| 19 Provenance orpheline après purge ou suppression | Préexistant | Exact | — | Ouvert |
| 20 Assurance des tests | Introduit | En partie | Contrôles ajoutés (fin de saisie, quantité inchangée, éclatement, clonage) | — |
| 21 Infobulle de FUSIONNER « en lecture seule » | Devenu faux | Confirmé | — | Texte corrigé |

Ergonomie (hors liste Codex) : l'icône (i) était coupée à 1280 px (test d'écran en échec sur 23150e03a :
`{"dansCellule":false,"visible":false}`). Elle est placée avant la pastille ; le test passe.

## Relecture 3 (corrections de la relecture 2, révision 6b7cffb48) : avis défavorable

Codex valide : héritage (`heriterDejaCommandee`), éclatement, clonage, reliquat, quantité/prix inchangés, changement de
grossiste, capture de `gardeFouLu`, bouton du bas hors page, icône CSV après actualisation, migration en TEXT.

| Point | Avis | Reconfirmation | Test | Suite |
|---|---|---|---|---|
| 5.2 Deux `failure` dans `lireGardeFou` : bouton resté grisé après une panne | Introduit, reproduit (simulation) | Confirmé (code relu, deux clés `failure`) | e2e « panne réseau » : échoue sur 6b7cffb48 (`actif:false`), passe ensuite | Un seul gestionnaire, qui rend le bouton |
| 6.2 « Oui » armé posé sur la boîte partagée `Ext.MessageBox` : peut contaminer d'autres fenêtres | Introduit, reproduit (simulation) | Confirmé | e2e « boîte partagée intacte » : échoue sur 6b7cffb48, passe ensuite | Boîte dédiée `Ext.window.MessageBox` pour la fin de saisie avec garde-fou (même apparence) |
| 7.3 Bouton du bas : coche changée pendant la vérification, envoi de l'autre suggestion | Introduit, reproduit (simulation) | Confirmé (`envoyer` relisait `suggCheckedIds[0]`) | e2e « coche changée » ajouté ; sur 6b7cffb48 non atteint (arrêt en cascade après 5.2) : preuve = reproduction Codex | Id capturé ; si la coche a changé, alerte, rien ne part |
| 7.5 Colonne « Commander » et Cloner : rappel par le rang, autre suggestion après actualisation | Introduit, reproduit (simulation) | Confirmé (`getAt(rowIndex)` relu au second clic) | Pas de test d'écran (colonne masquée par défaut ; actualisation entre deux clics) : preuve = reproduction Codex | Enregistrement confirmé transmis |
| 5.4 Réponse tardive après fermeture de l'écran | Introduit, reproduit (simulation) | Confirmé | Pas de test d'écran : preuve = reproduction Codex | Rien ne part si le bouton est détruit |
| 3.2.1 Ancienne fusion (changement de grossiste) : une suggestion directement commandée absorbée ne transmet pas sa commande | Lecture de code | Confirmé ensuite par un test d'écran | `plan2012/test-ancienne-fusion-garde-fou-2112.js` : 8/12 sur b5593d136 (garde-fou vide), 12/12 après | Corrigé dans 98b744c83 (`ajouterCommandeDirecte`) |
| 3.2.2–3.2.4 Ancienne fusion : sources supprimées, statut, montants | Préexistant | Exact | — | Ouvert |
| 5.5 Bouton de saisie armé, identifiant qui change sans recréer l'écran | Simulation, fréquence réelle inconnue | Dans l'écran réel l'ouverture d'une autre suggestion recrée la vue | — | Ouvert |
| 6.3 Échec de clôture ou du marquage CSV non contrôlé | Préexistant | Exact | — | Ouvert |
| 8.2 / 8.3 Aperçus PharmaML multiples, fenêtre PharmaML après les deux clics | Préexistant | Exact | — | Ouvert |
| 9.2 Base ayant déjà exécuté l'ancienne V8.9.4 (VARCHAR) | Introduit | Seules les bases d'essai sont concernées (jamais déployé en production) | — | Sur providence : colonne supprimée puis migration rejouée (TEXT vérifié) |
| 4.4 Ancienne route JSP sans le contrôle « valeur inchangée » | Introduit | Exact : la JSP marque toute saisie | — | Ouvert (JSP gelées, l'écran passe par REST) |
| 4.7 / 4.8 Texte long, garde-fou par en-tête | Conception | Exact | — | Ouvert |

## Garde-fou côté serveur (demande du coordinateur, 21/12) — 98b744c83

Les routes de commande refusent une suggestion qui porte `str_DEJA_COMMANDEE` sans `confirmeDejaCommandee=1` :
POST `suggestion/{id}/commandee` (409), GET `suggestion/csv` (409), POST `suggestion-pharmaml/{id}` et `{id}/envoi`
(`success:false`, `code:GARDE_FOU`, rien n'est lancé), GET `commande/transform-order/{id}` et PUT
`commande/clone-suggestion-order/{id}` (409). L'écran n'envoie le paramètre qu'après le second clic. Sans garde-fou :
rien ne change (les applications mobiles qui appellent `suggestion-pharmaml` ne sont refusées que pour une suggestion
qui porte un garde-fou, avec un message explicite).
Test : bloc « Garde-fou serveur » du test principal ; sur b5593d136, le premier appel direct est accepté (la
suggestion passe commandée) ; après : les 7 appels refusés, rien d'écrit ; 150/150.

## Relecture 4 (révision 98b744c83) : avis défavorable

Sortie : `codex-4.log` (première tentative interrompue par la limite d'usage de Codex : `codex-4-interrompu.log`).
Codex reconfirme les 5 corrections de la relecture 3 (simulations comparatives 6b7cffb48 / b5593d136 / 98b744c83),
la correction 3.2.1 et la protection des 7 routes ; aucune régression pour une suggestion sans garde-fou, mobile
compris.

| Point | Avis | Reconfirmation | Test | Suite |
|---|---|---|---|---|
| 21.4 Test : appels PharmaML directs sur un grossiste qui peut joindre un vrai serveur | Bloquant (risque d'essai) | **Confirmé** : le grossiste de D1 (le plus de codes) a une adresse PharmaML réelle | — | Test : grossistes sans adresse PharmaML seulement, précondition vérifiée avant tout appel PharmaML |
| 20.2 Test ancienne fusion : pourrait absorber une suggestion étrangère | À corriger | Exact | — | Précondition éliminatoire juste avant « Oui » (grossiste choisi = G2, G2 ne porte que A, B, C ; sinon « Non ») |
| 21.2 / 21.3 Contrat HTTP et « rien d'écrit » | À corriger | Exact | — | Contrat exact par route ; `t_pharmaml_attente` et commande liée vérifiées |
| 15.1 Garde-fou lu à l'ouverture, apparu ensuite : refus répété sans jamais montrer le garde-fou | Reproduit (simulation) | Confirmé | e2e : échoue sur 98b744c83 (`Exporter : passe Commandée ?`), passe ensuite | Garde-fou oublié après un refus du serveur (CSV et PharmaML), relu au clic suivant |
| 11 Changement entre le contrôle serveur et l'envoi PharmaML en arrière-plan (fusion concurrente) | Bloquant | Reproduit par Codex en relecture 5 | Essai en mémoire de Codex | Corrigé dans beb517fd6 (vérifié au moment de créer la commande) ; voir relectures 5 et 6 |
| 15.2 / 16 Paramètre déclaratif, non lié à l'état présenté | Limite de conception | Exact : le serveur exige la confirmation, pas la version de l'historique | — | Laissé (décision : refuser un client qui ne confirme pas) ; à documenter |
| 10.2 / 10.3 Réponse PharmaML différée ou commande liée reprise après modification | Préexistant | Exact | — | Ouvert (hors périmètre, déjà signalé) |
| 18 GET CSV refusé (409) entre le POST et le GET | À corriger | Reproduit par Codex en relecture 5 (suggestion fusionnée pendant que son écran est ouvert) | e2e : échoue sur 8b8f8cbc8 (application remplacée par la page d'erreur), passe ensuite | Corrigé dans beb517fd6 |
| 19 / 7.2 / 7.3 / 7.4 Fichier servi malgré un échec du marquage ; réponses tardives après fermeture | Préexistant | Exact | — | Ouvert (préexistant, consigne « ne change rien ») |
| 8.2 Ancienne fusion : cible elle-même commandée | Lecture | Non reproduit | — | Ouvert |
| 12.3 Requête mobile répétée (même X-Client-Ref) refusée au lieu de rendre le jeton | À corriger | Reproduit par Codex en relecture 5 | e2e ajouté (même jeton rendu) | Corrigé dans beb517fd6 |
| 14 Bouton armé réutilisé pour un autre identifiant | Simulation conditionnelle | L'écran réel recrée la vue à chaque ouverture | — | Écarté |
| 5.2 / 5.3 / 6.2 (réserve) Affichage tardif, ancienne minuterie, `msgButtons.yes` absent | Mineur | Exact, sans contournement | — | Laissé |

## Relecture 5 (révision 8b8f8cbc8) : avis défavorable

Sortie : `codex-5.log`. Codex valide les corrections 15.1, 21.4, 21.2, 20.2 et reproduit en mémoire (vraies méthodes
Java ou JavaScript) les points 11, 18 et 12.3, plus 2.4 (une réponse tardive d'ouverture remet l'ancien cache).
Tous corrigés dans beb517fd6 : vérification dans `commanderMaintenant` (tâche et route directe), contrôle dans
l'opération de `uneFois`, arrêt de `commanderCsv` sur `code: ETAT`, nouvel objet de cache. Test 21.3 : photo avant/après
des colonnes métier de D1 et de ses lignes.

## Relecture 6 (révision beb517fd6 et photo 21.3) : avis défavorable, pour un seul point

Sortie : `codex-6.log`. Points 11 (scénario de la file d'attente), 12.3, 18, 2.4 et 21.3 : corrigés, à clore.
Reste la **concurrence résiduelle du point 11** : une fusion qui s'intercale après le dernier contrôle et avant la
création de la commande (quelques millisecondes, route directe comme tâche) reprend les lignes déjà commandées ; reproduit
en mémoire par Codex en intercalant la fusion à la main, pas sur un vrai serveur. Il s'agit de la famille « fusions
concurrentes » déjà ouverte depuis la relecture 1 (point 7). Une correction complète demande un verrou commun
(SELECT … FOR UPDATE sur la suggestion, respecté par la fusion et par la création) : changement transactionnel, avec un
risque d'interblocage. **Laissé à la décision de l'utilisateur.**
