# Compte rendu : demandes mobiles 86, 87 et 88 (22/12/2026)

Branche `PRES-/demandes-87-88-2212`, non fusionnée. Migration `V9.0.0__reservation_bl.sql`. Essais sur domain8, base
`providence`.

## Preuves sur l'ancien code, puis résultats

| Test | Ancien code | Code livré |
|---|---|---|
| `mobile/test-demande86-recherche-2212.js` | 12 réussis, 9 échecs (86.1, 86.2, 86.3) | 21 / 21 |
| `mobile/test-demande87-messagerie-2212.js` | 5 réussis, 15 échecs | 20 / 20 |
| `mobile/test-demande88-reservation-2212.js` | 2 réussis, 8 échecs | 41 / 41 |
| Tests unitaires (`mvn test`) | | 3 743 joués, 0 échec, 15 ignorés |

## Où la donnée apparaît, et le test qui compare

- Extrait : `conversations` = dernier message de `fil` = base (test 87).
- Destinataires d'un groupe : `destinataires` = réponse de `envoyer` = lignes écrites (test 87).
- Détenteur d'un BL : réponse de la réservation = `GET presence` = 409 de l'écriture = base (test 88).
- Produits, clients, commandes et lignes de BL : réponse = base, total = lignes (test 86).

## Règles et tests de cohérence

- 80 points de code, puis « … » : `MessagesInternesCoherenceTest`.
- Un seul détenteur, 120 secondes, refus d'écriture : `ReservationBlCoherenceTest`.
- Découpage en mots et groupes de chiffres : `RechercheClientTest`.

## Traces et cas couverts

- Bilan : nombre de lignes des tables concernées identique avant et après chaque test ; une écriture refusée laisse la
  ligne de BL inchangée.
- 40 ouvertures simultanées par 6 terminaux (une fois sur deux sur un BL jamais réservé) avec 120 lectures en même
  temps ; expiration, libération, reprise après coupure, droit manquant, 40 écritures en même temps qu'une réservation.

## Points de Codex

| Avis de Codex | Reconfirmation | Suite |
|---|---|---|
| Écriture acceptée pendant une réservation concurrente (bloquant) | Vrai, introduit : le test obtenait 202 | Corrigé ; 409, l'écriture étant observée arrêtée sur le verrou |
| Même utilisateur sans `appareil` accepté (bloquant) | Choix volontaire : les applications actuelles n'envoient pas l'appareil | Signalé dans la réponse mobile |
| `POST presence` en même temps qu'une réservation | Vrai, limite des anciennes applications | Non corrigé |
| Nom d'appareil ancien dans un 409 | Vrai, sans effet sur le refus | Non corrigé |
| Coût de `conversations` | Mesuré : 11 ms au lieu de 9 ms, 60 000 messages dont 3 884 pour l'utilisateur | Rien à faire |
| `AWA_KONE`, casse des identifiants | Négligeables | Non corrigés |
| « 98 54 » non trouvé | Non trouvé avant non plus | Non corrigé |
| Tests : journal absent, envois non contrôlés, fiche modifiée, course non prouvée, lectures en erreur ignorées, ligne de BL et total des commandes passées non vérifiés | Vrai | Repris dans les tests |
| Tests : nettoyage par préfixe avant le bilan, bilan en nombre de lignes | Vrai, limites acceptées (préfixe `ZZE2E` réservé aux essais) | Non corrigé |

La seconde relecture (`RETOUR_CODEX_2.md`) est favorable à la correction. Les tests ont été repris après elle ; ces
dernières retouches de tests n'ont pas été relues par Codex.

## Non-régression (écrans web et applications)

Réussis tels quels : messages (contre-vérification), utilisateurs désactivés, réception mobile, pointage web
(`test-pointage-groupe-controle.js`), recherche de produit effacée, recherche client conseil, assuré en échec, commandes.

Six tests échouaient d'abord sur `providence`. Causes, et résultat sur le code livré une fois la cause levée :

| Test | Cause | Résultat |
|---|---|---|
| `messages/test-messages-collegues-1512.js` | Cherche le menu « GESTION DES FICHIERS », nommé « PARAMETRAGES » dans la base ; même échec sur l'ancien code | 91 / 91 deux fois, sur une copie temporaire du test au bon libellé ; une exécution précédente à 90 / 91, lecture de contrôle non rendue |
| `retours/test-recherche-client-espaces.js` | Client assuré d'essai sans organisme (règle du 02/11) ; même échec sur l'ancien code | 8 / 8, sur une copie temporaire du test avec un organisme |
| `mobile/test-demande75-3011.js` | Aucun inventaire ouvert ; même échec sur l'ancien code | 49 / 49 avec un jeu temporaire |
| `vente/test-recherche-client-assure-1311.js` | Aucun organisme désactivé, trop peu de clients ; même échec sur l'ancien code | 12 / 12 avec un jeu temporaire |
| `vente/test-recherche-code-exact-1712.js` | Aucun code en double ; même échec sur l'ancien code | 19 / 19 avec un jeu temporaire |
| `mobile/test-demande81-mouvements-1512.js` | Remise en état du test : le déclencheur d'insertion met le prix moyen à 0 et change les dates | 36 / 36 à l'exécution suivante |

Les jeux temporaires et les copies ont été retirés. Les deux premiers tests restent à corriger dans le dépôt, ainsi que la
remise en état du sixième, qui a laissé un prix moyen et des dates modifiés sur six produits de `providence`.
