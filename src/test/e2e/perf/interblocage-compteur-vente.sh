#!/usr/bin/env bash
# INTERBLOCAGE DU COMPTEUR DES NUMEROS DE VENTE (essai de pic du 13/12, domain2 / leana : 10 comptes creent des ventes
# pendant que les ventes du tour precedent sont cloturees ; 75 clotures refusees sur 150, erreur 1213 dans
# SalesServiceImpl.lireCompteur <- buildRef <- updateVenteClotureComptant).
#
# Cycle releve par MariaDB (SHOW ENGINE INNODB STATUS, 13/12 22:34:33) :
#   T1 (creation, add/vno)  : tient la ligne du compteur du jour (buildRefTmp, FOR UPDATE), puis insere la ligne de vente
#                             (t_preenregistrement_detail) : la cle etrangere attend un verrou partage sur la fiche ;
#   T2 (cloture)            : tient la fiche en exclusif (MvtProduitServiceImpl.verrouillerArticles), puis attend le
#                             compteur (buildRef, FOR UPDATE).
# AVANT : ordre du code jusqu'au 13/12 (compteur puis fiche a la creation). APRES : la creation prend d'abord la fiche
# en verrou partage (SalesServiceImpl.verrouillerProduitAvantNumero), puis le compteur : fiche puis compteur, comme la
# cloture. Les deux transactions sont rejouees a l'identique, plusieurs fois, sur une base jetable creee puis supprimee.
#
# Code de sortie 1 si APRES s'interbloque ou perd une operation, si AVANT ne s'interbloque plus (essai inoperant), ou si
# les numeros donnes ne sont pas uniques et consecutifs (temporaires a la creation, definitifs a la cloture).
#
# A lancer sur une instance MariaDB d'essai, jamais sur la base d'une officine. Exemple (poste local) :
#   MARIADB="mariadb --defaults-extra-file=$HOME/.prestige-e2e.cnf" bash src/test/e2e/perf/interblocage-compteur-vente.sh
set -u
MARIADB=${MARIADB:?"client et options de l'instance d'essai, ex. MARIADB=\"mariadb -h127.0.0.1 -P3319 -uroot\""}
DB=essai_interblocage_compteur_vente
PAUSE=${PAUSE:-1}
TOURS=${TOURS:-3}
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"; $MARIADB -e "DROP DATABASE IF EXISTS $DB" >/dev/null 2>&1' EXIT

sql() { $MARIADB -N -B "$DB" -e "$1"; }

# colonnes et cles utiles des tables de Prestige (cle unique du compteur, cles etrangeres de la ligne de vente)
preparer() {
  $MARIADB -e "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb3" || exit 2
  sql "CREATE TABLE reference (pk BIGINT AUTO_INCREMENT PRIMARY KEY, id VARCHAR(14) NOT NULL, devis BIT(1) NOT NULL,
         emplacement_id VARCHAR(50) NOT NULL, last_int_value INT NOT NULL DEFAULT 0, last_int_tmp_value INT NOT NULL DEFAULT 0,
         UNIQUE KEY uk (id, emplacement_id, devis)) ENGINE=InnoDB;
       CREATE TABLE t_famille (lg_FAMILLE_ID VARCHAR(40) NOT NULL PRIMARY KEY, int_NUMBER INT) ENGINE=InnoDB;
       CREATE TABLE t_preenregistrement (lg_PREENREGISTREMENT_ID VARCHAR(40) NOT NULL PRIMARY KEY, str_REF VARCHAR(20),
         str_STATUT VARCHAR(20)) ENGINE=InnoDB;
       CREATE TABLE t_preenregistrement_detail (id VARCHAR(40) NOT NULL PRIMARY KEY, lg_PREENREGISTREMENT_ID VARCHAR(40),
         lg_FAMILLE_ID VARCHAR(40),
         CONSTRAINT fk_vente FOREIGN KEY (lg_PREENREGISTREMENT_ID) REFERENCES t_preenregistrement (lg_PREENREGISTREMENT_ID),
         CONSTRAINT fk_famille FOREIGN KEY (lg_FAMILLE_ID) REFERENCES t_famille (lg_FAMILLE_ID)) ENGINE=InnoDB;
       INSERT INTO reference (id, devis, emplacement_id) VALUES ('20261213', 0, '1');
       INSERT INTO t_famille VALUES ('F1', 100), ('F2', 100);
       INSERT INTO t_preenregistrement VALUES ('V0', 'V0', 'is_Process');
       INSERT INTO t_preenregistrement_detail VALUES ('D0', 'V0', 'F1');" || exit 2
}

COMPTEUR="SELECT last_int_value, last_int_tmp_value FROM reference WHERE id = '20261213' AND emplacement_id = '1' AND devis = 0 FOR UPDATE"

# $1 AVANT | APRES, $2 numero du tour : T1 creation de la vente C$2, T2 cloture de la vente V0 (sur le premier tour) ou
# d'une vente du tour precedent ; renvoie « erreurs interblocages »
rejouer() {
  local v=C$2 avantNumero=""
  [ "$1" = APRES ] && avantNumero="SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = 'F1' LOCK IN SHARE MODE;"
  local t1="SET innodb_lock_wait_timeout = 20; START TRANSACTION; $avantNumero $COMPTEUR;
    UPDATE reference SET last_int_tmp_value = last_int_tmp_value + 1 WHERE id = '20261213' AND emplacement_id = '1' AND devis = 0;
    INSERT INTO t_preenregistrement SELECT '$v', CONCAT('T', last_int_tmp_value), 'is_Process' FROM reference WHERE id = '20261213';
    DO SLEEP($PAUSE * 2);
    INSERT INTO t_preenregistrement_detail VALUES (UUID(), '$v', 'F1'); COMMIT;"
  local t2="SET innodb_lock_wait_timeout = 20; DO SLEEP($PAUSE); START TRANSACTION;
    SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = 'V0' FOR UPDATE;
    SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID = 'F1' FOR UPDATE;
    UPDATE t_famille SET int_NUMBER = int_NUMBER - 1 WHERE lg_FAMILLE_ID = 'F1';
    DO SLEEP($PAUSE * 2); $COMPTEUR;
    UPDATE reference SET last_int_value = last_int_value + 1 WHERE id = '20261213' AND emplacement_id = '1' AND devis = 0;
    INSERT INTO t_preenregistrement SELECT 'K$2', CONCAT('N', last_int_value), 'is_Closed' FROM reference WHERE id = '20261213';
    COMMIT;"
  sql "$t1" >"$TMP/t1" 2>&1 & local p1=$!
  sql "$t2" >"$TMP/t2" 2>&1 & local p2=$!
  wait $p1 $p2
  local n nInter
  n=$(cat "$TMP/t1" "$TMP/t2" | grep -c ERROR)
  nInter=$(cat "$TMP/t1" "$TMP/t2" | grep -c "ERROR 1213")
  cat "$TMP/t1" "$TMP/t2" | grep ERROR | sed "s/^/   /" >&2
  echo "$n $nInter"
}

echec=0
for v in AVANT APRES; do
  preparer
  totalErr=0; totalInter=0
  for t in $(seq 1 "$TOURS"); do
    read -r n nInter <<<"$(rejouer "$v" "$t")"
    totalErr=$((totalErr + n)); totalInter=$((totalInter + nInter))
  done
  creees=$(sql "SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE 'C%'")
  lignes=$(sql "SELECT COUNT(*) FROM t_preenregistrement_detail d JOIN t_preenregistrement p USING (lg_PREENREGISTREMENT_ID) WHERE p.lg_PREENREGISTREMENT_ID LIKE 'C%'")
  cloturees=$(sql "SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE 'K%'")
  tmp=$(sql "SELECT COALESCE(GROUP_CONCAT(str_REF ORDER BY CAST(SUBSTRING(str_REF, 2) AS UNSIGNED)), '') FROM t_preenregistrement WHERE str_REF LIKE BINARY 'T%'")
  def=$(sql "SELECT COALESCE(GROUP_CONCAT(str_REF ORDER BY CAST(SUBSTRING(str_REF, 2) AS UNSIGNED)), '') FROM t_preenregistrement WHERE str_REF LIKE BINARY 'N%'")
  compteur=$(sql "SELECT CONCAT(last_int_tmp_value, '/', last_int_value) FROM reference")
  stock=$(sql "SELECT int_NUMBER FROM t_famille WHERE lg_FAMILLE_ID = 'F1'")
  echo "creation x cloture (compteur), $v : $TOURS tours, $totalErr erreur(s) dont $totalInter interblocage(s) ; creees $creees (lignes $lignes), cloturees $cloturees, numeros temporaires [$tmp], definitifs [$def], compteur $compteur, stock F1 $stock"
  attTmp=$(seq -s, 1 "$creees" | sed 's/\([0-9]\+\)/T\1/g'); attDef=$(seq -s, 1 "$cloturees" | sed 's/\([0-9]\+\)/N\1/g')
  # regles : numeros uniques et sans trou (le compteur = le dernier numero donne) ; stock = 100 - clotures
  if [ "$tmp" != "$attTmp" ] || [ "$def" != "$attDef" ] || [ "$compteur" != "$creees/$cloturees" ] || [ "$stock" -ne $((100 - cloturees)) ]; then
    echo "   ! numeros ou stock hors de la regle ($v)"; echec=1
  fi
  if [ "$v" = AVANT ] && [ "$totalInter" -eq 0 ]; then echo "   ! AVANT ne s'interbloque pas : essai inoperant"; echec=1; fi
  if [ "$v" = APRES ] && { [ "$totalErr" -ne 0 ] || [ "$creees" -ne "$TOURS" ] || [ "$lignes" -ne "$TOURS" ] || [ "$cloturees" -ne "$TOURS" ]; }; then
    echo "   ! APRES : interblocage ou operation perdue"; echec=1
  fi
done
[ $echec -eq 0 ] && echo OK || echo ECHEC
exit $echec
