# Cinquième relecture — 16 décembre

**Avis favorable à la fusion de `91acf43d9`.** Le blocage du BL 6 est levé. Aucune régression observée dans le périmètre testé depuis `43d453d0b`.

## CIP-QTE — défaut préexistant de gravité élevée, corrigé

Dans `LignesCommandeImport.java:573–580,642–645`, un code nul, vide ou composé d’espaces est tracé sans produit puis la méthode renvoie 0 avant toute recherche. La recherche de secours refuse aussi ce cas. Le traitement des codes renseignés reste inchangé. Les deux modèles passent par cette méthode dans `FileFormaManager.java:470,502,779–780`.

Sur domain8, sous le verrou prescrit, `test-codes-contradictoires-1612.js` a réussi **36/36** contrôles. Au BL 6 (lignes 298–310), les lignes sans code de 9 et 7 unités n’ajoutent plus les 16 unités indues. Seule la ligne valide de 2 unités de PELADOL entre en commande. On retrouve trois traces, dont deux sans produit. Même résultat par clics avec `MODEL CIP_QTE_PRIX_ACHAT` à cinq colonnes, **6/6** contrôles supplémentaires. Les deux remises en état ont réussi.

## Non-régression

Le BL 5 reste hors commande. Le choix en réconciliation, le refus du double ajout, la reprise au BL suivant et l’analyse en masse passent. Maven hors ligne sous JDK 11 a exécuté **79 tests dans 21 suites**, sans échec, erreur ni omission.

Pour éviter les lectures nominatives, la copie du test vérifie à la ligne 238 l’état VALIDEE, la source HUMAIN et la fiche choisie, sans contrôler la présence de l’identifiant du validateur. Les trois écarts du 01/12, signalés comme préexistants sur l’intégration, restent suivis séparément et n’ont pas été rejoués.

Le contrôle automatique a bloqué par politique la suppression du dossier temporaire `D:/projet/p3/tmp-codex-1612/revue5`. La copie de compilation et les journaux y restent.
