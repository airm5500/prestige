Deuxieme relecture, EN LECTURE SEULE (aucune ecriture, aucune base, aucun test lance), de la fonctionnalite « livre non facture ».
Lis d'abord CONSIGNES_CODEX.md et RETOUR_CODEX.md de ce dossier : ta premiere relecture. Puis `git diff origin/integration/recette-2026-10-29...HEAD`.
1. Pour chacun de tes points C1 a C4, E1 a E10, P1 a P3 : corrige, partiel ou non corrige, avec fichier:ligne.
   Ecartes par nous : E10 et P2 (ancienne JSP plus appelee depuis le 12/11, editprice.js passe par l'API), E8 et P3 (defauts d'avant, a signaler seulement).
2. Defauts NOUVEAUX introduits par les corrections : LivreNonFactureService (lire, corrigerValeur, corrigerLigne, rendreValeur, annulerFacture, reprendre, refusRetour, refusAnnulationBl), PilotageSql.achatsLignesParMois, RetourEtats, RetourFournisseurServiceImpl, MvtProduitServiceImpl, OrderServiceImpl.deleteBonLivraison, CommandeServiceImpl, ecrans LivreNonFacture.js et bonlivraison/action/add.js, migration V9.0.8.
   Cherche surtout : montant faux, stock negatif, interblocage, ecran bloque, regression d'une operation qui n'utilise PAS le livre non facture.
Decision de l'utilisateur : la facture compte au mois de la facture.
Reponds en francais : tableau des anciens points, puis nouveaux defauts classes par gravite avec scenario concret et fichier:ligne, puis avis sur la fusion.
