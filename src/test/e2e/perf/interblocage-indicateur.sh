#!/usr/bin/env bash
# INTERBLOCAGES DE L'ETAT DE COMMANDE DE LA FICHE (essai de charge a 15 postes du validateur, 10/12 : 91 interblocages
# en 19 minutes, journal MariaDB avec innodb_print_all_deadlocks).
#
# A chaque ligne ajoutee a une commande (t_order_detail) ou a une suggestion (t_suggestion_order_details), le
# declencheur d'insertion appelait proc_indicateur_sugges, dont les IF EXISTS (SELECT ...) sont, dans un declencheur,
# des lectures verrouillantes : verrous partages sur les lignes lues et sur l'intervalle qui les suit, jusqu'a la fin
# de la transaction. Puis la procedure ecrit la fiche du produit (t_famille).
#
# Ce script rejoue, a l'identique, deux transactions entrelacees sur une base jetable qu'il cree et supprime :
#   1. suggestion lourde x ajout d'un article en commande (cycle releve 3 fois le 10/12) :
#      T1 (suggestion) : ligne du produit F1 ... pause ... ligne du produit F3 ;
#      T2 (commande)   : pause ... ligne de commande du produit F3 (F1 < F3 < F5, F5 a deja une ligne de commande) ;
#   2. cloture d'une vente x suggestion lourde (cycle releve le 10/12, la vente est refusee) :
#      T1 (vente) : verrou de F1 ... pause ... verrou de F3 (MvtProduitServiceImpl.verrouillerArticles, ordre des
#      identifiants) ; T2 (suggestion) : lignes de F3 puis F1 (ordre d'une table de hachage, AVANT) ou F1 puis F3
#      (ordre des identifiants, APRES : SuggestionImpl.ordreEcriture) ;
#   3. recalcul complet d'un produit A x ajout en commande d'un AUTRE produit B (essai a deux connexions de la session
#      principale, 10/12) : T1 passe une ligne de commande de A a « passed » (declencheur de modification :
#      proc_indicateur_sugges) et garde sa transaction ouverte ; T2 ajoute B en commande avec un delai d'attente de
#      verrou de 1 s. Base remplie (2 000 produits, 30 000 lignes recues) pour que MariaDB lise, comme sur capitale,
#      t_order_detail par l'index de statut. AVANT (V8.4.2) et V8.4.8 sans FORCE INDEX : T2 attend (1205) ; APRES : non.
#   4 et 5. en-tete ferme pendant l'ajout d'une ligne (relecture Codex du 10/12, point 2) : T1 ouvre sa transaction et
#      lit (instantane), T2 marque la commande recue (4) ou ferme la suggestion (5) et valide, puis T1 ajoute une ligne
#      du produit F2 a cet en-tete. L'etat de F2 doit rester celui de la regle (0/0) : une lecture de l'en-tete dans
#      l'instantane de T1 le verrait encore ouvert.
#   6. cycle a trois releve a l'essai de charge du 10/12 05:07 (11 interblocages sur 12, V8.4.8 deja en place) :
#      T3 (suggestion lourde) ecrit F1 (le declencheur passe la fiche a 1/1 : verrou exclusif) puis, plus tard, F3 ;
#      T2 (caisse, ligne de vente) tient le compteur de references puis insere une ligne de F1 (cle etrangere :
#      attend T3) ; T1 (caisse, cloture) verrouille F3 puis attend le compteur (T2). T3 attend F3 (T1) : cycle.
#      UNE_TRANSACTION : la suggestion ecrit tout dans une seule transaction (code d'avant) ; PAR_PRODUIT : une
#      transaction par produit (SuggestionImpl + EcritureSuggestionLots), elle ne tient jamais deux fiches.
# AVANT : procedure et declencheurs de V8.4.2 ; APRES : V8.4.8 par-dessus. Code de sortie 1 si APRES s'interbloque, ou
# si AVANT ne s'interbloque plus (essai inoperant), ou si l'etat des fiches apres les deux transactions n'est pas celui
# de la regle complete (proc_indicateur_sugges rejouee a la fin).
#
# A lancer sur une instance MariaDB d'essai, jamais sur la base d'une officine : la base essai_interblocage_indicateur
# y est creee puis supprimee. Exemple (poste local) :
#   MARIADB="mariadb --defaults-extra-file=$HOME/.prestige-e2e.cnf" bash src/test/e2e/perf/interblocage-indicateur.sh
set -u
MARIADB=${MARIADB:?"client et options de l'instance d'essai, ex. MARIADB=\"mariadb -h127.0.0.1 -P3319 -uroot\""}
DB=essai_interblocage_indicateur
PAUSE=${PAUSE:-1}
MIG="$(cd "$(dirname "$0")/../../../main/resources/db/migration" && pwd)"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"; $MARIADB -e "DROP DATABASE IF EXISTS $DB" >/dev/null 2>&1' EXIT

sql() { $MARIADB -N -B "$DB" -e "$1"; }

# colonnes et index utiles des tables de Prestige (cles, index de lg_FAMILLE_ID et de str_STATUT, cles etrangeres)
preparer() {
  $MARIADB -e "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb3" || exit 2
  sql "CREATE TABLE t_famille (lg_FAMILLE_ID VARCHAR(40) NOT NULL PRIMARY KEY, int_ORERSTATUS INT NULL,
         b_CODEINDICATEUR INT NULL) ENGINE=InnoDB;
       CREATE TABLE t_order (lg_ORDER_ID VARCHAR(40) NOT NULL PRIMARY KEY, str_STATUT VARCHAR(20), recu TINYINT NULL)
         ENGINE=InnoDB;
       CREATE TABLE t_order_detail (lg_ORDERDETAIL_ID VARCHAR(40) NOT NULL PRIMARY KEY, lg_ORDER_ID VARCHAR(40),
         lg_FAMILLE_ID VARCHAR(40), str_STATUT VARCHAR(20), KEY lg_FAMILLE_ID (lg_FAMILLE_ID),
         KEY lg_ORDER_ID (lg_ORDER_ID), KEY t_order_detailIdex (str_STATUT),
         CONSTRAINT t_order_detail_fk FOREIGN KEY (lg_FAMILLE_ID) REFERENCES t_famille (lg_FAMILLE_ID),
         CONSTRAINT t_order_detail_fk1 FOREIGN KEY (lg_ORDER_ID) REFERENCES t_order (lg_ORDER_ID)) ENGINE=InnoDB;
       CREATE TABLE t_suggestion_order (lg_SUGGESTION_ORDER_ID VARCHAR(40) NOT NULL PRIMARY KEY, str_STATUT VARCHAR(20))
         ENGINE=InnoDB;
       CREATE TABLE t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID VARCHAR(40) NOT NULL PRIMARY KEY,
         lg_SUGGESTION_ORDER_ID VARCHAR(40), lg_FAMILLE_ID VARCHAR(40), str_STATUT VARCHAR(20),
         KEY lg_FAMILLE_ID (lg_FAMILLE_ID), KEY lg_SUGGESTION_ORDER_ID (lg_SUGGESTION_ORDER_ID),
         KEY t_suggestion_order_detailsIdex (str_STATUT),
         CONSTRAINT t_suggestion_order_details_fk2 FOREIGN KEY (lg_SUGGESTION_ORDER_ID)
           REFERENCES t_suggestion_order (lg_SUGGESTION_ORDER_ID),
         CONSTRAINT t_suggestion_order_details_fk3 FOREIGN KEY (lg_FAMILLE_ID) REFERENCES t_famille (lg_FAMILLE_ID))
         ENGINE=InnoDB;
       INSERT INTO t_famille VALUES ('F1', 0, 0), ('F2', 0, 0), ('F3', 0, 0), ('F4', 0, 0), ('F5', 0, 0);
       INSERT INTO t_order VALUES ('C_OUVERTE', 'is_Process', 0), ('C_RECUE', 'is_Closed', 1);
       INSERT INTO t_order_detail VALUES ('od-f1', 'C_RECUE', 'F1', 'is_Closed'), ('od-f5', 'C_OUVERTE', 'F5', 'is_Process');
       INSERT INTO t_suggestion_order VALUES ('S_LOURDE', 'is_Process');" || exit 2
  if [ "${2:-}" = REMPLIE ]; then
    sql "SET max_recursive_iterations = 100000;
         INSERT INTO t_famille SELECT CONCAT('P', LPAD(n, 4, '0')), 0, 0 FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL
           SELECT n + 1 FROM s WHERE n < 2000) SELECT n FROM s) x;
         INSERT INTO t_order_detail SELECT CONCAT('od-r', n), 'C_RECUE', CONCAT('P', LPAD(1 + MOD(n * 7, 2000), 4, '0')),
           'is_Closed' FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 30000)
           SELECT n FROM s) x;
         INSERT INTO t_order_detail VALUES ('od-pa', 'C_OUVERTE', 'P0500', 'is_Process'),
           ('od-p2', 'C_OUVERTE', 'P0900', 'is_Process'), ('od-p3', 'C_OUVERTE', 'P1900', 'passed');
         ANALYZE TABLE t_order_detail, t_famille, t_order;" >/dev/null || exit 2
  fi
  $MARIADB "$DB" < "$MIG/V8.4.2__etat_commande_fiche.sql" || exit 2
  case "$1" in
    APRES) $MARIADB "$DB" < "$MIG/V8.4.8__indicateur_ajout_sans_verrou_intervalle.sql" || exit 2 ;;
    SANS_FORCE) sed 's/ FORCE INDEX (lg_FAMILLE_ID)//' "$MIG/V8.4.8__indicateur_ajout_sans_verrou_intervalle.sql"                   | $MARIADB "$DB" || exit 2 ;;
  esac
}

ligneSugg() { echo "INSERT INTO t_suggestion_order_details VALUES (UUID(), 'S_LOURDE', '$1', 'is_Process');"; }
ligneCmd() { echo "INSERT INTO t_order_detail VALUES (UUID(), 'C_OUVERTE', '$1', 'is_Process');"; }
verrou() { echo "SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = '$1' FOR UPDATE;"; }

# $1 ordres de T1 (PAUSE_ICI = pause de 2 PAUSE), $2 ordres de T2 (precedes d'une pause de PAUSE)
rejouer() {
  local t1="SET innodb_lock_wait_timeout = 10; START TRANSACTION; ${1//PAUSE_ICI/DO SLEEP($((PAUSE * 2)));} COMMIT;"
  local t2="SET innodb_lock_wait_timeout = 10; DO SLEEP($PAUSE); START TRANSACTION; ${2//PAUSE_ICI/DO SLEEP($((PAUSE * 2)));} COMMIT;"
  sql "$t1" >"$TMP/t1" 2>&1 & local p1=$!
  sql "$t2" >"$TMP/t2" 2>&1 & local p2=$!
  wait $p1 $p2
  cat "$TMP/t1" "$TMP/t2" | grep -c 'ERROR'
}

# etat des fiches different de la regle complete (proc_indicateur_sugges rejouee apres coup)
ecartsRegle() {
  sql "CREATE TABLE avant_regle AS SELECT lg_FAMILLE_ID, int_ORERSTATUS, b_CODEINDICATEUR FROM t_famille;" >/dev/null
  $MARIADB "$DB" -e "DELIMITER @@
    CREATE PROCEDURE tout_recalculer() BEGIN
      DECLARE fini INT DEFAULT 0; DECLARE f VARCHAR(40);
      DECLARE c CURSOR FOR SELECT lg_FAMILLE_ID FROM t_famille; DECLARE CONTINUE HANDLER FOR NOT FOUND SET fini = 1;
      OPEN c; b: LOOP FETCH c INTO f; IF fini = 1 THEN LEAVE b; END IF; CALL proc_indicateur_sugges(f); END LOOP; CLOSE c;
    END @@
    DELIMITER ;
    CALL tout_recalculer();" >/dev/null
  sql "SELECT COUNT(*) FROM t_famille f JOIN avant_regle a USING (lg_FAMILLE_ID)
       WHERE NOT (f.int_ORERSTATUS <=> a.int_ORERSTATUS AND f.b_CODEINDICATEUR <=> a.b_CODEINDICATEUR)"
}

echec=0
# $1 nom, $2 ordres de T1 AVANT, $3 ordres de T2 AVANT, $4 et $5 ordres APRES (vides : les memes)
essai() {
  local nom=$1
  for v in AVANT APRES; do
    local o1=$2 o2=$3
    if [ "$v" = APRES ] && [ -n "${4:-}" ]; then o1=$4; o2=$5; fi
    preparer "$v"
    local n; n=$(rejouer "$o1" "$o2")
    local e; e=$(ecartsRegle)
    echo "$nom, $v : $n interblocage(s), $e fiche(s) hors de la regle complete"
    if [ "$v" = AVANT ] && [ "$n" -eq 0 ]; then echo "   ! la version AVANT ne s'interbloque pas : essai inoperant"; echec=1; fi
    if [ "$v" = APRES ] && [ "$n" -ne 0 ]; then echo "   ! interblocage apres correction"; echec=1; fi
    if [ "$v" = APRES ] && [ "$e" -ne 0 ]; then echo "   ! etat des fiches faux apres correction"; echec=1; fi
  done
}

essai "suggestion lourde x ajout en commande" \
  "$(ligneSugg F1) PAUSE_ICI $(ligneSugg F3)" "$(ligneCmd F3)"
essai "cloture d'une vente x suggestion lourde" \
  "$(verrou F1) PAUSE_ICI $(verrou F3)" "$(ligneSugg F3) $(ligneSugg F1)" \
  "$(verrou F1) PAUSE_ICI $(verrou F3)" "$(ligneSugg F1) $(ligneSugg F3)"
# 3. T1 : recalcul complet de P0500, transaction gardee 3 s ; T2 (apres 1 s) : ajout de P1500, attente de verrou 1 s
attentes() {
  local t1="SET innodb_lock_wait_timeout = 10; START TRANSACTION;
    UPDATE t_order_detail SET str_STATUT = 'passed' WHERE lg_ORDERDETAIL_ID = 'od-pa'; DO SLEEP($((PAUSE * 3))); COMMIT;"
  local t2="SET innodb_lock_wait_timeout = 1; DO SLEEP($PAUSE); START TRANSACTION;
    INSERT INTO t_order_detail VALUES ('od-pb', 'C_OUVERTE', 'P1500', 'is_Process'); COMMIT;"
  sql "$t1" >"$TMP/t1" 2>&1 & local p1=$!
  sql "$t2" >"$TMP/t2" 2>&1 & local p2=$!
  wait $p1 $p2
  cat "$TMP/t1" "$TMP/t2" | grep -c 'ERROR'
}
for v in AVANT SANS_FORCE APRES; do
  preparer "$v" REMPLIE
  plan=$(sql "EXPLAIN SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID
    WHERE d.lg_FAMILLE_ID = 'P0500' AND d.str_STATUT = 'is_Process'" | head -1 | cut -f6)
  n=$(attentes)
  e=$(ecartsRegle)
  echo "recalcul de A x ajout en commande de B, $v : $n attente(s) depassee(s), $e fiche(s) hors de la regle complete (index choisi sans indication : $plan)"
  case "$v" in
    AVANT|SANS_FORCE) if [ "$n" -eq 0 ]; then echo "   ! la version $v ne bloque pas : essai inoperant"; echec=1; fi ;;
    APRES) if [ "$n" -ne 0 ]; then echo "   ! ajout de B bloque apres correction"; echec=1; fi
           if [ "$e" -ne 0 ]; then echo "   ! etat des fiches faux apres correction"; echec=1; fi ;;
  esac
done
# 4 et 5 : T1 lit (instantane), pause, ajoute une ligne de F2 ; T2 ferme l'en-tete pendant la pause
course() {
  local t1="START TRANSACTION; SELECT COUNT(*) FROM t_famille INTO @n; DO SLEEP($((PAUSE * 2))); $2 COMMIT;"
  local t2="DO SLEEP($PAUSE); START TRANSACTION; $1 COMMIT;"
  sql "$t1" >"$TMP/t1" 2>&1 & local p1=$!
  sql "$t2" >"$TMP/t2" 2>&1 & local p2=$!
  wait $p1 $p2
  cat "$TMP/t1" "$TMP/t2" | grep -c 'ERROR'
}
for c in "commande recue pendant l'ajout|UPDATE t_order SET recu = 1, str_STATUT = 'is_Closed' WHERE lg_ORDER_ID = 'C_OUVERTE';|INSERT INTO t_order_detail VALUES ('od-f2', 'C_OUVERTE', 'F2', 'passed');"          "suggestion fermee pendant l'ajout|UPDATE t_suggestion_order SET str_STATUT = 'commandee' WHERE lg_SUGGESTION_ORDER_ID = 'S_LOURDE';|INSERT INTO t_suggestion_order_details VALUES ('sd-f2', 'S_LOURDE', 'F2', 'is_Process');"; do
  IFS='|' read -r nom fermer ajouter <<<"$c"
  for v in AVANT APRES; do
    preparer "$v"
    err=$(course "$fermer" "$ajouter")
    lignes=$(sql "SELECT (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDERDETAIL_ID = 'od-f2') + (SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID = 'sd-f2')")
    etat=$(sql "SELECT CONCAT(int_ORERSTATUS, '/', b_CODEINDICATEUR) FROM t_famille WHERE lg_FAMILLE_ID = 'F2'")
    e=$(ecartsRegle)
    echo "$nom, $v : $err erreur(s), ligne ajoutee : $lignes, F2 stocke $etat, $e fiche(s) hors de la regle complete"
    if [ "$err" -ne 0 ] || [ "$lignes" -ne 1 ]; then echo "   ! deroulement incomplet"; echec=1; fi
    if [ "$e" -ne 0 ]; then echo "   ! etat des fiches faux"; echec=1; fi
  done
done
# 6 : T3 suggestion, T2 ligne de vente (compteur puis F1), T1 cloture (F3 puis compteur)
cycleCompteur() {
  sql "CREATE TABLE reference (pk VARCHAR(20) PRIMARY KEY, valeur INT) ENGINE=InnoDB; INSERT INTO reference VALUES ('R', 0);
       CREATE TABLE ligne_vente (id VARCHAR(40) PRIMARY KEY, lg_FAMILLE_ID VARCHAR(40),
         CONSTRAINT ligne_vente_fk FOREIGN KEY (lg_FAMILLE_ID) REFERENCES t_famille (lg_FAMILLE_ID)) ENGINE=InnoDB;" || exit 2
  local t3
  if [ "$1" = LOTS_SKIP_LOCKED ] || [ "$1" = LOTS_ATTENTE ]; then
    local saut="SKIP LOCKED"; [ "$1" = LOTS_ATTENTE ] && saut=""
    # lots de produits : fiches du lot prises en FOR UPDATE SKIP LOCKED (une fiche tenue par une caisse est sautee,
    # repassee ensuite avec l'attente normale) ; la suggestion n'attend jamais une fiche en en tenant d'autres
    t3="SET innodb_lock_wait_timeout = 20; DO SLEEP($PAUSE * 1.75); CREATE TEMPORARY TABLE pris (id VARCHAR(40));
        START TRANSACTION;
        INSERT INTO pris SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID IN ('F1', 'F3') ORDER BY lg_FAMILLE_ID FOR UPDATE $saut;
        INSERT INTO t_suggestion_order_details SELECT UUID(), 'S_LOURDE', id, 'is_Process' FROM pris ORDER BY id;
        SELECT CONCAT('LOT1 ', GROUP_CONCAT(id ORDER BY id)) FROM pris; DO SLEEP($PAUSE); COMMIT;
        START TRANSACTION; $(ligneSugg F3) COMMIT;"
  elif [ "$1" = UNE_TRANSACTION ]; then
    t3="SET innodb_lock_wait_timeout = 20; START TRANSACTION; $(ligneSugg F1) DO SLEEP($PAUSE * 3); $(ligneSugg F3) COMMIT;"
  else
    t3="SET innodb_lock_wait_timeout = 20; START TRANSACTION; $(ligneSugg F1) COMMIT; DO SLEEP($PAUSE * 3);
        START TRANSACTION; $(ligneSugg F3) COMMIT;"
  fi
  local t2="SET innodb_lock_wait_timeout = 20; DO SLEEP($PAUSE); START TRANSACTION;
    SELECT valeur FROM reference WHERE pk = 'R' FOR UPDATE; DO SLEEP($PAUSE); INSERT INTO ligne_vente VALUES (UUID(), 'F1'); COMMIT;"
  local t1="SET innodb_lock_wait_timeout = 20; DO SLEEP($PAUSE * 1.5); START TRANSACTION; $(verrou F3)
    SELECT valeur FROM reference WHERE pk = 'R' FOR UPDATE; COMMIT;"
  sql "$t3" >"$TMP/t3" 2>&1 & local p3=$!
  sql "$t2" >"$TMP/t2" 2>&1 & local p2=$!
  sql "$t1" >"$TMP/t1" 2>&1 & local p1=$!
  wait $p1 $p2 $p3
  # erreurs, dont interblocages (1213) : un depassement de delai (1205) ne vaut pas temoin (relecture Codex n° 2, point 8)
  echo "$(cat "$TMP/t1" "$TMP/t2" "$TMP/t3" | grep -c 'ERROR') $(cat "$TMP/t1" "$TMP/t2" "$TMP/t3" | grep -c 'ERROR 1213')"
}
for v in UNE_TRANSACTION LOTS_ATTENTE PAR_PRODUIT LOTS_SKIP_LOCKED; do
  preparer APRES
  read -r n nInter <<<"$(cycleCompteur "$v")"
  lignes=$(sql "SELECT (SELECT COUNT(*) FROM t_suggestion_order_details) + (SELECT COUNT(*) FROM ligne_vente)")
  e=$(ecartsRegle)
  echo "suggestion lourde x ligne de vente x cloture (compteur), $v : $n erreur(s) dont $nInter interblocage(s), $lignes ligne(s) ecrite(s) sur 3, $e fiche(s) hors de la regle complete"
  if { [ "$v" = UNE_TRANSACTION ] || [ "$v" = LOTS_ATTENTE ]; } && [ "$nInter" -eq 0 ]; then echo "   ! la suggestion en une transaction ne s'interbloque pas : essai inoperant"; echec=1; fi
  if [ "$v" = LOTS_SKIP_LOCKED ]; then
    lot1=$(grep -o 'LOT1 .*' "$TMP/t3")
    grep -h ERROR "$TMP/t1" "$TMP/t2" "$TMP/t3" | sed "s/^/   /"
    echo "   $lot1 (F3, tenue par la caisse T1, doit etre sautee au premier lot)"
    if [ "$lot1" != "LOT1 F1" ]; then echo "   ! le premier lot n'a pas saute la fiche tenue : essai inoperant"; echec=1; fi
  fi
  if [ "$v" != UNE_TRANSACTION ] && [ "$v" != LOTS_ATTENTE ] && { [ "$n" -ne 0 ] || [ "$lignes" -ne 3 ] || [ "$e" -ne 0 ]; }; then echo "   ! cycle ou donnees fausses ($v)"; echec=1; fi
done
# 7 : dernier recours (fiche sautee a tous les tours, ecrite seule avec l'attente normale) : pendant son attente, la
#     suggestion ne tient aucune autre fiche. T1 (caisse) tient F3 ; la suggestion ecrit le lot {F1, F3} en SKIP LOCKED
#     (F1 ecrite, F3 sautee), valide, puis attend F3 seule ; pendant cette attente, un autre poste prend F1 en NOWAIT.
preparer APRES
sql "DROP TABLE IF EXISTS sonde; CREATE TABLE sonde (n INT) ENGINE=InnoDB" || exit 2
t1="SET innodb_lock_wait_timeout = 20; START TRANSACTION; $(verrou F3) DO SLEEP($PAUSE * 4); COMMIT;"
t3="SET innodb_lock_wait_timeout = 20; DO SLEEP($PAUSE); CREATE TEMPORARY TABLE pris (id VARCHAR(40));
    START TRANSACTION;
    INSERT INTO pris SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID IN ('F1', 'F3') ORDER BY lg_FAMILLE_ID FOR UPDATE SKIP LOCKED;
    INSERT INTO t_suggestion_order_details SELECT UUID(), 'S_LOURDE', id, 'is_Process' FROM pris ORDER BY id;
    SELECT CONCAT('LOT ', GROUP_CONCAT(id)) FROM pris; COMMIT;
    START TRANSACTION; $(ligneSugg F3) COMMIT;"
# (comme EcritureSuggestionLots.ecrireLignesProduit : seules les lignes du produit saute, sans relire les autres fiches ;
#  une relecture verrouillante de {F1, F3} filtree garderait F1 en lecture repetable)
t4="DO SLEEP($PAUSE * 2.5); START TRANSACTION; SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = 'F1' FOR UPDATE NOWAIT;
    INSERT INTO sonde VALUES (1); COMMIT;"
sql "$t1" >"$TMP/t1" 2>&1 & p1=$!
sql "$t3" >"$TMP/t3" 2>&1 & p3=$!
sql "$t4" >"$TMP/t4" 2>&1 & p4=$!
sleep $((PAUSE * 3))
attente=$(sql "SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE trx_state = 'LOCK WAIT'")
wait $p1 $p3 $p4
erreurs=$(cat "$TMP/t1" "$TMP/t3" "$TMP/t4" | grep -c ERROR)
sondeOk=$(sql "SELECT COUNT(*) FROM sonde")
lignes=$(sql "SELECT COUNT(*) FROM t_suggestion_order_details")
lot=$(grep -o 'LOT .*' "$TMP/t3")
if [ "$lot" != "LOT F1" ]; then echo "   ! le lot n'a pas saute F3 ($lot) : essai inoperant"; echec=1; fi
echo "dernier recours (F3 tenue par une caisse) : $attente transaction(s) en attente pendant l'essai, F1 prise en NOWAIT par un autre poste : $sondeOk, $erreurs erreur(s), $lignes ligne(s) ecrite(s) sur 2"
cat "$TMP/t1" "$TMP/t3" "$TMP/t4" | grep ERROR | sed "s/^/   /"
if [ "$attente" -lt 1 ] || [ "$sondeOk" -ne 1 ] || [ "$erreurs" -ne 0 ] || [ "$lignes" -ne 2 ]; then
  echo "   ! le dernier recours tient une autre fiche pendant son attente, ou n'a pas attendu"; echec=1
fi
# meme essai, temoin : dernier recours qui garde F1 (meme transaction que le lot) -> F1 refusee en NOWAIT
preparer APRES
sql "DROP TABLE IF EXISTS sonde; CREATE TABLE sonde (n INT) ENGINE=InnoDB" || exit 2
t3t="SET innodb_lock_wait_timeout = 20; DO SLEEP($PAUSE); START TRANSACTION; $(ligneSugg F1) $(verrou F3) $(ligneSugg F3) COMMIT;"
sql "$t1" >"$TMP/t1" 2>&1 & p1=$!
sql "$t3t" >"$TMP/t3" 2>&1 & p3=$!
sql "$t4" >"$TMP/t4" 2>&1 & p4=$!
wait $p1 $p3 $p4
sondeT=$(sql "SELECT COUNT(*) FROM sonde")
echo "temoin (le recours garde F1) : F1 prise en NOWAIT : $sondeT (attendu 0)"
if [ "$sondeT" -ne 0 ]; then echo "   ! temoin inoperant : la sonde NOWAIT ne voit pas une fiche tenue"; echec=1; fi
[ $echec -eq 0 ] && echo OK || echo ECHEC
exit $echec
