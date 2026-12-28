-- RETOUR EN ARRIERE de cloturer-avoirs-anciens.sql (28/12/2026) : les ventes redeviennent « Avoir en cours ».
-- Lance tel quel, il compte seulement. Mettre @APPLIQUER a 1 pour ecrire.
-- Pour une seule vente, mettre sa reference dans @VENTES (virgules entre plusieurs) ; 'TOUTES' = toutes.
-- Une vente modifiee depuis la cloture n'est pas touchee. Stock, mouvements et montants ne changent pas.
--   mariadb -u root -p NOM_DE_LA_BASE -t -e "source C:/chemin/annuler-cloture-avoirs-anciens.sql"
-- int_AVOIR_SERVED (compteur technique) reste a 0 : le rendre ajouterait des ventes au mois en cours.

SET NAMES utf8mb4;
SET @APPLIQUER := 0;
SET @VENTES := '';
SET @VENTES := REPLACE(@VENTES, ' ', '');

DROP TEMPORARY TABLE IF EXISTS tmp_retour;
CREATE TEMPORARY TABLE tmp_retour (id VARCHAR(40) NOT NULL PRIMARY KEY)
  ENGINE=InnoDB DEFAULT CHARSET=utf8 COLLATE=utf8_general_ci AS
SELECT DISTINCT p.lg_PREENREGISTREMENT_ID AS id
  FROM zz_avoirs_clotures z JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = z.vente
 WHERE p.b_IS_AVOIR = 0 AND p.dt_CLOTURE_AVOIR = z.cloture_le AND COALESCE(p.b_IS_CANCEL, 0) = 0
   AND (@VENTES = 'TOUTES' OR FIND_IN_SET(p.str_REF, @VENTES) > 0)
   AND NOT EXISTS (SELECT 1 FROM zz_avoirs_clotures y JOIN t_preenregistrement_detail d
                       ON d.lg_PREENREGISTREMENT_DETAIL_ID = y.ligne
                    WHERE y.vente = z.vente AND (d.int_AVOIR <> 0 OR d.int_QUANTITY_SERVED <> d.int_QUANTITY));

START TRANSACTION;
UPDATE t_preenregistrement_detail d JOIN zz_avoirs_clotures z ON z.ligne = d.lg_PREENREGISTREMENT_DETAIL_ID
  JOIN tmp_retour r ON r.id = z.vente
   SET d.int_QUANTITY_SERVED = z.servi, d.int_AVOIR = z.avoir, d.int_AVOIR_INITIAL = z.avoir_initial,
       d.b_IS_AVOIR = z.ligne_avoir
 WHERE @APPLIQUER = 1;
UPDATE t_preenregistrement p JOIN tmp_retour r ON r.id = p.lg_PREENREGISTREMENT_ID
  JOIN (SELECT vente, MAX(vente_historique) AS h, MAX(cloture_avant) AS c FROM zz_avoirs_clotures GROUP BY vente) z
    ON z.vente = p.lg_PREENREGISTREMENT_ID
   SET p.b_IS_AVOIR = 1, p.b_HAS_AVOIR = z.h, p.dt_CLOTURE_AVOIR = z.c
 WHERE @APPLIQUER = 1;
COMMIT;

SELECT IF(@APPLIQUER = 1, 'REMISES EN COURS', 'SIMULATION : rien n''a ete ecrit') AS resultat, COUNT(*) AS ventes
  FROM tmp_retour;
