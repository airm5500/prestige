#!/bin/bash
# TEST DU LANCEUR DES PASSAGES (sans Payara, sans navigateur, sans verrou reel) :
#  - un passage dont le json existe mais qui n'est pas fini (interruption) est rejoue ;
#  - un passage en echec (FAIL ou essai qui plante) n'est pas compte comme fait, et le dit ;
#  - un passage reussi est marque fini et n'est pas rejoue.
# Usage : bash gels-serveur/test-lanceur.sh [lanceur]   (par defaut gels-serveur/lancer-passages.sh)
ICI="$(cd "$(dirname "$0")" && pwd)"
LANCEUR="${1:-$ICI/lancer-passages.sh}"
T="$(mktemp -d)" || { echo "dossier temporaire impossible"; exit 1; }; [ -d "$T" ] || exit 1; trap 'rm -rf "$T"' EXIT
echcs=0
verifier() { if [ "$2" = 0 ]; then echo "PASS  $1"; else echo "FAIL  $1${3:+  [$3]}"; echcs=$((echcs + 1)); fi; }

cat > "$T/faux-verrou.sh" <<'X'
#!/bin/bash
shift 2; "$@"
X
cat > "$T/faux-essai.js" <<'X'
const fs = require('fs');
fs.writeFileSync(process.env.SORTIE, JSON.stringify({ version: process.env.VERSION, ventes: 1 }));
fs.appendFileSync(process.env.TRACE, process.env.VERSION + '\n');
if (process.env.FAUX_RESULTAT === 'plante') { process.exit(3); }
console.log('PASS  precondition');
console.log((process.env.FAUX_RESULTAT === 'fail' ? 'FAIL' : 'PASS') + '  ventes');
X
export AVEC_VERROU="$T/faux-verrou.sh" ESSAI_JS="$(cygpath -w "$T/faux-essai.js")" RELEVE=0 ATTENTE_CAMPAGNE=0 TRACE="$(cygpath -w "$T/trace.txt")"
ANALYSE="${ANALYSE:-$ICI/analyse-gels-serveur.js}"
lancer() { local d="$1"; shift; echo "war-a" > "$d/war-deploye.txt"; bash "$LANCEUR" "$d" "$@" > "$d/sortie.txt" 2>&1; }

# 1. json partiel laisse par une interruption : le passage doit etre rejoue
d="$T/s1"; mkdir -p "$d"; echo '{"version":"a","ventes":0}' > "$d/p1-a.json"; : > "$T/trace.txt"
FAUX_RESULTAT=pass lancer "$d" a=war-a
verifier "json partiel d'un passage interrompu : passage rejoue" "$(grep -qx a "$T/trace.txt"; echo $?)" "$(tail -2 "$d/journal.txt" | tr '\n' ' ')"

# 2. passage en echec (FAIL) : non compte comme fait, journal explicite, rejoue au lancement suivant
d="$T/s2"; mkdir -p "$d"; : > "$T/trace.txt"
FAUX_RESULTAT=fail lancer "$d" a=war-a
verifier "passage avec FAIL : signale incomplet dans le journal" "$(grep -q 'incomplet' "$d/journal.txt"; echo $?)" "$(tail -2 "$d/journal.txt" | tr '\n' ' ')"
FAUX_RESULTAT=pass lancer "$d" a=war-a
verifier "passage avec FAIL : rejoue au lancement suivant" "$([ "$(grep -c . "$T/trace.txt")" = 2 ]; echo $?)" "$(grep -c . "$T/trace.txt") execution(s)"

# 3. essai qui plante (code 3, sans ligne PASS/FAIL) : incomplet
d="$T/s3"; mkdir -p "$d"; : > "$T/trace.txt"
FAUX_RESULTAT=plante lancer "$d" a=war-a
verifier "essai qui plante : signale incomplet" "$(grep -q 'incomplet' "$d/journal.txt"; echo $?)" "$(tail -1 "$d/journal.txt")"

# 3 bis. serie dont un passage est reste incomplet : ni « tous les passages faits », ni code de succes
FAUX_RESULTAT=plante lancer "$d" a=war-a; code=$?
verifier "serie avec un passage incomplet : pas annoncee finie" "$(! grep -q 'tous les passages faits' "$d/journal.txt"; echo $?)" "$(tail -1 "$d/journal.txt")"
verifier "serie avec un passage incomplet : code d'erreur" "$([ "$code" != 0 ]; echo $?)" "code $code"

# 4. passage reussi : marque fini, saute au lancement suivant
d="$T/s4"; mkdir -p "$d"; : > "$T/trace.txt"
FAUX_RESULTAT=pass lancer "$d" a=war-a
FAUX_RESULTAT=pass lancer "$d" a=war-a
verifier "passage reussi : fait une seule fois" "$([ "$(grep -c . "$T/trace.txt")" = 1 ]; echo $?)" "$(grep -c . "$T/trace.txt") execution(s)"

# 5. analyse : un passage sans .fini (coupe net, json tronque) n'est pas compte quand la serie a des passages finis
d="$T/s5"; mkdir -p "$d"
echo '{"version":"a","phases":{"temoin":[0,300000]},"ops":[],"gaps":[],"frappes":[],"images":[],"anomalies":[],"pids":{},"comptable":[]}' > "$d/p1-a.json"
: > "$d/p1-a.fini"; printf '{"version":"b","phases":{"tem' > "$d/p2-b.json"
node "$ANALYSE" "$(cygpath -w "$d")" > "$d/analyse.md" 2>&1; code=$?
verifier "analyse : passage non fini ecarte" "$([ "$code" = 0 ] && grep -q '^| p1-a ' "$d/analyse.md" && ! grep -q '^| p2-b ' "$d/analyse.md"; echo $?)" "code $code ; $(grep -m1 -i 'error\|ecarte' "$d/analyse.md")"

echo; [ $echcs = 0 ] && echo OK || echo "$echcs echec(s)"
exit $echcs
