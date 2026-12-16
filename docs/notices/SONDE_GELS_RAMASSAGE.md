# Sonde des gels 2.0 : rapporter les fichiers de chaque poste

## Pourquoi un fichier par poste

Chaque caisse a son propre Payara, relié à la base du serveur par le réseau. La sonde de chaque poste écrit donc
dans le fichier de **son** Payara :

```
<domaine Payara du poste>\logs\sonde-gels-AAAA-MM-JJ.log
```

par exemple `D:\payara5\payara5\glassfish\domains\domain1\logs\sonde-gels-2026-12-16.log`.

C'est voulu : quand le réseau entre une caisse et le serveur se coupe (capitale), la caisse continue d'écrire ses
mesures chez elle. Un envoi centralisé sur le serveur serait perdu justement pendant ces coupures.

Chaque ligne porte :
- `poste` : le nom saisi dans *Fichier journal › Ce poste* ; à défaut, le nom de la machine quand Prestige est ouvert
  sur le poste même du Payara ; à défaut, un identifiant tiré une fois par le navigateur (`auto-xxxxxxxx`). Jamais
  une adresse IP. `posteSource` dit lequel (`saisi`, `machine`, `auto`, `inconnu`) ;
- `serveur` et `domaine` : le Payara qui a reçu la ligne ;
- `version` : `2.0` pour la nouvelle sonde (vide pour une plus ancienne).

Conseil : nommer chaque poste une fois (*Fichier journal › Ce poste*), surtout les postes qui ouvrent Prestige sur
le Payara d'un autre poste. Un poste `auto-…` reste reconnaissable d'un jour à l'autre, mais pas par son nom.

## Ce que fait l'officine

Pour la journée à analyser (le lendemain, ou le soir après la fermeture) :

1. Sur **chaque poste qui a son propre Payara** (serveur et caisses), copier le fichier
   `logs\sonde-gels-AAAA-MM-JJ.log` du domaine Payara.
2. Le ranger dans **un dossier au nom du poste**, tous ces dossiers réunis dans un même dossier :

   ```
   officine-2026-12-16\
       serveur\sonde-gels-2026-12-16.log
       caisse1\sonde-gels-2026-12-16.log
       caisse2\sonde-gels-2026-12-16.log
   ```

   On peut aussi copier le dossier `logs` entier du poste (le script cherche le fichier dans les sous-dossiers), ou
   compresser le dossier d'un poste (`caisse2.zip`).
3. Envoyer le dossier `officine-AAAA-MM-JJ` (ou son .zip) au support.

Un poste éteint ou sans Prestige ce jour-là n'a pas de fichier : le laisser tout de même avec un dossier vide, le
tableau le signale (« Dossiers sans fichier pour ce jour »), ce qui distingue un poste sans activité d'un fichier
oublié.

Les fichiers ne contiennent ni touche tapée, ni texte saisi, ni donnée de patient : des identifiants d'écran et de
champ, des chemins d'appel sans paramètre (les identifiants y deviennent `{id}`), des nombres et des heures.
Ils contiennent en revanche le nom des postes, des comptes et l'adresse IP de chaque caisse : ne pas les publier.

## Ce que fait le support

```powershell
python outils\diagnostic\ramasser-sonde-gels.py D:\analyses\officine-2026-12-16 2026-12-16 --csv tableau.csv
```

Le script lit tous les dossiers (et archives .zip), compte une seule fois un relevé vu deux fois (reconnu par son
onglet, son chargement et son numéro, même si sa date diffère) et affiche un tableau par poste. Les totaux d'un
chargement prennent le plus grand du détail et du cumul envoyé par la sonde : les listes d'un relevé sont plafonnées et
un relevé perdu manque au détail, pas au cumul du suivant ; les gels connus par le cumul seul sont en cause inconnue.
Test du script : `python outils\diagnostic\test_ramasser_sonde_gels.py`.

| Colonne | Sens |
|---|---|
| `releves` | lignes reçues pour ce poste |
| `relevesPerdus` | trous de numérotation et début manquant d'un même chargement de page (un relevé perdu en toute fin de chargement reste invisible) |
| `touches`, `touchesPlus1s` | touches mesurées, et celles affichées plus d'1 s après l'appui |
| `gels`, `gelsDemarrage`, `pireGelMs` | gels de 1 à 30 s pendant le travail, pendant les 30 premières secondes, le plus long |
| causes | retour Ajax, grille, mise en page, contrôleur, hors ExtJS (script hors des fonctions chronométrées, navigateur ou système) |
| `veilles` | écarts de plus de 30 s : mise en veille ou verrouillage, jamais comptés en gels |
| `ecartsCaches` | écarts pendant que la page était cachée (Firefox réduit, autre onglet), écartés |
| `touchesBloquees` | épisodes de touche bloquée (même touche plus de 15 fois en une seconde glissante ; flèches, effacement et pages exclus) |
| `autreSonde` | lignes signalant un ancien script Tampermonkey sur le poste : le retirer |
| `versions`, `recuPar` | version de la sonde, Payara qui ont reçu les lignes |

`--csv` écrit le tableau complet (une ligne par poste, séparateur `;`) ; `--json` écrit aussi la liste des dossiers
sans fichier et des fichiers qui ont atteint leur plafond de 20 Mo.

Les fichiers écrits par une sonde plus ancienne restent lisibles : le script compte alors comme veille tout « gel »
de plus de 30 s, comme le fait désormais le serveur.

## Lire un gel

Dans le fichier du poste, chaque gel donne sa `cause` et, pour un retour Ajax, le chemin de l'appel (`causeChemin`).
Les appels finis juste avant (`appelsAvant`) portent leur identifiant (`id`) et, pour l'API, leur durée dans Payara
(`dureeServeurMs`) : `ms − dureeServeurMs` est le temps passé sur le réseau. Une opération de vente lente donne de la
même façon `dureeServeurMs` et `reseauMs`. Une grande part réseau sur une caisse, aux mêmes heures que des coupures,
désigne le réseau entre cette caisse et le serveur.
