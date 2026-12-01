<#
  VERIFICATION DES CONNEXIONS DU POOL PAYARA (section "Connection Validation" de la console d'administration).

  Pose :
   - Connection Validation : Required            -> is-connection-validation-required=true
   - Validation Method : custom-validation        -> connection-validation-method=custom-validation
   - Validation Class Name                        -> org.glassfish.api.jdbc.validation.MySQLConnectionValidation
   - Table Name : vide                            -> validation-table-name=
   - On Any Failure : Close All Connections : NON -> fail-all-connections=false
   - Allow Non Component Callers : NON            -> allow-non-component-callers=false
  Ne touche ni au mot de passe, ni a l'adresse de la base, ni a la taille du pool. Aucun mot de passe n'est affiche.
  Les reglages s'appliquent au redemarrage du domaine (-Redemarrer, ou plus tard a la main), hors heures d'ouverture.

  Exemples (PowerShell) :
    .\regler-verification-pool.ps1 -Lire                 # affiche l'etat, ne change rien
    .\regler-verification-pool.ps1                       # applique, sans redemarrer
    .\regler-verification-pool.ps1 -Redemarrer           # applique puis redemarre le domaine
    .\regler-verification-pool.ps1 -Annuler -Redemarrer  # retour : verification coupee, Close All coche
    .\regler-verification-pool.ps1 -Asadmin 'C:\payara5\glassfish\bin\asadmin.bat' -Pool autre_pool
  Si asadmin demande un identifiant : ajouter -Utilisateur admin (le mot de passe est demande par asadmin).
#>
param(
    [string]$Asadmin = 'D:\payara5\payara5\glassfish\bin\asadmin.bat',
    [string]$Pool = 'laborex_pool',
    [string]$Domaine = 'domain1',
    [string]$Utilisateur = '',
    [switch]$Lire,
    [switch]$Annuler,
    [switch]$Redemarrer
)
$ErrorActionPreference = 'Stop'

if (-not (Test-Path $Asadmin)) {
    throw "asadmin introuvable : $Asadmin (donner le bon chemin avec -Asadmin)"
}
$base = @('--interactive=false')
if ($Utilisateur) { $base = @("--user=$Utilisateur") }

function Asadmin([string[]]$arguments) {
    $sortie = & $Asadmin @base @arguments 2>&1 | ForEach-Object { "$_" }
    return [pscustomobject]@{ Code = $LASTEXITCODE; Sortie = ($sortie | Where-Object { $_ -notmatch 'password' }) }
}

$cle = "resources.jdbc-connection-pool.$Pool"
$suivis = 'is-connection-validation-required|connection-validation-method|validation-classname|validation-table-name|fail-all-connections|allow-non-component-callers'

function Etat {
    $r = Asadmin @('get', "$cle.*")
    if ($r.Code -ne 0) { throw "lecture du pool $Pool impossible :`n$($r.Sortie -join "`n")" }
    $r.Sortie | Where-Object { $_ -match "^$([regex]::Escape($cle))\.($suivis)=" } |
        ForEach-Object { Write-Host "  $($_ -replace [regex]::Escape("$cle."), '')" }
}

# Le pool existe-t-il ?
$pools = Asadmin @('list-jdbc-connection-pools')
if ($pools.Code -ne 0) { throw "asadmin ne repond pas (domaine arrete ?) :`n$($pools.Sortie -join "`n")" }
if (-not ($pools.Sortie | Where-Object { $_.Trim() -eq $Pool })) {
    Write-Host "Pools presents :"; $pools.Sortie | Where-Object { $_ -notmatch 'Command list' } | ForEach-Object { Write-Host "  $_" }
    throw "pool $Pool introuvable : relancer avec -Pool <nom>"
}

Write-Host "=== Avant ($Pool)"
Etat
if ($Lire) { return }

if ($Annuler) {
    # retour en arriere : verification coupee d'abord, puis methode "table" (valeur par defaut de Payara)
    $reglages = @(
        "$cle.is-connection-validation-required=false",
        "$cle.fail-all-connections=true",
        "$cle.connection-validation-method=table"
    )
} else {
    # la methode et la classe AVANT d'activer la verification : Payara refuse "Required" avec la methode "table" sans table
    $reglages = @(
        "$cle.connection-validation-method=custom-validation",
        "$cle.validation-classname=org.glassfish.api.jdbc.validation.MySQLConnectionValidation",
        "$cle.is-connection-validation-required=true",
        "$cle.fail-all-connections=false",
        "$cle.validation-table-name=",
        "$cle.allow-non-component-callers=false"
    )
}

Write-Host "=== Reglage"
$echecs = 0
foreach ($r in $reglages) {
    $res = Asadmin @('set', $r)
    if ($res.Code -eq 0) { Write-Host "  ok     $($r -replace [regex]::Escape("$cle."), '')" }
    else { $echecs++; Write-Warning "  ECHEC  $r`n$($res.Sortie -join "`n")" }
}

Write-Host "=== Apres"
Etat
if ($echecs -gt 0) { throw "$echecs reglage(s) en echec : domaine NON redemarre, corriger puis relancer" }

if ($Redemarrer) {
    Write-Host "=== Redemarrage de $Domaine"
    $res = Asadmin @('restart-domain', $Domaine)
    $res.Sortie | ForEach-Object { Write-Host "  $_" }
    if ($res.Code -ne 0) { throw "redemarrage en echec" }
} else {
    Write-Host "Reglages enregistres. Ils s'appliquent au prochain redemarrage du domaine :"
    Write-Host "  & '$Asadmin' restart-domain $Domaine"
}
