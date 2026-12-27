# Relecture en lecture seule : suite du plan du 27/12

Branche `PRES-/suite-plan-2712`. Relire `git diff 0edc87e15..HEAD -- src` (application Prestige : Java EE, JAX-RS, EJB, ExtJS 4.2,
MariaDB, Flyway). Ne rien modifier. Chercher des défauts réels, pas des préférences de style.

Contenu :
1. Articles désactivés : filtre de stock, PDF, Excel (`ProduitServiceImpl.filtreStock`, `ProduitRessource`, `ProduitDesactives*.js`).
2. Droit P_NOTIFICATION_TACHES pour les toasts de tâches seulement ; les messages entre collègues ne changent pas (V9.1.3).
3. Contrôle des réimpressions (`DuplicatasService`, `DuplicatasRessource`, V9.1.4) : justesse des comptes, droits, emplacement, lenteur.
4. Ticket Z : numéros du titulaire (`NumerosTitulaireService`), envoi à plusieurs numéros, aperçu PDF.
5. Mobile money : 4 derniers caractères (`CodeTransactionMobile`, `SalesServiceImpl`, `VenteCtr.js`, `VenteVNO.js`, V9.1.5). Paramètre à 0
   par défaut : AUCUN changement de comportement attendu. À 1 : obligatoire à l'écran dès qu'une part mobile existe. L'application mobile et
   la clôture automatique ne doivent jamais être bloquées. Vérifier tous les chemins de clôture, d'annulation et de modification du règlement.
6. Constats de livraison (`ConstatLivraisonService`, `LivreNonFactureRessource`, `ConstatsLivraison.js`, V9.1.6) : trace seule, ni stock ni
   montant ; droits de lecture et d'écriture, double envoi, modification simultanée, annulation, injection HTML dans les grilles.
7. Bulle d'accès rapide et bouton « Nouvelle vente » (`AccesRapidesRessource`, `acces-rapides.js`, `Header.js`) : droits, vente en cours
   protégée, douchette et curseur non perturbés, fuite d'écouteurs, conflit d'identifiants ExtJS avec la fenêtre de mouvement de caisse.
8. Deux nouveaux états PDF (`rp_facture_vente_2`, `rp_liste_avoirs_2`), pas encore branchés.

Pour chaque point : fichier:ligne, scénario concret (données, gestes), résultat faux obtenu, gravité (bloquant, important, mineur), nouveau
ou préexistant. Écrire en français. Finir par la liste de ce qui a été vérifié sans défaut.
