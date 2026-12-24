# Seconde relecture de l’essai mobile 5.24.0

Relecture statique effectuée conformément aux consignes, en lecture seule, sans accès à une base et sans ouverture de `D:\CONF`.

**Bilan — Les corrections améliorent sensiblement l’outil, mais deux défauts bloquants subsistent concernant la détection des pertes et la sécurité du retrait.**

## 1. Fiabilité de la détection

Fichier `outils/essais/essai-reservation-bl-mobile.js`

| Lignes | Verdict | Gravité | Constat et scénario concret |
|---|---|---|---|
| 64–70, 94 | **Non réglé** | Bloquante | Marie ouvre le BL à 10:00:00,100, le perd à 10:00:00,400 et le reprend à 10:00:00,600. Les deux valeurs de `depuis` sont identiques à la seconde près. Aucune alerte. |
| 90, 94 et fiche 57–58 | Réglé | — | Une fermeture volontaire suivie d’une réouverture est désormais explicitement distinguée d’un défaut dans la fiche. |
| 67 | Réglé | — | Le compteur filtre désormais les descriptions correspondant aux reprises sur le même terminal. |
| 92–93 | Réglé | — | À exactement 120 secondes, la réservation reste considérée comme vivante, conformément au serveur. |
| 85–86 | **Non réglé** | Élevée | À 119 secondes, Paul libère volontairement le BL et Marie le reprend immédiatement. Le suivi annonce une expiration qui n’a jamais eu lieu. |
| 135, 138 | Réglé | — | Deux simulations enchaînent désormais fermeture et réouverture sans pause intermédiaire. Leur couverture reste incomplète. |
| 73–74 | **Non réglé** | Faible | Le commentaire affirme toujours que la réservation devient vide uniquement par `DELETE`. Le serveur met ses deux champs à `NULL`. |

### Pourquoi la perte brève reste invisible

La correction fondée sur `depuis` est pertinente, mais sa précision est insuffisante.

- `V7.1.3__reception_mobile.sql:97` déclare `depuis DATETIME`, sans fractions de seconde.
- `ReceptionMobileService.java:396–400` utilise `NOW()`, également sans fractions de seconde.
- Le script, ligne 94, compare uniquement les deux valeurs de `depuis`.

La simulation ligne 138 laisse environ 1,2 seconde entre la première ouverture de Marie et sa perte. Elle évite donc précisément le scénario dans lequel les deux ouvertures appartiennent à la même seconde.

## 2. Sécurité et exhaustivité du retrait

Même fichier.

| Lignes | Verdict | Gravité | Constat et scénario concret |
|---|---|---|---|
| 23–35, 42–44, 150 | **Non réglé** | Bloquante | `poser()` refuse désormais une collision. Cependant, `retirer` reste directement exécutable sans preuve d’origine. Un BL préexistant `ZZE524-BL1`, ouvert et sans lot, serait supprimé. |
| 19, 25–35 | Réglé | — | Les trois identifiants exacts remplacent le filtre par préfixe. `ZZE524-autre` est préservé. |
| 37–40 | Réglé | — | `restes()` contrôle désormais les explications et les sessions utilisateur. |
| 42–44 | Réglé | — | Une exception pendant la création du deuxième compte déclenche désormais le retrait. |
| 23–29 | Réglé pour la désactivation | — | Les comptes sont désactivés et le fichier de mots de passe supprimé avant le contrôle du stock. Les données métier sont volontairement conservées avec un message explicite. |

Le problème principal demeure l’absence de preuve que les données à retirer appartiennent effectivement à l’essai.

La ligne 43 est particulièrement problématique puisqu’elle recommande de lancer `retirer` après avoir découvert une collision, laquelle peut justement correspondre à des données étrangères.

## 3. Correspondance des attendus avec le serveur

Fichier `docs/notices/ESSAI_MOBILE_5.24.0.md`

| Étape | Ligne | Verdict | Constat |
|---|---:|---|---|
| 1 | 40 | Conforme | B est refusé pendant que Paul détient une réservation vivante sur A. |
| 2 | 41 | **Non réglé — élevée** | Les trois secondes sont correctement attribuées à l’application. Toutefois, si Tiers prend le BL entre deux lectures, le suivi ne produit pas nécessairement `paul libère le BL`. |
| 3 | 42 | **Non réglé — élevée** | Le passage direct est désormais prévu. En revanche, la fiche en déduit que l’application n’a pas envoyé sa libération. Une requête envoyée mais retardée peut produire exactement le même résultat. |
| 4 | 43 | **Non réglé — élevée** | Même réserve qu’à l’étape 3, avec un risque supplémentaire de pertes invisibles dans la même seconde. |
| 5 | 44 | **Non réglé — élevée** | Le serveur exige strictement plus de 120 secondes depuis le dernier signal. Une autre présence vivante peut encore bloquer B. |
| 6 | 45 | Conforme sous réserve | Le remplacement de la quantité et de son auteur est correct. Le suivi peut toujours manquer la valeur intermédiaire 10. |
| 7 | 46 | Réglé | La fiche précise désormais que la protection relève de l’application et que le serveur accepterait le 5 provenant du même terminal. |
| Enchaînement | 35–36 | Réglé | L’étape 2 suit explicitement l’étape 1 sans fermeture préalable. |

Références serveur vérifiées dans `ReceptionMobileService.java:429,457–506,514–522,646–653`, `ReservationBl.java:64–75,87–101,114–119` et `OrderServiceImpl.java:3230–3238`.

## 4. Secrets dans le dépôt

| Fichier et lignes | Verdict | Gravité | Constat |
|---|---|---|---|
| Script, 49–51 | Réglé | — | Chaque compte reçoit un mot de passe aléatoire. |
| `commun-8788.js:28–32` et script 50–51 | Réglé pour cet essai | — | Le mot de passe fixe préexistant reste réservé aux tests. Les comptes de cet essai sont créés désactivés, puis activés simultanément avec leur mot de passe aléatoire. |
| Script, 17–18 | **Non réglé** | Moyenne | Un sous-dossier du dépôt nommé `..essai` passe le contrôle `startsWith('..')`. Le fichier `comptes.txt` peut donc être écrit dans le dépôt. |
| Fiche, 26–28, 55, 65 | Réglé | — | Le dossier est explicitement configuré et les chemins annoncés sont cohérents. |

La recherche ciblée dans les fichiers suivis par Git n’a révélé aucune clé privée ni aucun jeton correspondant aux motifs recherchés. Elle ne certifie pas l’absence exhaustive de secrets.

## 5. Défauts introduits ou révélés par les corrections

| Fichier et lignes | Gravité | Défaut et scénario concret |
|---|---|---|
| Script, 25–26, 150 | **Bloquante** | Un retrait manuel désactive et efface le mot de passe d’un compte étranger portant exactement l’un des trois identifiants, avant toute vérification d’origine. |
| Script, 26, 57–58, 113 | Élevée | Si le dossier externe contient déjà un `comptes.txt`, un `STOP` ou un `journal.txt` appartenant à une autre opération, ces fichiers peuvent être supprimés ou écrasés. |
| Script, 85, 94 | Élevée | Le seuil arbitraire de 119 secondes masque certaines pertes réelles et transforme certaines libérations volontaires en expirations fictives. |
| Script, 92 | Élevée | Le suivi affirme « BL libre » dès l’expiration du détenteur, sans vérifier les autres présences vivantes susceptibles de bloquer une réservation. |
| Script, 94, 98 | Moyenne | Le message affirme une reprise « en moins d’une seconde », alors que deux lectures peuvent être espacées de plus d’une seconde si la requête est lente. |
| Script, 126–138 | Moyenne | Les simulations rapides exigent une séquence exacte. Si une lecture tombe entre fermeture et réouverture, le suivi peut correctement observer les deux événements et la simulation néanmoins échouer. |

## Avis final

**Défavorable en l’état pour valider la mise en officine.**

Quatre corrections restent prioritaires.

1. Garantir la détection des pertes survenant dans la même seconde, idéalement par un historique exhaustif des transitions.
2. Conditionner le retrait à une preuve d’appartenance des données et fichiers à l’essai.
3. Supprimer les conclusions arbitraires fondées sur le seuil de 119 secondes.
4. Corriger les attendus des étapes 2 à 5 pour distinguer les observations certaines des interprétations.

L’outil est désormais plus utile pour un essai exploratoire. **Une session sans alerte ne démontre toujours pas que le défaut de réservation a disparu.**