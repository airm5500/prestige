# Contre-verification du lot 14 (lecture seule)

Relis la difference `git diff a32a8309f..HEAD` (branche prepa-lot14). Ne modifie rien, n'ouvre aucun fichier de
configuration du serveur, n'affiche aucun mot de passe ni cle. Reponds en francais.

Quatre changements :
1. dette de -1 F : arrondi du reste a payer d'une vente differee (SalesServiceImpl et test DetteDiffereArrondiTest) ;
2. liste chiffree des produits d'une vente a un depot (DepotVenteList.js, DepotListCtr.js) ;
3. assurance ou carnet retire puis remis a un client : ClientServiceImpl (lienExistant, lienARemplir, enregistrerLien,
   createComptClientTierspayant, updateComptClientTierspayant, liensExistants) ; la base a une contrainte unique
   compte client + organisme ; un lien retire reste en base avec str_STATUT = 'delete' ; vrai message a la cloture
   (SalesServiceImpl.createPreenregistrementCompteClientTierspayant) ;
4. ticket certifie FNE des ventes au comptant, inactif par defaut (KEY_RNE_TICKET = 0), relie au mode Test /
   Production du menu « Parametres FNE » : ComptesFneService.pourTicket, RneVenteService, RneRecu, SuiviRne.js, V9.0.7.

Cherche surtout : regression sur la vente (creation, cloture, differe, assurance, carnet) ; montant ou dette faux ;
consommation cumulee d'un client perdue ou reprise d'un autre client ; priorites ou RO faux apres reprise d'un lien ;
certification sur le mauvais compte, double certification, avoir sur le mauvais compte, cle gardee ou journalisee,
exception qui bloquerait une vente ; ancienne ligne t_rne_vente sans mode ; bascule du mode pendant un envoi ;
migration rejouee ; injection HTML dans la page imprimee ; tests qui passeraient sans rien prouver.

Pour chaque point : gravite, fichier:ligne, scenario concret, introduit ou preexistant, certitude. Pas de point de style.
Termine par la liste de ce que tu as verifie sans rien trouver.
