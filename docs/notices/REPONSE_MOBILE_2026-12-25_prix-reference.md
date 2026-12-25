# Réponse au mobile : routes du prix de référence (25/12/2026)

**Rien n'est encore modifié côté serveur : les corrections ci-dessous sont proposées, pas encore décidées.**

Bonjour,

Merci pour cette relecture. Vos sept remarques ont été vérifiées dans le code : elles sont exactes. Deux portent sur un
fonctionnement voulu, une sur un indicateur mal décrit, une a déjà sa réponse dans les données, et trois demandent une
petite correction du serveur.

| N° | Réponse | Ce que vous faites en attendant |
|---|---|---|
| 1. `/parts` montre un passage en premier que `/premier` refuse | Exact, **correction proposée** : même refus (400, même motif) | Si une autre assurance de la ligne a `premier: true` dans `referencesTp`, n'appelez pas `/parts` et affichez « … passe déjà en premier sur cette ligne ». Le web fait ce contrôle avant de poser la question |
| 2. `/parts` ignore `valeur` et `taux` | **Voulu** : l'aperçu lit ce qui est enregistré | Si le prix de référence vient d'être changé sans être enregistré, posez la question sans montants |
| 3. `/premier` ne renvoie pas `parts` | Exact, **correction proposée** : ajout de `parts`, même forme que la saisie | Un appel à `/parts` après le passage : `avant` donne la répartition enregistrée |
| 4. `plafonne` porte sur toute la vente | Exact. C'est un **indicateur de vente** : la part de cette assurance sur l'ensemble de la vente sera réduite par un plafond | Écrivez « avant son plafond », jamais « cette ligne est plafonnée » |
| 5. 200 sans `net` ni `msgNet` | Exact quand le calcul échoue, **correction proposée** : `msgNet` dans ce cas. Avec `tierspayants` vide, le net n'est pas demandé : pas de message, c'est voulu | `tierspayants` envoyé et ni `net` ni `msgNet` reçu : considérez le net en échec, redemandez-le par `net/assurance` et bloquez l'encaissement jusque-là |
| 6. Pas de contrôle d'une vente tenue par un autre poste | **Fonctionnement actuel**, écrit au § 4, règle 9, de la transmission du 22/12 | N'écrivez que sur la vente ouverte sur ce téléphone |
| 7. `referencesTp` rempli sur les lignes payées comptant | Exact, mais la ligne porte déjà **`comptant: true`** dans la même réponse (`vente/deatails`) | Ne proposez pas la saisie quand `comptant` vaut `true` (§ 4, règle 6) |

Les trois corrections proposées ne changent aucun montant. La 3 et la 5 ajoutent un champ ; la 1 remplace un aperçu
inapplicable par un refus. Si elles sont retenues, nous vous indiquerons la date du build qui les apporte.

**Livraison 5.27 :** bien reçue. Le rattachement des saisies à leur auteur et la confirmation avant remplacement
conviennent au serveur. Il reste l'essai de l'application sur un vrai serveur.

Merci.
