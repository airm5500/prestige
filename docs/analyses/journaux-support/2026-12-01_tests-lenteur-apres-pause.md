# Tests : recherche lente après une pause (capitale) — protocole pour la session PRESTIGE V3 LOCAL CLAUDE

Rédigé par la session « SUPPORT PRESTIGE » le 01/12/2026. À faire **avec l'accord de l'utilisateur**, sur les postes de
la capitale.

## Le symptôme

Le poste de consultation du pharmacien passe par `http://serveur:8080/prestige`.

1. Une recherche de produit (fiche article) donne ses résultats rapidement.
2. Le poste reste inactif 2 à 3 minutes.
3. La recherche suivante est lente avant d'afficher les résultats.
4. La suivante est de nouveau rapide.

Ce comportement **existe depuis longtemps**, donc avant la migration de la base sur SERVEURHP (nuit du 29 au 30/11).

## Ce qu'on cherche

Une lenteur qui n'apparaît qu'**après une pause** vient de quelque chose qui expire ou s'endort pendant l'inactivité. La
recherche elle-même n'est pas en cause : depuis le 28/11, aucune `produit-search` n'a dépassé 5 s dans les journaux.

Suspects existants avant la migration, du plus probable au moins probable :

| # | Suspect | Où |
|---|---|---|
| S1 | Résolution du nom `serveur` par le poste. Le navigateur l'oublie après environ 1 min ; sans vrai serveur DNS local, Windows interroge le réseau (1 à 3 s) | poste de consultation |
| S2 | Nouvelle connexion de Payara à MariaDB après la pause : MariaDB cherche le nom du poste qui se connecte (`skip_name_resolve` à OFF, recommandé dès J28-1) | Payara de SERVEUR et MariaDB de SERVEURHP |
| S3 | Carte réseau ou poste en économie d'énergie : délai au réveil | poste ou SERVEUR |
| S4 | Payara de SERVEUR mis en mémoire secondaire par Windows pendant la pause (machine juste en mémoire) | SERVEUR |

Adresses : SERVEUR = `192.168.1.50`. Vérifier celle de SERVEURHP avec `ipconfig` sur la machine.

## Règles à respecter pendant les tests

- **Ne jamais tester le port 3306 (MariaDB)** avec un script. Une connexion ouverte puis refermée sans s'identifier
  fait bloquer le poste par MariaDB (« Host … is blocked »). C'est la cause des gels du 30/11 (J30-1). Les tests
  ci-dessous ne touchent que le port 8080.
- Aucune modification de réglage, de `my.ini`, de pool ou de fichier `hosts` sans l'accord explicite de l'utilisateur.
  Les remèdes sont listés à la fin, **à proposer**.
- Pas de `FLUSH`, pas de `SET GLOBAL` sans accord.
- Ne lire ni ne recopier aucun mot de passe : exclure les lignes `password` de toute sortie `asadmin`.
- Noter l'**heure exacte** de chaque essai, pour rapprocher les mesures des journaux.

## Test 1 — Manuel, dans le navigateur (10 minutes, sur le poste du pharmacien)

1. Ouvrir Prestige sur `http://serveur:8080/prestige`, puis les outils du navigateur (**F12**), onglet **Réseau**.
2. Faire une recherche de produit, attendre **3 minutes** sans toucher au poste, puis refaire une recherche.
3. Cliquer sur la requête lente (`produit-search…`), onglet **Timing**. Relever :
   - **DNS** ;
   - **Connexion initiale** ;
   - **Attente (TTFB)** ;
   - la durée totale.
4. Refaire 2 et 3 **trois fois** avec le nom, puis **trois fois** avec l'adresse : `http://192.168.1.50:8080/prestige`.
   Il faut se reconnecter avec l'adresse, car la session est liée au nom utilisé.

À rapporter : un tableau heure / nom ou IP / DNS / Connexion / Attente / Total, et une capture de l'onglet Timing d'un
cas lent.

## Test 2 — Automatique, sur le même poste (30 minutes environ, sans intervention)

Le script ci-dessous mesure seul, après chaque pause, trois choses :

- le temps de résolution du nom `serveur` ;
- le temps de réponse de Prestige **par l'adresse IP** ;
- le temps de réponse de Prestige **par le nom**.

Il appelle `/prestige/api/v1/horloge/public`. Cette adresse répond sans connexion utilisateur, et c'est celle que
l'écran de connexion interroge déjà. Elle lit l'état de l'horloge du serveur, qui passe par la base : elle mesure donc
toute la chaîne poste → Payara → MariaDB. Elle n'écrit rien.

Les tours alternent l'ordre des mesures, pour séparer ce qui vient du poste de ce qui vient du serveur :

- **tour A** : d'abord la réponse par le nom, sans rien de préparé, comme le navigateur ;
- **tour B** : d'abord la résolution du nom seule, puis la réponse par l'adresse IP.

Le tour B montre si le serveur est lent après la pause même sans aucune résolution de nom.

Copier dans `C:\temp\mesurer-pause.ps1` :

```powershell
param([string]$Nom = 'serveur', [string]$Adresse = '192.168.1.50', [int]$Port = 8080,
      [string]$Chemin = '/prestige/api/v1/horloge/public', [int]$PauseMinutes = 3, [int]$Tours = 8,
      [string]$Sortie = "C:\temp\pause-$env:COMPUTERNAME.csv")
# Mesure la lenteur apres une pause. Port 8080 (Payara) uniquement : jamais 3306 (MariaDB bloquerait le poste).
if ($Port -eq 3306) { throw "Port 3306 refuse : MariaDB bloquerait ce poste." }
Add-Type -AssemblyName System.Net.Http
function Http([string]$hote) {
    $h = New-Object System.Net.Http.HttpClientHandler
    $h.UseProxy = $false
    $c = New-Object System.Net.Http.HttpClient($h)
    $c.Timeout = [TimeSpan]::FromSeconds(60)
    $c.DefaultRequestHeaders.ConnectionClose = $true
    $sw = [Diagnostics.Stopwatch]::StartNew()
    try {
        $r = $c.GetAsync("http://${hote}:$Port$Chemin").GetAwaiter().GetResult()
        $code = if ($r) { [int]$r.StatusCode } else { 'ECHEC' }
    } catch { $code = 'ECHEC' }
    $sw.Stop(); $c.Dispose()
    return @([int]$sw.Elapsed.TotalMilliseconds, $code)
}
function Dns([string]$hote) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    try { [void][Net.Dns]::GetHostAddresses($hote); $ok = 'ok' } catch { $ok = 'ECHEC' }
    $sw.Stop()
    return @([int]$sw.Elapsed.TotalMilliseconds, $ok)
}
New-Item -ItemType Directory -Force (Split-Path $Sortie) | Out-Null
if (-not (Test-Path $Sortie)) { 'heure;tour;ordre;dns_ms;dns;http_ip_ms;code_ip;http_nom_ms;code_nom' | Out-File $Sortie -Encoding utf8 }
for ($i = 1; $i -le $Tours; $i++) {
    Write-Host "tour $i/$Tours : pause de $PauseMinutes min (ne pas utiliser Prestige sur ce poste)..."
    Start-Sleep -Seconds ($PauseMinutes * 60)
    $heure = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    if ($i % 2 -eq 1) {
        $ordre = 'A:nom-dabord'
        $n = Http $Nom; $d = Dns $Nom; $ip = Http $Adresse
    } else {
        $ordre = 'B:dns-puis-ip'
        $d = Dns $Nom; $ip = Http $Adresse; $n = Http $Nom
    }
    $ligne = "$heure;$i;$ordre;$($d[0]);$($d[1]);$($ip[0]);$($ip[1]);$($n[0]);$($n[1])"
    $ligne | Out-File $Sortie -Append -Encoding utf8
    Write-Host $ligne
}
Write-Host "Fini : $Sortie"
```

Lancement, dans PowerShell, sans droits d'administrateur. **Ne pas utiliser Prestige sur ce poste pendant le test**,
sinon la pause n'en est pas une.

```powershell
powershell -ExecutionPolicy Bypass -File C:\temp\mesurer-pause.ps1
```

Variante pour SERVEURHP, une fois les postes de consultation passés sur lui :
`-Nom serveurhp -Adresse <IP de SERVEURHP>`. Pour une pause plus courte : `-PauseMinutes 2`.

À rapporter : le fichier `C:\temp\pause-<POSTE>.csv`.

## Test 3 — Ce que voit le serveur (lecture seule, 5 minutes)

**Sur SERVEUR**, l'adresse de la base dans le pool de son Payara : un nom ou une adresse IP ? En excluant les mots de
passe :

```powershell
& 'D:\payara5\payara5\glassfish\bin\asadmin.bat' get "resources.jdbc-connection-pool.laborex_pool.*" | Select-String -Pattern 'serverName|url|URL|idle-timeout|steady-pool|max-pool|validation|fail-all' | Where-Object { $_ -notmatch 'password' }
```

**Sur SERVEURHP**, dans HeidiSQL, avant puis juste après une recherche lente. Relever l'heure de chaque lecture.

```sql
SHOW GLOBAL STATUS WHERE Variable_name IN ('Connections','Aborted_connects','Threads_connected','Threads_created');
SHOW GLOBAL VARIABLES WHERE Variable_name IN ('skip_name_resolve','performance_schema','host_cache_size');
```

Si `Connections` augmente d'une ou plusieurs unités au moment de la recherche lente, Payara a ouvert une **nouvelle**
connexion après la pause : on est dans S2.

**Sur le poste et sur SERVEUR**, l'état de l'économie d'énergie (S3) :

```powershell
Get-NetAdapter | Select-Object Name, Status, LinkSpeed
Get-NetAdapterAdvancedProperty | Where-Object { $_.DisplayName -match 'Energy|Green|EEE|Economie|énergie' } | Select-Object Name, DisplayName, DisplayValue
powercfg /getactivescheme
```

## Lecture des résultats

| Ce qu'on observe | Suspect | Remède à proposer (non appliqué) |
|---|---|---|
| Test 1 : **DNS** long avec le nom, rapide avec l'IP. Test 2 : `dns_ms` élevé au tour B, et `http_nom_ms` élevé au tour A alors que `http_ip_ms` est faible | **S1**, nom `serveur` | Raccourci du poste sur l'adresse IP, ou une ligne `192.168.1.50 serveur` dans `C:\Windows\System32\drivers\etc\hosts` du poste. Plus durable : un enregistrement DNS sur la box ou le serveur DNS de l'officine |
| Test 2 : `http_ip_ms` élevé au tour B (sans aucune résolution de nom). Test 3 : `Connections` augmente | **S2**, nouvelle connexion à la base | `skip-name-resolve` sur SERVEURHP, après avoir vérifié que les comptes MariaDB sont déclarés par IP ou par `%` (requête dans `scripts/mariadb/my-serveurhp.ini`) ; adresse IP de SERVEURHP dans le pool ; revoir `idle-timeout` et la vérification du pool |
| Test 1 : **Connexion initiale** longue avec le nom comme avec l'IP | **S3**, réseau ou carte en veille | Désactiver « Energy Efficient Ethernet » et l'économie d'énergie de la carte réseau (poste et SERVEUR), mode d'alimentation « Performances élevées » |
| Test 2 : `http_ip_ms` élevé, mais `Connections` stable et pas de DNS en cause | **S4**, Payara réveillé | Mémoire libre de SERVEUR (Gestionnaire des tâches, « Validée »), disque ; envisager SERVEURHP comme relais |
| Rien de lent dans le test 2, mais lent dans le navigateur | Le navigateur ou l'écran lui-même | Rejouer le test 1 et comparer les durées F12 de toutes les requêtes de la recherche, pas seulement `produit-search` |

Repères : sur un réseau local sain, `dns_ms` reste sous 50 ms, et `http_ip_ms` comme `http_nom_ms` sous 300 ms.

## Ce qu'il faut rendre à l'utilisateur

1. Le tableau du test 1 et une capture d'écran.
2. Le fichier CSV du test 2.
3. Les sorties du test 3, mots de passe exclus.
4. La conclusion : le suspect retenu, la preuve, et le remède proposé. **Le remède n'est pas appliqué sans son
   accord.**

Contexte complet : `docs/analyses/journaux-support/2026-12-01_capitale-transmission.md` et `2026-11-30_capitale.md`,
branche `claude/new-session-x0r5ya`.
