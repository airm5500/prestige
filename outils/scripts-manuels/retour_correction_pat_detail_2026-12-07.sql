-- =====================================================================
-- Retour arriere de correction_pat_detail_2026-12-07.sql
-- ---------------------------------------------------------------------
-- Remet l'ancien PAT des fiches corrigees, depuis la table
-- sauvegarde_pat_detail_20261207. Une fiche n'est remise que si elle est
-- toujours dans l'etat laisse par la correction (PAT = nouveau PAT,
-- meme PAF) : une fiche modifiee depuis (nouveau prix d'achat, autre
-- correction) n'est pas touchee et reste listee a la fin.
-- Les lignes des fiches remises sont retirees de la sauvegarde.
--
-- Traces : comme pour la correction, chaque fiche remise recoit une
-- ligne dans t_famille_history et une date de mise a jour du jour.
--
-- IDEMPOTENT : une deuxieme execution ne trouve plus rien a remettre.
--
-- Lancer : mariadb <base> < retour_correction_pat_detail_2026-12-07.sql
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

-- ---------------------------------------------------------------------
-- 1. Apercu : fiches qui seront remises
-- ---------------------------------------------------------------------
SELECT s.int_CIP AS cip, d.str_NAME AS produit, d.int_PAF AS paf, d.int_PAT AS pat_actuel, s.ancien_PAT AS pat_apres
FROM sauvegarde_pat_detail_20261207 s
JOIN t_famille d ON d.lg_FAMILLE_ID = s.lg_FAMILLE_ID
WHERE d.int_PAT = s.nouveau_PAT AND d.int_PAF = s.int_PAF AND d.int_PAT <> s.ancien_PAT
ORDER BY s.int_CIP;

START TRANSACTION;

-- ---------------------------------------------------------------------
-- 2. Remise de l'ancien PAT
-- ---------------------------------------------------------------------
UPDATE t_famille d
JOIN sauvegarde_pat_detail_20261207 s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID
SET d.int_PAT = s.ancien_PAT
WHERE d.int_PAT = s.nouveau_PAT AND d.int_PAF = s.int_PAF AND d.int_PAT <> s.ancien_PAT;

SELECT ROW_COUNT() AS fiches_remises;

-- ---------------------------------------------------------------------
-- 3. Sauvegarde : lignes des fiches remises retirees
-- ---------------------------------------------------------------------
DELETE s FROM sauvegarde_pat_detail_20261207 s
JOIN t_famille d ON d.lg_FAMILLE_ID = s.lg_FAMILLE_ID
WHERE d.int_PAT = s.ancien_PAT AND d.int_PAF = s.int_PAF;

COMMIT;

-- ---------------------------------------------------------------------
-- 4. Fiches non remises (modifiees depuis la correction) : a voir a la main
-- ---------------------------------------------------------------------
SELECT s.int_CIP AS cip, d.int_PAF AS paf_actuel, d.int_PAT AS pat_actuel, s.int_PAF AS paf_correction,
       s.ancien_PAT, s.nouveau_PAT, s.dt_CORRECTION
FROM sauvegarde_pat_detail_20261207 s
LEFT JOIN t_famille d ON d.lg_FAMILLE_ID = s.lg_FAMILLE_ID
ORDER BY s.int_CIP;
