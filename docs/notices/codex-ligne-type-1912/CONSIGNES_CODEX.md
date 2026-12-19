# Contre-vérification : ligne Type / Nature de l'écran de vente

Lecture seule. Branche PRES-/ligne-type-largeur-1912, diff avec 0422f57cd :
`src/main/webapp/general/app/view/vente/Segments.js` et `src/test/e2e/vente/test-ligne-type-largeur-1912.js`.

Constat (capture du 19/12) : « Nature » et les boutons de nature posés sur « Au comptant », Assurance et Carnet cachés.
Cause reproduite : boutons mesurés pendant que la ligne est masquée (largeur 0), le combo type garde 10 px.
Correction : mesure seulement si tous les boutons sont affichés ; sinon remesure au prochain `afterlayout` du parent.

À vérifier :
1. Le défaut ne peut-il pas revenir par un autre chemin (parent qui ne refait pas sa mise en page à l'affichage,
   écran devis `DoDevis.js` qui utilise aussi le plugin, combo dont le parent change) ?
2. Risque de boucle de mise en page (afterlayout → setWidth → updateLayout) ou de coût à chaque mise en page.
3. Aucune régression : confirmation dans le bouton (armer / désarmer), lecture seule, exclure, pastille.
4. Le test est-il assez fort, reproduit-il un chemin réel ?

Réponds par point : confirmé / suspecté / faux positif, avec la ligne citée.
