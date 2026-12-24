# Contre-verification : configuration des fichiers d'importation des grossistes

Lecture seule. Branche PRES-/config-fichiers-2412, comparer a f4e8c9336 (`git diff f4e8c9336`).

Demande de l'utilisateur : depuis le menu Grossiste, un bouton pour configurer les fichiers d'importation. Un modele
par grossiste (plusieurs possibles) : fichier d'exemple, colonnes proposees, correction, essai, enregistrement. Le
modele sert ensuite a « Importer une commande » et a l'import de BL en masse.

Regles :
- sans modele regle, les six modeles fixes se comportent exactement comme avant ;
- une colonne reglee absente du fichier ne doit jamais etre remplacee par une autre ;
- un fichier faux est refuse en entier, avec la raison ; aucune commande a moitie creee ;
- essayer et proposer n'ecrivent rien ; confirmation dans le bouton ; pas de fenetre pour une modification ;
- quantites, UG, prix, lots, peremptions, numero de BL : fichier = essai = commande en base.

Fichiers a lire en entier : fileupload/ModeleFichier, LecteurTableau, PropositionModele, ModelesEnregistres,
FileFormaManager (importPerso, bulkInsertPerso, repondreImport), DecoupageBl, NumeroBlImport ; rest/
FichiersGrossisteRessource, CommandeRessource (importBl), rest/service/impl/grossiste/FichiersGrossisteService,
rest/service/impl/ImportBlMasseService ; V9.0.4 ; FichiersImport.js, GrossisteOnglets.js, GrossisteManager.js,
ImportXLS.js, ImportBlMasse.js ; tests ModeleFichierCoherenceTest et grossiste/test-fichiers-import-2412.js.

Cherche : regression des modeles fixes, valeur mal lue en silence, montant ou quantite faux, commande partielle,
concurrence, injection HTML ou SQL, droit manquant, fichier hostile (taille, zip bomb), course entre reponses a l'ecran,
test qui passerait avec un code faux. Limite connue : le lot d'un produit non reconnu n'est pas repris a la
reconciliation (deja le cas pour Tedis).

Pour chaque point : fichier:ligne, scenario concret (entree -> resultat faux), gravite, introduit ou preexistant.
Ne signale pas de preferences de style.
