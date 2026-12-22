-- Demande mobile 89 : explication d'un ecart de pointage, au plus une par ligne de BL (clef primaire = la ligne).
-- Modifiable et effacable apres l'entree en stock, comme la quantite pointee (decision du 22/12). Rejouable.
CREATE TABLE IF NOT EXISTS t_reception_explication (
    lg_BON_LIVRAISON_DETAIL VARCHAR(40)  NOT NULL,
    lg_BON_LIVRAISON_ID     VARCHAR(40)  NOT NULL,
    motif                   VARCHAR(20)  NOT NULL COMMENT 'CONFUSION, ERREUR_VENTE, ERREUR_LIVRAISON, CASSE_PERIME, AUTRE',
    detail_confondu         VARCHAR(40)  NULL COMMENT 'autre ligne du meme BL, avec CONFUSION seulement',
    commentaire             VARCHAR(200) NULL,
    lg_USER_ID              VARCHAR(40)  NOT NULL COMMENT 'auteur de la derniere ecriture (session)',
    updated_at              DATETIME     NOT NULL,
    PRIMARY KEY (lg_BON_LIVRAISON_DETAIL),
    KEY idx_reception_explication_bl (lg_BON_LIVRAISON_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
