#!/usr/bin/env bash
# Fait tourner un domaine Payara d'essai sur un profil d'utilisateur fictif, pour rejouer les deux modes de lancement
# d'une officine sans toucher au vrai profil du poste (ni a ses cles email/password) :
#   session : user.home = <profils>/E2ESESSION, avec un Documents/dicisms.properties sans cles d'expediteur
#             (Payara lance depuis la session d'un utilisateur) ;
#   service : user.home = <profils>/systemprofile, sans Documents (Payara en service Windows, compte systeme) ;
#   aucun   : remet le domaine sur le vrai profil.
# Dans les deux premiers cas, PUBLIC=<profils>/Public : les profils voisins sont ceux de <profils>, pas ceux de C:\Users.
# Usage : outils/poste-local/profil-essai-domaine.sh domain7 session|service|aucun
# Jamais sur domain1 (session principale). Ne lit ni n'affiche aucune valeur des cles email et password.
set -euo pipefail
DOMAINE="${1:?domaine}"
MODE="${2:?session|service|aucun}"
[ "$DOMAINE" = "domain1" ] && { echo "refus : domain1 est celui de la session principale"; exit 1; }
PAYARA="${PAYARA_HOME:-/d/payara5/payara5}"
PROFILS="${E2E_PROFILS:-D:/projet/p3/e2e-profils}"
JDK17="${JDK17:-C:/Program Files/Eclipse Adoptium/jdk-17.0.20.101-hotspot}"
XML="$PAYARA/glassfish/domains/$DOMAINE/config/domain.xml"
ADMIN=${ADMIN_PORT:-$(grep -o "<network-listener[^>]*>" "$XML" | grep "name=\"admin-listener\"" | grep -o "port=\"[0-9]*\"" | grep -o "[0-9]*" | head -1)}
PAYARA_WIN=$(cygpath -w "$PAYARA")
# asadmin.bat par PowerShell : le script bash d'asadmin ne supporte pas d'espace dans AS_JAVA, et Git Bash
# reecrirait les chemins des options -D. $1 : valeur de PUBLIC (vide = celle du poste), puis les arguments.
asadmin() {
  local pub="$1"; shift
  local args=""
  for a in "$@"; do args="$args '$a'"; done
  MSYS_NO_PATHCONV=1 powershell -NoProfile -Command "\$env:AS_JAVA='$JDK17'; \$env:JAVA_HOME='$JDK17'; if ('$pub') { \$env:PUBLIC='$pub' }; & '$PAYARA_WIN\bin\asadmin.bat' $args; exit \$LASTEXITCODE"
}

mkdir -p "$PROFILS/E2ESESSION/Documents" "$PROFILS/systemprofile" "$PROFILS/Public"
# Documents du profil « session » : seulement les cles du poste sans secret (mode, reappro, PharmaML)
VRAI="$USERPROFILE/Documents/dicisms.properties"
if [ -f "$VRAI" ]; then
  grep -E '^\s*(application\.mode|reappro\.mode|pharmaMlDir)\s*[=:]' "$VRAI" > "$PROFILS/E2ESESSION/Documents/dicisms.properties" || true
else
  : > "$PROFILS/E2ESESSION/Documents/dicisms.properties"
fi

# options -Duser.home deja posees : retirees (domaine demarre)
for o in $(grep -o '<jvm-options>-Duser.home=[^<]*</jvm-options>' "$XML" | sed -E 's#</?jvm-options>##g'); do
  asadmin "" --port "$ADMIN" delete-jvm-options "$(echo "$o" | sed 's/:/\\:/g')" || true
done
case "$MODE" in
  session) HOME_ESSAI="$PROFILS/E2ESESSION" ;;
  service) HOME_ESSAI="$PROFILS/systemprofile" ;;
  aucun) HOME_ESSAI="" ;;
  *) echo "mode inconnu : $MODE"; exit 1 ;;
esac
if [ -n "$HOME_ESSAI" ]; then
  asadmin "" --port "$ADMIN" create-jvm-options "-Duser.home=$(echo "$HOME_ESSAI" | sed 's/:/\\:/g')"
fi
asadmin "" stop-domain --kill "$DOMAINE" || true
if [ -n "$HOME_ESSAI" ]; then
  asadmin "$(cygpath -w "$PROFILS/Public")" start-domain "$DOMAINE"
else
  asadmin "" start-domain "$DOMAINE"
fi
echo "domaine $DOMAINE : mode $MODE${HOME_ESSAI:+ (user.home=$HOME_ESSAI, PUBLIC=$PROFILS/Public)}"
