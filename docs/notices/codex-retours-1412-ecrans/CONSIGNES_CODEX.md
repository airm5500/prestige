# Contre-vérification Codex : retours du 14/12 (écrans)

Lecture seule. Répondre en français. Ne rien modifier.

Branche `PRES-/retours-1412-ecrans`, partie de `origin/integration/recette-2026-10-29` (7fe0dc961).
Voir le diff : `git diff 7fe0dc961 -- src/main/webapp src/test`.

## Demandes de l'utilisateur
1. Dans beaucoup d'écrans, les boutons d'action de la dernière colonne d'une grille semblent cachés par la barre de
   défilement (Retour fournisseur : bouton imprimer à droite ; Emplacement (zones géographiques) : colonne d'icônes à
   droite rognée). Trouver la cause commune, corriger à un seul endroit sans casser les autres grilles. En-tête
   « Opearateur » à corriger en « Opérateur ».
2. Menu Ajustement du stock : barre de boutons sur 2 lignes sur petit écran, jamais de défilement horizontal ; boutons
   Excel et CSV dans la barre de pagination, au centre, après Actualiser ; icônes distinctes pour Ajustement rayon /
   réserve (et suggestion / inventaire). Pas de fenêtre surgissante, pas de tuile à liseré coloré.

## Ce qui a été fait
- Cause retenue : le thème dessine les icônes d'action en boutons de 26 px (24 px en liste) avec marges
  (`vente-theme.css`, `.act-ico`), alors que les colonnes d'action gardent leur largeur fixe d'origine (30 px pour une
  image de 16 px). Le bouton déborde de sa cellule (overflow caché) ; en dernière colonne, la partie coupée est contre
  la barre verticale.
- Correction unique : `src/main/webapp/general/resources/js/correctifs-affichage.js`, fin du fichier,
  `window.PrestigeColonnesAction` : écoute de classe sur `Ext.view.Table` (viewready, refresh), mesure du débordement
  des cellules des colonnes d'action à largeur fixe (scrollWidth - clientWidth, 60 lignes au plus), élargissement de ce
  qui manque, jamais de rétrécissement, au plus 400 px par colonne.
- Seconde cause, prouvée par le test en mode « barres superposées » (Chromium `--enable-features=OverlayScrollbar`,
  comme Chrome sous Windows 11 ou Firefox) : ExtJS mesure une barre de 0 px et ne réserve aucune place ; la barre se
  dessine sur la dernière colonne (Emplacement : icône Désactiver). Correction : fin de `correctifs-affichage.js`,
  `window.PrestigeBarresSuperposees` : `Ext.getScrollbarSize` rend 15 px quand la mesure donne 0 (rien ne change
  quand la mesure est non nulle).
- `retourFrsManager.js` : en-tête « Opérateur ».
- `Ajustement.js` : deux barres du haut (actions ; recherche, filtres, imprimer), CSV et Excel dans `items` du
  pagingtoolbar (après Actualiser), icônes `ic-ajust-*` (CSS en fin de `vente-theme.css`), hauteur minimale de l'onglet 570 -> 320 px (la pagination
  passait sous le bas d'un écran de 600 px). Les itemId ne changent pas :
  le contrôleur `AjusteListCtr.js` écoute `ajustementgestion #exportCsv` etc.
- Test d'écran : `src/test/e2e/retours/test-defilement-boutons-1412.js` (1280x600 et 1366x768).

## À vérifier
1. La cause est-elle juste ? Y a-t-il une autre cause (barre superposée, CSS global) non traitée ?
2. `Ext.util.Observable.observe(Ext.view.Table, ...)` en ExtJS 4.2.1 : le gestionnaire reçoit-il bien la vue ? Risque
   de boucle (setWidth -> refresh -> setWidth) ? Risque d'annuler l'événement d'origine (intercepteur rendant false) ?
   Effet sur les grilles verrouillées (locked), les grilles cachées, les fenêtres, l'écran de vente (dessin propre) ?
2 bis. Remplacement de `Ext.getScrollbarSize` (0 -> 15 px) : effets de bord dans ExtJS 4.2.1 (listes déroulantes,
   formulaires à défilement, grilles verrouillées, écran de vente qui calcule ses hauteurs, `getScrollBarWidth`) ?
3. Performances : mesure à chaque refresh sur de grandes grilles (inventaire, suggestion).
4. Ajustement : sélecteurs du contrôleur toujours valides ? Le sélecteur de période (selecteur-periodes.js) et le
   thème (barre `mv-barre`, `PaginationNumerotee`) gardent-ils un comportement correct avec deux barres ?
5. Le test mesure-t-il vraiment ce qui est demandé (boîte englobante non recouverte, elementFromPoint au centre, pas
   de défilement horizontal, vrais clics) ? Faux positifs possibles ?
6. Régression possible ailleurs (autres écrans avec colonnes d'action, `act-ico`, `:has(...)` de vente-theme.css).

Pour chaque point : constat, fichier et ligne, gravité, preuve (ou « suspecté »).
