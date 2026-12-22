# Troisieme passe (lecture seule)

Corrections depuis ta 2e passe : `git diff 5db2dd769 HEAD -- src`. Ne modifie rien. Decision de l'officine : refuser les avoirs
Tedis (`AV-…`) dans l'import des BL. Verifie :
1. Modifier / Supprimer d'une vente a un depot reconnus par leur colonne (`DepotListCtr`, `DepotVenteList`) ;
2. `AvoirTedis` et `FileFormaManager` : aucun BL normal refuse, aucun autre modele touche, reponse lue par l'ecran (`ImportXLS.js`, `XLSXController.js`), aucune transaction ni donnee de requete laissee ;
3. nettoyages des tests.
Rends un verdict bloquant ou non, puis les points restants (gravite, fichier:ligne, scenario). En francais.
