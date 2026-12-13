# Contre-vérification par Codex (5) : mise en place de la réserve, recherche du principal élargie et choix au clavier (13/12)

Lecture seule. Ne modifier aucun fichier, ne lancer ni build ni test d'écran. Diff : `git show HEAD` (dernier commit).

Demandes de l'utilisateur :
- 42 fiches « RV » sur 379 restaient « Sans principal ». Il faut élargir la recherche automatique.
- Dans la colonne « Produit principal », la liste ne s'affichait pas quand on tapait.

Changements :
1. `MiseEnPlaceDocuments.elargir`, appelé seulement après les règles existantes, essaie dans l'ordre :
   - même CIP que la fiche ;
   - CIP sans zéro de tête ;
   - CIP voisin : CIP numérique d'au moins 7 chiffres, seul le dernier chiffre diffère, noms compatibles ;
   - nom proche : même premier mot, nombres compatibles, ressemblance d'au moins 0,7.

   Les deux dernières correspondances sont « approchantes » et toujours À CONFIRMER.
   `MiseEnPlaceReserve.nomsCompatibles` et `sansZeros` sont ajoutés. L'index ajoute les CIP sans zéro de tête aux
   principaux par CIP.
2. `MiseEnPlaceGrid.js` : `queryCaching: false`, et `lastQuery` remis à null à chaque ouverture de l'éditeur.
   Défaut reproduit : à la deuxième recherche, la liste restait vide.

Points à vérifier :
- **Régression des règles existantes.** L'ajout des CIP sans zéro de tête dans `principauxParCip` peut-il changer le
  résultat de « CIP sans le R », ou de « CIP sans le dernier chiffre », pour une fiche qui en avait déjà un ?
- **Mauvais principal.** Un principal faux peut-il être proposé en « SURE » ? Exemple : même CIP, mais un autre produit.
- **Performance.** Coût sur environ 14 000 produits et 400 fiches.
- **Fiche elle-même ou fiche de réserve.** Peut-elle être prise comme principal ?
- **Tests.** Sont-ils suffisants ? Voir `MiseEnPlacePrincipalTest`, `test-reserve-mise-en-place-principal-1312.js`,
  et la non-régression `test-reserve-mise-en-place-1312.js` (43/43).

Pour chaque point : fichier et ligne, gravité, défaut introduit ou préexistant, et le test qui le prouverait.
Répondre en français.
