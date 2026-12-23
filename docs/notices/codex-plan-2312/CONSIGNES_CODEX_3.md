# Troisieme contre-verification : lecture du fichier UBIPHARM par titre de colonne

Lecture seule, en francais, court. Fichiers : `src/main/java/fileupload/FormatUbipharm.java` (reecrit), `DecoupageBl.java`
(ligneUbipharm), `FileFormaManager.java` (case LABOREX), `FormatUbipharmCoherenceTest.java`. Le but : la colonne UG est
lue des qu'elle est presente, ou qu'elle soit, et vaut 0 si elle manque ; aucune regression sur les anciens fichiers.
Chercher un scenario concret ou : une colonne est prise pour une autre sans refus ; un ancien fichier (17, 15 ou 10
colonnes, avec ou sans en-tete reconnu, accents illisibles, BOM) est lu autrement qu'avant ; une UG est perdue en silence.
Verifier aussi `basculement.js` (onRechClick : retour en arriere si le chargement echoue).
Pour chaque point : fichier, ligne, scenario, gravite.
