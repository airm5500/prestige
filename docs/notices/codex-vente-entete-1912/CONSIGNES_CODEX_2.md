# Seconde contre-vérification : écran de vente désorganisé (19/12)

Lecture seule. Ne modifie aucun fichier, n'écris dans aucune base, ne lance aucun déploiement.

Ta première relecture est dans `docs/notices/codex-vente-entete-1912/codex.log`. Corrections faites (commit 77cab5ab3) :
- **1.1** : mesure relative au bandeau (plus de maximum initialisé à 0).
- **1.2** : état propre à chaque écran, identifié par son id. La recherche de l'écran précède la pause.
- **1.3** : WARN seulement si l'écran est réparé, sinon ERROR.
- **1.4** : plus de 3 remises en page en 60 s sans période saine → ERROR « à nouveau » et pause.
- **1.5** : `isLayoutSuspended()`. Relevés interrompus (page masquée) non rapprochés. Pauses en temps réel.
- **4.1** : messages sans chiffres. Les mesures vont dans la pile.
- **Remise en page graduée** : écran, puis en-tête, puis racine (cas mesuré à 1000 px, réparé par la racine seule).

Le test (`src/test/e2e/vente/test-vente-entete-desorganisee-1912.js`, 20/20) couvre :
- chaque point ;
- la vente en dépôt (onglet, changement d'onglet) ;
- le bilan en base exact.

Non retenus :
- **1.6** : le critère inclut le titre et le statut. Aucun cas spontané : un titre qui sort du bandeau est aussi un bandeau écrasé.
- **1.8** : coût mesuré à 0,065 ms par relevé (260 composants).
- **2** : corps vide avec en-tête sain, non détecté. C'est une limite assumée.

Vérifie :
1. les corrections, avec les nouveaux défauts éventuels (en particulier la remise en page de la racine à chaque tentative : coût, effets sur les autres écrans) ;
2. que le test prouve ce qu'il dit, et que chaque nouveau cas échouait sur b1716527e ;
3. ce qui reste ouvert.

Pour chaque point : fichier et ligne, introduit ou préexistant, gravité, test qui échoue. Écris ta réponse complète en sortie.
