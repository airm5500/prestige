# Reconfirmation des points de Codex (ligne Type / Nature, 19/12)

Avis de Codex : favorable sur la correction de `Segments.js` (mesure à 10 px neutralisée, pas de boucle, aucune
régression sur confirmation, lecture seule, exclure, pastille, devis).

| Point Codex | Reconfirmation | Suite |
|---|---|---|
| 4.2 Le test passerait sans la remesure (P1) | Confirmé : la largeur correcte d'avant le masquage était conservée | Second scénario : largeur de départ 150 px, `hide()` / `show()` d'Ext sans mise en page forcée. Variante `PREUVE_SANS_REMESURE=1` (remesure retirée dans la table des scripts servie) : ÉCHEC (combo 150 px, Nature sur les boutons) ; code complet : 6/6 |
| 4.4 Boutons non vérifiés à chaque étape (P1) | Confirmé (`[].some` vrai sur liste vide) | Trois boutons exacts, largeur > 0, entièrement dans le combo, vérifiés à chaque mesure ; succès des chargements vérifié |
| 4.5 Filtre à 1280 x 600 | Confirmé | Tous les chevauchements contrôlés (Vendeur et Conseil compris) |
| 4.3 Chemin de reprise non démontré | Confirmé | Commentaire du test précisé : masquage provoqué par le test, chemin exact de production non identifié |
| 1.2 Parent sans nouvelle mise en page | Suspecté, aucun chemin trouvé | Pas de correction sans test qui échoue |
| 1.4 Changement de parent | Théorique | Aucun usage concerné |
| 2.3 Mesures différées multiples | Confirmé, coût faible, non prouvé par un test | Non corrigé (règle : seul un point prouvé par un test qui échoue est corrigé) |
| 2.4 Double updateLayout | Préexistant | Conservé |
| P2 devis, reprise réelle ; P3 armement | Recommandations | Couvertes par les tests existants (ligne type 12/12, bascule 23/23) ; le reste est noté |
