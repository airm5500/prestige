-- Plan du 17/12, point 5, reponse Q4 bis : poste de la desactivation par lot et de son annulation (date et
-- utilisateur sont deja gardes). Lus par la liste « Annuler une désactivation ».
ALTER TABLE `t_desactivation_invendus_lot`
    ADD COLUMN IF NOT EXISTS `poste` VARCHAR(100) NULL AFTER `user_id`,
    ADD COLUMN IF NOT EXISTS `annule_poste` VARCHAR(100) NULL AFTER `annule_par`;
