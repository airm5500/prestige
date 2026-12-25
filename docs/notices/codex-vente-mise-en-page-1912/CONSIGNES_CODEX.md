# Contre-vérification : écran de vente vide

Lecture seule. Branche PRES-/vente-mise-en-page-bloquee-1912, diff avec 0422f57cd.

Constat (photo du 19/12, officine) : vente assurance rechargée, ligne « Type / Nature / Vendeur » remplie (Assurance,
Prescription, vendeur), titre « VENTE AU COMPTANT », rien dessous. Reproduit sur domain7 en laissant
`Ext.AbstractComponent.layoutSuspendCount` au-dessus de zéro (Ext.suspendLayouts sans resumeLayouts) : l'écran est
identique. Quatre écrans suspendaient les mises en page sans try/finally.

Corrections :
1. `src/main/webapp/general/app.js` : filet (setInterval 500 ms) : compteur vu deux fois de suite au-dessus de zéro →
   resumeLayouts jusqu'à zéro, incident WARN remonté (reportError → t_application_event).
2. try/finally dans SuggerercdeManager.majColonnesExtranet, FiltresMulti.changerPresentation,
   ParametresCalcul.afficher, ActiviteEquipes.appliquerMasques.
3. `VenteCtr.showAssureContainerCore` : resetTitle(typevente) au lieu de appliquerLibellesTiersPayant(typevente).

Test : `src/test/e2e/vente/test-vente-mise-en-page-bloquee-1912.js`.

À vérifier :
1. Le filet peut-il reprendre une suspension LÉGITIME (une suspension qui couvrirait deux relevés : code asynchrone de
   l'application ou d'ExtJS 4.2 entre suspendLayouts et resumeLayouts, animations, chargements) et provoquer un
   défaut ? Cherche dans tout `src/main/webapp` et dans ce qu'on sait d'ExtJS 4.2.
2. resumeLayouts(true) en boucle : risque d'exception répétée, de boucle, de coût (mise en page complète) ?
3. Autres suspensions non protégées restantes dans `src/main/webapp` (y compris `suspendLayout` d'un conteneur,
   `suspendEvents` sans resume, `Ext.suspendLayouts` dans des JSP).
4. Changement de titre : effets de bord (showAssureContainer appelé ailleurs : type sélectionné, carnet, prévente).
5. Solidité du test (vrai chemin, nettoyage des incidents et anomalies, preuve d'échec sur l'ancien code).

Réponds par point : confirmé / suspecté / faux positif, avec la ligne citée.
