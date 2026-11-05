<#
  ESSAI DE RESTAURATION (rapport docs/notices/RAPPORT_CHARGE_2026-10-29.md, par. 5.3, point 7 ; a faire chaque mois,
  OBLIGATOIRE quand les archives sont chiffrees : cas 4, lot 4.C, Q4.3).

  Recharge la derniere sauvegarde complete d'une base sur un AUTRE serveur MariaDB (instance d'essai), rejoue le
  journal binaire copie jusqu'a -Jusqua, puis compare avec la base d'origine :
  ventes terminees du jour de -Jusqua (nombre et total) jusqu'a cette heure. Mesure la duree de chaque etape.

  Archives chiffrees (.aes, 3-sauvegarde-complete.ps1 et 4-copier-journal.ps1 a KEY_SECURITE_BASE = 1) : la cle des
  archives est demandee (saisie masquee, depuis la copie gardee par le pharmacien : c'est ainsi que l'essai prouve que
  cette copie est bonne), ou lue sur le serveur avec -CleDuServeur (fichier DPAPI de 7-cle-archives.ps1, sur le
  serveur seulement), ou donnee en SecureString par -Cle (tests). Les fichiers dechiffres ne vivent que le temps du
  script, dans le dossier prive (C:\ProgramData\Prestige\prive, ACL du seul compte du script), et sont retires a la fin.

  Resultat consigne : une ligne dans essai-restauration.log (dossier -Sauvegardes) et, si le compte de sauvegarde a le
  droit d'insertion (2-configurer-mariadb.ps1 -CreerCompte), une ligne ESSAI_RESTAURATION OK/ECHEC dans le journal de
  securite de Prestige (t_securite_journal) : l'onglet Securite affiche la date du dernier essai reussi et rappelle
  l'essai quand il a plus d'un mois.

  Garde-fous :
   - le serveur cible doit etre different du serveur d'origine (port et dossier de donnees compares) ;
   - la base cible ne doit pas exister, sauf -Remplacer ;
   - seules des lectures sont faites sur la base d'origine (comptes de ventes, aucune donnee nominative), plus la
     ligne de journal.
  Aucun mot de passe en clair : chaque serveur est decrit par un fichier d'options (--defaults-extra-file), chiffre
  par 2-configurer-mariadb.ps1 ou encore en clair (identifiants-sauvegarde.ps1 lit les deux, dans un fichier prive le
  temps du script). La cle des archives n'est ni affichee, ni journalisee, ni ecrite.

  Exemple (instance d'essai sur le port 3307) :
    .\6-essai-restauration.ps1 -Base laborex_v1_db -OptionsCible 'C:\ProgramData\Prestige\essai.cnf' `
        -Jusqua '2026-10-29 15:00:00'
#>
param(
    [Parameter(Mandatory = $true)][string]$Base,
    [Parameter(Mandatory = $true)][string]$OptionsCible,
    [string]$OptionsOrigine = 'C:\ProgramData\Prestige\sauvegarde.cnf',
    [string]$Sauvegardes = 'D:\SAUVEGARDE_JOURNALIERE',
    [string]$Journal = 'D:\SAUVEGARDE_JOURNALIERE\journal-binaire',
    [string]$Jusqua = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'),
    [string]$BinMariaDB = 'D:\Program Files\MariaDB 10.6\bin',
    [string]$Zstd = '',
    [string]$UnRar = 'C:\Program Files\WinRAR\UnRAR.exe',
    [switch]$Remplacer,
    # cle des archives : saisie masquee par defaut si une archive est chiffree ; -CleDuServeur lit le fichier DPAPI du serveur
    [System.Security.SecureString]$Cle = $null,
    [switch]$CleDuServeur,
    [string]$FichierCle = ''
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'identifiants-sauvegarde.ps1')
. (Join-Path $PSScriptRoot 'chiffrement-archives.ps1')
if (-not $FichierCle) { $FichierCle = $script:FICHIER_CLE_ARCHIVES }
$client = Join-Path $BinMariaDB 'mariadb.exe'
$binlog = Join-Path $BinMariaDB 'mariadb-binlog.exe'
$compteRendu = Join-Path $Sauvegardes 'essai-restauration.log'
$t0Essai = Get-Date
$dechiffres = @()
$cleArchives = $null
$resume = ''
$conforme = $false
# fichiers d'options en clair, prives, le temps du script (les chemins donnes peuvent etre chiffres ou non)
$OptionsOrigine = Options-Temporaires $OptionsOrigine
$OptionsCible = Options-Temporaires $OptionsCible
function Sql([string]$options, [string]$requete) {
    # PowerShell 5 traiterait toute ligne d'erreur du client comme fatale : seul son code de sortie compte
    $ErrorActionPreference = 'Continue'
    $r = & $client "--defaults-extra-file=$options" -N -B -e $requete 2>&1
    if ($LASTEXITCODE -ne 0) { throw "MariaDB : $r" }
    return "$r".Trim()
}
function Etape([string]$nom, [scriptblock]$f) {
    $t0 = Get-Date
    & $f
    Write-Host ("{0} : {1:N0} s" -f $nom, ((Get-Date) - $t0).TotalSeconds)
}
# cle des archives, demandee une fois ; jamais affichee
function Cle-Essai {
    if ($script:cleArchives) { return $script:cleArchives }
    if ($Cle) { $script:cleArchives = Cle-DepuisSecureString $Cle }
    elseif ($CleDuServeur) { $script:cleArchives = Lire-CleArchives $FichierCle }
    else {
        Write-Host 'Archive chiffree : cle des archives (saisie masquee, depuis la copie gardee par le pharmacien) :'
        $script:cleArchives = Cle-DepuisSecureString (Read-Host -AsSecureString)
    }
    return $script:cleArchives
}
# archive chiffree -> fichier en clair dans le dossier prive (retire a la fin) ; autre fichier : rendu tel quel
function En-Clair([System.IO.FileInfo]$f) {
    if (-not (Est-ArchiveChiffree $f.FullName)) { return $f.FullName }
    $d = Dossier-Prive
    $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $clair = Join-Path $d ('essai-' + [guid]::NewGuid().ToString('N') + '-' + ($f.Name -replace '\.aes$', ''))
    [System.IO.File]::WriteAllText($clair, '')
    icacls $clair /inheritance:r /grant:r "*${sid}:F" | Out-Null
    Dechiffrer-Fichier $f.FullName $clair (Cle-Essai) | Out-Null
    $script:dechiffres += $clair
    return $clair
}
try {
if (-not $Zstd) { $c = Get-Command zstd -ErrorAction SilentlyContinue; if ($c) { $Zstd = $c.Source } }

# 1. garde-fous
# apostrophes seulement : PowerShell 5 retire les guillemets doubles des arguments d'un programme
$qui = 'SELECT CONCAT(@@hostname, '':'', @@port, '':'', @@datadir)'
$origine = Sql $OptionsOrigine $qui
$cible = Sql $OptionsCible $qui
if ($origine -eq $cible) { throw "le serveur cible est le serveur d'origine ($cible) : refuse" }
if ((Sql $OptionsCible "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '$Base'") -ne '0') {
    if (-not $Remplacer) { throw "la base $Base existe deja sur le serveur cible ($cible) : -Remplacer pour l'ecraser" }
}
$fin = [datetime]::ParseExact($Jusqua, 'yyyy-MM-dd HH:mm:ss', $null)
$fichier = Get-ChildItem -Path $Sauvegardes -File | Where-Object { $_.Name -match ('^' + [regex]::Escape($Base) + '-(\d{8}-\d{4})\.sql\.(zst|rar)(\.aes)?$') } |
    Where-Object { [datetime]::ParseExact(($_.Name -replace '^.*-(\d{8}-\d{4})\.sql\..*$', '$1'), 'yyyyMMdd-HHmm', $null) -le $fin } |
    Sort-Object Name -Descending | Select-Object -First 1
if (-not $fichier) { throw "aucune sauvegarde de $Base anterieure a $Jusqua dans $Sauvegardes" }
$chiffree = Est-ArchiveChiffree $fichier.FullName
Write-Host "sauvegarde : $($fichier.FullName) ($([math]::Round($fichier.Length / 1MB, 1)) Mo$(if ($chiffree) { ', chiffree' }))"
Write-Host "cible      : $cible"
$archive = $null
Etape 'dechiffrement' { $script:archive = En-Clair $fichier }
$lire = if ($fichier.Name -match '\.zst(\.aes)?$') {
    if (-not $Zstd) { throw 'zstd introuvable' }; "`"$Zstd`" -dc `"$archive`""
} else { "`"$UnRar`" p -inul `"$archive`"" }

# 2. position du journal notee par --master-data=2 en tete de la sauvegarde
$tete = cmd /c "$lire 2>nul" | Select-Object -First 80
$position = $tete | Where-Object { $_ -match "MASTER_LOG_FILE='([^']+)',\s*MASTER_LOG_POS=(\d+)" } | Select-Object -First 1
if ($position -and $position -match "MASTER_LOG_FILE='([^']+)',\s*MASTER_LOG_POS=(\d+)") {
    $premierJournal = $Matches[1]; $depart = $Matches[2]
    Write-Host "journal    : a partir de $premierJournal, position $depart"
} else {
    Write-Warning 'position du journal absente (journal binaire inactif a la sauvegarde) : rechargement seul'
}

# 3. rechargement
Etape 'rechargement' {
    Sql $OptionsCible "DROP DATABASE IF EXISTS ``$Base``; CREATE DATABASE ``$Base``" | Out-Null
    cmd /c "$lire | `"$client`" --defaults-extra-file=`"$OptionsCible`" $Base"
    if ($LASTEXITCODE -ne 0) { throw 'rechargement en echec' }
}

# 4. journal rejoue jusqu'a -Jusqua (fichiers copies tels quels, ou chiffres .aes)
if ($premierJournal) {
    $journaux = Get-ChildItem -Path $Journal -File | Where-Object { $_.Name -match '\.\d{6}(\.aes)?$' -and ($_.Name -replace '\.aes$', '') -ge $premierJournal } | Sort-Object Name
    if (-not $journaux -or ($journaux[0].Name -replace '\.aes$', '') -ne $premierJournal) { throw "journal $premierJournal absent de $Journal" }
    $liste = ($journaux | ForEach-Object { "`"$(En-Clair $_)`"" }) -join ' '
    Etape "journal ($($journaux.Count) fichier(s))" {
        cmd /c "`"$binlog`" --database=$Base --start-position=$depart --stop-datetime=`"$Jusqua`" $liste | `"$client`" --defaults-extra-file=`"$OptionsCible`" $Base"
        if ($LASTEXITCODE -ne 0) { throw 'journal rejoue en echec' }
    }
}

# 5. comparaison : ventes terminees du jour, jusqu'a l'heure demandee
$jour = $fin.ToString('yyyy-MM-dd')
$requete = "SELECT CONCAT(COUNT(*), ' ventes, total ', COALESCE(SUM(int_PRICE), 0)) FROM ``$Base``.t_preenregistrement " +
    "WHERE str_STATUT = 'is_Closed' AND dt_UPDATED >= '$jour' AND dt_UPDATED <= '$Jusqua'"
$a = Sql $OptionsOrigine $requete
$b = Sql $OptionsCible $requete
Write-Host "origine    : $a"
Write-Host "restauree  : $b"
$resume = "sauvegarde $($fichier.Name)$(if ($chiffree) { ' (chiffree)' }), jusqu'a $Jusqua, origine : $a, restauree : $b"
if ($a -ne $b) { throw 'ecart entre la base d''origine et la base restauree' }
$conforme = $true
Write-Host 'restauration conforme'
} catch {
    $resume = "$resume ECHEC : $($_.Exception.Message)".Trim()
    Write-Warning $_.Exception.Message
} finally {
    foreach ($f in $dechiffres) { Remove-Item -Force -ErrorAction SilentlyContinue $f }
    $cleArchives = $null
    # resultat consigne : fichier du dossier des sauvegardes, puis journal de securite de Prestige (si le droit est pose)
    $duree = [int]((Get-Date) - $t0Essai).TotalSeconds
    $ligne = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $(if ($conforme) { 'OK' } else { 'ECHEC' }) en $duree s : $resume"
    try { New-Item -ItemType Directory -Force -Path $Sauvegardes | Out-Null; Add-Content -Path $compteRendu -Value $ligne } catch { Write-Warning "compte rendu non ecrit : $($_.Exception.Message)" }
    if (Journal-Securite $client $OptionsOrigine $Base 'ESSAI_RESTAURATION' $(if ($conforme) { 'OK' } else { 'ECHEC' }) "6-essai-restauration.ps1, $duree s : $resume") {
        Write-Host 'essai consigne dans le journal de securite de Prestige'
    } else {
        Write-Warning "essai non consigne dans t_securite_journal (droit d'insertion du compte de sauvegarde : 2-configurer-mariadb.ps1 -CreerCompte) ; voir $compteRendu"
    }
    Retirer-OptionsTemporaires $OptionsOrigine
    Retirer-OptionsTemporaires $OptionsCible
}
if (-not $conforme) { exit 1 }
