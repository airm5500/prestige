# Contre-verification : fuite memoire du menu volant (14/12)

Lecture seule. Ne modifie aucun fichier, ne lance aucun serveur ni aucun test d'ecran, n'ecris dans aucune base.

Contexte : Firefox 32 bits plante par manque de memoire a Ferke sur l'ecran de vente. Mesure : chaque ouverture
d'ecran par le volet de navigation laissait ~25 composants ExtJS et ~750 noeuds en memoire.

Correction (commit 307eaf04c, branche PRES-/fuite-menu-volant-1412, `git show 307eaf04c`) :
src/main/webapp/general/app/view/Navigation.js, methode _showFlyout, ecouteur `hide` du menu volant : le menu cache
est maintenant detruit (Ext.defer, 1 ms) et les references me._flyoutMenu / me._flyoutRecord ne sont remises a null que
si elles designent ce menu.

Verifie, en citant fichier:ligne :
1. Tous les chemins qui cachent ou detruisent le menu volant (itemclick « meme menu clique », handler d'un sous-menu,
   slideOutFloatedPanel, _showFlyout qui remplace un menu ouvert, _reloadMenu, clic hors du menu, touche Echap) :
   aucun ne peut detruire deux fois, detruire le menu en cours d'utilisation, ou laisser une reference vers un menu
   detruit (erreur au clic suivant).
2. Le handler d'un sous-menu appelle hide() puis onLoadNewComponent : la destruction differee ne casse-t-elle pas
   l'ouverture de l'ecran, l'infobulle (tooltip) d'un element, ou le second clic rapide sur un autre menu parent ?
3. Le menu remplace dans _showFlyout est detruit sans etre cache : l'ecouteur hide est-il appele pendant destroy() en
   ExtJS 4.2, et le test `me._flyoutMenu === menu` evite-t-il d'effacer la reference du nouveau menu ?
4. Autres menus ou fenetres crees a chaque ouverture d'ecran ou a chaque vente et jamais detruits (Header.js,
   correctifs-affichage.js, VenteCtr.js) : signale-les comme suspects, avec la preuve dans le code.
5. Les tests src/test/e2e/vente/test-menu-volant-detruit-1412.js et test-memoire-scans-vente-1412.js : mesurent-ils
   vraiment ce qu'ils annoncent, et retirent-ils leurs donnees ?

Pour chaque point : confirme / suspect / faux positif, avec la gravite et la preuve.
