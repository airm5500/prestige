# Contre-vérification — Configuration des fichiers grossistes

Branche `PRES-/config-fichiers-2412`, comparée à `f4e8c9336`.

**Avis défavorable à la mise en production en l’état.** Plusieurs anomalies permettent de créer une commande incomplète ou financièrement incorrecte sans avertissement.

## 🔴 Critique

### 1. Import silencieusement tronqué à 50 000 lignes — Introduit

**`LecteurTableau.java:91-93,103`**

- CSV contenant un en-tête et 50 000 produits.
- Seuls 49 999 produits sont lus.
- L’essai et l’import réussissent, sans signaler la dernière ligne manquante.

Même problème avec Excel. Une erreur située après la limite échappe également à la validation.

**Correction :** détecter le dépassement et refuser intégralement le fichier.

### 2. Une colonne disparue peut être remplacée par sa voisine — Introduit

**`ModeleFichier.java:268-270,366-373`**

Modèle sans en-tête configuré ainsi :

| Colonne | A | B | C |
|---|---|---|---|
| Modèle | CIP | Quantité livrée | Quantité commandée |
| Fichier initial | 1234567 | 4 | 20 |
| Nouveau fichier | 1234567 | 20 | — |

Après disparition de la colonne B, la quantité commandée devient la quantité livrée. La commande contient **20 unités au lieu de 4**.

Aucun contrôle de largeur ne détecte ce décalage.

### 3. Débordement du montant enregistré en base — Préexistant, exposé aux nouveaux modèles

**`ModeleFichier.java:42,353`**  
**`CumulLigneImport.java:51,64`**  
**`LignesCommandeImport.java:441`**

Les quantités et prix acceptent neuf chiffres. L’essai calcule le montant en `long`, mais la commande utilise une multiplication en `int`.

| Quantité | Prix achat | Essai HT | Montant du détail |
|---:|---:|---:|---:|
| 50 000 | 50 000 | 2 500 000 000 | −1 794 967 296 |

Le fichier est valide et le montant peut devenir négatif.

**Correction :** contrôler les produits et les cumuls avant toute création de commande.

## 🟠 Gravité élevée

### 4. Prix décimaux tronqués silencieusement — Introduit dans le nouveau lecteur

**`ModeleFichier.java:353,411-419`**  
**`ModeleFichierCoherenceTest.java:202-208`**

Une quantité de 100 à `1 250,99` donne :

- montant attendu de 125 099 ;
- montant calculé de 125 000.

`BigDecimal.intValue()` supprime la partie décimale. Le test vérifie la conversion en `BigDecimal`, sans vérifier la valeur finalement importée.

Si les prix doivent obligatoirement être entiers, le fichier doit être refusé explicitement.

### 5. Montant HT du BL enregistré à zéro sans colonne de prix — Introduit

**`ModeleFichier.java:311,353`**  
**`FileFormaManager.java:230-243,701-709`**  
**`NumeroBlImport.java:104-108`**

Un modèle comporte CIP, quantité et numéro de BL, sans prix achat.

Pour cinq unités d’un produit dont le prix fiche vaut 1 200 :

- détail de commande à 6 000 ;
- montant HT importé du BL à 0.

Le lecteur remplace le prix absent par zéro, puis ce zéro est enregistré comme montant du fichier.

**Correction :** laisser le montant d’en-tête indéterminé lorsque le fichier ne fournit pas le prix achat.

### 6. Modification du modèle entre analyse et création — Introduit

**`CommandeRessource.java:237-241`**  
**`ImportBlMasse.js:166-171,310-313`**  
**`ModelesEnregistres.java:19-28`**

1. Le poste A analyse un BL avec une quantité livrée de 4.
2. Le poste B modifie le même modèle pour utiliser la quantité commandée de 20.
3. Le poste A confirme son import.

Le serveur recharge le modèle modifié. La commande peut contenir 20 unités alors que l’analyse validée en affichait 4.

**Correction :** associer une version du réglage à l’analyse et imposer une nouvelle analyse en cas de modification.

### 7. Aucun contrôle de privilège pour modifier ou supprimer les modèles — Introduit

**`FichiersGrossisteRessource.java:50-56,114-131`**  
**`Droits.java:28-30`**

La ressource contrôle uniquement la présence d’un utilisateur connecté.

Un utilisateur connecté sans habilitation de gestion des grossistes peut appeler directement les opérations d’enregistrement et de suppression. Il peut ainsi modifier les règles utilisées par les autres postes.

L’import en masse possède pourtant son propre contrôle de privilège.

### 8. Injection HTML persistante dans la liste des modèles — Introduit

**`FichiersImport.js:88,232`**  
**`FichiersGrossisteService.java:122-125`**  
**`BoundList.js:140,252-253`**

Un nom de modèle contenant `<b>Urgent</b>` est enregistré tel quel puis interprété comme HTML dans la liste de sélection de configuration.

Le rendu standard d’ExtJS insère directement le champ `nom`. L’encodage prévu dans les listes d’import à la ligne 53 ne protège pas cette liste.

Le risque concerne tous les utilisateurs consultant le grossiste.

### 9. Injection HTML dans les messages de refus — Introduit par les nouvelles valeurs remontées

**`ModeleFichier.java:358-363`**  
**`FileFormaManager.java:211-212`**  
**`ImportXLS.js:179-183`**

Une quantité invalide contenant du balisage HTML est reprise dans le message d’erreur, puis affichée directement par `Ext.Msg`.

Le contenu du fichier peut donc modifier le rendu du message.

Le même problème existe déjà pour le numéro de BL affiché par `FileFormaManager.java:722-723`.

### 10. Protection insuffisante contre les fichiers volumineux — Introduit

**`FichiersGrossisteRessource.java:134-140`**  
**`LecteurTableau.java:82-96,99-106`**

Trois problèmes se cumulent :

- aucune limite du nombre de colonnes CSV ;
- taille maximale par fichier, sans limite globale de requête sur les nouvelles routes ;
- ouverture complète du classeur Excel avant application des limites de lignes et de colonnes.

Un fichier CSV de moins de 20 Mo comportant énormément de séparateurs peut provoquer une consommation mémoire disproportionnée.

Pour Excel, la limite applicative intervient trop tard pour protéger le chargement initial. Les protections internes de POI restent à vérifier avant de conclure sur les archives compressées hostiles.

### 11. Quantité incorrecte acceptée après suppression des espaces — Introduit

**`ModeleFichier.java:411-426`**

La conversion supprime tous les espaces internes, sans vérifier leur disposition.

| Valeur reçue | Valeur importée |
|---|---:|
| `1 2` | 12 |
| `2 5 0` | 250 |
| `12 34` | 1 234 |

Ces écritures incorrectes auraient dû provoquer un refus, contrairement à un véritable groupement de milliers comme `1 250`.

## 🟡 Gravité moyenne

### 12. Essai différent de l’import pour les codes contradictoires — Introduit

**`FichiersGrossisteService.java:93-94`**  
**`ImportBlMasseService.java:102-112`**  
**`LignesCommandeImport.java:407-419`**

Un CIP désigne le produit A et un autre code configuré désigne le produit B.

L’essai vérifie uniquement le CIP principal et annonce « Reconnu ». L’import réel détecte la contradiction et envoie la ligne en réconciliation.

L’utilisateur valide donc un essai qui ne représente pas le résultat réel.

### 13. Péremption valide supprimée lorsque le lot est vide — Introduit

**`ModeleFichier.java:313-320,342-354`**

Une ligne contient une péremption `31/12/2028` et un numéro de lot vide.

La date est correctement analysée, puis remplacée silencieusement par `null`.

Ce cas est distinct de la limite connue concernant les produits non reconnus. Il concerne également un produit parfaitement reconnu.

### 14. Prix public nul remplacé par celui de la fiche — Préexistant, exposé aux nouveaux modèles

**`CumulLigneImport.java:50`**  
**`LignesCommandeImport.java:428-443`**

Un produit reconnu comporte une quantité de 3, un prix achat de 500 et un prix public de 0. Sa fiche indique un prix public de 750.

L’essai affiche 0, puis la commande enregistre 750, même lorsque l’option de conversion en UG est désactivée.

### 15. Écrasement silencieux des modifications concurrentes — Introduit

**`FichiersGrossisteService.java:117-118,147-151`**  
**`V9.0.4__modele_fichier_grossiste.sql:12-15`**

Deux postes ouvrent le même modèle. Le premier corrige les UG, le second corrige le prix achat depuis son ancienne copie.

Le deuxième enregistrement écrase la correction des UG. Le verrou pessimiste sérialise les écritures, mais ne détecte pas une ancienne version du réglage.

### 16. Réponse tardive susceptible de rétablir un ancien réglage — Introduit

**`FichiersImport.js:103,351-366,390-415`**

La modification du numéro de ligne de titres déclenche une proposition différée de 400 ms.

Deux propositions peuvent se chevaucher. Si la première termine après la seconde, son résultat est appliqué sans vérifier sa correspondance avec le réglage courant.

Le mécanisme de protection `demandeModeles` des lignes 27 et 44 existe déjà pour les listes d’import. Il manque pour les propositions et les essais.

## 🟡 Tests pouvant laisser passer des anomalies

| Fichier et lignes | Défaut de couverture |
|---|---|
| `ModeleFichierCoherenceTest.java:52-56,108-124` | Les 3 000 fichiers utilisent des prix entiers suivis de `.0`. Une troncature des décimales passe inaperçue. La référence UBIPHARM partage cette troncature. |
| `ModeleFichierCoherenceTest.java:163-179` | La disparition d’une colonne est testée uniquement avec des titres. Le décalage sans en-tête reste invisible. |
| `test-fichiers-import-2412.js:70-73` | Seul le premier lot est comparé. Une commande perdant les autres lots peut réussir le test. |
| `test-fichiers-import-2412.js:129,210` | Les nombres de lignes en base sont comparés. Une modification de données existantes sans insertion peut passer. |
| `test-fichiers-import-2412.js:135-141` | Le nom contient déjà du HTML, mais aucune assertion ne vérifie son rendu littéral. |
| `test-fichiers-import-2412.js:219` | Le test vérifie que le réglage existe encore en base, sans vérifier que la colonne a effectivement été restaurée à l’écran. |
| `test-fichiers-import-2412.js:230-235` | Les six modèles fixes sont comptés sans exécuter leurs imports. Le contrôle sans connexion peut aussi réussir sur une erreur réseau ou une mauvaise URL. |

**Autre risque du test — `test-fichiers-import-2412.js:32,63` :** le nettoyage restaure inconditionnellement l’ancien compteur des commandes. Une commande créée simultanément par un autre poste peut voir son incrément annulé.

## Points vérifiés sans anomalie démontrée

- Les six modèles fixes restent présents. Je n’ai pas identifié de régression directe de leur lecture dans le diff.
- Les nouvelles requêtes SQL utilisent des paramètres liés.
- L’import personnalisé unitaire valide les lignes avant de commencer la transaction.
- Les opérations de proposition et d’essai ne comportent pas d’écriture métier explicite dans les nouveaux services.
- Les confirmations de création, modification et suppression utilisent le bouton prévu.

## Conclusion

Les corrections prioritaires sont la troncature des fichiers, le décalage des colonnes sans titres, les montants incorrects, la stabilité du modèle entre analyse et création et les contrôles d’accès.

**Vérification réalisée en lecture seule**, conformément aux consignes. Aucun fichier modifié. Je n’ai pas exécuté les tests Java ni le parcours Playwright, qui nécessite notamment des écritures en base. Les constats reposent sur la lecture du code et la comparaison avec `f4e8c9336`.