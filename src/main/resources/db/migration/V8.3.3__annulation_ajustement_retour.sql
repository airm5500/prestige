-- =====================================================================
-- Plan du 08/12, point 10 : ANNULER UN AJUSTEMENT CLOTURE OU UN RETOUR FOURNISSEUR VALIDE PAR LE MOUVEMENT INVERSE.
-- Avant : un ajustement cloture ne s'annulait pas ; un retour valide « supprime » passait a delete sans rendre le stock.
--  * t_motif_annulation_stock : motifs (obligatoires) de l'annulation ; « Autre » demande un texte. Modifiable sans code.
--  * t_annulation_stock : une ligne par annulation (qui, quand, motif, operation d'origine, ajustement inverse).
--    La cle unique (type_operation, operation_id) interdit, jusque dans la base, d'annuler deux fois la meme operation.
--  * t_ajustement.lg_AJUSTEMENT_ORIGINE_ID : sur l'ajustement inverse, l'ajustement qu'il annule.
--  * droits P_ANNULER_AJUSTEMENT et P_ANNULER_RETOUR_FRS, donnes aux roles qui pouvaient supprimer
--    (ACTION_DELETE_AJUSTEMENT, ACTION_DELETE_RETOUR) et au role du compte administrateur.
-- Rejouable.
-- =====================================================================
CREATE TABLE IF NOT EXISTS t_motif_annulation_stock (
    id          varchar(40)  NOT NULL,
    libelle     varchar(100) NOT NULL,
    priorite    int(11)      NOT NULL DEFAULT 0,
    texte_libre tinyint(1)   NOT NULL DEFAULT 0,
    statut      varchar(20)  NOT NULL DEFAULT 'enable',
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

INSERT IGNORE INTO t_motif_annulation_stock (id, libelle, priorite, texte_libre, statut) VALUES
  ('MAS_SAISIE',   'Erreur de saisie',     1, 0, 'enable'),
  ('MAS_PRODUIT',  'Mauvais produit',      2, 0, 'enable'),
  ('MAS_QUANTITE', 'Mauvaise quantité',    3, 0, 'enable'),
  ('MAS_DOUBLON',  'Opération en double',  4, 0, 'enable'),
  ('MAS_AUTRE',    'Autre',                9, 1, 'enable');

CREATE TABLE IF NOT EXISTS t_annulation_stock (
    id                   varchar(40)  NOT NULL,
    type_operation       varchar(20)  NOT NULL,
    operation_id         varchar(40)  NOT NULL,
    operation_inverse_id varchar(40)  DEFAULT NULL,
    motif_id             varchar(40)  NOT NULL,
    motif_libelle        varchar(100) NOT NULL,
    commentaire          varchar(255) DEFAULT NULL,
    lignes               int(11)      NOT NULL DEFAULT 0,
    quantite             int(11)      NOT NULL DEFAULT 0,
    operateur_id         varchar(40)  NOT NULL,
    created_at           datetime     NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY ux_annulation_stock_operation (type_operation, operation_id),
    KEY ix_annulation_stock_date (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

ALTER TABLE t_ajustement ADD COLUMN IF NOT EXISTS lg_AJUSTEMENT_ORIGINE_ID varchar(40) DEFAULT NULL;
CREATE INDEX IF NOT EXISTS ix_ajustement_origine ON t_ajustement (lg_AJUSTEMENT_ORIGINE_ID);

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`,
                         `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`, `lg_CREATED_BY`, `dt_UPDATED`,
                         `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), d.nom, 'CUSTOMER', d.libelle, NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM (SELECT 'P_ANNULER_AJUSTEMENT' AS nom,
               'GESTION DU STOCK - Annuler un ajustement clôturé (mouvement inverse)' AS libelle
        UNION ALL
        SELECT 'P_ANNULER_RETOUR_FRS',
               'GESTION DES COMMANDES - Annuler un retour fournisseur validé (stock rendu)') d
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = d.nom);

-- roles qui pouvaient supprimer : personne ne perd ce qu'il pouvait faire
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), src.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT rp.lg_ROLE_ID, CASE modele.str_NAME WHEN 'ACTION_DELETE_AJUSTEMENT' THEN 'P_ANNULER_AJUSTEMENT'
                                           ELSE 'P_ANNULER_RETOUR_FRS' END AS nom
          FROM t_role_privelege rp
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('ACTION_DELETE_AJUSTEMENT', 'ACTION_DELETE_RETOUR')) src
  JOIN t_privilege cible ON cible.str_NAME = src.nom
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = src.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

-- et au role du compte administrateur (sinon personne ne pourrait les distribuer)
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), ru.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_privilege cible
  JOIN t_user u ON u.str_LOGIN = 'admin'
  JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
 WHERE cible.str_NAME IN ('P_ANNULER_AJUSTEMENT', 'P_ANNULER_RETOUR_FRS')
   AND NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = ru.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);
