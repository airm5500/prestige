# Contre-verification Codex : point 10, seconde annulation simultanee dans la reserve

Lecture seule. Ne rien modifier, ne rien lancer qui ecrive en base. Repondre en francais.

## Defaut
Deux postes annulent en meme temps la meme suggestion de reserve traitee (icone « Annuler le mouvement » de
l'onglet Suggestions). Une seule annulation passait (bon), mais le second poste recevait « Echec technique sur cette
ligne » (code ERREUR_TECHNIQUE) au lieu de « deja annulee ».

## Correction (commit 6eb06b6bc, comparer a 98617e363)
`src/main/java/rest/service/impl/SuggestionReserveServiceImpl.java` :
- `annulerLigneIsolee` relit la ligne sous verrou (`relireSousVerrou` : suggestion puis ligne, PESSIMISTIC_WRITE),
  puis refuse une ligne ANNULEE avec le code LIGNE_DEJA_ANNULEE ;
- `annulerSuggestion` range ces lignes dans `lignes_non_annulables` (pas des refus) ; si rien n'est annule ni refuse
  et qu'au moins une ligne etait deja annulee, la reponse est success=false, code LIGNE_DEJA_ANNULEE, message
  « Deja annulee : son mouvement a deja ete defait. ».
Test : `src/test/e2e/reserve/test-suggestion-concurrence-1612.js` (cas R4, 3 controles ajoutes).

## A verifier
1. Interblocage possible ? Ordre des verrous de l'annulation (suggestion, ligne, puis stock via
   ReserveServiceImpl.annulerMouvement / doMove) compare au traitement, a la modification de ligne, a la suppression,
   a finaliserAnnulation, a recalculerStatutApresAnnulation, et a l'annulation d'un mouvement hors suggestion.
2. Regression sur l'annulation ordinaire (une seule annulation, plusieurs lignes, lignes refusees pour stock
   insuffisant), sur `annulerLigne` (une ligne) et sur le statut final de la suggestion.
3. L'ecran (`src/main/webapp/general/app/view/stockmanagement/reserve/SuggestionsGrid.js`, fonction d'annulation)
   affiche-t-il correctement la nouvelle reponse ? Autres appelants de annulerSuggestion / annulerLigneIsolee.
4. Le test prouve-t-il le defaut (echec sur 98617e363) et la correction ? Nettoyage limite aux donnees du test ?
5. Tout autre defaut introduit.

Pour chaque point : fichier et ligne, gravite, preuve ou scenario precis, defaut introduit ou preexistant.
Ecrire le retour dans la sortie standard.
