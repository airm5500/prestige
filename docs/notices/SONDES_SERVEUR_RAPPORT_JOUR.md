# Sondes du serveur et rapport du jour (plan des sondes, étapes C et D, 16/12)

Cette notice s'adresse à la personne qui installe Prestige dans une officine. Elle explique comment activer les mesures
du serveur (étape C), puis comment lire le rapport du jour (étape D).

Le but : quand un poste « gèle », savoir le lendemain si le gel venait du réseau, de la base, du serveur Java ou du
navigateur. Aucune donnée de patient n'est relevée :

- les routes sont notées avec `{id}` à la place des identifiants ;
- de MariaDB, on garde seulement l'heure, la durée, la machine cliente et la nature de la requête (verbe et table),
  jamais son texte.

## 1. Ce qui est relevé, et où

Chaque Payara (le serveur et chaque caisse qui a son propre Payara) écrit ses journaux dans le dossier `logs` de son
domaine :

- **un fichier par jour** ;
- **20 Mo au plus par fichier** (au-delà, une ligne « plafond » est posée et le rapport le signale) ;
- **gardés 30 jours**.

| Fichier | Contenu | Qui l'écrit |
|---|---|---|
| `sonde-gels-AAAA-MM-JJ.log` | gels du navigateur, envoyés par la sonde (étape B) | l'écran de chaque poste |
| `requetes-lentes-AAAA-MM-JJ.log` | chaque appel de plus d'une seconde : heure, route, durée, statut, utilisateur, poste, identifiant de la sonde | le filtre des appels `/api` |
| `garde-AAAA-MM-JJ.log` | une ligne par minute : processeur, mémoire, disque libre, temps d'écriture du disque, aller-retour vers la base, pauses du ramasse-miettes ; démarrages et arrêts | le chien de garde du serveur |
| `rapport-jour-AAAA-MM-JJ.json` | le rapport d'un jour passé, produit chaque nuit à 0 h 20 et gardé 30 jours | le serveur |

Le chien de garde de la stabilité n'ouvre plus, chaque minute, trois connexions de contrôle vers la base : il en ouvre
une seule toutes les dix minutes, et une seconde seulement si la première échoue. Ces connexions remplissaient le
journal `.err` de MariaDB.

## 2. Activer l'étape C (hors des heures d'ouverture)

1. **Payara, sur le serveur et sur chaque caisse qui a son propre Payara.** Lancer :

   ```powershell
   .\1-configurer-payara.ps1 -Mesures -Redemarrer
   ```

   Ce script pose deux réglages :

   - `-XX:+ExplicitGCInvokesConcurrent` : un `System.gc()` ne bloque plus le serveur pendant une seconde entière ;
   - la rotation du journal de Payara à 20 Mo, au lieu de 2 Mo. Sinon le journal du matin est perdu avant que l'on
     vienne le lire.

   On peut aussi les poser depuis l'écran **Stabilité du serveur > Réglages conseillés**. Les lignes « Ramasse-miettes
   explicite » et « Rotation du journal de Payara » y donnent la commande à copier.

2. **MariaDB, sur le serveur.** Lancer :

   ```powershell
   .\10-mesures-mariadb.ps1 -Redemarrer
   ```

   Le script demande le mot de passe root (saisie masquée). Ensuite :

   - **Journal des requêtes lentes** (plus d'une seconde) : actif tout de suite, sans redémarrage, et écrit dans
     `my.ini` après une copie datée.
   - **`skip-name-resolve`** : MariaDB ne cherche plus le nom de chaque machine qui se connecte.
     - Il est posé seulement si aucun compte n'est déclaré par un nom de machine.
     - Sinon, le script refuse et nomme les comptes à déclarer par leur adresse IP.
     - Il prend effet au redémarrage de MariaDB : toutes les caisses sont coupées quelques secondes.

   L'écran **Réglages conseillés** affiche aussi `long_query_time` (conseillé : 1 s) et `skip_name_resolve`. Il ne pose
   jamais `skip_name_resolve` lui-même : seul le script peut vérifier les comptes avant de le faire.

3. **Vérifier.**

   - `.\10-mesures-mariadb.ps1 -Lire` affiche les lignes de `my.ini`.
   - `.\1-configurer-payara.ps1 -Lire` affiche `ExplicitGC` et la rotation.
   - Dans **Réglages conseillés**, les lignes passent à « Correct ».

Pour revenir en arrière :

- Payara : `.\1-configurer-payara.ps1 -Annuler`.
- MariaDB : remettre la copie `my.ini.avant-AAAAMMJJ-HHMMSS` et redémarrer MariaDB.

## 3. Lire le rapport du jour (étape D)

Ouvrir **Centre de support > Stabilité du serveur > Rapport du jour**. Il faut le droit de l'écran « Stabilité du
serveur ».

1. **Choisir la période.** Le champ « Période » propose Aujourd'hui, Hier, Ce mois, Mois précédent, ou deux dates saisies. La période couvre 31 jours au
   plus. Cliquer sur **Afficher**.
2. **Lire la grille du haut.** Elle compte une ligne par jour et par poste. On y trouve :
   - les relevés de la sonde, le nombre de gels et le pire gel ;
   - les requêtes de plus d'une seconde et la pire d'entre elles ;
   - les opérations lentes et les requêtes lentes de MariaDB ;
   - les pauses notables du ramasse-miettes (100 ms ou plus) ;
   - les minutes de coupure vers la base et les redémarrages.

   « ce serveur » marque la ligne du poste dont le Payara a produit le rapport.
3. **Cliquer sur une ligne** pour afficher le détail du jour en dessous. Une phrase résume la journée et la machine :
   processeur au plus haut, mémoire et disque libres au plus bas. Les onglets du détail sont :
   - **Requêtes lentes** : heure, poste, utilisateur, route, durée, statut, et l'identifiant de la sonde. Cet
     identifiant est le même que celui du gel côté navigateur : c'est lui qui relie les deux.
   - **Gels** : chaque gel avec son **origine probable**. L'origine est choisie dans cet ordre, de la première à la
     dernière :
     1. *réseau* : la base était injoignable cette minute-là ;
     2. *base* : une requête lente de MariaDB couvrait le gel ;
     3. *serveur* : une requête lente de ce Payara, venue du même poste, couvrait le gel ;
     4. *navigateur* : aucune des trois.

     L'origine est *inconnue* pour un gel connu seulement par le cumul de la sonde.
   - **Minutes difficiles** : les minutes où au moins un signe est apparu (gel, requête lente, MariaDB, pause, coupure),
     avec les postes concernés. C'est la vue la plus rapide pour retrouver « l'incident de 10 h 40 ».
   - **MariaDB** : les requêtes lentes de la base, si MariaDB est sur la même machine que ce Payara. Sinon, la phrase du
     résumé en donne la raison (base sur une autre machine, journal lent arrêté, fichier introuvable).
   - **Ramasse-miettes** : les pauses de 100 ms ou plus, lues dans le `gc.log` posé par `1-configurer-payara.ps1`.
   - **Coupures et redémarrages** : les coupures vers la base, minute par minute, et les démarrages et arrêts du
     serveur.
4. **Télécharger.** Ce bouton produit une page HTML autonome de la période. Elle s'envoie au support sans rien
   installer.

Une caisse qui a son propre Payara produit son propre rapport. Pour le voir, ouvrir l'écran depuis cette caisse.

## 3 bis. Rapports des caisses, au serveur (19/12)

Ouvrir **Centre de support > Rapports des caisses** (même droit que « Stabilité du serveur »).

1. **Onglet « Caisses à interroger ».** Une ligne par caisse qui a son propre Payara : son adresse (nom de la machine
   ou IP), le port de Prestige (8080 en général) et un nom affiché. « Ajouter une caisse », saisir dans la grille,
   puis « Enregistrer la liste » : un second clic dans le bouton confirme. 30 caisses au plus.
2. **Rien à saisir sur la caisse.** Le serveur et les caisses partagent une clé, tirée au hasard au premier
   enregistrement et gardée dans la base commune (`SUPPORT_RAPPORT_JETON`). Elle ne s'affiche jamais. Chaque appel du
   serveur est signé avec elle et vaut 5 minutes : l'heure des caisses doit être juste.
3. **Onglet « Rapports du jour ».** Même grille que le rapport du jour, avec une colonne « Source » (serveur ou
   caisse). Au-dessus, l'état de chaque caisse : joignable, injoignable (pas de réponse en 8 s, caisse éteinte), version
   trop ancienne (mettre la caisse à jour), clé refusée, ou déjà comptée (la même caisse inscrite deux fois, ou le
   serveur lui-même). Les caisses sont interrogées en même temps : l'écran attend 8 secondes au plus.
4. Le **détail** d'une ligne et **Télécharger** marchent pour chaque source. La page téléchargée a une partie par
   source et nomme les caisses non lues.
5. **Limites.** Un appel signé peut être rejoué pendant ses 5 minutes de validité (lecture seule, rien de nominatif
   dans la réponse). Postes « auto- » : une caisse dont l'adresse change dans la journée (DHCP) n'est pas regroupée et
   garde plusieurs lignes ; seule une adresse IPv4 regroupe. Le remède durable est de nommer la caisse par « Ce poste ».

## 4. Preuves (tests)

| Contrôle | Test | Rouge sur l'ancien code (ou défaut remis) | Vert |
|---|---|---|---|
| Une connexion de contrôle toutes les 10 min, au lieu de 3 par minute | `TrajetBaseEspacementTest` | 720 mesures par jour, jusqu'à 3 connexions par mesure | de 140 à 150 mesures, 1 connexion ; 2000 journées au hasard (graine fixe) |
| Seuil MariaDB à 1 s, `skip_name_resolve` jamais appliqué par l'écran, ramasse-miettes explicite, rotation du journal | `MesuresServeurReglagesTest` | « 2 s : à baisser », attendu A_AJUSTER, obtenu OK | 5000 configurations de rotation au hasard |
| Agrégats du rapport (gels dédoublonnés, totaux = somme des postes, origine des gels, rien de nominatif) | `RapportJourCoherenceTest` | dédoublonnage retiré : 22 gels comptés au lieu de 18 | 2000 journées au hasard (graine fixe) |
| Règles du script MariaDB (comptes par nom, `localhost` seul, `my.ini` sans doublon) | `10-mesures-mariadb.ps1 -Essai` | variable d'essai qui écrasait le paramètre `$Ini` : 2 échecs | 17 contrôles |
| Règles du script MariaDB après contre-vérification (IPv6, casse des comptes, liste vide, commentaire en fin de ligne, secret jamais affiché) | `10-mesures-mariadb.ps1 -Essai` | ancien script : 5 échecs | 24 contrôles |
| Points de la contre-vérification (journal écrit hors de la requête, route du modèle, nature SQL sans valeur, fin du gel, coupure ≠ erreur, redémarrages, fenêtres, MariaDB, `gc.log`, rapport gardé, seuil décimal, liste fermée) | `SondesContreVerificationTest`, `SlowRequestFilterJournalTest` | les 14 tests échouent (par exemple « SELECT dupont », requête retenue 3035 ms) | 83 tests de la série |
| Rapports des caisses : fusion (doublons, totaux = somme des sources, caisse absente), liste des caisses, signature entre postes | `RapportCaissesCoherenceTest` | dédoublonnage des sources retiré : 4 lignes au lieu de 1 (`codex-rapports-caisses-1912/preuves-rouge.txt`) | 5000 fusions, 2000 signatures (graine fixe) |
| Rapports des caisses : fichier JSON de la caisse = grille = détail = page HTML ; états des caisses ; route protégée ; ergonomie à trois tailles ; bilan | `src/test/e2e/sondes/test-rapports-caisses-1912.js` (domain8 serveur, domain6 caisse sur sa propre base) | passages 1 à 4 : erreur JavaScript, écriture hors transaction, colonne trop courte (`rapports-caisses-e2e-1` à `-4.log`) | 49 vérifications sur 49 (`rapports-caisses-e2e-5.log`) |
| Une requête lente provoquée (table verrouillée 1,8 s au clic sur « Arrêts ») se retrouve identique dans le journal, le rapport, la grille et la page téléchargée ; ergonomie à 1280 × 600 ; bilan avant / après | `src/test/e2e/sondes/test-rapport-jour-1612.js` (domain8, base d'essai) | `Ext.Date.diff` inexistant : erreur JavaScript et téléchargement impossible ; en-têtes coupés (`codex-sondes-cd-1612/e2e-5.txt`, `e2e-6.txt`) | 37 vérifications sur 37 (`e2e-7.txt`) |

Contre-vérification par Codex (lecture seule) : consignes, retour et compte rendu point par point dans
`docs/notices/codex-sondes-cd-1612/`.
