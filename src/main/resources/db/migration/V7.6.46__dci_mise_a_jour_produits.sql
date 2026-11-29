-- Plan du 29/11, point 8 : mise a jour des DCI des produits depuis un fichier (onglet de Gestion DCI).
-- Chaque mise a jour est un lot : liens produit -> DCI d'avant (pour l'annulation), produits touches, DCI creees
-- ou reactivees. Lecteurs : l'historique de l'onglet et l'annulation de la derniere mise a jour.
CREATE TABLE IF NOT EXISTS t_dci_maj_lot (
    lg_LOT_ID VARCHAR(40) NOT NULL,
    dt_CREATED DATETIME NOT NULL,
    lg_USER_ID VARCHAR(40) NULL,
    str_FICHIER VARCHAR(255) NULL,
    int_LIGNES INT NOT NULL DEFAULT 0,
    int_PRODUITS INT NOT NULL DEFAULT 0,
    int_DCI_CREEES INT NOT NULL DEFAULT 0,
    int_DCI_REACTIVEES INT NOT NULL DEFAULT 0,
    dt_ANNULE DATETIME NULL,
    lg_USER_ANNULE VARCHAR(40) NULL,
    int_PRODUITS_RETABLIS INT NULL,
    PRIMARY KEY (lg_LOT_ID),
    KEY idx_dci_maj_lot_date (dt_CREATED)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb3 COLLATE = utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS t_dci_maj_produit (
    lg_LOT_ID VARCHAR(40) NOT NULL,
    lg_FAMILLE_ID VARCHAR(40) NOT NULL,
    lg_DCI_ID VARCHAR(40) NOT NULL,
    int_REGLE TINYINT NOT NULL,
    PRIMARY KEY (lg_LOT_ID, lg_FAMILLE_ID)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb3 COLLATE = utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS t_dci_maj_lien (
    lg_LOT_ID VARCHAR(40) NOT NULL,
    lg_FAMILLE_DCI_ID VARCHAR(40) NOT NULL,
    lg_FAMILLE_ID VARCHAR(40) NOT NULL,
    lg_DCI_ID VARCHAR(40) NOT NULL,
    str_STATUT VARCHAR(20) NULL,
    dt_CREATED DATETIME NULL,
    dt_UPDATED DATETIME NULL,
    PRIMARY KEY (lg_LOT_ID, lg_FAMILLE_DCI_ID),
    KEY idx_dci_maj_lien_famille (lg_LOT_ID, lg_FAMILLE_ID)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb3 COLLATE = utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS t_dci_maj_dci (
    lg_LOT_ID VARCHAR(40) NOT NULL,
    lg_DCI_ID VARCHAR(40) NOT NULL,
    str_ACTION VARCHAR(10) NOT NULL,
    str_STATUT_AVANT VARCHAR(40) NULL,
    PRIMARY KEY (lg_LOT_ID, lg_DCI_ID)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb3 COLLATE = utf8mb3_general_ci;
