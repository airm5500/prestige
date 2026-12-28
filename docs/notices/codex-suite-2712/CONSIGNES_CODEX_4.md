# Contre-verification en lecture seule : nouveaux etats PDF (suite du plan 27/12, point 2)
Depot : ce worktree, dernier commit (git show HEAD). Ne modifie rien.
But : chaque ancien etat garde TOUTES ses donnees, ses filtres, ses tris et ses totaux ; seule la presentation change.
Nouveau code : src/main/java/rest/EditionsRessource.java, rest/service/impl/EditionsService.java, src/main/resources/reports/rp_*_2.jrxml,
SalesStatsRessource (depots/pdf), InventaireRessource.imprimerFiltre, SuggestionReserveRessource, boutons JS modifies.
Anciens : JSP ws_generate_*pdf*.jsp sous src/main/webapp/webservices, servlets Facture, Balance, Stock, BalancePdfServlet, DataReporting ;
anciens jrxml dans D:/CONF/LABOREX/REPORTS (ce dossier seulement ; n'ouvre jamais D:/CONF/LABOREX/CONF).
Cherche, etat par etat :
1. colonne, total, parametre, filtre ou tri perdu ou different ; nom de parametre JS non lu par la nouvelle adresse ;
2. jointure qui supprime ou double des lignes (JOIN au lieu de LEFT JOIN, comparer a l'ancienne requete) ;
3. erreur 500 possible (nul, type, format de date vide, valeur inattendue) ;
4. droit ou stock machine visible sans autorisation ; injection SQL ;
5. texte coupe, unite ou libelle faux ; regression d'un autre ecran qui utilise le meme bouton ou la meme adresse.
Ecarts voulus : bool_INVENTAIRE et filtres appliques a toutes les variantes d'inventaire ; stock machine visible seulement avec P_SHOW_INVENTAIRE ;
bon de livraison proforma, WORD et LaborexWorkFlow.js:1109 laisses sur l'ancien ; anciens etats conserves.
Reponds en francais : liste numerotee, gravite, fichier:ligne, scenario concret, etat concerne. Pas de compliments.
