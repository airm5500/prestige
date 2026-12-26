-- TVA des bons de livraison (demande du 26/12) : la TVA saisie est comparee a celle des produits du bon.
-- KEY_CONTROLE_TVA_BL : 1 (defaut) controle a la saisie, 0 comportement d'avant. Parametre deja present : laisse tel quel.
-- t_bl_tva_controle : une ligne par bon dont la TVA a ete gardee malgre l'ecart ; relue par le recap TVA
-- (« Bons a verifier »). Aucun montant existant n'est modifie. Rejouable.
INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_CONTROLE_TVA_BL', '1',
       'TVA du bon de livraison controlee d''apres ses produits a la saisie : 1 actif, 0 inactif',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_CONTROLE_TVA_BL');

CREATE TABLE IF NOT EXISTS t_bl_tva_controle (
    bl_id        VARCHAR(40)  NOT NULL,
    tva_saisie   INT          NOT NULL,
    tva_attendue INT          NOT NULL COMMENT 'TVA des produits du bon a la saisie',
    motif        VARCHAR(150) NOT NULL COMMENT 'pourquoi la TVA saisie est gardee',
    user_id      VARCHAR(40)  NOT NULL,
    created_at   DATETIME     NOT NULL,
    PRIMARY KEY (bl_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci;
