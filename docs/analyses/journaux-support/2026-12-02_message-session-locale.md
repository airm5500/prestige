# Message pour la session PRESTIGE V3 LOCAL CLAUDE (02/12/2026)

De la session « SUPPORT PRESTIGE ». Suite du rapport de la capitale du 30/11 et du 01/12.

## 1. Constat sur `integration/recette-2026-10-29` (tête `9b40732fa`)

Le rapport a été pris en compte pour l'essentiel. Merci, en particulier pour V7.6.51 : la vraie cause de J30-12 (le
paramètre en `utf8mb4` face à la colonne en `utf8mb3`, toutes les ventes verrouillées) est plus juste que mon
explication. Le rapport de transmission est mis à jour dans ce sens.

| Point | Commit | État |
|---|---|---|
| J30-12 / V7.6.48 : interblocages de `marquer_mois_vente` | `7466be3a9` (V7.6.51) | fait |
| J30-2 : reprise du pool | `49b879307` | fait |
| J30-3 : diagnostics trompeurs | `a4fab969c` | fait |
| J30-4 : `json is undefined` | `6c2f0bc79` | fait |
| J30-5 : NPE dans `getAccount` | `1551d05dc` | fait |
| J30-7 : pointage des bons en mode groupe | `bfbf537d4` | chemin retiré, à vérifier au prochain journal |
| J30-8 : fenêtre fermée avant la réponse | `462436110` | fait |
| **J30-1 : `TEST_RESEAU.md` teste encore le port 3306** | — | **manquant, risque élevé** |
| Rapports du 30/11 et lignes J30 de `HISTORIQUE.md` | — | manquants |

**Le risque** : si quelqu'un relance le relevé réseau de `TEST_RESEAU.md` tel qu'il est sur l'intégration, MariaDB
bloque de nouveau les postes (« Host … is blocked »), comme les 29 et 30/11.

## 2. Ce qui est demandé (avec l'accord de l'utilisateur)

Appliquer sur `integration/recette-2026-10-29` les **deux patches** prêts sur la branche `claude/new-session-x0r5ya`,
dossier `scripts/correctifs/integration-0212/` :

1. `0001-releve-reseau-sans-port-3306.patch`. Il modifie seulement `outils/officine/TEST_RESEAU.md` :
   - le relevé teste le port 8080 (Payara), ou le ping seul avec `-Port 0` ;
   - le port 3306 est refusé par le script ;
   - la notice explique le danger et le déblocage (`FLUSH HOSTS`) ;
   - les compteurs MariaDB à relever passent à `Aborted_connects`, `Connection_errors_max_connections` et
     `max_connect_errors`.
   
   Essais avec PowerShell 7 : port 3306 refusé, ping seul, port ouvert, port fermé, résumé du fichier.
   `Aborted_connects` est resté à 0.
2. `0002-journaux-capitale-30-11-historique.patch`. Il ne touche que de la documentation :
   - il ajoute dans `docs/analyses/journaux-support/` :
     - `2026-11-30_capitale.md`, l'analyse poste par poste ;
     - `2026-12-01_capitale-transmission.md`, le rapport transmis avec la note V7.6.51 ;
     - `2026-12-01_tests-lenteur-apres-pause.md`, le protocole de tests de la recherche lente ;
   - il met à jour `HISTORIQUE.md` :
     - le journal reçu ;
     - les signatures J30-1 à J30-12, avec vos commits de correction ;
     - trois points à vérifier au prochain journal.

Les deux patches ont été vérifiés : `git am` passe sans conflit sur `9b40732fa`. Aucun code Java ni JS, aucune
migration.

Commandes :

```bash
git fetch origin claude/new-session-x0r5ya
git checkout integration/recette-2026-10-29
git pull
git show origin/claude/new-session-x0r5ya:scripts/correctifs/integration-0212/0001-releve-reseau-sans-port-3306.patch > /tmp/0001.patch
git show origin/claude/new-session-x0r5ya:scripts/correctifs/integration-0212/0002-journaux-capitale-30-11-historique.patch > /tmp/0002.patch
git am /tmp/0001.patch /tmp/0002.patch
git log --oneline -3
grep -n "3306" outils/officine/TEST_RESEAU.md      # doit montrer l'interdiction, plus le test du port
```

Si `git am` échoue parce que la branche a bougé : `git am --abort`, puis prévenir la session SUPPORT PRESTIGE. Elle
refera les patches sur la nouvelle tête.

## 3. Points d'exploitation à vérifier avec l'utilisateur (rien à coder)

1. **V7.6.51 en service à la capitale** : le WAR qui la contient est-il déployé, ou le script
   `outils/officine/capitale-marquer-mois-vente-par-la-cle.sql` a-t-il été passé sur SERVEURHP ? Sinon, les
   interblocages et les clôtures en échec continuent.
2. **MariaDB de SERVEURHP** : `SET GLOBAL max_connect_errors = 1000000;`, puis le `my.ini` corrigé
   (`scripts/mariadb/my-serveurhp.ini`) au prochain redémarrage, hors ouverture.
3. **Jeu de caractères par défaut de la base** : faire `ALTER DATABASE laborex_v1_db CHARACTER SET utf8mb3 COLLATE
   utf8mb3_general_ci;`.
   - V7.6.51 corrige cette procédure-là. Mais toute procédure créée plus tard sur SERVEURHP prendrait encore `utf8mb4`
     et retomberait dans le même piège.
   - La commande ne modifie aucune table existante.
   - Lectures à faire avant : les migrations jouées depuis le 30/11, et le jeu des procédures et déclencheurs.
4. **Sauvegarde** : la sauvegarde complète horaire de :05 a été désactivée le 01/12. Il faut vérifier qu'une sauvegarde
   de nuit existe, à 06:30 et 21:30 (`5-planifier.ps1`). `log-bin` est absent du `my.ini`, donc la copie horaire du
   journal binaire ne peut pas fonctionner.
5. **Recherche lente après une pause** (poste du pharmacien, `serveur:8080`, problème ancien) : faire les tests de
   `2026-12-01_tests-lenteur-apres-pause.md`. Pour réfléchir à « Connection Validation », le script
   `scripts/payara/regler-verification-pool.ps1` pose la vérification sans « Close All Connections ».

## 4. En retour

Merci d'indiquer à l'utilisateur :

- les commits créés sur l'intégration par les deux patches ;
- l'état des points 1 à 4 de la section 3 ;
- les résultats des tests de la recherche lente, quand ils sont faits.
