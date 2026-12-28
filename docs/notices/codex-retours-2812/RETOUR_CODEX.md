# Rapport de relecture — Retours du 28/12

**Avis défavorable à la mise en production en l’état.** La relecture relève 10 anomalies, dont 5 de gravité élevée.

Analyse statique du diff depuis `1e2c38c1e`, en lecture seule, sans Maven ni test d’écran.

## 1. Anomalies de gravité élevée

### 1.1 — Validation de la TVA d’un BL appartenant à un autre emplacement

**Fichiers** — `ControleTvaBlService.java:355-358,446-470` et `TachesInternesRessource.java:158-163`.

**Scénario.** Un utilisateur habilité à garder une TVA transmet l’identifiant d’un BL d’un autre emplacement. Il peut enregistrer une justification et faire disparaître l’anomalie des tâches de cet emplacement.

**Preuve.** La liste des anomalies contrôle `u.lg_EMPLACEMENT_ID = ?3`. En revanche, `garder()` verrouille puis relit le bon uniquement par son identifiant. Le contrôle du droit `peutGarder` ne vérifie pas l’appartenance du BL à l’emplacement de l’utilisateur.

**Correction.** Inclure l’emplacement de l’utilisateur et le statut `is_Closed` dans la requête de verrouillage. Refuser les bons hors périmètre avant toute modification. Vérifier également que le contrôle TVA est toujours actif.

### 1.2 — Consultation et modification des ruptures d’un autre emplacement

**Fichiers** — `RuptureRessource.java:107-119,135-141` et `RuptureManuelleService.java:126-139,177-186,200-227`.

**Scénario.** Deux emplacements utilisent le même grossiste. Un opérateur retrouve les listes de l’autre emplacement, consulte leurs produits et commentaires, imprime leurs prix d’achat ou modifie une ligne.

**Preuve.** `listes()` filtre uniquement sur l’origine et le grossiste. `contenu()` recherche directement la rupture par identifiant. La continuation vérifie l’origine et le grossiste, et la suppression vérifie uniquement l’origine manuelle. Les nouvelles ressources exigent une session ouverte sans contrôler le périmètre de la rupture.

**Correction.** Rattacher chaque liste à son emplacement, définir le traitement des anciennes listes et appliquer ce périmètre à toutes les lectures, impressions et écritures. Contrôler également les droits métier côté serveur.

### 1.3 — Perte possible d’un retour pendant une correction concurrente

**Fichier** — `ConstatLivraisonService.java:120-142,163-182,208-216,254-291`.

**Scénario.** Un poste commence à corriger un constat. Un autre marque entre-temps plusieurs boîtes comme retournées. Le premier poste enregistre sa correction et peut rétablir les anciennes quantités retournées.

**Preuve.** `enregistrer()` effectue plusieurs lectures ordinaires avant le `FOR UPDATE` de l’en-tête. La méthode `retours()` utilise ensuite une lecture ordinaire. Sous une isolation `REPEATABLE READ`, cette lecture peut retrouver l’ancienne photographie transactionnelle. Les lignes sont ensuite supprimées et recréées. De plus, `marquerRetour()` n’incrémente pas la version du constat.

**Correction.** Verrouiller l’en-tête avant les premières lectures, lire les retours avec un verrou transactionnel et incrémenter la version lors de chaque marquage. Retourner la nouvelle version au client.

### 1.4 — « Tout retourné » peut valider des produits jamais vus par l’opérateur

**Fichiers** — `ConstatsLivraison.js:168-175,421-428` et `ConstatLivraisonService.java:254-270`.

**Scénario.** Un opérateur ouvre un constat contenant deux produits. Un collègue ajoute un troisième produit. Le premier opérateur confirme « Tout retourné » depuis son ancien écran. Le troisième produit est également marqué comme retourné.

**Preuve.** Le client transmet seulement `{tout: true}`. Le serveur met à jour toutes les lignes présentes dans la base au moment de la requête, sans vérifier la version consultée. Le verrou garantit la sérialisation des écritures mais ne détecte pas une confirmation obsolète.

**Correction.** Transmettre la version du constat lors du marquage collectif et la vérifier sous verrou. En cas de divergence, refuser l’opération et demander une nouvelle lecture.

### 1.5 — Déplacement des retours entre lignes identiques

**Fichier** — `ConstatLivraisonService.java:174-182,219-244`.

**Scénario.** Un constat contient deux lignes du même produit avec le même motif. Seule la seconde a été retournée. Une simple correction du commentaire général peut transférer le retour sur la première ligne.

**Preuve.** Les lignes sont intégralement recréées. `reprendre()` redistribue les quantités retournées selon le couple produit-motif, dans l’ordre des nouvelles lignes. L’identité initiale de chaque ligne disparaît. En cas de regroupement, les informations d’auteur et de date peuvent également être écrasées.

**Correction.** Conserver les identifiants des lignes existantes et mettre à jour chaque ligne individuellement. Si les doublons sont interdits fonctionnellement, imposer cette règle explicitement côté serveur.

## 2. Anomalies de gravité moyenne

### 2.1 — Excel du contrôle des achats différent de l’écran et du PDF

**Fichiers** — `EtatControleManager.js:1120-1123` et `EtatControlBonResource.java:176-179,440-444`.

**Scénario.** L’utilisateur sélectionne « TVA incohérente » avec un statut de contrôle particulier et un filtre d’écart. Il exporte ensuite le résultat.

**Preuve.** Le PDF construit les filtres avec `statutControle` et `ecart`. Excel appelle `filtres(null, null, tvaIncoherente, ...)`. Les deux premiers critères sont perdus.

**Correction.** Transmettre à Excel les mêmes critères que ceux de la grille et du PDF, puis employer la même construction de `FiltresControleAchat`.

### 2.2 — Réimpressions exportées pour un autre périmètre que les ventes affichées

**Fichier** — `ControleReimpressions.js:93-95,181-185,222-228`.

**Scénario.** Le filtre supérieur reste sur « Tous les utilisateurs ». L’opérateur sélectionne un utilisateur dans la première grille. La seconde grille affiche uniquement ses ventes. Il clique sur Imprimer ou Excel.

**Preuve.** `chargerVentes(rec)` utilise l’utilisateur sélectionné. `adresse()` utilise exclusivement `demandeFiltre`, alimenté par la liste déroulante. La sélection de la grille ne modifie pas ce filtre.

**Correction.** Synchroniser la sélection des deux grilles et la liste déroulante, ou conserver explicitement le filtre effectif des ventes pour construire les URL d’export.

### 2.3 — Une réponse tardive peut annuler la création d’une nouvelle rupture

**Fichier** — `SaisieRupture.js:151-166,190-212`.

**Scénario.** L’utilisateur clique sur « Continuer cette liste », puis sur « Créer une nouvelle liste » avant la réponse du serveur. Il commence sa saisie. La réponse de la première demande arrive ensuite et réactive l’ancienne liste.

**Preuve.** `lire()` protège les réponses avec `me.jeton`, mais `nouvelle()` ne change pas ce jeton. La réponse de `continuer()` reste donc recevable et remplace `me.liste`.

**Correction.** Invalider les lectures en cours dans `nouvelle()` et désactiver temporairement les boutons de choix pendant le chargement.

### 2.4 — Une suppression tardive perturbe la liste d’un autre grossiste

**Fichier** — `SaisieRupture.js:311-329`.

**Scénario.** L’utilisateur retire la dernière ligne du grossiste A puis sélectionne le grossiste B avant la réponse du serveur. La réponse de suppression arrive après l’ouverture de B.

**Preuve.** Le rappel de `retirer()` appelle `me.nouvelle()` lorsque la liste supprimée est vide. Sinon, il appelle `me.continuer(me.liste.id)` avec la liste actuellement affichée. Il ne vérifie ni le grossiste initial ni l’identifiant initial. Si `me.liste` vaut `null`, une erreur JavaScript est également possible.

**Correction.** Mémoriser l’identifiant et le grossiste au départ de la suppression. Actualiser la fenêtre seulement si ces deux valeurs correspondent encore au contexte affiché.

### 2.5 — Compteurs TVA temporairement incohérents après traitement

**Fichiers** — `TacheInterneService.java:353-371`, `TachesInternesRessource.java:158-163` et `TableauBordRessource.java:328-334`.

**Scénario.** Un utilisateur garde la TVA d’un BL depuis les tâches puis revient immédiatement au tableau de bord. Le bon a disparu des tâches, mais l’alerte peut encore le compter. Une correction depuis le contrôle des achats peut également laisser la pastille des tâches inchangée pendant une minute.

**Preuve.** La pastille et le tableau de bord utilisent deux caches distincts. `oublierCompteTva()` invalide uniquement celui des tâches. La correction d’un BL ne déclenche pas l’invalidation commune des deux compteurs.

**Correction.** Centraliser l’invalidation des compteurs TVA par emplacement et l’appeler après chaque correction ou justification validée.

## 3. Couverture des six demandes

| Demande | Conclusion de la relecture statique |
|---|---|
| Nouvelle vente sur l’accueil Metro | Aucune anomalie bloquante identifiée |
| Réimpressions, filtres, droits et exports | Écart entre sélection et exports |
| Bulle d’accès rapides | Aucune anomalie bloquante identifiée |
| Saisie et impression des ruptures | Isolation des données et réponses tardives à corriger |
| Constats livré non facturé | Risques de perte et de mauvaise attribution des retours |
| BL à TVA incohérente | Périmètre des validations, exports et compteurs à corriger |

Les appels existants sans les nouveaux paramètres conservent globalement leurs valeurs par défaut dans les chemins examinés. Aucune régression certaine liée à leur seule omission n’a été relevée.

Aucun contournement certain de `P_CONTROLE_DUPLICATAS` ni nouvelle injection HTML directement démontrable n’a été identifié dans les chemins examinés.

## 4. Priorités avant livraison

1. Sécuriser les écritures et les lectures par emplacement.
2. Préserver les retours par ligne et traiter les modifications concurrentes.
3. Neutraliser les réponses tardives dans la saisie des ruptures.
4. Aligner les filtres des écrans, PDF et Excel.
5. Unifier l’invalidation des compteurs TVA.

**Décision recommandée — corriger les cinq anomalies de gravité élevée avant diffusion de la version d’essai suivante.**