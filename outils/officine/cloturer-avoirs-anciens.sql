-- CLOTURE DES AVOIRS CLIENTS ANCIENS (demande du 28/12/2026, apres l'inventaire du 27/12/2026).
--
-- Un avoir = un produit paye par le client et pas encore remis. Ce script cloture les avoirs plus anciens qu'une date.
-- LE STOCK N'EST PAS TOUCHE : Prestige l'a deja sorti en entier le jour de la vente.
--
-- Usage, sur le serveur de l'officine, hors des heures de vente :
--   1. Lancer le script tel quel : il MONTRE les ventes et ce qu'il ferait. Rien n'est ecrit.
--   2. Si un client attend encore son produit, recopier la reference de la vente dans @GARDER, sans espace, separees
--      par des virgules : SET @GARDER := '260101_00012,260203_00045';
--   3. Faire une sauvegarde de la base, mettre @APPLIQUER a 1, relancer.
--   mariadb -u root -p NOM_DE_LA_BASE -t -e "source C:/chemin/cloturer-avoirs-anciens.sql"
--
-- Ce qui change : la vente passe de « Avoir en cours » a « Avoir cloture » (date du jour), les lignes sont notees
-- servies et la quantite due est gardee dans l'historique.
-- Ce qui ne change pas : stock, mouvements, montants, caisse, date et vendeur de la vente.
-- Non touches : ventes annulees, avoirs negatifs (voir corriger-avoirs-negatifs.sql), avoirs a partir de @AVANT.
-- Relancer le script ne change plus rien. Retour en arriere : annuler-cloture-avoirs-anciens.sql.

SET NAMES utf8mb4;

SET @APPLIQUER := 0;
-- Avoirs des ventes faites AVANT ce jour (3 mois avant l'inventaire)
SET @AVANT := '2026-09-27';
-- References des ventes a garder en cours
SET @GARDER := '';

-- Garde-fou : jamais apres l'inventaire du 27/12/2026
SET @limite := LEAST(CAST(@AVANT AS DATE), CAST('2026-12-27' AS DATE));
SET @GARDER := REPLACE(@GARDER, ' ', '');

DROP TEMPORARY TABLE IF EXISTS tmp_avoirs;
CREATE TEMPORARY TABLE tmp_avoirs (id VARCHAR(40) NOT NULL PRIMARY KEY, garder TINYINT NOT NULL)
  ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci AS
SELECT p.lg_PREENREGISTREMENT_ID AS id, IF(FIND_IN_SET(p.str_REF, @GARDER) > 0, 1, 0) AS garder
  FROM t_preenregistrement p
 WHERE p.b_IS_AVOIR = 1 AND p.str_STATUT = 'is_Closed' AND COALESCE(p.b_IS_CANCEL, 0) = 0 AND p.int_PRICE > 0
   AND p.dt_UPDATED < @limite
   AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d
                WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID AND d.int_AVOIR > 0);

-- Une reference de @GARDER introuvable (faute de frappe) bloque la cloture
SET @demandees := IF(@GARDER = '', 0, 1 + LENGTH(@GARDER) - LENGTH(REPLACE(@GARDER, ',', '')));
SET @trouvees := (SELECT COUNT(*) FROM tmp_avoirs WHERE garder = 1);
SET @ecrire := (@APPLIQUER = 1 AND @limite IS NOT NULL AND @demandees = @trouvees);

-- 1. ce qui est concerne
SELECT p.str_REF AS vente, DATE(p.dt_UPDATED) AS jour, f.int_CIP AS cip, f.str_NAME AS produit,
       d.int_QUANTITY AS achete, d.int_QUANTITY_SERVED AS remis, d.int_AVOIR AS du,
       d.int_AVOIR * d.int_PRICE_UNITAIR AS valeur, IF(a.garder = 1, 'GARDEE', 'A CLOTURER') AS action
  FROM tmp_avoirs a
  JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = a.id
  JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = a.id AND d.int_AVOIR > 0
  JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
 ORDER BY p.dt_UPDATED, f.str_NAME;

SELECT IF(a.garder = 1, 'GARDEE', 'A CLOTURER') AS action, COUNT(DISTINCT a.id) AS ventes, COUNT(*) AS lignes,
       SUM(d.int_AVOIR) AS unites, SUM(d.int_AVOIR * d.int_PRICE_UNITAIR) AS valeur
  FROM tmp_avoirs a JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = a.id AND d.int_AVOIR > 0
 GROUP BY a.garder;

-- 2. etat d'avant, garde seulement pour une cloture
SET @sql := IF(@ecrire, 'CREATE TABLE IF NOT EXISTS zz_avoirs_clotures (
  ligne VARCHAR(40) NOT NULL PRIMARY KEY, vente VARCHAR(40) NOT NULL, servi INT, avoir INT, avoir_servi INT,
  avoir_initial INT NOT NULL, ligne_avoir TINYINT NOT NULL, vente_historique TINYINT NOT NULL,
  cloture_avant DATETIME NULL, cloture_le DATETIME NOT NULL, KEY (vente))
  ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci', 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- 3. cloture ; seules les lignes dont l'etat d'avant vient d'etre garde sont modifiees
START TRANSACTION;
SET @quand := NOW();
SET @sql := IF(@ecrire, 'DELETE z FROM zz_avoirs_clotures z JOIN tmp_avoirs a ON a.id = z.vente WHERE a.garder = 0', 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
SET @sql := IF(@ecrire, 'INSERT INTO zz_avoirs_clotures
  SELECT d.lg_PREENREGISTREMENT_DETAIL_ID, a.id, d.int_QUANTITY_SERVED, d.int_AVOIR, d.int_AVOIR_SERVED,
         d.int_AVOIR_INITIAL, d.b_IS_AVOIR, p.b_HAS_AVOIR + 0, p.dt_CLOTURE_AVOIR, @quand
    FROM tmp_avoirs a JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = a.id
    JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = a.id
   WHERE a.garder = 0 AND d.int_AVOIR > 0', 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- int_AVOIR_SERVED a 0 : un declencheur ajoute cette valeur aux quantites vendues du mois en cours
SET @sql := IF(@ecrire, 'UPDATE t_preenregistrement_detail d
  JOIN zz_avoirs_clotures z ON z.ligne = d.lg_PREENREGISTREMENT_DETAIL_ID AND z.cloture_le = @quand
  JOIN tmp_avoirs a ON a.id = z.vente
   SET d.int_AVOIR_INITIAL = z.avoir, d.int_QUANTITY_SERVED = d.int_QUANTITY, d.int_AVOIR_SERVED = 0,
       d.b_IS_AVOIR = 0, d.int_AVOIR = 0
 WHERE a.garder = 0 AND d.int_AVOIR = z.avoir', 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @sql := IF(@ecrire, 'UPDATE t_preenregistrement p JOIN tmp_avoirs a ON a.id = p.lg_PREENREGISTREMENT_ID
   SET p.b_IS_AVOIR = 0, p.b_HAS_AVOIR = 1, p.dt_CLOTURE_AVOIR = @quand
 WHERE a.garder = 0 AND EXISTS (SELECT 1 FROM zz_avoirs_clotures z WHERE z.vente = a.id AND z.cloture_le = @quand)',
 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
COMMIT;

-- 4. ce qui reste en cours. APRES L'INVENTAIRE, le stock compte ces boites comme disponibles : le jour ou le client
-- vient chercher son produit, Prestige ne les sort pas. Faire alors un ajustement de stock de la quantite due.
SELECT p.str_REF AS vente, DATE(p.dt_UPDATED) AS jour, f.int_CIP AS cip, f.str_NAME AS produit, d.int_AVOIR AS du,
       IF(p.dt_UPDATED < '2026-12-27', 'AJUSTER LE STOCK A LA REMISE', 'RIEN A AJUSTER') AS stock
  FROM t_preenregistrement p
  JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID AND d.int_AVOIR > 0
  JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
  LEFT JOIN tmp_avoirs a ON a.id = p.lg_PREENREGISTREMENT_ID
 WHERE p.b_IS_AVOIR = 1 AND p.str_STATUT = 'is_Closed' AND COALESCE(p.b_IS_CANCEL, 0) = 0 AND p.int_PRICE > 0
   AND (a.id IS NULL OR a.garder = 1)
 ORDER BY p.dt_UPDATED;

SELECT CASE WHEN @demandees <> @trouvees THEN 'ARRET : reference de @GARDER introuvable, rien ecrit'
            WHEN @ecrire THEN 'CLOTURE FAITE' ELSE 'SIMULATION : rien n''a ete ecrit' END AS resultat,
       @demandees AS a_garder_demandees, @trouvees AS a_garder_trouvees, @limite AS avoirs_avant_le,
       (SELECT COUNT(*) FROM tmp_avoirs WHERE garder = 0) AS ventes_concernees,
       (SELECT COUNT(*) FROM t_preenregistrement p JOIN tmp_avoirs a ON a.id = p.lg_PREENREGISTREMENT_ID
         WHERE a.garder = 0 AND p.b_IS_AVOIR = 1) AS encore_en_cours;
