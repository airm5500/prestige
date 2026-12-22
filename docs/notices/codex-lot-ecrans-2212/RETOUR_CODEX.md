# Contre-vérification du lot du 22/12

**Verdict défavorable en l’état.** Trois risques de régression importants subsistent, notamment une confirmation involontaire au clavier et une protection incomplète contre les changements de prix.

Analyse statique du diff `9bd68af14..HEAD` dans `D:\projet\p3\segments-2212`. Aucun fichier modifié, aucune application ni aucun test lancé, conformément aux consignes.

## 1. Passage assurance vers comptant

| Gravité | Fichier et ligne | Constat | Origine |
|---|---|---|---|
| **Élevée** | `Segments.js:111-113,159-162` | Maintenir Entrée enfoncée ouvre la question, puis la répétition clavier peut confirmer après 400 ms. Le nouveau bouton reçoit le focus et aucun filtrage de `event.repeat` ne le protège. | Introduit |
| **Élevée** | `Segments.js:32-37,83-85,158-169` | Un `setValue`, un rechargement du store ou un passage en lecture seule redessine la question sans la désarmer. Après changement de contexte, une confirmation peut encore être acceptée pendant les six secondes. | Préexistant, aggravé |
| **Moyenne** | `Segments.js:106-113,124-126` | Si la question est armée alors que la ligne est masquée, `offsetWidth` vaut zéro. La largeur n’est pas fixée et `ajuster()` refuse toute nouvelle mesure pendant la confirmation. | Introduit |
| **Moyenne** | `Segments.js:106-114` | Si le focus est sur « Non » lors d’un redessin, il revient automatiquement sur la confirmation. Une pression sur Entrée destinée à annuler peut alors valider. | Introduit |

Le deuxième point est particulièrement sensible. Dans `VenteCtr.js:1388-1394`, `confirmationDonnee` commande directement l’envoi de `viderAssurance`. La confirmation mémorisée ne comporte aucune identité de vente ni de client.

**DoDevis** — `DoDevis.js:156` utilise le même greffon sans fonction `confirmer`. Je ne relève pas de régression directe dans son parcours normal. La nouvelle branche de confirmation reste inactive.

## 2. Vérification du prix de la fiche

| Gravité | Fichier et ligne | Constat | Origine |
|---|---|---|---|
| **Élevée** | `TacheInterneService.java:299-324` | La lecture du prix et son éventuelle modification ne sont pas atomiques. Un autre poste peut modifier la fiche entre le contrôle et le traitement. | Risque préexistant, protection nouvelle incomplète |
| **Moyenne** | `TachesInternes.js:423-428` | « Vente » avec report décoché n’envoie pas `prixFicheVu`. Si le prix change depuis l’affichage, la tâche peut néanmoins passer à FAITE. | Introduit, couverture incomplète |
| **Moyenne** | `TachesInternesRessource.java:135-148` | Un ancien client qui omet `prixFicheVu` conserve la possibilité de reporter un prix devenu obsolète. | Préexistant, compatibilité volontaire |

### Transaction

Le service est un EJB `@Stateless` et `TFamille.java:314` possède bien un champ `@Version`. Ce sont deux protections utiles.

Elles ne garantissent cependant pas que le prix contrôlé est encore celui de la fiche au moment de la décision.

Scénario précis :

1. Le poste A vérifie le prix de 1 000.
2. Le poste B enregistre 1 200.
3. Le poste A poursuit le traitement et marque la tâche FAITE.
4. Avec report, selon l’isolation et la version chargée, le changement concurrent peut être écrasé ou provoquer un conflit. Sans report, aucune modification de l’entité ne déclenche le contrôle de version.

La garantie « rien n’est fait » reste donc insuffisante.

**Compatibilité** — L’ancien appel HTTP fonctionne toujours. La signature Java à trois paramètres a disparu, mais je n’ai trouvé aucun autre appel Java interne dans `src`.

## 3. Confirmation partagée et douchette

| Gravité | Fichier et ligne | Constat | Origine |
|---|---|---|---|
| **Élevée** | `correctifs-affichage.js:2994-2998,3028-3037` | Un bouton HTML cliqué à la souris peut également recevoir le focus. La confirmation récupère alors celui-ci. Une douchette terminant par Entrée après 400 ms peut valider l’action. | Introduit |
| **Faible** | `correctifs-affichage.js:3003-3005` | La restitution est conditionnée au maintien du focus sur la confirmation et à la présence du bouton initial dans le document. Elle respecte donc un déplacement volontaire du focus. | Protection correcte |

Le risque lié à la douchette concerne notamment les nouveaux boutons de prix de `TachesInternes.js:171`. Je ne le généralise pas aux quelque 150 écrans utilisant le mécanisme partagé. Les icônes non focalisables restent normalement hors de cette branche.

Le filtrage de `ev.repeat` protège correctement la confirmation partagée contre une touche maintenue. Il ne protège pas contre une nouvelle Entrée provenant d’une douchette.

## 4. Ce que les tests ne prouvent pas

| Fichier | Lacune |
|---|---|
| `test-bascule-assurance-comptant-1411.js:166-204` | Les dimensions, « Non », le double-clic et l’expiration sont contrôlés. Il manque Entrée maintenue, changement programmatique, lecture seule, changement de vente et armement sur ligne masquée. |
| `test-taches-choix-prix-2212.js:103-111` | Le changement SQL intervient avant la requête. Le test ne couvre pas une modification concurrente pendant la transaction. |
| `test-taches-choix-prix-2212.js:118-136` | Le clavier est testé après un focus explicite. Aucun scénario souris suivi d’une lecture douchette. Le report décoché est testé avec un prix inchangé. |
| `TachesInternesCoherenceTest.java:180-198` | Le test aléatoire valide la comparaison de deux entiers. Il ne prouve ni le comportement transactionnel, ni le rollback, ni la compatibilité HTTP. |

## Verdict final

**Je déconseille l’intégration en l’état avec l’exigence absolue de non-régression.**

Les corrections prioritaires sont :

1. Empêcher la répétition d’Entrée de confirmer le passage au comptant.
2. Invalider toute confirmation devenue obsolète après changement de contexte.
3. Distinguer réellement l’ouverture au clavier de l’ouverture à la souris.
4. Garantir la cohérence transactionnelle du prix et couvrir le choix sans report.
5. Ajouter les scénarios de non-régression correspondants.

La disposition de la question avec « Non » répond au problème visuel initial sur le principe. Sa robustesse et la sécurité des confirmations restent à établir.