# Quatrieme contre-verification : saisies invalides de la suggestion de commande (lecture seule)

Depot : D:/projet/p3/qte-vide-1612. Relire `git diff HEAD~1..HEAD`. Ne rien modifier, ne lancer aucun test, aucune
base, ne pas ouvrir D:\CONF.

Defauts prouves par test-suggestion-saisies-invalides-1612.js (11/36 sur l'ancien code, 36/36 apres) :
- ajout par le champ du haut : quantite vide (500), negative (ligne negative creee ou diminuee), decimale ;
- PRIX A. FACT et PRIX.VENTE « 1,5 » enregistres 1 ; SEUIL « 1,5 » : fenetre « server-side failure » ;
- quantite 40 000 x prix 60 000 : montant negatif en base et a l'ecran ;
- routes item/add, update-seuil, update-prixachat, update-prixvente, update-qte-cmde : valeur vide (500), negative
  ou montant trop grand acceptes.
Corrections : SaisieSuggestionRefusee (@ApplicationException rollback), regles statiques dans SuggestionImpl
(refusQuantiteAjout, refusMontant, refusValeur), 400 dans SuggestionRessource ; ecran : texte saisi lu sur 'input'
(_brutCellule), refuserCellule (message dans la cellule), ajout refuse dans le champ.

A verifier : justesse, cas oublies (autres appelants de ces methodes, creation de suggestion `create`, montant de vente,
rollback reel apres persist dans addItem), regression sur la saisie normale, Entree, Tab, clic ailleurs, pagination.
Pour chaque point : fichier, ligne, prouve ou suppose, test. Reponse en francais.
