-- COMMANDES SANS UTILISATEUR (demande du 24/12/2026).
--
-- Une commande enregistrée sans utilisateur n'apparaît dans aucune liste de Prestige. Ses produits passent pourtant pour
-- « déjà commandés ». L'application ne peut plus en créer ; ce script corrige celles qui existent déjà.
--
-- Usage, sur le serveur de l'officine :
--   1. Lancer le script tel quel : il MONTRE les commandes et ce qu'il ferait. Rien n'est écrit.
--   2. Pour chaque commande « A CONFIRMER », choisir et recopier son numéro dans l'une des deux listes ci-dessous,
--      sans espace, séparés par des virgules :
--        @DOUBLONS  : c'est bien un doublon, elle est classée « supprimée » ;
--        @A_GARDER  : c'est une vraie commande, elle réapparaît à l'écran.
--      Une commande « A CONFIRMER » absente des deux listes n'est pas touchée.
--   3. Faire une sauvegarde de la base, mettre @APPLIQUER à 1, relancer.
--   mariadb --defaults-extra-file=<fichier d'options hors du dépôt> <base> < commandes-sans-utilisateur.sql
--
-- Actions :
--   - A CONFIRMER : une autre commande, avec utilisateur, existe chez le même grossiste, créée à moins de deux jours, avec
--     exactement les mêmes produits et quantités. C'est probablement un doublon, mais seule l'officine peut le dire.
--   - DOUBLON : confirmé dans @DOUBLONS. Classée « supprimée » (statut delete), lignes gardées en base.
--   - A REPRENDRE : réapparaît dans « Commande en cours » ou « Commandes passées », au nom de l'utilisateur système.
--   - HISTORIQUE : déjà reçue, clôturée ou liée à un BL. Elle reçoit seulement l'utilisateur système.
-- Aucune date, aucun prix, aucune quantité, aucun stock n'est modifié. Relancer le script ne change plus rien.
-- L'état d'avant est gardé dans zz_commandes_sans_utilisateur (retour en arrière : voir la fin du fichier).

SET @APPLIQUER := 0;
SET @DOUBLONS := '';
SET @A_GARDER := '';

SET @systeme := (SELECT lg_USER_ID FROM t_user WHERE lg_USER_ID = '00');
SET @ecrire := (@APPLIQUER = 1 AND @systeme IS NOT NULL);
SET SESSION group_concat_max_len = 16777216;

-- Etat d'avant : table créée seulement pour une correction
SET @sql := IF(@ecrire, 'CREATE TABLE IF NOT EXISTS zz_commandes_sans_utilisateur (
  type CHAR(8) NOT NULL, id VARCHAR(40) NOT NULL, statut_avant VARCHAR(20), action VARCHAR(12), corrige_le DATETIME,
  PRIMARY KEY (type, id)) ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci', 'DO 0');
PREPARE p FROM @sql; EXECUTE p; DEALLOCATE PREPARE p;
DROP TEMPORARY TABLE IF EXISTS tmp_csu;
DROP TEMPORARY TABLE IF EXISTS tmp_csu_voisines;

-- Classement et correction dans une seule transaction : les commandes concernées sont verrouillées avant d'être classées
START TRANSACTION;
SELECT COUNT(*) INTO @verrouillees FROM (SELECT o.lg_ORDER_ID FROM t_order o
  WHERE o.lg_USER_ID IS NULL AND IFNULL(o.str_STATUT, '') <> 'delete' FOR UPDATE) v;

CREATE TEMPORARY TABLE tmp_csu AS
SELECT o.lg_ORDER_ID AS id, o.str_REF_ORDER AS numero, o.lg_GROSSISTE_ID AS grossiste, o.str_STATUT AS statut,
       o.dt_CREATED AS creee,
       (SELECT MD5(GROUP_CONCAT(d.lg_FAMILLE_ID, ':', IFNULL(d.int_NUMBER, 0) ORDER BY d.lg_FAMILLE_ID, d.int_NUMBER))
          FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID AND IFNULL(d.str_STATUT, '') <> 'delete') AS contenu,
       (IFNULL(o.recu, 0) = 1 OR IFNULL(o.str_STATUT, '') NOT IN ('is_Process', 'passed', 'pharma')
          OR EXISTS (SELECT 1 FROM t_bon_livraison b WHERE b.lg_ORDER_ID = o.lg_ORDER_ID)) AS historique,
       NULLIF(o.lg_ORDER_ID, '') AS jumelle, CAST('' AS CHAR(12)) AS action
  FROM t_order o WHERE o.lg_USER_ID IS NULL AND IFNULL(o.str_STATUT, '') <> 'delete';

CREATE TEMPORARY TABLE tmp_csu_voisines AS
SELECT o.lg_ORDER_ID AS id, o.lg_GROSSISTE_ID AS grossiste, o.dt_CREATED AS creee,
       (SELECT MD5(GROUP_CONCAT(d.lg_FAMILLE_ID, ':', IFNULL(d.int_NUMBER, 0) ORDER BY d.lg_FAMILLE_ID, d.int_NUMBER))
          FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID AND IFNULL(d.str_STATUT, '') <> 'delete') AS contenu
  FROM t_order o
 WHERE o.lg_USER_ID IS NOT NULL AND IFNULL(o.str_STATUT, '') <> 'delete'
   AND EXISTS (SELECT 1 FROM tmp_csu c WHERE c.grossiste = o.lg_GROSSISTE_ID
               AND ABS(TIMESTAMPDIFF(SECOND, c.creee, o.dt_CREATED)) <= 172800);

UPDATE tmp_csu c SET c.jumelle = (SELECT MIN(v.id) FROM tmp_csu_voisines v WHERE v.grossiste = c.grossiste
    AND v.contenu = c.contenu AND ABS(TIMESTAMPDIFF(SECOND, c.creee, v.creee)) <= 172800);
UPDATE tmp_csu SET action = CASE
    WHEN historique = 1 THEN 'HISTORIQUE'
    WHEN jumelle IS NULL OR FIND_IN_SET(numero, @A_GARDER) > 0 THEN 'A REPRENDRE'
    WHEN FIND_IN_SET(numero, @DOUBLONS) > 0 THEN 'DOUBLON'
    ELSE 'A CONFIRMER' END;

SELECT IF(@systeme IS NULL, 'ARRET : utilisateur système « 00 » absent, rien n''est écrit',
       IF(@ecrire, 'CORRECTION', 'APERCU : rien n''est écrit')) AS mode, COUNT(*) AS commandes_sans_utilisateur,
       IFNULL(SUM(action = 'A CONFIRMER'), 0) AS a_confirmer, IFNULL(SUM(action = 'DOUBLON'), 0) AS doublons,
       IFNULL(SUM(action = 'A REPRENDRE'), 0) AS a_reprendre, IFNULL(SUM(action = 'HISTORIQUE'), 0) AS historique
  FROM tmp_csu;
SELECT c.numero, g.str_LIBELLE AS grossiste, c.creee, c.statut, c.action, j.str_REF_ORDER AS identique_a,
       j.dt_CREATED AS identique_creee, j.str_STATUT AS statut_identique,
       (SELECT COUNT(*) FROM t_order_detail d WHERE d.lg_ORDER_ID = c.id) AS lignes,
       (SELECT SUM(d.int_NUMBER) FROM t_order_detail d WHERE d.lg_ORDER_ID = c.id) AS quantite
  FROM tmp_csu c LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = c.grossiste
  LEFT JOIN t_order j ON j.lg_ORDER_ID = c.jumelle ORDER BY c.creee;

SET @sql := IF(@ecrire, 'REPLACE INTO zz_commandes_sans_utilisateur
  SELECT ''COMMANDE'', id, statut, action, NOW() FROM tmp_csu WHERE action <> ''A CONFIRMER''', 'DO 0');
PREPARE p FROM @sql; EXECUTE p; DEALLOCATE PREPARE p;
SET @sql := IF(@ecrire, 'REPLACE INTO zz_commandes_sans_utilisateur
  SELECT ''LIGNE'', d.lg_ORDERDETAIL_ID, d.str_STATUT, c.action, NOW() FROM tmp_csu c
    JOIN t_order_detail d ON d.lg_ORDER_ID = c.id WHERE c.action = ''DOUBLON''', 'DO 0');
PREPARE p FROM @sql; EXECUTE p; DEALLOCATE PREPARE p;
UPDATE t_order o JOIN tmp_csu c ON c.id = o.lg_ORDER_ID
   SET o.lg_USER_ID = @systeme, o.str_STATUT = IF(c.action = 'DOUBLON', 'delete', o.str_STATUT)
 WHERE @ecrire AND c.action <> 'A CONFIRMER' AND o.lg_USER_ID IS NULL;
UPDATE t_order_detail d JOIN tmp_csu c ON c.id = d.lg_ORDER_ID SET d.str_STATUT = 'delete'
 WHERE @ecrire AND c.action = 'DOUBLON';
COMMIT;

SELECT COUNT(*) AS commandes_encore_sans_utilisateur FROM t_order
 WHERE lg_USER_ID IS NULL AND IFNULL(str_STATUT, '') <> 'delete';

-- RETOUR EN ARRIERE, si besoin (à lancer à la main). Une commande modifiée depuis la correction n'est pas touchée.
--   START TRANSACTION;
--   UPDATE t_order_detail d JOIN zz_commandes_sans_utilisateur z ON z.type = 'LIGNE' AND z.id = d.lg_ORDERDETAIL_ID
--      JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID AND o.lg_USER_ID = '00' AND o.str_STATUT = 'delete'
--      SET d.str_STATUT = z.statut_avant;
--   UPDATE t_order o JOIN zz_commandes_sans_utilisateur z ON z.type = 'COMMANDE' AND z.id = o.lg_ORDER_ID
--      SET o.str_STATUT = z.statut_avant, o.lg_USER_ID = NULL
--    WHERE o.lg_USER_ID = '00' AND o.str_STATUT = IF(z.action = 'DOUBLON', 'delete', z.statut_avant);
--   COMMIT;
-- La table zz_commandes_sans_utilisateur se supprime ensuite à la main, une fois le résultat vérifié.
