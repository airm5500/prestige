# Relecture en lecture seule : retours de la version d'essai du 28/12
Branche PRES-/retours-essai-2812. Voir `git diff 1e2c38c1e`. Ne modifie rien, ne lance ni Maven ni test d'ecran.
Demandes de l'utilisateur :
1. « Nouvelle vente » quitte l'en-tete ; bulle a gauche de l'accueil Metro (metro.js, metro.css, Header.js).
2. Reimpressions : filtre par utilisateur, PDF, Excel, nombre sur le bouton de Ventes terminees, alerte du jour au tableau de bord (DuplicatasService, DuplicatasRessource, ControleReimpressions.js, VenteFinisCtr.js, TableauBordRessource, TableauBord.js). Droit P_CONTROLE_DUPLICATAS partout.
3. Bulle d'acces rapides plus haute, grossie au survol.
4. Ruptures : fenetre SaisieRupture.js (grossiste d'abord ; continuer une liste ou en creer une ; impression par rupture), RuptureManuelleService, RuptureRessource.
5. Constats « Livre non facture » : quantite retournee par ligne, etat EN_ATTENTE / ENVOYE, filtre (ConstatLivraisonService, V9.1.8, ConstatsLivraison.js).
6. BL a TVA incoherente : bouton de l'etat de controle des achats, alertes, taches BL_TVA (ControleTvaBlService, FiltresControleAchat, EtatControlBon*, TacheInterneService, TachesInternes.js, EtatControleManager.js). Alerte, bouton et taches doivent donner les memes bons.
Cherche : regression sur l'existant (dont appels mobiles sans les nouveaux parametres), concurrence, droits, donnees d'un autre emplacement, injection HTML, perte de donnees, reponses tardives a l'ecran, ecarts entre ecran / PDF / Excel / compteurs, lenteur evidente.
Pour chaque point : gravite, fichier:ligne, scenario precis d'echec, preuve dans le code, correction proposee. Rien de stylistique. En francais.
