# Contre-vérification Codex n° 3 : trace de diagnostic du point 4 (10/12/2026)

Lecture seule. Ne modifie aucun fichier, ne te connecte à aucune base, ne lance ni Payara ni test d'écran. Réponds en
français ; ta réponse finale est enregistrée dans `RETOUR_CODEX_3.md` de ce dossier.

À relire : le commit ea5618a71 (`git show ea5618a71`). Il ajoute `TraceSansTiersPayant.java`, un point d'entrée
`POST v1/vente/trace-sans-tp` dans `SalesRessource`, et dans `VenteCtr.js` un écouteur `Ext.Ajax requestcomplete`
ainsi que `tracerSansTiersPayant`, appelé juste avant le message « Veuillez ajouter un tiers-payant à la vente ».
Tests : `TraceSansTiersPayantTest`, e2e `vente/test-trace-sans-tp-1012.js`.

Exigence : aucun changement de comportement ni de lenteur, et aucune donnée nominative dans le journal (client,
matricule, organisme, contenu de la vente). À vérifier :
- injection dans le journal ;
- accès sans session ;
- inondation du journal ;
- effet de l'écouteur Ajax global sur les autres écrans ;
- exception pouvant empêcher le message ;
- fuite mémoire ou écouteur enregistré plusieurs fois (init du contrôleur appelé plusieurs fois ?).

Pour chaque point : fichier et ligne, introduit ou préexistant, gravité, et scénario précis d'un test qui le
prouverait.
