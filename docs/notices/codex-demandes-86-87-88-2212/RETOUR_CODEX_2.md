# Seconde relecture — demandes 86, 87 et 88

Commit `100612988` uniquement. Relecture statique en lecture seule, sans construction, sans test et sans accès à une base.

**Le défaut bloquant d’écriture identifié lors de la première relecture est corrigé.** Il reste plusieurs réserves sur la capacité des tests à démontrer cette correction.

## 1. Demande 88 — Écriture et concurrence

### Favorable — défaut bloquant corrigé

**`ReceptionMobileService.java:484-507`**

L’enchaînement précédemment signalé est désormais correctement traité.

1. B commence une écriture et crée son instantané.
2. A réserve le BL et valide.
3. B obtient le verrou partagé et observe la réservation de A.
4. B décide directement du refus avec les valeurs verrouillées.
5. B retourne 409 sans atteindre `addBonItemCheckedQuantity`.

L'ancien instantané ne peut plus annuler le refus.

Dans l'ordre inverse, le verrou partagé doit empêcher la prise de réservation jusqu'à la fin de la transaction d'écriture, sous les hypothèses transactionnelles de la première relecture.

Je n'identifie plus d'enchaînement permettant à un autre utilisateur d'écrire malgré une réservation vivante validée, pour une ligne restant rattachée au même BL.

### Verrous et interblocages

**`ReceptionMobileService.java:387-401,436-471,487-505`**

- Réservation et libération conservent le même ordre logique d'accès aux tables.
- Les deux nouvelles lectures des noms sont ordinaires, sans verrou explicite.
- Aucun nouveau cycle d'interblocage certain identifié.
- Les risques liés à la purge et aux présences concurrentes restent préexistants. Le nouveau test ne permet pas encore de les écarter.

### Mineur — introduit — renseignements du 409 potentiellement anciens

**`ReceptionMobileService.java:498-503,525-529`**

Les identifiants et `depuis` proviennent bien de la lecture verrouillante. Les noms proviennent de deux lectures ordinaires susceptibles de réutiliser l'ancien instantané.

Scénario : B commence son écriture, A fait enregistrer le nom de son appareil puis réserve et valide. B refuse correctement l'écriture, mais peut retourner `nomAppareil: null` malgré le nom désormais enregistré.

L'exclusivité reste garantie.

### Valeurs nulles et réponse 409

**`ReceptionMobileService.java:487-503,525-529`**

| Cas | Conclusion |
|---|---|
| Réservation libérée avec utilisateur et appareil à `NULL` | Exclue par la jointure. |
| Appareil sans nom | `nomAppareil` explicitement à `null`. |
| Utilisateur introuvable | Nom ramené à une chaîne vide. |
| `depuis` nul | Ramené à une chaîne vide. |
| Tableau de cinq éléments transmis à `occupe` | Correct, seuls les indices 0 à 4 sont utilisés. |

Le 409 conserve `success`, `code`, `msg`, `utilisateurId`, `utilisateur`, `appareil`, `nomAppareil` et `depuis`.

**Aucune anomalie bloquante identifiée sur sa construction.**

L'acceptation volontaire du même utilisateur sans appareil est exclue des anomalies conformément à la consigne.

## 2. DELETE presence — appareil en paramètre d'URL

**`test-demande88-reservation-2212.js:59-65,113-124`**  
**`ReceptionMobileService.java:461-475`**

Les appels utilisent bien `DELETE .../presence?appareil=...`. Le service limite la libération au couple utilisateur et appareil.

**Réserve importante — préexistante au dernier commit.** Malgré son intitulé, ce commit ne modifie ni la ressource REST ni la construction de ces appels DELETE. Ils étaient déjà présents dans son parent.

Le diff permet donc de constater l'utilisation du paramètre côté test, mais pas de certifier la déclaration `@QueryParam` côté serveur sans sortir du périmètre demandé.

Scénario à distinguer : une route ignorant le paramètre pourrait retourner 200 sans libérer. Le contrôle de reprise immédiate par le collègue devrait détecter ce défaut si la réservation initiale est effectivement établie.

**Mineur — préexistant.** Les valeurs sont concaténées sans `encodeURIComponent`. Les empreintes utilisées par les tests ne sollicitent pas les caractères réservés d'URL.

## 3. Tests — demande 88

### Important — introduit — le nouveau cas de course n'est pas déterministe

**`test-demande88-reservation-2212.js:185-195`**  
**`commun-8788.js:18-19`**

**Oui, il échoue sur l'ancien code si l'ordonnancement attendu est effectivement obtenu.**

La transaction auxiliaire verrouille la réservation, attend, insère le signal et valide. Si B a déjà créé son instantané avant cette validation, l'ancien code devrait écrire et retourner 202. Le nouveau doit retourner 409.

Toutefois, `SLEEP(3)`, l'attente de 1 200 ms et `attente > 500` ne prouvent pas cet ordonnancement.

Scénario de faux vert sur l'ancien code :

1. La requête HTTP de B est retardée avant sa première lecture SQL.
2. A valide sa réservation.
3. B crée son instantané après cette validation.
4. L'ancien code retrouve A dans ses deux lectures et retourne 409.
5. La durée HTTP dépasse 500 ms. Le test réussit.

Une synchronisation attestant que B attend réellement le verrou avant la validation de A rendrait ce cas probant.

### Important — introduit — les erreurs des GET concurrents ne font pas échouer le test

**`test-demande88-reservation-2212.js:97-110`**

Les réponses GET différentes de 200 alimentent `codes`, mais aucune assertion n'exige leur absence.

Scénario : les 120 lectures retournent 500 pendant que les réservations fonctionnent correctement. `unSeul` et `coherents` atteignent 40. Les deux contrôles réussissent.

C'est un faux vert certain dans la logique du test, particulièrement gênant pour la recherche d'interblocages liés à la purge.

### Important — préexistant — les 40 courses ordinaires ne prouvent toujours pas l'ordre

**`test-demande88-reservation-2212.js:173-184`**

Une écriture 202 enregistrée après la validation de la réservation reste acceptée par cette boucle. Le nouveau cas ciblé améliore la couverture, sous la réserve de synchronisation précédente.

### Mineur — introduit — contrôle incomplet du nouveau 409

**`test-demande88-reservation-2212.js:193-194`**

Le nouveau cas vérifie plusieurs renseignements, mais pas `success`, `code`, `utilisateurId`, le message exact ni la concordance de `depuis` avec la base.

Un 409 partiellement incorrect pourrait passer ce contrôle. Les autres cas couvrent une partie de ces champs.

## 4. Tests — demande 86

### Favorable — risque important corrigé

**`test-demande86-recherche-2212.js:15-20,63-67`**

Le test ne modifie plus une fiche produit existante. Une interruption ne peut donc plus laisser son nom ou sa description altérés par ce scénario.

### Important — introduit — faux vert sur les lignes de BL et les commandes passées

**`test-demande86-recherche-2212.js:68-78`**

- Pour les lignes de BL, seuls le total et le nombre de résultats sont vérifiés.
- Pour les commandes passées, le cas positif accepte tout total supérieur ou égal à un dès lors que la commande attendue figure dans la réponse.
- Le cas négatif des commandes passées vérifie uniquement `pb.total`.

Scénario : la recherche retourne la mauvaise ligne de BL, ou retourne toutes les commandes passées pour une recherche positive. Le test peut réussir.

### Mineur — introduit — couverture dépendante des données du poste

**`test-demande86-recherche-2212.js:16,67`**

Le produit sélectionné doit comporter une apostrophe, mais aucun espace ni point d'interrogation n'est exigé.

Scénario : le produit retenu s'appelle `L'OREAL`. `NOM.replace(' ', '%')` n'introduit aucun `%`. La couverture du joker disparaît silencieusement. Le cas explicite avec `?` a également disparu.

Par ailleurs, une recherche correspondant à plus de 50 commandes peut provoquer un faux échec puisque la longueur de la première page est comparée au total général.

## 5. Tests — demande 87

### Favorable — contrôles renforcés

**`test-demande87-messagerie-2212.js:74-77,86-101`**

Les 60 envois doivent désormais annoncer leur réussite. Le cas zéro destinataire exige aussi un message métier identifiable. Ces deux corrections répondent aux défauts précédemment relevés.

### Important — préexistant, partiellement corrigé — refus des emoji

**`test-demande87-messagerie-2212.js:50-54`**

Le message exigé reste générique. Il ne démontre pas que l'échec provient de l'encodage.

Scénario : une régression interne provoque le même message générique et aucune insertion. Le test attribue quand même l'échec à l'encodage du poste.

### Mineur — préexistant — zéro destinataire sans preuve d'absence d'insertion

**`test-demande87-messagerie-2212.js:74-77`**

Lorsque `e.j.id` est absent, `ecrites` vaut automatiquement zéro.

Scénario : un message est inséré à tort sans destinataire, puis le serveur renvoie le refus attendu sans identifiant. Le contrôle réussit.

## 6. Réserves communes aux trois suites

| Gravité | Fichier et lignes | Origine et scénario |
|---|---|---|
| Important | Tests 86 `:79-80`, 87 `:113-114`, 88 `:200-201` | Préexistant, partiellement corrigé. Un journal inexistant échoue désormais, mais un fichier existant vide, inactif ou renouvelé peut encore produire un faux vert. |
| Important | `commun-8788.js:24-26`, tests 86 `:17-22`, 87 `:19-30`, 88 `:33-38,54` | Préexistant. Les suppressions par préfixe avant le bilan initial peuvent toujours effacer des données antérieures sans que le bilan le détecte. |
| Mineur | Tests 86 `:84`, 87 `:112`, 88 `:199` | Préexistant. L'égalité des nombres de lignes ne garantit pas l'identité du contenu avant et après. |

## Avis

**Avis favorable sur la correction fonctionnelle de l'écriture 88.** Je ne retrouve plus le contournement bloquant lié à l'ancien instantané.

**Avis favorable avec réserves sur le commit dans son ensemble.** Avant de considérer la non-régression concurrente comme démontrée, je corrigerais prioritairement deux points :

1. Rendre déterministe le nouveau cas de course et vérifier qu'il échoue sur l'ancienne implémentation.
2. Faire effectivement échouer le test sur toute erreur des GET concurrents.

La prise en compte du paramètre DELETE côté serveur reste à confirmer hors de ce seul commit. Aucun nouveau défaut fonctionnel bloquant n'a été identifié dans les cinq fichiers modifiés.