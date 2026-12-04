-- Gestion des details, lot 2 (04/12/2026) : creation des fiches detail en serie (onglet « Créateur massif »).
--
-- 1. Droit de la creation en serie, de type CUSTOMER (decision du 04/12, Q7) : accordable comme les autres droits,
--    donne a l'installation aux seuls profils Administrateur et Super administrateur (identifiants des profils livres,
--    et tout profil qui porte la marque P_PROFIL_SUPER_ADMIN). Le serveur refuse la creation sans lui ; l'onglet est
--    masque sans lui.
INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), 'P_DETAIL_CREER_SERIE', 'CUSTOMER',
       'GESTION DU STOCK - Détails : création des fiches détail en série', NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_DETAIL_CREER_SERIE');
INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role r
  JOIN t_privilege p ON p.str_NAME = 'P_DETAIL_CREER_SERIE'
 WHERE (r.lg_ROLE_ID IN ('52141734344386747478', '52141734344386747479')
        OR EXISTS (SELECT 1 FROM t_role_privelege sa
                     JOIN t_privilege marque ON marque.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID
                                            AND marque.str_NAME = 'P_PROFIL_SUPER_ADMIN'
                    WHERE sa.lg_ROLE_ID = r.lg_ROLE_ID))
   AND NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = r.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);

-- 2. Historique des creations en serie : un lot par clic sur « Créer », cree ou refuse, avec ses lignes.
--    cle : cle d'idempotence envoyee par l'ecran (un double clic ou une reprise apres coupure rejoue la meme cle) ;
--    cle_succes : renseignee seulement pour un lot cree, unique : un meme lot ne peut etre cree deux fois.
--    Statut : cree, refuse (au moins une ligne bloquee, rien n'est ecrit), echec (erreur pendant l'ecriture, tout est
--    annule). Relu par GET /api/v1/details/createur/lot/{cle}.
CREATE TABLE IF NOT EXISTS t_detail_creation_lot (
    id BIGINT NOT NULL AUTO_INCREMENT,
    cle VARCHAR(64) NOT NULL,
    cle_succes VARCHAR(64) NULL,
    lg_USER_ID VARCHAR(40) NOT NULL,
    lg_EMPLACEMENT_ID VARCHAR(40) NOT NULL,
    dt_CREATED DATETIME NOT NULL,
    statut VARCHAR(10) NOT NULL,
    nb_lignes INT NOT NULL,
    message VARCHAR(400) NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_detail_creation_lot_succes (cle_succes),
    KEY idx_detail_creation_lot_cle (cle, id),
    KEY idx_detail_creation_lot_date (dt_CREATED)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS t_detail_creation_ligne (
    id BIGINT NOT NULL AUTO_INCREMENT,
    lot_id BIGINT NOT NULL,
    rang INT NOT NULL,
    lg_FAMILLE_BOITE_ID VARCHAR(40) NOT NULL,
    lg_FAMILLE_DETAIL_ID VARCHAR(40) NULL,
    cip_boite VARCHAR(20) NULL,
    cip_detail VARCHAR(21) NULL,
    contenance INT NULL,
    paf_boite INT NULL,
    prix_boite INT NULL,
    paf_detail INT NULL,
    prix_theorique DECIMAL(14, 4) NULL,
    prix_propose INT NULL,
    prix_final INT NULL,
    prix_saisi TINYINT(1) NOT NULL DEFAULT 0,
    seuil INT NULL,
    etat VARCHAR(30) NOT NULL,
    message VARCHAR(400) NULL,
    PRIMARY KEY (id),
    KEY idx_detail_creation_ligne_lot (lot_id, rang),
    KEY idx_detail_creation_ligne_detail (lg_FAMILLE_DETAIL_ID),
    CONSTRAINT fk_detail_creation_ligne_lot FOREIGN KEY (lot_id) REFERENCES t_detail_creation_lot (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
