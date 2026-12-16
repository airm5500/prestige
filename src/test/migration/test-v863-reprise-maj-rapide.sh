#!/usr/bin/env bash
# Plan du 14/12, point 2 : reprise de l'existant par V8.6.3 (regroupement des ajustements d'une MAJ rapide).
# Pose un historique d'essai marque ZZAUDIT-V863 (MAJ 990001 : trois ajustements d'une ligne, dont un origine d'une
# annulation generique ; un en-tete MAJ_RAPIDE deja vide ; une ancienne annulation reconnue par son libelle), joue le
# script deux fois, verifie le resultat apres chaque passage, puis retire le jeu d'essai.
# Usage : test-v863-reprise-maj-rapide.sh <base> [script]   (base de copie du poste uniquement)
set -u
BASE=${1:?base}; SCRIPT=${2:-$(dirname "$0")/../../main/resources/db/migration/V8.6.3__ajustement_type_maj_rapide.sql}
M="mariadb --defaults-extra-file=$USERPROFILE/.prestige-e2e.cnf --raw -N $BASE"
q() { $M -e "$1" | tr -d '\r'; }
U=$(q "SELECT lg_USER_ID FROM t_user WHERE str_LOGIN='e2e'")
IFS=, read F1 F2 F3 <<< "$(q "SELECT GROUP_CONCAT(lg_FAMILLE_ID) FROM (SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT='enable' ORDER BY str_NAME LIMIT 3) x")"
retirer() { $M <<SQL
DELETE FROM t_ajustement_detail WHERE lg_AJUSTEMENTDETAIL_ID LIKE 'ZZAUDIT-V863%';
DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID LIKE 'ZZAUDIT-V863%';
DELETE FROM maj_rapide_reserve_ligne WHERE maj_id = 990001;
DELETE FROM maj_rapide_reserve WHERE id = 990001;
SQL
}
# garde-fou (seconde contre-verification Codex) : la MAJ 990001 ne doit exister que si elle vient de ce test
ETRANGERE=$(q "SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = 990001 AND IFNULL(lg_AJUSTEMENT_DETAIL_ID, '') NOT LIKE 'ZZAUDIT-V863%'")
if [ "$(q "SELECT COUNT(*) FROM maj_rapide_reserve WHERE id = 990001")" != "0" ] && [ "$ETRANGERE" != "0" -o "$(q "SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = 990001")" = "0" ]; then
  echo "FAIL  la MAJ 990001 existe deja et n'est pas un reste de ce test : rien n'est touche"; exit 1
fi
retirer
$M <<SQL
INSERT INTO maj_rapide_reserve (id, lg_EMPLACEMENT_ID, lg_USER_ID, statut, dt_CREATED, dt_UPDATED) VALUES (990001, '1', '$U', 'VALIDEE', NOW(), NOW());
INSERT INTO t_ajustement (lg_AJUSTEMENT_ID, lg_USER_ID, str_NAME, str_COMMENTAIRE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES
 ('ZZAUDIT-V863-A1', '$U', 'Mise en place réserve', 'MAJ rapide n° 990001 ligne 1', 'enable', '2026-12-13 10:00:00', '2026-12-13 10:00:00'),
 ('ZZAUDIT-V863-A2', '$U', 'Mise en place réserve', 'MAJ rapide n° 990001 ligne 2', 'enable', '2026-12-13 10:01:00', '2026-12-13 10:01:00'),
 ('ZZAUDIT-V863-A3', '$U', 'Mise en place réserve', 'MAJ rapide n° 990001 ligne 3', 'enable', '2026-12-13 10:02:00', '2026-12-13 10:02:00'),
 ('ZZAUDIT-V863-N', '$U', 'Annulation mise en place réserve du 13/12/2026', 'annulation MAJ', 'enable', '2026-12-13 12:00:00', '2026-12-13 12:00:00');
INSERT INTO t_ajustement (lg_AJUSTEMENT_ID, lg_USER_ID, str_NAME, str_COMMENTAIRE, str_STATUT, dt_CREATED, dt_UPDATED, lg_AJUSTEMENT_ORIGINE_ID) VALUES
 ('ZZAUDIT-V863-O1', '$U', 'Annulation ajustement', 'annulation generique', 'enable', '2026-12-13 11:00:00', '2026-12-13 11:00:00', 'ZZAUDIT-V863-A3');
INSERT INTO t_ajustement (lg_AJUSTEMENT_ID, lg_USER_ID, str_NAME, str_COMMENTAIRE, str_STATUT, dt_CREATED, dt_UPDATED, str_TYPE) VALUES
 ('ZZAUDIT-V863-E', '$U', 'deja vide', 'en-tete vide avant reprise', 'enable', '2026-12-12 09:00:00', '2026-12-12 09:00:00', 'MAJ_RAPIDE');
INSERT INTO t_ajustement_detail (lg_AJUSTEMENTDETAIL_ID, int_NUMBER, int_NUMBER_CURRENT_STOCK, int_NUMBER_AFTER_STOCK, lg_FAMILLE_ID, lg_AJUSTEMENT_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES
 ('ZZAUDIT-V863-D1', -2, 2, 0, '$F1', 'ZZAUDIT-V863-A1', 'enable', NOW(), NOW()),
 ('ZZAUDIT-V863-D2', -5, 5, 0, '$F2', 'ZZAUDIT-V863-A2', 'enable', NOW(), NOW()),
 ('ZZAUDIT-V863-D3', -1, 1, 0, '$F3', 'ZZAUDIT-V863-A3', 'enable', NOW(), NOW());
INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, int_RAYON_VU, int_RESERVE_VU, statut, dt_CREATED, dt_UPDATED, lg_AJUSTEMENT_DETAIL_ID) VALUES
 (990001, '$F1', 0, 0, 'VALIDEE', NOW(), NOW(), 'ZZAUDIT-V863-D1'),
 (990001, '$F2', 0, 0, 'VALIDEE', NOW(), NOW(), 'ZZAUDIT-V863-D2'),
 (990001, '$F3', 0, 0, 'VALIDEE', NOW(), NOW(), 'ZZAUDIT-V863-D3');
SQL
AUTRES=$(q "SELECT COUNT(*) FROM t_ajustement WHERE lg_AJUSTEMENT_ID NOT LIKE 'ZZAUDIT-V863%'")
ok=0; ko=0
verif() { if [ "$2" = "$3" ]; then echo "PASS  $1"; ok=$((ok+1)); else echo "FAIL  $1  [obtenu : $2 / attendu : $3]"; ko=$((ko+1)); fi; }
for passage in 1 2; do
  $M < "$SCRIPT" > /dev/null 2> "$TEMP/v863.err"; code=$?
  verif "passage $passage : script sans erreur $(head -c 160 "$TEMP/v863.err" | tr -d '\r\n')" "$code" "0"
  verif "passage $passage : MAJ reliee a son premier ajustement" "$(q "SELECT IFNULL(lg_AJUSTEMENT_ID,'NULL') FROM maj_rapide_reserve WHERE id=990001")" "ZZAUDIT-V863-A1"
  verif "passage $passage : trois lignes, memes quantites, sur un seul ajustement" "$(q "SELECT GROUP_CONCAT(CONCAT(lg_AJUSTEMENTDETAIL_ID,'>',lg_AJUSTEMENT_ID,':',int_NUMBER) ORDER BY 1) FROM t_ajustement_detail WHERE lg_AJUSTEMENTDETAIL_ID LIKE 'ZZAUDIT-V863%'")" "ZZAUDIT-V863-D1>ZZAUDIT-V863-A1:-2,ZZAUDIT-V863-D2>ZZAUDIT-V863-A1:-5,ZZAUDIT-V863-D3>ZZAUDIT-V863-A1:-1"
  verif "passage $passage : en-tetes (A2 vide retire ; A3 origine d'annulation et E deja vide gardes ; N type MAJ ; O1 inchange)" "$(q "SELECT GROUP_CONCAT(CONCAT(lg_AJUSTEMENT_ID,'/',str_TYPE) ORDER BY 1) FROM t_ajustement WHERE lg_AJUSTEMENT_ID LIKE 'ZZAUDIT-V863%'")" "ZZAUDIT-V863-A1/MAJ_RAPIDE,ZZAUDIT-V863-A3/MAJ_RAPIDE,ZZAUDIT-V863-E/MAJ_RAPIDE,ZZAUDIT-V863-N/MAJ_RAPIDE,ZZAUDIT-V863-O1/AJUSTEMENT"
  verif "passage $passage : libelle de l'ajustement regroupe" "$(q "SELECT str_COMMENTAIRE FROM t_ajustement WHERE lg_AJUSTEMENT_ID='ZZAUDIT-V863-A1'")" "MAJ rapide n° 990001 (mise en place de la réserve)"
  verif "passage $passage : aucun autre ajustement supprime" "$(q "SELECT COUNT(*) FROM t_ajustement WHERE lg_AJUSTEMENT_ID NOT LIKE 'ZZAUDIT-V863%'")" "$AUTRES"
done
retirer
verif "jeu d'essai retire" "$(q "SELECT (SELECT COUNT(*) FROM t_ajustement WHERE lg_AJUSTEMENT_ID LIKE 'ZZAUDIT-V863%') + (SELECT COUNT(*) FROM maj_rapide_reserve WHERE id=990001)")" "0"
echo "$ok/$((ok+ko)) controles reussis"; [ $ko -eq 0 ]
