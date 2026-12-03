<#
  Diagnostic d'un poste Prestige : systeme, antivirus, reseau, Payara, MariaDB.
  Ne lit aucun mot de passe : du domain.xml, seuls l'hote, le port, la base et les reglages du pool sont repris.

  Lancement (PowerShell, de preference en administrateur pour les exclusions de l'antivirus) :
    powershell -ExecutionPolicy Bypass -File collecter-poste.ps1
    powershell -ExecutionPolicy Bypass -File collecter-poste.ps1 -Domaine D:\payara5\payara5\glassfish\domains\domain1 -Mesures 200

  Sortie : D:\prestige\support\diagnostic\diagnostic-<POSTE>-<date>.txt (a joindre au dossier d'incident).
#>
param(
    [string]$Domaine = '',
    [string]$HoteBase = '',
    [int]$PortBase = 0,
    [int]$PortPayara = 8080,
    [int]$Mesures = 100,
    [string]$Sortie = 'D:\prestige\support\diagnostic'
)

$ErrorActionPreference = 'Continue'
$lignes = New-Object System.Collections.Generic.List[string]
function Ecrire([string]$t) { $lignes.Add($t); Write-Host $t }
function Titre([string]$t) { Ecrire ''; Ecrire ('=== ' + $t + ' ===') }
function Essayer([scriptblock]$b, [string]$quoi) {
    try { & $b } catch { Ecrire ("[INDISPONIBLE] " + $quoi + " : " + $_.Exception.Message) }
}

$poste = $env:COMPUTERNAME
Ecrire ("Diagnostic Prestige du poste " + $poste + " le " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))

# ---------------------------------------------------------------- Payara : domaine et pool (sans secret)
if (-not $Domaine) {
    foreach ($c in @('D:\payara5\payara5\glassfish\domains\domain1', 'C:\payara5\payara5\glassfish\domains\domain1',
                     'D:\payara5\glassfish\domains\domain1', 'C:\payara5\glassfish\domains\domain1')) {
        if (Test-Path (Join-Path $c 'config\domain.xml')) { $Domaine = $c; break }
    }
}
Titre 'PAYARA'
$pool = @{}
if ($Domaine -and (Test-Path (Join-Path $Domaine 'config\domain.xml'))) {
    Ecrire ("Domaine : " + $Domaine)
    Essayer {
        [xml]$dx = Get-Content (Join-Path $Domaine 'config\domain.xml') -Raw
        $p = $dx.domain.resources.'jdbc-connection-pool' | Where-Object { $_.name -eq 'laborex_pool' } | Select-Object -First 1
        if ($p) {
            foreach ($a in @('max-pool-size', 'steady-pool-size', 'is-connection-validation-required', 'connection-validation-method',
                             'fail-all-connections', 'connection-leak-timeout-in-seconds', 'connection-creation-retry-attempts',
                             'idle-timeout-in-seconds', 'max-wait-time-in-millis')) {
                Ecrire ("  pool " + $a + " = " + $p.GetAttribute($a))
            }
            Ecrire ("  pool proprietes presentes (noms seuls) : " + ((@($p.property) | ForEach-Object { $_.name }) -join ', '))
            foreach ($pr in $p.property) {
                $n = $pr.name
                if ($n -match '(?i)pass|pwd|user|secret|key') { continue }
                if ($n -match '(?i)^(url|serverName|portNumber|databaseName|connectTimeout|socketTimeout)$') {
                    $v = $pr.value -replace '(?i)(password|user)=[^&;]*', '$1=***'
                    Ecrire ("  pool propriete " + $n + " = " + $v)
                    $pool[$n.ToLower()] = $v
                }
            }
        } else { Ecrire '  pool laborex_pool introuvable' }
        $cfg = $dx.domain.configs.config | Where-Object { $_.name -eq 'server-config' }
        $tp = $cfg.'thread-pools'.'thread-pool' | Where-Object { $_.name -eq 'http-thread-pool' }
        Ecrire ("  fils HTTP : min " + $tp.'min-thread-pool-size' + ", max " + $tp.'max-thread-pool-size')
        $hl = $cfg.'network-config'.'network-listeners'.'network-listener' | Where-Object { $_.name -eq 'http-listener-1' }
        if ($hl -and $hl.port -match '^\d+$') { $script:PortPayara = [int]$hl.port }
        Ecrire ("  port HTTP : " + $script:PortPayara)
        $jvm = $cfg.'java-config'.'jvm-options' | Where-Object { $_ -match '^-Xm[sx]|HeapDump|Xlog|PrintGC' }
        Ecrire ("  JVM : " + (($jvm) -join ' '))
        $hz = $dx.domain.configs.config | ForEach-Object { $_.'hazelcast-config-specific-configuration' } | Select-Object -First 1
        $hzr = $dx.domain.'hazelcast-runtime-configuration'
        if ($hzr) { Ecrire ("  Hazelcast : port " + $hzr.'start-port' + ", decouverte " + $hzr.'discovery-mode') }
    } 'lecture du domain.xml'
} else {
    Ecrire '[ANOMALIE] domain.xml introuvable : passer -Domaine'
}
if (-not $HoteBase) {
    if ($pool['servername']) { $HoteBase = $pool['servername'] }
    elseif ($pool['url'] -match '//([^:/;]+)(:(\d+))?') { $HoteBase = $Matches[1]; if ($Matches[3]) { $PortBase = [int]$Matches[3] } }
    else { $HoteBase = '127.0.0.1' }
}
if ($PortBase -eq 0) { $PortBase = if ($pool['portnumber']) { [int]$pool['portnumber'] } else { 3306 } }
Ecrire ("Base visee par le pool : " + $HoteBase + ":" + $PortBase)
Essayer {
    $j = Get-CimInstance Win32_Process -Filter "Name='java.exe'" | Where-Object { $_.CommandLine -match 'glassfish|payara' }
    foreach ($x in $j) {
        $pr = Get-Process -Id $x.ProcessId
        Ecrire ("  Payara en marche : pid " + $x.ProcessId + ", memoire " + [math]::Round($pr.WorkingSet64 / 1MB) + " Mo, demarre " + $pr.StartTime)
    }
    if (-not $j) { Ecrire '  Payara ne tourne pas' }
} 'processus Payara'

# ---------------------------------------------------------------- Systeme
Titre 'SYSTEME'
Essayer {
    $os = Get-CimInstance Win32_OperatingSystem
    $cs = Get-CimInstance Win32_ComputerSystem
    $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
    Ecrire ("Windows : " + $os.Caption + " " + $os.Version + ", demarre le " + $os.LastBootUpTime)
    Ecrire ("Processeur : " + $cpu.Name + " (" + $cs.NumberOfLogicalProcessors + " fils)")
    Ecrire ("RAM : " + [math]::Round($cs.TotalPhysicalMemory / 1MB) + " Mo, libre " + [math]::Round($os.FreePhysicalMemory / 1KB) + " Mo")
    Ecrire ("Fichier d'echange : " + [math]::Round(($os.SizeStoredInPagingFiles - $os.FreeSpaceInPagingFiles) / 1KB) + " Mo utilises sur " + [math]::Round($os.SizeStoredInPagingFiles / 1KB))
    $plan = (powercfg /getactivescheme) 2>$null
    Ecrire ("Mode d'alimentation : " + $plan)
} 'systeme'
Essayer {
    Ecrire 'Charge sur 10 s (classes WMI non traduites) :'
    $cpu = @(); $file = @(); $pages = @()
    for ($i = 0; $i -lt 5; $i++) {
        $cpu += (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
        $file += (Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'").AvgDiskQueueLength
        $pages += (Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory).PagesPersec
        Start-Sleep -Seconds 2
    }
    foreach ($x in @(@('CPU %', $cpu), @('file d attente disque', $file), @('pages/s', $pages))) {
        $v = $x[1] | Measure-Object -Average -Maximum
        Ecrire ("  " + $x[0] + " : moyenne " + [math]::Round($v.Average, 1) + ", max " + [math]::Round($v.Maximum, 1))
    }
} 'compteurs de performance'
Essayer {
    Ecrire 'Processus les plus gourmands pendant 5 s (CPU % d un coeur, memoire) :'
    $avant = @{}; Get-Process | ForEach-Object { $avant[$_.Id] = $_.CPU }
    Start-Sleep -Seconds 5
    Get-Process | ForEach-Object {
        $d = if ($avant.ContainsKey($_.Id) -and $_.CPU -ne $null) { $_.CPU - $avant[$_.Id] } else { 0 }
        [pscustomobject]@{ Nom = $_.ProcessName; Cpu = 100 * $d / 5; Mem = $_.WorkingSet64 }
    } | Sort-Object Cpu -Descending | Select-Object -First 10 | ForEach-Object {
        Ecrire ("  " + $_.Nom.PadRight(28) + " cpu " + [math]::Round($_.Cpu) + " %, mem " + [math]::Round($_.Mem / 1MB) + " Mo")
    }
    Ecrire 'Processus les plus gros en memoire :'
    Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 6 | ForEach-Object {
        Ecrire ("  " + $_.ProcessName.PadRight(28) + " mem " + [math]::Round($_.WorkingSet64 / 1MB) + " Mo")
    }
} 'processus'
Essayer {
    Ecrire 'Disques :'
    Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object {
        Ecrire ("  " + $_.DeviceID + " libre " + [math]::Round($_.FreeSpace / 1GB, 1) + " Go sur " + [math]::Round($_.Size / 1GB, 1))
    }
    Get-PhysicalDisk | ForEach-Object { Ecrire ("  disque " + $_.FriendlyName + " : " + $_.MediaType + ", sante " + $_.HealthStatus) }
} 'disques'
Essayer {
    Ecrire 'Evenements systeme des 7 derniers jours (demarrages, arrets brutaux, disque, reseau, mises a jour) :'
    $ids = 41, 6005, 6006, 6008, 1074, 7, 51, 153, 129, 4202, 10400, 10317, 19, 20, 43
    Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = $ids; StartTime = (Get-Date).AddDays(-7) } -MaxEvents 200 |
        Sort-Object TimeCreated | ForEach-Object {
            $m = ($_.Message -split "`r?`n")[0]; if ($m.Length -gt 140) { $m = $m.Substring(0, 140) }
            Ecrire ("  " + $_.TimeCreated.ToString('yyyy-MM-dd HH:mm:ss') + "  " + $_.Id + "  " + $_.ProviderName + "  " + $m)
        }
} 'journal systeme'

# ---------------------------------------------------------------- Antivirus
Titre 'ANTIVIRUS'
Essayer {
    Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | ForEach-Object {
        $etat = '{0:X6}' -f $_.productState
        Ecrire ("Produit : " + $_.displayName + " (etat " + $etat + ", actif si le 3e octet vaut 10 ou 11)")
    }
} 'produits antivirus'
Essayer {
    $m = Get-MpComputerStatus
    Ecrire ("Defender : temps reel " + $m.RealTimeProtectionEnabled + ", analyse en cours " + ($m.FullScanRunning -or $m.QuickScanRunning) +
            ", derniere analyse rapide " + $m.QuickScanEndTime + ", complete " + $m.FullScanEndTime)
    if (-not $m.RealTimeProtectionEnabled) { Ecrire '  Defender n est pas l antivirus actif : verifier les exclusions dans le produit ci-dessus' ; return }
    $p = Get-MpPreference
    $ex = @($p.ExclusionPath) + @($p.ExclusionProcess)
    if ($ex -match 'N/A|administrat') { Ecrire '  exclusions : lisibles seulement en administrateur' }
    else {
        foreach ($c in @('payara', 'prestige', 'MariaDB', 'java.exe', 'mysqld.exe')) {
            $ok = @($ex | Where-Object { $_ -match [regex]::Escape($c) }).Count -gt 0
            Ecrire ("  exclusion " + $c.PadRight(10) + " : " + $(if ($ok) { 'oui' } else { '[ANOMALIE] non' }))
        }
    }
} 'Windows Defender'

# ---------------------------------------------------------------- Reseau
Titre 'RESEAU'
Essayer {
    Get-NetAdapter | Where-Object Status -eq 'Up' | ForEach-Object {
        $st = Get-NetAdapterStatistics -Name $_.Name
        Ecrire ("Carte " + $_.Name + " : " + $_.InterfaceDescription + ", " + $_.MediaType + ", " + $_.LinkSpeed +
                ", erreurs reception " + $st.ReceivedPacketErrors + ", rejets " + $st.ReceivedDiscardedPackets + ", erreurs envoi " + $st.OutboundPacketErrors)
        $eco = Get-NetAdapterPowerManagement -Name $_.Name -ErrorAction SilentlyContinue
        if ($eco) { Ecrire ("  economie d'energie de la carte : " + $eco.AllowComputerToTurnOffDevice) }
        $ad = Get-NetAdapterAdvancedProperty -Name $_.Name -ErrorAction SilentlyContinue |
              Where-Object { $_.DisplayName -match 'Speed|Duplex|Energy|Green|EEE|Vitesse' }
        foreach ($a in $ad) { Ecrire ("  " + $a.DisplayName + " = " + $a.DisplayValue) }
    }
    Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | ForEach-Object {
        Ecrire ("Adresse " + $_.IPv4Address.IPAddress + ", passerelle " + $_.IPv4DefaultGateway.NextHop + ", DNS " + (($_.DNSServer.ServerAddresses) -join ' '))
    }
} 'cartes reseau'

function Mesurer-Tcp([string]$h, [int]$p, [int]$n) {
    $t = New-Object System.Collections.Generic.List[double]; $echecs = 0
    for ($i = 0; $i -lt $n; $i++) {
        $c = New-Object System.Net.Sockets.TcpClient
        $sw = [Diagnostics.Stopwatch]::StartNew()
        try {
            $ar = $c.BeginConnect($h, $p, $null, $null)
            if ($ar.AsyncWaitHandle.WaitOne(3000) -and $c.Connected) { $c.EndConnect($ar); $t.Add($sw.Elapsed.TotalMilliseconds) } else { $echecs++ }
        } catch { $echecs++ } finally { $c.Close() }
        Start-Sleep -Milliseconds 100
    }
    $s = $t | Sort-Object
    if ($s.Count -gt 0) {
        $p95 = $s[[math]::Min($s.Count - 1, [math]::Floor($s.Count * 0.95))]
        Ecrire ("Connexion TCP " + $h + ":" + $p + " : " + $s.Count + " reussies, " + $echecs + " echecs, mediane " +
                [math]::Round($s[[math]::Floor($s.Count / 2)], 1) + " ms, 95 % " + [math]::Round($p95, 1) + " ms, max " + [math]::Round($s[-1], 1) + " ms")
    } else { Ecrire ("[ANOMALIE] Connexion TCP " + $h + ":" + $p + " : aucune reussie sur " + $n) }
}
Essayer {
    $ping = New-Object System.Net.NetworkInformation.Ping
    $ok = New-Object System.Collections.Generic.List[long]; $perdus = 0
    for ($i = 0; $i -lt $Mesures; $i++) {
        try { $r = $ping.Send($HoteBase, 1000); if ($r.Status -eq 'Success') { $ok.Add($r.RoundtripTime) } else { $perdus++ } } catch { $perdus++ }
        Start-Sleep -Milliseconds 50
    }
    $s = $ok | Sort-Object
    $mx = if ($s.Count) { $s[-1] } else { '-' }
    $md = if ($s.Count) { $s[[math]::Floor($s.Count / 2)] } else { '-' }
    $pct = [math]::Round(100 * $perdus / $Mesures, 1)
    $marque = if ($pct -gt 0 -or ($s.Count -and $s[-1] -gt 20)) { '[ANOMALIE] ' } else { '' }
    Ecrire ($marque + "Ping " + $HoteBase + " : " + $Mesures + " envois, " + $perdus + " perdus (" + $pct + " %), mediane " + $md + " ms, max " + $mx + " ms")
} 'ping vers la base'
Essayer { Mesurer-Tcp $HoteBase $PortBase ([math]::Max(20, [int]($Mesures / 5))) } 'connexion vers MariaDB'
Essayer { Mesurer-Tcp '127.0.0.1' $PortPayara 10 } 'connexion vers Payara local'

# ---------------------------------------------------------------- MariaDB locale
Titre 'MARIADB LOCALE'
Essayer {
    $svc = Get-Service | Where-Object { $_.Name -match 'maria|mysql' }
    if ($svc) { $svc | ForEach-Object { Ecrire ("Service " + $_.Name + " : " + $_.Status + ", demarrage " + $_.StartType) } }
    else { Ecrire 'Aucune MariaDB installee sur ce poste' }
    if ($svc -and $HoteBase -notmatch '^(127\.0\.0\.1|localhost)$') {
        Ecrire '[A VERIFIER] une MariaDB tourne ici alors que le pool vise une autre machine : la couper si elle ne sert pas'
    }
} 'service MariaDB'
Essayer {
    $dossiers = @(Get-CimInstance Win32_Service | Where-Object { $_.Name -match 'maria|mysql' } | ForEach-Object {
        if ($_.PathName -match '--datadir="?([^"]+?)"?(\s|$)') { $Matches[1] }
        elseif ($_.PathName -match '"([^"]+)\\bin\\mysqld') { Join-Path $Matches[1] 'data' } })
    foreach ($d in ($dossiers | Select-Object -Unique)) {
        $errs = Get-ChildItem -Path $d -Filter *.err -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending
        foreach ($e in $errs) { Ecrire ("Journal MariaDB : " + $e.FullName + ", " + [math]::Round($e.Length / 1KB) + " Ko, modifie le " + $e.LastWriteTime) }
        $j = $errs | Select-Object -First 1
        if ($j) {
            $depuis = (Get-Date).AddDays(-7).ToString('yyyy-MM-dd')
            $recent = Get-Content $j.FullName -Tail 20000 | Where-Object { $_ -ge $depuis }
            $c = @{ demarrages = 0; erreurs = 0; abandonnees = 0; recuperation = 0 }
            foreach ($l in $recent) {
                if ($l -match 'ready for connections') { $c.demarrages++ }
                if ($l -match '\[ERROR\]') { $c.erreurs++ }
                if ($l -match 'Aborted connection') { $c.abandonnees++ }
                if ($l -match 'crash recovery') { $c.recuperation++ }
            }
            Ecrire ("  7 derniers jours (" + $j.Name + ") : " + $c.demarrages + " demarrages, " + $c.recuperation +
                    " reprises apres arret brutal, " + $c.erreurs + " erreurs, " + $c.abandonnees + " connexions abandonnees")
            Ecrire "  joindre ce fichier au dossier d'incident (c'est le plus recent)"
        }
    }
} 'journal MariaDB'

New-Item -ItemType Directory -Force $Sortie | Out-Null
$f = Join-Path $Sortie ("diagnostic-" + $poste + "-" + (Get-Date -Format 'yyyyMMdd-HHmm') + ".txt")
[IO.File]::WriteAllLines($f, $lignes, (New-Object Text.UTF8Encoding($true)))
Write-Host ''
Write-Host ("Rapport ecrit : " + $f)
