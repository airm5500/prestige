# Preparation des scripts des ecrans sur petite memoire (12/12)

Origine : journaux de sanwi du 12/12. CAISSE5 (Java plafonne a 512 Mo) mourait d'un manque de memoire au demarrage,
dans `EcransScriptsRessource.chaine:216` (StringBuilder.inflate), pendant la preparation du paquet
`api/v1/ecrans/scripts.js`.

Cause : 1 133 scripts, 16,4 Mo. Tout passait par un StringBuilder de 16 millions de caracteres, double au premier
caractere hors Latin-1, puis copie par toString() et getBytes() : plus de 100 Mo au plus fort.

Correction : chaque fichier est converti a part et ecrit en UTF-8 dans un tampon dimensionne a la taille des fichiers.
Le paquet reste identique octet pour octet (meme empreinte, donc memes reponses 304).

Preuves :
- `EcransScriptsPetiteMemoireTest.paquetReelAssembleAvecPeuDeMemoire` : assemblage du vrai dossier dans une JVM a
  64 Mo. Ancien code : OutOfMemoryError (meme pile que sanwi) ; nouveau : ok, 17,4 Mo.
- `paquetReelIdentiqueALAncienAssemblage` et `casVariesIdentiquesALAncienAssemblage` : octets identiques a l'ancien
  assemblage (vrai dossier ; fichier vide, BOM, hors Latin-1, paire de substitution, U+2028/2029, </, aucun fichier).
- Payara reel (domain9, laborex_v1_db), 3 demarrages a froid a 384 Mo par WAR :
  ancien (e20faf362) : manque de memoire dans prechauffage-scripts-ecrans 3 fois sur 3 ;
  nouveau : « Scripts des ecrans prepares » 3 fois sur 3 (2,4 a 5,9 s), aucun OutOfMemoryError.
  Le meme manque de memoire de l'ancien WAR a aussi ete vu a 512 Mo lors d'un deploiement a chaud.
- Test d'ecran `support/test-scripts-a-jour-apres-deploiement.js` sur le nouveau WAR : 10/10, aucune erreur JavaScript.
- Suite unitaire complete : 3 440 tests, 0 echec.

Codex (RETOUR_CODEX.md) : aucun point bloquant ; paquet identique confirme. Repris : test plus solide (enfant arrete en
cas de depassement, marqueur « ok » cherche sur toute ligne, taille du paquet controlee). Non repris, non prouves par
un essai qui echoue : suppression des dernieres copies (toByteArray, gzip), borne de la preallocation, repli sans paquet
si la memoire manque encore, captation d'OutOfMemoryError dans prechauffer.

A faire sur place malgre tout : porter la memoire Java des caisses a 1,5 Go (CAISSE5 a 512 Mo reste trop juste pour
Prestige).
