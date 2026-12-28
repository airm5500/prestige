**Aucune régression fonctionnelle avérée** dans `garderTva` ou `ConstatsLivraison.js`. Transaction cohérente, bon verrouillé, second enregistrement refusé, aucun autre appel avec objet explicitement nul repéré.

Deux faiblesses de tests :

- **Moyenne — `test-retours-2812.js:213`** : vérifie le marqueur commun et la classe, mais pas la référence exacte du BL. Un journal rattaché au mauvais bon pourrait passer.
- **Faible — `test-place-paiement-mobile-2812.js:37,43`** : hauteur maximale commune aux deux résolutions. Une augmentation à une résolution peut passer inaperçue.

Aucune assertion modifiée ne vérifie directement les deux titres des constats.

Relecture statique uniquement, sans exécution ni modification.