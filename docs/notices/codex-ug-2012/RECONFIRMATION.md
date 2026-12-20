# Reconfirmation des points de Codex : réglage UG (20/12/2026)

Avis de Codex (`codex.log`) : le réglage principal est bien câblé et les calculs nominaux sont cohérents. Il a rejoué
les tests unitaires (11/11). Il n'a pas pu rejouer le test d'écran, faute de droits en écriture. Il réserve son feu
vert à cause d'une désynchronisation de la balance qu'il a reproduite en mémoire.

Règle appliquée : seul un point prouvé par un test qui échoue est corrigé.

## Défauts fonctionnels

| Point | Avis de Codex | Reconfirmation (code relu) | Test | Suite |
|---|---|---|---|---|
| 1.1 Clic « UG » pendant un calcul de la balance | introduit, élevé, confirmé en mémoire | **Confirmé.** `BasculeUg.surBascule` ne relance que si `#rechercher` est actif, et `BalanceVenteCtr` le désactive pendant le calcul. Le texte change donc sans nouvelle recherche. | Nouveau contrôle « clic sur « UG » pendant un calcul » (réponse retardée de 4 s). Sur l'ancien code, une seule demande part (`avecUg=false`), le bouton affiche « UG comptées » et l'écran montre 11 240 au lieu de 29 845 (`test-ug-durci-avant-correction.log`, 110/111). | **Corrigé.** La relance attend que la recherche redevienne disponible (événement `enable`). Une seule relance reste en attente, quel que soit le nombre de clics. Test rejoué après correction : `test-ug-durci-apres-correction.log`. |
| 1.2 Onglets Analyse et Modes sans position UG | introduit par intégration incomplète, élevé, suspecté | **Confirmé à la lecture, mais ce n'est pas une régression.** `BalanceVenteCtr.criteres()` n'envoie pas `avecUg`, et ces onglets n'ont pas de bouton UG. Ils montrent les UG déduites, comme avant. Seul l'onglet Balance a le réglage. | Aucun test qui échoue sur un comportement existant. | **Tranché le 20/12 : laisser ainsi.** Les onglets Analyse et Modes restent en UG déduites, sans bouton. |
| 1.3 Ticket Z : `retirerUg` sans le `EXISTS` des lignes de vente | introduit, élevé, suspecté | **Plausible, sans effet observé.** La requête principale du Z exige au moins une ligne de vente, `retirerUg` non. Il faudrait un mouvement de vente au comptant pointé, porteur d'une part UG, sans aucune ligne : on ne peut pas en créer un par l'écran. Aujourd'hui, aucune vente de capitale n'a de part UG enregistrée. | Non reproductible par le vrai chemin de l'écran. | **Non corrigé.** Suivi proposé : reprendre la même sélection que le Z. |
| 1.4 Ligne hors CA (zone géographique) portant des UG : double retrait | introduit sur le Z, mécanisme préexistant dans la balance, élevé, suspecté | **Plausible.** Une ligne est hors CA si sa zone géographique ou sa famille l'est, alors que la part UG ne regarde que la famille. Une ligne de famille comptée, mais de zone non comptée, avec des UG, serait donc retirée deux fois. La balance « déduites » a déjà ce comportement aujourd'hui. | Aucun test pour l'instant : il faut un article dans une zone géographique hors CA. | **Non corrigé.** Suivi proposé : test qui échoue d'abord (zone hors CA + UG), puis correction dans la balance et dans le Z. |
| 1.5 Le serveur ne force pas le vrai Z pour l'impression, le SMS et le WhatsApp | introduit, moyen à élevé, suspecté | **Confirmé à la lecture, pas de défaut par l'écran.** L'écran force `deduireUg=false`, et le test le vérifie. Seul un appel direct à l'API pourrait envoyer un Z déduit. | Aucun test par l'écran ne peut échouer. | **Non corrigé.** Protection supplémentaire proposée, côté serveur, sur les trois opérations définitives. |
| 1.6 Échec de lecture des UG du Z silencieux | introduit, moyen, suspecté | **Confirmé à la lecture.** Même stratégie que le hors CA : l'erreur est journalisée et le Z est rendu sans retrait. | Non provoquable par l'écran. | Signalé, non corrigé. |
| 1.7 Titres des écrans | omission, faible, suspecté | **Confirmé.** Seul le bouton porte la position ; les éditions ont la mention. | — | Écart avec la conception, signalé à l'utilisateur. |

## Vérifications nominales (points 2.1 à 2.6 de Codex)

Rien à signaler : appels sans paramètre identiques à avant, cinq calculs `ugDeduites`, clé du cache, propagation
dans le tableau de bord, la TVA et le rapport d'activité, position par défaut du Z, pas de double appel par
`fireHandler`. Les deux constructions secondaires de paramètres pour les dépôts (`BalanceServiceImpl` l. 2113 et 2189)
ne sont appelées par aucun des cinq écrans.

## Test d'écran (points 3.x de Codex) : durci

| Point | Correction du test |
|---|---|
| 3.1 Une seule référence avant les ventes | Chaque écran est lu dans ses **deux positions** avant les ventes, et chaque position est comparée à sa propre référence. |
| 3.3 PDF : un nombre présent n'importe où suffisait | Le brut TTC, la remise et le net TTC doivent se suivre **sur une même ligne** du PDF, avec brut − remise = net. |
| 3.4 Balance lue dans la réponse du serveur | Chiffres lus dans la **ligne TOTAL du tableau affiché** ; nouveau contrôle « écran = réponse du serveur ». |
| 3.5 Bouton caché accepté même si le réglage n'a pas été lu | Le bouton doit exister, et `/common/checkug` doit avoir répondu `success` avec `data === false`. |
| 4 Bouton dans le menu de débordement | Contrôle du bouton visible, dans la fenêtre et non recouvert, à **1280 × 600, 1366 × 768 et 1920 × 1080**, pour les cinq écrans. |
| 3.2 Ventes d'autres tests | Accepté : le verrou du domaine 11 sérialise les tests, et un faux échec serait rejoué seul. |
| 3.6 Réponses dans le désordre sur les autres écrans | Non reproduit, signalé. |
| 3.7 Jeu d'essai incomplet par rapport à la conception | Manquent : remise, annulation, vente assurance, ligne hors CA + UG, deux caissiers, plage horaire, Excel, envois réels du Z. Suivi proposé. |

## Unitaire (point 4 de Codex)

Limites admises : le générateur borne `ug ≤ compte`, et le tableau de bord est testé sur une fonction isolée. Les
règles portent sur les calculs d'écran, pas sur l'enregistrement de la vente (couvert par le contrôle « part UG
enregistrée = min(stock UG, quantité) × prix » du test d'écran).
