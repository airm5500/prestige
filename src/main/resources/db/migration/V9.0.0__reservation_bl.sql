-- Demande mobile 88 : un BL ouvert en pointage sur un seul terminal.
-- Une ligne par BL deja reserve : la clef primaire garantit un seul detenteur, et la ligne sert de verrou pendant la
-- decision. Detenteur NULL : BL libere. La duree de vie n'est pas ici : une reservation vaut tant que le signal de son
-- detenteur (t_reception_session.dernier_signal) a moins de 120 secondes. Rejouable.
CREATE TABLE IF NOT EXISTS t_reception_reservation (
    lg_BON_LIVRAISON_ID VARCHAR(40) NOT NULL,
    lg_USER_ID          VARCHAR(40) NULL COMMENT 'detenteur (NULL : libere)',
    appareil            VARCHAR(80) NULL COMMENT 'appareil du detenteur, comme t_reception_session.appareil',
    PRIMARY KEY (lg_BON_LIVRAISON_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
