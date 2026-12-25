### Gravité élevée

**1. Confirmation de retrait transférable à un autre grossiste** — `FichiersExport.js:66-70, 133-136, 163, 238-244`

- **Scénario** — Cliquer une fois sur « Revenir au fichier habituel » pour A, sélectionner B qui possède également un réglage, puis cliquer dans les cinq secondes. La confirmation reste armée et le réglage de B est retiré dès ce clic.
- **Test** — Configurer A et B, reproduire cette séquence avec Playwright et vérifier qu’aucun POST `/retirer` ne part pour B avant deux clics propres à B.

**2. Injection HTML persistante dans la liste des grossistes** — `FichiersExport.js:45-47`

- **Scénario** — Un grossiste possède un libellé contenant du HTML. La liste déroulante utilise le rendu ExtJS par défaut, qui insère directement `libelle` dans le DOM. Un gestionnaire d’événement malveillant peut donc s’exécuter à l’ouverture de la liste.
- **Test** — Fournir un libellé contenant `<img src=x onerror="window.testXss=1">`, ouvrir la liste et vérifier que le libellé apparaît littéralement et que `window.testXss` reste indéfini.

**3. Le nettoyage du test peut supprimer le réglage créé par un autre poste** — `test-fichiers-export-2412.js:25,164`

- **Scénario** — Pendant le test, un autre poste crée un réglage pour le grossiste sélectionné. Le `finally` supprime toutes les lignes EXPORT créées depuis `TMAX`, y compris celles étrangères au test, même après un échec du parcours.
- **Test** — Créer une ligne concurrente après le calcul de `TMAX`, provoquer un échec du parcours, puis vérifier que cette ligne subsiste après le nettoyage.

### Gravité moyenne

**4. Une ancienne réponse de chargement peut écraser des modifications récentes** — `FichiersExport.js:135,142-166`

- **Scénario** — Sélectionner A, puis B, puis A. Retarder la première réponse GET de A. Lorsque la seconde arrive, modifier les colonnes. La première réponse tardive est acceptée puisque seul l’identifiant du grossiste est contrôlé. Elle remplace les modifications locales et la version chargée.
- **Test** — Intercepter les trois GET avec Playwright, restituer la première réponse de A en dernier et vérifier que les colonnes modifiées et la dernière version restent intactes.

**5. Un aperçu différé peut valider à tort un réglage non modifié** — `FichiersExport.js:105,133-138,166,203-215,229-231`

- **Scénario** — Modifier A puis sélectionner B avant les 300 ms de temporisation. Si B est chargé rapidement, son premier aperçu hérite de `me.change = true`. Il peut activer « Enregistrer » et annoncer une modification inexistante. L’aperçu différé suivant ne désactive pas le bouton.
- **Test** — Modifier A, sélectionner immédiatement B, faire répondre le GET et le premier aperçu de B avant 300 ms, puis attendre la stabilisation. Vérifier que « Enregistrer » reste désactivé et que B est annoncé comme inchangé.

**6. Génération du fichier avant vérification de la session** — `CommandeRessource.java:546-550`

- **Scénario** — Une requête sans session visant une commande configurée déclenche les lectures SQL et la génération complète du CSV ou du classeur Excel avant de recevoir le refus HTTP 401. Des requêtes répétées peuvent ainsi consommer les ressources du serveur sans authentification.
- **Test** — Appeler la route sans session avec une commande configurée en Excel et instrumenter le service. Vérifier que le refus intervient avant toute génération du fichier.

**7. Perte silencieuse de caractères en Windows-1252** — `ModeleExport.java:265-269`

- **Scénario** — Une désignation ou un texte fixe contient un caractère absent de Windows-1252, par exemple `Ω`. `OutputStreamWriter` le remplace silencieusement par `?`. Le réglage est accepté et le fichier transmis contient une donnée altérée.
- **Test** — Exporter `PRODUIT Ω` en Windows-1252 et vérifier que l’incompatibilité est signalée explicitement au lieu de produire `PRODUIT ?`.