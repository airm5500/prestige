-- =====================================================================
-- Correction du PAT des fiches detail creees avec le PAF de leur boite
-- (07/12/2026)
-- ---------------------------------------------------------------------
-- Decision de l'utilisateur (07/12) : PAF et PAT ne sont pas
-- independants. Jusqu'au correctif aeae95be5, la creation individuelle
-- d'un detail (« Creer le detail ») enregistrait comme PAT le PAF de la
-- BOITE, sans le diviser par la contenance : un detail a PAF 428 gardait
-- un PAT de 3000.
--
-- Fiches corrigees (critere strict) : fiche detail ACTIVE
--   - bool_DECONDITIONNE = 1, str_STATUT = 'enable' ;
--   - rattachee a sa boite (lg_FAMILLE_PARENT_ID) ;
--   - PAT egal au PAF ACTUEL de sa boite ;
--   - PAT different de son propre PAF.
-- Correction : PAT = PAF de la fiche detail. Rien d'autre n'est ecrit
-- sur la fiche.
--
-- Fiches NON touchees : tout autre ecart PAT / PAF (fiche detail dont le
-- PAT ne vaut pas le PAF ACTUEL de sa boite, fiche desactivee, article
-- ordinaire). Le critere ne prouve pas l'origine d'un ecart : un detail
-- cree avec ce defaut, dont la boite a change de PAF depuis, n'est pas
-- retenu (une fiche de ce cas sur la copie de travail du 07/12, 8537521D).
-- Ces ecarts relevent d'une autre decision.
--
-- Traces : chaque fiche corrigee recoit, par les declencheurs habituels
-- de t_famille, une ligne dans t_famille_history (prix apres correction)
-- et une date de mise a jour (dt_UPDATED) du jour.
--
-- Sauvegarde : table sauvegarde_pat_detail_20261207 (une ligne par fiche
-- corrigee : id, CIP, PAF, ancien PAT, nouveau PAT, PAF de la boite,
-- date). Retour arriere : retour_correction_pat_detail_2026-12-07.sql.
--
-- IDEMPOTENT : une deuxieme execution ne trouve plus aucune fiche et
-- n'ecrit rien.
--
-- Lancer : mariadb <base> < correction_pat_detail_2026-12-07.sql
-- =====================================================================

CREATE TABLE IF NOT EXISTS `sauvegarde_pat_detail_20261207` (
    `lg_FAMILLE_ID` varchar(40) NOT NULL,
    `int_CIP` varchar(50) DEFAULT NULL,
    `int_PAF` int(11) DEFAULT NULL,
    `ancien_PAT` int(11) DEFAULT NULL,
    `nouveau_PAT` int(11) DEFAULT NULL,
    `paf_boite` int(11) DEFAULT NULL,
    `dt_CORRECTION` datetime NOT NULL,
    PRIMARY KEY (`lg_FAMILLE_ID`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

SET @correction = NOW();

-- ---------------------------------------------------------------------
-- 1. Apercu des fiches visees
-- ---------------------------------------------------------------------
SELECT d.int_CIP AS cip, d.str_NAME AS produit, d.int_PAF AS paf, d.int_PAT AS pat_actuel, d.int_PAF AS pat_apres,
       b.int_CIP AS cip_boite, b.int_PAF AS paf_boite, b.int_NUMBERDETAIL AS contenance
FROM t_famille d
JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID
WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable'
  AND d.int_PAF IS NOT NULL AND d.int_PAT = b.int_PAF AND d.int_PAT <> d.int_PAF
ORDER BY d.int_CIP;

START TRANSACTION;

-- ---------------------------------------------------------------------
-- 2. Sauvegarde des anciennes valeurs (une fiche de nouveau visee, par
--    exemple apres un retour arriere, reprend ses valeurs du moment)
-- ---------------------------------------------------------------------
INSERT INTO sauvegarde_pat_detail_20261207 (lg_FAMILLE_ID, int_CIP, int_PAF, ancien_PAT, nouveau_PAT, paf_boite, dt_CORRECTION)
SELECT d.lg_FAMILLE_ID, d.int_CIP, d.int_PAF, d.int_PAT, d.int_PAF, b.int_PAF, @correction
FROM t_famille d
JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID
WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable'
  AND d.int_PAF IS NOT NULL AND d.int_PAT = b.int_PAF AND d.int_PAT <> d.int_PAF
ON DUPLICATE KEY UPDATE int_CIP = VALUES(int_CIP), int_PAF = VALUES(int_PAF), ancien_PAT = VALUES(ancien_PAT),
    nouveau_PAT = VALUES(nouveau_PAT), paf_boite = VALUES(paf_boite), dt_CORRECTION = VALUES(dt_CORRECTION);

-- ---------------------------------------------------------------------
-- 3. Correction : seulement les fiches sauvegardees a l'instant, et
--    seulement si elles n'ont pas change entre-temps
-- ---------------------------------------------------------------------
UPDATE t_famille d
JOIN sauvegarde_pat_detail_20261207 s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID
SET d.int_PAT = s.nouveau_PAT
WHERE s.dt_CORRECTION = @correction AND d.int_PAT = s.ancien_PAT AND d.int_PAF = s.int_PAF;

SELECT ROW_COUNT() AS fiches_corrigees;

COMMIT;

-- ---------------------------------------------------------------------
-- 4. Verification : plus aucune fiche visee
-- ---------------------------------------------------------------------
SELECT COUNT(*) AS fiches_encore_visees
FROM t_famille d
JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID
WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable'
  AND d.int_PAF IS NOT NULL AND d.int_PAT = b.int_PAF AND d.int_PAT <> d.int_PAF;
