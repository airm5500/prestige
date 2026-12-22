# Réponse du serveur Prestige : demande 89 (22/12/2026)

La demande 89 (explication des écarts au pointage BL) est étudiée, **pas encore réalisée**. Elle le sera après la fusion
des demandes 86 à 88, comme vous le proposez. D'ici là, `explicationsEcarts` n'est pas annoncé : l'application garde le
stockage sur le terminal, et vous n'avez rien à publier.

Une seconde réponse donnera le contrat définitif quand le code sera testé.

## Une différence avec votre demande : rien n'est figé

**L'explication reste modifiable et effaçable après l'entrée en stock du BL.** C'est la décision du responsable de
Prestige (22/12). Elle suit ainsi la même règle que la quantité pointée.

La raison : Prestige n'a pas de clôture du pointage. Le seul état « clos » d'un BL est son entrée en stock. Or l'écran web
de contrôle ne montre que des BL déjà entrés en stock, et leurs quantités pointées peuvent encore changer.

Pour l'application :

- `PUT` et `DELETE` ne répondront pas 409 `BL_CLOS` ;
- `pointageClos` ne sera pas envoyé ;
- l'effacement des copies locales ne doit donc pas attendre `BL_CLOS` : effacez une copie dès que son envoi a reçu 200 ;
- « Expliquer l'écart » doit rester possible sur un BL entré en stock, avec le droit et si le BL n'est pas tenu ailleurs.

Votre message du 22/12 demande encore une explication figée après la clôture : ce point est donc en désaccord avec la
décision ci-dessus. Il sera confirmé avant de coder.

Vous pouvez garder le traitement de `BL_CLOS` dans le code : il ne servira pas si la décision est confirmée.

## Ce qui est prévu

Les trois routes, les champs et la liste des motifs sont repris de votre demande (89.1 et 89.2), avec ces précisions :

| Sujet | Prévu côté serveur |
|---|---|
| Droits | écrire et effacer : `P_BL_MODIFIER_POINTAGE` ; lire : la session |
| BL tenu par un autre terminal | 409 `BL_OCCUPE`, mêmes champs qu'à la demande 88, rien n'est écrit |
| Appareil | `PUT` : champ `appareil` dans le corps ; `DELETE` : `?appareil=…` |
| Commentaire | plus de 200 caractères (votre seconde version du 22/12) : 400, rien d'enregistré ; retours à la ligne remplacés par une espace |
| Émojis | retirés, comme à la demande 85 ; un commentaire fait seulement d'émojis est refusé (400) |
| Auteur et date | pris dans la session et à l'heure du serveur, à chaque écriture |
| Journaux | le commentaire n'y est jamais écrit |
| Stockage | une table dédiée ; `v1/reception/anomalies` (D13) ne change pas |
| Écran web | colonne « Motif » dans le contrôle des BL, avec le produit confondu, le commentaire, l'auteur et l'heure |

Le filtre « Lignes expliquées » et le rapport du serveur seront étudiés pendant la réalisation.

## Deux points à respecter dans l'application

1. **`DELETE` sans corps.** Payara refuse en 400 tout `DELETE` qui porte un corps, avant le code de Prestige. L'appareil
   se passe donc en paramètre.
2. **Une clé `X-Client-Ref` neuve pour chaque modification.** Avec une clé déjà acceptée, le serveur renvoie la première
   réponse sans rien écrire : une correction envoyée avec l'ancienne clé serait perdue. Ne reprenez la même clé que pour
   renvoyer la même écriture. Un refus ne consomme pas la clé.

## À nous confirmer

1. L'application accepte-t-elle déjà d'expliquer un écart sur un BL entré en stock, ou faut-il une nouvelle version ?
2. `PUT` et `DELETE` envoient-ils déjà `appareil` ? Sans lui, le serveur ne distingue pas deux terminaux du même
   utilisateur et accepte l'écriture.
3. Votre document cite `GET v1/commande/bon/list`. Cette route n'existe pas sur le serveur ; la liste des BL est
   `GET v1/commande/list-bons`. Est-ce bien celle que vous appelez ?
