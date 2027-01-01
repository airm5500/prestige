- **Élevée — `test-ruptures-2712.js:36,107,116`** : seuil sauvegardé et restauration prévue, mais un arrêt brutal entre les deux `UPDATE` laisse le produit à zéro. Le nettoyage réécrit également les seuils des cinq produits, avec risque d’écraser un recalcul SEMOIS concurrent.
- **Moyenne — `test-ruptures-2712.js:54,107-115`** : produit choisi sur 90 jours, contrôle sur trois mois calendaires. Sa présence dans le résultat initial n’est pas explicitement vérifiée. Le test peut réussir grâce à un autre produit sans seuil.
- **Faible — `test-filtres-articles-2412.js:102`** : les douze mois glissants restent dépendants des achats disponibles. Une régression propre à « Mois en cours » ne sera plus détectée ici.
- **Faible — `test-tva-bl-2612.js:28,198`** : N-9 corrige l’expiration de 2017, mais rien dans le diff ne garantit que cette année restera vide.

La restauration sur exception ordinaire ne peut pas être confirmée intégralement avec le seul diff. Le risque de modification persistante du seuil est bloquant.

**NON FUSIONNABLE**