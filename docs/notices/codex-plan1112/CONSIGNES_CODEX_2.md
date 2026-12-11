# Contre-vérification Codex (2e passe, 11/12) : plan du 11/12, points 2 et 4

Même cadre que `CONSIGNES_CODEX.md` : relecture seule, aucune modification, aucun secret, pas de `D:\CONF`, aucune
colonne nominative. Réponds en français ; ta réponse finale est le contenu de `RETOUR_CODEX_2.md` (ce dossier).

Commits à relire : `git show 49b11902f 45cb5b09d 2c5690a21`.
Résultats obtenus ici sur domain8 : point 2 `laboratoires/test-laboratoires-gammes-affichage-1112.js` 15/23 sur
l'ancien code, 32/32 sur le nouveau ; point 4 `vente/test-recherche-sans-signe-en-tete-1112.js` défaut reproduit sur
l'ancien code, 100/100 sur le nouveau ; non-régression `test-laboratoires-gammes-0912.js` 76/76.

## Point 2
Demande : menus Laboratoires (`laboratoireproduits`) et Gammes (`gammeproduits`) « en contrôle = affichage » ;
réponse de l'utilisateur : « la page js qui gère l'affichage ». Fait : déclarés dans `ECRANS_COLLES` et
`ECRANS_STYLE_VENTE` de `correctifs-affichage.js`.

## Point 4
Demande : recherches du menu SERVICE CLIENT, ni espace, ni « - », « * », « + » en tête ; réponse : « Toutes les
recherches ». Fait : `window.PrestigeRecherche` (fin de `correctifs-affichage.js`), branché par un remplacement de
`Ext.form.field.Text.afterRender` sur les champs `rechercheSansSigne: true` ; filtres des lignes (`VenteCtr`,
`VenteEnDepotCtr`.onQueryFrappe) : vide avant et vide après ne recharge plus.

## Questions (fichier et ligne, introduit ou préexistant, gravité, test qui le prouverait)
1. Le remplacement d'`afterRender` : effet sur les champs sans l'indicateur, sous-classes (Trigger, ComboBox, Number,
   TextArea), ordre de chargement, double branchement.
2. Frappe rapide, douchette (code-barres puis Entrée), collage, glisser-déposer, saisie par programme (`setValue`) :
   cas non couverts ? `beforequery` : la requête nettoyée est-elle bien celle envoyée ?
3. Champs de recherche du menu SERVICE CLIENT oubliés, ou champs marqués à tort.
4. `onQueryFrappe` : régression possible (champ vidé par Retour arrière, nouvelle vente, liste complète remise).
5. Point 2 : autres écrans touchés, ergonomie aux trois tailles, fenêtres de saisie des deux écrans.
6. Les tests prouvent-ils ce qu'ils annoncent ?

Retour : liste numérotée ; chaque point classé confirmé, suspecté ou remarque.
