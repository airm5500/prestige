-- Plan du 17/12, point 5 : liste des articles invendus, « Désactiver » et « Annuler une désactivation ».
-- Un lot = une desactivation faite depuis l'ecran (administrateur ou super administrateur, officine principale) :
-- filtres de la recherche, produits desactives (stock nul sur tous les emplacements), produits gardes parce qu'ils ont
-- du stock. L'annulation reactive exactement les produits du lot encore desactives.
CREATE TABLE IF NOT EXISTS `t_desactivation_invendus_lot` (
    `id` VARCHAR(40) NOT NULL,
    `dt_created` DATETIME NOT NULL,
    `user_id` VARCHAR(40) NOT NULL,
    `filtres` VARCHAR(1000) NULL,
    `nb_desactives` INT NOT NULL DEFAULT 0,
    `nb_avec_stock` INT NOT NULL DEFAULT 0,
    `dt_annule` DATETIME NULL,
    `annule_par` VARCHAR(40) NULL,
    `nb_reactives` INT NULL,
    PRIMARY KEY (`id`),
    KEY `ix_desact_invendus_date` (`dt_created`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8;

CREATE TABLE IF NOT EXISTS `t_desactivation_invendus_produit` (
    `lot_id` VARCHAR(40) NOT NULL,
    `famille_id` VARCHAR(40) NOT NULL,
    `cip` VARCHAR(50) NULL,
    `nom` VARCHAR(255) NULL,
    PRIMARY KEY (`lot_id`, `famille_id`),
    KEY `ix_desact_invendus_famille` (`famille_id`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8;
