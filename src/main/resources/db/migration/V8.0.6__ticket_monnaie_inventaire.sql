-- Ticket monnaie, lot 5b (analyse du 02/12/2026, §5 bis) : inventaire des tickets en cours valide par le controleur.
-- Un inventaire valide est fige : ses chiffres, ses lignes et ses alertes ne sont plus jamais recalcules ; la
-- reimpression relit ces tables. Un seul inventaire par pharmacie et par jour ; le suivant repart du precedent.
-- Le droit P_TICKET_MONNAIE_INVENTAIRE existe depuis V8.0.4.
CREATE TABLE IF NOT EXISTS ticket_monnaie_inventaire (
    id                VARCHAR(40) NOT NULL,
    emplacement_id    VARCHAR(40) NOT NULL,
    jour              DATE        NOT NULL,
    arrete_le         DATETIME(3) NOT NULL,
    precedent_id      VARCHAR(40) NULL DEFAULT NULL,
    controleur_id     VARCHAR(40) NOT NULL,
    nombre            INT         NOT NULL,
    encours           BIGINT      NOT NULL,
    encours_precedent BIGINT      NOT NULL,
    creations         BIGINT      NOT NULL,
    utilisations      BIGINT      NOT NULL,
    remboursements    BIGINT      NOT NULL,
    corrections       BIGINT      NOT NULL,
    annulations       BIGINT      NOT NULL,
    plafond           INT         NOT NULL,
    alertes           MEDIUMTEXT  NULL,
    cle_idempotence   VARCHAR(80) NOT NULL,
    created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_ticket_monnaie_inv_jour (emplacement_id, jour),
    UNIQUE KEY uk_ticket_monnaie_inv_cle (cle_idempotence),
    CONSTRAINT ck_ticket_monnaie_inv CHECK (nombre >= 0 AND encours >= 0 AND encours_precedent >= 0
        AND encours = encours_precedent + creations - utilisations - remboursements + corrections - annulations)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS ticket_monnaie_inventaire_ligne (
    id              VARCHAR(40)  NOT NULL,
    inventaire_id   VARCHAR(40)  NOT NULL,
    rang            INT          NOT NULL,
    ticket_id       VARCHAR(40)  NOT NULL,
    numero          VARCHAR(20)  NOT NULL,
    montant_initial INT          NOT NULL,
    solde           INT          NOT NULL,
    cree_le         DATETIME(3)  NOT NULL,
    alertes         VARCHAR(255) NULL DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_ticket_monnaie_inv_ligne (inventaire_id, ticket_id),
    KEY idx_ticket_monnaie_inv_ligne_rang (inventaire_id, rang),
    CONSTRAINT fk_ticket_monnaie_inv_ligne FOREIGN KEY (inventaire_id) REFERENCES ticket_monnaie_inventaire (id),
    CONSTRAINT ck_ticket_monnaie_inv_ligne CHECK (solde > 0)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
