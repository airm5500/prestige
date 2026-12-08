# Contre-verification par Codex : lien « produits non pris en compte » (07/12, suite)

Relecture EN LECTURE SEULE des modifications non commitees (`git diff`, plus le nouveau fichier
`src/test/java/fileupload/LibelleNonPrisEnCompteCoherenceTest.java`). Ne rien modifier, ne rien ecrire en base, ne
lancer aucun test d'ecran ni serveur.

Defaut (point 5 de la contre-verification precedente) : apres l'import d'un BL DPCI, le message affiche « Cliquez ici
pour voir les 9 produits non pris en compte » alors que la grille de reconciliation montre 5 produits (lignes d'UG
fusionnees a leur ligne payee). Le nombre venait de `items.size()` (lignes brutes).

Correction : `FileFormaManager` (message de l'import) annonce `nonReconnusArray.size()` (liste de la grille, apres
fusion DPCI) et ajoute « (N lignes du BL) » quand le nombre de lignes du fichier differe ;
`FusionUgReconciliation.libelleNonPrisEnCompte` (singulier / pluriel). Le fichier ouvert par le lien garde les lignes
du BL (format DPCI, la ligne d'UG a prix nuls reste une ligne : fichier reimportable).

Tests : `test-ug-filtre-reconciliation-0712.js` (lien = 5 produits comme la grille, 9 lignes du BL ; contenu du
fichier du lien = les 9 lignes du BL, dans l'ordre) : 46/47 sur l'ancien code, 47/47 apres ;
`LibelleNonPrisEnCompteCoherenceTest` (5000 BL au hasard, graine fixe). Non-regression : numero-bl-0112 36/36,
import-dpci-ug-1911 24/24, 0312 61/61, association 20/20, 0911 21/21, 1311 23/23, produit-repete-1111 17/17,
analyse-codes-inconnus 17/17. Journaux : D:/projet/p3/wars-import-bl-0712/journaux (*-lien.log, lien-ref.log,
ug-lien3.log).

Questions : regression (autres modeles de BL, ou le nombre reste celui des lignes ; message sans lien ; import en
masse) ? Les tests prouvent-ils ce qu'ils disent ? Liste numerotee : fichier et ligne, gravite, introduit ou
preexistant, scenario concret. « aucun point » s'il n'y a rien.
