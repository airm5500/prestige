# Contre-vérification 5 : net d'une vente modifiée et annulation simple, sous caution carnet

Lecture seule. Ne modifie rien, ne lance rien, n'ouvre pas `D:\CONF\LABOREX\CONF`, ne lis aucune donnée nominative.
Relis `git diff d34a7a3db` (fichiers non suivis compris) et le code voisin. Réponds en français.

Deux corrections :
1. `CautionTiersPayantServiceImpl.partRendue`, appelée par `SalesNetComputingServiceImpl.computeCaution` et par la clôture
   (`SalesServiceImpl.updateVenteClotureAssurance`, contrôle `refusVente`) : la part de la vente remplacée compte comme
   disponible, seulement pour une copie d'une vente sous la même caution déductible. La restitution elle-même a lieu
   après, dans `clonePreenregistrementTp`.
2. `SalesServiceImpl.annulerVente` : une vente sous caution ne retire plus sa part de l'encours ni du compte dépôt.

Cherche :
- un cas où la part comptée comme disponible n'est pas exactement celle rendue ensuite (lignes en double, vente déjà
  annulée, copie de copie, deux copies, changement d'organisme, caution changée de type, clôture au comptant) ;
- un solde de caution qui finirait sous 0 ;
- un cas où une vente hors caution change de comportement ;
- un cas où `tp.getCaution()` est posé alors que la part est dans l'encours, ou l'inverse ;
- une faiblesse des tests `test-caution-modification-net-2512.js` et `CautionVenteModifieeCoherenceTest`.

Déjà connus, à ne pas reprendre : interblocage de deux modifications croisées, interblocage hors caution, ponction
(`computeFlagedAmount`, `FLAGED_AMOUNT`, `montantToRemove`).

Pour chaque point : fichier et ligne, scénario concret, gravité, « introduit » ou « préexistant ». Si rien : le dire.
