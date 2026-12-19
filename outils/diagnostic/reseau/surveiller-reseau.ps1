<#
  Surveillance continue du reseau entre un poste de caisse et le SERVEUR (tenena, caisse11, 19/12/2026).

  Symptome a expliquer : des requetes de 19,2 a 19,5 s sur caisse11 (calcul du net a payer apres l'ajout d'un
  produit, recherche de vente), puis MariaDB note la connexion coupee 5 min 30 plus tard. Une connexion qui reste
  inactive serait coupee en silence quelque part entre le poste et le serveur.

  Deux modes :
    -Mode Poste (par defaut), sur la caisse : mesures continues, ecrites dans un fichier CSV par jour.
       * ping du serveur chaque seconde (perte, temps de reponse) ;
       * ouverture d'une connexion TCP vers MariaDB (port 3306) toutes les 60 s, sans s'identifier et sans aucun
         mot de passe : on verifie seulement que le port repond ;
       * connexions laissees inactives 1, 5, 10 et 20 min vers le mode Echo du serveur (port 3399), puis un octet
         envoye : s'il ne revient pas en 30 s, la connexion a ete coupee en silence. C'est exactement le defaut
         de caisse11. Sans le mode Echo lance sur le serveur, ce test est simplement saute ;
       * etat de la carte reseau (lien, debit, Wi-Fi et signal) note au depart puis a chaque changement.
    -Mode Echo, sur le SERVEUR : renvoie chaque octet recu sur le port 3399. Il ne lit ni n'ecrit rien d'autre.

  Le fichier ne contient ni mot de passe, ni nom d'utilisateur, ni donnee de vente.
  Arret : Ctrl+C (ou fermer la fenetre).
#>
param(
    [ValidateSet('Poste', 'Echo')] [string] $Mode = 'Poste',
    [string] $Serveur = 'SERVEUR',
    [int] $PortBase = 3306,
    [int] $PortEcho = 3399,
    [string] $Dossier = 'D:\prestige\support\reseau',
    [int] $SeuilPingMs = 100,
    [int[]] $InactiviteMin = @(1, 5, 10, 20),
    [int] $DureeMin = 0   # 0 = sans fin ; sinon arret apres ce nombre de minutes (essais)
)

$ErrorActionPreference = 'Continue'
$poste = $env:COMPUTERNAME
$fin = if ($DureeMin -gt 0) { (Get-Date).AddMinutes($DureeMin) } else { [datetime]::MaxValue }

# ---------------------------------------------------------------- mode Echo (serveur)
if ($Mode -eq 'Echo') {
    $ecoute = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Any, $PortEcho)
    $ecoute.Start()
    Write-Host "Echo pret sur le port $PortEcho. Ctrl+C pour arreter."
    Write-Host "Si les postes ne le joignent pas, autoriser le port dans le pare-feu (reseau local seulement) :"
    Write-Host "  netsh advfirewall firewall add rule name=`"Prestige echo reseau`" dir=in action=allow protocol=TCP localport=$PortEcho remoteip=localsubnet"
    $clients = New-Object System.Collections.ArrayList
    $tampon = New-Object byte[] 256
    try {
        while ((Get-Date) -lt $fin) {
            while ($ecoute.Pending()) {
                $c = $ecoute.AcceptTcpClient()
                $c.Client.SetSocketOption([System.Net.Sockets.SocketOptionLevel]::Socket,
                        [System.Net.Sockets.SocketOptionName]::KeepAlive, $false)
                [void]$clients.Add($c)
            }
            foreach ($c in @($clients)) {
                try {
                    $s = $c.GetStream()
                    if ($c.Client.Poll(0, [System.Net.Sockets.SelectMode]::SelectRead)) {
                        if ($c.Available -eq 0) { $c.Close(); [void]$clients.Remove($c); continue }
                        $n = $s.Read($tampon, 0, [Math]::Min($c.Available, $tampon.Length))
                        if ($n -gt 0) { $s.Write($tampon, 0, $n) }
                    }
                } catch { try { $c.Close() } catch {}; [void]$clients.Remove($c) }
            }
            Start-Sleep -Milliseconds 10
        }
    } finally {
        $ecoute.Stop()
        foreach ($c in $clients) { try { $c.Close() } catch {} }
    }
    return
}

# ---------------------------------------------------------------- mode Poste
if (-not (Test-Path $Dossier)) { New-Item -ItemType Directory -Force -Path $Dossier | Out-Null }

function Get-Fichier { Join-Path $Dossier ("reseau-{0}-{1}.csv" -f $poste, (Get-Date -Format 'yyyy-MM-dd')) }

function Write-Ligne([string] $type, [string] $cible, [string] $resultat, $ms, [string] $detail) {
    $f = Get-Fichier
    if (-not (Test-Path $f)) {
        Add-Content -Path $f -Encoding UTF8 -Value 'horodatage;poste;type;cible;resultat;ms;detail'
    }
    $msTxt = if ($null -eq $ms) { '' } else { [string][Math]::Round([double]$ms) }
    $ligne = '{0};{1};{2};{3};{4};{5};{6}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss.fff'), $poste, $type, $cible,
            $resultat, $msTxt, ($detail -replace ';', ',')
    Add-Content -Path $f -Encoding UTF8 -Value $ligne
    if ($resultat -ne 'ok') { Write-Host $ligne }
}

function Get-EtatCarte {
    $morceaux = @()
    try {
        foreach ($a in (Get-NetAdapter -Physical -ErrorAction Stop | Where-Object { $_.Status -ne 'Disabled' })) {
            $morceaux += ('{0} [{1}] {2} {3}' -f $a.Name, $a.InterfaceDescription, $a.Status, $a.LinkSpeed)
        }
    } catch { $morceaux += 'Get-NetAdapter indisponible' }
    try {
        $wlan = netsh wlan show interfaces 2>$null
        $ssid = ($wlan | Select-String '^\s*SSID\s*:' | Select-Object -First 1)
        $signal = ($wlan | Select-String '^\s*Signal\s*:' | Select-Object -First 1)
        if ($ssid) { $morceaux += ('Wi-Fi ' + ($ssid.Line.Split(':', 2)[1].Trim()) + ' signal ' +
                ($(if ($signal) { $signal.Line.Split(':', 2)[1].Trim() } else { '?' }))) }
    } catch {}
    return ($morceaux -join ' | ')
}

function Test-PortTcp([string] $hote, [int] $port, [int] $delaiMs) {
    $c = New-Object System.Net.Sockets.TcpClient
    $chrono = [System.Diagnostics.Stopwatch]::StartNew()
    try {
        $ar = $c.BeginConnect($hote, $port, $null, $null)
        if (-not $ar.AsyncWaitHandle.WaitOne($delaiMs)) { return @{ ok = $false; ms = $chrono.ElapsedMilliseconds; detail = 'pas de reponse' } }
        $c.EndConnect($ar)
        return @{ ok = $true; ms = $chrono.ElapsedMilliseconds; detail = '' }
    } catch {
        return @{ ok = $false; ms = $chrono.ElapsedMilliseconds; detail = $_.Exception.InnerException.Message }
    } finally { $c.Close() }
}

# Connexions inactives vers le mode Echo : une par duree
$inactives = @()
function New-Inactive([int] $minutes) {
    $o = [pscustomobject]@{ Minutes = $minutes; Client = $null; Ouverte = $null; Envoi = $null; Lecture = $null;
        Tampon = (New-Object byte[] 1); Chrono = $null; Ms = 0; Essai = (Get-Date) }
    try {
        $c = New-Object System.Net.Sockets.TcpClient
        $ar = $c.BeginConnect($Serveur, $PortEcho, $null, $null)
        if ($ar.AsyncWaitHandle.WaitOne(3000)) {
            $c.EndConnect($ar)
            # sans keep-alive TCP, comme une connexion du pool restee inutilisee
            $c.Client.SetSocketOption([System.Net.Sockets.SocketOptionLevel]::Socket,
                    [System.Net.Sockets.SocketOptionName]::KeepAlive, $false)
            $o.Client = $c; $o.Ouverte = Get-Date
        } else { $c.Close() }
    } catch {}
    return $o
}

$echoDispo = (Test-PortTcp $Serveur $PortEcho 2000).ok
Write-Ligne 'depart' $Serveur 'ok' $null ("echo {0} ; inactivites {1} min ; carte : {2}" -f
        $(if ($echoDispo) { 'joignable' } else { 'absent (test des connexions inactives saute)' }),
        ($InactiviteMin -join ','), (Get-EtatCarte))
try {
    $pm = Get-NetAdapterPowerManagement -ErrorAction Stop | ForEach-Object { '{0}: veille autorisee={1}' -f $_.Name, $_.AllowComputerToTurnOffDevice }
    Write-Ligne 'carte-veille' $poste 'ok' $null ($pm -join ' | ')
} catch { Write-Ligne 'carte-veille' $poste 'inconnu' $null 'lecture impossible sans droits administrateur' }

if ($echoDispo) { foreach ($m in $InactiviteMin) { $inactives += (New-Inactive $m) } }

$ping = New-Object System.Net.NetworkInformation.Ping
$minute = (Get-Date).ToString('yyyy-MM-dd HH:mm')
$envoyes = 0; $perdus = 0; $total = 0.0; $max = 0
$dernierPort = [datetime]::MinValue
$derniereCarte = Get-EtatCarte

try {
    while ((Get-Date) -lt $fin) {
        $debutTour = Get-Date

        # 1. ping
        $envoyes++
        try {
            $r = $ping.Send($Serveur, 2000)
            if ($r.Status -eq 'Success') {
                $t = [int]$r.RoundtripTime; $total += $t; if ($t -gt $max) { $max = $t }
                if ($t -ge $SeuilPingMs) { Write-Ligne 'ping' $Serveur 'lent' $t '' }
            } else { $perdus++; Write-Ligne 'ping' $Serveur 'perdu' $null ([string]$r.Status) }
        } catch { $perdus++; Write-Ligne 'ping' $Serveur 'erreur' $null $_.Exception.InnerException.Message }

        # 2. port de la base, toutes les 60 s (sans identification)
        if (((Get-Date) - $dernierPort).TotalSeconds -ge 60) {
            $dernierPort = Get-Date
            $p = Test-PortTcp $Serveur $PortBase 5000
            if (-not $p.ok) { Write-Ligne 'port-base' "${Serveur}:$PortBase" 'echec' $p.ms $p.detail }
            elseif ($p.ms -ge 1000) { Write-Ligne 'port-base' "${Serveur}:$PortBase" 'lent' $p.ms '' }
        }

        # 3. connexions inactives
        for ($i = 0; $i -lt $inactives.Count; $i++) {
            $o = $inactives[$i]
            if ($null -eq $o.Client) {   # nouvel essai d'ouverture chaque minute, si l'echo est revenu
                if (((Get-Date) - $o.Essai).TotalSeconds -ge 60) {
                    $inactives[$i] = New-Inactive $o.Minutes
                    if ($null -eq $inactives[$i].Client) { Write-Ligne 'inactive' "$($o.Minutes) min" 'echec' $null 'echo injoignable' }
                }
                continue
            }
            if ($null -eq $o.Lecture) {
                if (((Get-Date) - $o.Ouverte).TotalMinutes -ge $o.Minutes) {
                    try {
                        $s = $o.Client.GetStream()
                        $o.Chrono = [System.Diagnostics.Stopwatch]::StartNew()
                        $s.Write([byte[]](65), 0, 1)
                        $o.Lecture = $s.BeginRead($o.Tampon, 0, 1, $null, $null)
                        # attente courte pour mesurer exactement le cas normal ; au-dela, suivi au tour suivant
                        [void]$o.Lecture.AsyncWaitHandle.WaitOne(2000)
                        $o.Ms = $o.Chrono.ElapsedMilliseconds
                    } catch {
                        Write-Ligne 'inactive' "$($o.Minutes) min" 'coupee' $null ("envoi impossible : " + $_.Exception.InnerException.Message)
                        try { $o.Client.Close() } catch {}; $inactives[$i] = New-Inactive $o.Minutes
                    }
                }
            }
            if ($null -ne $o.Lecture -and $o.Lecture.IsCompleted) {
                # temps exact si la reponse est venue pendant l'attente courte, sinon temps au tour ou elle est vue
                $ms = if ($o.Lecture.CompletedSynchronously -or $o.Ms -lt 2000) { $o.Ms } else { $o.Chrono.ElapsedMilliseconds }
                try {
                    $n = $o.Client.GetStream().EndRead($o.Lecture)
                    if ($n -eq 1) {
                        Write-Ligne 'inactive' "$($o.Minutes) min" $(if ($ms -ge 1000) { 'lent' } else { 'ok' }) $ms 'reponse apres inactivite'
                        $o.Lecture = $null; $o.Ouverte = Get-Date   # nouveau cycle sur la meme connexion
                    } else {
                        Write-Ligne 'inactive' "$($o.Minutes) min" 'coupee' $ms 'fermee par le serveur'
                        try { $o.Client.Close() } catch {}; $inactives[$i] = New-Inactive $o.Minutes
                    }
                } catch {
                    Write-Ligne 'inactive' "$($o.Minutes) min" 'coupee' $ms $_.Exception.InnerException.Message
                    try { $o.Client.Close() } catch {}; $inactives[$i] = New-Inactive $o.Minutes
                }
            } elseif ($null -ne $o.Lecture -and $o.Chrono.ElapsedMilliseconds -ge 30000) {
                Write-Ligne 'inactive' "$($o.Minutes) min" 'coupee' $o.Chrono.ElapsedMilliseconds 'aucune reponse en 30 s : connexion coupee en silence'
                try { $o.Client.Close() } catch {}; $inactives[$i] = New-Inactive $o.Minutes
            }
        }

        # 4. bilan de la minute et etat de la carte
        $m = (Get-Date).ToString('yyyy-MM-dd HH:mm')
        if ($m -ne $minute) {
            $recus = $envoyes - $perdus
            $moy = if ($recus -gt 0) { $total / $recus } else { $null }
            Write-Ligne 'minute' $Serveur $(if ($perdus -gt 0) { 'pertes' } else { 'ok' }) $moy ("$envoyes pings, $perdus perdus, max $max ms")
            $minute = $m; $envoyes = 0; $perdus = 0; $total = 0.0; $max = 0
            $carte = Get-EtatCarte
            if ($carte -ne $derniereCarte) { Write-Ligne 'carte' $poste 'changement' $null $carte; $derniereCarte = $carte }
        }

        $reste = 1000 - [int]((Get-Date) - $debutTour).TotalMilliseconds
        if ($reste -gt 0) { Start-Sleep -Milliseconds $reste }
    }
} finally {
    foreach ($o in $inactives) { if ($o.Client) { try { $o.Client.Close() } catch {} } }
    Write-Ligne 'arret' $Serveur 'ok' $null ''
}
