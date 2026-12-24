# Essai de l'application 5.24.0 sur un vrai serveur (demande 90)

But : vérifier avec de vrais terminaux que le BL passe de Paul à Marie sans que Marie le perde. Durée : 20 à 30 minutes.

## Avant de commencer

| À réunir | Détail |
|---|---|
| Deux terminaux avec Prestige Mobile **5.24.0+78** | A est partagé par Paul et Marie, B sert à Tiers |
| Le même réseau que le poste | adresse à saisir dans l'application : `http://192.168.1.50:15090/prestige` (l'IP peut changer : la relire avec `ipconfig`) |
| Pare-feu ouvert sur le port 15090 | aujourd'hui il bloque les terminaux ; voir ci-dessous |
| Serveur d'essai domain8 réservé | copie de base `providence`, jamais une officine |

**Pare-feu.** Dans un PowerShell ouvert en administrateur, pour le réseau local seulement :

```powershell
New-NetFirewallRule -DisplayName "Essai mobile 5.24" -Direction Inbound -Protocol TCP -LocalPort 15090 -RemoteAddress LocalSubnet -Action Allow
```

Tant qu'elle est en place, tout appareil du réseau local peut joindre ce serveur d'essai. À retirer dès la fin :

```powershell
Remove-NetFirewallRule -DisplayName "Essai mobile 5.24"
```

**Lancement**, avec `ESSAI_DOSSIER=D:/projet/p3/essai-524` et sous le verrou de domain8 (Claude Code le fait à la demande) :
`outils/essais/essai-reservation-bl-mobile.js mener 60`. L'outil crée le BL `ZZE524-BL1` (3 lignes) et les comptes
`zzpaul`, `zzmarie`, `zztiers`. Leurs mots de passe, tirés au hasard, sont dans `D:\projet\p3\essai-524\comptes.txt`.

**À ne pas faire pendant l'essai :** aucune vente (la certification FNE de cette copie est en mode production), pas de lot,
pas d'entrée en stock du BL. Les comptes d'essai ont tous les droits : ils n'existent que le temps de l'essai.

## Les étapes

L'étape 2 suit directement l'étape 1, Paul ayant encore le BL ouvert. Ensuite, entre deux étapes, fermer le BL partout et
attendre la ligne « libère le BL » (ou 2 minutes).

| N° | À faire | Attendu sur les terminaux | Attendu dans le suivi |
|---|---|---|---|
| 1 | Paul ouvre le BL sur A. Tiers l'ouvre sur B. | B est refusé : « Ce BL est déjà ouvert par… » | `paul ouvre le BL`, rien pour tiers |
| 2 | Paul **se déconnecte sans fermer le BL**. Tiers l'ouvre aussitôt sur B, puis le ferme. | B obtient le BL sans attendre 2 minutes | `paul libère le BL` dans les 3 s (engagement de l'application), puis `tiers ouvre le BL` ; ou, s'il est très rapide, `tiers ouvre le BL, après paul` |
| 3 | Paul rouvre le BL sur A. **Marie se connecte sur A à sa place** (badge ou connexion rapide), ouvre aussitôt le BL et n'y touche plus pendant 1 minute. Tiers essaie sur B plusieurs fois. | Marie a le BL ; B toujours refusé | `paul libère le BL` puis `marie ouvre le BL`, ou `libérée puis reprise aussitôt`. `réservation reprise sans avoir été libérée` : à noter, la libération n'est pas partie ou est arrivée trop tard ; Marie n'est pas gênée. **Aucune ligne « À VÉRIFIER », aucun « marie libère le BL »** |
| 4 | Refaire l'étape 3 trois fois, le plus vite possible. | Pareil | Pareil |
| 5 | Paul ouvre le BL sur A. **Couper le réseau de A**, Paul se déconnecte, remettre le réseau, Marie se connecte. Attendre sans ouvrir le BL. | La déconnexion ne bloque pas plus de quelques secondes. B refusé, puis accepté un peu plus de 2 minutes après le dernier signal de Paul | **aucun** « libère le BL », puis `réservation de paul expirée` |
| 6 | Paul pointe 10 sur la ligne 1. Marie prend sa place, ouvre le BL et pointe 8 sur la même ligne. | La ligne montre 8 | `D1=10 paul`, puis `D1=8 marie` |
| 7 | Réseau de A coupé, Paul pointe 5 sur la ligne 2. Il se déconnecte, réseau remis. Marie pointe 6 sur la ligne 2, puis **confirme l'envoi des quantités en attente**. | L'application refuse la quantité de Paul : « Déjà pointée sur le serveur » | `D2=6 marie`, jamais `D2=5` ensuite. C'est l'application qui protège ici : le serveur, lui, accepterait le 5 |

Si l'application ne permet pas de se déconnecter ou de se connecter sans réseau (étapes 5 et 7), le noter : l'étape est
« non jouée », pas « réussie ».

## Avec l'application 5.27.0+81

Message du mobile du 24/12 : les écritures en attente restent rattachées à leur auteur. Les étapes 1 à 6 ne changent pas.
L'étape 7 est remplacée, et l'étape 8 s'ajoute. Noter la version installée sur chaque terminal avant de commencer.

| N° | À faire | Attendu sur les terminaux | Attendu dans le suivi |
|---|---|---|---|
| 7 | Réseau de A coupé, Paul pointe 5 sur la ligne 2 et se déconnecte. Réseau remis, Marie se connecte, ouvre le BL et pointe 6 sur la ligne 2. Elle confirme. Elle ferme le BL, puis Paul se reconnecte et l'ouvre. | L'application demande confirmation à Marie avant de remplacer la saisie de Paul | `D2=6 marie`, **jamais `D2=5`**, même après le retour de Paul |
| 8 | Réseau de A coupé, Paul pointe 20 sur la ligne 3. **Arrêter l'application**, remettre le réseau, la relancer. Marie se connecte et ouvre le BL 1 minute, puis le ferme. Paul se reconnecte, puis demande de réessayer. | La quantité de Paul est toujours là à son retour | Rien sur `D3` tant que Marie est connectée, ni au retour de Paul avant sa demande ; ensuite `D3=20 paul` |

**Bloquant aussi :** `D3=20 marie`, ou `D2=5` après `D2=6 marie`.

## Résultat

L'essai est réussi si toutes les étapes donnent l'attendu. **Bloquant pour l'officine :** une ligne « À VÉRIFIER » ou
« marie libère le BL » aux étapes 3 ou 4, Marie refusée sur A, ou une quantité de Paul qui remplace celle de Marie. Pour un défaut, noter l'heure et l'étape :
le journal est dans `D:\projet\p3\essai-524\journal.txt`.

Une ligne « À VÉRIFIER » est normale si la même personne a fermé puis rouvert le BL : aux étapes 3 et 4, Marie n'y touche
pas, donc toute alerte est un défaut.

**Limites du suivi :** il lit la base environ deux fois par seconde. Une réservation perdue et reprise dans la même seconde que
son ouverture ne se verrait pas ; or l'application ne la redemande que toutes les 20 secondes, une vraie perte dure donc
plus longtemps. L'essai peut montrer un défaut ; il ne prouve pas à lui seul qu'il n'en reste aucun.

**Non couvert :** la session de Paul fermée par expiration, qu'on ne provoque pas simplement ici ; et le cas déjà connu où
Marie recompte exactement la quantité d'avant la saisie de Paul.

## Fin

Créer le fichier `D:\projet\p3\essai-524\STOP` : l'outil retire le BL et les comptes. S'il a été arrêté brutalement, le lancer
avec `retirer`. Retirer ensuite la règle de pare-feu.
