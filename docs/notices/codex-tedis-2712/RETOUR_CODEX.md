## Anomalies

**Avis défavorable à la mise en production en l’état.** Deux problèmes prioritaires concernent la conservation des listes et l’import des BL.

### 1. Élevée — Une collecte concurrente peut supprimer les lignes d’une autre collecte

**Préexistante · Prouvée par le code**

- `commun/DepotListes.java:61-68`
- `CollectesListes.java:45-50`
- `ExtranetService.java:427-436`

Deux collectes A et B du catalogue TEDIS démarrent simultanément. B a déjà enregistré 1 000 lignes lorsque A termine. Le nettoyage de A supprime toutes les lignes des autres collectes, y compris celles de B encore en cours.

B poursuit ses insertions et peut être déclarée `COMPLETE` malgré les 1 000 lignes manquantes.

**Correction recommandée** — Exclure les collectes en cours du nettoyage, sérialiser les collectes d’une même liste et contrôler le nombre de lignes réellement enregistrées avant validation.

### 2. Élevée — Les BL générés ne sont pas systématiquement importables dans Prestige

**Incompatibilité introduite par le nouveau flux · Limitation préexistante de l’import · Prouvée**

- `tedis/FichiersTedis.java:69-79`
- `fileupload/FileFormaManager.java:548-553, 796-808`
- `tedis/FichiersTedisTest.java:40-46`

Le nouveau générateur produit notamment cette ligne, explicitement validée par son test :

```text
1;3400000000012;795.5;12;18;1175;L1;20280531;ÉTUI;2
```

Or l’import `TEDIS_2` utilise `Integer.parseInt` pour le prix de cession. La valeur `795.5` provoque une `NumberFormatException`.

L’autre mode TEDIS utilise `BigDecimal.intValue()`, qui tronque le prix à 795. Un prix public vide, également présent dans les données de test, pose aussi problème.

**Correction recommandée** — Harmoniser le traitement des décimales et des valeurs absentes, puis tester les fichiers produits avec le véritable importeur Prestige.

### 3. Élevée — Perte des unités gratuites à l’import

**Préexistante dans l’import, révélée par le nouveau générateur · Prouvée**

- `tedis/FichiersTedis.java:79`
- `fileupload/FileFormaManager.java:548-553, 798-808`

TEDIS fournit les unités gratuites en dixième colonne. Les deux chemins d’import examinés transmettent une quantité gratuite égale à zéro.

Pour un BL comportant 12 unités facturées et 2 gratuites, les 2 gratuites sont perdues à cette étape.

### 4. Moyenne — Une réponse tardive peut rétablir un état de session incohérent

**Préexistante, également présente dans le nouveau chemin TEDIS · Prouvée**

- `commun/TransportExtranet.java:169-185`
- `commun/SessionExtranet.java:162-175, 215-217`
- `ExtranetService.java:175-178`

Une lecture démarre avec un jeton valide. L’administrateur efface la session pendant l’appel HTTP. La réponse arrive ensuite avec un statut 200 et appelle `session.reussite()`.

La session devient alors `VALIDE` alors que son jeton est absent et que `utilisable()` renvoie faux.

Le jeton effacé n’est pas restauré, mais l’état présenté à l’administrateur est erroné.

### 5. Moyenne — Deux lectures simultanées peuvent provoquer des reconnexions inutiles

**Introduite dans le chemin par jeton · Prouvée**

- `commun/TransportExtranet.java:147-164, 195-199`
- `commun/ConnexionExtranet.java:180-203`

Deux lectures constatent simultanément l’absence de jeton. Elles appellent toutes deux `connecter()`. La synchronisation sérialise les connexions, mais la seconde ne revérifie pas si la première a déjà ouvert une session.

De même, une réponse d’expiration concernant un ancien jeton peut effacer un jeton plus récent.

Le risque est une multiplication des authentifications et des refus temporaires du serveur.

### 6. Moyenne — Une ligne de BL sans identifiant peut être enregistrée comme complète

**Introduite · Prouvée**

- `tedis/ListesTedisLecteur.java:279-285`
- `tedis/ListeTedis.java:38-42`
- `ExtranetService.java:619-625`

Un BL contenant ses montants, son numéro et sa date, mais sans `id` exploitable, passe la validation. Son document est enregistré à `null`.

La collecte réussit, mais le téléchargement TXT et CSV de cette ligne est ensuite impossible.

### 7. Moyenne — La migration repose sur une date arbitraire pour distinguer HT et TTC

**Introduite · Risque conditionnel prouvé par le SQL**

- `V9.1.7__tedis_promotions_prix_public.sql:4-7`

La migration supprime uniquement les promotions dont la collecte commence avant le 28 décembre 2026.

Une ancienne version encore utilisée le 28 décembre peut enregistrer des prix HT qui survivront à la migration et seront affichés sous « Public TTC ». Inversement, une collecte du nouveau site réalisée le 27 décembre sera supprimée.

La requête est bien idempotente et limitée aux deux listes demandées. C’est le critère temporel qui fragilise la distinction.

## Autres contrôles

| Contrôle | Conclusion de la relecture statique |
|---|---|
| Ubipharm, Copharmed, DPCI, Mayité | Aucune régression identifiée dans les modifications examinées |
| Mot de passe, jeton, clé | Aucune fuite directe identifiée dans les journaux ou réponses publiques examinés |
| Opérations TEDIS | Liste fermée d’opérations de lecture |
| Identifiants refusés | Empreinte mémorisée pour les refus reconnus |
| Boucle de connexion | Une seule reconnexion par appel, hors problème de concurrence signalé |
| Pagination du catalogue | Contrôle du total, des doublons, des pages vides et des limites |
| Ordre des colonnes | Compatibilité apparente conservée, avec le changement HT/TTC annoncé |
| Fichiers TXT et CSV | Tests de génération présents, couverture insuffisante de l’import réel |
| Migration | Idempotence et périmètre conformes, réserve sur la date |

## Périmètre et limites

J’ai relu la branche `PRES-/tedis-nouveau-site-2712` par comparaison avec `origin/integration/recette-2026-10-29`, ainsi que les dépendances pertinentes du cache et de l’import.

**Lecture seule respectée.** Aucun fichier modifié, aucune migration exécutée, aucun appel au site TEDIS. Les conclusions reposent sur l’analyse statique du code et des tests existants. Je n’ai pas exécuté la suite de tests ni reproduit les scénarios sur une base réelle.