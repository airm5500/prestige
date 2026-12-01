-- =====================================================================
-- CAPITALE (SERVEURHP), 01/12/2026 : remise sur la cle de marquer_mois_vente (option 1 de l'analyse du 01/12).
-- A lancer par l'utilisateur sur SERVEURHP, base laborex_v1_db :
--     mariadb -u <compte> -p laborex_v1_db < capitale-marquer-mois-vente-par-la-cle.sql
-- Duree : moins d'une seconde pour le remplacement. Peut etre lance pendant l'ouverture (CREATE OR REPLACE : la
-- procedure n'est jamais absente), de preference entre deux ventes.
--
-- Ce que le script change : UNE procedure, marquer_mois_vente, remplacee par le corps de la migration V7.6.51 (meme
-- texte). Rien d'autre : aucune table, aucune donnee, ni le jeu de caracteres de la base.
-- Quand la version contenant V7.6.51 sera installee, Flyway rejouera exactement le meme remplacement.
--
-- Retour arriere (si besoin) : relancer le corps de marquer_mois_vente de V7.6.48 (etat d'avant, lent).
-- =====================================================================

-- 1. AVANT : lecture seule. Attendu a la capitale : procedure en utf8mb4, colonne en utf8mb3_general_ci,
--    et une lecture qui parcourt toute la table (« lignes_parcourues » de l'ordre du nombre de ventes).
SELECT 'AVANT' AS etape,
       (SELECT DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = DATABASE()) AS collation_base,
       (SELECT DATABASE_COLLATION FROM information_schema.ROUTINES
         WHERE ROUTINE_SCHEMA = DATABASE() AND ROUTINE_NAME = 'marquer_mois_vente') AS collation_procedure,
       (SELECT COLLATION_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 't_preenregistrement' AND COLUMN_NAME = 'lg_PREENREGISTREMENT_ID') AS collation_colonne;

-- Mesure sur un numero de vente qui n'existe pas : la procedure fait la meme lecture, ne trouve rien et n'ecrit rien.
SET @vente = 'MESURE-SANS-VENTE-0112';
SET @journal = (SELECT IFNULL(MAX(id), 0) FROM t_journal_mois_modifie);
FLUSH STATUS;
SET @t = NOW(6);
CALL marquer_mois_vente(@vente);
SELECT 'AVANT' AS etape, TIMESTAMPDIFF(MICROSECOND, @t, NOW(6)) / 1000 AS ms,
       (SELECT SUM(VARIABLE_VALUE) FROM information_schema.SESSION_STATUS
         WHERE VARIABLE_NAME IN ('HANDLER_READ_NEXT', 'HANDLER_READ_RND_NEXT')) AS lignes_parcourues;

-- 2. REMPLACEMENT : corps identique a src/main/resources/db/migration/V7.6.51__marquer_mois_vente_par_la_cle.sql
DELIMITER $$

CREATE OR REPLACE PROCEDURE marquer_mois_vente(IN p_vente VARCHAR(100))
BEGIN
    DECLARE v_date DATETIME DEFAULT NULL;
    DECLARE v_autre_collation TINYINT DEFAULT 0;
    IF p_vente IS NOT NULL THEN
        BEGIN
            DECLARE CONTINUE HANDLER FOR 1267 SET v_autre_collation = 1;
            SET v_date = (SELECT dt_UPDATED FROM t_preenregistrement
                          WHERE lg_PREENREGISTREMENT_ID = CONVERT(p_vente USING utf8mb3) COLLATE utf8mb3_general_ci LIMIT 1);
        END;
        IF v_autre_collation = 1 THEN
            SET v_date = (SELECT dt_UPDATED FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = p_vente LIMIT 1);
        END IF;
        CALL marquer_mois_modifie(v_date, 0);
    END IF;
END$$

DELIMITER ;

-- 3. APRES : meme mesure. Attendu : lignes_parcourues = 0 (lecture par la cle), quelques millisecondes,
--    journal_ajoute = 0 (sauf si une caisse modifie une vente d'un mois passe au meme moment).
FLUSH STATUS;
SET @t = NOW(6);
CALL marquer_mois_vente(@vente);
SELECT 'APRES' AS etape, TIMESTAMPDIFF(MICROSECOND, @t, NOW(6)) / 1000 AS ms,
       (SELECT SUM(VARIABLE_VALUE) FROM information_schema.SESSION_STATUS
         WHERE VARIABLE_NAME IN ('HANDLER_READ_NEXT', 'HANDLER_READ_RND_NEXT')) AS lignes_parcourues,
       (SELECT COUNT(*) FROM t_journal_mois_modifie WHERE id > @journal) AS journal_ajoute;
