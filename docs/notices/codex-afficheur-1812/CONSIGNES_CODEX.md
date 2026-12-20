# Contre-vérification : journal de l'afficheur client limité

Lecture seule. Branche PRES-/afficheur-journal-limite-1812, diff avec 0422f57cd : `src/main/java/util/Afficheur.java`
et le test `src/test/java/util/AfficheurJournalCoherenceTest.java`.

Constat en production (Ferké, 18/12) : afficheur client débranché, 102 760 lignes GRAVE « This port appears to have
been shutdown or disconnected » (une par caractère, 40 par article), le server.log tournait toutes les 35 à 60 min.

Correction : une ligne GRAVE au début d'une panne, puis au plus un rappel toutes les 10 minutes avec le nombre
d'échecs tus ; une ligne INFO au retour ; une ligne à afficher s'arrête au premier caractère en échec.

À vérifier :
1. Aucune régression d'affichage : afficheur branché, mêmes caractères envoyés dans le même ordre qu'avant (padding,
   « begin »), même ouverture / fermeture du port ; comportement quand aucun port n'est configuré (portNum vide,
   port null) ; appelants (SalesServiceImpl, GenerateTicketServiceImpl, UserServiceImpl, Preenregistrement).
2. Une panne n'est jamais tue entièrement (première ligne toujours écrite, retour toujours signalé, nouvelle panne
   signalée tout de suite) ; sûreté en accès concurrent (singleton partagé entre requêtes).
3. Le test est-il assez fort (cas qui passerait à tort) ?
4. Toute autre régression (performance, exception qui remonterait aux appelants).

Réponds par point : confirmé / suspecté / faux positif, avec la ligne citée.
