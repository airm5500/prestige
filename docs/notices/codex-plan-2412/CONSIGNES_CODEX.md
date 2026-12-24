# Relecture en lecture seule : plan du 24/12, points 5, 3, 6, 2, 7 et 4
Lecture seule : ne modifie rien, ne lance ni construction, ni test, ni serveur, n'ouvre jamais un fichier dicisms.properties ni D:\CONF.
Changement à relire : `git diff lot12` dans ce dépôt (branche PRES-/plan-2412, travail non validé compris).

Points :
5. EtatControleManager.js : colonnes d'action sans en-tête, itemId et infobulles gardés.
3. FamilleManager.js : pastilles RAY et RES toujours affichées ; HistoriqueFiche.js/.java, TracesFicheService, FicheArticleRessource : filtre par action à choix multiple, appliqué avant la limite MAXI, identique à l'écran, au PDF, à l'Excel et au CSV ; filtre vide = tout ; « Modification en lot » se déduit de la description.
6. Header.js : « Aide » sans alert() natif.
2. ListeReserveGrid.js : base « valeurs fixes » (mini, maxi), exclusive des autres bases, sans écraser une saisie à la main.
7. SupportServiceImpl : SUPPORT_EMAIL vide → destinataire = clé email de dicisms.properties, pour les demandes seulement ; SUPPORT_EMAIL garde la priorité ; AUCUN coupe l'envoi ; notifyAutoTicket ne doit pas se mettre à envoyer.
4. Écrans grossiste : JSP remplacées par REST (villes, types de règlement, suppression, PDF) ; mêmes lignes, mêmes colonnes écrites, mêmes messages que les JSP (gardées en place).

Cherche les vrais défauts : régression, droits, injection, fuite d'une valeur secrète, écart entre ancien et nouveau, fuite de connexion ou de fichier, cas limites, tests qui ne prouvent pas ce qu'ils annoncent ou qui laissent des données.
Pour chaque point : fichier:ligne, scénario concret, gravité, introduit ou préexistant. Pas de remarque de style. Réponds en français.
