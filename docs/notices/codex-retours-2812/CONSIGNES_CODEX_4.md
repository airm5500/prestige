# Relecture 4 (lecture seule) : dernier commit de code seulement

1. Demande du 28/12 : quand une boite change de code CIP, son produit au detail suit (code de la boite + « D »), sur sa fiche
   et chez son grossiste : `DetailDeLaBoite`, appele par `ProduitServiceImpl.updateCodeCip`, « Defaire »
   (`CommandeServiceImpl`) et `familleGrossisteManagement.updateFamilleGrossisteCodeArticle`. Un detail au code different, ou
   dont le nouveau code est pris, n'est pas touche. « Modifier » de la fiche le faisait deja.
2. Points 1, 2, 4, 7 et 11 de RETOUR_CODEX_3.md : verifier qu'ils sont bien fermes. Ecartes : 3 (deux BL au meme instant : le
   dernier l'emporte, comme en sequence), 5, 6 et 9 (preexistants), 8 (a mesurer a l'ecran).

Chercher regressions, cache Hibernate, transactions, autres chemins ou le CIP d'une boite change sans son detail, et
faiblesses de `test-detail-suit-cip-2812.js`. Pour chaque point : fichier et ligne, scenario, gravite, introduit ou
preexistant, test. Repondre en francais, court. Ne rien modifier.
