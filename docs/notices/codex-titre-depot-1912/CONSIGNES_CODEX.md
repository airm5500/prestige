# Contre-vérification : titre de l'écran de vente en dépôt après rappel d'une vente (19/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base.

## Le changement
- `src/main/webapp/general/app/controller/VenteEnDepotCtr.js`, `loadVenteData` : ajout de `me.resetTitle(lgTYPEVENTEID);`
  juste avant `me.updateComboxFields(...)`. Même correction que `VenteCtr.loadVenteData` (écran de vente ordinaire, 19/12).
- Défaut corrigé : une vente assurance ou carnet du dépôt, rappelée (numéro tapé, rappel, reprise, `recoverVenteView`,
  `loadExistantSale`), gardait le titre « VENTE EN DÉPÔT – VENTE AU COMPTANT ».
- Test : `src/test/e2e/vente/test-titre-vente-depot-rechargee-1912.js` (V comptant, A assurance, K carnet du dépôt,
  rappelées dans l'ordre V, A, K, V, A). Sur l'ancien code : 13/16, échecs aux étapes 2, 3 et 5 (titre resté « VENTE AU
  COMPTANT »).

Diff : `git diff dacdd95bc -- src/main/webapp/general/app/controller/VenteEnDepotCtr.js src/test/e2e/vente/test-titre-vente-depot-rechargee-1912.js`
(si le commit est fait : `git show HEAD`).

## Ce que je te demande
1. `resetTitle` appelle aussi `appliquerLibellesTiersPayant(typeVente)` et lit la combo du dépôt. L'appeler à cet endroit
   (avant le rappel asynchrone de `updateComboxFields`, avant `loadClientAssurance`) peut-il casser quelque chose :
   libellés tiers payant, blocs assuré / carnet, nom du dépôt dans le titre, erreur si des composants n'existent pas
   encore (vue recréée par `loadExistantSale` / `recoverVenteView`) ? Compare avec VenteCtr.
2. Reste-t-il un chemin de rechargement d'une vente en dépôt qui n'appelle pas `loadVenteData` et garderait un titre faux ?
3. Le test prouve-t-il bien le défaut et la correction ? Faiblesses (sens assurance → comptant non discriminant sur
   l'ancien code, données, nettoyage) ?
4. Tout autre défaut introduit ou régression possible.

Pour chaque point : fichier et ligne, gravité, « confirmé » (preuve) ou « suspecté ». Écris ta réponse complète en sortie.
