# essai de la migration V8.4.9 sur une base jetable (copie de structure), sans afficher le mot de passe
M="mariadb --defaults-extra-file=$USERPROFILE/.prestige-e2e.cnf -sN --raw"
SQL=$1
$M -e "DROP DATABASE IF EXISTS zz_essai_v849b; CREATE DATABASE zz_essai_v849b; USE zz_essai_v849b;
 CREATE TABLE t_user LIKE laborex_v1_db.t_user; CREATE TABLE t_role LIKE laborex_v1_db.t_role; CREATE TABLE t_role_user LIKE laborex_v1_db.t_role_user;
 INSERT INTO t_user SELECT * FROM laborex_v1_db.t_user WHERE str_LOGIN='admin';
 INSERT INTO t_role SELECT * FROM laborex_v1_db.t_role;
 INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED, str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID, str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD)
   SELECT '90000000000000000010', lg_EMPLACEMENT_ID, 'autre', str_TYPE, 'x', NOW(), NOW(), 'A', 'A', lg_Language_ID, lg_SKIN_ID, 'enable', 'caissier', 0 FROM t_user WHERE str_LOGIN='admin';" 2>&1
$M zz_essai_v849b < "$SQL" 2>&1
echo "identifiant reserve occupe par 'autre' : roles de cet identifiant = $($M zz_essai_v849b -e "SELECT COUNT(*) FROM t_role_user WHERE lg_USER_ID='90000000000000000010'" | tr -d '\r') ; comptes dici = $($M zz_essai_v849b -e "SELECT COUNT(*) FROM t_user WHERE str_LOGIN='dici'" | tr -d '\r')"
$M -e "DELETE FROM zz_essai_v849b.t_user WHERE lg_USER_ID='90000000000000000010'"
$M zz_essai_v849b < "$SQL"; $M zz_essai_v849b < "$SQL"
echo "base normale, deux passages : dici = $($M zz_essai_v849b -e "SELECT CONCAT(COUNT(*),' drapeau ',MAX(b_CHANGE_PASSWORD)) FROM t_user WHERE str_LOGIN='dici'" | tr -d '\r') ; roles = $($M zz_essai_v849b -e "SELECT COUNT(*) FROM t_role_user WHERE lg_USER_ID='90000000000000000010'" | tr -d '\r')"
$M -e "DROP DATABASE zz_essai_v849b"
