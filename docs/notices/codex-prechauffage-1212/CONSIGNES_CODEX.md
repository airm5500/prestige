# Contre-verification : assemblage des scripts des ecrans sur petite memoire (lecture seule)

Ne rien modifier. Branche `PRES-/prechauffage-petite-memoire`, modifications non commitees (`git diff`, plus les
nouveaux fichiers `src/test/java/rest/EcransScriptsPetiteMemoireTest.java` et `ConstruireScriptsPetiteMemoire.java`).

Constat : a sanwi le 12/12, un poste dont Java est plafonne a 512 Mo mourait d'un manque de memoire au demarrage, dans
`EcransScriptsRessource.construire` / `chaine` (pile : StringBuilder.inflate -> chaine:216), pendant la preparation du
paquet `api/v1/ecrans/scripts.js` (1 133 fichiers, 16,4 Mo). Reproduit sur Payara a 512 Mo et dans une JVM a 64 Mo.

Correction : chaque fichier est converti a part et ecrit en UTF-8 dans un ByteArrayOutputStream dimensionne a la somme
des tailles des fichiers ; plus de StringBuilder global de 16 millions de caracteres, plus de toString()/getBytes() du
paquet entier.

Verifier, en citant fichier et ligne :
1. Le paquet produit est-il strictement identique a l'ancien, octet pour octet, dans tous les cas (BOM, fichier vide,
   aucun fichier, caracteres hors Latin-1, paires de substitution, U+2028/U+2029, « </ » a la frontiere d'un fichier,
   fichier illisible, chemins Windows) ? L'empreinte (ETag) reste-t-elle la meme, sans 304 casse ni double
   telechargement ?
2. La memoire au plus fort est-elle reellement reduite ? Reste-t-il une copie evitable (toByteArray, gzip, morceau par
   fichier, readAllBytes + new String) ? Risque de debordement du dimensionnement (int, fichiers qui grossissent entre
   la mesure et la lecture) ?
3. Concurrence : verrou, `lot` volatile, reconstruction toutes les 5 s inchangees ?
4. Le test `EcransScriptsPetiteMemoireTest` est-il fiable (JVM enfant, classpath Surefire, -Xmx64m, duree, dossier
   courant) ou risque-t-il d'etre instable sur une autre machine ? Echoue-t-il bien sur l'ancien code pour la bonne
   raison ?
5. Le pretraitement `prechauffer` attrape `RuntimeException` mais pas `OutOfMemoryError` : faut-il y toucher ?

Pour chaque point : constat, gravite (bloquant / a corriger / mineur), et comment le prouver par un essai. En francais.
