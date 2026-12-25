# Contre-vérification du commit `0459716ae`

**Avis défavorable à la fusion en l’état.** Le rejeu historique corrige les cinq scénarios précis de N12 à N16, sous certaines hypothèses. J’ai cependant identifié trois régressions suffisamment importantes pour bloquer la fusion, dont une sur les anciennes factures et une sur les factures nouvellement enregistrées.

Relecture exclusivement statique de `RETOUR_CODEX_4.md`, du commit HEAD, de son parent et des chemins métier associés. **Aucun fichier modifié, aucun test lancé.** Les résultats chiffrés ci-dessous sont déduits du code.

Pour alléger les références, `LivreNonFactureService.java` et `LivreNonFacture.java` se trouvent dans `src/main/java/rest/service/impl/achats/`.

## 1. Verdict sur N12 à N16

| Réf. | Verdict | Justification |
|---|---|---|
| N12 | **Corrigé** | Le rejeu réintroduit l’entrée de C avec un stock initial nul. Le PMP reste à 140 après annulation de A. `LivreNonFactureService.java:624-640`, `LivreNonFacture.java:149-173`. |
| N13 | **Corrigé** | B est recalculée en une seule opération pour ses deux boîtes. PMP de 101, sans double arrondi. `LivreNonFacture.java:155-156,163-173`. |
| N14 | **Corrigé** | La fiche est restaurée puis B est réappliquée, même avec un prix différent. PMP de 115, PAF et PAT de 130. `LivreNonFactureService.java:696-723`. |
| N15 | **Corrigé** | L’entrée à 200 avec stock initial nul efface l’effet de A dans les deux simulations. PMP de 200. `LivreNonFactureService.java:624-635`, `PmpReception.java:29-38`. |
| N16 | **Corrigé pour le cycle signalé** | Les lignes puis les fiches triées sont verrouillées avant les opérations. La seconde annulation attend désormais la fiche avant de prendre le verrou sur sa propre opération. `LivreNonFactureService.java:727-758,771-775`. |

Ces verdicts concernent les reproductions exactes du quatrième retour, avec des données enregistrées par la nouvelle version et des événements suffisamment espacés. La généralisation reste incomplète.

---

# 2. Nouveaux défauts et risques résiduels

## Synthèse

| Réf. | Défaut | Gravité | Origine | Réalisme en officine |
|---|---|---|---|---|
| N17 | Stock historique inventé par la migration | Critique | Introduit | Fort si version précédente déployée |
| N18 | Boîte disponible écartée lorsque le BL récent est facturé en premier | Élevée | Introduit | Fort |
| N19 | Une nouvelle entrée au même prix perd son effet sur la fiche | Élevée | Introduit pour le transfert d’historique | Fort |
| N20 | Entrée à la même seconde que la première facture ignorée | Élevée | Introduit dans le rejeu | Possible |
| N21 | Corrections mélangées entre emplacements | Élevée | Préexistant, reproduit par le rejeu | Fort en multi-emplacements |
| N22 | Modification manuelle partielle de la fiche écrasée | Moyenne | Préexistant | Fort |
| N23 | Rejeu d’une réception différent du calcul réel lorsque le PMP est nul | Moyenne | Introduit | Rare |
| N24 | Interblocage résiduel par mise à jour avec jointures | Élevée, conditionnelle | Nouveau chemin | Possible |

## N17 — La migration fabrique un stock historique incorrect

**Critique — introduit par ce commit.**

**Fichiers**

- `src/main/resources/db/migration/V9.0.9__livre_non_facture_recalcul.sql:7-10`
- `LivreNonFactureService.java:612-640`
- `LivreNonFacture.java:155-156`

La migration utilise le nombre de boîtes corrigées comme stock historique.

```sql
SET stock = valorisees, presentes = valorisees
```

Or une boîte corrigée sur dix boîtes en stock ne signifie pas qu’il y avait une seule boîte en stock.

### Scénario

Avant migration, dix boîtes en stock, PMP de 100.

| Étape | Stock | PMP |
|---|---:|---:|
| Situation initiale | 10 | 100 |
| Facture A, une boîte prévue à 100, facturée à 150 | 10 | 105 |
| Migration V9.0.9 | 10 | 105 |
| Annulation de A | 10 | **55** |

La facture historique contient initialement :

- `valorisees = 1`
- `pmp_avant = 100`
- `pmp_apres = 105`

La migration ajoute `stock = 1` et `presentes = 1`.

Le rejeu calcule alors :

```text
Avec A = (1 × 100 + 50) / 1 = 150
Sans A = 100

PMP final = 105 - 150 + 100 = 55
```

**Attendu : 100. Obtenu : 55.**

La valeur du stock passe à 550 au lieu de 1 000.

L’ancienne implémentation aurait reconnu la continuité du PMP et retiré l’écart mémorisé de 5. Elle aurait rendu 100.

### Deuxième variante

Les anciennes opérations sans boîte valorisée avaient généralement `pmp_avant = NULL`, conformément au code du parent, lignes 541-546.

La migration leur attribue un stock nul, mais `recalculerPrixMoyen` les exclut aussi par `p.pmp_avant IS NOT NULL`.

Elles ne pourront donc pas récupérer de boîte lorsque l’annulation d’une facture antérieure en libère une.

**Réalisme : très élevé dès qu’une base contient des opérations créées par la version précédente.** Sans données antérieures en production, l’impact immédiat disparaît, mais la migration reste incorrecte.

**Bloquant.**

---

## N18 — Un BL récent facturé en premier empêche la correction du BL ancien

**Élevée — introduit par ce commit.**

**Fichiers**

- `LivreNonFactureService.java:537-547,576-583`
- `LivreNonFacture.java:87-88,155-156,168-169`

Le nouveau calcul combine deux restrictions :

1. le minimum historique du stock depuis l’entrée de la ligne ;
2. toutes les boîtes corrigées par les factures enregistrées depuis cette entrée.

La seconde restriction peut soustraire des boîtes qui ne faisaient pas partie du minimum historique.

### Scénario sans aucune vente

| Étape | Stock | PMP |
|---|---:|---:|
| BL A, une boîte à 100 | 1 | 100 |
| BL B, une boîte à 100 | 2 | 100 |
| Facture B à 140 | 2 | 120 |
| Facture A à 120 | 2 | **120** |

Pour A, si le mouvement d’entrée de A est inclus dans le minimum historique :

```text
stock = 2
presentes = MIN(1, 2) = 1
deja = 1, provenant de B

valorisees = min(1, 1 - 1) = 0
```

A ne corrige aucune boîte alors que les deux boîtes sont encore présentes.

**Attendu :**

```text
(100 + 100 + 40 + 20) / 2 = 130
```

**Obtenu : 120.**

Cette reproduction dépend de l’inclusion du mouvement initial de A dans `presentes`, puisque `n.updated_at` est écrit après les mouvements d’entrée.

### Variante indépendante de cette condition temporelle

- BL A de deux boîtes à 100.
- Vente d’une boîte, à un instant ultérieur.
- BL B d’une boîte à 100.
- Facture B à 140.
- Facture A portant sur une boîte à 120.

Le minimum historique de A est incontestablement de 1. Il reste exactement une boîte de A et une boîte de B.

Le même calcul aboutit pourtant à zéro boîte corrigée pour A.

L’ancienne version utilisait directement `stock - deja`, soit `2 - 1 = 1`, et obtenait correctement 130.

### Conséquence sur l’annulation

Si B est annulée, A récupère une boîte lors du rejeu.

```text
Avec B et A = 120
Sans B = 110
PMP final = 120 - 120 + 110 = 110
```

Le résultat après annulation est correct dans cet exemple. L’état intermédiaire avant annulation était faux.

**Réalisme : très élevé.** Les factures fournisseurs peuvent arriver dans un ordre différent de celui des livraisons.

**Bloquant, car cette régression touche la facturation normale.**

---

## N19 — Une nouvelle réception au même prix est confondue avec une ancienne correction

**Élevée — nouveau défaut du transfert d’historique de fiche.**

**Fichiers**

- `LivreNonFactureService.java:684-700`
- `CommandeServiceImpl.java:514-540`

Lorsque le PAF courant diffère du prix de la facture annulée, `rendreFiche` recherche les factures suivantes ayant pris ce prix comme PAF de départ. Il remplace leur état initial par celui de la facture annulée.

Il ne vérifie pas si une nouvelle livraison a réaffirmé ce prix entre les deux.

### Scénario

Même produit, même grossiste, une boîte par BL.

| Étape | PMP | PAF | PAT |
|---|---:|---:|---:|
| BL A à 100 | 100 | 100 | 100 |
| Facture A à 120 | 120 | 120 | 120 |
| Nouveau BL B prévu à 120 | 120 | 120 | 120 |
| Facture B à 140 | 130 | 140 | 140 |
| Annulation de A | 120 | 140 | 140 |
| Annulation de B | 110 | **100** | **100** |

Lors de l’annulation de A :

- le PAF courant vaut 140 ;
- B possède `fiche_paf = 120` ;
- le code remplace le `fiche_paf` de B par 100.

Lors de l’annulation de B, il restaure donc 100.

**Attendu : PAF et PAT de 120**, puisque la dernière livraison B fixe elle-même ce prix, indépendamment de la facture A.

**Obtenu : 100.**

Le PMP final de 110 est correct pour les deux entrées à 100 et 120. La fiche et potentiellement le prix grossiste sont faux.

L’ancien code ne transférait pas cet historique dans cette situation. B aurait conservé son état initial de 120.

**Réalisme : fort.** Une nouvelle commande est fréquemment établie au dernier prix d’achat connu.

**Bloquant.**

---

## N20 — Événements à la même seconde

**Élevée — introduit dans le rejeu.**

**Fichiers**

- `LivreNonFactureService.java:624-630,645-655`
- `LivreNonFactureService.java:189-195,576-583`
- `V9.0.8__livre_non_facture.sql:43`
- `MouvementProduitImpl.java:215`

La requête des entrées utilise :

```sql
AND h.createdAt > ?3
```

La méthode `etapes` annonce pourtant que l’entrée est traitée en premier en cas d’égalité.

Une entrée exactement à l’instant de la première facture est déjà éliminée avant cette méthode.

### Scénario

Les instants enregistrés en base sont identiques pour les étapes 2 et 3.

| Étape | Opération | Stock | PMP |
|---|---|---:|---:|
| 1 | BL A à 100 | 1 | 100 |
| 2 | Facture A à 120 | 1 | 120 |
| 3 | BL B à 200 | 2 | 160 |
| 4 | Annulation de A | 2 | **140** |

L’entrée de B est ignorée par la requête.

```text
Avec A = 120
Sans A = 100
PMP final = 160 - 120 + 100 = 140
```

**Attendu :**

```text
(100 + 200) / 2 = 150
```

**Obtenu : 140.**

Avec une vente complète entre A et B, le même défaut peut reproduire N15 et donner 180 au lieu de 200.

### Autre ambiguïté

Les entrées sont triées uniquement par `h.createdAt`. Deux entrées de même horodatage n’ont aucun départage déterministe dans cette requête.

L’ordre auto-incrémenté des opérations de facturation ne fournit pas un ordre commun aux mouvements de stock et aux factures.

**Réalisme : possible**, particulièrement avec deux postes, des traitements automatisés ou des dates enregistrées à la seconde. La fréquence dépend de la précision effective de `HMvtProduit.createdAt`.

---

## N21 — Plusieurs emplacements partagent le compteur des boîtes corrigées

**Élevée — préexistant, conservé dans le nouveau rejeu.**

**Fichiers**

- `LivreNonFactureService.java:57-60,502-506,515-516,537-544,576-583,612-630`
- `LivreNonFacture.java:168-169`

Le stock et son minimum sont calculés par emplacement. Les corrections déjà effectuées sont comptées pour le produit entier.

### Scénario

- Emplacement 1, BL A d’une boîte à 100.
- Emplacement 2, BL B d’une boîte à 100.
- Les deux entrées précèdent les factures.
- A est facturée à 120.
- B est facturée à 130.

Pour A :

```text
stock local = 1
deja = 0
valorisees = 1
```

Pour B :

```text
stock local = 1
presentes = 1
deja = 1, provenant de l’emplacement 1
valorisees = 0
```

**Attendu : une boîte corrigée dans chaque emplacement.**

**Obtenu : une seule boîte corrigée sur les deux.**

Le rejeu reproduit cette confusion, puisqu’il n’enregistre aucun emplacement dans `Etape`.

Le PMP est porté par une fiche produit commune. Si la règle métier recherchée est un PMP global pondéré sur les deux stocks, le résultat attendu serait 125. Le service actuel applique des dénominateurs locaux à cette fiche commune.

Je considère donc le défaut d’attribution des boîtes comme établi. La valeur exacte du PMP attendu nécessite de confirmer la convention multi-emplacements de l’application.

**Réalisme : fort pour une officine avec magasin, réserve ou dépôts distincts.**

---

## N22 — Une modification manuelle partielle de la fiche est perdue

**Moyenne — préexistant.**

**Fichier :** `LivreNonFactureService.java:680-700`.

La protection contre une modification extérieure repose exclusivement sur le PAF.

### Scénario

| Étape | PAF | PAT | Marque |
|---|---:|---:|---:|
| Fiche initiale | 100 | 95 | 30 |
| Facture A | 120 | 120 | 20 |
| Modification manuelle du PAT et de la marque | 120 | 115 | 25 |
| Annulation de A | 100 | **95** | **30** |

Le PAF est toujours égal à 120. Le code restaure donc les trois anciennes valeurs.

**Attendu si les modifications manuelles doivent être conservées :** PAT de 115 et marque manuelle de 25, ou application d’une règle explicite de recalcul de la marque.

**Obtenu :** écrasement des deux modifications.

À l’inverse, une modification manuelle du PAF à 135 est bien conservée immédiatement, puisque la condition de la ligne 684 empêche sa restauration directe.

**Réalisme : fort** si les utilisateurs peuvent modifier séparément ces champs.

---

## N23 — Le rejeu ne reproduit pas le repli sur le PAF lorsque le PMP vaut zéro

**Moyenne — introduit par ce commit.**

**Fichiers**

- `CommandeServiceImpl.java:1007-1011`
- `LivreNonFacture.java:149-153`
- `PmpReception.java:29-38`

La réception réelle utilise le PAF lorsque le PMP précédent est nul ou négatif.

Le rejeu transmet directement le PMP, même lorsqu’il vaut zéro.

### Scénario

- Une boîte en stock avec PMP de 0 et PAF de 100.
- Facture A avec un écart de +20.
- Nouvelle entrée d’une boîte à 200.

Avec A :

```text
PMP après A = 20
PMP après réception = (20 + 200) / 2 = 110
```

Sans A, le chemin réel de réception aurait utilisé le PAF de 100 :

```text
PMP attendu = (100 + 200) / 2 = 150
```

Le rejeu sans A calcule :

```text
(0 + 200) / 2 = 100
```

L’annulation donne donc :

```text
110 - 110 + 100 = 100
```

**Attendu : 150. Obtenu : 100.**

**Réalisme : faible mais possible**, notamment sur des données anciennes, des régularisations ou des stocks valorisés à zéro.

---

## N24 — Risque résiduel d’interblocage par les jointures de restauration de fiche

**Élevée, conditionnelle — nouveau chemin introduit.**

**Fichier :** `LivreNonFactureService.java:686-693,752-758,912-927`.

L’ordre principal a bien été amélioré. Il reste cependant une mise à jour avec plusieurs jointures dans `rendreFiche`, exécutée après acquisition du verrou produit.

### Scénario possible

Deux lignes A et B du même produit, sur deux BL distincts.

- Facture A ayant changé le PAF de 100 à 120.
- Facture ultérieure B ayant changé le PAF de 120 à 140.
- B dispose encore de boîtes à régulariser.

| Transaction 1 — annulation de A | Transaction 2 — facturation ou reprise de B |
|---|---|
| Verrouille la ligne A | |
| Verrouille la fiche produit | |
| | Verrouille B, son détail et son BL dans `lire` |
| | Attend la fiche produit |
| Exécute le `UPDATE ... JOIN` recherchant B | |
| Peut attendre une ligne jointe détenue par T2 | Attend toujours la fiche |

Le cycle dépend des verrous effectivement acquis par InnoDB sur les tables jointes, du plan d’exécution et du niveau d’isolation.

**Je ne le classe pas comme interblocage systématiquement démontré.** Une confirmation nécessiterait l’observation des verrous en base, qui dépasse cette relecture statique.

Le risque est suffisamment précis pour justifier une vérification avant de garantir l’absence d’interblocage.

---

# 3. Vérifications complémentaires demandées

## Ordre des verrous

| Opération | Ordre observé |
|---|---|
| `facturer` | Lignes non facturées, BL, détails et commandes par jointure → grossistes triés → fiches triées → création de la facture et opérations |
| `reprendre` | Même chemin `lire` → fiches triées → stocks verrouillés |
| `annulerFacture` | Identification dans une transaction séparée → lignes triées → fiches triées → pièce de facturation → opérations |
| Entrée d’un BL | Lecture des fiches et stocks suivis → modifications → `flush` → mise à jour des lignes non facturées |

**Références :** `LivreNonFactureService.java:448,727-775,816-834,900-927` et `CommandeServiceImpl.java:353-376,514-545,586-588`.

### Annulation contre annulation

Le cycle précis de N16 est supprimé. La seconde annulation ne détient plus son opération avant d’attendre la fiche commune.

### Annulation contre facturation ou reprise

L’ordre principal est cohérent sur les lignes non facturées et les fiches. La réserve concerne les jointures tardives de N24.

### Annulation contre entrée d’un BL

L’entrée écrit les fiches avant de mettre à jour les lignes non facturées. L’ordre apparent est donc inversé.

Toutefois, une facture annulable appartient normalement à un BL déjà entré. Une nouvelle livraison du même produit possède une autre ligne non facturée. Je n’ai pas établi de cycle direct certain entre ces deux seules opérations dans le parcours métier normal.

Les entités `TFamille` et `TFamilleStock` possèdent également un champ `@Version`, respectivement aux lignes 314 et 71. Une concurrence avec une réception peut donc provoquer un conflit optimiste.

**Pas de nouveau défaut certain supplémentaire démontré sur ce point.**

## Facture comportant plusieurs lignes du même produit

`LivreNonFactureService.java:488-493,786-800`.

Le traitement est correct dans le cas ordinaire.

Exemple avec deux lignes X du même produit et une ligne Y d’un autre produit :

| Ligne | Stock | PMP initial | Prix prévu | Prix facturé | PMP après |
|---|---:|---:|---:|---:|---:|
| X1 | 2 | 100 | 100 | 120 | 110 |
| X2 | 2 | 110 | 100 | 140 | 130 |
| Y | 1 | 200 | 200 | 230 | 230 |

À l’annulation :

- toutes les opérations de la pièce sont marquées annulées avant le traitement ;
- les lignes sont parcourues dans l’ordre inverse ;
- `familles.remove(...)` garantit un seul rejeu du PMP par produit ;
- les deux opérations X sont exclues ensemble.

Résultat attendu et obtenu dans ce cas : X revient à 100, Y à 200.

**Aucune double soustraction du PMP démontrée.** Le défaut N18 reste applicable lorsque l’ordre des lignes et les minima historiques provoquent une mauvaise attribution dès la facturation.

## Unités gratuites

`CommandeServiceImpl.java:465-492,1007-1017`, `LivreNonFactureService.java:625-628,671-672`, `PmpReception.java:29-38`.

Dans le cas nominal :

- une boîte à 100 ;
- facture A à 120 ;
- réception de trois boîtes à 150, dont une gratuite.

Avec A :

```text
(120 + 2 × 150) / 4 = 105
```

Sans A :

```text
(100 + 2 × 150) / 4 = 100
```

L’annulation restitue bien 100.

**Aucun défaut arithmétique démontré lorsque les UG du détail correspondent aux UG réellement entrées.**

Il existe toutefois une fragilité : la réception utilise la somme des UG des lots, tandis que le rejeu relit `d.int_QTE_UG` dans le détail du BL. Cette valeur ne constitue pas nécessairement une photographie immuable de la réception.

Une différence entre ces deux sources peut fausser les arrondis. Je ne retiens pas cette possibilité comme régression certaine sans établir un parcours métier normal permettant cette divergence.

## Plusieurs grossistes

`LivreNonFactureService.java:452-457,559-570,686-723`.

Deux factures distinctes de grossistes différents peuvent concerner le même produit.

Dans le cas simple :

- grossiste G1 à 100, grossiste G2 à 100 ;
- facture A de G1 à 120 ;
- facture B de G2 à 130 ;
- annulation de A.

Le nouveau parcours restaure G1 à 100 et peut appliquer B sur G2 à 130. La fiche commune prend 130.

**Ce cas est correctement amélioré.**

En revanche, le transfert d’historique de la ligne 691 est limité au même grossiste, alors que le PAF de la fiche est commun. Des chaînes de corrections entre grossistes nécessitent de distinguer l’historique de la fiche commune de celui de chaque tarif fournisseur.

Je n’ai pas établi de nouvelle régression certaine indépendante de N19 pour le parcours simple à deux grossistes.

---

# 4. Limites des contrôles ajoutés dans HEAD

Le nouveau test de cohérence constitue une amélioration, particulièrement pour les ordres d’annulation.

Il partage néanmoins plusieurs hypothèses avec l’algorithme contrôlé :

- les historiques générés disposent des stocks nécessaires ;
- les événements sont ordonnés artificiellement ;
- le nombre de boîtes déjà corrigées est déterminé selon la même logique temporelle ;
- les données historiques ne proviennent pas d’une migration réelle.

Le contrôle peut donc valider la cohérence interne du rejeu tout en laissant passer N17 et N18.

Le script d’intégration ajouté utilise par ailleurs un emplacement déterminé et des données préparées. Sa couverture ne permet pas de conclure pour les bases migrées et les emplacements multiples.

Je n’ai exécuté aucun de ces contrôles.

# 5. Avis sur la fusion

**Je recommande de bloquer la fusion sur N17, N18 et N19.**

| Priorité | Correction attendue |
|---|---|
| 1 | Ne plus assimiler le stock historique au nombre de boîtes valorisées. Prévoir un traitement compatible avec les anciennes opérations. |
| 2 | Corriger l’attribution des boîtes lorsque les factures arrivent dans un ordre différent des BL. |
| 3 | Préserver les changements de fiche établis par une nouvelle réception, y compris lorsque le prix est identique à celui d’une ancienne facture. |
| 4 | Définir un ordre chronologique commun et déterministe entre entrées et factures. |
| 5 | Vérifier les verrous des mises à jour avec jointures et préciser la règle multi-emplacements. |

Le progrès par rapport à `317dac10b` est réel. Le rejeu traite correctement les arrondis successifs et les ruptures de stock dans les scénarios historiques complets.

Le point le plus préoccupant reste **N18**, car il affecte une utilisation courante sur une base entièrement neuve, sans concurrence, sans migration, sans unité gratuite et sans annulation préalable. Une simple inversion de l’ordre de réception des factures suffit.

**Conclusion : N12 à N16 corrigés dans leurs reproductions initiales, mais fusion déconseillée en l’état.**