-- Ticket monnaie, lot 1 (analyse du 02/12/2026, docs/notices/ANALYSE_TICKET_MONNAIE_2026-12-02.md) : modele seul.
-- Rien n'est active : les interrupteurs sont a 0 et aucun ecran ne s'en sert encore. V8.0.2 et V8.0.3 sont pris par
-- d'autres branches.
--
-- 0. Garde : les identifiants 21 (type et mode de reglement), 11 et 12 (types de mouvement de caisse) doivent etre
--    libres ou deja ceux du ticket monnaie. S'ils portent un autre libelle en officine, la migration echoue (cle en
--    double sur le message ci-dessous) au lieu d'ecraser un mode existant.
CREATE TEMPORARY TABLE tm_garde_identifiants (message VARCHAR(120) NOT NULL PRIMARY KEY);
INSERT INTO tm_garde_identifiants VALUES ('TICKET MONNAIE : IDENTIFIANT 21, 11 OU 12 DEJA PRIS PAR UN AUTRE LIBELLE');
INSERT INTO tm_garde_identifiants
SELECT 'TICKET MONNAIE : IDENTIFIANT 21, 11 OU 12 DEJA PRIS PAR UN AUTRE LIBELLE' FROM DUAL
 WHERE EXISTS (SELECT 1 FROM t_type_reglement WHERE lg_TYPE_REGLEMENT_ID = '21' AND str_NAME <> 'Ticket monnaie')
    OR EXISTS (SELECT 1 FROM t_mode_reglement WHERE lg_MODE_REGLEMENT_ID = '21' AND str_NAME <> 'Ticket monnaie')
    OR EXISTS (SELECT 1 FROM t_type_mvt_caisse WHERE lg_TYPE_MVT_CAISSE_ID = '11' AND str_NAME <> 'Monnaie conservee (ticket)')
    OR EXISTS (SELECT 1 FROM t_type_mvt_caisse WHERE lg_TYPE_MVT_CAISSE_ID = '12' AND str_NAME <> 'Remboursement ticket monnaie');
DROP TEMPORARY TABLE tm_garde_identifiants;

-- 1. Mode de reglement « Ticket monnaie » (lot 6) : statut « disable » et categorie dediee, comme les points fidelite
--    (20) : les listes des ecrans ne lisent que les modes « enable », il n'y apparait donc jamais.
INSERT IGNORE INTO t_type_reglement (lg_TYPE_REGLEMENT_ID, str_NAME, str_DESCRIPTION, str_FLAG, str_STATUT, dt_CREATED,
                                     dt_UPDATED, str_CATEGORIE, bool_CLIENT_REQUIS)
VALUES ('21', 'Ticket monnaie', 'Ticket monnaie', NULL, 'disable', NOW(), NOW(), 'TICKET_MONNAIE', 1);
INSERT IGNORE INTO t_mode_reglement (lg_MODE_REGLEMENT_ID, str_NAME, str_DESCRIPTION, lg_TYPE_REGLEMENT_ID, dt_CREATED,
                                     dt_UPDATED, str_STATUT)
VALUES ('21', 'Ticket monnaie', 'Ticket monnaie', '21', NOW(), NOW(), 'disable');

-- 2. Types de mouvement de caisse : la monnaie gardee entre en caisse (11, entree), le remboursement en sort (12).
--    Statut « hidden » comme le type 10 : le formulaire « Mouvements de caisse » ne les propose pas (seul le ticket
--    monnaie les ecrit). Codes comptables a choisir par l'officine.
INSERT IGNORE INTO t_type_mvt_caisse (lg_TYPE_MVT_CAISSE_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT,
                                      str_CODE_COMPTABLE, str_CODE_REGROUPEMENT, categorie)
VALUES ('11', 'Monnaie conservee (ticket)', 'Monnaie conservee', NOW(), NOW(), 'hidden', NULL, NULL, 1),
       ('12', 'Remboursement ticket monnaie', 'Remboursement ticket', NOW(), NOW(), 'hidden', NULL, NULL, 2);

-- 3. Tickets et mouvements. Montants en FCFA entiers ; le solde ne change que par un mouvement.
CREATE TABLE IF NOT EXISTS ticket_monnaie (
    id               VARCHAR(40) NOT NULL,
    numero           VARCHAR(20) NOT NULL,
    vente_origine_id VARCHAR(40) NULL DEFAULT NULL,
    montant_recu     INT         NOT NULL,
    montant_du       INT         NOT NULL,
    montant_remis    INT         NOT NULL,
    montant_initial  INT         NOT NULL,
    solde            INT         NOT NULL,
    client_id        VARCHAR(40) NULL DEFAULT NULL,
    emplacement_id   VARCHAR(40) NOT NULL,
    resume_caisse_id VARCHAR(40) NULL DEFAULT NULL,
    createur_id      VARCHAR(40) NOT NULL,
    approbateur_id   VARCHAR(40) NULL DEFAULT NULL,
    statut           VARCHAR(20) NOT NULL DEFAULT 'EN_COURS',
    created_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at       DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    version          INT         NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uk_ticket_monnaie_numero (numero),
    UNIQUE KEY uk_ticket_monnaie_vente_origine (vente_origine_id),
    KEY idx_ticket_monnaie_client (client_id, statut),
    KEY idx_ticket_monnaie_emplacement (emplacement_id, statut, created_at),
    KEY idx_ticket_monnaie_caisse (resume_caisse_id),
    CONSTRAINT ck_ticket_monnaie_montants CHECK (montant_initial > 0 AND solde >= 0 AND solde <= montant_initial
        AND montant_remis >= 0 AND montant_du = montant_initial + montant_remis AND montant_recu >= montant_du),
    CONSTRAINT ck_ticket_monnaie_statut CHECK (statut IN ('EN_COURS', 'SOLDE', 'ANNULE', 'BLOQUE'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS ticket_monnaie_mouvement (
    id                   VARCHAR(40)  NOT NULL,
    ticket_id            VARCHAR(40)  NOT NULL,
    type                 VARCHAR(20)  NOT NULL,
    montant              INT          NOT NULL,
    sens                 TINYINT      NOT NULL,
    solde_avant          INT          NOT NULL,
    solde_apres          INT          NOT NULL,
    vente_id             VARCHAR(40)  NULL DEFAULT NULL,
    mvt_caisse_id        VARCHAR(40)  NULL DEFAULT NULL,
    mouvement_origine_id VARCHAR(40)  NULL DEFAULT NULL,
    cle_idempotence      VARCHAR(80)  NOT NULL,
    user_id              VARCHAR(40)  NOT NULL,
    poste                VARCHAR(100) NULL DEFAULT NULL,
    resume_caisse_id     VARCHAR(40)  NULL DEFAULT NULL,
    motif                VARCHAR(255) NULL DEFAULT NULL,
    approbateur_id       VARCHAR(40)  NULL DEFAULT NULL,
    created_at           DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_ticket_monnaie_mvt_cle (cle_idempotence),
    KEY idx_ticket_monnaie_mvt_ticket (ticket_id, created_at),
    KEY idx_ticket_monnaie_mvt_vente (vente_id),
    KEY idx_ticket_monnaie_mvt_date (created_at),
    CONSTRAINT fk_ticket_monnaie_mvt_ticket FOREIGN KEY (ticket_id) REFERENCES ticket_monnaie (id),
    CONSTRAINT ck_ticket_monnaie_mvt CHECK (montant > 0 AND sens IN (1, -1) AND solde_avant >= 0 AND solde_apres >= 0
        AND solde_apres = solde_avant + sens * montant
        AND type IN ('CREATION', 'UTILISATION', 'REMBOURSEMENT', 'CORRECTION', 'ANNULATION'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS ticket_monnaie_rattachement (
    id             VARCHAR(40)  NOT NULL,
    ticket_id      VARCHAR(40)  NOT NULL,
    client_avant   VARCHAR(40)  NULL DEFAULT NULL,
    client_apres   VARCHAR(40)  NOT NULL,
    user_id        VARCHAR(40)  NOT NULL,
    approbateur_id VARCHAR(40)  NULL DEFAULT NULL,
    motif          VARCHAR(255) NOT NULL,
    created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ticket_monnaie_ratt_ticket (ticket_id),
    CONSTRAINT fk_ticket_monnaie_ratt_ticket FOREIGN KEY (ticket_id) REFERENCES ticket_monnaie (id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS ticket_monnaie_impression (
    id          VARCHAR(40) NOT NULL,
    ticket_id   VARCHAR(40) NOT NULL,
    mouvement_id VARCHAR(40) NULL DEFAULT NULL,
    type        VARCHAR(20) NOT NULL,
    user_id     VARCHAR(40) NOT NULL,
    created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_ticket_monnaie_imp_ticket (ticket_id),
    CONSTRAINT fk_ticket_monnaie_imp_ticket FOREIGN KEY (ticket_id) REFERENCES ticket_monnaie (id),
    CONSTRAINT ck_ticket_monnaie_imp CHECK (type IN ('ORIGINAL', 'DUPLICATA'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- 4. Parametres (decisions du 02/12 et du 03/12) : tout a 0 a la livraison. Un plafond absent, invalide ou a 0 interdit
--    tout ticket (jamais « sans limite ») ; les valeurs retenues (1 000 et 5 000) sont posees par l'officine.
INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`, `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
VALUES ('KEY_TICKET_MONNAIE_CREATION_ACTIF', '0', 'TICKET MONNAIE : CREATION A LA CLOTURE D''UNE VENTE EN ESPECES (0 OU 1)', 'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW()),
       ('KEY_TICKET_MONNAIE_UTILISATION_ACTIF', '0', 'TICKET MONNAIE : UTILISATION EN REGLEMENT D''UNE VENTE (0 OU 1)', 'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW()),
       ('KEY_TICKET_MONNAIE_PLAFOND', '0', 'TICKET MONNAIE : PLAFOND PAR TICKET EN FCFA, AU-DELA APPROBATION (0 : AUCUN TICKET)', 'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW()),
       ('KEY_TICKET_MONNAIE_PLAFOND_SESSION', '0', 'TICKET MONNAIE : PLAFOND CUMULE PAR SESSION DE CAISSE EN FCFA (0 : AUCUN TICKET)', 'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW());

-- 5. Droits. A l'installation, seuls les profils super administrateur (droit P_PROFIL_SUPER_ADMIN) les recoivent ;
--    l'officine les accorde ensuite (responsables pour l'approbation, la correction et le rattachement).
INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), d.nom, 'CUSTOMER', d.libelle, NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM (SELECT 'P_TICKET_MONNAIE_CONSULTER' nom, 'Ticket monnaie : consulter' libelle
        UNION ALL SELECT 'P_TICKET_MONNAIE_UTILISER', 'Ticket monnaie : utiliser en reglement'
        UNION ALL SELECT 'P_TICKET_MONNAIE_REMBOURSER', 'Ticket monnaie : rembourser'
        UNION ALL SELECT 'P_TICKET_MONNAIE_APPROUVER', 'Ticket monnaie : approuver au-dela du plafond'
        UNION ALL SELECT 'P_TICKET_MONNAIE_CORRIGER', 'Ticket monnaie : corriger'
        UNION ALL SELECT 'P_TICKET_MONNAIE_RATTACHER', 'Ticket monnaie : rattacher a un client'
        UNION ALL SELECT 'P_TICKET_MONNAIE_INVENTAIRE', 'Ticket monnaie : valider l''inventaire'
        UNION ALL SELECT 'P_TICKET_MONNAIE_PARAMETRER', 'Ticket monnaie : parametrer') d
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = d.nom);
INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), sa.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role_privelege sa
  JOIN t_privilege marque ON marque.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID AND marque.str_NAME = 'P_PROFIL_SUPER_ADMIN'
  JOIN t_privilege p ON p.str_NAME LIKE 'P\_TICKET\_MONNAIE\_%'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = sa.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);
