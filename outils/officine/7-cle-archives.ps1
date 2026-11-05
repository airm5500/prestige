<#
  CLE DES ARCHIVES DE SAUVEGARDE (cas 4, lot 4.C, Q4.3) : a lancer UNE FOIS chez le pharmacien, en administrateur,
  sur le serveur, apres le lot 4.A (compte de sauvegarde) et avant de passer KEY_SECURITE_BASE a 1 avec des archives
  chiffrees.

  -Installer : tire une cle au sort (6 groupes de 5 caracteres) ou prend celle saisie (-Saisir, 16 caracteres au
     moins), l'AFFICHE UNE SEULE FOIS pour etre recopiee sur papier (ou l'imprime : -Imprimer ; ou l'ecrit dans un
     fichier sur une cle USB : -EcrireSur E:\cle-archives-prestige.txt), puis la garde chiffree par DPAPI (portee
     machine) dans C:\ProgramData\Prestige\archives.cle, lisible par SYSTEM, les administrateurs et le compte de
     Payara (-ComptePayara). La cle n'est ecrite nulle part ailleurs sur le serveur. Une cle deja installee n'est
     remplacee qu'avec -Remplacer (les archives faites avec l'ancienne cle restent lisibles avec l'ancienne cle
     seulement : la garder aussi).
  -Verifier : demande la cle (saisie masquee, depuis le papier) et dit si elle est bien celle du serveur, sans rien
     afficher d'autre que l'empreinte. A faire apres l'installation, et a chaque essai de restauration.
  -Lire : etat (fichier present, empreinte, date), sans dechiffrer.
  -Retirer : supprime le fichier de cle du serveur (les scripts 3 et 4 ne chiffrent plus et le signalent).

  Si la cle est perdue : les archives chiffrees sont perdues (pas la base en service). Relancer -Installer -Remplacer,
  faire une sauvegarde complete aussitot, et refaire un essai de restauration.
#>
param(
    [switch]$Installer,
    [switch]$Saisir,
    [switch]$Remplacer,
    [switch]$Imprimer,
    [string]$EcrireSur = '',
    [switch]$Verifier,
    [switch]$Lire,
    [switch]$Retirer,
    [string]$FichierCle = '',
    # compte Windows qui fait tourner Payara s'il n'est ni SYSTEM ni administrateur (DOMAINE\compte)
    [string]$ComptePayara = '',
    # cle d'archive deja en main (SecureString) a la place de la saisie masquee : pour les tests et les postes sans console
    [System.Security.SecureString]$Cle = $null
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'chiffrement-archives.ps1')
if (-not $FichierCle) { $FichierCle = $script:FICHIER_CLE_ARCHIVES }

function Saisie([string]$invite) {
    if ($Cle) { return (Cle-DepuisSecureString $Cle) }
    Write-Host $invite
    return (Cle-DepuisSecureString (Read-Host -AsSecureString))
}

if ($Lire -or -not ($Installer -or $Verifier -or $Retirer)) {
    $e = Lire-EtatCleArchives $FichierCle
    if ($e) { Write-Host "cle des archives : installee ($FichierCle), empreinte $($e.Empreinte), le $($e.InstalleeLe)" }
    else { Write-Host "cle des archives : absente ($FichierCle) ; les archives ne sont pas chiffrees" }
    return
}

if ($Retirer) {
    if (Test-Path $FichierCle) {
        $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        icacls $FichierCle /grant "*${sid}:F" 2>&1 | Out-Null
        Remove-Item -Force $FichierCle
        Write-Host "cle des archives retiree du serveur ($FichierCle) : les prochaines archives ne seront plus chiffrees"
    } else { Write-Host "aucune cle des archives sur ce serveur ($FichierCle)" }
    return
}

if ($Verifier) {
    $saisie = Normaliser-CleArchives (Saisie 'Cle des archives (saisie masquee, depuis la copie gardee par le pharmacien) :')
    $serveur = Normaliser-CleArchives (Lire-CleArchives $FichierCle)
    $a = [System.Text.Encoding]::UTF8.GetBytes($saisie); $b = [System.Text.Encoding]::UTF8.GetBytes($serveur)
    $egal = ($a.Length -eq $b.Length)
    if ($egal) { for ($i = 0; $i -lt $a.Length; $i++) { if ($a[$i] -ne $b[$i]) { $egal = $false } } }
    $saisie = $null; $serveur = $null; [Array]::Clear($a, 0, $a.Length); [Array]::Clear($b, 0, $b.Length)
    if ($egal) { Write-Host "cle conforme : c'est bien la cle du serveur (empreinte $((Lire-EtatCleArchives $FichierCle).Empreinte))"; exit 0 }
    Write-Host "cle DIFFERENTE de celle du serveur (empreinte attendue $((Lire-EtatCleArchives $FichierCle).Empreinte)) : verifier la copie papier"
    exit 1
}

# -Installer
if ((Test-Path $FichierCle) -and -not $Remplacer) {
    throw "une cle des archives est deja installee ($FichierCle, empreinte $((Lire-EtatCleArchives $FichierCle).Empreinte)) : -Remplacer pour la changer (garder l'ancienne : elle seule ouvre les anciennes archives)"
}
if ($Saisir) {
    $cle1 = Normaliser-CleArchives (Saisie 'Cle des archives choisie par le pharmacien (16 caracteres au moins, saisie masquee) :')
    if ($cle1.Length -lt 16) { throw 'cle trop courte : 16 caracteres au moins' }
    if (-not $Cle) {
        $cle2 = Normaliser-CleArchives (Saisie 'Confirmer la cle :')
        if ($cle1 -cne $cle2) { throw 'les deux saisies different' }
        $cle2 = $null
    }
} else {
    $cle1 = Nouvelle-CleArchives
}
$empreinte = Empreinte-CleArchives $cle1
$papier = @(
    'PRESTIGE - CLE DES ARCHIVES DE SAUVEGARDE',
    "Serveur : $env:COMPUTERNAME - installee le $(Get-Date -Format 'dd/MM/yyyy HH:mm')",
    "Empreinte : $empreinte",
    '',
    "Cle : $cle1",
    '',
    'A garder HORS du serveur (coffre). Sans cette cle, les archives de sauvegarde sont illisibles.',
    'Les tirets font partie de la cle ; majuscules et minuscules comptent.'
)
if ($EcrireSur) {
    [System.IO.File]::WriteAllLines($EcrireSur, $papier, (New-Object System.Text.UTF8Encoding($false)))
    Write-Host "cle ecrite dans $EcrireSur (a retirer du serveur avec son support)"
}
if ($Imprimer) {
    $papier | Out-Printer
    Write-Host 'cle envoyee a l''imprimante par defaut'
}
Ecrire-CleArchives $cle1 $FichierCle $ComptePayara
if (-not $Saisir -and -not $EcrireSur -and -not $Imprimer) {
    Write-Host ''
    Write-Host '=== A RECOPIER MAINTENANT SUR PAPIER : cette cle ne sera plus jamais affichee ==='
    $papier | ForEach-Object { Write-Host "  $_" }
    Write-Host '=================================================================================='
    Write-Host ''
}
$cle1 = $null
Write-Host "cle des archives installee ($FichierCle, empreinte $empreinte ; acces : SYSTEM, administrateurs$(if ($ComptePayara) { ", $ComptePayara" }))"
Write-Host 'Verifier la copie papier tout de suite : .\7-cle-archives.ps1 -Verifier'
