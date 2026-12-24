# Mise a jour du service "Prestige - WhatsApp" (24/12). A lancer en tant qu'administrateur, depuis le NOUVEAU dossier
# whatsapp-web (dependances deja installees : node_modules present).
#   1. arret propre du service (file et cles ecrites, telephone non delie) ;
#   2. sauvegarde du programme, de la session, de la file et des regles dans <Dossier>\sauvegarde-<date> ;
#   3. remplacement du programme seul : configuration, session, file, regles et journaux restent en place ;
#   4. redemarrage et controle ; en cas d'echec, retour automatique a la version d'avant.
param(
  [string]$Dossier = 'C:\prestige\whatsapp-web',
  [string]$Service = 'prestige-whatsapp',
  [int]$Port = 3010,
  [switch]$SansService
)
$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $PSScriptRoot
$programme = @('src', 'node_modules', 'package.json', 'package-lock.json')
$donnees = @('session-baileys', 'file.json', 'regles.json', 'medias')
# dossier des donnees : comme le service (DOSSIER de config.json, sinon <Dossier>\donnees) ; rien d'autre n'est lu ni affiche
$dossierDonnees = Join-Path $Dossier 'donnees'
$fichierConfig = Join-Path $Dossier 'config.json'
if (Test-Path $fichierConfig) {
  $d = (Get-Content $fichierConfig -Raw | ConvertFrom-Json).DOSSIER
  if ($d) { $dossierDonnees = if ([IO.Path]::IsPathRooted($d)) { $d } else { Join-Path $Dossier $d } }
}
$sauvegarde = Join-Path $Dossier ('sauvegarde-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
$journal = Join-Path $Dossier 'mise-a-jour.log'
function Noter([string]$m) { $l = (Get-Date -Format 'HH:mm:ss') + ' ' + $m; Write-Host $l; Add-Content -Path $journal -Value $l -Encoding UTF8 }
function Arreter-Compagnon { if (-not $SansService) { Stop-Service -Name $Service; (Get-Service $Service).WaitForStatus('Stopped', '00:00:40') } }
function Demarrer-Compagnon {
  if ($SansService) { return (Test-Path (Join-Path $Dossier 'src\serveur.js')) }
  Start-Service -Name $Service
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 1
    try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "http://127.0.0.1:$Port/sante").StatusCode -eq 200) { return $true } } catch { }
  }
  return $false
}
foreach ($p in $programme) { if (-not (Test-Path (Join-Path $source $p))) { throw "Element absent du nouveau dossier : $p" } }
if (-not (Test-Path $Dossier)) { throw "Dossier du service introuvable : $Dossier" }
if ((Resolve-Path $source).Path -eq (Resolve-Path $Dossier).Path) { throw 'Lancer ce script depuis le NOUVEAU dossier, pas depuis celui du service.' }

$retour = $false
$deplaces = @()
$lancee = $false
Noter 'debut de la mise a jour'
try {
  Arreter-Compagnon
  Noter 'service arrete'
  New-Item -ItemType Directory -Path $sauvegarde | Out-Null
  foreach ($d in $donnees) { $c = Join-Path $dossierDonnees $d; if (Test-Path $c) { Copy-Item $c $sauvegarde -Recurse } }
  foreach ($p in $programme) {
    $c = Join-Path $Dossier $p
    if (Test-Path $c) { Move-Item $c $sauvegarde; $deplaces += $p }
  }
  Noter 'version precedente et session sauvegardees'
  foreach ($p in $programme) { Copy-Item (Join-Path $source $p) $Dossier -Recurse }
  Noter 'nouvelle version copiee'
  $lancee = $true
  if (-not (Demarrer-Compagnon)) { throw 'le service ne repond pas' }
  Noter 'service redemarre : il repond'
} catch {
  Noter ('ECHEC : ' + $_.Exception.Message)
  $retour = $true
}
if ($retour) {
  try { Arreter-Compagnon } catch { Noter 'arret deja fait' }
  foreach ($p in $deplaces) {
    $c = Join-Path $Dossier $p
    if (Test-Path $c) { Remove-Item $c -Recurse -Force }
    Move-Item (Join-Path $sauvegarde $p) $Dossier
  }
  # la session, seulement si la nouvelle version a pu demarrer (elle la convertit) : la sauvegarde est alors complete.
  # Une copie interrompue (disque plein) ne remplace donc jamais la session d'origine. La file reste celle du moment, sinon un message deja parti
  # repartirait une seconde fois.
  $s = Join-Path $sauvegarde 'session-baileys'; $c = Join-Path $dossierDonnees 'session-baileys'
  if ($lancee -and (Test-Path $s)) { if (Test-Path $c) { Remove-Item $c -Recurse -Force }; Copy-Item $s $dossierDonnees -Recurse }
  if (Demarrer-Compagnon) { Noter 'version precedente remise en place et redemarree' } else { Noter 'version precedente remise en place, mais le service ne repond pas' }
  exit 1
}
Noter ('mise a jour terminee ; version precedente gardee dans ' + $sauvegarde)
exit 0
