# Contre-vérification Codex n° 2 : réserve de 15 px limitée aux grilles

Lecture seule. Répondre en français. Ne rien modifier.

Suite de `CONSIGNES_CODEX.md` et `RETOUR_CODEX.md` (même dossier). Décision de la session principale : la réserve de
15 px pour les barres superposées ne doit valoir que pour les vues de grille, pas pour tout ExtJS (formulaires qui
défilent, écran de vente, grilles verrouillées).

Changement à relire : fin de `src/main/webapp/general/resources/js/correctifs-affichage.js`,
`window.PrestigeBarresSuperposees` (voir `git diff HEAD`). `Ext.getScrollbarSize` rend 15 px seulement pendant
l'exécution de `Ext.grid.ColumnLayout` (initLayout, beginLayout, getContainerSize, publishInnerCtSize) et de
`Ext.grid.column.Column.show`, et seulement si la mesure réelle est 0. Partout ailleurs : mesure réelle.
Test : `src/test/e2e/retours/test-defilement-boutons-1412.js`, contrôles « hors grille, ExtJS garde la mesure réelle »
(échoue sur la version globale : 15 au lieu de 0) et « colonnes de grille arrêtées avant la barre ».

À vérifier :
1. L'enveloppe des méthodes de prototype casse-t-elle `callParent` en ExtJS 4.2.1 (méthodes enveloppées qui appellent
   callParent ; sous-classes qui appellent callParent vers elles) ? `$owner`, `$name`, `$previous` suffisent-ils ?
2. Le compteur de profondeur est-il toujours rendu (exceptions, appels imbriqués) ?
3. Reste-t-il un chemin hors grille qui reçoit 15 px (appel imbriqué de layouts Auto/Fit/Box pendant beginLayout) ?
4. `initLayout` met 15 en cache dans `Ext.grid.ColumnLayout.prototype.scrollbarWidth` : effet sur les grilles
   verrouillées (Lockable lit toujours la mesure réelle) : incohérence possible ?
5. Couverture suffisante pour corriger le recouvrement de la dernière colonne ?
Pour chaque point : constat, fichier et ligne, gravité, preuve ou « suspecté ».
