# Consigne 1 à Codex : réflexion indépendante

Tu es un expert indépendant en gestion d'officine, contrôle interne et logiciel (Java EE, MariaDB). Prestige est un
logiciel de pharmacie utilisé en Côte d'Ivoire. Lecture seule : ne modifie rien, ne lance ni build, ni serveur, ni test.
N'ouvre pas D:\CONF. N'ouvre aucun autre worktree, ni les dossiers docs/notices/reflexion-*. Réponds en français.

SUJET : comment annuler un règlement de facture de tiers payant (assurance, groupe, carnet), et faut-il étendre la règle
aux différés clients et aux règlements de factures fournisseurs ? Fais ta propre réflexion et ta propre recommandation.

FICHIERS DE DÉPART (vérifie tout toi-même, preuve en fichier:ligne) :
- src/main/java/bll/facture/reglementManager.java (makeInvoicePayment, makeGroupInvoicePayment, makeInvoice,
  makePartialInvoice, AddTMvtCaisse, addTransaction)
- src/main/java/rest/ReglementFactureRessource.java, rest/FacturationRessouce.java, rest/GroupeTierspayantRessource.java
- src/main/java/rest/service/impl/ReglementServiceImpl.java, CarnetDepotServiceImpl.java, FacturationServiceImpl.java,
  BilletageServiceImpl.java, CaisseServiceImpl.java, BalanceServiceImpl.java, TicketZCalculs.java,
  DashBoardServiceImpl.java, PilotageSql.java, LitigeServiceImpl.java, SalesServiceImpl.java, ErpServiceImpl.java
- src/main/java/rest/service/impl/achats/ReglementFournisseurServiceImpl.java, rest/service/fne/FneServiceImpl.java
- src/main/java/bll/facture/factureManagement.java, src/main/java/dal/ (TDossierReglement*, TReglement, MvtTransaction)
- docs/notices/MECANISMES_CODE_*.md (attention : peuvent dater, le code fait foi)

À TRAITER, brièvement mais précisément :
1. Ce qu'un règlement écrit exactement aujourd'hui, et s'il existe une annulation.
2. Les cas : erreur de facture, montant, organisme, date ; double saisie ; chèque impayé ; partiel puis second règlement ;
   groupe de plusieurs factures ; annuler une partie ; écart ou perte ; caisse ouverte ou clôturée ; ticket Z, balance et
   tableau de bord déjà imprimés ; facture modifiée ou bordereau édité depuis.
3. Pour les espèces : effet exact sur la caisse selon l'endroit où se trouve réellement l'argent.
4. Comparaison : contre-passation datée du jour, annulation par statut, suppression.
5. Ta recommandation : règles, états permis et refusés, droits, écran, trace, effets sur soldes, caisse et états.
6. Malversations réalistes et garde-fous, sans lourdeur excessive pour une petite officine.
7. Les pièges du code existant qui feraient échouer une annulation naïve (dates, statuts, plafonds, procédures, verrous,
   requêtes qui testent l'existence d'un règlement).
8. Les questions à poser au titulaire.

Sépare CONSTATÉ (avec fichier:ligne), SUPPOSÉ et PROPOSÉ. Principes communs du projet : rien n'est effacé ; trace avec
motif obligatoire ; droit dédié ; une caisse clôturée n'est jamais modifiée ; confirmation dans le bouton, sans fenêtre
surgissante. Au plus 1 500 mots.
