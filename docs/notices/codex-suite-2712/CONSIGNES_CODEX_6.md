# Relecture 6 (lecture seule) : corrections depuis f78405112
Lis `git diff f78405112..HEAD -- src/main src/test/java`. Cherche seulement les defauts reels introduits par ce diff :
- `EditionsService.avoirs`, `VenteDTO.buildAvoirs`, `LigneListeAvoirDTO`, `rp_liste_avoirs_2.jrxml` : nom et numero du client sur la liste des avoirs ;
- `VenteCtr.codeMobileSaisi`, `poserCodesMobile`, `onCodeMobileKey` : code lu avant la fin du delai de 50 ms du champ ;
- `VenteDTOBuilder.buildFromEntity` : code transmis au detail de la vente ;
- jrxml `*_2` : largeurs, texte coupe, liste vide ; `EditionsService` (clients, bordereaux, DCI) ; `add.js` `choisirTva` ; `ConstatsLivraison.js` `ouvrir`.
Verifie aussi les regles : aucun secret, aucune donnee nominative journalisee, aucune regression pour les autres appelants de `buildAvoirs` et `listeVentesReport`.
Pour chaque point : fichier:ligne, scenario concret, gravite, prouve ou suspecte. Reponds en francais. S'il n'y a rien, dis-le.
