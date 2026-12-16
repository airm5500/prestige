# Quatrième relecture des codes contradictoires Laborex — 16 décembre

**Avis défavorable à la fusion en l’état.** Le BL 5 est corrigé. En revanche, en import simple CIP-QTE, deux lignes sans code ont ajouté **16 unités à une fiche**. Le défaut existait déjà, mais le correctif modifie la sélection et élargit les fiches admissibles. Je recommande de fermer ce second chemin avant fusion.

Comparaison de `fd06e8920` à `43d453d0b`. Le HEAD `bb522a862` ajoute uniquement les consignes. Les références ci-dessous correspondent au code de `43d453d0b`.

## 1. CIP-QTE et variante avec prix — gravité élevée, bloquant

**Preuve sur domain8.** Depuis Commandes, cliquer sur Importer une commande, sélectionner MODEL CIP-QTE et le grossiste DPCI, puis importer le CSV suivant. La deuxième ligne commence par trois espaces, la troisième par le séparateur.

```csv
CIP;QTE
   ;9
;7
```

Attendu, zéro détail de commande. Observé sur la commande renvoyée par l’écran, `COUNT(*) = 1` et `SUM(int_NUMBER) = 16` dans `t_order_detail`. Le contrôle fonctionnel échoue. Aucune erreur JavaScript et remise en état réussie, soit 2/3 contrôles. Essai supplémentaire par clics Playwright dans une copie ciblée du parcours simple du 01/12.

- `FileFormaManager.java:461–475,493–507,783–792` teste la quantité pour sauter l’en-tête puis transmet la première colonne sans vérifier le code. La variante à cinq colonnes emprunte la même méthode. Elle a été vérifiée par lecture uniquement.
- **Préexistant** dans `LignesCommandeImport.java:569–585,634–642`, le recours à la fiche seule ajoute un joker au code débarrassé des espaces. Une chaîne vide donne `LIKE '%'` sur CIP ou EAN, avec une seule réponse sans tri. Les lignes 589–621 créent puis cumulent le détail.
- **Effet introduit** aux lignes 499–508 et 575–583. Avant, le premier lien actif pouvait déjà être choisi arbitrairement. Désormais le refus du lien déclenche systématiquement la seconde recherche pour une chaîne vide. Celle-ci ne filtre ni le statut, ni le déconditionnement, ni l’existence d’un lien grossiste. Une fiche inactive ou déconditionnée devient donc admissible même en présence de liens actifs. Le test établit l’ajout injustifié. Il ne démontre ni le statut de la fiche choisie ni un changement de son identité entre les deux WAR.

**Correction recommandée.** Traiter le code nul ou blanc dès l’entrée de `createTOrderDetailViaCsv`, tracer la ligne inconnue et retourner 0 avant tout appel à `trim()` ou toute recherche. Garder le recours à la fiche seule pour un vrai code. Ajouter le CSV ci-dessus et son équivalent à cinq colonnes aux tests, avec vérification des lignes hors commande et d’un code valide adjacent.

## 2. Laborex et choix dans la réconciliation — blocage précédent levé

`test-codes-contradictoires-1612.js:289–297` passe sur domain8. Avec trois espaces en D, deux codes d’essai distincts en M et N et neuf unités, le BL 5 donne zéro détail et une seule ligne inconnue, sans objet `aVerifier`. Le résultat antérieur de 34/35 est celui communiqué dans les consignes.

`FileFormaManager.java:795–802` transmet D. Dans `LignesCommandeImport.java:367–401,499–529`, le refus du lien revient directement à l’appelant sans recherche complète. Sans fiche principale, la comparaison des autres codes ne démarre pas. `TraceImportGrossiste.java:30–33,133–149` exclut une clé vide de la recherche validée et écrit SQL NULL pour le code normalisé vide. Un champ D vide suit le même chemin par lecture. Un véritable null Java rencontre encore le `trim()` de la ligne 375 dans le bloc intercepté.

`CommandeServiceImpl.java:2011–2058` verrouille la commande et la trace. Le nouveau refus des valeurs SQL NULL précède la validation des candidats, la mise à jour de la correspondance et le cumul. La transaction est annulée. Vérification statique, sans fabriquer de trace en base. Ce contrôle ne traite pas une chaîne vide stockée telle quelle et ne crée pas une correspondance manquante. Le producteur normal écrit NULL pour une clé vide. La réserve sur les anciens JSON sans `traceId` est levée sur la base de l’absence de livraison et de dossiers antérieurs indiquée dans les consignes.

**35/35 contrôles réussis** au scénario du 16/12. Le premier choix donne 203 unités et 64 981 F, le rejeu est refusé sans changement. Le second donne 210 unités et 67 151 F. Le BL suivant reprend le choix, le rejet permet une nouvelle décision, l’analyse en masse compte une ligne à traiter sur deux. Les boutons restent accessibles aux trois résolutions testées, dont 1280 × 600.

## 3. Reconnaissance et autres modèles

`LignesCommandeImport.java:519–539,650–662` passe déjà le code rogné à la recherche depuis `estReconnu`. Un null renvoie faux, un blanc ne trouve ni lien ni correspondance validée. Pour les codes non vides déjà rognés, le motif et le tri restent identiques. `DecoupageBl.java:359–362` refuse le code absent en masse.

`FileFormaManager.java:339–342,434,646–655` utilise le parcours ordinaire pour Copharmed, DPCI et Tedis. Aucun recours à la fiche seule dans ce parcours. Pour Copharmed, un principal blanc devenu non reconnu peut laisser passer un code alternatif si la colonne F en fournit un jugé sûr par `LignesCommandeImport.java:217–245` (correspondance validée ou fiche unique). Ce choix dépend d’un code fourni. Copharmed et Tedis ont été examinés par lecture, sans essai écran distinct.

## 4. Codes inconnus — trois écarts préexistants, gravité métier élevée

`test-analyse-codes-inconnus-0112.js` donne **14/17**. Les 800 codes comprennent 267 inconnus. L’analyse concorde code par code en 1 682 ms. Les 30 BL de 600 lignes sont créés en 8 665 ms. Les imports simples DPCI et CIP-QTE prennent respectivement 2 617 et 2 192 ms. Les trois échecs portent sur la sélection du produit ou de son prix.

| Contrôle | Résultat observé |
| --- | --- |
| Masse, lignes 231–246 | 400 prix comparés, dont 204 repris du lien. Pour le préfixe 999, 3 000 au lieu de 3 815 avec une fiche différente. |
| DPCI, lignes 296–302 | 300 traces, 41 écarts, dont le préfixe 3578. |
| CIP-QTE, lignes 303–309 | 300 traces, écarts notamment sur 2483 et 3990. |

Le témoin SQL aux lignes 106–116 utilise `LIMIT 1` sans ordre. `LignesCommandeImport.java:487–496` trie les liens par identifiant. Plusieurs réponses possibles suffisent à expliquer une divergence, sans établir quelle fiche était attendue par le métier. Ces requêtes sont inchangées dans le diff. Les trois échecs sur l’intégration seule sont signalés par les consignes, sans redéploiement comparatif de ma part. Ils justifient un suivi séparé. Le test supplémentaire du point 1 établit indépendamment un ajout sans aucun code.

## 5. Exécution et remise en état

JDK 11.0.9.101, Maven hors ligne avec les sept filtres prescrits, **79 tests réussis dans 21 suites**, zéro échec, erreur ou test ignoré. Compilation dans une copie sur D pour isoler les reformatages. Aucun fichier source du dépôt à restaurer.

Classe déployée vérifiée. Les deux scénarios et la variante ont utilisé le verrou prescrit pour domain8, port 15090, base providence, sans redéploiement. Copies temporaires des harnais sans lecture nominative. La vérification de validation porte sur VALIDEE, HUMAIN et la fiche, sans vérifier l’identité du validateur. Les commandes d’essai du 01/12 sont isolées par date et référence générée ou identifiant retourné par l’écran. Les trois contrôles de remise en état ont réussi.

**Nettoyage local incomplet.** Le contrôle automatique a refusé la suppression du seul répertoire temporaire de cette revue, `D:/projet/p3/tmp-codex-1612/revue4`, pour blocage par politique. Il contient notamment la copie de compilation, les journaux et les captures. Le rapport est le seul ajout de la revue dans le dépôt.
