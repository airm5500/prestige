# RELEVE SYSTEME PAR PROCESSUS (essai des gels du poste SERVEUR, 16/12).
#
# Toutes les $Pas secondes, jusqu'a l'apparition du fichier $Arret :
#  - par processus java, mysqld, firefox, chrome, node : processeur (% d'un coeur, peut depasser 100), octets lus et
#    ecrits par seconde, memoire privee ;
#  - tout autre processus qui prend au moins un demi-coeur (antivirus, prise en main a distance, sauvegarde...) :
#    ligne de type « autre », memes colonnes ; c'est lui qu'on cherche quand la vendeuse gele sans charge de Prestige ;
#  - machine : processeur total, memoire disponible, disque (% d'inactivite, file d'attente, octets par seconde).
# Classes WMI formatees : noms independants de la langue de Windows (les compteurs Get-Counter sont traduits).
# Ligne CSV : epochMs;type;nom;pid;cpu;ioOctetsParS;memoireMo;defautsPageParS (type proc ou autre)
#             epochMs;memoire;disponible;0;pagesLuesParS;pagesEcritesParS;dispoMo;defautsPageParS (machine)
param([Parameter(Mandatory = $true)][string]$Sortie, [Parameter(Mandatory = $true)][string]$Arret, [int]$Pas = 2)
$suivis = '^(java|mysqld|firefox|chrome|node)|^(_Total|Idle)$'
$w = New-Object System.IO.StreamWriter($Sortie, $true, [System.Text.Encoding]::ASCII)
$w.AutoFlush = $true
try {
    while (-not (Test-Path $Arret)) {
        $t = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
        foreach ($x in Get-CimInstance Win32_PerfFormattedData_PerfProc_Process) {
            if ($x.Name -match $suivis) { $type = 'proc' } elseif ($x.PercentProcessorTime -ge 50) { $type = 'autre' } else { continue }
            $w.WriteLine("$t;$type;$($x.Name);$($x.IDProcess);$($x.PercentProcessorTime);$($x.IODataBytesPersec);$([int]($x.WorkingSetPrivate / 1MB));$($x.PageFaultsPersec)")
        }
        $m = Get-CimInstance Win32_PerfFormattedData_PerfOS_Memory
        $w.WriteLine("$t;memoire;disponible;0;$($m.PagesInputPersec);$($m.PagesOutputPersec);$($m.AvailableMBytes);$($m.PageFaultsPersec)")
        foreach ($d in Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'") {
            $w.WriteLine("$t;disque;_Total;0;$($d.PercentIdleTime);$($d.DiskBytesPersec);$($d.AvgDiskQueueLength)")
        }
        Start-Sleep -Seconds $Pas
    }
} finally {
    $w.Close()
}
