-- Retour fournisseur (28/12) : boites prises dans la reserve, par ligne. 0 : tout sort du rayon, comme avant.
ALTER TABLE `t_retour_fournisseur_detail`
    ADD COLUMN IF NOT EXISTS `int_QTE_RESERVE` INT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS `idx_rfd_ligne_bl` ON `t_retour_fournisseur_detail` (`bonLivraisonDetail_id`);

-- Motif « Retrait de lot », seulement si l'officine n'en a pas deja un d'actif (meme code PharmaML que le code RL).
INSERT INTO `t_motif_retour` (`lg_MOTIF_RETOUR`, `str_CODE`, `str_LIBELLE`, `str_STATUT`, `dt_CREATED`, `dt_UPDATED`,
    `str_PML_TYPE`, `str_PML_CODE`)
SELECT 'RETRAIT_LOT', 'RL', 'Retrait de lot', 'enable', NOW(), NOW(), 'RETOUR', '0105' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `t_motif_retour` m WHERE m.`str_STATUT` = 'enable' AND LOWER(m.`str_LIBELLE`) LIKE '%retrait%lot%')
  AND NOT EXISTS (SELECT 1 FROM `t_motif_retour` m WHERE m.`lg_MOTIF_RETOUR` = 'RETRAIT_LOT');
