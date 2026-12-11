# Consignes Codex 6 : cloche de l'en-tête, mêmes notifications sur tous les postes

Question de l'utilisateur : la cloche peut-elle afficher des notifications sur certains postes et pas sur d'autres ?
Défauts prouvés par `src/test/e2e/retours/test-cloche-postes-1112.js` (ancien code 4/7, nouveau 7/7) :
1. poste lent : le premier passage de la cloche arrivait avant le menu de navigation et oubliait les catégories
   facultatives (campagnes...) jusqu'au passage suivant (60 s) -> `apresMenu` dans `PrestigeNotif.loadAll` ;
2. période des avoirs du panneau prise à la date du poste, figée au chargement de la page -> période du serveur
   renvoyée par `v1/notifications-centre/compteurs` (`periodeAvoirs`), adresse évaluée à chaque demande.

Fichiers : `src/main/webapp/general/app/view/Header.js` (PrestigeNotif, prestigeAvoirPeriode, catégorie avoirs),
`src/main/java/rest/NotificationsCentreRessource.java`, `rest/service/impl/NotificationsCentreServiceImpl.java`.
Diff : `git diff 8e04e6129 -- src/main src/test`.

En lecture seule, vérifier : régressions (ouverture du panneau avant tout compteur, menu en échec, fenêtre « Choisir
les notifications », écran des avoirs ouvert depuis la cloche, autres appelants de `p.url`), concordance chiffre /
liste, limites du test. Pour chaque point : constat, gravité, preuve (fichier:ligne). Réponse en français, en sortie.
