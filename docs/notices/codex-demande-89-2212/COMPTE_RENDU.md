# Compte rendu : demande mobile 89, explication des écarts de pointage (22/12/2026)

Branche `PRES-/demande-89-2212`, partie de la fusion locale `2da87acef` (demandes 86 à 88), non fusionnée. Migration
`V9.0.3__explication_ecart_bl.sql`. Essais sur domain8, base `providence`.

## Preuves, puis résultats

| Test | Sans la demande | Avant les corrections de Codex | Code livré |
|---|---|---|---|
| `mobile/test-demande89-explications-2212.js` | 2 réussis, 26 échecs | 45 réussis, 5 échecs | 50 / 50 |
| Demandes 88, 81 et 85 (non-régression) | | | 41 / 41, 36 / 36, 35 / 35 |
| Tests unitaires (`mvn package`) | | | 3 756 joués, 0 échec, 15 ignorés |

Tests unitaires rejoués sur le code livré : voir la dernière section.

## Où la donnée apparaît, et le test qui compare

Réponse du `PUT` = `GET` = base = fenêtre « Détails » = PDF de l'édition de contrôle, ligne par ligne (test 89).

## Règles et tests de cohérence

- Motif, ligne confondue, commentaire de 200 caractères jamais tronqué : `ExplicationEcartCoherenceTest`, 40 000 cas.
- Section « Remarques du pointage » et totaux inchangés : `EditionControleBlCoherenceTest`.

## Traces et cas couverts

- Bilan : BL, lignes (octet pour octet), stock, mouvements, anomalies D13 et clés identiques avant et après.
- Cinq motifs, BL entré en stock, remplacement, effacement, droit manquant, BL tenu ailleurs (trois cas), clé rejouée,
  envois simultanés, ligne supprimée pendant l'écriture, BL supprimé, panne de la table, HTML dans le commentaire,
  écrans 1280 × 600 et 1366 × 768, BL sans explication inchangé.

## Points de Codex

| Avis de Codex | Reconfirmation | Suite |
|---|---|---|
| Explication écrite pendant la suppression du BL (bloquant) | Vrai, introduit : 200 et une ligne orpheline | Corrigé : ligne verrouillée, 404 |
| Clé rejouée sur un autre BL : 200 (important) | Vrai, introduit | Corrigé : 409 |
| Ancienne JSP de suppression sans nettoyage | Aucun écran n'appelle ce mode ; une explication sans ligne n'est jamais lue | Non corrigé |
| Clé ignorée si `mobile_client_ref` manque | Vrai, préexistant, commun à toutes les routes mobiles | Non corrigé |
| Tests : effacement rejoué, code du 409, journal vide, course dépendante des délais, trace de la panne | Vrai | Repris dans les tests |

Deuxième et troisième relectures (`RETOUR_CODEX_2.md`, `RETOUR_CODEX_3.md`) : avis favorables. Les deux remarques de la
troisième portent sur les tests ; elles sont reprises, sans nouvelle relecture.

## Tests voisins du même écran

`achats/test-edition-controle-bl-1212.js` : 20 / 20. `retours/test-controle-achats-controleur-0811.js` : 9 / 9. Leurs BL
n'existent pas dans `providence` : cinq BL d'essai (28 lignes) portant les mêmes références ont été créés, puis retirés ;
nombre de lignes des tables identique avant et après.

## Après reprise de l'intégration (3c69d819c, menu FNE), 23/12

Fusion sans conflit. Tests unitaires : 3 775 joués, 0 échec, 15 ignorés, sur le code livré. Écrans, sur domain8 :
demande 89 : 50 / 50 (deux fois) ; 88 : 41 / 41 ; 81 : 36 / 36 ; 85 : 35 / 35 ; 86 : 21 / 21 ; 87 : 20 / 20 ; édition de contrôle : 20 / 20 ;
contrôleur par ligne : 9 / 9.
