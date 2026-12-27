## Relecture des points 1, 3 et 5

J’ai relevé **6 défauts**, dont 3 de gravité élevée. Relecture statique en lecture seule, sans modification, exécution de tests ni ouverture de fichiers de configuration.

### 1 — Inventaire

**1. Élevée · Introduit — Écrasement concurrent des seuils de réserve**  
`InventaireRessource.java:428-434`, `ListeReserveService.java:418-421`, `RegleListeReserve.java:150-151`  
Deux utilisateurs créent une réserve simultanément. Après le contrôle initial du premier, le second crée la réserve avec une capacité de 20 et un minimum de 5. Le premier écrase ces valeurs par 1 et 1, puis reçoit une erreur 422 malgré l’écriture effectuée.  
**Test** — Synchroniser les deux opérations entre lecture et enregistrement, puis vérifier que le refus conserve 20 et 5.

**2. Élevée · Introduit — Création possible après clôture**  
`InventaireRessource.java:417-433`  
L’inventaire est ouvert lors du contrôle, puis clôturé avant l’appel à `enregistrer`. Le service d’écriture ne revérifie pas l’inventaire et crée la réserve.  
**Test** — Suspendre la création après la lecture, clôturer dans une autre transaction, reprendre et vérifier le refus 409 sans écriture.

**3. Faible · Introduit — Manquant de réserve absent de la mise en gras**  
`EcartsInventaire.java:82,231`  
Stock machine 10, compté 10, écart réserve −3. Le produit apparaît dans les manquants, mais sa ligne ne passe pas en gras, car seul l’écart rayon est examiné.  
**Test** — Générer cette section et vérifier que `lignesGras` contient l’indice du produit.

### 3 — Export CSV

**4. Élevée · Préexistant, conservé — Code grossiste désactivé exporté**  
`SuggestionImpl.java:3577-3580`, `OrderServiceImpl.java:1367-1370`  
Produit actif sans EAN valide, CIP `1234567`, seule fiche grossiste désactivée avec ancien code `7654321`. La suggestion exporte l’ancien code, tandis que la commande en cours utilise le CIP. Le tri privilégie les fiches actives sans exclure les désactivées.  
**Test** — Exporter les deux parcours avec cette fiche et comparer les codes obtenus.

**5. Moyenne · Préexistant, conservé — Export vide présenté comme réussi**  
`SuggestionImpl.java:3588-3591`, `SuggestionRessource.java:84-107`, `EnvoiPharmaMl.js:164-182`  
Une exception de lecture SQL devient une liste vide. Le téléchargement peut produire uniquement les en-têtes alors que la suggestion vient d’être marquée commandée.  
**Test** — Provoquer une exception de lecture sur une suggestion de cinq lignes et vérifier le statut HTTP, le contenu et l’état de la suggestion.

### 5 — Codes produit et import BL

**6. Moyenne · Préexistant — Injection HTML dans la fenêtre de création**  
`ReconciliationPanel.js:1388`, `FileFormaManager.java:996`  
Le libellé et le code provenant du BL sont concaténés directement au titre de la fenêtre ExtJS. Un libellé contenant du balisage est interprété comme du HTML.  
**Test** — Importer un produit inconnu nommé `<b>PRODUIT TEST</b>`, ouvrir « Créer » et vérifier que les balises sont affichées littéralement.

### Vérifié sans défaut identifié

- **Inventaire** — Calcul des écarts signés, valorisations en `long`, totaux, filtres SQL vides, contrôle serveur du droit de création et du stock machine.
- **PDF et Excel** — Regroupement, pagination par section, répétition des en-têtes, orientation A4 paysage et formats numériques.
- **CSV** — Conservation des produits sans fiche grossiste, priorité de l’EAN valide, repli sur le CIP, conservation des quantités et affichage sécurisé de l’avertissement.
- **BL** — Séparation CIP/EAN, conservation des zéros initiaux, transmission aux créations individuelle et en masse, recherche après création avec le CIP proposé.

Les tests E2E du plan couvrent les parcours nominaux et plusieurs refus, mais ne démontrent pas l’absence des six défauts ci-dessus. Les performances sur trois ans de données restent non mesurées.