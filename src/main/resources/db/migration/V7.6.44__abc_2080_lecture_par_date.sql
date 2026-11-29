-- =====================================================================
-- Lenteurs du 29/11 (classification ABC, 20/80, feuille de match, suggestion depuis ces ecrans) :
-- les six procedures ABC (V7.0.1) et 20/80 (V6.0.4) a l'identique, sauf l'ordre de lecture.
--
-- MariaDB partait des utilisateurs de l'emplacement puis relisait TOUTES les ventes de chacun avant de
-- filtrer la periode (appaul : 2 millions de ventes relues pour 63 000 dans un trimestre). Meme cause et meme
-- correction que les articles vendus (recapitulatif, OrdreLectureVentes) : les ventes de la periode sont lues
-- d'abord par leur date (STRAIGHT_JOIN garde l'ordre ecrit : ventes, utilisateurs, lignes, produits).
-- Jointures internes et conditions inchangees : memes lignes, memes sommes, meme classement.
-- 20/80 seulement : a montant (quantite, marge) egal, l'ordre n'etait pas fixe - deux appels de la meme
-- procedure rendaient les ex aequo dans un ordre different, et, a la limite des 80 %, pas toujours les memes
-- produits. Les ex aequo sont maintenant departages par l'identifiant du produit, comme dans l'ABC (V6.2.0) :
-- l'ecran, son PDF et ses exports donnent toujours la meme liste.
-- Mesure (agregat d'un trimestre sur appaul) : 3,7 s -> 0,7 s.
-- Au-dela de 3 ans (1 095 jours), presque toutes les ventes sont lues : l'ordre choisi par MariaDB y reste le
-- plus rapide (appaul, 4 ans : 15,9 s contre 20,2 s) ; la meme requete est alors lancee sans ordre force.
-- =====================================================================

DROP PROCEDURE IF EXISTS analyse_abc_par_quantite;
DROP PROCEDURE IF EXISTS analyse_abc_par_ca;
DROP PROCEDURE IF EXISTS analyse_abc_par_marge;

DELIMITER $$

-- ------------------------- PAR CHIFFRE D'AFFAIRES ---------------------
CREATE PROCEDURE analyse_abc_par_ca(
    IN p_dt_start DATE, IN p_dt_end DATE, IN p_emplacement_id VARCHAR(100),
    IN p_code_famille TEXT, IN p_code_rayon TEXT, IN p_code_grossiste TEXT
)
BEGIN
    DECLARE v_max_a DECIMAL(5,2) DEFAULT 80.00;
    DECLARE v_max_b DECIMAL(5,2) DEFAULT 95.00;
    SET v_max_a = COALESCE((SELECT dbl_SEUIL_CUMUL_MAX FROM t_classe_abc WHERE str_CODE = 'A' AND str_STATUT = 'enable' LIMIT 1), 80.00);
    SET v_max_b = COALESCE((SELECT dbl_SEUIL_CUMUL_MAX FROM t_classe_abc WHERE str_CODE = 'B' AND str_STATUT = 'enable' LIMIT 1), 95.00);

    -- plus de 3 ans : presque toutes les ventes sont lues, l'ordre choisi par MariaDB reste le plus rapide
    -- (appaul, 4 ans : 15,9 s contre 20,2 s en partant des ventes) ; meme requete, memes lignes
    IF DATEDIFF(p_dt_end, p_dt_start) > 1095 THEN
        WITH base AS (
            SELECT
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN f.lg_FAMILLE_PARENT_ID ELSE f.lg_FAMILLE_ID END AS eff_id,
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN 1 ELSE 0 END AS is_detail,
                g.qty, g.price, g.marge_line
            FROM (
                SELECT pd.lg_FAMILLE_ID AS fid, SUM(pd.int_QUANTITY) AS qty, SUM(pd.int_PRICE) AS price,
                    SUM((pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva) - (pd.prixAchat * pd.int_QUANTITY)) AS marge_line
                FROM t_preenregistrement p
                JOIN t_user u ON p.lg_USER_ID = u.lg_USER_ID
                JOIN t_preenregistrement_detail pd ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
                WHERE p.dt_UPDATED >= p_dt_start AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                  AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0
                  AND p.lg_TYPE_VENTE_ID <> '5'
                  AND (p_emplacement_id IS NULL OR p_emplacement_id = '' OR u.lg_EMPLACEMENT_ID = p_emplacement_id)
                GROUP BY pd.lg_FAMILLE_ID
            ) g
            JOIN t_famille f ON g.fid = f.lg_FAMILLE_ID
        ),
        VentesFiltrees AS (
            SELECT ef.lg_FAMILLE_ID, ef.str_NAME AS product_name, ef.int_CIP, ef.int_EAN13,
                fa.str_LIBELLE AS article_family, zg.str_LIBELLEE AS rayon, ef.str_CODE_GEO_ARTICLE AS code_geo,
                ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN AS seuil_mini, ef.int_QTE_REAPPROVISIONNEMENT AS qte_reappro,
                (SUM(CASE WHEN b.is_detail = 0 THEN b.qty ELSE 0 END)
                 + CEIL(SUM(CASE WHEN b.is_detail = 1 THEN b.qty ELSE 0 END) / COALESCE(NULLIF(ef.int_NUMBERDETAIL, 0), 1))) AS agg_total_quantity,
                SUM(b.price) AS agg_total_price_ttc, SUM(b.marge_line) AS agg_marge
            FROM base b
            JOIN t_famille ef ON ef.lg_FAMILLE_ID = b.eff_id
            LEFT JOIN t_famillearticle fa ON ef.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_zone_geographique zg ON ef.lg_ZONE_GEO_ID = zg.lg_ZONE_GEO_ID
            WHERE ef.str_STATUT = 'enable'
              AND (p_code_famille   IS NULL OR p_code_famille   = '' OR FIND_IN_SET(ef.lg_FAMILLEARTICLE_ID, p_code_famille) > 0)
              AND (p_code_rayon     IS NULL OR p_code_rayon     = '' OR FIND_IN_SET(ef.lg_ZONE_GEO_ID, p_code_rayon) > 0)
              AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR FIND_IN_SET(ef.lg_GROSSISTE_ID, p_code_grossiste) > 0)
            GROUP BY ef.lg_FAMILLE_ID, ef.str_NAME, ef.int_CIP, ef.int_EAN13, fa.str_LIBELLE, zg.str_LIBELLEE,
                     ef.str_CODE_GEO_ARTICLE, ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN, ef.int_QTE_REAPPROVISIONNEMENT, ef.int_NUMBERDETAIL
        ),
        AnalyseCumulative AS (
            SELECT vf.*, SUM(vf.agg_total_price_ttc) OVER () AS grand_total,
                SUM(vf.agg_total_price_ttc) OVER (
                    ORDER BY vf.agg_total_price_ttc DESC, vf.agg_total_quantity DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative
            FROM VentesFiltrees vf
        ),
        Classified AS (
            SELECT ac.*,
                CASE WHEN (ac.cumulative - ac.agg_total_price_ttc) < (ac.grand_total * v_max_a / 100) THEN 'A'
                     WHEN (ac.cumulative - ac.agg_total_price_ttc) < (ac.grand_total * v_max_b / 100) THEN 'B'
                     ELSE 'C' END AS classe_abc
            FROM AnalyseCumulative ac
        )
        SELECT c.int_CIP, c.int_EAN13 AS ean, c.product_name, c.classe_abc, c.article_family, c.rayon, c.code_geo,
            (SELECT fs.int_NUMBER_AVAILABLE FROM t_famille_stock fs WHERE fs.lg_FAMILLE_ID = c.lg_FAMILLE_ID
               AND fs.lg_EMPLACEMENT_ID = p_emplacement_id AND fs.str_STATUT = 'enable' LIMIT 1) AS stock_disponible,
            c.seuil_mini, c.qte_reappro, c.agg_total_quantity AS total_quantity, c.agg_total_price_ttc AS total_price_ttc,
            c.agg_marge AS marge,
            ROUND(c.agg_total_price_ttc / NULLIF(c.grand_total, 0) * 100, 2) AS part_pourcentage,
            ROUND(c.cumulative / NULLIF(c.grand_total, 0) * 100, 2) AS cumul_pourcentage,
            c.lg_FAMILLE_ID, c.lg_GROSSISTE_ID, ca.int_Q1 AS q1, ca.int_Q2 AS q2, ca.int_Q3 AS q3, ca.str_UNITE_CALCUL AS unite
        FROM Classified c
        LEFT JOIN t_classe_abc ca ON ca.str_CODE = c.classe_abc
        ORDER BY c.agg_total_price_ttc DESC, c.agg_total_quantity DESC, c.lg_FAMILLE_ID ASC;
    ELSE
        WITH base AS (
            SELECT
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN f.lg_FAMILLE_PARENT_ID ELSE f.lg_FAMILLE_ID END AS eff_id,
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN 1 ELSE 0 END AS is_detail,
                g.qty, g.price, g.marge_line
            FROM (
                SELECT STRAIGHT_JOIN pd.lg_FAMILLE_ID AS fid, SUM(pd.int_QUANTITY) AS qty, SUM(pd.int_PRICE) AS price,
                    SUM((pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva) - (pd.prixAchat * pd.int_QUANTITY)) AS marge_line
                FROM t_preenregistrement p
                JOIN t_user u ON p.lg_USER_ID = u.lg_USER_ID
                JOIN t_preenregistrement_detail pd ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
                WHERE p.dt_UPDATED >= p_dt_start AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                  AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0
                  AND p.lg_TYPE_VENTE_ID <> '5'
                  AND (p_emplacement_id IS NULL OR p_emplacement_id = '' OR u.lg_EMPLACEMENT_ID = p_emplacement_id)
                GROUP BY pd.lg_FAMILLE_ID
            ) g
            JOIN t_famille f ON g.fid = f.lg_FAMILLE_ID
        ),
        VentesFiltrees AS (
            SELECT ef.lg_FAMILLE_ID, ef.str_NAME AS product_name, ef.int_CIP, ef.int_EAN13,
                fa.str_LIBELLE AS article_family, zg.str_LIBELLEE AS rayon, ef.str_CODE_GEO_ARTICLE AS code_geo,
                ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN AS seuil_mini, ef.int_QTE_REAPPROVISIONNEMENT AS qte_reappro,
                (SUM(CASE WHEN b.is_detail = 0 THEN b.qty ELSE 0 END)
                 + CEIL(SUM(CASE WHEN b.is_detail = 1 THEN b.qty ELSE 0 END) / COALESCE(NULLIF(ef.int_NUMBERDETAIL, 0), 1))) AS agg_total_quantity,
                SUM(b.price) AS agg_total_price_ttc, SUM(b.marge_line) AS agg_marge
            FROM base b
            JOIN t_famille ef ON ef.lg_FAMILLE_ID = b.eff_id
            LEFT JOIN t_famillearticle fa ON ef.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_zone_geographique zg ON ef.lg_ZONE_GEO_ID = zg.lg_ZONE_GEO_ID
            WHERE ef.str_STATUT = 'enable'
              AND (p_code_famille   IS NULL OR p_code_famille   = '' OR FIND_IN_SET(ef.lg_FAMILLEARTICLE_ID, p_code_famille) > 0)
              AND (p_code_rayon     IS NULL OR p_code_rayon     = '' OR FIND_IN_SET(ef.lg_ZONE_GEO_ID, p_code_rayon) > 0)
              AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR FIND_IN_SET(ef.lg_GROSSISTE_ID, p_code_grossiste) > 0)
            GROUP BY ef.lg_FAMILLE_ID, ef.str_NAME, ef.int_CIP, ef.int_EAN13, fa.str_LIBELLE, zg.str_LIBELLEE,
                     ef.str_CODE_GEO_ARTICLE, ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN, ef.int_QTE_REAPPROVISIONNEMENT, ef.int_NUMBERDETAIL
        ),
        AnalyseCumulative AS (
            SELECT vf.*, SUM(vf.agg_total_price_ttc) OVER () AS grand_total,
                SUM(vf.agg_total_price_ttc) OVER (
                    ORDER BY vf.agg_total_price_ttc DESC, vf.agg_total_quantity DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative
            FROM VentesFiltrees vf
        ),
        Classified AS (
            SELECT ac.*,
                CASE WHEN (ac.cumulative - ac.agg_total_price_ttc) < (ac.grand_total * v_max_a / 100) THEN 'A'
                     WHEN (ac.cumulative - ac.agg_total_price_ttc) < (ac.grand_total * v_max_b / 100) THEN 'B'
                     ELSE 'C' END AS classe_abc
            FROM AnalyseCumulative ac
        )
        SELECT c.int_CIP, c.int_EAN13 AS ean, c.product_name, c.classe_abc, c.article_family, c.rayon, c.code_geo,
            (SELECT fs.int_NUMBER_AVAILABLE FROM t_famille_stock fs WHERE fs.lg_FAMILLE_ID = c.lg_FAMILLE_ID
               AND fs.lg_EMPLACEMENT_ID = p_emplacement_id AND fs.str_STATUT = 'enable' LIMIT 1) AS stock_disponible,
            c.seuil_mini, c.qte_reappro, c.agg_total_quantity AS total_quantity, c.agg_total_price_ttc AS total_price_ttc,
            c.agg_marge AS marge,
            ROUND(c.agg_total_price_ttc / NULLIF(c.grand_total, 0) * 100, 2) AS part_pourcentage,
            ROUND(c.cumulative / NULLIF(c.grand_total, 0) * 100, 2) AS cumul_pourcentage,
            c.lg_FAMILLE_ID, c.lg_GROSSISTE_ID, ca.int_Q1 AS q1, ca.int_Q2 AS q2, ca.int_Q3 AS q3, ca.str_UNITE_CALCUL AS unite
        FROM Classified c
        LEFT JOIN t_classe_abc ca ON ca.str_CODE = c.classe_abc
        ORDER BY c.agg_total_price_ttc DESC, c.agg_total_quantity DESC, c.lg_FAMILLE_ID ASC;
    END IF;
END$$

-- ----------------------------- PAR QUANTITE --------------------------
CREATE PROCEDURE analyse_abc_par_quantite(
    IN p_dt_start DATE, IN p_dt_end DATE, IN p_emplacement_id VARCHAR(100),
    IN p_code_famille TEXT, IN p_code_rayon TEXT, IN p_code_grossiste TEXT
)
BEGIN
    DECLARE v_max_a DECIMAL(5,2) DEFAULT 80.00;
    DECLARE v_max_b DECIMAL(5,2) DEFAULT 95.00;
    SET v_max_a = COALESCE((SELECT dbl_SEUIL_CUMUL_MAX FROM t_classe_abc WHERE str_CODE = 'A' AND str_STATUT = 'enable' LIMIT 1), 80.00);
    SET v_max_b = COALESCE((SELECT dbl_SEUIL_CUMUL_MAX FROM t_classe_abc WHERE str_CODE = 'B' AND str_STATUT = 'enable' LIMIT 1), 95.00);

    -- plus de 3 ans : presque toutes les ventes sont lues, l'ordre choisi par MariaDB reste le plus rapide
    -- (appaul, 4 ans : 15,9 s contre 20,2 s en partant des ventes) ; meme requete, memes lignes
    IF DATEDIFF(p_dt_end, p_dt_start) > 1095 THEN
        WITH base AS (
            SELECT
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN f.lg_FAMILLE_PARENT_ID ELSE f.lg_FAMILLE_ID END AS eff_id,
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN 1 ELSE 0 END AS is_detail,
                g.qty, g.price, g.marge_line
            FROM (
                SELECT pd.lg_FAMILLE_ID AS fid, SUM(pd.int_QUANTITY) AS qty, SUM(pd.int_PRICE) AS price,
                    SUM((pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva) - (pd.prixAchat * pd.int_QUANTITY)) AS marge_line
                FROM t_preenregistrement p
                JOIN t_user u ON p.lg_USER_ID = u.lg_USER_ID
                JOIN t_preenregistrement_detail pd ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
                WHERE p.dt_UPDATED >= p_dt_start AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                  AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0
                  AND p.lg_TYPE_VENTE_ID <> '5'
                  AND (p_emplacement_id IS NULL OR p_emplacement_id = '' OR u.lg_EMPLACEMENT_ID = p_emplacement_id)
                GROUP BY pd.lg_FAMILLE_ID
            ) g
            JOIN t_famille f ON g.fid = f.lg_FAMILLE_ID
        ),
        VentesFiltrees AS (
            SELECT ef.lg_FAMILLE_ID, ef.str_NAME AS product_name, ef.int_CIP, ef.int_EAN13,
                fa.str_LIBELLE AS article_family, zg.str_LIBELLEE AS rayon, ef.str_CODE_GEO_ARTICLE AS code_geo,
                ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN AS seuil_mini, ef.int_QTE_REAPPROVISIONNEMENT AS qte_reappro,
                (SUM(CASE WHEN b.is_detail = 0 THEN b.qty ELSE 0 END)
                 + CEIL(SUM(CASE WHEN b.is_detail = 1 THEN b.qty ELSE 0 END) / COALESCE(NULLIF(ef.int_NUMBERDETAIL, 0), 1))) AS agg_total_quantity,
                SUM(b.price) AS agg_total_price_ttc, SUM(b.marge_line) AS agg_marge
            FROM base b
            JOIN t_famille ef ON ef.lg_FAMILLE_ID = b.eff_id
            LEFT JOIN t_famillearticle fa ON ef.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_zone_geographique zg ON ef.lg_ZONE_GEO_ID = zg.lg_ZONE_GEO_ID
            WHERE ef.str_STATUT = 'enable'
              AND (p_code_famille   IS NULL OR p_code_famille   = '' OR FIND_IN_SET(ef.lg_FAMILLEARTICLE_ID, p_code_famille) > 0)
              AND (p_code_rayon     IS NULL OR p_code_rayon     = '' OR FIND_IN_SET(ef.lg_ZONE_GEO_ID, p_code_rayon) > 0)
              AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR FIND_IN_SET(ef.lg_GROSSISTE_ID, p_code_grossiste) > 0)
            GROUP BY ef.lg_FAMILLE_ID, ef.str_NAME, ef.int_CIP, ef.int_EAN13, fa.str_LIBELLE, zg.str_LIBELLEE,
                     ef.str_CODE_GEO_ARTICLE, ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN, ef.int_QTE_REAPPROVISIONNEMENT, ef.int_NUMBERDETAIL
        ),
        AnalyseCumulative AS (
            SELECT vf.*, SUM(vf.agg_total_quantity) OVER () AS grand_total,
                SUM(vf.agg_total_quantity) OVER (
                    ORDER BY vf.agg_total_quantity DESC, vf.agg_total_price_ttc DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative
            FROM VentesFiltrees vf
        ),
        Classified AS (
            SELECT ac.*,
                CASE WHEN (ac.cumulative - ac.agg_total_quantity) < (ac.grand_total * v_max_a / 100) THEN 'A'
                     WHEN (ac.cumulative - ac.agg_total_quantity) < (ac.grand_total * v_max_b / 100) THEN 'B'
                     ELSE 'C' END AS classe_abc
            FROM AnalyseCumulative ac
        )
        SELECT c.int_CIP, c.int_EAN13 AS ean, c.product_name, c.classe_abc, c.article_family, c.rayon, c.code_geo,
            (SELECT fs.int_NUMBER_AVAILABLE FROM t_famille_stock fs WHERE fs.lg_FAMILLE_ID = c.lg_FAMILLE_ID
               AND fs.lg_EMPLACEMENT_ID = p_emplacement_id AND fs.str_STATUT = 'enable' LIMIT 1) AS stock_disponible,
            c.seuil_mini, c.qte_reappro, c.agg_total_quantity AS total_quantity, c.agg_total_price_ttc AS total_price_ttc,
            c.agg_marge AS marge,
            ROUND(c.agg_total_quantity / NULLIF(c.grand_total, 0) * 100, 2) AS part_pourcentage,
            ROUND(c.cumulative / NULLIF(c.grand_total, 0) * 100, 2) AS cumul_pourcentage,
            c.lg_FAMILLE_ID, c.lg_GROSSISTE_ID, ca.int_Q1 AS q1, ca.int_Q2 AS q2, ca.int_Q3 AS q3, ca.str_UNITE_CALCUL AS unite
        FROM Classified c
        LEFT JOIN t_classe_abc ca ON ca.str_CODE = c.classe_abc
        ORDER BY c.agg_total_quantity DESC, c.agg_total_price_ttc DESC, c.lg_FAMILLE_ID ASC;
    ELSE
        WITH base AS (
            SELECT
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN f.lg_FAMILLE_PARENT_ID ELSE f.lg_FAMILLE_ID END AS eff_id,
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN 1 ELSE 0 END AS is_detail,
                g.qty, g.price, g.marge_line
            FROM (
                SELECT STRAIGHT_JOIN pd.lg_FAMILLE_ID AS fid, SUM(pd.int_QUANTITY) AS qty, SUM(pd.int_PRICE) AS price,
                    SUM((pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva) - (pd.prixAchat * pd.int_QUANTITY)) AS marge_line
                FROM t_preenregistrement p
                JOIN t_user u ON p.lg_USER_ID = u.lg_USER_ID
                JOIN t_preenregistrement_detail pd ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
                WHERE p.dt_UPDATED >= p_dt_start AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                  AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0
                  AND p.lg_TYPE_VENTE_ID <> '5'
                  AND (p_emplacement_id IS NULL OR p_emplacement_id = '' OR u.lg_EMPLACEMENT_ID = p_emplacement_id)
                GROUP BY pd.lg_FAMILLE_ID
            ) g
            JOIN t_famille f ON g.fid = f.lg_FAMILLE_ID
        ),
        VentesFiltrees AS (
            SELECT ef.lg_FAMILLE_ID, ef.str_NAME AS product_name, ef.int_CIP, ef.int_EAN13,
                fa.str_LIBELLE AS article_family, zg.str_LIBELLEE AS rayon, ef.str_CODE_GEO_ARTICLE AS code_geo,
                ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN AS seuil_mini, ef.int_QTE_REAPPROVISIONNEMENT AS qte_reappro,
                (SUM(CASE WHEN b.is_detail = 0 THEN b.qty ELSE 0 END)
                 + CEIL(SUM(CASE WHEN b.is_detail = 1 THEN b.qty ELSE 0 END) / COALESCE(NULLIF(ef.int_NUMBERDETAIL, 0), 1))) AS agg_total_quantity,
                SUM(b.price) AS agg_total_price_ttc, SUM(b.marge_line) AS agg_marge
            FROM base b
            JOIN t_famille ef ON ef.lg_FAMILLE_ID = b.eff_id
            LEFT JOIN t_famillearticle fa ON ef.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_zone_geographique zg ON ef.lg_ZONE_GEO_ID = zg.lg_ZONE_GEO_ID
            WHERE ef.str_STATUT = 'enable'
              AND (p_code_famille   IS NULL OR p_code_famille   = '' OR FIND_IN_SET(ef.lg_FAMILLEARTICLE_ID, p_code_famille) > 0)
              AND (p_code_rayon     IS NULL OR p_code_rayon     = '' OR FIND_IN_SET(ef.lg_ZONE_GEO_ID, p_code_rayon) > 0)
              AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR FIND_IN_SET(ef.lg_GROSSISTE_ID, p_code_grossiste) > 0)
            GROUP BY ef.lg_FAMILLE_ID, ef.str_NAME, ef.int_CIP, ef.int_EAN13, fa.str_LIBELLE, zg.str_LIBELLEE,
                     ef.str_CODE_GEO_ARTICLE, ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN, ef.int_QTE_REAPPROVISIONNEMENT, ef.int_NUMBERDETAIL
        ),
        AnalyseCumulative AS (
            SELECT vf.*, SUM(vf.agg_total_quantity) OVER () AS grand_total,
                SUM(vf.agg_total_quantity) OVER (
                    ORDER BY vf.agg_total_quantity DESC, vf.agg_total_price_ttc DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative
            FROM VentesFiltrees vf
        ),
        Classified AS (
            SELECT ac.*,
                CASE WHEN (ac.cumulative - ac.agg_total_quantity) < (ac.grand_total * v_max_a / 100) THEN 'A'
                     WHEN (ac.cumulative - ac.agg_total_quantity) < (ac.grand_total * v_max_b / 100) THEN 'B'
                     ELSE 'C' END AS classe_abc
            FROM AnalyseCumulative ac
        )
        SELECT c.int_CIP, c.int_EAN13 AS ean, c.product_name, c.classe_abc, c.article_family, c.rayon, c.code_geo,
            (SELECT fs.int_NUMBER_AVAILABLE FROM t_famille_stock fs WHERE fs.lg_FAMILLE_ID = c.lg_FAMILLE_ID
               AND fs.lg_EMPLACEMENT_ID = p_emplacement_id AND fs.str_STATUT = 'enable' LIMIT 1) AS stock_disponible,
            c.seuil_mini, c.qte_reappro, c.agg_total_quantity AS total_quantity, c.agg_total_price_ttc AS total_price_ttc,
            c.agg_marge AS marge,
            ROUND(c.agg_total_quantity / NULLIF(c.grand_total, 0) * 100, 2) AS part_pourcentage,
            ROUND(c.cumulative / NULLIF(c.grand_total, 0) * 100, 2) AS cumul_pourcentage,
            c.lg_FAMILLE_ID, c.lg_GROSSISTE_ID, ca.int_Q1 AS q1, ca.int_Q2 AS q2, ca.int_Q3 AS q3, ca.str_UNITE_CALCUL AS unite
        FROM Classified c
        LEFT JOIN t_classe_abc ca ON ca.str_CODE = c.classe_abc
        ORDER BY c.agg_total_quantity DESC, c.agg_total_price_ttc DESC, c.lg_FAMILLE_ID ASC;
    END IF;
END$$

-- ------------------------------- PAR MARGE ---------------------------
CREATE PROCEDURE analyse_abc_par_marge(
    IN p_dt_start DATE, IN p_dt_end DATE, IN p_emplacement_id VARCHAR(100),
    IN p_code_famille TEXT, IN p_code_rayon TEXT, IN p_code_grossiste TEXT
)
BEGIN
    DECLARE v_max_a DECIMAL(5,2) DEFAULT 80.00;
    DECLARE v_max_b DECIMAL(5,2) DEFAULT 95.00;
    SET v_max_a = COALESCE((SELECT dbl_SEUIL_CUMUL_MAX FROM t_classe_abc WHERE str_CODE = 'A' AND str_STATUT = 'enable' LIMIT 1), 80.00);
    SET v_max_b = COALESCE((SELECT dbl_SEUIL_CUMUL_MAX FROM t_classe_abc WHERE str_CODE = 'B' AND str_STATUT = 'enable' LIMIT 1), 95.00);

    -- plus de 3 ans : presque toutes les ventes sont lues, l'ordre choisi par MariaDB reste le plus rapide
    -- (appaul, 4 ans : 15,9 s contre 20,2 s en partant des ventes) ; meme requete, memes lignes
    IF DATEDIFF(p_dt_end, p_dt_start) > 1095 THEN
        WITH base AS (
            SELECT
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN f.lg_FAMILLE_PARENT_ID ELSE f.lg_FAMILLE_ID END AS eff_id,
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN 1 ELSE 0 END AS is_detail,
                g.qty, g.price, g.marge_line
            FROM (
                SELECT pd.lg_FAMILLE_ID AS fid, SUM(pd.int_QUANTITY) AS qty, SUM(pd.int_PRICE) AS price,
                    SUM((pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva) - (pd.prixAchat * pd.int_QUANTITY)) AS marge_line
                FROM t_preenregistrement p
                JOIN t_user u ON p.lg_USER_ID = u.lg_USER_ID
                JOIN t_preenregistrement_detail pd ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
                WHERE p.dt_UPDATED >= p_dt_start AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                  AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0
                  AND p.lg_TYPE_VENTE_ID <> '5'
                  AND (p_emplacement_id IS NULL OR p_emplacement_id = '' OR u.lg_EMPLACEMENT_ID = p_emplacement_id)
                GROUP BY pd.lg_FAMILLE_ID
            ) g
            JOIN t_famille f ON g.fid = f.lg_FAMILLE_ID
        ),
        VentesFiltrees AS (
            SELECT ef.lg_FAMILLE_ID, ef.str_NAME AS product_name, ef.int_CIP, ef.int_EAN13,
                fa.str_LIBELLE AS article_family, zg.str_LIBELLEE AS rayon, ef.str_CODE_GEO_ARTICLE AS code_geo,
                ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN AS seuil_mini, ef.int_QTE_REAPPROVISIONNEMENT AS qte_reappro,
                (SUM(CASE WHEN b.is_detail = 0 THEN b.qty ELSE 0 END)
                 + CEIL(SUM(CASE WHEN b.is_detail = 1 THEN b.qty ELSE 0 END) / COALESCE(NULLIF(ef.int_NUMBERDETAIL, 0), 1))) AS agg_total_quantity,
                SUM(b.price) AS agg_total_price_ttc, SUM(b.marge_line) AS agg_marge
            FROM base b
            JOIN t_famille ef ON ef.lg_FAMILLE_ID = b.eff_id
            LEFT JOIN t_famillearticle fa ON ef.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_zone_geographique zg ON ef.lg_ZONE_GEO_ID = zg.lg_ZONE_GEO_ID
            WHERE ef.str_STATUT = 'enable'
              AND (p_code_famille   IS NULL OR p_code_famille   = '' OR FIND_IN_SET(ef.lg_FAMILLEARTICLE_ID, p_code_famille) > 0)
              AND (p_code_rayon     IS NULL OR p_code_rayon     = '' OR FIND_IN_SET(ef.lg_ZONE_GEO_ID, p_code_rayon) > 0)
              AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR FIND_IN_SET(ef.lg_GROSSISTE_ID, p_code_grossiste) > 0)
            GROUP BY ef.lg_FAMILLE_ID, ef.str_NAME, ef.int_CIP, ef.int_EAN13, fa.str_LIBELLE, zg.str_LIBELLEE,
                     ef.str_CODE_GEO_ARTICLE, ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN, ef.int_QTE_REAPPROVISIONNEMENT, ef.int_NUMBERDETAIL
        ),
        AnalyseCumulative AS (
            SELECT vf.*, SUM(vf.agg_marge) OVER () AS grand_total,
                SUM(vf.agg_marge) OVER (
                    ORDER BY vf.agg_marge DESC, vf.agg_total_quantity DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative
            FROM VentesFiltrees vf
        ),
        Classified AS (
            SELECT ac.*,
                CASE WHEN (ac.cumulative - ac.agg_marge) < (ac.grand_total * v_max_a / 100) THEN 'A'
                     WHEN (ac.cumulative - ac.agg_marge) < (ac.grand_total * v_max_b / 100) THEN 'B'
                     ELSE 'C' END AS classe_abc
            FROM AnalyseCumulative ac
        )
        SELECT c.int_CIP, c.int_EAN13 AS ean, c.product_name, c.classe_abc, c.article_family, c.rayon, c.code_geo,
            (SELECT fs.int_NUMBER_AVAILABLE FROM t_famille_stock fs WHERE fs.lg_FAMILLE_ID = c.lg_FAMILLE_ID
               AND fs.lg_EMPLACEMENT_ID = p_emplacement_id AND fs.str_STATUT = 'enable' LIMIT 1) AS stock_disponible,
            c.seuil_mini, c.qte_reappro, c.agg_total_quantity AS total_quantity, c.agg_total_price_ttc AS total_price_ttc,
            c.agg_marge AS marge,
            ROUND(c.agg_marge / NULLIF(c.grand_total, 0) * 100, 2) AS part_pourcentage,
            ROUND(c.cumulative / NULLIF(c.grand_total, 0) * 100, 2) AS cumul_pourcentage,
            c.lg_FAMILLE_ID, c.lg_GROSSISTE_ID, ca.int_Q1 AS q1, ca.int_Q2 AS q2, ca.int_Q3 AS q3, ca.str_UNITE_CALCUL AS unite
        FROM Classified c
        LEFT JOIN t_classe_abc ca ON ca.str_CODE = c.classe_abc
        ORDER BY c.agg_marge DESC, c.agg_total_quantity DESC, c.lg_FAMILLE_ID ASC;
    ELSE
        WITH base AS (
            SELECT
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN f.lg_FAMILLE_PARENT_ID ELSE f.lg_FAMILLE_ID END AS eff_id,
                CASE WHEN f.bool_DECONDITIONNE = 1 AND f.lg_FAMILLE_PARENT_ID IS NOT NULL AND f.lg_FAMILLE_PARENT_ID <> ''
                     THEN 1 ELSE 0 END AS is_detail,
                g.qty, g.price, g.marge_line
            FROM (
                SELECT STRAIGHT_JOIN pd.lg_FAMILLE_ID AS fid, SUM(pd.int_QUANTITY) AS qty, SUM(pd.int_PRICE) AS price,
                    SUM((pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva) - (pd.prixAchat * pd.int_QUANTITY)) AS marge_line
                FROM t_preenregistrement p
                JOIN t_user u ON p.lg_USER_ID = u.lg_USER_ID
                JOIN t_preenregistrement_detail pd ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
                WHERE p.dt_UPDATED >= p_dt_start AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                  AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0
                  AND p.lg_TYPE_VENTE_ID <> '5'
                  AND (p_emplacement_id IS NULL OR p_emplacement_id = '' OR u.lg_EMPLACEMENT_ID = p_emplacement_id)
                GROUP BY pd.lg_FAMILLE_ID
            ) g
            JOIN t_famille f ON g.fid = f.lg_FAMILLE_ID
        ),
        VentesFiltrees AS (
            SELECT ef.lg_FAMILLE_ID, ef.str_NAME AS product_name, ef.int_CIP, ef.int_EAN13,
                fa.str_LIBELLE AS article_family, zg.str_LIBELLEE AS rayon, ef.str_CODE_GEO_ARTICLE AS code_geo,
                ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN AS seuil_mini, ef.int_QTE_REAPPROVISIONNEMENT AS qte_reappro,
                (SUM(CASE WHEN b.is_detail = 0 THEN b.qty ELSE 0 END)
                 + CEIL(SUM(CASE WHEN b.is_detail = 1 THEN b.qty ELSE 0 END) / COALESCE(NULLIF(ef.int_NUMBERDETAIL, 0), 1))) AS agg_total_quantity,
                SUM(b.price) AS agg_total_price_ttc, SUM(b.marge_line) AS agg_marge
            FROM base b
            JOIN t_famille ef ON ef.lg_FAMILLE_ID = b.eff_id
            LEFT JOIN t_famillearticle fa ON ef.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_zone_geographique zg ON ef.lg_ZONE_GEO_ID = zg.lg_ZONE_GEO_ID
            WHERE ef.str_STATUT = 'enable'
              AND (p_code_famille   IS NULL OR p_code_famille   = '' OR FIND_IN_SET(ef.lg_FAMILLEARTICLE_ID, p_code_famille) > 0)
              AND (p_code_rayon     IS NULL OR p_code_rayon     = '' OR FIND_IN_SET(ef.lg_ZONE_GEO_ID, p_code_rayon) > 0)
              AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR FIND_IN_SET(ef.lg_GROSSISTE_ID, p_code_grossiste) > 0)
            GROUP BY ef.lg_FAMILLE_ID, ef.str_NAME, ef.int_CIP, ef.int_EAN13, fa.str_LIBELLE, zg.str_LIBELLEE,
                     ef.str_CODE_GEO_ARTICLE, ef.lg_GROSSISTE_ID, ef.int_SEUIL_MIN, ef.int_QTE_REAPPROVISIONNEMENT, ef.int_NUMBERDETAIL
        ),
        AnalyseCumulative AS (
            SELECT vf.*, SUM(vf.agg_marge) OVER () AS grand_total,
                SUM(vf.agg_marge) OVER (
                    ORDER BY vf.agg_marge DESC, vf.agg_total_quantity DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative
            FROM VentesFiltrees vf
        ),
        Classified AS (
            SELECT ac.*,
                CASE WHEN (ac.cumulative - ac.agg_marge) < (ac.grand_total * v_max_a / 100) THEN 'A'
                     WHEN (ac.cumulative - ac.agg_marge) < (ac.grand_total * v_max_b / 100) THEN 'B'
                     ELSE 'C' END AS classe_abc
            FROM AnalyseCumulative ac
        )
        SELECT c.int_CIP, c.int_EAN13 AS ean, c.product_name, c.classe_abc, c.article_family, c.rayon, c.code_geo,
            (SELECT fs.int_NUMBER_AVAILABLE FROM t_famille_stock fs WHERE fs.lg_FAMILLE_ID = c.lg_FAMILLE_ID
               AND fs.lg_EMPLACEMENT_ID = p_emplacement_id AND fs.str_STATUT = 'enable' LIMIT 1) AS stock_disponible,
            c.seuil_mini, c.qte_reappro, c.agg_total_quantity AS total_quantity, c.agg_total_price_ttc AS total_price_ttc,
            c.agg_marge AS marge,
            ROUND(c.agg_marge / NULLIF(c.grand_total, 0) * 100, 2) AS part_pourcentage,
            ROUND(c.cumulative / NULLIF(c.grand_total, 0) * 100, 2) AS cumul_pourcentage,
            c.lg_FAMILLE_ID, c.lg_GROSSISTE_ID, ca.int_Q1 AS q1, ca.int_Q2 AS q2, ca.int_Q3 AS q3, ca.str_UNITE_CALCUL AS unite
        FROM Classified c
        LEFT JOIN t_classe_abc ca ON ca.str_CODE = c.classe_abc
        ORDER BY c.agg_marge DESC, c.agg_total_quantity DESC, c.lg_FAMILLE_ID ASC;
    END IF;
END$$

DELIMITER ;

DROP PROCEDURE IF EXISTS analyse_20_80_par_quantite;
DROP PROCEDURE IF EXISTS analyse_20_80_par_ca;
DROP PROCEDURE IF EXISTS analyse_20_80_par_marge;

DELIMITER $$

CREATE PROCEDURE analyse_20_80_par_quantite(
    IN p_dt_start DATE,
    IN p_dt_end DATE,
    IN p_emplacement_id VARCHAR(100),
    IN p_code_famille VARCHAR(100),
    IN p_code_rayon VARCHAR(100),
    IN p_code_grossiste VARCHAR(100)
)
BEGIN
    -- plus de 3 ans : presque toutes les ventes sont lues, l'ordre choisi par MariaDB reste le plus rapide
    -- (appaul, 4 ans : 15,9 s contre 20,2 s en partant des ventes) ; meme requete, memes lignes
    IF DATEDIFF(p_dt_end, p_dt_start) > 1095 THEN
    WITH VentesFiltrees AS (
            SELECT
                f.lg_FAMILLE_ID,
                f.str_NAME AS product_name,
                fa.str_LIBELLE AS article_family,
                f.int_CIP,
                g.lg_GROSSISTE_ID,
                SUM(pd.int_QUANTITY) AS agg_total_quantity,
                SUM(pd.int_PRICE) AS agg_total_price_ttc,
                (SUM(pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva)
                    - SUM(pd.prixAchat * pd.int_QUANTITY)) AS agg_marge
            FROM t_preenregistrement p
            JOIN t_user u
                ON p.lg_USER_ID = u.lg_USER_ID
            JOIN t_preenregistrement_detail pd
                ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
            JOIN t_famille f
                ON pd.lg_FAMILLE_ID = f.lg_FAMILLE_ID
            LEFT JOIN t_famillearticle fa
                ON f.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_grossiste g
                ON f.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID
            WHERE
                p.dt_UPDATED >= p_dt_start
                AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                AND p.str_STATUT = 'is_Closed'
                AND p.b_IS_CANCEL = 0
                AND p.int_PRICE > 0
                AND p.lg_TYPE_VENTE_ID <> '5'
                AND u.lg_EMPLACEMENT_ID = p_emplacement_id
                AND f.str_STATUT = 'enable'
                AND (p_code_famille IS NULL OR p_code_famille = '' OR f.lg_FAMILLEARTICLE_ID = p_code_famille)
                AND (p_code_rayon IS NULL OR p_code_rayon = '' OR f.lg_ZONE_GEO_ID = p_code_rayon)
                AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR f.lg_GROSSISTE_ID = p_code_grossiste)
            GROUP BY
                f.lg_FAMILLE_ID, f.str_NAME, fa.str_LIBELLE, f.int_CIP, g.lg_GROSSISTE_ID
        ),
        AnalyseCumulative AS (
            SELECT
                vf.*,
                SUM(vf.agg_total_quantity) OVER () AS grand_total_quantity,
                SUM(vf.agg_total_quantity) OVER (
                    ORDER BY vf.agg_total_quantity DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative_quantity
            FROM VentesFiltrees vf
        )
        SELECT
            ac.int_CIP,
            ac.product_name,
            ac.agg_total_price_ttc AS total_price_ttc,
            ac.agg_total_quantity AS total_quantity,
            ac.lg_FAMILLE_ID,
            ac.lg_GROSSISTE_ID,
            ac.article_family,
            ac.agg_marge AS marge,
            (
                SELECT fs.int_NUMBER_AVAILABLE
                FROM t_famille_stock fs
                WHERE fs.lg_FAMILLE_ID = ac.lg_FAMILLE_ID
                  AND fs.lg_EMPLACEMENT_ID = p_emplacement_id
                  AND fs.str_STATUT = 'enable'
                LIMIT 1
            ) AS stock_disponible
        FROM AnalyseCumulative ac
        WHERE ac.cumulative_quantity <= (ac.grand_total_quantity * 0.8)
        ORDER BY ac.agg_total_quantity DESC, ac.lg_FAMILLE_ID ASC;
    ELSE
    WITH VentesFiltrees AS (
            SELECT STRAIGHT_JOIN
                f.lg_FAMILLE_ID,
                f.str_NAME AS product_name,
                fa.str_LIBELLE AS article_family,
                f.int_CIP,
                g.lg_GROSSISTE_ID,
                SUM(pd.int_QUANTITY) AS agg_total_quantity,
                SUM(pd.int_PRICE) AS agg_total_price_ttc,
                (SUM(pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva)
                    - SUM(pd.prixAchat * pd.int_QUANTITY)) AS agg_marge
            FROM t_preenregistrement p
            JOIN t_user u
                ON p.lg_USER_ID = u.lg_USER_ID
            JOIN t_preenregistrement_detail pd
                ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
            JOIN t_famille f
                ON pd.lg_FAMILLE_ID = f.lg_FAMILLE_ID
            LEFT JOIN t_famillearticle fa
                ON f.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_grossiste g
                ON f.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID
            WHERE
                p.dt_UPDATED >= p_dt_start
                AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                AND p.str_STATUT = 'is_Closed'
                AND p.b_IS_CANCEL = 0
                AND p.int_PRICE > 0
                AND p.lg_TYPE_VENTE_ID <> '5'
                AND u.lg_EMPLACEMENT_ID = p_emplacement_id
                AND f.str_STATUT = 'enable'
                AND (p_code_famille IS NULL OR p_code_famille = '' OR f.lg_FAMILLEARTICLE_ID = p_code_famille)
                AND (p_code_rayon IS NULL OR p_code_rayon = '' OR f.lg_ZONE_GEO_ID = p_code_rayon)
                AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR f.lg_GROSSISTE_ID = p_code_grossiste)
            GROUP BY
                f.lg_FAMILLE_ID, f.str_NAME, fa.str_LIBELLE, f.int_CIP, g.lg_GROSSISTE_ID
        ),
        AnalyseCumulative AS (
            SELECT
                vf.*,
                SUM(vf.agg_total_quantity) OVER () AS grand_total_quantity,
                SUM(vf.agg_total_quantity) OVER (
                    ORDER BY vf.agg_total_quantity DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative_quantity
            FROM VentesFiltrees vf
        )
        SELECT
            ac.int_CIP,
            ac.product_name,
            ac.agg_total_price_ttc AS total_price_ttc,
            ac.agg_total_quantity AS total_quantity,
            ac.lg_FAMILLE_ID,
            ac.lg_GROSSISTE_ID,
            ac.article_family,
            ac.agg_marge AS marge,
            (
                SELECT fs.int_NUMBER_AVAILABLE
                FROM t_famille_stock fs
                WHERE fs.lg_FAMILLE_ID = ac.lg_FAMILLE_ID
                  AND fs.lg_EMPLACEMENT_ID = p_emplacement_id
                  AND fs.str_STATUT = 'enable'
                LIMIT 1
            ) AS stock_disponible
        FROM AnalyseCumulative ac
        WHERE ac.cumulative_quantity <= (ac.grand_total_quantity * 0.8)
        ORDER BY ac.agg_total_quantity DESC, ac.lg_FAMILLE_ID ASC;
    END IF;
END$$

CREATE PROCEDURE analyse_20_80_par_ca(
    IN p_dt_start DATE,
    IN p_dt_end DATE,
    IN p_emplacement_id VARCHAR(100),
    IN p_code_famille VARCHAR(100),
    IN p_code_rayon VARCHAR(100),
    IN p_code_grossiste VARCHAR(100)
)
BEGIN
    -- plus de 3 ans : presque toutes les ventes sont lues, l'ordre choisi par MariaDB reste le plus rapide
    -- (appaul, 4 ans : 15,9 s contre 20,2 s en partant des ventes) ; meme requete, memes lignes
    IF DATEDIFF(p_dt_end, p_dt_start) > 1095 THEN
    WITH VentesFiltrees AS (
            SELECT
                f.lg_FAMILLE_ID,
                f.str_NAME AS product_name,
                fa.str_LIBELLE AS article_family,
                f.int_CIP,
                g.lg_GROSSISTE_ID,
                SUM(pd.int_QUANTITY) AS agg_total_quantity,
                SUM(pd.int_PRICE) AS agg_total_price_ttc,
                (SUM(pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva)
                    - SUM(pd.prixAchat * pd.int_QUANTITY)) AS agg_marge
            FROM t_preenregistrement p
            JOIN t_user u
                ON p.lg_USER_ID = u.lg_USER_ID
            JOIN t_preenregistrement_detail pd
                ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
            JOIN t_famille f
                ON pd.lg_FAMILLE_ID = f.lg_FAMILLE_ID
            LEFT JOIN t_famillearticle fa
                ON f.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_grossiste g
                ON f.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID
            WHERE
                p.dt_UPDATED >= p_dt_start
                AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                AND p.str_STATUT = 'is_Closed'
                AND p.b_IS_CANCEL = 0
                AND p.int_PRICE > 0
                AND p.lg_TYPE_VENTE_ID <> '5'
                AND u.lg_EMPLACEMENT_ID = p_emplacement_id
                AND f.str_STATUT = 'enable'
                AND (p_code_famille IS NULL OR p_code_famille = '' OR f.lg_FAMILLEARTICLE_ID = p_code_famille)
                AND (p_code_rayon IS NULL OR p_code_rayon = '' OR f.lg_ZONE_GEO_ID = p_code_rayon)
                AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR f.lg_GROSSISTE_ID = p_code_grossiste)
            GROUP BY
                f.lg_FAMILLE_ID, f.str_NAME, fa.str_LIBELLE, f.int_CIP, g.lg_GROSSISTE_ID
        ),
        AnalyseCumulative AS (
            SELECT
                vf.*,
                SUM(vf.agg_total_price_ttc) OVER () AS grand_total_price,
                SUM(vf.agg_total_price_ttc) OVER (
                    ORDER BY vf.agg_total_price_ttc DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative_price
            FROM VentesFiltrees vf
        )
        SELECT
            ac.int_CIP,
            ac.product_name,
            ac.agg_total_price_ttc AS total_price_ttc,
            ac.agg_total_quantity AS total_quantity,
            ac.lg_FAMILLE_ID,
            ac.lg_GROSSISTE_ID,
            ac.article_family,
            ac.agg_marge AS marge,
            (
                SELECT fs.int_NUMBER_AVAILABLE
                FROM t_famille_stock fs
                WHERE fs.lg_FAMILLE_ID = ac.lg_FAMILLE_ID
                  AND fs.lg_EMPLACEMENT_ID = p_emplacement_id
                  AND fs.str_STATUT = 'enable'
                LIMIT 1
            ) AS stock_disponible
        FROM AnalyseCumulative ac
        WHERE ac.cumulative_price <= (ac.grand_total_price * 0.8)
        ORDER BY ac.agg_total_price_ttc DESC, ac.lg_FAMILLE_ID ASC;
    ELSE
    WITH VentesFiltrees AS (
            SELECT STRAIGHT_JOIN
                f.lg_FAMILLE_ID,
                f.str_NAME AS product_name,
                fa.str_LIBELLE AS article_family,
                f.int_CIP,
                g.lg_GROSSISTE_ID,
                SUM(pd.int_QUANTITY) AS agg_total_quantity,
                SUM(pd.int_PRICE) AS agg_total_price_ttc,
                (SUM(pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva)
                    - SUM(pd.prixAchat * pd.int_QUANTITY)) AS agg_marge
            FROM t_preenregistrement p
            JOIN t_user u
                ON p.lg_USER_ID = u.lg_USER_ID
            JOIN t_preenregistrement_detail pd
                ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
            JOIN t_famille f
                ON pd.lg_FAMILLE_ID = f.lg_FAMILLE_ID
            LEFT JOIN t_famillearticle fa
                ON f.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_grossiste g
                ON f.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID
            WHERE
                p.dt_UPDATED >= p_dt_start
                AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                AND p.str_STATUT = 'is_Closed'
                AND p.b_IS_CANCEL = 0
                AND p.int_PRICE > 0
                AND p.lg_TYPE_VENTE_ID <> '5'
                AND u.lg_EMPLACEMENT_ID = p_emplacement_id
                AND f.str_STATUT = 'enable'
                AND (p_code_famille IS NULL OR p_code_famille = '' OR f.lg_FAMILLEARTICLE_ID = p_code_famille)
                AND (p_code_rayon IS NULL OR p_code_rayon = '' OR f.lg_ZONE_GEO_ID = p_code_rayon)
                AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR f.lg_GROSSISTE_ID = p_code_grossiste)
            GROUP BY
                f.lg_FAMILLE_ID, f.str_NAME, fa.str_LIBELLE, f.int_CIP, g.lg_GROSSISTE_ID
        ),
        AnalyseCumulative AS (
            SELECT
                vf.*,
                SUM(vf.agg_total_price_ttc) OVER () AS grand_total_price,
                SUM(vf.agg_total_price_ttc) OVER (
                    ORDER BY vf.agg_total_price_ttc DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative_price
            FROM VentesFiltrees vf
        )
        SELECT
            ac.int_CIP,
            ac.product_name,
            ac.agg_total_price_ttc AS total_price_ttc,
            ac.agg_total_quantity AS total_quantity,
            ac.lg_FAMILLE_ID,
            ac.lg_GROSSISTE_ID,
            ac.article_family,
            ac.agg_marge AS marge,
            (
                SELECT fs.int_NUMBER_AVAILABLE
                FROM t_famille_stock fs
                WHERE fs.lg_FAMILLE_ID = ac.lg_FAMILLE_ID
                  AND fs.lg_EMPLACEMENT_ID = p_emplacement_id
                  AND fs.str_STATUT = 'enable'
                LIMIT 1
            ) AS stock_disponible
        FROM AnalyseCumulative ac
        WHERE ac.cumulative_price <= (ac.grand_total_price * 0.8)
        ORDER BY ac.agg_total_price_ttc DESC, ac.lg_FAMILLE_ID ASC;
    END IF;
END$$

CREATE PROCEDURE analyse_20_80_par_marge(
    IN p_dt_start DATE,
    IN p_dt_end DATE,
    IN p_emplacement_id VARCHAR(100),
    IN p_code_famille VARCHAR(100),
    IN p_code_rayon VARCHAR(100),
    IN p_code_grossiste VARCHAR(100)
)
BEGIN
    -- plus de 3 ans : presque toutes les ventes sont lues, l'ordre choisi par MariaDB reste le plus rapide
    -- (appaul, 4 ans : 15,9 s contre 20,2 s en partant des ventes) ; meme requete, memes lignes
    IF DATEDIFF(p_dt_end, p_dt_start) > 1095 THEN
    WITH VentesFiltrees AS (
            SELECT
                f.lg_FAMILLE_ID,
                f.str_NAME AS product_name,
                fa.str_LIBELLE AS article_family,
                f.int_CIP,
                g.lg_GROSSISTE_ID,
                SUM(pd.int_QUANTITY) AS agg_total_quantity,
                SUM(pd.int_PRICE) AS agg_total_price_ttc,
                (SUM(pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva)
                    - SUM(pd.prixAchat * pd.int_QUANTITY)) AS agg_marge
            FROM t_preenregistrement p
            JOIN t_user u
                ON p.lg_USER_ID = u.lg_USER_ID
            JOIN t_preenregistrement_detail pd
                ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
            JOIN t_famille f
                ON pd.lg_FAMILLE_ID = f.lg_FAMILLE_ID
            LEFT JOIN t_famillearticle fa
                ON f.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_grossiste g
                ON f.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID
            WHERE
                p.dt_UPDATED >= p_dt_start
                AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                AND p.str_STATUT = 'is_Closed'
                AND p.b_IS_CANCEL = 0
                AND p.int_PRICE > 0
                AND p.lg_TYPE_VENTE_ID <> '5'
                AND u.lg_EMPLACEMENT_ID = p_emplacement_id
                AND f.str_STATUT = 'enable'
                AND (p_code_famille IS NULL OR p_code_famille = '' OR f.lg_FAMILLEARTICLE_ID = p_code_famille)
                AND (p_code_rayon IS NULL OR p_code_rayon = '' OR f.lg_ZONE_GEO_ID = p_code_rayon)
                AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR f.lg_GROSSISTE_ID = p_code_grossiste)
            GROUP BY
                f.lg_FAMILLE_ID, f.str_NAME, fa.str_LIBELLE, f.int_CIP, g.lg_GROSSISTE_ID
        ),
        AnalyseCumulative AS (
            SELECT
                vf.*,
                SUM(vf.agg_marge) OVER () AS grand_total_marge,
                SUM(vf.agg_marge) OVER (
                    ORDER BY vf.agg_marge DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative_marge
            FROM VentesFiltrees vf
        )
        SELECT
            ac.int_CIP,
            ac.product_name,
            ac.agg_total_price_ttc AS total_price_ttc,
            ac.agg_total_quantity AS total_quantity,
            ac.lg_FAMILLE_ID,
            ac.lg_GROSSISTE_ID,
            ac.article_family,
            ac.agg_marge AS marge,
            (
                SELECT fs.int_NUMBER_AVAILABLE
                FROM t_famille_stock fs
                WHERE fs.lg_FAMILLE_ID = ac.lg_FAMILLE_ID
                  AND fs.lg_EMPLACEMENT_ID = p_emplacement_id
                  AND fs.str_STATUT = 'enable'
                LIMIT 1
            ) AS stock_disponible
        FROM AnalyseCumulative ac
        WHERE ac.cumulative_marge <= (ac.grand_total_marge * 0.8)
        ORDER BY ac.agg_marge DESC, ac.lg_FAMILLE_ID ASC;
    ELSE
    WITH VentesFiltrees AS (
            SELECT STRAIGHT_JOIN
                f.lg_FAMILLE_ID,
                f.str_NAME AS product_name,
                fa.str_LIBELLE AS article_family,
                f.int_CIP,
                g.lg_GROSSISTE_ID,
                SUM(pd.int_QUANTITY) AS agg_total_quantity,
                SUM(pd.int_PRICE) AS agg_total_price_ttc,
                (SUM(pd.int_PRICE - pd.int_PRICE_REMISE - pd.montantTva)
                    - SUM(pd.prixAchat * pd.int_QUANTITY)) AS agg_marge
            FROM t_preenregistrement p
            JOIN t_user u
                ON p.lg_USER_ID = u.lg_USER_ID
            JOIN t_preenregistrement_detail pd
                ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
            JOIN t_famille f
                ON pd.lg_FAMILLE_ID = f.lg_FAMILLE_ID
            LEFT JOIN t_famillearticle fa
                ON f.lg_FAMILLEARTICLE_ID = fa.lg_FAMILLEARTICLE_ID
            LEFT JOIN t_grossiste g
                ON f.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID
            WHERE
                p.dt_UPDATED >= p_dt_start
                AND p.dt_UPDATED < DATE_ADD(p_dt_end, INTERVAL 1 DAY)
                AND p.str_STATUT = 'is_Closed'
                AND p.b_IS_CANCEL = 0
                AND p.int_PRICE > 0
                AND p.lg_TYPE_VENTE_ID <> '5'
                AND u.lg_EMPLACEMENT_ID = p_emplacement_id
                AND f.str_STATUT = 'enable'
                AND (p_code_famille IS NULL OR p_code_famille = '' OR f.lg_FAMILLEARTICLE_ID = p_code_famille)
                AND (p_code_rayon IS NULL OR p_code_rayon = '' OR f.lg_ZONE_GEO_ID = p_code_rayon)
                AND (p_code_grossiste IS NULL OR p_code_grossiste = '' OR f.lg_GROSSISTE_ID = p_code_grossiste)
            GROUP BY
                f.lg_FAMILLE_ID, f.str_NAME, fa.str_LIBELLE, f.int_CIP, g.lg_GROSSISTE_ID
        ),
        AnalyseCumulative AS (
            SELECT
                vf.*,
                SUM(vf.agg_marge) OVER () AS grand_total_marge,
                SUM(vf.agg_marge) OVER (
                    ORDER BY vf.agg_marge DESC, vf.lg_FAMILLE_ID ASC
                    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
                ) AS cumulative_marge
            FROM VentesFiltrees vf
        )
        SELECT
            ac.int_CIP,
            ac.product_name,
            ac.agg_total_price_ttc AS total_price_ttc,
            ac.agg_total_quantity AS total_quantity,
            ac.lg_FAMILLE_ID,
            ac.lg_GROSSISTE_ID,
            ac.article_family,
            ac.agg_marge AS marge,
            (
                SELECT fs.int_NUMBER_AVAILABLE
                FROM t_famille_stock fs
                WHERE fs.lg_FAMILLE_ID = ac.lg_FAMILLE_ID
                  AND fs.lg_EMPLACEMENT_ID = p_emplacement_id
                  AND fs.str_STATUT = 'enable'
                LIMIT 1
            ) AS stock_disponible
        FROM AnalyseCumulative ac
        WHERE ac.cumulative_marge <= (ac.grand_total_marge * 0.8)
        ORDER BY ac.agg_marge DESC, ac.lg_FAMILLE_ID ASC;
    END IF;
END$$

DELIMITER ;
