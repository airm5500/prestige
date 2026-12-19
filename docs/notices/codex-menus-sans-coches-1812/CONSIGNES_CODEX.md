# Contre-vérification : menus par paire « tout compris » / « … sans produits cochés »

Lecture seule : ne modifie aucun fichier. Branche PRES-/menus-hors-ca-1812-15af7b ; diff à relire :
`git diff c2c29b2a4..HEAD` (c2c29b2a4 = intégration + branches hors CA du 18/12 reprises).

## Demande (18/12)

Produits « cochés » = produits hors chiffre d'affaires du menu « produits » (t_famille.bool_ACCOUNT = 0, recopié sur
t_preenregistrement_detail.bool_ACCOUNT). Pour cinq écrans, deux menus :
- l'écran d'origine garde son nom et devient « tout compris » (les lignes cochées comptent partout) ;
- une copie « … sans produits cochés », identique, qui retire ces lignes (comportement d'avant).

Écrans : Ticket Z (ticketzrecap.js, caisse/fetch-tickez), Balance Vente/Caisse2 (BalanceSaleCash.js,
balance/balancesalecash, PDF), Tableau bord pharmacien (TableauPhama.js, tableau-board/tableau, buildVente),
Statistique sur TVA2 (TvaStat.js, v3/tvas, TvaServlet), Rapport activité (Recap.js, recap/dashboard, BalancePdfServlet
mode RECAP). Aucune ligne « dont hors CA » dans l'une ou l'autre version (ligne « VENTES HORS CHIFFRE D'AFFAIRES » du Z
retirée). Paramètre serveur `sansCoches`, par défaut true (comportement d'avant pour tout autre appelant) ; les écrans
d'origine envoient false, les copies true. Menus : V8.9.0__menus_sans_produits_coches.sql, correctifs-affichage.js.

Défauts corrigés dans la version « sans » du tableau de bord (BalanceServiceImpl.buildVente / calculerJourTableau) :
une vente entièrement hors CA n'était pas comptée mais son montant était retiré ; le hors CA des ventes carnet n'était
jamais retiré ; le montantTTC retirait deux fois le hors CA.

## À vérifier, point par point

1. Version « sans » : chaque écran, PDF et export rend exactement les mêmes chiffres qu'avant le changement (sauf le
   tableau de bord, corrigé). Cherche tout appelant de buildVenteBalance, montantsParMode, recapBalance,
   statistiqueTvaPeriodique, donneesRecapActivite, tableauBoard, fetch-tickez qui changerait de résultat.
2. Version « tout compris » : les lignes cochées comptent dans tous les montants (brut, net, TVA, HT, marge, achats,
   modes de règlement, espèces) de façon cohérente : tout = sans + cochés ; nombre de ventes identique.
3. Le paramètre circule de bout en bout : vue → contrôleur → REST/servlet → service → SQL ({ligneCa}), pour l'écran,
   le PDF, l'Excel et les routes annexes (analyse, panier, évolution du CA). Clé du cache CacheEtats incluant sansCoches.
4. Sous-classes ExtJS : xtype distinct, contrôleurs qui retrouvent bien l'écran par leur ref (isXType et héritage),
   un seul écran ouvert à la fois ; menus déclarés dans correctifs-affichage.js ; migration rejouable, droits repris.
5. Tests : MenusSansCochesCoherenceTest (unitaire, milliers de cas, graine fixe), e2e
   src/test/e2e/balance/test-menus-sans-coches-rapprochement-1812.js, test-hors-ca-rapprochement-1812.js,
   plan0512/test-ticketz-balance-especes-0512.js : peuvent-ils passer à tort (période sans cochés, PDF vide, nombre
   trouvé par hasard, comparaison d'un écran avec lui-même) ? Ont-ils échoué sur l'ancien code ?
6. Sécurité et règles du projet : aucun secret, aucune colonne nominative lue, aucun identifiant de modèle, aucune
   nouvelle JSP, aucune fenêtre surgissante.
7. Toute régression.

Réponds par point : confirmé / suspecté / faux positif, avec le fichier et la ligne cités, et la gravité.
