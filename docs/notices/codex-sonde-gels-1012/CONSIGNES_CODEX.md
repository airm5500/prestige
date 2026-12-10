# Contre-verification : sonde des gels (lecture seule)

Fichiers : `outils/diagnostic/sonde-gels.js` (source) et `outils/diagnostic/sonde-gels.user.js` (script Tampermonkey
genere : en-tete + source + pastille cliquable). Ne rien modifier.

But de la sonde : sur une caisse Firefox (Prestige, ExtJS 4.2), relever toute la journee les gels de page (> 1 s) et le
delai de chaque touche, pour trouver la cause d'un gel sans profil Firefox. La touche tapee est gardee a la demande de
l'utilisateur (localStorage du poste seulement, rien n'est envoye au reseau).

Verifier, en citant fichier et ligne :
1. Le releve contient-il tout ce qu'il faut pour attribuer un gel a sa cause : heure, duree, ecran, champ, action avant
   (touche/clic), appels serveur avant et en cours, fonctions de Prestige et mises en page (ouLeTemps), cumul parFonction ?
   Que manque-t-il d'utile (ex. defilement, focus, impression, erreurs JS, memoire) ?
2. Faux gels : page cachee (Firefox reduit, autre onglet), demarrage, veille de l'ordinateur, changement d'heure.
3. Exactitude du delai de touche (keydown -> image affichee), touches repetees, Entree, champs ExtJS.
4. Chronometrage des controleurs : enrobage correct (this, arguments, valeur de retour, exceptions, callParent/$owner,
   fonctions deja referencees par control() ou par des ecouteurs avant enrobage), risque de casser Prestige.
5. Persistance : sauvegarde 30 s et a la fermeture, quota plein, un releve par onglet, onglet duplique
   (BroadcastChannel), F5, effacer(), suppression > 14 jours, reprise de l'ancien format.
6. Telechargements : telecharger() complet, telechargerLentes() court, pastille clic / Maj+clic.
7. Cout en lenteur par touche et en continu ; fuite de memoire sur une journee (tableaux plafonnes ?).
8. Coherence entre sonde-gels.js et la partie copiee dans sonde-gels.user.js.
9. Securite : aucun envoi reseau, aucun secret, aucune donnee ailleurs que localStorage et le fichier telecharge.

Pour chaque point : constat, gravite (bloquant / a corriger / mineur), et comment le prouver par un essai.
Ecrire en francais.
