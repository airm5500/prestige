-- COMMANDES SANS UTILISATEUR (demande du 24/12/2026).
--
-- Une commande enregistrée sans utilisateur n'apparaît dans aucune liste de Prestige. Ses produits passent pourtant pour
-- « déjà commandés ». L'application ne peut plus en créer ; ce script corrige celles qui existent déjà.
--
-- Usage, sur le serveur de l'officine :
--   1. Laisser @APPLIQUER à 0 et lancer le script : il MONTRE les commandes et ce qu'il ferait. Rien n'est écrit.
--   2. Lire la colonne « action », faire une sauvegarde de la base, mettre @APPLIQUER à 1, relancer.
--   mariadb --defaults-extra-file=<fichier d'options hors du dépôt> <base> < commandes-sans-utilisateur.sql
--
-- Règle :
--   - DOUBLON : une autre commande, avec utilisateur, existe chez le même grossiste, créée à moins de deux jours, avec
--     exactement les mêmes produits et quantités. La commande cachée est classée « supprimée » (statut delete), pour ne
--     pas être reçue une seconde fois. Ses lignes sont gardées en base.
--   - A REPRENDRE : pas de doublon. Elle réapparaît dans « Commande en cours » (ou « Commandes passées ») au nom de
--     l'utilisateur système. Le pharmacien la garde ou la supprime à l'écran.
--   - HISTORIQUE : commande déjà clôturée ou liée à un BL. Elle reçoit seulement l'utilisateur système.
-- Aucune date, aucun prix, aucune quantité, aucun stock n'est modifié. Relancer le script ne change plus rien.
-- L'état d'avant est gardé dans zz_commandes_sans_utilisateur (retour en arrière : voir la fin du fichier).

SET @APPLIQUER := 0;

SET @systeme := (SELECT lg_USER_ID FROM t_user WHERE lg_USER_ID = '00');
SET SESSION group_concat_max_len = 16777216;

DROP TEMPORARY TABLE IF EXISTS tmp_csu, tmp_csu_voisines;
CREATE TEMPORARY TABLE tmp_csu (
  id VARCHAR(20) CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci PRIMARY KEY,
  grossiste VARCHAR(20) CHARACTER SET utf8mb3 COLLATE utf8mb3_general_ci,
  statut VARCHAR(20), creee DATETIME, contenu CHAR(32), avec_bl INT, jumelle VARCHAR(20), action VARCHAR(12));
INSERT INTO tmp_csu (id, grossiste, statut, creee, contenu, avec_bl)
SELECT o.lg_ORDER_ID, o.lg_GROSSISTE_ID, o.str_STATUT, o.dt_CREATED,
       (SELECT MD5(GROUP_CONCAT(d.lg_FAMILLE_ID, ':', IFNULL(d.int_NUMBER, 0) ORDER BY d.lg_FAMILLE_ID, d.int_NUMBER))
          FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID),
       EXISTS (SELECT 1 FROM t_bon_livraison b WHERE b.lg_ORDER_ID = o.lg_ORDER_ID)
  FROM t_order o WHERE o.lg_USER_ID IS NULL AND IFNULL(o.str_STATUT, '') <> 'delete';

CREATE TEMPORARY TABLE tmp_csu_voisines AS
SELECT o.lg_ORDER_ID AS id, o.lg_GROSSISTE_ID AS grossiste, o.dt_CREATED AS creee,
       (SELECT MD5(GROUP_CONCAT(d.lg_FAMILLE_ID, ':', IFNULL(d.int_NUMBER, 0) ORDER BY d.lg_FAMILLE_ID, d.int_NUMBER))
          FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID) AS contenu
  FROM t_order o
 WHERE o.lg_USER_ID IS NOT NULL AND IFNULL(o.str_STATUT, '') <> 'delete'
   AND EXISTS (SELECT 1 FROM tmp_csu c WHERE c.grossiste = o.lg_GROSSISTE_ID
               AND ABS(TIMESTAMPDIFF(SECOND, c.creee, o.dt_CREATED)) <= 172800);

UPDATE tmp_csu c SET c.jumelle = (SELECT MIN(v.id) FROM tmp_csu_voisines v WHERE v.grossiste = c.grossiste
    AND v.contenu = c.contenu AND ABS(TIMESTAMPDIFF(SECOND, c.creee, v.creee)) <= 172800);
UPDATE tmp_csu SET action = CASE
    WHEN avec_bl = 1 OR IFNULL(statut, '') NOT IN ('is_Process', 'passed', 'pharma') THEN 'HISTORIQUE'
    WHEN jumelle IS NOT NULL THEN 'DOUBLON' ELSE 'A REPRENDRE' END;

SELECT IF(@systeme IS NULL, 'ARRET : utilisateur système « 00 » absent, rien ne sera écrit',
       IF(@APPLIQUER = 1, 'CORRECTION', 'APERCU : rien n''est écrit')) AS mode, COUNT(*) AS commandes_sans_utilisateur,
       IFNULL(SUM(action = 'DOUBLON'), 0) AS doublons, IFNULL(SUM(action = 'A REPRENDRE'), 0) AS a_reprendre,
       IFNULL(SUM(action = 'HISTORIQUE'), 0) AS historique FROM tmp_csu;
SELECT o.str_REF_ORDER AS numero, g.str_LIBELLE AS grossiste, c.creee, c.statut, c.action, j.str_REF_ORDER AS doublon_de,
       j.str_STATUT AS statut_du_doublon, COUNT(d.lg_ORDERDETAIL_ID) AS lignes, SUM(d.int_NUMBER) AS quantite
  FROM tmp_csu c JOIN t_order o ON o.lg_ORDER_ID = c.id
  LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID LEFT JOIN t_order j ON j.lg_ORDER_ID = c.jumelle
  LEFT JOIN t_order_detail d ON d.lg_ORDER_ID = c.id
 GROUP BY c.id ORDER BY c.creee;

-- Etat d'avant : créé seulement pour une correction
SET @sql := IF(@APPLIQUER = 1 AND @systeme IS NOT NULL, 'CREATE TABLE IF NOT EXISTS zz_commandes_sans_utilisateur (
  type CHAR(8) NOT NULL, id VARCHAR(40) NOT NULL, statut_avant VARCHAR(20), action VARCHAR(12), corrige_le DATETIME,
  PRIMARY KEY (type, id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci', 'DO 0');
PREPARE p FROM @sql; EXECUTE p; DEALLOCATE PREPARE p;

START TRANSACTION;
SET @sql := IF(@APPLIQUER = 1 AND @systeme IS NOT NULL, 'INSERT IGNORE INTO zz_commandes_sans_utilisateur
  SELECT ''COMMANDE'', id, statut, action, NOW() FROM tmp_csu', 'DO 0');
PREPARE p FROM @sql; EXECUTE p; DEALLOCATE PREPARE p;
SET @sql := IF(@APPLIQUER = 1 AND @systeme IS NOT NULL, 'INSERT IGNORE INTO zz_commandes_sans_utilisateur
  SELECT ''LIGNE'', d.lg_ORDERDETAIL_ID, d.str_STATUT, c.action, NOW() FROM tmp_csu c
    JOIN t_order_detail d ON d.lg_ORDER_ID = c.id WHERE c.action = ''DOUBLON''', 'DO 0');
PREPARE p FROM @sql; EXECUTE p; DEALLOCATE PREPARE p;
UPDATE t_order o JOIN tmp_csu c ON c.id = o.lg_ORDER_ID
   SET o.lg_USER_ID = @systeme, o.str_STATUT = IF(c.action = 'DOUBLON', 'delete', o.str_STATUT)
 WHERE @APPLIQUER = 1 AND @systeme IS NOT NULL AND o.lg_USER_ID IS NULL;
UPDATE t_order_detail d JOIN tmp_csu c ON c.id = d.lg_ORDER_ID SET d.str_STATUT = 'delete'
 WHERE @APPLIQUER = 1 AND @systeme IS NOT NULL AND c.action = 'DOUBLON';
COMMIT;

SELECT COUNT(*) AS commandes_encore_sans_utilisateur FROM t_order
 WHERE lg_USER_ID IS NULL AND IFNULL(str_STATUT, '') <> 'delete';

-- RETOUR EN ARRIERE, si besoin (à lancer à la main) :
--   UPDATE t_order o JOIN zz_commandes_sans_utilisateur z ON z.type = 'COMMANDE' AND z.id = o.lg_ORDER_ID
--      SET o.str_STATUT = z.statut_avant, o.lg_USER_ID = NULL;
--   UPDATE t_order_detail d JOIN zz_commandes_sans_utilisateur z ON z.type = 'LIGNE' AND z.id = d.lg_ORDERDETAIL_ID
--      SET d.str_STATUT = z.statut_avant;
--   DROP TABLE zz_commandes_sans_utilisateur;
