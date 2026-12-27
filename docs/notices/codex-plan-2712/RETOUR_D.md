## Relecture — 5 défauts identifiés

### 1. Filtre « Produits en rupture »

**F1 — Gravité moyenne — Préexistant, conservé par le nouveau filtre**  
`RupturesASuggererService.java:73-75`  
Le prédicat `int_NUMBER_AVAILABLE <= 0` inclut les stocks négatifs, contrairement à la règle demandée pour le seuil activé.  
**Cas concret** — Stock −2, seuil 5, produit vendu récemment. Il apparaît avec l'interrupteur activé.  
**Test** — Comparer les stocks −2, 0 et 1 avec un seuil de 5. Seul le stock 0 doit apparaître.

**F2 — Gravité moyenne — Introduit par le filtre en jours**  
`RupturesASuggererService.java:52-53,78-79`  
La période inclut le jour courant et le jour obtenu par soustraction, soit N+1 jours calendaires.  
**Cas concret** — Le 27/12, saisir 1 jour inclut également toutes les ventes du 26/12.  
**Test** — Créer une vente hier et une aujourd'hui, puis demander le dernier jour.

**F3 — Gravité moyenne — Introduit**  
`RupturesASuggerer.js:131-136,176-180,213-225`  
L'interrupteur change visuellement même lorsque la durée invalide empêche le rechargement. L'ancienne sélection reste exploitable.  
**Cas concret** — Cocher un produit sans seuil, saisir 0 jour, activer le seuil puis cliquer sur « Suggérer ». Le produit sans seuil est envoyé.  
**Test** — Reproduire cette séquence et contrôler les identifiants du POST.

### 2. Reprise de RETOUR_C.md

**B1 — Gravité élevée — Préexistant, correction incomplète**  
`GenerateTicketServiceImpl.java:2518-2520,2539-2542,3542-3554`  
Le reçu déduit systématiquement un seul exemplaire combiné, même lorsque le paiement mobile en impose plusieurs.  
**Cas concret** — Ticket unique, avoir assurance réglé à 3 exemplaires, paiement mobile uniquement sur la vente comptant liée, 2 exemplaires mobiles. Deux reçus et deux combinés sortent, soit **4 tickets au lieu de 3**.  
**Test** — Compter les impressions effectives avec ces paramètres sur une vente d'une page.

**B7 — Aucun défaut identifié.**  
`RuptureManuelleService.java:90-100,116-117,131,187-190`  
Le verrou commun précède les lectures et le calcul du rang maximal. La migration `V9.1.1` crée la ligne utilisée pour le verrou. Les collisions entre grossistes et après suppression intermédiaire sont couvertes par la correction.

**B8 — Gravité moyenne — Préexistant, correction incomplète**  
`Rupturepharma.js:667-671,701,709-713`  
Le compteur dépend de l'événement `change`, différé de 50 ms par ExtJS (`Base.js:230,676`).  
**Cas concret** — L'utilisateur saisit 7, puis la proposition 12 arrive 20 ms après la frappe. Le compteur est encore inchangé et 12 écrase la saisie.  
**Test** — Déclencher la réponse AJAX 20 ms après l'événement de saisie et vérifier que 7 est conservé.

### Vérifications sans autre défaut

- Transmission REST des jours, mois et du booléen `seuil`.
- Exclusion des seuils nuls, négatifs et égaux à zéro lorsque le filtre est actif.
- Conversion jours/mois, bornes maximales et protection contre les réponses AJAX désordonnées.
- B1 hors paiement mobile et B8 avec la séquence 1 → 7 → 1 lorsque les événements sont traités.

Relecture statique en lecture seule, avec consultation des tests concernés. Aucun test exécuté, aucun fichier modifié, aucune configuration ouverte.