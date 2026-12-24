**Deux défauts subsistent dans les corrections.**

- **Gravité élevée — Point 3 — `test-fichiers-export-2412.js:29,48`**  
  Le nettoyage supprime toute ligne contenant le marqueur `ZZE2E${T}`, sans restriction sur les identifiants. Si un autre poste reprend le réglage du test et le modifie en conservant le texte fixe, son réglage est supprimé dans le `finally`. Le marqueur ne garantit pas la propriété de la ligne.

- **Gravité moyenne — Point 7 — `ModeleExport.java:265-269`, `ExportCommandeService.java:99,171`**  
  La détection des caractères incompatibles est limitée à l’aperçu. Si une commande ultérieure contient `Ω` alors que la commande utilisée pour l’aperçu était compatible, l’export Windows-1252 produit toujours `?` sans avertissement.

**Points 1, 2, 4 et 5** — Aucun défaut introduit par les corrections identifié, y compris dans `FichiersImport.js` pour les points concernés.

Point 6 écarté conformément à ta consigne. Relecture statique du diff indexé, sans exécution des tests ni modification des fichiers.