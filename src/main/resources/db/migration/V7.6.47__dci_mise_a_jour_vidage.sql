-- Plan du 29/11, point 8 : option « Vider les DCI existantes avant la mise a jour ».
-- Un lot de vidage garde toutes les DCI d'avant (t_dci_maj_dci_avant) et tous les liens d'avant (t_dci_maj_lien) ;
-- l'annulation remet les deux tables exactement, si rien n'a change depuis (empreinte de l'etat laisse par le lot).
-- Lecteurs : l'apercu, l'historique et l'annulation de l'onglet « Mise a jour des produits ».
ALTER TABLE t_dci_maj_lot
    ADD COLUMN IF NOT EXISTS int_VIDAGE TINYINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS int_DCI_RETIREES INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS int_LIENS_RETIRES INT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS str_EMPREINTE_APRES VARCHAR(32) NULL;

CREATE TABLE IF NOT EXISTS t_dci_maj_dci_avant (
    lg_LOT_ID VARCHAR(40) NOT NULL,
    lg_DCI_ID VARCHAR(40) NOT NULL,
    str_CODE VARCHAR(40) NULL,
    str_NAME VARCHAR(40) NULL,
    str_STATUT VARCHAR(40) NULL,
    dt_CREATED DATETIME NULL,
    dt_UPDATED DATETIME NULL,
    PRIMARY KEY (lg_LOT_ID, lg_DCI_ID)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb3 COLLATE = utf8mb3_general_ci;
