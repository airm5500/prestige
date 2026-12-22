# Cas 4 (mot de passe MariaDB) remis a jour le 22/12 : bilan

Branche `PRES-/cas4-2212` (integration 4ed97a21f + essai/cas4-2311), non fusionnee. Installee sur domain3 (base moaye),
`KEY_SECURITE_BASE = 0`. Migrations V8.9.5 a V8.9.7. Version du 06/12 (autre format d'archives) non reprise.

Tests : 3757 unitaires sans echec ; ecran 23/23, rapprochement 8/8, bilan 9/9. Archives chiffrees : non rejouees.

## Codex : bloquant pour l'activation en production. Points relus dans le code

| Point | Reconfirmation | A faire avant la fusion |
|---|---|---|
| Compte partage par plusieurs Payara (caisses) : seul le Payara local est mis a jour | fonde ; les autres perdent la base | decision : compte par poste, ou refus de la rotation si d'autres postes utilisent le compte |
| Coupure entre MariaDB et Payara : nouveau mot de passe perdu | fonde ; rattrapable en relancant la rotation, si Prestige repond encore | trace durable protegee, ou procedure ecrite |
| Reponse de MariaDB perdue : « Rien n'a ete change » alors qu'on ne sait pas | fonde (`RotationMotDePasse.executer`) | verifier par une connexion, message exact |
| Retour arriere annonce reussi alors que le dernier test de connexion echoue | fonde (`incoherent` reste faux) | test puis correction |
| Hote du compte devine quand CURRENT_USER echoue | fonde (repli sur le premier hote) | refuser si plusieurs hotes |
| Mot de passe dans les arguments du processus asadmin (pool en clair) | fonde, visible quelques secondes sur le serveur | passer par l'alias |
| Option a 0 : la connexion des anciens ecrans lit d'abord le parametre par le pool, et n'est plus rouverte a chaque appel | fonde ; la seconde partie corrige une fuite | mesurer base lente ou absente |

Non reconfirmes : archive en clair si le parametre est illisible, fichiers prives restants apres un arret brutal, autres points.
Aucun n'est encore prouve par un test qui echoue : a faire avant chaque correction.
