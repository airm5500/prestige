<#
  ARCHIVES DE SAUVEGARDE CHIFFREES (cas 4, lot 4.C, S6) : fonctions partagees par 3-sauvegarde-complete.ps1,
  4-copier-journal.ps1, 6-essai-restauration.ps1 et 7-cle-archives.ps1 (chargees par « . »). Memes regles que
  identifiants-sauvegarde.ps1 : aucun secret affiche, journalise ou laisse sur le disque.

  Format d'une archive chiffree (extension .aes ajoutee au nom : laborex-20261105-1230.sql.zst.aes,
  prestige-bin.000012.aes), lu aussi par Prestige (rest.service.impl.securite.ArchiveChiffree) :
     8 octets   "PRSTAES1"
     4 octets   iterations PBKDF2 (entier gros-boutien)
    16 octets   sel
    16 octets   vecteur d'initialisation
     n octets   AES-256-CBC (bourrage PKCS7) du contenu
     8 octets   longueur du contenu en clair (entier gros-boutien)
    32 octets   HMAC-SHA256 de tout ce qui precede
  Cles : PBKDF2-HMAC-SHA256(cle d'archive en UTF-8, sel, iterations) sur 64 octets : 32 pour AES, 32 pour le HMAC.
  Chaque archive a son sel et son vecteur : deux archives du meme contenu sont differentes.

  La cle d'archive (Q4.3) est choisie ou tiree au sort une fois, chez le pharmacien (7-cle-archives.ps1), gardee
  HORS du serveur (papier au coffre, cle USB) et, sur le serveur, dans C:\ProgramData\Prestige\archives.cle chiffre par
  DPAPI (portee machine) : lisible par SYSTEM, les administrateurs et le compte de Payara, sur ce poste seulement.
  Une copie emportee des archives et de ce fichier reste illisible ailleurs. Sans la cle, une archive est perdue :
  d'ou l'essai de restauration mensuel obligatoire (6-essai-restauration.ps1).
#>
Add-Type -AssemblyName System.Security
$script:ENTETE_CLE_ARCHIVES = '# Prestige : cle des archives chiffree (DPAPI)'
$script:MAGIE_ARCHIVE = [System.Text.Encoding]::ASCII.GetBytes('PRSTAES1')
$script:ITERATIONS_ARCHIVE = 200000
$script:EXTENSION_ARCHIVE = '.aes'
$script:FICHIER_CLE_ARCHIVES = Join-Path $env:ProgramData 'Prestige\archives.cle'

# ------------------------------------------------------------------------------------------------ cle d'archive

# cle tiree au sort : 6 groupes de 5 caracteres sans ambiguite (ni 0/O, ni 1/I/L), 150 bits
function Nouvelle-CleArchives {
    $alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
    $octets = New-Object byte[] 30
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($octets)
    $groupes = @()
    for ($g = 0; $g -lt 6; $g++) {
        $s = ''
        for ($i = 0; $i -lt 5; $i++) { $s += $alphabet[$octets[$g * 5 + $i] % $alphabet.Length] }
        $groupes += $s
    }
    return ($groupes -join '-')
}

# forme canonique d'une cle saisie : sans espaces ; la casse et les tirets comptent
function Normaliser-CleArchives([string]$cle) {
    return ($cle -replace '\s', '')
}

# empreinte publique d'une cle (8 hexadecimaux de SHA-256) : imprimee avec la cle, affichee par Prestige ; ne permet pas
# de retrouver la cle
function Empreinte-CleArchives([string]$cle) {
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $h = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes((Normaliser-CleArchives $cle)))
    $sha.Dispose()
    return (($h[0..3] | ForEach-Object { $_.ToString('X2') }) -join '')
}

# ecrit le fichier de cle chiffre (DPAPI, portee machine) ; droits : SYSTEM, administrateurs, compte de Payara
function Ecrire-CleArchives([string]$cle, [string]$fichier = $script:FICHIER_CLE_ARCHIVES, [string]$comptePayara = '') {
    $cle = Normaliser-CleArchives $cle
    if ($cle.Length -lt 16) { throw 'cle d''archive trop courte : 16 caracteres au moins' }
    New-Item -ItemType Directory -Force -Path (Split-Path $fichier -Parent) | Out-Null
    if (Test-Path $fichier) {
        $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
        icacls $fichier /grant "*${sid}:F" 2>&1 | Out-Null
        Remove-Item -Force $fichier
    }
    $octets = [System.Text.Encoding]::UTF8.GetBytes($cle)
    $bloc = [System.Security.Cryptography.ProtectedData]::Protect($octets, $null, 'LocalMachine')
    [Array]::Clear($octets, 0, $octets.Length)
    $texte = $script:ENTETE_CLE_ARCHIVES + "`r`n" +
        "# empreinte: $(Empreinte-CleArchives $cle)`r`n" +
        "# installee le: $(Get-Date -Format 'yyyy-MM-dd HH:mm')`r`n" +
        [Convert]::ToBase64String($bloc) + "`r`n"
    [System.IO.File]::WriteAllText($fichier, $texte, (New-Object System.Text.UTF8Encoding($false)))
    $droits = @('/inheritance:r', '/grant:r', '*S-1-5-18:F', '*S-1-5-32-544:F')
    if ($comptePayara) { $droits += "${comptePayara}:R" }
    icacls $fichier @droits | Out-Null
}

# empreinte et date lues dans les lignes de commentaire (sans dechiffrer) ; $null si le fichier manque
function Lire-EtatCleArchives([string]$fichier = $script:FICHIER_CLE_ARCHIVES) {
    if (-not (Test-Path $fichier)) { return $null }
    $texte = [System.IO.File]::ReadAllText($fichier)
    $e = ''; $d = ''
    if ($texte -match '(?m)^#\s*empreinte:\s*(\w+)') { $e = $Matches[1] }
    if ($texte -match '(?m)^#\s*installee le:\s*([^\r\n]+)') { $d = $Matches[1].Trim() }
    return [pscustomobject]@{ Fichier = $fichier; Empreinte = $e; InstalleeLe = $d; Chiffre = ($texte -match [regex]::Escape($script:ENTETE_CLE_ARCHIVES)) }
}

# cle d'archive du serveur, dechiffree par DPAPI ; jamais affichee, jamais journalisee
function Lire-CleArchives([string]$fichier = $script:FICHIER_CLE_ARCHIVES) {
    if (-not (Test-Path $fichier)) { throw "cle des archives absente : $fichier (7-cle-archives.ps1 -Installer)" }
    $texte = [System.IO.File]::ReadAllText($fichier)
    $b64 = (($texte -split "`r?`n") | Where-Object { $_.Trim() -and -not $_.Trim().StartsWith('#') }) -join ''
    try {
        $bloc = [Convert]::FromBase64String($b64)
        $octets = [System.Security.Cryptography.ProtectedData]::Unprotect($bloc, $null, 'LocalMachine')
    } catch {
        throw "cle des archives illisible sur ce poste ($fichier) : relancer 7-cle-archives.ps1 -Installer avec la cle gardee par le pharmacien"
    }
    $cle = [System.Text.Encoding]::UTF8.GetString($octets)
    [Array]::Clear($octets, 0, $octets.Length)
    return $cle
}

# SecureString (saisie masquee) -> texte, le temps de l'appel
function Cle-DepuisSecureString([System.Security.SecureString]$s) {
    $p = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($p) } finally { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p) }
}

# ------------------------------------------------------------------------------------------------ chiffrement

function Derivation-Archive([string]$cle, [byte[]]$sel, [int]$iterations) {
    $d = New-Object System.Security.Cryptography.Rfc2898DeriveBytes((Normaliser-CleArchives $cle), $sel, $iterations, [System.Security.Cryptography.HashAlgorithmName]::SHA256)
    try { return ,($d.GetBytes(64)) } finally { $d.Dispose() }
}

function Entier-Octets([long]$v, [int]$n) {
    $b = New-Object byte[] $n
    for ($i = $n - 1; $i -ge 0; $i--) { $b[$i] = [byte]($v -band 0xFF); $v = $v -shr 8 }
    return ,$b
}
function Octets-Entier([byte[]]$b, [int]$depart, [int]$n) {
    [long]$v = 0
    for ($i = 0; $i -lt $n; $i++) { $v = ($v -shl 8) -bor $b[$depart + $i] }
    return $v
}

# chiffre un flux (lu jusqu'a sa fin) dans un fichier ; renvoie la longueur en clair. AES par blocs de 16 octets : les
# octets qui n'en font pas un entier attendent la lecture suivante ($pending), le dernier bloc est bourre (PKCS7).
function Chiffrer-Flux([System.IO.Stream]$entree, [string]$fichier, [string]$cle) {
    $sel = New-Object byte[] 16; $iv = New-Object byte[] 16
    $alea = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $alea.GetBytes($sel); $alea.GetBytes($iv); $alea.Dispose()
    $cles = Derivation-Archive $cle $sel $script:ITERATIONS_ARCHIVE
    $aes = New-Object System.Security.Cryptography.AesCryptoServiceProvider
    $aes.Mode = 'CBC'; $aes.Padding = 'PKCS7'; $aes.KeySize = 256
    $aes.Key = $cles[0..31]; $aes.IV = $iv
    $hmac = New-Object System.Security.Cryptography.HMACSHA256(, [byte[]]$cles[32..63])
    [Array]::Clear($cles, 0, $cles.Length)
    $sortie = [System.IO.File]::Create($fichier)
    [long]$longueur = 0
    try {
        $entete = $script:MAGIE_ARCHIVE + (Entier-Octets $script:ITERATIONS_ARCHIVE 4) + $sel + $iv
        $sortie.Write($entete, 0, $entete.Length)
        $hmac.TransformBlock($entete, 0, $entete.Length, $null, 0) | Out-Null
        $chiffreur = $aes.CreateEncryptor()
        $tampon = New-Object byte[] 1048576
        $bloc = New-Object byte[] 1048576
        $pending = 0
        while ($true) {
            $n = $entree.Read($tampon, $pending, $tampon.Length - $pending)
            if ($n -le 0) { break }
            $longueur += $n
            $total = $pending + $n
            $complet = [int][math]::Floor($total / 16) * 16
            if ($complet -gt 0) {
                $m = $chiffreur.TransformBlock($tampon, 0, $complet, $bloc, 0)
                $sortie.Write($bloc, 0, $m); $hmac.TransformBlock($bloc, 0, $m, $null, 0) | Out-Null
            }
            $pending = $total - $complet
            if ($pending -gt 0) { [Array]::Copy($tampon, $complet, $tampon, 0, $pending) }
        }
        $fin = $chiffreur.TransformFinalBlock($tampon, 0, $pending)
        $sortie.Write($fin, 0, $fin.Length); $hmac.TransformBlock($fin, 0, $fin.Length, $null, 0) | Out-Null
        $queue = Entier-Octets $longueur 8
        $sortie.Write($queue, 0, 8)
        $hmac.TransformFinalBlock($queue, 0, 8) | Out-Null
        $sortie.Write($hmac.Hash, 0, 32)
    } finally {
        $sortie.Dispose(); $aes.Dispose(); $hmac.Dispose()
    }
    return $longueur
}

function Chiffrer-Fichier([string]$source, [string]$fichier, [string]$cle) {
    $e = [System.IO.File]::OpenRead($source)
    try { return (Chiffrer-Flux $e $fichier $cle) } finally { $e.Dispose() }
}

# longueur en clair notee en queue d'une archive chiffree ; -1 si le fichier n'en est pas une
function Longueur-Claire([string]$fichier) {
    if (-not (Test-Path $fichier)) { return -1 }
    $f = [System.IO.File]::OpenRead($fichier)
    try {
        if ($f.Length -lt 84) { return -1 }
        $m = New-Object byte[] 8; $f.Read($m, 0, 8) | Out-Null
        for ($i = 0; $i -lt 8; $i++) { if ($m[$i] -ne $script:MAGIE_ARCHIVE[$i]) { return -1 } }
        $f.Seek(-40, 'End') | Out-Null
        $q = New-Object byte[] 8; $f.Read($q, 0, 8) | Out-Null
        return (Octets-Entier $q 0 8)
    } finally { $f.Dispose() }
}

function Est-ArchiveChiffree([string]$fichier) {
    return ((Longueur-Claire $fichier) -ge 0)
}

# dechiffre dans un fichier ; echoue (et retire le fichier) si la cle est fausse ou l'archive alteree
function Dechiffrer-Fichier([string]$source, [string]$fichier, [string]$cle) {
    $f = [System.IO.File]::OpenRead($source)
    $sortie = $null
    try {
        if ($f.Length -lt 84) { throw "archive chiffree trop courte : $source" }
        $entete = New-Object byte[] 44
        if ($f.Read($entete, 0, 44) -ne 44) { throw "archive chiffree illisible : $source" }
        for ($i = 0; $i -lt 8; $i++) { if ($entete[$i] -ne $script:MAGIE_ARCHIVE[$i]) { throw "pas une archive chiffree par Prestige : $source" } }
        $iterations = [int](Octets-Entier $entete 8 4)
        $sel = $entete[12..27]; $iv = $entete[28..43]
        $cles = Derivation-Archive $cle $sel $iterations
        $aes = New-Object System.Security.Cryptography.AesCryptoServiceProvider
        $aes.Mode = 'CBC'; $aes.Padding = 'PKCS7'; $aes.KeySize = 256
        $aes.Key = $cles[0..31]; $aes.IV = $iv
        $hmac = New-Object System.Security.Cryptography.HMACSHA256(, [byte[]]$cles[32..63])
        [Array]::Clear($cles, 0, $cles.Length)
        $hmac.TransformBlock($entete, 0, 44, $null, 0) | Out-Null
        $longueurChiffre = $f.Length - 44 - 40
        if ($longueurChiffre -lt 16 -or ($longueurChiffre % 16) -ne 0) { throw "archive chiffree tronquee : $source" }
        $sortie = [System.IO.File]::Create($fichier)
        $dechiffreur = $aes.CreateDecryptor()
        $tampon = New-Object byte[] 1048576
        $bloc = New-Object byte[] 1048576
        [long]$reste = $longueurChiffre
        while ($reste -gt 0) {
            $aLire = [int][math]::Min($tampon.Length, $reste)
            $n = $f.Read($tampon, 0, $aLire)
            if ($n -le 0) { throw "archive chiffree tronquee : $source" }
            $reste -= $n
            $hmac.TransformBlock($tampon, 0, $n, $null, 0) | Out-Null
            if ($reste -eq 0) {
                try { $fin = $dechiffreur.TransformFinalBlock($tampon, 0, $n) } catch { throw 'cle d''archive incorrecte ou archive alteree' }
                $sortie.Write($fin, 0, $fin.Length)
            } else {
                $m = $dechiffreur.TransformBlock($tampon, 0, $n, $bloc, 0)
                $sortie.Write($bloc, 0, $m)
            }
        }
        $queue = New-Object byte[] 40
        if ($f.Read($queue, 0, 40) -ne 40) { throw "archive chiffree tronquee : $source" }
        $hmac.TransformFinalBlock($queue, 0, 8) | Out-Null
        $attendu = $hmac.Hash
        $egal = $true
        for ($i = 0; $i -lt 32; $i++) { if ($attendu[$i] -ne $queue[8 + $i]) { $egal = $false } }
        $longueur = Octets-Entier $queue 0 8
        $sortie.Dispose(); $sortie = $null
        if (-not $egal -or (Get-Item $fichier).Length -ne $longueur) {
            Remove-Item -Force -ErrorAction SilentlyContinue $fichier
            throw 'cle d''archive incorrecte ou archive alteree'
        }
        $aes.Dispose(); $hmac.Dispose()
        return $longueur
    } catch {
        if ($sortie) { $sortie.Dispose() }
        Remove-Item -Force -ErrorAction SilentlyContinue $fichier
        throw
    } finally {
        $f.Dispose()
    }
}

# ------------------------------------------------------------------------------------------------ base et journal

# KEY_SECURITE_BASE de la base (0 si le parametre ou la table manquent) ; $options : fichier d'options en clair
function Securite-Active([string]$client, [string]$options, [string]$base) {
    $ErrorActionPreference = 'Continue'
    $r = & $client "--defaults-extra-file=$options" -N -B -e "SELECT str_VALUE FROM ``$base``.t_parameters WHERE str_KEY = 'KEY_SECURITE_BASE'" 2>&1
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($code -ne 0) { return $false }
    return ("$r".Trim() -eq '1')
}

# ligne du journal de securite de Prestige (t_securite_journal) : qui, quand, quoi ; jamais une valeur. Le compte de
# sauvegarde y a le droit d'insertion (2-configurer-mariadb.ps1 -CreerCompte). Renvoie $true si la ligne est ecrite.
function Journal-Securite([string]$client, [string]$options, [string]$base, [string]$action, [string]$resultat, [string]$detail) {
    $login = ("$env:USERNAME@$env:COMPUTERNAME").Substring(0, [math]::Min(100, ("$env:USERNAME@$env:COMPUTERNAME").Length))
    $d = ($detail -replace '[\\'']', ' ')
    if ($d.Length -gt 1000) { $d = $d.Substring(0, 1000) }
    $sql = "INSERT INTO ``$base``.t_securite_journal (dt_DATE, str_LOGIN, str_ACTION, str_RESULTAT, str_DETAIL) VALUES (NOW(), '$login', '$action', '$resultat', '$d')"
    $ErrorActionPreference = 'Continue'
    & $client "--defaults-extra-file=$options" -N -B -e $sql 2>&1 | Out-Null
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    return ($code -eq 0)
}

# date du dernier essai de restauration reussi (texte 'yyyy-MM-dd HH:mm'), ou '' si aucun ou illisible
function Dernier-EssaiRestauration([string]$client, [string]$options, [string]$base) {
    $ErrorActionPreference = 'Continue'
    $r = & $client "--defaults-extra-file=$options" -N -B -e "SELECT DATE_FORMAT(MAX(dt_DATE), '%Y-%m-%d %H:%i') FROM ``$base``.t_securite_journal WHERE str_ACTION = 'ESSAI_RESTAURATION' AND str_RESULTAT = 'OK'" 2>&1
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($code -ne 0) { return '' }
    $t = "$r".Trim()
    if ($t -eq 'NULL') { return '' }
    return $t
}
