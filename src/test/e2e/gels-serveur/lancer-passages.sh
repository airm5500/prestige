#!/bin/bash
# PASSAGES DE L'ESSAI DES GELS DU POSTE SERVEUR (16/12).
#
# Usage :
#   bash lancer-passages.sh <dossier> <nom>=<war> ...   (chaque passage pris par D:/projet/p3/avec-verrou.sh <domaine>)
# Chaque argument <nom>=<war> est un passage, dans l'ordre donne (alterner les versions : A B A B A B).
# Pour chaque passage :
#  1. si le WAR change : undeploy, arret du domaine, politique JACC retiree, demarrage (JDK 17), deploy, redemarrage
#     (bibliotheque native du port serie tenue par l'ancien chargeur sinon), attente de la fin du prechauffage du Pilotage ;
#  2. attente qu'aucune campagne ne tourne (verrou global et verrou de domain7 absents) : un passage mesure fausse les
#     mesures de temps des autres, et l'inverse ;
#  3. releve systeme (releve-systeme.ps1) pendant tout le passage, essai-gels-serveur-1612.js, fin du releve ;
#  4. passage reussi (essai sans erreur, au moins un PASS, aucun FAIL) : marque pN-nom.fini ; sinon il est dit
#     incomplet, son json est mis de cote (incomplet-pN-nom-heure.json, hors analyse) et il sera rejoue.
# Variables : DOMAINE (domain10), PORT_ADMIN (17048), PORT_HTTP (17090), TEMOIN_MIN, COMPTABLE_MIN.
# Pour le test du lanceur (test-lanceur.sh) : AVEC_VERROU, ESSAI_JS, RELEVE=0, ATTENTE_CAMPAGNE=0.
set -u
DOSSIER="$1"; shift
DOMAINE="${DOMAINE:-domain10}"; PORT_ADMIN="${PORT_ADMIN:-17048}"; PORT_HTTP="${PORT_HTTP:-17090}"
ICI="$(cd "$(dirname "$0")" && pwd)"
AVEC_VERROU="${AVEC_VERROU:-/d/projet/p3/avec-verrou.sh}"; ESSAI_JS="${ESSAI_JS:-gels-serveur/essai-gels-serveur-1612.js}"
RELEVE="${RELEVE:-1}"; ATTENTE_CAMPAGNE="${ATTENTE_CAMPAGNE:-1}"
AUTRES_VERROUS="${AUTRES_VERROUS:-domain7}"   # domaines dont le verrou fait attendre (meme base : ajouter leur nom)
export AS_JAVA="C:/Program Files/Eclipse Adoptium/jdk-17.0.20.101-hotspot"; export JAVA_HOME="$AS_JAVA"
ASADMIN="/d/payara5/payara5/bin/asadmin"; A="$ASADMIN --port $PORT_ADMIN"
RACINE_DOM="/d/payara5/payara5/glassfish/domains/$DOMAINE"
mkdir -p "$DOSSIER"
dit() { echo "$(date '+%d/%m %H:%M:%S') $*" | tee -a "$DOSSIER/journal.txt"; }

deployer() {
  local war="$1"
  dit "deploiement de $war sur $DOMAINE"
  $A undeploy prestige >/dev/null 2>&1
  $ASADMIN stop-domain "$DOMAINE" 2>&1 | tail -1
  rm -rf "$RACINE_DOM/generated/policy/prestige"
  $ASADMIN start-domain "$DOMAINE" 2>&1 | tail -1
  $A deploy --name prestige --contextroot prestige "$war" 2>&1 | tail -2
  local avant; avant=$(grep -ac "calculees d" "$RACINE_DOM/logs/server.log" 2>/dev/null); avant=${avant:-0}
  $ASADMIN restart-domain "$DOMAINE" 2>&1 | tail -1
  local c=000
  for i in $(seq 1 40); do c=$(curl -s -o /dev/null -w "%{http_code}" -m 60 "http://localhost:$PORT_HTTP/prestige/"); [ "$c" = 200 ] && break; sleep 15; done
  dit "serveur : http $c"
  [ "$c" = 200 ] || return 1
  # fin du prechauffage du Pilotage (requetes lourdes au demarrage) : nouvelle ligne « calculees d'avance », 10 min au plus
  for i in $(seq 1 60); do
    local apres; apres=$(grep -ac "calculees d" "$RACINE_DOM/logs/server.log" 2>/dev/null); [ "${apres:-0}" -gt "$avant" ] && break
    sleep 10
  done
  dit "prechauffage : $(grep -a 'calculees d' "$RACINE_DOM/logs/server.log" | tail -1 | cut -c1-200)"
  sleep 60
}

# json d'un passage non fini : mis de cote, hors analyse (le nom ne commence plus par pN-)
mettre_de_cote() {
  local b="$DOSSIER/p$1-$2"; [ -f "$b.json" ] && mv "$b.json" "$DOSSIER/incomplet-p$1-$2-$(date +%H%M%S).json"
  return 0
}

attendre_calme() {
  local dit_une_fois=0
  [ "$ATTENTE_CAMPAGNE" = 1 ] || return 0
  # verrou global, et verrous des domaines a attendre : domain7 (campagnes) et ceux qui partagent la base de l'essai
  occupe() { [ -d /d/projet/p3/verrou-tests-ecran ] && return 0; local d; for d in $AUTRES_VERROUS; do [ -d "/d/projet/p3/verrou-tests-ecran-$d" ] && return 0; done; return 1; }
  while occupe; do
    [ $dit_une_fois = 0 ] && dit "campagne ou test en cours ($(cat /d/projet/p3/verrou-tests-ecran*/qui 2>/dev/null | tr '\n' ' ' | cut -c1-200)), attente"
    dit_une_fois=1; sleep 60
  done
}

if [ "${1:-}" = "un" ]; then
  # un passage, sous le verrou du domaine pose par avec-verrou.sh : <n> <nom> <war>
  n="$2"; nom="$3"; war="$4"
  if [ "$(cat "$DOSSIER/war-deploye.txt" 2>/dev/null)" != "$war" ]; then
    rm -f "$DOSSIER/war-deploye.txt"
    deployer "$war" || { dit "deploiement en echec"; exit 1; }
    echo "$war" > "$DOSSIER/war-deploye.txt"
  fi
  base="$DOSSIER/p$n-$nom"
  arret="$base.arret"; rm -f "$arret"
  if [ -n "${POSTE_CALME:-}" ]; then
    # mesure seule : attendre que le poste soit calme (processeur de la machine sous POSTE_CALME % des fils,
    # 3 releves de suite a 20 s), au plus 90 min ; sinon le passage part et le journal le dit
    calmes=0; essais=0
    while [ $calmes -lt 3 ] && [ $essais -lt 270 ]; do
      m=$(powershell -NoProfile -Command "(Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter \"Name='_Total'\").PercentProcessorTime" | tr -d '\r ')
      if [ "${m:-100}" -lt "$POSTE_CALME" ]; then calmes=$((calmes + 1)); else calmes=0; fi
      [ $essais = 0 ] && dit "poste : machine a ${m} %, attente du calme (< $POSTE_CALME %)"
      essais=$((essais + 1)); sleep 20
    done
    if [ $calmes -ge 3 ]; then dit "poste calme (${m} %)"; else dit "poste jamais calme en 90 min (${m} %), passage lance quand meme"; fi
  fi
  rel=""
  if [ "$RELEVE" = 1 ]; then
    powershell -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "$ICI/releve-systeme.ps1")" -Sortie "$(cygpath -w "$base-systeme.csv")" -Arret "$(cygpath -w "$arret")" -Pas 2 &
    rel=$!
  fi
  pidjava=$(netstat -ano | grep LISTENING | grep ":$PORT_HTTP " | head -1 | awk '{print $NF}')
  echo "$pidjava" > "$base-pid-java.txt"
  dit "passage $n ($nom) : debut ; java du domaine pid $pidjava"
  ( cd "$ICI/.." && BASE="http://localhost:$PORT_HTTP/prestige" E2E_DOMAINE="$DOMAINE" VERSION="$nom" SORTIE="$(cygpath -w "$base.json")" \
      node "$ESSAI_JS" ) > "$base.log" 2>&1
  code=$?
  touch "$arret"; [ -n "$rel" ] && wait $rel; rm -f "$arret"
  np=$(grep -c '^PASS' "$base.log"); nf=$(grep -c '^FAIL' "$base.log")
  if [ "$code" = 0 ] && [ "$np" -gt 0 ] && [ "$nf" = 0 ]; then
    touch "$base.fini"
    dit "passage $n ($nom) : fin ; $np PASS, 0 FAIL"
    exit 0
  fi
  mettre_de_cote "$n" "$nom"
  dit "passage $n ($nom) : incomplet (code $code ; $np PASS, $nf FAIL), a rejouer"
  exit 1
fi

# serie : chaque passage sous son propre verrou ; l'attente d'une campagne se fait hors verrou (sinon une mesure de
# temps qui a pris le verrou global attendrait ce verrou de domaine, et ce script le verrou global)
n=0; incomplets=0
for passage in "$@"; do
  n=$((n + 1)); nom="${passage%%=*}"; war="${passage#*=}"
  [ -f "$DOSSIER/p$n-$nom.fini" ] && { dit "passage $n ($nom) deja fait, saute"; continue; }
  [ -f "$DOSSIER/p$n-$nom.json" ] && { mettre_de_cote "$n" "$nom"; dit "passage $n ($nom) commence mais pas fini : rejoue"; }
  attendre_calme
  "$AVEC_VERROU" "$DOMAINE" "gels-serveur-sanwi, passage $n ($nom)" bash "$0" "$DOSSIER" un "$n" "$nom" "$war" \
    || incomplets=$((incomplets + 1))
done
# un passage incomplet laisse la serie inachevee : relancer la meme commande le rejoue (retour de Codex du 17/12)
if [ "$incomplets" -gt 0 ]; then
  dit "serie inachevee : $incomplets passage(s) incomplet(s), relancer la meme commande pour les rejouer"
  exit 1
fi
dit "tous les passages faits"
