# Relecture de l’essai mobile 5.24.0

Relecture statique effectuée conformément aux consignes, sans modification, sans accès à une base et sans ouverture de `D:\CONF`.

**Bilan : trois défauts bloquants compromettent la fiabilité ou la sécurité de l’essai.**

## 1. Fiabilité de la détection

Fichier `outils/essais/essai-reservation-bl-mobile.js`

| Lignes | Gravité | Défaut et scénario concret |
|---|---|---|
| 72–87 | **Bloquante** | Marie perd sa réservation puis la reprend en 200 ms. Les deux lectures montrent Marie sur A. Aucune alerte, alors que le défaut recherché s’est produit. |
| 75–80 | **Élevée** | Marie ferme volontairement le BL puis le rouvre dix secondes après. L’outil déclenche une alerte injustifiée. La fiche considère cette alerte comme bloquante. |
| 59–60, 72–76 | **Élevée** | Le compteur prend tous les événements associés à la référence du BL. Un événement d’une autre nature pendant une libération suivie d’une reprise peut produire un faux `PASSAGE`. |
| 82 | **Élevée** | À exactement 120 secondes, l’outil annonce le BL libre alors que le serveur considère encore le signal vivant. |
| 76 | **Élevée** | Paul expire puis Marie prend le BL sur A entre deux lectures. Sans événement de reprise, l’outil affirme qu’une libération a eu lieu. |
| 114–126 | **Moyenne** | Les simulations espacent généralement les actions de 1,2 seconde. Elles ne démontrent pas la détection des pertes brèves. |

**Références serveur**

- `ReceptionMobileService.java:429,646–653` — signal vivant si son âge est inférieur ou égal à 120 secondes.
- `ReceptionMobileService.java:484–494` — journalisation du remplacement d’un détenteur vivant.
- `ReceptionMobileService.java:498–506` — libération par mise à `NULL` du détenteur et suppression du signal. Le commentaire du script ligne 65 est donc incorrect.

La lecture toutes les 400 ms ne permet pas de garantir l’exhaustivité. Sa période réelle comprend également le temps d’exécution de la requête.

## 2. Sécurité et exhaustivité du retrait

| Fichier et lignes | Gravité | Défaut et scénario concret |
|---|---|---|
| Script, 21–30 et 38–39 | **Bloquante** | `poser()` commence par supprimer les données portant les identifiants réservés. Un BL préexistant `ZZE524-BL1` encore ouvert, sans lot, peut être supprimé sans preuve de son origine. |
| Script, 25–30 et `commun-8788.js:24–25` | **Bloquante** | Un compte indépendant nommé `ZZE524-autre` perd ses sessions, ses rôles, ses événements et son compte à cause du filtre par préfixe. |
| Script, 33–36 | **Élevée** | `restes()` ne contrôle ni `t_reception_explication` ni `t_session_utilisateur`. Un résidu dans ces tables peut coexister avec un résultat de zéro. |
| Script, 38–52, 97–102, 107–108 | **Élevée** | Une erreur pendant la création du deuxième compte survient avant le `try/finally`. Le premier compte peut rester actif. |
| Script, 23–31 | **Élevée** | Si un lot a été saisi, le retrait s’interrompt intégralement. Les comptes privilégiés et leur fichier de mots de passe restent présents. |

Le contrôle préalable du stock est pertinent. Il faut néanmoins distinguer la conservation des données métier de la désactivation des comptes temporaires.

## 3. Correspondance des attendus avec le serveur

Fiche `docs/notices/ESSAI_MOBILE_5.24.0.md`

| Étape | Ligne | Verdict | Justification |
|---|---:|---|---|
| 1 | 39 | Conforme | B est refusé tant que Paul détient une réservation vivante sur A. `ReservationBl.java:64–75,114–119`. |
| 2 | 40 | **Élevée** | La libération dépend de la requête envoyée par l’application. Le serveur ne garantit aucun délai de trois secondes. Si Tiers prend immédiatement le BL, le suivi peut manquer la libération. |
| 3 | 41 | **Élevée** | Marie peut reprendre directement le BL sur A sans libération préalable. Le serveur accepte et journalise ce passage. La fiche omet cette possibilité. `ReceptionMobileService.java:457–470,484–494`. |
| 4 | 42 | **Élevée** | Même problème que l’étape 3, aggravé par la rapidité des répétitions et les limites de l’échantillonnage. |
| 5 | 43 | **Élevée** | L’expiration intervient après 120 secondes depuis le dernier signal, sous réserve d’absence d’autre présence bloquante. La durée de déconnexion relève de l’application. `ReceptionMobileService.java:429` et `ReservationBl.java:64–75`. |
| 6 | 44 | Conforme sous réserve | La quantité et son auteur sont remplacés. Le suivi peut manquer la valeur intermédiaire 10. `OrderServiceImpl.java:3230–3238`. |
| 7 | 45 | **Bloquante pour la validation** | Le serveur accepte une écriture provenant du même terminal, indépendamment de l’utilisateur. Une quantité différée de Paul peut donc remplacer celle de Marie si l’application la transmet. `ReservationBl.java:87–101`, `ReceptionMobileService.java:514–522`, `OrderServiceImpl.java:3230–3238`. |

L’étape 7 reste un test pertinent de la protection assurée par l’application mobile. Cette protection ne peut pas être déduite du serveur.

Autre incohérence, **gravité moyenne**, fiche ligne 35. Demander de fermer le BL entre chaque étape contredit l’enchaînement des étapes 1 et 2, qui exige que Paul se déconnecte avec le BL encore ouvert.

## 4. Secrets dans le dépôt

| Fichier et lignes | Gravité | Constat |
|---|---|---|
| Script, 42–44, 51 | Faible | Les mots de passe définitifs sont générés aléatoirement. Aucun mot de passe définitif en clair dans le script. |
| `src/test/e2e/mobile/commun-8788.js:28–32,40–43` | **Élevée** | Un mot de passe de test fixe est inscrit en clair dans le dépôt. Il est utilisé lors de la création des comptes avant remplacement. Une interruption peut le laisser actif. |
| Script, 17, 51 | **Moyenne** | `ESSAI_DOSSIER` peut désigner un répertoire du dépôt. Aucun contrôle ne l’interdit. |
| Fiche, 28, 53, 61 | Moyenne | Le chemin annoncé diffère du chemin par défaut du script. Sans configuration explicite, l’opérateur peut chercher les comptes ou créer `STOP` au mauvais endroit. |

La recherche ciblée dans les fichiers suivis par Git n’a pas révélé de clé privée ni de jeton correspondant aux motifs recherchés. Elle ne constitue pas une certification exhaustive d’absence de secrets.

## Avis final

**Défavorable en l’état pour valider la mise en officine.**

Corrections prioritaires avant l’essai :

1. Enregistrer les transitions de réservation de manière exhaustive pour détecter les pertes inférieures à 400 ms.
2. Garantir que le retrait ne touche que les données effectivement créées par l’exécution.
3. Supprimer le mot de passe temporaire fixe et sécuriser les créations partielles.
4. Corriger les attendus des étapes 2 à 5 et préciser la responsabilité du client mobile à l’étape 7.

L’outil reste utile pour observer les comportements. Une session sans alerte ne suffit toutefois pas à démontrer que le défaut de réservation a disparu.