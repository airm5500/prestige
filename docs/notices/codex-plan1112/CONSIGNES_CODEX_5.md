# Consignes Codex 5 : bulle du tableau de bord sur l'accueil (Metro)

Demande : bulle animée (grossit et rétrécit) sur l'accueil du Metro, qui ouvre le tableau de bord auquel l'utilisateur
a droit (accueil : CA du jour ; chargé de commande : achats du jour TTC), avec une pastille du nombre d'alertes
actives. Elle ne doit pas gêner le Metro : marge gauche libre, sinon pilule dans l'en-tête, jamais sur une tuile.

Fichiers : `src/main/webapp/general/metro/metro.js` (cibleBulle, chargerBulle, placeFinale, placerBulle),
`metro/metro.css` (fin du fichier), `app/view/tableaubord/TableauBord.js` (statics.resumeBulle, NOMBRES_ALERTES,
alertesActives). Test : `src/test/e2e/retours/test-bulle-tableau-bord-1112.js`.

À relire, sans modifier le code (lecture seule) :
1. Le compte des alertes actives correspond-il exactement aux lignes non nulles de `dessinerAlertes` (mêmes clés,
   mêmes champs, mêmes alertes décochées, `ALERTES_HORS_ECRAN` du tableau commande) ?
2. `resumeBulle` crée la classe sans la rendre : effets de bord (préférences écrites, minuteries, fuite) ?
3. Placement : la bulle peut-elle recouvrir une tuile (défilement, redimensionnement, menu de navigation replié) ?
   Est-elle cachée hors accueil (module, recherche) et nettoyée par `detruire` ?
4. Droits : la cible est-elle juste (PRESTIGE_RETOUR_TB, sinon sous-menu tableaubordcommande, sinon rien) ?
5. Régressions possibles sur le Metro (clavier, focus, flèches, Échap) ?
Donner pour chaque point : constat, gravité, preuve (fichier:ligne). Écrire le retour dans
`docs/notices/codex-plan1112/RETOUR_CODEX_5.md` n'est pas possible en lecture seule : le donner en sortie.
