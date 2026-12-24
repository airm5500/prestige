# Menu Grossiste : configurer les fichiers d'importation (24/12/2026)

Branche `PRES-/config-fichiers-2412`, migration V9.0.4. L'exportation des commandes viendra ensuite.

## Ce qui change
- Liste des grossistes : icone « Configurer les fichiers » ; nouvel onglet « Fichiers d'importation ».
- Fichier d'exemple (CSV, texte, Excel) : separateur, titres, decimale et colonnes proposes ; correction ; « Essayer »
  (n'ecrit rien) ; « Enregistrer » (confirmation dans le bouton). Plusieurs modeles par grossiste.
- « Importer une commande » et « Importer des BL » : modeles du grossiste choisi, en plus des six modeles fixes.
- Sans reglage, rien ne change.

## Ou la donnee apparait, et le test qui compare
Fichier, essai, reponse de l'import, base (commande, lignes, UG, prix, lots, peremption, numero de BL), analyse en masse :
`src/test/e2e/grossiste/test-fichiers-import-2412.js`.

## Regles de calcul
`ModeleFichierCoherenceTest` : 3 000 fichiers tires au hasard (graine fixe), colonnes melangees, 4 separateurs, 2
decimales, 2 jeux de caracteres : lecture reglee = modele UBIPHARM. Fichier faux refuse en entier, avec la ligne.

## Traces attendues
Une commande et ses lignes par import ; ni BL, ni lot en stock, ni mouvement ; stock intact ; essai et refus : rien.

## Contre-verification Codex
Deux relectures (`codex-config-fichiers-2412/`).
- Premiere : 16 points, 13 corriges ; 7 defauts prouves d'abord par un test en echec, les autres reconfirmes a la
  lecture du code.
- Seconde : 10 points, 7 corriges, dont 4 prouves d'abord par un test en echec.
- Gardes, comme dans Prestige aujourd'hui : acces identique a l'ecran Grossiste ; prix sans decimales (annonce a
  l'essai) ; prix public nul remplace par celui de la fiche.
- Ecartes : anciens noms HTML (table nouvelle) ; total de plusieurs BL au-dela de 2 milliards (refus sans danger).

## Limite
Lot et peremption d'un produit non reconnu : a saisir a la reception (deja le cas avec Tedis). Annonce a l'essai.

## Resultats (version finale)
- laborex_v1_db : nouveau parcours 36/36, UBIPHARM 18/18, commande vide 35/35, prix decimaux 9/9, mise a jour d'un
  grossiste 39/39, import en masse 86/86. plaque : 36/36, UBIPHARM 18/18, Copharmed 15/15, codes contradictoires 36/36.
- Quatre anciens tests en echec sur laborex, memes controles en echec sur la version du 23/12. Causes :
  - reconciliation par similarite et journal : test perime. Le fichier Copharmed du test porte 18 en colonne M, lue
    depuis le plan du 15/12 ; le test attendait encore une TVA vide. Test corrige (18, 0% et vide) : 63/63 ;
  - prix d'achat multiples (66 381 F au lieu de 64 981 F) : constat connu depuis le 16/12, jamais vu dans les bases du
    poste, laisse tel quel ;
  - creation des BL en lot : la copie ne contient pas la liste extranet DPCI (precondition du test).

## Troisieme relecture Codex (dernieres corrections) : defavorable, 2 points reconfirmes, aucun corrige
- Excel, ligne completee par des cases vides : ecarte. Dans Excel, chaque case garde sa colonne (A, B, C) ; une case vide
  en fin de ligne ne deplace pas les autres. Le decalage n'existe que dans un fichier texte, ou il est refuse.
- Fichier texte avec titres, derniere case vide omise : refus voulu. Rien ne dit quelle case manque ; accepter pourrait
  prendre une valeur pour une autre. Le refus nomme la ligne et n'ecrit rien. Limite connue.
