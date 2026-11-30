# Tester le réseau de l'officine

Objectif : trouver où le réseau coupe entre les postes et le serveur MariaDB.

Le journal d'erreurs de MariaDB (`SERVEUR.err`) a écarté MariaDB et le serveur : les lenteurs du 27/11 viennent du
réseau.

La méthode, en quatre temps :

1. enregistrer les coupures sur tous les postes en même temps, pendant une journée d'ouverture ;
2. contrôler chaque poste ;
3. contrôler l'équipement commun (switch, serveur, alimentation) ;
4. isoler le coupable en changeant une seule chose à la fois.

## 0. Ce que disent déjà les journaux du 27/11

| Heure | Postes touchés | Cause probable |
|---|---|---|
| 13:31 | blocage | à préciser avec le relevé de l'étape 1 |
| 14:38 et 17:45 | **tous** les postes en même temps | ce que tous les postes partagent : le switch principal, son alimentation, la carte réseau ou le câble du serveur, une boucle sur le réseau |
| 15:50 | **CAISSE4 seule** (déjà vu le 13/11) | ce qui est propre à CAISSE4 : son câble, sa prise, son port sur le switch, sa carte réseau ou sa mise en veille |

Ce jour-là, CAISSE4, 5 et 6 ont aussi eu des coupures de courant. Si le switch n'est pas branché sur un onduleur, une
micro-coupure suffit à couper tous les postes.

Avant de commencer, notez :

- l'adresse IP du serveur, avec `ipconfig` sur le serveur ;
- le nombre de switchs, s'ils sont branchés à la suite et sur quel onduleur.

## 1. Relevé continu sur chaque poste, pendant une journée

Faites ce relevé sur **chaque poste et sur le serveur**, pendant une journée d'ouverture complète.

Chaque seconde, le script écrit une ligne dans `C:\temp\reseau-NOMDUPOSTE.csv` :

- l'heure ;
- le temps de réponse du serveur (ping) ;
- l'ouverture du port 3306 de MariaDB. Ce test compte autant que le ping : un ping peut passer alors que la connexion de
  Prestige échoue.

### Mise en place

1. Copiez le bloc ci-dessous dans un fichier `C:\temp\surveiller-reseau.ps1`.
2. Remplacez `192.168.1.10` par l'adresse IP du serveur.
3. Sur le serveur lui-même, mettez à la place l'adresse du switch ou de la box : si le serveur perd lui aussi le
   contact, le problème est en amont des postes.

```powershell
param([string]$Serveur = "192.168.1.10", [int]$Port = 3306)
$journal = "C:\temp\reseau-$env:COMPUTERNAME.csv"
New-Item -ItemType Directory -Force C:\temp | Out-Null
if (-not (Test-Path $journal)) { "heure;ping_ms;port$Port" | Out-File $journal -Encoding utf8 }
while ($true) {
    $h = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $p = Test-Connection $Serveur -Count 1 -ErrorAction SilentlyContinue
    $ms = if ($p) { $p.ResponseTime } else { "PERDU" }
    $t = New-Object Net.Sockets.TcpClient
    try { $ok = $t.ConnectAsync($Serveur, $Port).Wait(2000) } catch { $ok = $false }
    $t.Close()
    "$h;$ms;$(if ($ok) { 'ok' } else { 'ECHEC' })" | Out-File $journal -Append -Encoding utf8
    Start-Sleep -Seconds 1
}
```

### Lancement

Le matin, sur chaque poste, ouvrez PowerShell (droits d'administrateur inutiles) et lancez la commande ci-dessous.
Laissez la fenêtre ouverte toute la journée, réduite.

```powershell
powershell -ExecutionPolicy Bypass -File C:\temp\surveiller-reseau.ps1 -Serveur 192.168.1.10
```

Le soir, fermez les fenêtres et rassemblez tous les fichiers `C:\temp\reseau-*.csv` dans un même dossier.

### Résumé d'un fichier

Cette commande donne le nombre de pertes et d'échecs d'un fichier, et le pire temps de réponse. Remplacez `CAISSE4`
par le nom du poste.

```powershell
$l = Import-Csv C:\temp\reseau-CAISSE4.csv -Delimiter ';'; "pertes ping : $(($l | ? ping_ms -eq 'PERDU').Count) ; echecs 3306 : $(($l | ? port3306 -eq 'ECHEC').Count) ; pire temps : $(($l | ? ping_ms -ne 'PERDU' | % { [int]$_.ping_ms } | Measure-Object -Maximum).Maximum) ms"
```

### Lecture des résultats

Un réseau local sain répond en **moins de 1 ms, sans aucune perte**.

| Ce qu'on voit | Où chercher |
|---|---|
| `PERDU` à la même seconde sur tous les postes | le switch, le serveur ou leur alimentation (étape 3) |
| `PERDU` sur un seul poste | son câble, son port ou sa carte réseau (étapes 2 et 4) |
| ping correct mais port en `ECHEC` | MariaDB ou le pare-feu du serveur |
| temps de réponse au-dessus de 10 ms | réseau saturé, boucle, Wi-Fi ou câble abîmé |

Comparez les heures des coupures avec celles du `journal_support` du même jour.

## 2. Contrôles sur chaque poste (5 minutes par poste)

### Vitesse de la carte réseau

```powershell
Get-NetAdapter | Select-Object Name, Status, LinkSpeed, MediaConnectionState
```

`LinkSpeed` doit valoir **1 Gbps**. Une carte à « 100 Mbps » signale presque toujours un câble ou une prise abîmés.

### Compteurs d'erreurs

Notez les valeurs, puis relancez la commande le lendemain. S'ils montent, le défaut est physique : câble, prise ou
port.

```powershell
Get-NetAdapterStatistics | Select-Object Name, ReceivedPacketErrors, ReceivedDiscardedPackets, OutboundPacketErrors
```

### Pertes physiques du lien enregistrées par Windows (7 derniers jours)

Ce sont les messages « câble débranché » de la carte réseau.

```powershell
Get-WinEvent -FilterHashtable @{LogName='System'; StartTime=(Get-Date).AddDays(-7)} | Where-Object { $_.Message -match 'déconnect|disconnect|link is down' -and $_.ProviderName -notmatch 'Kernel-Power' } | Select-Object TimeCreated, ProviderName, Id -First 30
```

### Conflit d'adresse IP

Deux appareils sur la même adresse se coupent l'un l'autre.

```powershell
Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Tcpip'; StartTime=(Get-Date).AddDays(-7)} -ErrorAction SilentlyContinue | Select-Object TimeCreated, Id, Message -First 10
```

### Test aux gros paquets

Ce test révèle un câble fragile qu'un ping ordinaire laisse passer. Il doit afficher **0 % de perte**.

```powershell
ping 192.168.1.10 -n 200 -l 1472 -f
```

### Économie d'énergie de la carte réseau

C'est une cause très fréquente de coupures au hasard. Dans le Gestionnaire de périphériques, ouvrez la carte réseau :

- onglet « Gestion de l'alimentation » : décochez « Autoriser l'ordinateur à éteindre ce périphérique pour économiser
  l'énergie » ;
- onglet « Avancé » : désactivez « Energy Efficient Ethernet » ou « Green Ethernet ».

### Wi-Fi

Aucune caisse ne doit être en Wi-Fi : une caisse doit être câblée.

### Fiche à remplir

| Poste | Vitesse | Erreurs J | Erreurs J+1 | Pertes de lien (7 j) | Gros paquets | Économie d'énergie coupée | Câblé |
|---|---|---|---|---|---|---|---|
| SERVEUR | | | | | | | |
| CAISSE1 | | | | | | | |
| CAISSE2 | | | | | | | |
| CAISSE3 | | | | | | | |
| CAISSE4 | | | | | | | |
| CAISSE5 | | | | | | | |
| CAISSE6 | | | | | | | |
| … | | | | | | | |

## 3. Équipement commun

### Switchs

- Sont-ils branchés sur un onduleur ? Sinon, faites-le en priorité.
- Un câble relie-t-il deux ports du même switch, ou deux switchs par deux chemins ? C'est une boucle : tous les
  voyants clignotent sans arrêt et tout le monde est coupé.
- Un switch brûlant au toucher ou très ancien est à remplacer.
- Notez sur quel port est branché chaque poste et le serveur.

### Serveur

- Faites les mêmes contrôles qu'à l'étape 2 sur sa carte réseau.
- Son câble vers le switch est le plus important du réseau : changez-le en priorité.

### MariaDB, sur le serveur

Lisez les compteurs de connexions interrompues. Ce sont des chiffres, sans donnée sensible. Relevez-les le matin et le
soir : si `Aborted_clients` monte beaucoup, des postes perdent leur connexion en cours de route.

```powershell
& "D:\Program Files\MariaDB 10.6\bin\mariadb.exe" -u root -p -e "SHOW GLOBAL STATUS WHERE Variable_name IN ('Aborted_clients','Aborted_connects','Uptime')"
```

## 4. Débit entre un poste et le serveur

Copiez un gros fichier (1 Go) du serveur vers le poste par le partage réseau, et chronométrez la copie :

| Vitesse du lien | Durée de la copie |
|---|---|
| 1 Gbps | 10 à 15 secondes |
| 100 Mbps | environ 90 secondes |
| plus de 90 secondes | lien abîmé ou saturé |

Pour une mesure plus précise, iperf3 est l'outil habituel, mais c'est un logiciel à installer vous-même sur le serveur
et sur le poste.

## 5. Isoler le coupable

Prenez un poste qui coupe seul, par exemple CAISSE4. Changez **une seule chose à la fois**, puis relancez le relevé de
l'étape 1 pendant une demi-journée :

1. le câble entre la caisse et la prise murale ;
2. le port sur le switch, en échangeant avec un poste qui ne coupe jamais ;
3. la carte réseau, par exemple avec un adaptateur USB-Ethernet.

| La panne… | Le défaut est… |
|---|---|
| suit le port du switch | sur le switch ou dans le câblage mural |
| suit la caisse | sur la carte réseau ou le câble du poste |
| touche tous les postes | sur le switch principal, le serveur ou l'alimentation |

## 6. Ce qu'il faut rapporter

- Les fichiers `reseau-*.csv` de la journée.
- La fiche de l'étape 2.
- Les compteurs MariaDB du matin et du soir.
- Le `journal_support` du même jour, pour comparer les heures.
