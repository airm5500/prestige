# Relecture du lot de fusion du 31/12

Branche `PRES-/lot-fusion-3112`, HEAD `4e6e49bf4`, base finale 8 `2c7a03ad5`. J’ai examiné les corrections depuis `37fd9b37e` et leurs interactions avec le code existant.

**Deux réserves importantes subsistent.** La protection de l’annulation d’un BL reste incomplète en concurrence, et le comportement de clôture mobile peut annoncer un succès alors qu’aucune ligne n’a été appliquée.

## 1. Bilan des cinq corrections

| Point | Verdict | Gravité résiduelle | Origine |
|---|---|---|---|
| 6 – Annulation d’un BL absorbé | Partiellement corrigé | Critique en concurrence | Préexistant au correctif |
| 9 – Ajustement V2 | Calcul corrigé, réserve fonctionnelle | Élevée | Nouveau comportement |
| 12 – Visibilité de la fusion concurrente | Corrigé | Faible | Risque initial traité |
| 14 – Restriction à l’officine | Corrigé | Aucune identifiée | Risque initial traité |
| 18 – Unicité de `pkey` | Corrigé sur le schéma attendu | Faible sous réserve du schéma installé | Risque initial traité |

## 2. Point 6 — Annulation d’un BL portant une fiche absorbée

### 6.1. Annulation séquentielle correctement protégée

**CORRIGÉ — Gravité initiale critique.**

- `RetourFournisseurServiceImpl.java:446-464`
- `FusionProduitService.java:83-99`
- `EtatControlBonServiceImpl.java:204-213`

Le serveur recherche désormais les fiches sources appartenant à une fusion `FAITE`, avant la création du retour intégral et les modifications de stock.

**Scénario.** A possède dix boîtes, B cinq. Après fusion, A vaut zéro et B quinze. L'annulation du BL d'origine de A rencontre la fusion active et déclenche un `RefusMetier`.

Le scénario séquentiel du précédent retour est correctement traité.

### 6.2. Fusion concurrente après le contrôle du BL

**SUSPECTÉ — Gravité critique — Préexistant au correctif, protection incomplète.**

- `RetoursDuBl.java:85-92`
- `RetourFournisseurServiceImpl.java:457-464,489-493`
- `FusionProduitService.java:87-94,630-635`
- `MvtProduitServiceImpl.java:560-573,2223-2246`

Le verrouillage initial porte sur le BL et ses détails. La recherche `blAvecFicheAbsorbee` reste une lecture SQL ordinaire. Elle ne verrouille pas les fiches produits concernées.

Scénario concurrent à reproduire :

1. T1 commence l’annulation du BL de A et ne trouve aucune fusion active.
2. T2 fusionne A dans B et valide sa transaction.
3. T1 poursuit l’annulation et recherche le stock de A.
4. Si T1 charge la nouvelle version du stock à zéro, elle peut lui soustraire les dix boîtes du BL.

Le résultat dangereux serait **A = −10 et B = 15**.

Le verrou optimiste protège une mise à jour fondée sur une ancienne version. Il ne protège pas un calcul métier effectué sur une version récente déjà passée à zéro.

Sous `REPEATABLE READ`, une ancienne vue peut au contraire provoquer un conflit optimiste. Je ne confirme donc pas la perte silencieuse pour toutes les configurations transactionnelles.

**Correction recommandée.** Verrouiller les fiches du BL dans un ordre déterministe, puis contrôler l’absorption par une lecture courante verrouillante avant toute écriture.

### 6.3. État de contrôle des achats incomplet

**CONFIRMÉ — Gravité moyenne — Incohérence introduite par la correction partielle.**

- `EtatControlBonServiceImpl.java:204-213`
- `EtatControleAchatService.java:74-83`

Deux parcours calculent la possibilité d’annuler intégralement un BL.

Le premier prend désormais en compte les fiches absorbées. Le second continue à consulter uniquement `RetoursDuBl.refus`.

**Scénario.** Un BL sans retour fournisseur contient A, absorbé dans B. L’état de contrôle des achats peut encore produire `RETURN_FULL_BL = true`. L’utilisateur clique et le serveur refuse ensuite l’opération.

La protection serveur demeure effective dans le scénario séquentiel. L’incohérence concerne l’autorisation affichée.

### 6.4. Annulation d’un BL sans fusion

**ÉCARTÉ — Aucune régression fonctionnelle identifiée sur le schéma migré.**

- `FusionProduitService.java:83-99`
- `RetourFournisseurServiceImpl.java:446-493`
- `RetoursDuBl.java:62-92`

Pour un BL ordinaire sans fiche absorbée, la nouvelle requête renvoie une collection vide. Les contrôles antérieurs restent présents.

Une fusion annulée ne bloque pas non plus le BL, grâce au filtre `etat = FAITE`.

L’existence de `t_fusion_produit` devient toutefois une dépendance de ces parcours, même pour une pharmacie qui n’a encore effectué aucune fusion. La migration doit donc précéder leur utilisation.

## 3. Point 9 — Ajustement mobile V2

### 9.1. Écrasement du stock après fusion

**CORRIGÉ — Gravité initiale critique.**

- `AjustRessource.java:70-79`
- `MouvementProduitImpl.java:263-270,398-429`

Le calcul repose maintenant sur le stock courant et la quantité signée de l’ajustement.

| Opération | Stock de B |
|---|---:|
| Stock initial | 10 |
| Préparation de +2 | 10 |
| Fusion apportant 5 | 15 |
| Clôture V2 | **17** |

Les valeurs initiale et finale du détail sont également recalculées. La sortie des lots suit désormais la diminution réellement appliquée.

Le scénario inverse, avec une annulation de fusion entre la préparation et la clôture, bénéficie du même correctif.

### 9.2. Succès retourné lorsque toutes les lignes sont refusées

**CONFIRMÉ côté API — Gravité élevée — Introduit en V2, déjà présent en V1.**

- `MouvementProduitImpl.java:409-413,447-466`
- `AjustRessource.java:70-79`
- `MvtProduitServiceImpl.java:926-953,994-1007`

**Scénario.**

1. Le mobile prépare un ajustement de −5 sur un stock de cinq.
2. Une vente fait passer le stock à deux.
3. La clôture refuse la seule ligne.
4. L’en-tête passe néanmoins à `STATUT_ENABLE`.
5. L’API renvoie `success = true`, `avecRefus = true`, `nbRefus = 1`.

Aucune correction de stock n’a été réalisée. L’ajustement est pourtant clôturé et une nouvelle tentative de clôture sera refusée.

Le serveur reproduit volontairement le comportement V1. La compatibilité avec un client mobile qui interprète uniquement `success` reste problématique.

Je n’ai pas pu confirmer la manière dont le binaire mobile installé interprète `avecRefus`.

**Correction recommandée.** Distinguer le refus total de la réussite partielle et vérifier la prise en charge explicite de ces deux résultats par le mobile.

### 9.3. Ajustement de réserve clôturé par V2

**CORRIGÉ — Gravité initiale élevée — Protection supplémentaire introduite.**

- `MouvementProduitImpl.java:382-391`

Un ajustement de réserve créé en V1 et clôturé par V2 est maintenant refusé avec le code `ZONE`.

Le rayon reste inchangé. Le mobile doit orienter l’utilisateur vers l’écran compatible avec la réserve.

## 4. Point 12 — Visibilité après attente d’un verrou

**CORRIGÉ — Gravité initiale élevée.**

- `FusionProduitService.java:58-66`
- `RattrapageUgService.java:233-240`
- `LivreNonFactureService.java:837-850`

L’ajout de `LOCK IN SHARE MODE` transforme la recherche d’une fusion active en lecture verrouillante.

**Scénario.** Un rattrapage d’UG a déjà effectué une lecture ordinaire. Il attend ensuite une fiche verrouillée par une fusion. Celle-ci valide sa transaction. Une fois la fiche obtenue, le rattrapage consulte l’état courant de la fusion et peut refuser l’opération.

Le mécanisme traite le problème de visibilité précédemment identifié sous `REPEATABLE READ`.

Cette correction ne couvre pas automatiquement le point 6, qui utilise une autre méthode de lecture.

## 5. Point 14 — Restriction à l’officine

**CORRIGÉ — Gravité initiale élevée.**

- `FusionProduitRessource.java:77-82,92-98,108-122`
- `FusionProduitService.java:69-77`

Les trois opérations sensibles vérifient maintenant l’emplacement de l’utilisateur connecté :

- aperçu ;
- exécution ;
- annulation.

Un utilisateur du dépôt disposant du privilège de fusion est refusé. Un utilisateur sans emplacement est également refusé.

Les appels directs à ces trois routes sont couverts.

Le point 13 du précédent rapport, relatif à la consultation de l’historique, reste distinct et n’est pas corrigé par cette modification.

## 6. Point 18 — Nouveau format de `hmvtproduit.pkey`

### 6.1. Unicité des mouvements

**CORRIGÉ — Gravité initiale critique sous condition d’index unique.**

- `FusionProduitService.java:504-520,647,671-675,938-942`
- `HMvtProduit.java:49-50`

Pour une fusion d’identifiant `F`, les clés deviennent :

| Opération | Officine | Dépôt 2 |
|---|---|---|
| Sortie de fusion | `F-16-1` | `F-16-2` |
| Entrée de fusion | `F-17-1` | `F-17-2` |
| Annulation de l’entrée | `F-18-1` | `F-18-2` |
| Annulation de la sortie | `F-19-1` | `F-19-2` |

Chaque combinaison fusion, type et emplacement est distincte.

Avec un UUID de 36 caractères et un identifiant d’emplacement de 40 caractères, la clé atteint 80 caractères. Le mapping déclare une longueur de 100.

La structure physique des anciennes bases reste à vérifier, particulièrement la longueur réelle de la colonne et un éventuel index unique préfixé.

### 6.2. Collision entre rayon et réserve du même emplacement

**ÉCARTÉ — Aucune collision identifiée.**

- `FusionProduitService.java:571-581,671-688,938-950`
- `MouvementsPeriodeService.java:94-114`

Le rayon écrit dans `hmvtproduit`. La réserve écrit dans `t_mouvement_reserve`, avec son propre identifiant de mouvement.

**Scénario.** A possède dix boîtes au rayon et cinq en réserve à l’emplacement `1`. La fusion produit deux mouvements de rayon dans `hmvtproduit` et les mouvements de réserve dans leur table spécifique.

La réserve ne crée donc pas une seconde clé `F-16-1` ou `F-17-1`.

### 6.3. Annulation d’une ancienne fusion avec `pkey = id`

**CORRIGÉ — Compatibilité ascendante conservée pour les identifiants historiques attendus.**

- `FusionProduitService.java:797-800,895-914,938-942`

Le contrôle des mouvements postérieurs accepte les deux formes :

```sql
pkey = ?4 OR pkey LIKE CONCAT(?4, '-%')
```

L’exclusion reste limitée aux types de fusion 16 et 17.

**Scénario.** Une ancienne fusion possède deux mouvements de clé `F`. Aucun mouvement ultérieur n’existe. Le contrôle reconnaît les deux anciennes écritures et l’annulation crée les nouvelles clés `F-18-1` et `F-19-1`.

Je n’ai pas identifié de faux refus lié au changement de format dans ce scénario.

### 6.4. Lecteurs de `pkey` pour les types 16 à 19

| Lecteur | Vérification |
|---|---|
| `FusionProduitService.java:797-800` | Accepte les deux formats. |
| `ProduitServiceImpl.java:856-865,1001-1009` | Classe les mouvements selon leur type. |
| `ProduitServiceImpl.java:830,976,1485-1494` | Conversion numérique réservée aux mouvements d’inventaire. |
| `MouvementsPeriodeService.java:94-101` | Transporte la clé comme chaîne. |
| `V9.2.4__fusion_produits.sql:94-104` | Recherche expressément les anciennes clés égales à l’identifiant de fusion. |

**Aucun lecteur applicatif incompatible identifié dans le périmètre examiné.**

La migration reste volontairement limitée à l’ancien format. Elle ne doit pas redécaler les nouveaux mouvements portant une clé composée.

Le risque de reprise interrompue de cette migration, signalé au point 17 du précédent rapport, demeure préexistant.

## 7. Verrous et interblocages

### 7.1. Annulation de fusion et rattrapage d’UG

**CORRIGÉ — Gravité élevée — Inversion de verrous évitée.**

- `FusionProduitService.java:873-880,895-913`
- `RattrapageUgService.java:233-240,470-481`
- `LivreNonFactureService.java:815,840-850`

La recherche initiale des deux produits est désormais isolée dans une transaction `REQUIRES_NEW`, appelée à travers le proxy EJB.

L’annulation prend ensuite les verrous dans l’ordre suivant :

1. première fiche produit, selon le tri des identifiants ;
2. deuxième fiche produit ;
3. enregistrement de fusion ;
4. stocks.

L’ancienne séquence pouvait opposer une annulation détenant la fusion et attendant le produit à un rattrapage détenant le produit et attendant la fusion.

Cette inversion directe est supprimée.

### 7.2. Nouveau risque lié aux lectures verrouillantes

**SUSPECTÉ — Gravité moyenne — Introduit par le renforcement du point 12.**

- `FusionProduitService.java:62-65,652`
- `V9.2.4__fusion_produits.sql:70-73`

Sous InnoDB en `REPEATABLE READ`, la recherche verrouillante d’une fusion inexistante peut également verrouiller un intervalle de l’index `(source_id, etat)`.

**Scénario à tester.** Plusieurs rattrapages ou annulations de factures consultent simultanément des sources sans fusion active pendant que d’autres transactions insèrent des fusions sur des identifiants voisins.

Des attentes supplémentaires sont possibles. Je n’ai pas établi de cycle d’interblocage certain sur ces seuls parcours.

**Conclusion sur les verrous.** L’interblocage direct précédemment envisagé est traité. Aucun nouvel interblocage certain n’est démontré par cette relecture statique.

## 8. Conditions avant intégration

Je retiens trois actions prioritaires :

1. **Sécuriser l’annulation concurrente du BL** en verrouillant les produits avant le contrôle courant de leur absorption.
2. **Harmoniser les deux états de contrôle des achats** pour empêcher la proposition d’une annulation que le serveur refusera.
3. **Vérifier le contrat mobile V2**, particulièrement la clôture avec refus total et la clôture partielle.

La correction de `pkey`, la séparation rayon/réserve, la compatibilité des anciennes fusions et la restriction à l’officine sont satisfaisantes à la lecture du code.

Relecture exclusivement statique et en lecture seule. `git diff --check 37fd9b37e HEAD -- src/main` ne signale aucune anomalie. Aucun fichier ni aucune donnée n’ont été modifiés. Les essais transactionnels concurrents, les vérifications du schéma physique et les essais sur le mobile installé n’ont pas été exécutés.

NON FUSIONNABLE