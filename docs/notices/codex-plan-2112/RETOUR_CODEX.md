# Contre-vérification du plan du 21/12

Branche `PRES-/plan-2112`, commit `b2596a8d0`, base `4ed97a21f`.

**Avis : corriger les deux anomalies majeures avant mise en production**, particulièrement le contrôle des droits d'impression et la perte possible de membres des équipes RH.

Analyse statique du patch et du code voisin, en lecture seule. Aucun fichier modifié, aucun test exécuté.

## 1. Anomalies fonctionnelles

| Gravité | Fichier et ligne | Scénario concret | Origine | Diagnostic |
|---|---|---|---|---|
| 🔴 Critique | `SalesStatsRessource.java:225-242`, `SalesStatsServiceImpl.java:887-915` | Un vendeur connecté, limité à ses propres ventes, peut obtenir le PDF d'une vente étrangère à son périmètre s'il en connaît l'identifiant. Le PDF contient le client, les médicaments, les quantités et les montants. Les restrictions des listes existantes ne sont pas reprises. | Introduit | Confirmé |
| 🟠 Majeure | `RhRessource.java:144-145`, `RhManager.js:392-396,451-458`, `RhServiceImpl.java:847` | Un employé actif dont le compte est désactivé appartient à une équipe. Le responsable modifie simplement le nom de cette équipe. L'employé absent du magasin de données disparaît de la liste envoyée au serveur, qui remplace les appartenances. Sa réactivation ne restaure pas son équipe. | Introduit | Confirmé |
| 🟠 Majeure | `SalesStatsServiceImpl.java:888` | Un devis possédant des lignes peut être imprimé comme une vente en attente. Le contrôle exclut uniquement `is_Closed`, alors que les statuts admissibles existent déjà dans `STATUTS_VENTE_ATTENTE`, lignes 144-145. | Introduit | Confirmé |
| 🟠 Majeure | `RhRessource.java:144`, `RhManager.js:679-680,1004,1719` | La désactivation du compte retire également l'employé du calendrier des absences et de certains sélecteurs RH, notamment celui des badges, même si son contrat et son badge restent actifs. | Introduit | Confirmé |
| 🟡 Moyenne | `MessageInterneService.java:308-312,337-342,362-366` | B est désactivé puis son groupe est renommé. L'enregistrement remplace les membres par les seuls comptes actifs. B ne revient plus dans le groupe après réactivation. | Préexistant pour la réécriture, rendu moins visible par le changement | Confirmé |
| 🟡 Moyenne | `FileFormaManager.java:765-772` | Un BL Tedis de 10 colonnes produit un fichier de vérification de 9 colonnes, voire 8 si la désignation est vide. L'indicateur final est perdu. Un fichier peut donc contenir des lignes de longueurs différentes. | Introduit pour la longueur variable, indicateur déjà ignoré | Confirmé |
| 🟡 Moyenne | `DepotListCtr.js:60-61,79-87`, `DepotVenteList.js:213-225` | Si l'utilisateur déplace la colonne d'impression au rang 9 ou 10, le gestionnaire générique pourrait également déclencher Modifier ou Supprimer. Les actions dépendent du rang visuel. | Fragilité préexistante étendue au nouveau bouton | Suspecté |
| 🟡 Moyenne | `MessageInterneService.java:161-163,243` | Avec plus de 500 conversations, un ancien message non lu peut être absent de la liste tandis que la pastille le comptabilise toujours. Le nouveau `HAVING` ne supprime pas cette limite. | Préexistant | Confirmé |
| 🟡 Moyenne | `VenteCtr.js:11983-11999` | L'utilisateur choisit un second mode puis le retire avant la fin du chargement de son image. L'ancien `onload` peut réinstaller le logo après le retour au bouton générique. | Préexistant | Confirmé dans le code, manifestation dépendante du délai |
| 🟢 Faible | `BonControleVentePdf.java:94-109` | La case et la quantité retenue sont dessinées pour être complétées sur papier. Elles ne sont pas des champs PDF interactifs. | Introduit | Confirmé, à apprécier selon le besoin |

## 2. Faiblesses des tests

| Gravité | Fichier et ligne | Faux succès ou effet de bord | Origine | Diagnostic |
|---|---|---|---|---|
| 🟠 Majeure | `test-utilisateurs-desactives-2112.js:13-18,27-35,73-75`, `RhServiceImpl.java:147-173` | L'ouverture de RH synchronise tous les utilisateurs actifs sans employé. Le nettoyage retire uniquement les données d'essai ciblées. Des employés réels créés pendant le test peuvent rester en base sans faire échouer le bilan. | Introduit dans le test | Confirmé |
| 🟠 Majeure | `test-bon-controle-2112.js:85-89` | Les refus testés concernent une vente clôturée et un identifiant inconnu. Une route laissant passer toutes les ventes des autres vendeurs réussit quand même. Aucun contrôle des devis, des droits ou des emplacements. | Introduit | Confirmé |
| 🟡 Moyenne | `test-bon-controle-2112.js:77` | La dernière page est systématiquement exemptée du contrôle des en-têtes. Sur un PDF d'une seule page, la vérification réussit même si les deux colonnes sont absentes. Le dessin de la case n'est jamais vérifié. | Introduit | Confirmé |
| 🟡 Moyenne | `test-bon-controle-2112.js:83-84` | Le test lit les intitulés des colonnes 9 et 10, mais ne vérifie que Supprimer et le nombre de colonnes. Modifier peut être absent ou déplacé sans échec. | Introduit | Confirmé |
| 🟡 Moyenne | `test-pagination-bons-2112.js:13-20` | Une pagination correcte suffit même si une partie des bons disparaît, si les montants changent ou si le pied de page recouvre le tableau. Aucune comparaison des lignes avec la base. | Introduit | Confirmé |
| 🟡 Moyenne | `test-utilisateurs-desactives-2112.js:60-70` | Le test rend le message lu directement en SQL. Il ne démontre ni la lecture effective par l'écran ni la disparition de la pastille. Il ne vérifie pas non plus le PDF RH annoncé dans son commentaire. | Introduit | Confirmé |
| 🟡 Moyenne | `test-annulation-datee-1612.js:141-155` | L'interception accepte toutes les routes de ticket et compare seulement le dernier segment de l'URL. Un ticket envoyé au mauvais service, par exemple VO au lieu de VNO, peut réussir. | Introduit | Confirmé |
| 🟢 Faible | `test-icone-second-mode-2012.js:71,115-117` | Le test mesure la hauteur du conteneur de l'icône. Une image contenant de grandes marges transparentes peut toujours paraître petite et réussir. Les états survol et désactivé ne sont pas vérifiés. | Introduit | Confirmé |
| 🟢 Faible | `TedisDesignationCoherenceTest.java:20-35` | Les 5 000 essais vérifient essentiellement l'extraction de la désignation et les colonnes du parseur CSV. Ils ne passent pas par la création de commande, les lots ou le fichier de vérification. | Introduit | Confirmé |

## 3. Points expressément vérifiés

- **Pagination `PageSurTotal.java:36-58`** — Le calcul `getPageNumber() - 1` correspond au fonctionnement attendu de cette API. Le pied est placé à 12 points avec une marge basse portée à 34 points. Aucune erreur manifeste de dernière page ou de superposition verticale dans le code. Confirmation visuelle encore nécessaire.
- **Messagerie `MessageInterneService.java:156-163`** — Le `GROUP BY` reprend les expressions non agrégées. Le `HAVING` conserve les utilisateurs désactivés ayant des messages non lus. Aucun défaut SQL certain relevé. La compatibilité des collations reste à vérifier sur la base cible. Un utilisateur absent de `t_user` reste visible dans les conversations via `IFNULL`, tandis qu'il disparaît des membres affichés des groupes.
- **Borne `BornePointageRessource.java:79-89`** — Elle appelle directement le service sans appliquer le nouveau filtre RH. Aucune régression directe identifiée. Le terminal disposant uniquement du droit de pointage conserve également la liste non filtrée.
- **Ventes en attente `PendingCtr.js:63-68`, `Pending.js:226-251`** — Les anciennes actions utilisent des événements nommés distincts. Le nouveau bouton ne les déclenche pas directement. Aucun conflit identifié.
- **Vente dépôt** — Dans l'ordre initial, Modifier et Supprimer restent aux rangs 9 et 10. L'impression est ajoutée après eux.
- **Annulation datée `VenteFinisCtr.js:729-733`** — L'appel reprend le mécanisme de l'annulation habituelle avec la référence retournée par le serveur. Aucune double impression évidente.
- **Icône `vente-theme.css:543-559`** — Les nouvelles règles nécessitent les deux classes CSS. Le retrait du second mode enlève bien la classe supplémentaire. Aucun autre bouton manifestement affecté.
- **Tedis** — Le format à 8 colonnes reste accepté. La neuvième colonne est désormais exploitée comme désignation. La signification métier de la dixième colonne `0/1` reste indéterminée. Le patch ne permet pas d'affirmer qu'elle peut être ignorée sans conséquence.

## 4. Priorités de correction

1. Appliquer au PDF les droits et les restrictions de visibilité des ventes, avec une liste explicite des statuts autorisés.
2. Limiter le filtrage des comptes désactivés à l'écran Employés et à son PDF, en préservant les autres usages RH.
3. Préserver les appartenances invisibles lors de la modification des équipes et groupes.
4. Clarifier le contrat des 10 colonnes Tedis et conserver un format de vérification homogène.
5. Renforcer les tests de sécurité, de nettoyage, de pagination et d'impression.

**Limite de cette contre-vérification** — Les constats confirmés reposent sur les chemins de code examinés. Les comportements dépendant du navigateur, du moteur SQL, du rendu PDF ou de l'imprimante restent à valider en exécution. Le fichier de test Tedis supplémentaire présent hors du patch a également été consulté.