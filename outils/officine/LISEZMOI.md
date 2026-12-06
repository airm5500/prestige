# Configuration du serveur de l'officine

Ces scripts appliquent les réglages proposés par [RAPPORT_CHARGE_2026-10-29.md](../../docs/notices/RAPPORT_CHARGE_2026-10-29.md)
(§ 4.1, 5.3 et 6). Ils sont écrits pour Windows PowerShell 5.1 et se lancent en administrateur, sur le serveur.

Règles communes :
- chaque script **lit d'abord l'état** et l'affiche, et `-Lire` s'arrête là ;
- chaque script peut être **relancé sans risque** : une valeur déjà posée est remplacée, jamais dupliquée ;
- **aucun mot de passe** n'est écrit dans les scripts, affiché ou journalisé. Le compte de sauvegarde lit le sien dans
  un fichier d'options **chiffré** (DPAPI de Windows, portée machine : `identifiants-sauvegarde.ps1`) que seuls SYSTEM,
  les administrateurs et le compte de Payara peuvent lire ; une copie emportée du fichier est illisible. Le clair
  n'existe que le temps du script, dans `C:\ProgramData\Prestige\prive` (ACL du seul compte qui lance le script),
  puis est supprimé. Voir [NOTICE_SECURITE_BASE_LOT_A.md](../../docs/notices/NOTICE_SECURITE_BASE_LOT_A.md).
- **archives chiffrées** (lot 4.C) : quand `KEY_SECURITE_BASE` vaut `1` et que la clé des archives est installée
  (`7-cle-archives.ps1 -Installer`), les scripts 3 et 4 chiffrent ce qu'ils copient (AES-256, fichiers `.aes`) et le
  script 6 déchiffre avec la clé saisie. La clé est gardée **hors du serveur** par le pharmacien (papier au coffre,
  clé USB) ; sur le serveur elle n'existe que chiffrée par DPAPI dans `C:\ProgramData\Prestige\archives.cle`. Sans
  la clé, une archive emportée est illisible, par le support à distance aussi. À `0`, rien ne change. Voir
  [NOTICE_SECURITE_BASE_LOT_C.md](../../docs/notices/NOTICE_SECURITE_BASE_LOT_C.md).

## Ordre d'application

| Étape | Script | Quand | Effet sur les caisses |
|---|---|---|---|
| 1 | `1-configurer-payara.ps1 -Redemarrer` | hors des heures d'ouverture | Payara redémarre (1 à 2 min) |
| 2 | `2-configurer-mariadb.ps1 -CreerCompte -DossierJournal E:\mariadb-journal -Redemarrer` | hors des heures d'ouverture | MariaDB redémarre (quelques secondes) |
| 2 bis | `7-cle-archives.ps1 -Installer` (lot 4.C) | une fois, par le pharmacien, avant de passer `KEY_SECURITE_BASE` à `1` ; la clé affichée une seule fois est recopiée sur papier et vérifiée aussitôt par `-Verifier` | aucun |
| 3 | `3-sauvegarde-complete.ps1 -Destination D:\SAUVEGARDE_JOURNALIERE -CopieVers E:\Sauvegardes` | une fois à la main, pour vérifier | aucun (§ 3.2 du rapport) |
| 4 | `4-copier-journal.ps1 -CopieVers E:\Sauvegardes\journal-binaire` | une fois à la main, pour vérifier | aucun |
| 5 | `5-planifier.ps1 -CopieVers E:\Sauvegardes` | une fois | aucun |
| 6 | désactiver l'ancienne tâche `SAUVEGARDE_COMPRESSION.bat`, que `5-planifier.ps1` signale | après une journée de sauvegardes vérifiées | aucun |
| 7 | `6-essai-restauration.ps1 -Base laborex_v1_db -OptionsCible <instance d'essai>` | **chaque mois, obligatoire** avec des archives chiffrées (clé saisie de façon masquée depuis la copie papier) ; au-delà de 31 jours sans essai réussi, `sauvegarde.log`, l'onglet Sécurité et un incident du Centre de support le rappellent | aucun (autre serveur) |

`E:\` désigne ici un **autre disque** que celui de la base (second disque, clé USB, NAS) : une panne du disque de la
base ne doit pas emporter ses sauvegardes.

## Ce que règle chaque script

**`1-configurer-payara.ps1`**
- Fils HTTP : 32 au plus, 8 au minimum.
- Mémoire Java : `-Xmx`, 4 Go par défaut, ou `-Xmx 6g` sur un serveur de 16 Go.
- Diagnostic : image de la mémoire si elle sature, et journal du ramasse-miettes.
- Pool `laborex_pool` : les connexions sont vérifiées avant emploi.
- Sur demande seulement :
  - `-DelaisJdbc` : délai de requête de 300 s, et reprise des connexions oubliées après 120 s. À ne poser que si
    aucun état ne dure plus longtemps. La suggestion depuis l'analyse tiers payant tient désormais en 21 s, mais
    `creerSuggestionArticlesVendus` n'est pas encore mesurée ;
  - `-ArretSurSaturation` : arrêt de Payara si la mémoire sature. Le script refuse cette option tant que Payara ne
    tourne pas en service Windows à redémarrage automatique.
- `-Annuler` : retour aux valeurs d'origine.

**`2-configurer-mariadb.ps1`**
- Journal binaire dans `my.ini` (`log_bin`, `binlog_format=ROW`, `expire_logs_days=8`, `sync_binlog=1`) et mémoire
  InnoDB (6 Go par défaut, `-SansMemoire` pour ne pas y toucher).
- Une copie datée de `my.ini` est faite avant toute modification.
- `-CreerCompte` crée le compte `prestige_sauvegarde`, qui n'a que les droits de lecture, de sauvegarde et de journal
  (plus l'écriture de la base temporaire `prestige_valo_tmp` de la valorisation d'une sauvegarde). Son mot de passe
  est tiré au hasard et n'est jamais affiché ; le mot de passe root est saisi de façon masquée et n'est gardé nulle
  part (`-OptionsRoot <fichier>` pour un poste sans console). Le fichier d'options est écrit chiffré ; `-ComptePayara`
  y ajoute le droit de lecture du compte de Payara s'il n'est ni SYSTEM ni administrateur.
- `-Chiffrer` convertit un fichier d'options encore en clair (installé avant le lot 4.A) en fichier chiffré. Un
  fichier en clair reste lu par les scripts 3, 4 et 6, mais pas par la sauvegarde intégrée de Prestige.
- `-Base` (défaut `laborex_v1_db`) : le compte reçoit le seul droit d'**insertion** dans `t_securite_journal` de cette
  base, pour que les scripts 3, 4 et 6 y notent les archives faites sans chiffrement et les essais de restauration
  (jamais une valeur). Le droit n'est posé que si la table existe (Prestige déployé) ; sinon le script le dit :
  relancer `-CreerCompte` après le déploiement.

**`3-sauvegarde-complete.ps1`**
- Elle remplace `SAUVEGARDE_COMPRESSION.bat` :
  - `--single-transaction`, donc aucun verrou ;
  - compression à la volée, avec zstd s'il est installé, sinon RAR : aucun `.sql` intermédiaire ;
  - position du journal notée en tête du fichier ;
  - copie hors de la machine ;
  - rotation : tout sur 7 jours, puis 1 sauvegarde par semaine sur 4 semaines et 1 par mois sur 12 mois.
- En cas d'échec : code de sortie 1, l'archive incomplète est supprimée et le message est écrit dans `sauvegarde.log`.
- Lot 4.C, à `KEY_SECURITE_BASE = 1` : l'archive est chiffrée (`.sql.zst.aes` chiffré à la volée, aucun octet en clair
  sur le disque ; `.sql.rar.aes` : le `.rar` passe par le dossier privé puis est retiré) et la ligne de
  `sauvegarde.log` porte « chiffree (empreinte de la cle …) ». Sans clé lisible : l'archive est faite **en clair**,
  « AVERTISSEMENT » dans le journal, ligne `ARCHIVE_NON_CHIFFREE` dans `t_securite_journal`, code de sortie **2**.
  « RAPPEL » si aucun essai de restauration réussi depuis 31 jours. La rotation traite les `.aes` comme les autres.

**`4-copier-journal.ps1`**
- Toutes les heures, il ferme le fichier de journal en cours puis copie les fichiers fermés.
- Avec la dernière sauvegarde complète, ces copies permettent de tout rejouer jusqu'à la dernière heure : c'est ce
  qui tient l'objectif d'une heure de perte au plus.
- Lot 4.C, à `KEY_SECURITE_BASE = 1` : chaque fichier de journal est copié chiffré (`prestige-bin.000123.aes`,
  reconnu au passage suivant par sa longueur en clair) ; sans clé lisible, copie en clair, « AVERTISSEMENT »,
  `ARCHIVE_NON_CHIFFREE`, code 2. `-Base` dit où lire `KEY_SECURITE_BASE` et écrire le journal.

**`5-planifier.ps1`**
- Il crée deux tâches qui tournent sous SYSTEM :
  - la sauvegarde complète à 12 h 30 et 21 h 30 (`-Heures` pour changer ces heures) ;
  - la copie du journal toutes les heures.
- `-Retirer` supprime les deux tâches.

**`6-essai-restauration.ps1`**
- Il recharge la dernière sauvegarde sur un autre serveur MariaDB, rejoue le journal jusqu'à `-Jusqua`, puis compare
  avec la base d'origine les ventes terminées du jour (nombre et total).
- Il refuse si le serveur cible est le serveur d'origine, ou si la base cible existe déjà (sauf `-Remplacer`).
- Lot 4.C : une archive ou un journal `.aes` est déchiffré dans le dossier privé avec la clé **saisie** de façon
  masquée (`-CleDuServeur` prend celle du serveur : pour un essai automatique seulement, l'essai mensuel se fait avec
  la copie du pharmacien, c'est ce qui prouve qu'elle est bonne), puis les clairs sont supprimés. Le résultat est
  consigné dans `essai-restauration.log` et dans `t_securite_journal` (`ESSAI_RESTAURATION` OK / ECHEC, par le compte
  de sauvegarde) ; code de sortie 1 si la restauration n'est pas conforme ou si la clé est mauvaise (« cle d'archive
  incorrecte ou archive alteree »).

**`7-cle-archives.ps1`** (lot 4.C)
- `-Installer` : tire une clé de 6 groupes de 5 caractères (ou `-Saisir`, 16 au moins), l'**affiche une seule fois**
  (ou `-Imprimer`, ou `-EcrireSur E:\cle.txt` sur un support à emporter), la garde chiffrée par DPAPI (portée
  machine) dans `C:\ProgramData\Prestige\archives.cle` (SYSTEM, administrateurs, `-ComptePayara`). Refuse de
  remplacer une clé installée sans `-Remplacer` ; garder l'ancienne clé : elle seule ouvre les anciennes archives.
- `-Verifier` : la clé saisie est comparée à celle du serveur ; rien d'autre que l'empreinte (8 hexadécimaux) n'est
  affiché. `-Lire` : état. `-Retirer` : les scripts ne chiffrent plus et le disent.
- Clé perdue : les archives chiffrées sont perdues, pas la base en service ; `-Installer -Remplacer`, sauvegarde
  complète aussitôt, essai de restauration.

**`chiffrement-archives.ps1`** : fonctions communes aux scripts 3, 4, 6 et 7 (format `PRSTAES1` : sel, vecteur,
AES-256-CBC, longueur, HMAC-SHA256 ; clé dérivée par PBKDF2-SHA256, 200 000 tours). Le même format est lu et écrit
par Prestige (`rest.service.impl.securite.ArchiveChiffree`) : une archive de la sauvegarde intégrée se déchiffre avec
ces fonctions et inversement (`Dechiffrer-Fichier <archive.aes> <sortie> (Lire-CleArchives)`).

## Essais faits le 29/10 (poste de développement)

| Script | Essai | Résultat |
|---|---|---|
| 1 | `-Lire` sur domain1, puis application deux fois de suite, redémarrage et `-Annuler` sur domain2 (domaine d'essai) | réglages posés sans doublon ; domain2 redémarre et Prestige répond ; le journal du ramasse-miettes est écrit ; la vérification du pool passe (`ping-connection-pool`) ; domain2 remis à 5 fils et `-Xmx3g` |
| 2 | sur une copie de `my.ini`, deux fois de suite | 6 clés posées dans `[mysqld]`, copie de l'ancien fichier ; la relance ne change rien |
| 3, 4, 6 | deux instances MariaDB jetables (ports 3317 et 3318) : sauvegarde de A, vente ajoutée, copie du journal, restauration sur B | B retrouve les 3 ventes et le total de A, la vente ajoutée après la sauvegarde complète comprise (rejouée depuis le journal) ; refus si cible = origine, refus si la base existe déjà |
| 3 | mauvais compte, base absente, rotation sur 400 jours de faux fichiers | échec signalé (code 1, archive supprimée) ; 28 fichiers gardés sur 800, ceux d'une autre base intouchés |

## Essais du 06/12 (lot 4.C, poste de développement)

`src/test/e2e/securite/test-archives-chiffrees-scripts.js` : deux instances MariaDB jetables (3327 avec journal
binaire, 3328), base `essai_archives` ; script 2 `-CreerCompte -Base` ; scripts 3 et 4 à 0 (inchangés), à 1 sans clé
(clair, avertissement, journal, code 2) ; script 7 (`-Installer -EcrireSur`, `-Lire`, `-Verifier` bonne et mauvaise
clé, refus sans `-Remplacer`) ; script 3 par RAR puis par zstd (archives `.aes`, aucun clair sur le disque) ; script 4
chiffré deux fois (copies reconnues) ; script 6 avec la clé saisie (vente faite après la sauvegarde retrouvée par le
journal, `ESSAI_RESTAURATION OK`) puis avec une mauvaise clé (refus, `ECHEC`) ; rotation ; plus de rappel après
l'essai ; la clé n'apparaît nulle part. Résultats : voir `NOTICE_SECURITE_BASE_LOT_C.md` §7.

Non essayé ici :
- `-CreerCompte` avec la saisie masquée du mot de passe root : le poste de test n'a pas de console. Les mêmes ordres
  SQL ont été passés à la main sur les instances jetables ;
- l'enregistrement des tâches de `5-planifier.ps1`, qui demande les droits d'administrateur. Seule la construction des
  déclencheurs a été vérifiée ;
- la compression zstd, absente du poste : c'est la voie RAR qui a été essayée.
