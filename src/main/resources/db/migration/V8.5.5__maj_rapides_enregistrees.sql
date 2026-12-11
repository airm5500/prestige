-- =====================================================================
-- Demande du 11/12 : MAJ rapides de la reserve enregistrees, comme une commande.
--  * maj_rapide_reserve : une MAJ par operateur et par poste (« Nouvelle MAJ ») ; EN_COURS tant qu'une ligne reste
--    a valider, VALIDEE quand toutes ses lignes le sont, ANNULEE quand ses mouvements ont ete defaits (droit
--    P_RESERVE_MAJ_RAPIDE_ANNULER) ;
--  * maj_rapide_reserve_ligne : un produit par ligne (une seule fois par MAJ), valeurs vues, valeurs saisies, motif,
--    commentaire ; a la validation : mouvement de reserve, operateur, date et heure ; a l'annulation : mouvement
--    inverse ;
--  * droit P_RESERVE_MAJ_RAPIDE_ANNULER, donne aux profils administrateur, super administrateur, pharmacien et au role
--    du compte admin.
-- Rejouable.
-- =====================================================================
CREATE TABLE IF NOT EXISTS maj_rapide_reserve (
    id                   INT(11)      NOT NULL AUTO_INCREMENT,
    lg_EMPLACEMENT_ID    VARCHAR(40)  NOT NULL,
    lg_USER_ID           VARCHAR(40)  NOT NULL,
    statut               VARCHAR(12)  NOT NULL DEFAULT 'EN_COURS',
    int_MOTIF_DEFAUT_ID  INT(3)       NULL DEFAULT NULL,
    dt_CREATED           DATETIME     NOT NULL,
    dt_UPDATED           DATETIME     NOT NULL,
    dt_VALIDATION        DATETIME     NULL DEFAULT NULL,
    lg_USER_ANNULATION   VARCHAR(40)  NULL DEFAULT NULL,
    dt_ANNULATION        DATETIME     NULL DEFAULT NULL,
    str_MOTIF_ANNULATION VARCHAR(255) NULL DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_maj_rapide_reserve_date (lg_EMPLACEMENT_ID, dt_CREATED),
    KEY idx_maj_rapide_reserve_user (lg_USER_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS maj_rapide_reserve_ligne (
    id                        BIGINT(20)   NOT NULL AUTO_INCREMENT,
    maj_id                    INT(11)      NOT NULL,
    lg_FAMILLE_ID             VARCHAR(40)  NOT NULL,
    int_RAYON_VU              INT(11)      NOT NULL,
    int_RESERVE_VU            INT(11)      NOT NULL,
    int_RAYON                 INT(11)      NULL DEFAULT NULL,
    int_RESERVE               INT(11)      NULL DEFAULT NULL,
    int_MOTIF_ID              INT(3)       NULL DEFAULT NULL,
    str_COMMENTAIRE           VARCHAR(255) NULL DEFAULT NULL,
    statut                    VARCHAR(12)  NOT NULL DEFAULT 'A_VALIDER',
    str_ETAT                  VARCHAR(255) NULL DEFAULT NULL,
    lg_MOUVEMENT_ID           VARCHAR(40)  NULL DEFAULT NULL,
    lg_USER_VALIDATION        VARCHAR(40)  NULL DEFAULT NULL,
    dt_VALIDATION             DATETIME     NULL DEFAULT NULL,
    lg_MOUVEMENT_ANNULATION_ID VARCHAR(40) NULL DEFAULT NULL,
    dt_CREATED                DATETIME     NOT NULL,
    dt_UPDATED                DATETIME     NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_maj_rapide_ligne_produit (maj_id, lg_FAMILLE_ID),
    KEY idx_maj_rapide_ligne_famille (lg_FAMILLE_ID),
    CONSTRAINT fk_maj_rapide_ligne_maj FOREIGN KEY (maj_id) REFERENCES maj_rapide_reserve (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`,
                         `dt_CREATED`, `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_RESERVE_MAJ_RAPIDE_ANNULER',
       'CUSTOMER', 'RESERVE - Annuler une MAJ rapide validee (ses mouvements sont defaits)', NULL, NOW(),
       NULL, NOW(), NULL, 'enable'
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_RESERVE_MAJ_RAPIDE_ANNULER');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), src.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT rp.lg_ROLE_ID FROM t_role_privelege rp
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('P_PROFIL_SUPER_ADMIN', 'P_PROFIL_ADMIN', 'P_PROFIL_PHARMACIEN')
        UNION
        SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') src
  JOIN t_privilege cible ON cible.str_NAME = 'P_RESERVE_MAJ_RAPIDE_ANNULER'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = src.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);
