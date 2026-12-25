# Contre-vérification : fenêtre du détail d'une facture de groupe (23/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base, ne lance ni build, ni test, ni déploiement, n'appelle pas la FNE. N'ouvre pas `D:\CONF\LABOREX\CONF`.

À relire :
1. `src/main/webapp/general/app/view/tierspayantmanagement/groupetierspayant/action/facturegroupe.js` : recherche (paramètre `query`), paramètres du groupe envoyés à chaque chargement, pagination, rechargement après suppression.
2. `.../groupetierspayant/groupeInvoices.js`, `onAvoirGroupeClick` : le bouton de confirmation annonce le nombre, le compte, le groupe et le numéro de facture (jamais relu).
3. Les tests `src/test/e2e/fne/test-detail-groupe-2312.js` et `test-liste-groupe-delai-2312.js`.

Serveur appelé : `GroupeTierspayantRessource.invoiceDetails`, `GroupeTierspayantController.getGroupeInvoiceDetails`. La fenêtre est aussi ouverte par `EditFactureManagerSo.js`, sans groupe (connu, antérieur).

Pour chaque point : fichier et ligne, gravité, introduit ou préexistant, scénario concret, test qui échouerait. Cherche en priorité les régressions, et les contrôles de test toujours vrais. N'invente pas de point. Vingt lignes au plus.
