-- Suite du plan du 27/12, point 6 : constats remis au grossiste (« Livré non facturé » > « Constats »). Trace seulement :
-- ni stock, ni montant. Rejouable.
CREATE TABLE IF NOT EXISTS t_constat_livraison (
    id             VARCHAR(40)  NOT NULL,
    numero         INT          NOT NULL AUTO_INCREMENT COMMENT 'numero lisible du constat',
    version        INT          NOT NULL DEFAULT 1 COMMENT 'refuse une modification faite sur une lecture ancienne',
    grossiste_id   VARCHAR(40)  NOT NULL,
    transmis_le    DATE         NOT NULL,
    livreur        VARCHAR(80)  NULL,
    bl_ref         VARCHAR(40)  NULL COMMENT 'numero du BL concerne, facultatif',
    commentaire    VARCHAR(500) NULL,
    emplacement_id VARCHAR(40)  NOT NULL,
    user_id        VARCHAR(40)  NOT NULL,
    created_at     DATETIME     NOT NULL,
    modifie_par    VARCHAR(40)  NOT NULL,
    updated_at     DATETIME     NOT NULL,
    annule_le      DATETIME     NULL,
    annule_par     VARCHAR(40)  NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_constat_livraison_numero (numero),
    KEY idx_constat_livraison_date (emplacement_id, transmis_le)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;

CREATE TABLE IF NOT EXISTS t_constat_livraison_ligne (
    id         VARCHAR(40)  NOT NULL,
    constat_id VARCHAR(40)  NOT NULL,
    rang       INT          NOT NULL,
    famille_id VARCHAR(40)  NOT NULL,
    cip        VARCHAR(40)  NOT NULL COMMENT 'code et nom au moment du constat',
    nom        VARCHAR(255) NOT NULL,
    quantite   INT          NOT NULL,
    motif      VARCHAR(30)  NOT NULL,
    PRIMARY KEY (id),
    KEY idx_constat_livraison_ligne (constat_id, rang)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
