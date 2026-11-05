<#
  SAUVEGARDE COMPLETE (rapport docs/notices/RAPPORT_CHARGE_2026-10-29.md, par. 5.3, points 2 a 5).

  Remplace SAUVEGARDE_COMPRESSION.bat :
   - mariadb-dump --single-transaction : image figee de la base, sans verrou (les caisses ne ralentissent pas, par. 3.2) ;
   - compression a la volee (zstd s'il est installe, sinon RAR) : aucun .sql intermediaire sur le disque ;
   - position du journal binaire notee en tete du fichier (--master-data=2) : point de depart pour rejouer le journal ;
   - copie hors de la machine (-CopieVers : second disque, NAS, dossier synchronise) ;
   - rotation : toutes les sauvegardes des JoursGardes derniers jours, puis la plus recente de chacune des
     SemainesGardees dernieres semaines et des MoisGardes derniers mois ; le reste est supprime ;
   - aucun mot de passe : le compte de sauvegarde lit le sien dans FichierOptions (2-configurer-mariadb.ps1 -CreerCompte),
     chiffre par DPAPI et dechiffre le temps du script dans un fichier prive (identifiants-sauvegarde.ps1) ;
   - archives chiffrees (cas 4, lot 4.C) : quand KEY_SECURITE_BASE vaut 1 dans la base et que la cle des archives est
     installee (7-cle-archives.ps1), l'archive est chiffree a la volee (AES, chiffrement-archives.ps1) avant d'etre
     ecrite : laborex_v1_db-20261105-1230.sql.zst.aes ; rien n'est ecrit en clair, ni ici ni dans CopieVers. A 1 sans
     cle, l'archive est faite en clair, le script le signale (code de sortie 2) et l'ecrit au journal de securite de
     Prestige. A 0, rien ne change.
  Journal du script : sauvegarde.log dans Destination (noms de fichiers, tailles, durees ; jamais de donnees).
  Code de sortie 1 si une base n'a pas ete sauvegardee, 2 si elle l'a ete sans chiffrement alors que la securite est active.

  Exemples :
    .\3-sauvegarde-complete.ps1 -Bases laborex_v1_db -Destination 'D:\SAUVEGARDE_JOURNALIERE' -CopieVers 'E:\Sauvegardes'
    .\3-sauvegarde-complete.ps1 -Rotation      # rotation seule, sans nouvelle sauvegarde
#>
param(
    [string[]]$Bases = @('laborex_v1_db'),
    [string]$Destination = 'D:\SAUVEGARDE_JOURNALIERE',
    [string]$CopieVers = '',
    [string]$FichierOptions = 'C:\ProgramData\Prestige\sauvegarde.cnf',
    [string]$BinMariaDB = 'D:\Program Files\MariaDB 10.6\bin',
    [string]$Zstd = '',
    [string]$Rar = 'C:\Program Files\WinRAR\Rar.exe',
    [int]$JoursGardes = 7,
    [int]$SemainesGardees = 4,
    [int]$MoisGardes = 12,
    [string]$FichierCle = '',
    [switch]$Rotation
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'identifiants-sauvegarde.ps1')
. (Join-Path $PSScriptRoot 'chiffrement-archives.ps1')
if (-not $FichierCle) { $FichierCle = $script:FICHIER_CLE_ARCHIVES }
# lance par une tache planifiee (powershell -File), "a,b" arrive en un seul texte
$Bases = @($Bases | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ })
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
$journal = Join-Path $Destination 'sauvegarde.log'
function Note([string]$m) {
    $l = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $m"
    Write-Host $l
    Add-Content -Path $journal -Value $l
}

function Rotation([string]$dossier, [string]$base) {
    $fichiers = Get-ChildItem -Path $dossier -File | Where-Object { $_.Name -match ('^' + [regex]::Escape($base) + '-(\d{8}-\d{4})\.sql\.(zst|rar)(\.aes)?$') } |
        ForEach-Object { [pscustomobject]@{ F = $_; Date = [datetime]::ParseExact(($_.Name -replace '^.*-(\d{8}-\d{4})\.sql\..*$', '$1'), 'yyyyMMdd-HHmm', $null) } } |
        Sort-Object Date -Descending
    if (-not $fichiers) { return }
    $garder = @{}
    $limite = (Get-Date).Date.AddDays(-($JoursGardes - 1))
    $fichiers | Where-Object { $_.Date -ge $limite } | ForEach-Object { $garder[$_.F.FullName] = $true }
    $cal = [System.Globalization.CultureInfo]::InvariantCulture.Calendar
    $semaines = $fichiers | Group-Object { '{0}-{1:00}' -f $_.Date.Year, $cal.GetWeekOfYear($_.Date, 'FirstFourDayWeek', 'Monday') } | Select-Object -First $SemainesGardees
    $semaines | ForEach-Object { $garder[$_.Group[0].F.FullName] = $true }
    $mois = $fichiers | Group-Object { $_.Date.ToString('yyyy-MM') } | Select-Object -First $MoisGardes
    $mois | ForEach-Object { $garder[$_.Group[0].F.FullName] = $true }
    # jamais la toute derniere, quoi qu'il arrive
    $garder[$fichiers[0].F.FullName] = $true
    foreach ($x in $fichiers) {
        if (-not $garder[$x.F.FullName]) {
            Remove-Item -Force $x.F.FullName
            Note "rotation : supprime $($x.F.FullName)"
        }
    }
}

if (-not $Zstd) { $c = Get-Command zstd -ErrorAction SilentlyContinue; if ($c) { $Zstd = $c.Source } }
$client = Join-Path $BinMariaDB 'mariadb.exe'
$dump = Join-Path $BinMariaDB 'mariadb-dump.exe'
$echecs = 0
$nonChiffrees = 0
# fichier d'options en clair, prive, le temps du script seulement (supprime dans le finally)
$optionsClair = $null
# cle des archives, lue une fois si une base la demande ; jamais affichee ni journalisee
$cle = $null
$cleIllisible = ''
function Cle-Archives {
    if ($script:cle) { return $script:cle }
    $script:cle = Lire-CleArchives $FichierCle
    return $script:cle
}
# lance « dump | compresseur » par cmd (tube binaire) et chiffre sa sortie a la volee dans $fichier ; renvoie le code de cmd
function Dump-Chiffre([string]$commande, [string]$fichier, [string]$cleArchive) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "$env:ComSpec"
    $psi.Arguments = '/c "' + $commande + '"'
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.CreateNoWindow = $true
    $proc = [System.Diagnostics.Process]::Start($psi)
    try {
        Chiffrer-Flux $proc.StandardOutput.BaseStream $fichier $cleArchive | Out-Null
        $proc.WaitForExit()
        return $proc.ExitCode
    } finally { $proc.Dispose() }
}
if (-not $Rotation) {
    try { $optionsClair = Options-Temporaires $FichierOptions } catch { Note "ECHEC : $($_.Exception.Message)"; exit 1 }
}
try {
foreach ($base in $Bases) {
    if (-not $Rotation) {
        $horodatage = Get-Date -Format 'yyyyMMdd-HHmm'
        $erreurs = Join-Path $env:TEMP "sauvegarde-$base-$horodatage.err"
        $ErrorActionPreference = 'Continue'
        $logBin = (& $client "--defaults-extra-file=$optionsClair" -N -B -e 'SELECT @@log_bin' 2>&1)
        $codeClient = $LASTEXITCODE
        $ErrorActionPreference = 'Stop'
        if ($codeClient -ne 0) {
            $echecs++
            Note "$base : ECHEC, connexion a MariaDB impossible : $("$logBin".Trim())"
            continue
        }
        $options = "--defaults-extra-file=`"$optionsClair`" --single-transaction --routines --triggers --events --hex-blob --log-error=`"$erreurs`""
        if ("$logBin".Trim() -eq '1') { $options += ' --master-data=2' } else { Note "$base : journal binaire inactif, position non notee" }
        # cas 4, lot 4.C : archive chiffree quand la securite de la base est active et que la cle est installee
        $securite = Securite-Active $client $optionsClair $base
        $chiffrer = $false
        if ($securite) {
            if (Test-Path $FichierCle) {
                try { Cle-Archives | Out-Null; $chiffrer = $true } catch { $cleIllisible = $_.Exception.Message }
            }
            if (-not $chiffrer) {
                $nonChiffrees++
                $pourquoi = if ($cleIllisible) { $cleIllisible } else { "cle des archives absente ($FichierCle) : 7-cle-archives.ps1 -Installer" }
                Note "$base : AVERTISSEMENT, securite active mais archive NON chiffree : $pourquoi"
                Journal-Securite $client $optionsClair $base 'ARCHIVE_NON_CHIFFREE' 'ECHEC' "3-sauvegarde-complete.ps1 : $pourquoi" | Out-Null
            }
        }
        $suffixe = if ($chiffrer) { $script:EXTENSION_ARCHIVE } else { '' }
        $t0 = Get-Date
        $temporaire = $null
        if ($Zstd) {
            $fichier = Join-Path $Destination "$base-$horodatage.sql.zst$suffixe"
            if ($chiffrer) {
                # zstd ecrit sur sa sortie, chiffree a la volee : aucun octet en clair sur le disque
                $codeCompression = Dump-Chiffre "`"$dump`" $options $base | `"$Zstd`" -q -T0 -10 -c" $fichier (Cle-Archives)
            } else {
                $commande = "`"$dump`" $options $base | `"$Zstd`" -q -T0 -10 -o `"$fichier`""
                # cmd pour le tube : PowerShell 5 abime les octets qui passent entre deux programmes
                cmd /c $commande
                $codeCompression = $LASTEXITCODE
            }
        } else {
            $fichier = Join-Path $Destination "$base-$horodatage.sql.rar$suffixe"
            # RAR n'ecrit que dans un fichier : en clair dans le dossier prive (ACL du seul compte du script), chiffre ensuite, puis retire
            $cible = if ($chiffrer) { $temporaire = Join-Path (Dossier-Prive) "$base-$horodatage.sql.rar"; $temporaire } else { $fichier }
            $commande = "`"$dump`" $options $base | `"$Rar`" a -inul -m3 -si$base-$horodatage.sql `"$cible`""
            cmd /c $commande
            $codeCompression = $LASTEXITCODE
            if ($chiffrer -and $codeCompression -eq 0 -and (Test-Path $temporaire)) {
                try { Chiffrer-Fichier $temporaire $fichier (Cle-Archives) | Out-Null } catch { $codeCompression = 99; Note "$base : chiffrement en echec : $($_.Exception.Message)" }
            }
            if ($temporaire) { Remove-Item -Force -ErrorAction SilentlyContinue $temporaire }
        }
        $duree = [int]((Get-Date) - $t0).TotalSeconds
        $messages = if (Test-Path $erreurs) { (Get-Content $erreurs | Where-Object { $_ -match '\S' -and $_ -notmatch '^\s*(--\s*)?Warning' }) } else { @() }
        Remove-Item -Force -ErrorAction SilentlyContinue $erreurs
        if ($messages -or $codeCompression -ne 0 -or -not (Test-Path $fichier) -or (Get-Item $fichier).Length -lt 1024) {
            $echecs++
            Note "$base : ECHEC en $duree s (compression : code $codeCompression) $($messages -join ' / ')"
            if (Test-Path $fichier) { Remove-Item -Force $fichier }
            continue
        }
        $taille = [math]::Round((Get-Item $fichier).Length / 1MB, 1)
        Note "$base : $fichier, $taille Mo, $duree s$(if ($chiffrer) { ', chiffree (empreinte de la cle ' + (Lire-EtatCleArchives $FichierCle).Empreinte + ')' })"
        if ($chiffrer) {
            # l'essai de restauration est obligatoire chaque mois (Q4.3) : sans cle, une archive est perdue
            $dernier = Dernier-EssaiRestauration $client $optionsClair $base
            if (-not $dernier -or [datetime]::ParseExact($dernier, 'yyyy-MM-dd HH:mm', $null) -lt (Get-Date).AddDays(-31)) {
                Note "$base : RAPPEL, aucun essai de restauration reussi $(if ($dernier) { "depuis le $dernier" } else { 'a ce jour' }) : lancer 6-essai-restauration.ps1 (obligatoire chaque mois avec des archives chiffrees)"
            }
        }
        if ($CopieVers) {
            try {
                New-Item -ItemType Directory -Force -Path $CopieVers | Out-Null
                Copy-Item -Path $fichier -Destination $CopieVers
                Note "$base : copie dans $CopieVers"
            } catch {
                $echecs++
                Note "$base : ECHEC de la copie dans $CopieVers : $($_.Exception.Message)"
            }
        }
    }
    Rotation $Destination $base
    if ($CopieVers -and (Test-Path $CopieVers)) { Rotation $CopieVers $base }
}
} finally {
    Retirer-OptionsTemporaires $optionsClair
    $cle = $null
}
if ($echecs) { exit 1 }
if ($nonChiffrees) { exit 2 }
