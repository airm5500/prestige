-- Plan du 20/12/2026, point 2 : fusion de suggestions de reappro (bouton FUSIONNER).
-- Les suggestions versees dans une autre ne sont plus supprimees : elles restent, sans ligne, au statut « fusionnee ».
-- Cette table garde la provenance de chaque fusion : une ligne par suggestion fusionnee (la cible comprise, ordre 0),
-- avec sa reference, son statut et son mode de commande d'origine, ses lignes et quantites, la date et l'auteur.
-- Lue par la liste des suggestions (bulle (i) de la cible, « fusionnée dans R » de la source) et par le verrou : une
-- cible « cloturee » qui a une provenance est en lecture seule (plus de saisie ni de commande).
-- Une fusion = un lot (str_LOT, croissant dans le temps) : une cible fusionnee deux fois affiche le dernier lot.
-- Meme jeu de caracteres que t_suggestion_order (comparaisons d'identifiants sans conversion). Rejouable.
CREATE TABLE IF NOT EXISTS `t_suggestion_fusion` (
    `lg_ID` VARCHAR(40) NOT NULL,
    `str_LOT` VARCHAR(60) NOT NULL,
    `lg_CIBLE_ID` VARCHAR(40) NOT NULL,
    `str_REF_CIBLE` VARCHAR(20) NULL,
    `lg_SOURCE_ID` VARCHAR(40) NOT NULL,
    `str_REF` VARCHAR(20) NULL,
    `str_STATUT_ORIGINE` VARCHAR(20) NULL,
    `str_MODE_ORIGINE` VARCHAR(20) NULL,
    `int_ORDRE` INT NOT NULL DEFAULT 0,
    `int_LIGNES` INT NOT NULL DEFAULT 0,
    `int_QUANTITE` INT NOT NULL DEFAULT 0,
    `dt_FUSION` DATETIME NOT NULL,
    `lg_USER_ID` VARCHAR(40) NULL,
    PRIMARY KEY (`lg_ID`),
    KEY `ix_suggestion_fusion_cible` (`lg_CIBLE_ID`, `str_LOT`),
    KEY `ix_suggestion_fusion_source` (`lg_SOURCE_ID`)
) ENGINE = InnoDB DEFAULT CHARSET = utf8 COLLATE = utf8_general_ci;
