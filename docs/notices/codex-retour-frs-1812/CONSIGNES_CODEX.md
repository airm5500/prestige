# Contre-vérification : nettoyage du test d'écran retour fournisseur

Lecture seule. Commit a39d35751 (branche PRES-/nettoyage-retour-frs-1812), fichier
`src/test/e2e/audits/test-ecran-retour-fournisseur.js`, fonction `retirer()`.

Contexte : en campagne 29, les 8 vérifications du test passaient, puis le nettoyage final a planté
(`DELETE ... WHERE lg_RETOUR_FRS_ID IN ()`, ERROR 1064), la liste des retours d'essai étant revenue vide.
La correction lit les identifiants ligne par ligne, garde ceux de forme UUID, et n'écrit les DELETE des
retours que si la liste n'est pas vide.

À vérifier :
1. Le nettoyage ne supprime que ce que le test a créé (BL E2E-RF-BLX / BLY, leurs lignes -D, commandes E2E-RF-OX / OY
   et les retours rattachés à ces BL ou à ces lignes de BL) : rien de plus qu'avant.
2. Aucun cas où une liste vide ou un identifiant mal formé produit un SQL invalide ou un retour d'essai oublié
   (le contrôle « Données d'essai retirées » le verrait-il ?).
3. Le filtre `^[0-9A-Za-z-]+$` ne peut écarter aucun identifiant réel de t_retour_fournisseur (regarde comment ils sont créés).
4. Toute autre régression du test.

Réponds par point : confirmé / suspecté / faux positif, avec la ligne citée.
