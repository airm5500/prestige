# Règle « l'officine prime » : retour de la contre-vérification (09/12)

Codex a relu en lecture seule `b51956071..a90a88e8a` (retour brut : `RETOUR_CODEX_OFFICINE_BRUT.txt`).
Claude Code a reconfirmé chaque point.

| # | Avis de Codex | Reconfirmation | Suite |
|---|---|---|---|
| 1 | Deux lignes non Mayité de clés inversées (A–B et B–A) donnent deux alertes | **Écarté en pratique.** Les trois écritures rangent les clés dans l'ordre : Mayité (`InteractionsService.java:134`), saisie (`:352`) et import (`ImportInteractions.java:109`). Les données de départ aussi, et la copie laborex_audit compte 0 ligne inversée sur 12. | Aucune |
| 2 | Une classe et une DCI homonymes sont confondues (préexistant) | Déjà relevé au point 2 de la première passe. Confirmé à la lecture, gravité faible. | Suivi |
| 3 | Le test de cohérence ne tire jamais de clés inversées | **Exact**, mais cela reflète l'invariant de stockage (point 1). Le masquage de la vente utilise de toute façon une clé indépendante de l'ordre. | Aucune |
| 4 | L'en-tête du menu compte une ligne Mayité que la vente masque | **Voulu.** L'en-tête décrit les lignes en base (« dont N à relire »), et la ligne Mayité reste à relire. Le test d'écran vérifie les deux résultats. | Aucune |
| 5 | La requête ramène aussi les lignes non Mayité désactivées | **Coût négligeable.** Ce sont les seules décisions de l'officine, et la requête reste unique, filtrée par les index des clés. Délai mesuré : 45 à 300 ms. | Aucune |
| 6 | Règle de masquage confirmée (A × A, classes, Mayité seule toujours affichée) | Conforme | – |

Tests au vert après le changement :
- `InteractionsServiceBaseTest` (8 tests, dont `laSaisieDeLOfficinePrimeSurMayite`) ;
- `InteractionsLocalesCoherenceTest`, avec un oracle qui applique la règle ;
- les autres classes Java ;
- `test-interactions-locales-0812.js` 35/35, `test-interactions-site-muet-0812.js` 12/12, `test-interactions-vente.js` 8/8.
