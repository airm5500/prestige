# Contre-vérification du 22/12/2026

Relecture effectuée en lecture seule sur la branche `PRES-/message-reste-assurance-2212`, pour les trois commits de `git diff aa288386c HEAD`.

**Le moteur de calcul reste inchangé.** Les réserves portent principalement sur les montants annoncés à la caisse, les contrôles du nouveau point d’accès et les réponses asynchrones.

## 1. Lecture seule et risque d’annulation

**Gravité faible — risque introduit.**

- `SalesNetComputingServiceImpl.java:207-264` — aucune écriture explicite, aucun `merge`, aucun `flush`. Les collections de l’entité sont copiées.
- `SalesNetComputingServiceImpl.java:443-539` — les modifications portent sur les objets de calcul.
- `TiersPayantCalculationService.java:197` — le tri concerne les objets de calcul, sans modifier la collection gérée par JPA.
- `PrixReferenceServiceImpl.java:450-475` — les références sont consultées et regroupées dans une nouvelle collection.

La simulation du passage en premier modifie uniquement le DTO de la ligne.

**Réserve.** Dans `PrixReferenceRessource.java:137-147`, la lecture des parts intervient après l’enregistrement et le calcul du net. Le service intercepte les `RuntimeException`, mais une exception transactionnelle remontant à la sortie de l’EJB pourrait encore faire échouer la réponse HTTP.

Scénario possible : la saisie est enregistrée, puis la lecture complémentaire échoue côté conteneur. La caisse reçoit une erreur malgré l’enregistrement.

Je n’ai identifié aucun mécanisme annulant directement la saisie déjà validée.

## 2. Cohérence avec le moteur

**Calcul conforme dans les chemins ordinaires. Réserve moyenne introduite sur les arrondis.**

| Cas examiné | Résultat |
|---|---|
| Base minimale commune | Conforme |
| Base propre à chaque assurance | Conforme |
| Ligne marquée à 100 % | Conforme |
| Quantité supérieure à 1 | Conforme |
| Une à trois assurances | Conforme dans les cas examinés |
| Ligne au comptant | Exclue comme dans le moteur |
| Double assurance sans référence | Calcul inchangé |
| Plafonds | Détection globale correcte, restitution à améliorer |
| Arrondis | Dépassement parfois invisible |

Références principales :

- `PartsDeLaLigne.java:32-64`
- `TiersPayantCalculationService.java:195-255, 281-319, 368-407`
- `SalesNetComputingServiceImpl.java:232-260, 358-361`

### Dépassement masqué par l’arrondi

`PartsDeLaLigne.java:54-63` arrondit séparément la demande et la part obtenue. `VenteCtr.js:11326-11329` compare ensuite ces deux entiers.

Scénario :

- Ligne de 101 F.
- Première assurance à 50 %, soit 50,50 F.
- Deuxième assurance à 51 %, soit 51,51 F, limitée au reste.

Plus généralement, si la demande et le reste sont arrondis au même entier, l’avertissement disparaît malgré un dépassement réel du taux.

Exemple directement reproductible avec une base de 10 F, une première assurance à 50 % et une seconde à 54 %. La demande de 5,40 F et le reste de 5 F donnent tous deux 5 F après arrondi.

Le calcul financier reste intact. C’est la détection du dépassement qui est incomplète.

## 3. Messages et réponses asynchrones

### A. Annonce incorrecte des 100 %

**Gravité élevée — formulation préexistante, incohérence renforcée par le nouveau montant.**

`VenteCtr.js:11238-11239, 11306-11307` annonce :

> passe en premier et paiera 100 % de cette ligne

Or `TiersPayantCalculationService.java:374-398` applique 100 % de la base propre de l’assurance, dans la limite du montant de la ligne.

Scénario :

- Prix de vente de 1 000 F.
- Référence de B de 600 F.
- B passe en premier à 100 %.

La caisse annonce que B paiera 100 % de la ligne, soit 600 F. Il reste pourtant 400 F susceptibles d’être pris en charge ailleurs.

La formulation devrait indiquer **100 % de sa base de remboursement**.

### B. Montants précédents incomplets

**Gravité moyenne — introduit.**

`VenteCtr.js:11308-11316`

La condition `p === la || !avant || avant.part === p.part` exclut systématiquement l’assurance choisie et les assurances dont la part reste identique.

Scénario : B passe de 300 à 600 F et A de 500 à 400 F. Le message annonce les 600 F de B et les 500 F précédents de A, mais omet les 300 F précédents de B.

La demande « combien avant » n’est donc que partiellement satisfaite.

### C. Plafonds et parts nulles

**Gravité élevée — introduit.**

`SalesNetComputingServiceImpl.java:254-263` et `VenteCtr.js:11306-11317, 11331-11336`.

- Part nulle après épuisement du reste : formulation correcte.
- Part positive limitée au reste : formulation correcte avant plafond.
- Assurance choisie plafonnée : la mention « avant son plafond » est présente.
- Autre assurance plafonnée : cette mention est absente.

Scénario : A obtient théoriquement 400 F après le passage de B en premier, mais son plafond disponible est de 100 F. Le message annonce que A paiera 400 F.

Le montant réellement accordé peut donc être inférieur au montant annoncé.

### D. Courses entre réponses et clavier

**Gravité moyenne — partiellement introduit.**

`VenteCtr.js:11241-11276, 11297-11299, 11340-11353`

La vérification `me.questionPremier !== question` protège correctement contre une réponse tardive après :

- Entrée ;
- Échap ;
- annulation par clic ;
- remplacement par une nouvelle question.

Deux réserves subsistent :

- **Préexistante** — pendant les 80 ms précédant l’installation des écouteurs, une touche ou un clic peut échapper à l’annulation.
- **Introduite** — la réponse de `/parts` ne vérifie ni l’identifiant de la vente courante ni l’appartenance du record à la grille actuelle. Si la vente change sans annuler la question, les anciens montants peuvent être affichés sur la nouvelle vue.

### E. Double message

**Gravité moyenne — risque préexistant, élargi par la modification.**

`VenteVNO.js:1917-1945` réutilise un composant unique. Il n’y a donc pas deux bandeaux simultanés.

En revanche, `VenteCtr.js:11414-11427` ne protège pas la réponse d’enregistrement contre une saisie plus récente.

Scénario : une première saisie est encore en cours, puis une question à 100 % apparaît sur une autre ligne. La première réponse peut remplacer visuellement la question alors que son écouteur Entrée reste actif.

## 4. Droits, contrôles et journaux

**Gravité moyenne — introduit.**

`PrixReferenceRessource.java:91-101, 155-183`

Le nouveau point d’accès contrôle correctement :

- la présence d’un utilisateur connecté ;
- l’activation de `KEY_PRIX_REF_CAISSE`.

En revanche, il ne reprend pas tous les contrôles du passage en premier :

- absence de vérification de `KEY_PRISE_EN_CHARGE_TOTALE` ;
- absence de refus explicite des ventes clôturées ;
- absence du contrôle `controleCalculNetAssurance` utilisé pour le net.

Comparaison avec `PrixReferenceRessource.java:193-199, 212-229` et `PrixReferenceServiceImpl.java:264-286, 338-350`.

Le service vérifie néanmoins le type de vente, les comptes fournis, la présence de la ligne et celle du tiers-payant simulé.

Les données retournées sont limitées aux identifiants des assurances, aux montants et à l’indicateur de plafond. Aucun nom de patient ni numéro de bon n’est directement retourné.

`SalesNetComputingServiceImpl.java:210-213` journalise l’exception complète, sans inscrire explicitement les paramètres de la requête.

## 5. Boutons de prix des tâches

**Gravité faible — modification favorable.**

`TachesInternes.js:45, 164-182`

L’interception est limitée aux touches Entrée et Espace lorsque la cible appartient à `.tache-prix`.

- `stopPropagation()` empêche la grille de récupérer la touche.
- L’absence de `preventDefault()` conserve l’activation native du bouton.
- Les autres cellules et les autres touches restent disponibles.
- Le traitement `cellclick` conserve le contrôle de l’état de la tâche.

La confirmation est placée hors de la grille dans `correctifs-affichage.js:2976-3040`. Elle conserve sa gestion du focus, d’Échap et des répétitions clavier.

Aucune régression évidente sur la sélection ou la confirmation à la lecture du code.

## 6. Autres écrans de vente et tests

**Gravité faible à moyenne.**

Aucune modification des règles du moteur, du calcul comptant ou du calcul carnet n’apparaît dans les trois commits.

La double assurance sans prix de référence conserve son traitement particulier dans `TiersPayantCalculationService.java:242-245`.

Deux réserves concernant les tests :

- `PartsDeLaLigneCoherenceTest.java:113-155` prévoit 60 000 cas aléatoires, mais accepte des écarts allant jusqu’à trois unités et ne couvre pas effectivement les plafonds globaux.
- `test-bascule-assurance-comptant-1411.js:197-199` accepte une ligne supplémentaire sans vérifier qu’elle correspond précisément au produit lu par la douchette. Une insertion parasite pourrait passer inaperçue.

Le test `test-reste-assurance-2212.js:64-81` attend la réponse des montants avant de poursuivre. Il ne démontre donc pas la résistance aux réponses tardives.

**Limite de la vérification :** revue statique effectuée en lecture seule. Je n’ai pas exécuté les tests Java, navigateur ou base de données. Aucun fichier modifié.

## Avis final

Le maintien du taux et l’absence de modification du moteur sont satisfaisants. Avant validation, je recommande de corriger en priorité l’annonce des 100 %, les montants avant et après plafond, ainsi que la protection des messages contre les réponses obsolètes.

**défavorable**