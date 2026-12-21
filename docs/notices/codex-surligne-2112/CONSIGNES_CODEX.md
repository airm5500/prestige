# Contre-verification : nom surligne pendant l'ajout d'un produit (vente)

Lecture seule. Ne modifie aucun fichier. Reponds en francais dans ta sortie finale (elle sera enregistree dans RETOUR_CODEX.md).

## Contexte
Video de l'utilisateur (21/12) : vente au comptant, produit choisi dans la liste, Entree sur la quantite. Le curseur
revenait aussitot dans « Produit » avec l'ancien nom SELECTIONNE (surligne en bleu) jusqu'a la reponse de l'ajout,
puis le champ se vidait : effet visible sur un serveur lent. Ce retour immediat du curseur existe depuis le 03/12 et
le 12/12 (touches perdues en debut de ligne : le code tape pendant l'ajout doit remplacer le nom, pas s'y coller).

## Correction (branche PRES-/ajout-sans-surlignage-2112, diff dans docs/notices/codex-surligne-2112/diff.patch)
- src/main/webapp/general/app/controller/VenteCtr.js :
  - curseurAuProduitPendantAjout : focus(false) + setRawValue('') au lieu de focus(true) ; rend true s'il a vide le champ ;
  - restaurerTexteEnvoye : remet le nom si l'ajout est refuse ou en panne et que rien n'a ete tape ;
  - appels dans addVenteVno et addVenteAssuarnce (chemins refus et panne).
- src/test/e2e/vente/test-ajout-sans-surlignage-2112.js : nouveau test d'ecran (3 modes VENTE_EFFET_CHARGEMENT).
- src/test/e2e/vente/test-creation-vente-coherence-1911.js : la nouvelle methode est chargee dans le banc.

## Ce que je te demande
1. La correction est-elle juste ? Cherche toute regression possible, notamment :
   - frappe ou scan pendant l'ajout (saisieEnCours, entreeSurProduitEnvoye, seconde Entree, fenetre de 150 ms) ;
   - valeur du combo (ExtJS 4 : setRawValue ne change pas value ; assertValue au blur avec forceSelection) ;
   - refus, panne 500, ecran quitte avant la reponse (reponsePerimee), file d'attente attendreCreationVente / rejouerAjouts ;
   - mode « actuel » (boite modale) inchange ; vente assurance ; VenteEnDepotCtr (non modifie : faut-il le meme correctif ?) ;
   - focusProduitApresAjout et la remise a zero (resetProduitCombo) apres succes.
2. Le nouveau test prouve-t-il le defaut (il echouait sur l'ancien code : 4 controles, nom surligne 224/224 releves)
   et couvre-t-il assez de cas ? Faiblesses ?
3. Pour chaque point : gravite, preuve (fichier:ligne), defaut introduit ou preexistant.
