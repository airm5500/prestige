# Contre-vérification 6 : version finale (net d'une vente modifiée, annulation simple, sous caution carnet)

Lecture seule. Ne modifie rien, ne lance rien, n'ouvre pas `D:\CONF\LABOREX\CONF`, ne lis aucune donnée nominative.
Relis `git diff d34a7a3db` (fichiers non suivis compris), après lecture de `RETOUR_CODEX_5.md`. Réponds en français.

Suite donnée à ta relecture 5 :
- point 1 confirmé par I1 à I4 de `test-caution-modification-net-2512.js` (en échec avant, réussis ensuite) et corrigé par
  `SalesServiceImpl.partSurCaution` : la part d'une ligne est hors de l'encours si et seulement si son organisme est celui
  de la caution de la vente. Appliqué à l'annulation, à la modification (`clonePreenregistrementTp` à trois arguments) et
  à « Modifier infos client » (`deplacerPart`) ;
- point 2 (compte dépôt débité par une MODIFICATION sous caution, `annulerVenteAnterieur`) : préexistant, hors du
  périmètre demandé, signalé et non corrigé ; ne pas le reprendre ;
- tests : stock vérifié en A3, cas I1 à I4 ajoutés.

Cherche un parcours où cette règle est fausse, une régression pour une vente hors caution, un solde de caution qui
finirait sous 0, une erreur de `partRendue`.

Déjà connus : interblocage de deux modifications croisées, interblocage hors caution, ponction.
Pour chaque point : fichier et ligne, scénario, gravité, « introduit » ou « préexistant ». Si rien : le dire.
