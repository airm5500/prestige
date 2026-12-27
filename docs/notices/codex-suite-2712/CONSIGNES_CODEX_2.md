# Relecture 2 : corrections des 8 points de RETOUR_CODEX.md et colonne TVA

Lecture seule. N'écris aucun fichier, ne lance ni build ni test ni SQL. Réponds en français.

Relis `git diff HEAD -- src/main` (travail non encore validé) et, au besoin, le code autour.

1. Pour chacun des 8 points de `RETOUR_CODEX.md` : corrigé, partiel ou non, avec fichier:ligne. Cherche surtout les
   régressions créées par la correction (ventes sans mobile money, vente mixte, prévente payée à la borne, officine
   modifiée par une personne qui a le menu, constat annulé juste après une modification, ouverture d'un constat après
   son annulation, lenteur des réimpressions).
2. Demande nouvelle : colonne « TVA » dans la saisie d'une commande en cours
   (`order/action/add.js`, `model/OrderDetail.js`, `CommandeEncourDetailDTO.java`). Lecture seule, taux de la fiche du
   produit, « ? » si la fiche n'a pas de taux. Vérifie : autres usages du DTO et du modèle, chargement différé du taux,
   nombre de requêtes, éditeur de cellules et code qui dépend du rang des colonnes.
3. Pour chaque défaut : gravité, scénario concret, fichier:ligne. Pas de remarque de style.
