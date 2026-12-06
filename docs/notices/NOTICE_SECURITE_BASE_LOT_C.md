# Archives de sauvegarde chiffrées : lot 4.C (cas 4)

Analyse : `docs/analyses/2026-11-03/cas4-mot-de-passe-base.md` (§3 S6, Q4.3 ; §6) et `plan-realisation.md` §9. Ce lot
suit les lots 4.A (`NOTICE_SECURITE_BASE_LOT_A.md`, compte de sauvegarde dédié, fichier d'identifiants DPAPI) et 4.B
(`NOTICE_SECURITE_BASE_LOT_B.md`, onglet « Sécurité », rotation, alias). Tout reste inactif tant que
`KEY_SECURITE_BASE` vaut `0` : à `0`, les scripts et la sauvegarde intégrée se comportent **octet pour octet** comme
avant.

Aucun secret n'est cité dans cette notice, ni dans le code, ni dans les journaux, ni dans Git. La clé des archives
n'apparaît jamais à l'écran ni dans une réponse : seulement son **empreinte** publique (8 hexadécimaux de SHA-256).

## 1. Ce que fait le lot

Une sauvegarde emportée hors du serveur (clé USB, NAS, disque) contient toute la base en clair : c'est le risque S6.
À `KEY_SECURITE_BASE = 1`, quand la **clé des archives** est installée sur le serveur, tout ce qui est copié est
chiffré avant de partir :

| Où | Ce qui change à `1` avec la clé | Sans clé lisible à `1` | À `0` |
|---|---|---|---|
| `3-sauvegarde-complete.ps1` | archive `…sql.zst.aes` chiffrée **à la volée** (aucun octet en clair sur le disque) ou `…sql.rar.aes` (le `.rar` passe par le dossier privé, ACL du compte du script, puis est retiré) ; copie identique sur le second dossier ; « chiffree (empreinte de la cle …) » dans `sauvegarde.log` ; « RAPPEL » si aucun essai de restauration réussi depuis 31 jours | archive **en clair**, « AVERTISSEMENT » dans `sauvegarde.log`, ligne `ARCHIVE_NON_CHIFFREE` dans `t_securite_journal`, code de sortie **2** (la sauvegarde n'est jamais perdue) | inchangé |
| `4-copier-journal.ps1` | chaque fichier de journal binaire copié devient `prestige-bin.000123.aes` (reconnu au passage suivant par sa longueur en clair) | copie en clair, mêmes signalements, code 2 | inchangé |
| `6-essai-restauration.ps1` | déchiffre l'archive et les journaux `.aes` dans le dossier privé avec la **clé saisie** (masquée, depuis la copie du pharmacien), restaure sur l'instance d'essai, rejoue le journal, compare, puis supprime les clairs ; résultat dans `essai-restauration.log` et `t_securite_journal` (`ESSAI_RESTAURATION` OK / ECHEC) ; code 1 si non conforme ou mauvaise clé | — | inchangé, plus la consignation |
| Sauvegarde intégrée de Prestige (toutes les heures, « Sauvegarder maintenant ») | fichier `prestige_<base>_<date>.sql.gz.aes` (gzip puis chiffrement, en flux), cadenas dans l'historique, marche à suivre de restauration avec l'étape « 1 bis : déchiffrer » | fichier `.sql.gz` en clair et message « Archive non chiffrée : clé des archives absente (… `7-cle-archives.ps1 -Installer`) » sur la ligne | inchangé |
| Valorisation du stock d'une sauvegarde | lit une archive `.aes` en la déchiffrant avec la clé du serveur | — | inchangé |
| Onglet **Sécurité** | bloc « Archives de sauvegarde (copies emportées) » : archives chiffrées OUI / NON (empreinte, date d'installation, fichier de clé), dernière sauvegarde intégrée CHIFFRÉE / EN CLAIR, dernier essai de restauration réussi (date, par qui, prochain au plus tard), rappel en tête d'onglet quand l'essai a plus de 31 jours ou n'a jamais été fait, « Où est la clé : HORS DU SERVEUR » ; champ **« Vérifier la copie de la clé des archives »** | « NON » et la marche à suivre | pas d'onglet |
| Planificateur (`SauvegardeScheduler`) | incident `ESSAI_RESTAURATION_ANCIEN` (avertissement du Centre de support, jamais dupliqué) quand les archives sont chiffrées et qu'aucun essai réussi n'a moins de 31 jours | — | rien |

### La clé des archives (Q4.3)

- Tirée au sort une fois par `7-cle-archives.ps1 -Installer` (6 groupes de 5 caractères, 150 bits) ou choisie par le
  pharmacien (`-Saisir`, 16 caractères au moins), **affichée une seule fois** (console, ou `-Imprimer`, ou
  `-EcrireSur E:\…` sur un support que l'on emporte), puis gardée sur le serveur **chiffrée par DPAPI** (portée
  machine) dans `C:\ProgramData\Prestige\archives.cle`, lisible par SYSTEM, les administrateurs et le compte de
  Payara. Le fichier porte en commentaire l'empreinte et la date, jamais la clé.
- La clé elle-même se garde **hors du serveur** : papier au coffre, ou clé USB, chez le pharmacien. Le support à
  distance ne la connaît pas : pour restaurer, il la demande au pharmacien.
- Vérification de la copie : `7-cle-archives.ps1 -Verifier` sur le serveur (saisie masquée), ou le champ de l'onglet
  Sécurité (mot de passe de session re-saisi, confirmation dans le bouton) ; la réponse dit « conforme » ou
  « différente », avec l'empreinte seule ; journal `CLE_ARCHIVES` OK / REFUSE. Les espaces sont tolérés, les tirets et
  la casse comptent.
- Clé perdue : les archives chiffrées sont **perdues** (pas la base en service, pas les sauvegardes faites à `0`).
  `-Installer -Remplacer`, puis une sauvegarde complète aussitôt, puis un essai de restauration. Une clé remplacée
  n'ouvre pas les archives faites avec l'ancienne : garder l'ancienne aussi, le temps de la rotation des archives.

### Format d'archive (commun PowerShell / Java)

`PRSTAES1` (8 octets) · tours PBKDF2 (int32) · sel (16) · vecteur (16) · AES-256-CBC (PKCS7) · longueur en clair
(int64) · HMAC-SHA256 (32) sur tout ce qui précède. Clés AES et HMAC dérivées de la clé (blancs retirés, UTF-8) par
PBKDF2-HMAC-SHA256, 200 000 tours. Une archive altérée ou une mauvaise clé donnent « Clé d'archive incorrecte ou
archive altérée » et rien n'est écrit. `chiffrement-archives.ps1` (scripts) et `ArchiveChiffree` (Prestige) lisent
et écrivent le même format, ce qu'un test unitaire vérifie dans les deux sens.

## 2. Paramètres, table, API

| Clé (`t_parameters`) | Défaut | Rôle |
|---|---|---|
| `KEY_SECURITE_BASE` | `0` | lot 4.A ; à `1` et avec la clé installée, les archives sont chiffrées. |
| `KEY_SECURITE_FICHIER_CLE_ARCHIVES` | vide | chemin du fichier de clé (DPAPI) ; vide = `C:\ProgramData\Prestige\archives.cle`. Jamais la clé. Migration `V7.2.40` (rejouable). |

`t_securite_journal` (`V7.2.40` : commentaire de colonne) reçoit les actions `ESSAI_RESTAURATION` (OK / ECHEC, écrite
par le script 6 avec le compte de sauvegarde), `CLE_ARCHIVES` (OK / REFUSE / ECHEC, onglet Sécurité) et
`ARCHIVE_NON_CHIFFREE` (ECHEC, scripts 3 et 4). Pour que les scripts écrivent, `2-configurer-mariadb.ps1 -CreerCompte
-Base <base>` donne au compte de sauvegarde le seul droit `INSERT` sur `t_securite_journal` (posé si la table existe,
sinon le script le dit : relancer après le déploiement).

API `v1/support/serveur/securite/…` (droit `P_SM_SUPPORT_SERVEUR` et super administrateur) :

| Appel | Corps | Réponse |
|---|---|---|
| `GET etat` | — | comme au lot 4.B, plus `archives` : `{fichierCle, clePresente, empreinte, cleInstalleeLe, chiffrees, derniereSauvegarde: {fichier, fin, chiffree}, essai: {dernierOk, dernier, dernierResultat, dernierPar, dernierDetail, rappel, rappelJours, prochain}}` |
| `POST verifier-cle-archives` | `{motDePasseSession, cle}` | `{success, message}` (empreinte seule) ; refus journalisé |

`v1/support/sauvegardes/etat` ajoute `chiffree` à chaque ligne et `archivesChiffrees` ; `valoriser` accepte une archive
`.aes`.

## 3. Procédure en officine (dans l'ordre)

1. Lots 4.A et 4.B en place, Prestige déployé (la table `t_securite_journal` existe).
2. Sur le serveur, en administrateur : `2-configurer-mariadb.ps1 -CreerCompte -Base laborex_v1_db` (relance : le
   compte reçoit le droit d'écrire le journal de sécurité ; rien d'autre ne change).
3. Le pharmacien : `7-cle-archives.ps1 -Installer -ComptePayara <compte de Payara s'il n'est ni SYSTEM ni
   administrateur>`. Recopier la clé sur papier (ou `-Imprimer`, ou `-EcrireSur E:\cle-archives-prestige.txt` sur
   une clé USB que l'on retire), la ranger au coffre, puis `7-cle-archives.ps1 -Verifier` depuis la copie.
4. `KEY_SECURITE_BASE = 1` (si ce n'est pas déjà fait au lot 4.A).
5. Une sauvegarde complète à la main (`3-sauvegarde-complete.ps1 …`) : la ligne de `sauvegarde.log` dit « chiffree
   (empreinte de la cle …) », l'archive est `.aes`. Puis `4-copier-journal.ps1 …` : fichiers `.aes`.
6. Un essai de restauration tout de suite (`6-essai-restauration.ps1 -Base … -OptionsCible …`, clé saisie depuis la
   copie papier), puis **chaque mois** : c'est ce qui prouve que la copie de la clé est bonne et que les archives
   se relisent. L'onglet Sécurité et `sauvegarde.log` le rappellent au-delà de 31 jours ; le Centre de support
   ouvre un incident.
7. Onglet Sécurité : « Archives chiffrées : OUI », empreinte identique à celle du papier ; « Vérifier la copie de la
   clé des archives » depuis le papier : « conforme ».

Les archives faites avant l'étape 3 restent en clair : les détruire ou les garder dans un lieu sûr, selon la
politique de l'officine.

## 4. Tests

Unitaires (`mvn -o test`, JDK 11) :

- `ArchiveChiffreeTest` (6) : aller-retour sur 16 tailles de 0 à 1 Mo + 13 (taille chiffrée exacte, deux
  chiffrements différents), clé et texte jamais dans l'archive, mauvaise clé et quatre altérations refusées, archive
  tronquée et fichier quelconque refusés, blancs ignorés dans la clé, `estChiffree` / `longueurClaire`, et
  **rapprochement avec `chiffrement-archives.ps1`** : archive chiffrée par PowerShell relue par Java et inversement,
  mauvaise clé refusée par PowerShell sur une archive Java ;
- `CleArchivesTest` (4) : fichier DPAPI écrit et relu, empreinte, comparaison à temps constant (casse, blancs),
  messages sans secret (bloc illisible, fichier absent, mauvais format), fichier écrit par le script 7 relu par
  Java ;
- `ConservationTest` (+1) : nom et date d'une sauvegarde `.sql.gz.aes`.

Scripts (`src/test/e2e/securite/test-archives-chiffrees-scripts.js`, Windows) : deux instances MariaDB **jetables**
(ports 3327 avec journal binaire et 3328), base `essai_archives` créée par le test, compte `prestige_sauvegarde_e2e`,
clé, archives et bases retirés à la fin. Aucune base du poste n'est touchée.

Écran (`src/test/e2e/securite/test-securite-ecran.js`, un seul test à la fois ; `BASE`, `DB_TEST` + `E2E_BASE_LIBRE=1`,
`PAYARA_DOMAINE`) : les 23 cas du lot 4.B, puis les cas du lot 4.C par le vrai chemin de l'écran (Centre de support
> Stabilité du serveur > Sécurité et Sauvegardes), avec une clé installée par le vrai script 7 dans un fichier du
test (`KEY_SECURITE_FICHIER_CLE_ARCHIVES`), un dossier de sauvegardes du test et le compte d'application d'essai
comme compte de sauvegarde ; tout est retiré à la fin, le fichier de clé compris.

## 5. Résultats sur le poste (06/12/2026)

Serveur d'essai : Payara `domain3` (HTTP 10090, administration 10048), base `laborex_audit` (copie, 7,2 Go de données,
412 tables) ; MariaDB 10.6 et zstd 1.5.7 du poste ; WinRAR pour la voie RAR. `domain1`, `domain2`, `laborex_v1_db`,
`capitale` jamais touchés. Le pool de `domain3` visait `capitale` : le test l'a basculé sur `laborex_audit` le temps du
test (avec son compte d'application d'essai), puis remis tel qu'il était, redémarrage compris. `laborex_audit` portait
une ligne Flyway `7.2.40` d'une tentative de novembre : retirée avant l'essai, la migration de ce lot s'y est appliquée
au premier redémarrage (checksum vérifié ; `capitale`, qui porte aussi cette ancienne ligne, n'a rien reçu).

| Test | Résultat |
|---|---|
| `mvn -o test` : `ArchiveChiffreeTest` (6), `CleArchivesTest` (4), `ConservationTest` (+1), tests des lots A et B | **40 / 40** verts, dont le rapprochement PowerShell ↔ Java dans les deux sens |
| `test-archives-chiffrees-scripts.js` (scripts, instances jetables) | **21 / 21** (≈ 5 min) |
| … script 2 `-CreerCompte -Base` | compte dédié, options chiffrées, `GRANT INSERT` sur `t_securite_journal` seul (jamais `t_parameters`, jamais `ALL ON *.*`) |
| … à 0 | scripts 3 et 4 inchangés : `.sql.zst` en clair (en-tête zstd), copie identique, rien au journal de sécurité, code 0 |
| … à 1 sans clé | script 3 : archive en clair, « AVERTISSEMENT … 7-cle-archives.ps1 -Installer », ligne `ARCHIVE_NON_CHIFFREE ECHEC`, code 2 ; script 4 : idem |
| … script 7 | `-Installer -EcrireSur` : clé de 35 caractères écrite une fois sur le support, fichier DPAPI avec en-tête, empreinte et date, sans la clé ; `-Lire` ; `-Verifier` : bonne clé « conforme » (code 0), mauvaise « DIFFERENTE » (code 1), rien d'autre que l'empreinte ; `-Installer` sans `-Remplacer` refusé, la clé reste |
| … à 1 avec clé, RAR | `.sql.rar.aes` (en-tête `PRSTAES1`), aucun `.rar` en clair nulle part, dossier privé vide, code 0 |
| … à 1 avec clé, zstd | `.sql.zst.aes` chiffré à la volée, copie identique, « chiffree (empreinte de la cle …) » et « RAPPEL » dans `sauvegarde.log` ; l'archive ne contient ni en-tête zstd, ni SQL, ni la clé |
| … script 4 à 1 | fichiers de journal `.aes`, « chiffre (empreinte …) », second passage : copies reconnues, un seul nouveau fichier |
| … script 6, clé saisie | archive déchiffrée (1 s), base restaurée sur l'instance cible, journal rejoué : la vente faite après la sauvegarde est retrouvée (3 ventes, 8 000 des deux côtés), « restauration conforme », `ESSAI_RESTAURATION OK` au journal et dans `essai-restauration.log`, dossier privé vide, code 0 |
| … script 6, mauvaise clé | « cle d'archive incorrecte ou archive alteree », `ESSAI_RESTAURATION ECHEC`, code 1, rien ne reste |
| … rotation | règle inchangée appliquée aux `.aes` comme aux claires ; plus de « RAPPEL » après l'essai réussi |
| … secrets | la clé n'apparaît ni dans les journaux des scripts, ni dans leurs sorties, ni dans `t_securite_journal`, ni dans les fichiers DPAPI ; fichier de clé lisible par SYSTEM, administrateurs et le compte donné seulement ; instances arrêtées et tout retiré |
| `test-securite-ecran.js` (écran, domain3) | **37 / 37** (26 min, cinq redémarrages de Payara, deux sauvegardes complètes) : les 23 cas du lot 4.B inchangés, plus 14 cas du lot 4.C |
| … sans clé | « Archives chiffrées NON », marche à suivre, essai JAMAIS, pas de champ de clé ni de rappel |
| … « Sauvegarder maintenant » à 1 sans clé | fichier `.sql.gz` en clair (en-tête gzip), 489,9 Mo en 102 s, message « Archive non chiffrée : clé des archives absente (… -Installer) », pas de cadenas ni de « 1 bis » ; onglet Sécurité : « Dernière sauvegarde intégrée EN CLAIR » |
| … clé installée par le vrai script 7 | « OUI », empreinte et date affichées, jamais la clé ; fichier DPAPI sans la clé ; rappel « aucun essai de restauration réussi à ce jour » ; champ de vérification visible |
| … vérification de la copie de la clé | refusée sans le bon mot de passe de session (`CLE_ARCHIVES REFUSE`, champ vidé) ; mauvaise copie : « différente », empreinte seule (`REFUSE`) ; bonne copie avec des espaces : « conforme » (`CLE_ARCHIVES OK`), aucune valeur de clé dans le message ni le journal, champs vidés |
| … essai de restauration | vieux de 40 jours : date et auteur, rappel « depuis le … » ; récent : plus de rappel, « prochain au plus tard le » à 31 jours |
| … « Sauvegarder maintenant » à 1 avec la clé | `.sql.gz.aes` (en-tête `PRSTAES1`), 489,9 Mo en **80 s** (le chiffrement en flux ne coûte rien de mesurable), cadenas dans l'historique, « 1 bis » dans la marche à suivre, pas de `.partiel` ; archive déchiffrée par `Dechiffrer-Fichier` du script de l'officine : 412 / 412 tables et « Dump completed » ; **valorisation du stock sur l'archive chiffrée** affichée ; onglet Sécurité : « CHIFFRÉE » avec le nom du fichier |
| … secrets | aucun mot de passe ni la clé dans 0,85 Mo de `server.log` (tous les fichiers tournés), ni dans les 39 réponses de l'API de sécurité, ni dans `t_securite_journal` ; aucune fenêtre, aucune erreur JavaScript |
| … remise | pool remis (compte, mot de passe, base `capitale`), Payara redémarré, alias retiré, paramètres, journal, comptes, sauvegardes et fichiers du test (clé comprise) retirés ; `KEY_SECURITE_BASE = 0` |

Corrigé pendant ces essais : dans `2-configurer-mariadb.ps1`, une variable locale `$base` (chemin du journal binaire)
écrasait le paramètre `-Base` (PowerShell ne distingue pas la casse) : le droit d'écrire le journal n'était jamais posé ;
le script dit désormais aussi quand la table manque. Côté tests : les archives du script 3 sont nommées à la minute
(attente d'une nouvelle minute entre deux sauvegardes), les commutateurs PowerShell ne se passent pas entre apostrophes,
le compte d'essai reçoit les droits globaux de lecture du compte de sauvegarde (export des fonctions), et le fichier
d'identifiants du test est écrit chiffré par `identifiants-sauvegarde.ps1` (la sauvegarde intégrée refuse un fichier en
clair, lot 4.A).

Non fait ici : essai sur le banc Linux ; impression (`-Imprimer`) ; master password de Payara (Q4.4) ; lot 4.0 ;
essai de charge sur domain2.

## 6. Retour arrière

- `KEY_SECURITE_BASE = 0` : les scripts et la sauvegarde intégrée reviennent au clair, l'onglet disparaît. Les
  archives `.aes` déjà faites restent lisibles **avec la clé** (script 6, ou `Dechiffrer-Fichier`) ; la garder tant
  qu'il en reste.
- `7-cle-archives.ps1 -Retirer` : plus de chiffrement, signalé à chaque sauvegarde (code 2) tant que `KEY_SECURITE_BASE`
  vaut `1`.
- Redéployer le WAR précédent : le paramètre et le commentaire de colonne restent sans effet ; une archive `.aes`
  n'est alors plus valorisable depuis l'écran (le script 6 et `Dechiffrer-Fichier` la lisent toujours).

## 7. Limites

- La clé ne doit exister que chez le pharmacien et, chiffrée, sur le serveur : si le serveur et le papier
  disparaissent ensemble, les archives sont illisibles. C'est le prix du risque S6 ; l'essai mensuel et la copie
  vérifiée (`-Verifier`, champ de l'onglet) limitent le risque d'une copie fausse.
- Le support à distance ne peut pas lire une archive sans la clé : il la demande au pharmacien le jour de la
  restauration.
- DPAPI est propre au poste : après un changement de serveur, relancer `-Installer -Remplacer` avec la **même** clé
  (saisie depuis le papier) pour que les anciennes archives restent lisibles par Prestige.
- Chiffrement en flux : le temps de sauvegarde augmente peu (voir §5) ; la valorisation d'une archive chiffrée
  déchiffre en lisant, sans fichier intermédiaire.
- Le master password de Payara (Q4.4), le lot 4.0 et l'essai de charge sur domain2 restent à faire sur site.
