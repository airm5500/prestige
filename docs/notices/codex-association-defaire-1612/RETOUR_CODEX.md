# Contre-vérification du 16 décembre — association et « Défaire »

**Avis défavorable à la fusion de 7a67451c9.** Une commande dont toutes les lignes ont été traitées perd l’accès à « Défaire » dès la fermeture de la fenêtre. Deux fenêtres peuvent aussi faire disparaître une ligne à retraiter. Ces deux défauts suffisent à bloquer la fusion.

Comparaison avec `1ee496227`. Les numéros de ligne se rapportent à `7a67451c9`. Les reproductions hors base ci-dessous utilisent les méthodes du dépôt avec des données fictives. Les scénarios signalés comme déduits du code n’ont pas fait l’objet d’écritures supplémentaires en base.

## Défauts reproduits hors base

### 1. Bloquant — la dernière association empêche la réouverture

`ReconciliationPanel.js:233-251,410-432,1274-1281`, `FileFormaManager.java:931-935,1013-1027`, `OrderManager.js:585-588`.

Importer une seule inconnue, l’associer, attendre la sauvegarde, fermer puis rouvrir avant de créer le BL. J’ai exécuté `persistRemaining` sous Node en capturant le corps de la requête. Pour une ligne associée, il envoie `nonReconnus=[]`. Le serveur supprime alors le fichier. À la lecture, il renvoie `success:false` avant de consulter les associations en base. La fenêtre ne s’ouvre plus. Le test `test-association-defaire-1612.js:278-279,305-307` conserve U4 en attente, ce qui maintient le fichier.

Conserver les données d’import tant qu’une association peut être défaite et consulter les traces même en l’absence du fichier. Tester le cas où il ne reste aucune inconnue.

### 2. Élevée — une fenêtre périmée peut effacer une ligne défaite

`ReconciliationPanel.js:410-432,1312-1315`, `FileFormaManager.java:934-948,964-1005,1025-1027`.

Ouvrir deux fenêtres avec X associée et Y en attente. Défaire X dans A puis, dans B, déclencher une sauvegarde en ignorant Y. Avec les identifiants 1 et 2, la méthode réelle a produit successivement `[1,2]` et `[2]` pour les lignes restant à traiter. La dernière sauvegarde remplace le fichier. X n’a plus d’association en base et le filtre des traces traitées sait uniquement retirer des lignes. X disparaît donc à la réouverture. Le même risque existe si la sauvegarde échoue après le commit de « Défaire ».

De plus, avec Y encore présente, rouvrir puis défaire X fait perdre des valeurs utiles à « Créer ». `lignesAssociees` reconstruit X sans `prixUn`, `codeTvaId` ni numéro de ligne et confond commandé et livré. Le formulaire lit ces champs et initialise le prix de vente manquant à zéro (`ReconciliationPanel.js:55-63,1450,1471`). Conserver chaque ligne d’origine par identifiant, UG fusionnées comprises, puis appliquer son état courant en base à la lecture.

### 3. Élevée — deux lignes de même code peuvent laisser un prix erroné puis une ligne vide

`CommandeServiceImpl.java:2183-2194,2255-2262,2297-2315`, `DefaireAssociation.java:35-47`, `ProduitServiceImpl.java:4150-4167`.

Pour un produit absent de la commande et ayant déjà une fiche chez ce grossiste, associer deux lignes payées de même code X, 5 × 610 F puis 2 × 625 F. Le premier remplacement écrit X, le second réécrit X. Les instantanés de codes sont identiques, donc la comparaison autorise le retrait de la première association. Elle remet aussi l’ancien code alors que la seconde utilise encore X.

J’ai exécuté `DefaireAssociation.calculer(7,0,4300,610,5,0,3050,true,5,0)` puis `calculer(2,0,1250,610,2,0,1250,false,7,610)`. Le premier résultat conserve un prix de 610 F pour 2 boîtes à 625 F. Le second donne quantité et montant nuls avec `supprimer=false`. Le test `DefaireAssociationCoherenceTest.java:106-136` part toujours d’une ligne payée préexistante pour les retraits désordonnés. Imposer l’ordre inverse par identifiant ou séquence d’association même quand les codes sont égaux.

## Autres scénarios déduits du code

- **Élevée — un ancien onglet peut défaire une nouvelle association.** `ReconciliationPanel.js:1295-1314`, `CommandeServiceImpl.java:2235-2256`. A et B voient X associée à P. A défait X puis l’associe à Q. B confirme le retrait qu’il croit destiné à P. La requête contient uniquement commande et trace. Le serveur charge la nouvelle association et retire Q si ses codes concordent. Exiger la version de l’association affichée lors de la confirmation.
- **Élevée — deux commandes peuvent écraser les codes d’une même fiche.** `CommandeServiceImpl.java:2099-2113,2135-2172,2255-2284`. A contrôle les codes avant retrait. B sur une autre commande change le code article du même produit et valide. A rétablit ensuite l’ancien code par identifiant, sans vérifier à nouveau sa valeur. Les verrous de commande sont distincts. Verrouiller la fiche et ses lignes grossiste avant lecture dans les deux opérations, dans un ordre stable. Vérifier aussi que l’ancien code n’a pas été réattribué entre-temps.
- **Élevée — prise sans trace valide par « Créer ».** `CommandeServiceImpl.java:2344-2368`. Avec une trace fournie appartenant à une autre commande, la recherche est vide, le refus est sauté, le cumul passe et la mise à jour touche zéro trace. Répéter la demande cumule à nouveau. Refuser toute trace fournie introuvable et vérifier le nombre de lignes modifiées. Pour une trace valide, le verrou commun protège le cumul. La création du produit précède toutefois ce verrou et le rappel marque « créé » même sur refus (`ReconciliationPanel.js:849-878,1342-1350,1570-1582`).
- **Élevée — association tardive après création du BL.** `OrderServiceImpl.java:123-131`, `CommandeServiceImpl.java:2135-2162,2243-2246,2344-2361`. Garder une inconnue ouverte, créer le BL ailleurs, puis l’associer. La commande est verrouillée mais seul le retrait vérifie l’existence du BL. La commande et les codes peuvent donc changer sans mise à jour du BL, avec retrait désormais refusé. Réutiliser la garde sous verrou pour les ajouts.
- **Élevée — les contrôles des lignes à vérifier ne sont pas communs aux deux chemins.** `CommandeRessource.java:893-903`, `CommandeServiceImpl.java:2028-2050,2139-2153,2181`. Le chemin ordinaire accepte une trace sans produit sans vérifier ses candidats et prend quantité, UG et prix du navigateur. Une trace contradictoire transmise à ce chemin échappe au choix contrôlé et à la validation de correspondance. Refuser ces traces sur le chemin ordinaire et contrôler les valeurs sur les données d’import après fusion des UG.

## Compatibilité et limites

- `V8.7.4__ligne_import_association.sql:5` ajoute uniquement une colonne nullable si elle manque. Les anciennes lignes restent à NULL, sans reprise ni réécriture métier. Conclusion par lecture du SQL, sans rejouer de migration sur la base.
- `ReconciliationPanel.js:1160-1195` garde le parcours historique sans identifiant, sans retrait ni garantie nouvelle contre le double envoi. `LignesCommandeImport.java:199-215,383,414-418,586`, `FileFormaManager.java:206-213,878-881` et `ImportBlMasseService.java:204-207` réinitialisent puis transmettent la trace. Je n’ai pas relevé de réutilisation de celle de la ligne précédente. `FusionUgReconciliation.java:64-90` reporte les UG sur la ligne payée. La trace UG isolée reste sans produit et ne doit pas être proposée séparément.
- `ProduitServiceImpl.java:4036-4089,4125-4169` conserve les choix de code et la règle du 07/12. Pour deux remplacements distincts, le refus de défaire le premier est cohérent. L’association ordinaire ne crée pas de correspondance validée comme le fait le choix d’un candidat (`CommandeServiceImpl.java:2055-2076`). L’absence de « Défaire » pour un produit créé est conforme au choix annoncé.

## Vérifications exécutées

Les 89 tests unitaires des 23 classes sélectionnées ont réussi, sans erreur ni test ignoré. Maven hors ligne sous AdoptOpenJDK 11.0.9.1 a travaillé sur une copie temporaire de `src` et `pom.xml` pour isoler le formateur et éviter toute restauration dans le dépôt.

### Écrans sur domain8, base providence

**13 scripts réussis sur 17** après relance du test nécessitant un CSV. Chaque lancement est passé par `D:/projet/p3/avec-verrou.sh domain8 "codex defaire"`. Les deux scripts arrêtés en préparation ne permettent pas de conclure sur leur parcours. Les deux autres sorties en échec partagent une même attente de TVA.

| Script | Résultat |
| --- | --- |
| test-association-defaire-1612.js | 29/29 |
| test-association-concurrente-1612.js | 14/14 |
| test-codes-contradictoires-1612.js | 36/36 |
| test-association-code-grossiste-0712.js | 20/20 |
| test-correspondance-lot5.js | 18/18 |
| test-reconciliation-desactives.js | 13/13 |
| test-reconciliation-0911.js | Arrêt avant les clics, sélection vide |
| test-reconciliation-code-produit-1311.js | 0/1, précondition non satisfaite |
| test-analyse-codes-inconnus-0112.js | 17/17 |
| test-journal-reconciliation-0712.js | 3/4, échec du parcours de similarités |
| test-numero-bl-0112.js | 36/36 |
| test-import-bl-masse-0112.js | 86/86 |
| test-import-bl-copharmed-1512.js | 15/15 |
| test-ecran-import-bl-meme-produit.js | 7/7 à la relance |
| test-ug-filtre-reconciliation-0712.js | 48/48 |
| test-reconciliation-similarites-0312.js | 60/61, TVA Copharmed |
| test-masse-et-creations-0912.js | 8/8 |

**Résultats métier.** Dans deux onglets, la seconde prise de U3 laisse 7 boîtes. Les deux autres associations simultanées aboutissent à 19 boîtes et 11 575 F. Le retrait de U1 sur Q pendant l’ajout de U2 sur P rétablit les codes de Q, retire son détail, libère la trace et laisse 14 boîtes sur P. Après réassociation, le BL contient 19 boîtes de P et aucune ligne Q. Le retrait est refusé après création du BL. Stock inchangé avant validation. Les tests ne démontrent ni une entrée en stock après validation complète, ni la course « Créer » contre « Associer » sur deux postes indépendants.

**Ergonomie.** À 1280 × 600, 1366 × 768 et 1920 × 1080, « Défaire » et « Terminer » sont dans l’écran et non recouverts au centre, sans défilement horizontal. La colonne Actions mesure 196 px (`ReconciliationPanel.js:674-691`). Le test contrôle le libellé et le second clic à 1366 × 768. Il ne mesure pas la largeur du texte armé à chaque résolution (`test-association-defaire-1612.js:248-259,282-298`).

**Écarts du banc et des tests.**

- `test-reconciliation-0911.js:31-35` ne retourne aucun candidat après le décalage de 200 et appelle `substr` sur une valeur absente. `test-reconciliation-code-produit-1311.js:40-53,93` ne trouve ni A ni C, et B dépend de A. Gravité pour la couverture uniquement. Aucune donnée ajoutée pour forcer ces préconditions.
- `test-reconciliation-similarites-0312.js:180-191` écrit 18 en colonne M mais attend une TVA absente. Réponse et écran donnent TVA 18 lors des deux passages. La lecture de M existait déjà dans `1ee496227` (`FileFormaManager.java:347-364` dans la version relue). Gravité faible pour cette fusion. `test-journal-reconciliation-0712.js:39-55` hérite de cet échec, sans entrée GRAVE pour `findByProductAndOrder` sur 168 entrées du journal.
- `test-ecran-import-bl-meme-produit.js:9,18,34,61,102` requiert `FICHIER`. Premier lancement sans fichier en échec. Faute de facture fournie, relance avec un CSV Ubipharm temporaire de deux lignes du même produit à 21 911 F chacune. Une seule ligne de quantité 2 dans la commande et le BL. Le script retire la commande et le BL et indique que le compteur avance d’un cran (lignes 7-8,25-31).
