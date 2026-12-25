# Contre-vérification n° 2 — ticket RNE (corrections du 22/12)

Tu ne modifies pas le code. Tu relis et tu rejoues. Retour dans `RETOUR_CODEX_2.md` (même dossier).

Commits à relire : `git log 37555d2fe..HEAD` (corrections des points 1, 2, 3, 4, 5 et 7 de ton premier retour, champs
obligatoires de la procédure API de la DGI : isRne, clientPhone, clientEmail).

1. Relis `RneVenteService` : verrou de ligne (INSERT IGNORE puis SELECT … FOR UPDATE qui lit le statut), part client
   des ventes assurées, refus de l'avoir sur une vente non annulée, refus de certifier une vente annulée, trace
   NON_CERTIFIE en cas d'erreur technique, vente comptant liée certifiée dans SalesRessource et VenteRessource.
2. Rejoue les tests unitaires : `mvn -o -q test -Dtest='Rne*Test'` (JDK 11).
3. Les tests d'écran (domain4, verrou) sont rejoués par Claude Code : 8/8 test-rne-defauts-codex.js (6 échecs sur
   l'ancien code), 20/20 test-rne-ticket.js, 17/17 test-rne-suivi-ergonomie.js. Relis-les et dis si une
   vérification est trop faible.
4. Cherche les régressions et les défauts restants. Pour chacun : fichier:ligne, scénario, gravité, confirmé ou suspecté.
