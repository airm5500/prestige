# VALIDATEUR DE PRODUCTION : les trois campagnes (ventes, fiche article, commandes et receptions) en une commande.
#
#   powershell -ExecutionPolicy Bypass -File outils\validateur\lancer-validateur.ps1
#   powershell -ExecutionPolicy Bypass -File outils\validateur\lancer-validateur.ps1 -Url http://localhost:18090/prestige -Base capitale -Domaine domain11
#   ... -Modules vente-comptant,caisse      (quelques modules seulement)
#   ... -Rapide                              (campagne rapide d'environ 45 min, livraison urgente ; sortie docs\validateur\<date>-rapide)
#
# A lancer apres chaque grosse mise a jour, sur une COPIE de travail (jamais la base d'une officine). Le lanceur prend
# test par test le verrou de son domaine (D:\projet\p3\verrou-tests-ecran-<domaine>), ou le verrou global pour une
# mesure de temps, joue les tests unitaires puis les tests d'ecran un par un, et ecrit le cahier de recette et le
# tableau de bord dans docs\validateur\<date>.
param(
  [string]$Url = 'http://localhost:18090/prestige',
  [string]$Base = 'capitale_propre',
  [string]$Domaine = 'domain11',
  [string]$Modules = '',
  [switch]$SansJava,
  [switch]$Reprise,
  [switch]$Rapide
)
$racine = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$env:BASE = $Url
$env:DB_TEST = $Base
$env:E2E_BASE_LIBRE = '1'
$env:E2E_CAPTURES = '0'
$env:NODE_PATH = 'D:\outils-e2e\node_modules'
$env:PLAYWRIGHT_BROWSERS_PATH = 'D:\pw-browsers'
$env:PAYARA_DOMAINE = "D:\payara5\payara5\glassfish\domains\$Domaine"
$env:JAVA_HOME_BUILD = 'C:\Program Files\AdoptOpenJDK\jdk-11.0.9.101-hotspot'
if ($Modules) { $env:SEULEMENT = $Modules } else { Remove-Item Env:SEULEMENT -ErrorAction SilentlyContinue }
if ($SansJava) { $env:SAUTER_JAVA = '1' } else { Remove-Item Env:SAUTER_JAVA -ErrorAction SilentlyContinue }
if ($Rapide) { $env:MODE = 'rapide' } else { $env:MODE = 'complet' }
if ($Reprise) { $env:REPRISE = '1' } else { Remove-Item Env:REPRISE -ErrorAction SilentlyContinue }
Push-Location $racine
try { node src\test\e2e\validateur\lancer-validateur.js } finally { Pop-Location }
