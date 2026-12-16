<#
  MESURES DE MARIADB SUR LE SERVEUR DE L'OFFICINE (plan des sondes, etape C, 16/12).

  1. Journal des requetes lentes : slow_query_log=1, long_query_time=1 (une seconde), fichier prestige-lent.log dans
     le dossier des donnees. Le rapport du jour (Stabilite du serveur > Rapport du jour) le lit : il n'en garde que
     l'heure, la duree, la machine cliente et la nature de la requete (verbe et table), jamais son texte.
  2. skip-name-resolve : MariaDB ne cherche plus le nom de chaque machine qui se connecte (une attente DNS de
     plusieurs secondes a chaque connexion quand le reseau est lent). Pose seulement si aucun compte de MariaDB n'est
     declare par un nom de machine, et si chaque compte 'localhost' a aussi sa forme '127.0.0.1' ou '%' : sinon le
     script refuse et dit quels comptes poseraient probleme.

  Ce que fait le script :
   - lit les comptes de MariaDB (hotes seulement, aucune donnee de l'officine) et applique tout de suite
     SET GLOBAL slow_query_log et long_query_time : aucun redemarrage n'est utile pour le journal lent ;
   - ecrit les memes reglages dans my.ini, section [mysqld], apres une copie datee de my.ini ;
   - skip-name-resolve ne prend effet qu'au redemarrage de MariaDB : -Redemarrer le fait (toutes les caisses sont
     coupees quelques secondes : a faire hors des heures d'ouverture).
  Le mot de passe root est demande par MariaDB lui-meme (saisie masquee) et n'est garde nulle part.

  Exemples :
    .\10-mesures-mariadb.ps1 -Lire
    .\10-mesures-mariadb.ps1                  (journal lent tout de suite, my.ini pret pour le prochain redemarrage)
    .\10-mesures-mariadb.ps1 -Redemarrer      (hors ouverture)
    .\10-mesures-mariadb.ps1 -SansResolution:$false   (ne pas toucher a skip-name-resolve)
    .\10-mesures-mariadb.ps1 -Essai           (controle des regles du script, sans MariaDB ni my.ini)
#>
param(
    [string]$Ini = 'D:\Program Files\MariaDB 10.6\data\my.ini',
    [string]$Service = 'MariaDB',
    [string]$Client = 'D:\Program Files\MariaDB 10.6\bin\mariadb.exe',
    [int]$Port = 3306,
    [ValidateRange(1, 10)][int]$Seuil = 1,
    [string]$FichierLent = 'prestige-lent.log',
    [bool]$SansResolution = $true,
    [switch]$Lire,
    [switch]$Redemarrer,
    [switch]$Essai
)
$ErrorActionPreference = 'Stop'

# remplace ou ajoute "cle=valeur" dans la section [mysqld] ; renvoie les nouvelles lignes (meme regle que
# 2-configurer-mariadb.ps1 : une cle deja presente est remplacee, jamais dupliquee)
function Regler([string[]]$lignes, [string]$cle, [string]$valeur) {
    $res = New-Object System.Collections.Generic.List[string]
    $section = ''
    $fait = $false
    $motif = '^\s*#?\s*' + ($cle -replace '[-_]', '[-_]') + '\s*(=|$)'
    foreach ($l in $lignes) {
        if ($l -match '^\s*\[(.+)\]') {
            if ($section -eq 'mysqld' -and -not $fait) { $res.Add("$cle=$valeur"); $fait = $true }
            $section = $Matches[1].Trim()
        } elseif ($section -eq 'mysqld' -and $l -match $motif -and $l -notmatch '^\s*#') {
            if (-not $fait) { $res.Add("$cle=$valeur"); $fait = $true }
            continue
        }
        $res.Add($l)
    }
    if (-not $fait) {
        if ($section -ne 'mysqld' -and -not ($lignes | Where-Object { $_ -match '^\s*\[mysqld\]' })) { $res.Add('[mysqld]') }
        $res.Add("$cle=$valeur")
    }
    return ,$res.ToArray()
}

# un hote de compte est "par adresse" s'il est une adresse IP, un motif d'adresses (%, _, masque) ou ::1
function EstAdresse([string]$h) {
    if ($h -eq '%' -or $h -eq '') { return $true }
    if ($h -match '^[0-9%_.]+(/[0-9.]+)?$') { return $true }
    if ($h -match '^[0-9a-fA-F:%_]+$' -and $h.Contains(':')) { return $true }
    return $false
}

# comptes : lignes "utilisateur<TAB>hote". Renvoie la liste des raisons de refuser skip-name-resolve (vide = possible).
function JugerComptes([string[]]$comptes) {
    $raisons = New-Object System.Collections.Generic.List[string]
    $parUtilisateur = @{}
    foreach ($c in $comptes) {
        if (-not $c) { continue }
        $p = $c -split "`t", 2
        if ($p.Count -lt 2) { continue }
        $u = $p[0]; $h = $p[1].Trim()
        if (-not $parUtilisateur.ContainsKey($u)) { $parUtilisateur[$u] = New-Object System.Collections.Generic.List[string] }
        $parUtilisateur[$u].Add($h.ToLowerInvariant())
    }
    foreach ($u in ($parUtilisateur.Keys | Sort-Object)) {
        $hotes = $parUtilisateur[$u]
        foreach ($h in $hotes) {
            if ($h -ne 'localhost' -and -not (EstAdresse $h)) {
                $raisons.Add("compte '$u'@'$h' declare par un nom de machine : le declarer par son adresse IP")
            }
        }
        # Prestige et les outils se connectent en TCP sur 127.0.0.1 : sans resolution, ce n'est plus 'localhost'
        if ($u -ne '' -and $hotes.Contains('localhost') -and -not ($hotes.Contains('127.0.0.1') -or $hotes.Contains('%') -or $hotes.Contains('::1'))) {
            $raisons.Add("compte '$u'@'localhost' sans '$u'@'127.0.0.1' : il ne pourrait plus se connecter en TCP")
        }
    }
    return ,$raisons.ToArray()
}

function Lecture([string[]]$lignes) {
    $lignes | Select-String -Pattern '^\s*\[|slow[-_]query|long[-_]query|skip[-_]name[-_]resolve' | ForEach-Object { Write-Host "  $_" }
}

if ($Essai) {
    $echecs = 0
    function Verifier([string]$nom, $obtenu, $attendu) {
        if ("$obtenu" -ne "$attendu") { Write-Host "ECHEC $nom : obtenu [$obtenu], attendu [$attendu]"; $script:echecs++ } else { Write-Host "ok    $nom" }
    }
    Verifier 'IP' (EstAdresse '192.168.1.20') $true
    Verifier 'motif' (EstAdresse '192.168.1.%') $true
    Verifier 'masque' (EstAdresse '10.0.0.0/255.0.0.0') $true
    Verifier 'tout' (EstAdresse '%') $true
    Verifier 'IPv6' (EstAdresse '::1') $true
    Verifier 'nom' (EstAdresse 'caisse2') $false
    Verifier 'nom avec tiret' (EstAdresse 'pc-caisse-2') $false
    Verifier 'nom avec chiffres en tete' (EstAdresse '2caisse') $false
    Verifier 'installation de base' (JugerComptes @("root`tlocalhost", "root`t127.0.0.1", "root`t::1", "prestige`t%", "prestige`tlocalhost")).Count 0
    Verifier 'compte par nom' (JugerComptes @("root`tlocalhost", "root`t127.0.0.1", "prestige`tCAISSE2")).Count 1
    Verifier 'localhost seul' (JugerComptes @("root`tlocalhost", "root`t127.0.0.1", "outil`tlocalhost")).Count 1
    Verifier 'vide' (JugerComptes @()).Count 0
    $lignesEssai = @('[client]', 'port=3306', '[mysqld]', 'datadir=D:/data', '#slow_query_log=0', 'slow-query-log=0', '[mariadb]', 'x=1')
    $r = Regler $lignesEssai 'slow_query_log' '1'
    Verifier 'cle tiret remplacee une fois' (($r | Where-Object { $_ -match '^slow[-_]query[-_]log=' }).Count) 1
    Verifier 'commentaire garde' (($r | Where-Object { $_ -eq '#slow_query_log=0' }).Count) 1
    Verifier 'reste dans mysqld' ([array]::IndexOf($r, 'slow_query_log=1') -lt [array]::IndexOf($r, '[mariadb]')) $true
    $r = Regler $r 'long_query_time' '1'
    $r = Regler $r 'long_query_time' '1'
    Verifier 'pas de doublon' (($r | Where-Object { $_ -match '^long_query_time=' }).Count) 1
    $r = Regler @('[client]', 'port=3306') 'skip-name-resolve' '1'
    Verifier 'section creee' (($r -join '|')) '[client]|port=3306|[mysqld]|skip-name-resolve=1'
    if ($echecs) { Write-Host "$echecs echec(s)"; exit 1 }
    Write-Host 'Essai : tout est conforme'
    exit 0
}

if (-not (Test-Path $Ini)) { throw "my.ini introuvable : $Ini" }
$avant = Get-Content -Path $Ini
Write-Host "=== $Ini, avant"
Lecture $avant
if ($Lire) { return }
if (-not (Test-Path $Client)) { throw "client MariaDB introuvable : $Client" }

# une seule connexion root : journal lent tout de suite, puis lecture des comptes (utilisateur et hote seulement).
# Les ordres passent par l'entree du client, jamais par un fichier.
$sql = @"
SET GLOBAL slow_query_log_file='$FichierLent';
SET GLOBAL long_query_time=$Seuil;
SET GLOBAL slow_query_log=1;
SELECT user, host FROM mysql.user;
"@
Write-Host "Mot de passe root de MariaDB (saisie masquee) :"
$comptes = $sql | & $Client "--port=$Port" --host=localhost -u root -p --batch --skip-column-names --raw
if ($LASTEXITCODE -ne 0) { throw "MariaDB a refuse la connexion root ou les reglages" }
Write-Host "Journal lent actif tout de suite (seuil $Seuil s, fichier $FichierLent dans le dossier des donnees)"

$apres = $avant
$apres = Regler $apres 'slow_query_log' '1'
$apres = Regler $apres 'long_query_time' "$Seuil"
$apres = Regler $apres 'slow_query_log_file' $FichierLent

$resolution = $false
if ($SansResolution) {
    $raisons = JugerComptes ([string[]]$comptes)
    if ($raisons.Count -eq 0) {
        $apres = Regler $apres 'skip-name-resolve' '1'
        $resolution = $true
    } else {
        Write-Host "skip-name-resolve NON pose :"
        $raisons | ForEach-Object { Write-Host "  - $_" }
    }
}

if (Compare-Object $avant $apres) {
    $copie = "$Ini.avant-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
    Copy-Item -Path $Ini -Destination $copie
    [System.IO.File]::WriteAllLines($Ini, $apres, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "=== Apres (copie de l'ancien : $copie)"
    Lecture $apres
} else {
    Write-Host "=== Deja regle, my.ini inchange"
}

if ($Redemarrer) {
    Write-Host "=== Redemarrage du service $Service"
    Restart-Service -Name $Service
    $s = Get-Service -Name $Service
    Write-Host "  $($s.Name) : $($s.Status)"
} elseif ($resolution) {
    Write-Host "skip-name-resolve prendra effet au prochain redemarrage de MariaDB (hors ouverture) : Restart-Service $Service"
}
