# Contre-vérification du cas 4 — 22/12

**Verdict : BLOQUANT pour l’activation en production.**

La fusion avec l’intégration conserve les fonctionnalités récentes examinées. En revanche, la rotation présente plusieurs risques de perte de connexion, et la confidentialité du mot de passe n’est pas garantie dans tous les chemins.

Revue statique du diff `4ed97a21f..HEAD`, conformément aux consignes. Aucun fichier modifié, aucun test ni script exécuté, aucune configuration extérieure au dépôt consultée.

## 1. Vérification de la fusion

| Gravité | Fichier et lignes | Constat | Origine |
|---|---|---|---|
| Conforme | `SupportServeurRessource.java:374-524` | Les huit points d’entrée des rapports du jour et des caisses sont conservés, avec leurs appels à `controle()`. | Intégration conservée |
| Conforme | `SupportServeurRessource.java:538-624, 640-645` | Les nouvelles opérations sensibles contrôlent le droit de l’écran, le statut de super administrateur, l’activation et la ressaisie du mot de passe de session. | Introduit |
| Moyenne | `ApplicationPayara.java:45-60, 125-139` | Les restrictions récentes sur les délais JDBC sont conservées. La liste accepte désormais un alias pour tout nom de pool syntaxiquement valide. Elle ne limite pas cette autorisation au pool de Prestige. | Introduit |
| Conforme | `PoolMariaDb.java:27-50` | L’extraction du nom du pool conserve la recherche par ressource JNDI et le nom de repli historique. | Refactorisation introduite |
| Conforme | `InvoiceServlet.java:83-94` | La fermeture dans un `finally` corrige la fuite de connexion de l’édition. | Fuite préexistante, corrigée |
| Conforme sous réserve | `SauvegardeService.java:192-213`, `ValorisationSauvegarde.java:103-119` | Le chemin historique par `domain.xml` est conservé. Les différences de comportement à zéro sont détaillées ci-dessous. | Introduit |

**Conclusion fusion :** aucune disparition des routes récentes ni suppression des restrictions JDBC examinées. L’élargissement de la liste Payara mérite néanmoins d’être resserré.

## 2. `KEY_SECURITE_BASE = 0`

**Le comportement n’est pas strictement inchangé.**

| Gravité | Fichier et lignes | Scénario concret | Origine |
|---|---|---|---|
| Moyenne | `JdbConnexion.java:105-141`, `IdentifiantsBaseService.java:66-75` | Un ancien écran consulte désormais le pool pour déterminer le mode, même à zéro. Une indisponibilité du pool peut donc retarder une connexion XML auparavant indépendante. Cache de 15 secondes. | Introduit |
| Moyenne | `JdbConnexion.java:82-108` | Deux appels successifs à `getConnection()` réutilisent désormais la même connexion. Un état transactionnel ou de session peut subsister entre les appels. | Introduit, corrige aussi une fuite préexistante |
| Faible | `InvoiceServlet.java:86-91` | La connexion est fermée à la fin de l’édition, même à zéro. Changement souhaitable. | Introduit |
| Moyenne | `SauvegardeService.java:100-103, 406, 427`, `FichierPrive.java:118-132` | Dès l’initialisation du service, le nettoyage des fichiers privés est exécuté sans condition d’activation. | Introduit |
| Moyenne | `SauvegardeService.java:611, 626`, `ValorisationSauvegarde.java:332-349` | Après retour de 1 à 0, les archives chiffrées restent prises en compte par la conservation et la valorisation. | Introduit |
| Moyenne | `6-essai-restauration.ps1:198-213` | Un essai de restauration écrit désormais une trace dans la base d’origine même à zéro, sauf utilisation de `-SansTrace`. | Introduit |

La sauvegarde Java ordinaire conserve bien ses identifiants historiques et son flux gzip en clair à zéro. Aucun blocage systématique du démarrage n’est démontré par la lecture statique.

## 3. Rotation du mot de passe

C’est le principal point bloquant.

| Gravité | Fichier et lignes | Scénario concret | Origine |
|---|---|---|---|
| **Critique** | `SecuriteBaseService.java:445-459, 690-697` | Deux serveurs ou une caisse avec son propre Payara utilisent le même compte MariaDB. La rotation modifie MariaDB et uniquement le Payara local. Les autres postes perdent leurs nouvelles connexions. | Introduit |
| **Critique** | `SecuriteBaseService.java:604-629` | Si `CURRENT_USER()` échoue, le repli sélectionne le premier hôte, en privilégiant `localhost`. Lorsque plusieurs comptes homonymes existent, le mauvais compte peut être modifié. | Introduit |
| **Critique** | `RotationMotDePasse.java:56-69`, `SecuriteBaseService.java:652-654` | Coupure après `ALTER USER` et avant la mise à jour Payara. Le nouveau mot de passe généré disparaît avec le processus. Aucun mécanisme durable de reprise n’apparaît. | Introduit |
| **Critique** | `RotationMotDePasse.java:59-62` | MariaDB applique le changement puis la communication est interrompue avant réception de la confirmation. Le code affirme que rien n’a changé, alors que le résultat est indéterminé. | Introduit |
| **Élevée** | `SecuriteBaseService.java:60-62, 637-691` | Le singleton EJB sérialise les appels dans une même instance. Deux Payara distincts peuvent néanmoins effectuer des rotations concurrentes et aboutir à des configurations divergentes. | Introduit |
| **Élevée** | `RotationMotDePasse.java:82-113`, `SecuriteBaseService.java:484-487` | Avec un alias, l’ancien mot de passe est inconnu. Si la mise à jour échoue après modification de MariaDB, le retour arrière automatique est impossible. | Introduit, limite explicitement reconnue |
| **Élevée** | `RotationMotDePasse.java:96-113` | Après restauration de l’ancien mot de passe, si le dernier test de connexion échoue, `incoherent` reste faux. Le résultat peut annoncer un retour arrière réussi malgré une connexion toujours indisponible. | Introduit |
| **Élevée** | `SecuriteBaseService.java:465-477, 594-601` | Avec un alias, la vérification porte sur une connexion directe. Un échec de relecture de l’alias au redémarrage peut donc survenir après une rotation annoncée réussie. | Introduit |

**Point important pour les caisses :** la conservation des nouvelles routes de rapports ne garantit aucunement la synchronisation des identifiants entre leurs différents domaines Payara.

## 4. Confidentialité des secrets

| Gravité | Fichier et lignes | Scénario concret | Origine |
|---|---|---|---|
| **Critique** | `ApplicationPayara.java:125-139`, `SecuriteBaseService.java:511-513`, `Asadmin.java:54-59` | Lors d’une rotation de pool en clair, le mot de passe figure dans les arguments du processus Java exécutant `asadmin`. Il peut être visible dans les outils d’inspection des processus. | Introduit |
| **Élevée** | `Asadmin.java:55-67, 93-97` | La sortie brute d’`asadmin` est écrite dans un fichier temporaire avant masquage. Une interruption brutale peut laisser ce fichier contenant une valeur sensible. | Mécanisme préexistant, exposition introduite |
| **Élevée** | `RotationMotDePasse.java:118-125`, `SecuriteBaseService.java:699-705` | Le filtrage repose sur quelques formes textuelles. Une exception reproduisant une valeur dans un autre format peut se retrouver dans le journal ou la réponse. | Introduit |
| Moyenne | `SecuriteBaseService.java:521-529`, `SauvegardeService.java:100-103` | Un arrêt brutal pendant la création d’un alias peut laisser son fichier privé. Le nettoyage automatique observé couvre la sauvegarde et la valorisation, sans couvrir ce préfixe. | Introduit |
| Moyenne | `2-configurer-mariadb.ps1:144-163` | Une erreur du client MariaDB peut reproduire l’instruction SQL sensible dans la console ou sa transcription. | Préexistant |

Les fichiers privés, le passage des identifiants JDBC par propriétés et le masquage des sorties constituent des protections utiles. Ils ne couvrent pas toutes les situations ci-dessus.

### Risque supplémentaire concernant les archives

**Gravité élevée — introduit.** `SauvegardeService.java:183-184, 225-226, 407-408, 793-804`.

Une erreur de lecture du paramètre est assimilée à une désactivation. Une panne transitoire entre la lecture des identifiants et celle du mode de chiffrement peut conduire à produire une archive en clair alors que la sécurité est normalement activée.

## 5. Migrations et script MariaDB

| Vérification | Résultat | Référence |
|---|---|---|
| V8.9.5 | Conforme, insertion protégée par `NOT EXISTS`. | `V8.9.5__securite_base.sql:13-18` |
| V8.9.6 | Conforme, insertion conditionnelle et création de table avec `IF NOT EXISTS`. | `V8.9.6__securite_journal.sql:9-25` |
| V8.9.7 | Conforme, les trois paramètres possèdent chacun leur garde d’existence. | `V8.9.7__securite_archives.sql:15-34` |
| Paramètre `-Base` | Conforme pour la collision de variables. Le chemin du journal utilise désormais `$cheminJournal`. | `2-configurer-mariadb.ps1:49, 116-117, 153-154` |
| Validation de `-Base` | **Moyenne, introduit.** Le nom est interpolé dans les instructions de droits sans validation préalable du nom SQL. | `2-configurer-mariadb.ps1:49, 152-154` |

Les trois migrations sont rejouables séquentiellement sur une base conforme, sans recréer leurs paramètres. Aucun conflit de version correspondant n’a été relevé dans le dépôt.

## Décision de livraison

| Périmètre | Verdict |
|---|---|
| Conservation des fonctionnalités de l’intégration | 🟢 Non bloquant |
| Migrations V8.9.5 à V8.9.7 | 🟢 Non bloquant |
| Correction de la collision `-Base` | 🟢 Non bloquant |
| Garantie de comportement strictement identique à zéro | 🟠 Non acquise |
| Rotation sur serveur unique | 🔴 Bloquant |
| Rotation avec plusieurs Payara ou caisses | 🔴 Bloquant |
| Garantie d’absence de fuite de secret | 🔴 Bloquant |

**Priorités avant activation**

1. Empêcher toute rotation non coordonnée d’un compte partagé.
2. Refuser la rotation lorsque l’identité exacte du compte MariaDB est ambiguë.
3. Prévoir une reprise après interruption et corriger les faux succès de retour arrière.
4. Supprimer le passage du mot de passe en clair dans les arguments de processus.
5. Distinguer une désactivation explicite d’une impossibilité de lire le paramètre de sécurité.
6. Vérifier la non-régression à zéro sur une installation représentative.

**Conclusion générale :** la remise à niveau sur l’intégration paraît correctement réalisée sur les points de fusion examinés. Je déconseille toutefois l’activation de la rotation en production dans cet état, particulièrement dans les officines disposant de plusieurs Payara. Le maintien à zéro réduit les risques sans constituer une garantie de fonctionnement strictement identique à l’intégration.