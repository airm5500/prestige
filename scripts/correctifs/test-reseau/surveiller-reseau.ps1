param([string]$Serveur = "192.168.1.10", [int]$Port = 8080)
# Port 8080 (Payara) par defaut, 0 = ping seul. Jamais 3306 : MariaDB bloquerait le poste (voir ci-dessus).
if ($Port -eq 3306) {
    throw "Port 3306 refuse : MariaDB bloquerait ce poste (max_connect_errors). Utiliser -Port 8080 ou -Port 0."
}
$journal = "C:\temp\reseau-$env:COMPUTERNAME.csv"
New-Item -ItemType Directory -Force C:\temp | Out-Null
if (-not (Test-Path $journal)) { "heure;ping_ms;tcp" | Out-File $journal -Encoding utf8 }
while ($true) {
    $h = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $p = Test-Connection $Serveur -Count 1 -ErrorAction SilentlyContinue
    $ms = if ($p) { $p.ResponseTime } else { "PERDU" }
    $etat = "-"
    if ($Port -gt 0) {
        $t = New-Object Net.Sockets.TcpClient
        try { $ok = $t.ConnectAsync($Serveur, $Port).Wait(2000) } catch { $ok = $false }
        $t.Close()
        $etat = if ($ok) { "ok" } else { "ECHEC" }
    }
    "$h;$ms;$etat" | Out-File $journal -Append -Encoding utf8
    Start-Sleep -Seconds 1
}
