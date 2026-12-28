# Contre-verification en lecture seule, suite : corrections des nouveaux PDF et dernieres corrections de la suite
Depot : ce worktree. Ne modifie rien. Commits a relire : 0a6604428 (dernieres corrections des ecrans), e6b3c72af, 01465d44b, 29023bf07 et suivants.
1. Les points 2, 3, 4, 5, 7, 8, 9, 10, 11 de RETOUR_CODEX_4.md sont-ils bien corriges, sans nouveau defaut ?
   Points gardes volontairement : 1 (l'ancien resultat final montrait deja le stock machine a tous), 6 (remise de l'en-tete : brut - remise = net), 12 (avertissement imprime).
2. EditionsService.articles et .inventaire : comparer mot a mot avec les anciennes requetes (JSP sm_user/famille/ws_generate_pdf.jsp,
   stockmanagement/inventaire/ws_generate_pdf.jsp et _filtre.jsp, jrxml de D:/CONF/LABOREX/REPORTS) : lignes perdues ou ajoutees ?
3. Commit 0a6604428 : defaut introduit ?
4. Tests suite2712/*.js, commande/test-tva-saisie-commande-2712.js : test qui passerait meme avec le defaut, nettoyage qui toucherait d'autres donnees ?
N'ouvre jamais D:/CONF/LABOREX/CONF. Reponds en francais : liste numerotee, gravite, fichier:ligne, scenario concret. Pas de compliments.
