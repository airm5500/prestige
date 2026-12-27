## Relecture du plan du 27/12 — points 2, 6, 7 et 8

**8 anomalies relevées**, dont 4 de gravité élevée. Relecture statique du diff depuis `6debaf1c7`, des modifications non validées du périmètre et des tests E2E correspondants.

### Point 2 — Consommation du détail

Aucun défaut identifié dans le calcul des quatre mois, le passage d’année, le cumul des détails et l’échappement des désignations. Les critères SQL correspondent à ceux de `getProduitQuantity`. La consommation est chargée en une requête par page.

### Point 6 — Avoirs et tickets

**1. Élevée — Introduit — `GenerateTicketServiceImpl.java:2515-2524,3530-3537`**  
Une vente assurance avec avoir, vente comptant liée, un tiers payant et trois exemplaires configurés sort seulement deux tickets hors paiement mobile. Le ticket combiné échappe au calcul des exemplaires d’avoir.  
Test proposé — simuler cette vente et compter les impressions effectives, trois attendues.

**2. Élevée — Préexistant, correction incomplète — `SalesServiceImpl.java:2662-2670`**  
Sur une ligne ordinaire, `qte=3`, `qteServie=-1` donnent une quantité servie de −1 et un avoir de 4. Le nouveau plafonnement ne contrôle pas la borne inférieure.  
Test proposé — envoyer ces valeurs à `vente/update/item` et vérifier le refus ou une quantité servie comprise entre 0 et 3.

Vérifié sans défaut — diminution de quantité avec ancien servi supérieur, conservation de l’avoir initial à la clôture, sélection des produits remis, déclenchement de l’impression après validation et migration V9.1.1 rejouable.

### Point 7 — Ruptures à suggérer

**3. Élevée — Introduit — `TableauBordRessource.java:544-557`, `RupturesASuggerer.js:80`**  
Le droit `i_sugg_manager` masque le bouton, mais la ressource vérifie uniquement la session. Un utilisateur connecté sans ce droit peut soumettre directement des produits à suggérer.  
Test proposé — utiliser un profil sans ce menu, appeler le POST et vérifier qu’aucune suggestion n’est créée.

**4. Élevée — Introduit — `RupturesASuggererService.java:62-67`**  
Les ventes sont agrégées tous emplacements confondus, puis seul le stock est filtré par emplacement. Un produit vendu uniquement au dépôt B, à stock nul en A, apparaît dans les ruptures de A.  
Test proposé — créer deux emplacements, une vente exclusivement en B et contrôler la liste de A.

**5. Moyenne — Introduit — `RupturesASuggererService.java:35,112-113`**  
La durée des suggestions considérées comme commandées est fixée à 45 jours. Avec `KEY_PREVISION_JOURS_EN_COURS=15`, une suggestion commandée depuis 30 jours reste signalée et exclue de « Tout cocher ».  
Test proposé — comparer cet état avec celui du service de prévision utilisant le paramètre.

Vérifié sans défaut — dates vides ou inversées, sélection vide refusée, dédoublonnage des identifiants, avertissement de troncature et désélection au rechargement dans le diff non validé.

### Point 8 — Ruptures manuelles

**6. Moyenne — Introduit — `RuptureManuelleService.java:104-113,159-177`**  
Deux saisies simultanées du même produit, grossiste et jour peuvent toutes deux constater l’absence de ligne puis créer un doublon. Aucun verrou ni contrainte d’unicité ajoutée par V9.1.2.  
Test proposé — synchroniser deux POST avant insertion et vérifier une seule rupture et une seule ligne.

**7. Moyenne — Introduit — `RuptureManuelleService.java:112,168-171`**  
Après création des références `M261227-01` et `M261227-02`, supprimer la première puis saisir un troisième grossiste réutilise `M261227-02`, car le rang repose sur le nombre restant.  
Test proposé — reproduire cette séquence et contrôler l’unicité des références.

**8. Moyenne — Introduit — `Rupturepharma.js:698-706`**  
Une proposition serveur tardive écrase la quantité déjà saisie pour le même produit. L’utilisateur saisit 7, la proposition arrive avec 12, l’enregistrement retient 12.  
Test proposé — retarder la réponse de proposition, saisir 7 avant son arrivée et vérifier la quantité enregistrée.

Vérifié sans défaut — commentaire échappé dans `RuptureDTO`, auteur et date relus, retrait des ruptures PharmaML refusé, conservation du grossiste et de la date, migration V9.1.2 protégée par `IF NOT EXISTS`.

**Limites** — Aucun fichier modifié, aucun test exécuté, aucun fichier de configuration ouvert. Les performances sur trois ans et les impressions physiques restent à mesurer.