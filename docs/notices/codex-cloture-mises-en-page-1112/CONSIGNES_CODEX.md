# Contre-vérification Codex : mises en page de la remise à zéro de l'écran de vente (11/12/2026)

Lecture seule. Ne modifie aucun fichier, ne te connecte à aucune base, ne lance ni Payara ni navigateur. Réponds en
français. Ta réponse finale est enregistrée dans `RETOUR_CODEX.md` de ce dossier.

## Ce qui a changé

- **Branche** : `PRES-/cloture-mises-en-page-1112`, partie de l'intégration `161bbc760`. Voir `git diff 161bbc760 HEAD`.
- **Fichiers** :
  - `src/main/webapp/general/app/controller/VenteCtr.js` :
    - `resetAll`, qui appelle maintenant `remettreEcranAZero` ;
    - `setGridFillHeight` ;
    - `fitGridToPanel` ;
    - `hideAssureContainer`, `resetExtraModeCmp`, `viderGrilleVente`, `verifierInteractions`, `afficherInteractions`,
      `updateComboxFields`, `resetTitle`, `appliquerLibellesTiersPayant`, `rafraichirColonneComptant`,
      `rafraichirColonnesReferenceTp`, `afficherDetailTp` ;
    - les appelants de `resetAll` : `closeVenteVno`, `onbtncloturerAssurance`, `mettreEnAttenteApresServeur`,
      `quitterVente`, `actionsSortie`, `sortieEnCours`, `retourSansChangement`, `chargerCopieDeVenteAmodifier`,
      `closePrevente`.
  - Le test `src/test/e2e/vente/test-mises-en-page-cloture-1112.js`.

## Contexte

- **Constat** : sonde et profil Firefox de moaye, nuit du 10 au 11/12. Après une clôture, `resetAll` bloque la caisse
  jusqu'à 1 s. Chaque champ remis à zéro et chaque bloc caché relance une mise en page de tout l'écran.
- **Mesure par le test**, sur la copie `capitale` (`Ext.layout.Context.run` pendant `resetAll`) :

  | Parcours | Mises en page avant | Mises en page après |
  |---|---|---|
  | Vente au comptant terminée | 21 | 1 |
  | Vente assurance terminée | 40 | 2 |
  | Mise en attente | 19 | 1 |
  | Écran 1280 × 600 | 21 | 1 |

- **Correction** :
  - `resetAll` suspend les mises en page (`Ext.suspendLayouts`), appelle `remettreEcranAZero` (l'ancien corps, sans
    changement), puis reprend dans un `finally` (`Ext.resumeLayouts(true)`) ;
  - pendant la remise à zéro, `setGridFillHeight(true)` ne mesure plus l'écran : l'indicateur `_remiseAZeroEnCours`
    l'en empêche ;
  - `resetAll` appelle ensuite `fitGridToPanel`, sur l'écran déjà remis. Il le diffère si un appelant tient encore les
    mises en page.

## À vérifier

1. **Une lecture de l'écran faussée par la suspension.** Le code exécuté pendant la suspension lit-il une taille, une
   position ou une visibilité qui dépend d'une mise en page faite ? Cela vaut aussi pour les écouteurs déclenchés
   (`load` de la grille, `change` des champs, `select` des listes). Exemples : `getHeight`, `getRegion`,
   `getViewRegion`, `isVisible(true)`, `focus` immédiat, `scrollTo`, défilement de la grille.
   - Les `isVisible()` de `remettreEcranAZero` restent-ils justes ? Ils lisent l'état caché du composant, pas le DOM.
2. **Les rappels.** Les rappels asynchrones lancés pendant la remise à zéro (chargement des listes de
   `updateComboxFields`, `loadPage` de la grille, requête des interactions) tournent après la reprise. Peuvent-ils
   tomber dans une suspension encore active ?
   - Un appelant de `resetAll` tient-il déjà `suspendLayouts` ? Dans ce cas, `resumeLayouts(true)` ne vide rien.
     Le report de `fitGridToPanel` est-il alors correct ?
3. **Exceptions et imbrication.** Une exception dans `remettreEcranAZero` laisse-t-elle `_remiseAZeroEnCours` ou la
   suspension dans un mauvais état ?
   - `resetAll` peut-il être appelé de façon imbriquée, par exemple depuis un écouteur déclenché pendant la remise à
     zéro ?
4. **Le curseur.** Est-il toujours rendu au champ produit ? Pense à `resetExtraModeCmp` (focus différé de 50 ms) et
   aux `focus` des appelants après `resetAll`.
   - La question « Imprimer le ticket ? » ou la fenêtre « client lié » change-t-elle quelque chose ?
5. **La hauteur de la grille.**
   - Au comptant : est-elle la même qu'avant (même `minHeight` final) ?
   - Après une vente assurance : le test constate, avant comme après la correction, que le bas de l'écran reste à
     86 px au-dessus du bas de la zone visible, et que `fitGridToPanel` agrandit la grille sans déplacer ce bas. Quel
     bloc fixe la hauteur ? Ce défaut est-il antérieur au 02/12 ?
6. **Le test.**
   - Mesure-t-il bien le défaut (il échoue avant et passe après) ?
   - Les contrôles d'ergonomie sont-ils justes ?
   - Manque-t-il un cas : vente carnet, second mode de règlement, paiement mobile, prévente, sortie de la vente,
     modification d'une vente ?
   - Le nettoyage est-il complet (ventes, client et tiers payant d'essai, stocks, caisse) ?
7. **Autre défaut.** Signale tout autre défaut, introduit ou antérieur, avec fichier:ligne et gravité. Il est
   « confirmé » si tu peux le prouver par le code, sinon « suspecté ».
