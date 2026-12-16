# Troisieme relecture : correction apres `RETOUR_CODEX_2.md` (16/12)

Memes regles que `CONSIGNES_CODEX.md` (aucune modification du depot sauf `RETOUR_CODEX_3.md`, aucun redeploiement,
pas de colonne nominative, ni domain1 ni domain7, tests par `D:/projet/p3/avec-verrou.sh domain8 ...`). Le WAR du commit
`fd06e8920` est deploye sur domain8. Diff : `git diff 208dd8a65 fd06e8920`.

## Suite donnee a ton point 2 (et a la portee excessive du point 3)
Reconfirme : l'ancien choix prenait le premier rang libre du code. Correction : a l'import, la ligne a verifier garde sur
sa trace ses candidats et ses UG (migration `V8.7.3`), et l'ecran recoit l'identifiant de la trace. Le choix
(`CommandeServiceImpl.choisirLigneAVerifier`) ne recoit que commande, trace et fiche ; dans une seule transaction, commande
verrouillee (FOR UPDATE) : trace de la commande, sans produit, fiche parmi les candidats de CETTE ligne, active et non
deconditionnee ; quantite, prix et UG relus sur la trace ; correspondance VALIDEE ; ligne ajoutee ou cumulee ; trace
renseignee (fiche et ligne de commande). `choisirCodeEnConflit` et `libererLigneEnConflit` supprimes. Test : deux lignes
du meme code (200 a 320, 7 a 310), rejeu de la requete du clic refuse, seconde ligne acceptee, 210 boites, 67 151 F,
traces `200:P:ligne,7:P:ligne`. Avant : 30/33 ; apres : 33/33.

Non traite ici (preexistant, hors des lignes a verifier) : verrouillage du detail dans `addLigneReconciliee` pour
l'association ordinaire ; PAF unique du controle BL et des retours.

## A chercher
Regression de cette correction : import (trace, LAST_INSERT_ID), import en masse (traceId sur les lignes), ecran,
reception du BL (`appliquerReceptionBl` relit des traces qui ont maintenant fiche et ligne), migration rejouable, tout
point encore bloquant.

## Retour attendu
Pour chaque point : juste ou non, preuve. Avis final : favorable ou defavorable a la fusion.
