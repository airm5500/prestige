-- =====================================================================
-- Contre-indications a la vente (demande du 05/12/2026) : le DOSSIER du
-- client (terrains et allergies coches, t_client_terrain) est croise avec
-- les produits de la vente. Voir docs/notices/CONTRE_INDICATIONS_VENTE.md.
--
-- 1. t_contre_indication_regle : les regles de l'officine, terrain x cible.
--    Cible MOT (mots du libelle, en debut de mot, separes par des
--    virgules ; str_EXCLURE : mots qui ecartent le produit, ex. formes
--    locales ; jamais « GEL » seul, qui veut dire gelule dans les
--    libelles : « AMOXICILLINE 500MG GEL »), DCI (lg_DCI_ID de t_dci) ou
--    ARTICLE (lg_FAMILLE_ID).
--    Gravite : 3 contre-indication absolue, 2 association deconseillee,
--    1 precaution d'emploi. Une regle ne se supprime pas : elle se
--    desactive (les levees tracees la gardent).
-- 2. t_contre_indication_levee : en mode B, la levee d'une contre-
--    indication absolue (vente, client, produit, regle, qui, quand). Une
--    seule trace par vente x client x produit x regle.
-- 3. Parametre KEY_CONTRE_INDICATION_MODE : A (avertissement, defaut) ou
--    B (la vente ne se termine pas tant qu'une contre-indication absolue
--    n'est pas levee).
-- 4. Droits P_CONTRE_INDICATION_LEVER (passer outre) et
--    P_CONTRE_INDICATION_REGLES (menu de gestion), donnes a l'installation
--    aux profils Pharmacien, Pharmacien Assistant, Administrateur et
--    Super Administrateur.
-- 5. Menu « Contre-indications » (SERVICE CLIENT).
-- 6. Liste de depart : regles « terrain » de la demonstration Posos, plus
--    allergies penicilline et sulfamides, A RELIRE par un pharmacien.
-- 7. Decision du 05/12 : alerte d'interactions entre produits activee
--    (KEY_INTERACTIONS_VENTE = 1).
--
-- Rien n'identifie le patient ici en dehors de lg_CLIENT_ID. Rejouable.
-- =====================================================================
CREATE TABLE IF NOT EXISTS t_contre_indication_regle (
    lg_REGLE_ID     VARCHAR(40)   NOT NULL,
    lg_TERRAIN_ID   VARCHAR(40)   NOT NULL,
    str_TYPE_CIBLE  VARCHAR(10)   NOT NULL DEFAULT 'MOT',
    str_CIBLE       VARCHAR(1000) NOT NULL,
    str_EXCLURE     VARCHAR(500)  NULL,
    str_LIBELLE     VARCHAR(80)   NOT NULL,
    int_GRAVITE     TINYINT       NOT NULL DEFAULT 1,
    str_MESSAGE     VARCHAR(500)  NOT NULL,
    str_CONDUITE    VARCHAR(500)  NULL,
    str_SOURCE      VARCHAR(200)  NULL,
    bool_ACTIF      TINYINT(1)    NOT NULL DEFAULT 1,
    bool_A_RELIRE   TINYINT(1)    NOT NULL DEFAULT 0,
    lg_USER_ID      VARCHAR(40)   NULL,
    dt_CREATED      DATETIME      NOT NULL,
    dt_UPDATED      DATETIME      NULL,
    PRIMARY KEY (lg_REGLE_ID),
    KEY t_contre_indication_regle_ix_terrain (lg_TERRAIN_ID, bool_ACTIF),
    CONSTRAINT t_contre_indication_regle_fk_terrain FOREIGN KEY (lg_TERRAIN_ID)
        REFERENCES t_terrain_clinique (lg_TERRAIN_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS t_contre_indication_levee (
    lg_LEVEE_ID             VARCHAR(40) NOT NULL,
    lg_PREENREGISTREMENT_ID VARCHAR(40) NOT NULL,
    lg_CLIENT_ID            VARCHAR(40) NOT NULL,
    lg_FAMILLE_ID           VARCHAR(40) NOT NULL,
    lg_REGLE_ID             VARCHAR(40) NOT NULL,
    lg_USER_ID              VARCHAR(40) NOT NULL,
    dt_CREATED              DATETIME    NOT NULL,
    PRIMARY KEY (lg_LEVEE_ID),
    UNIQUE KEY t_contre_indication_levee_uk (lg_PREENREGISTREMENT_ID, lg_CLIENT_ID, lg_FAMILLE_ID, lg_REGLE_ID),
    KEY t_contre_indication_levee_ix_date (dt_CREATED),
    CONSTRAINT t_contre_indication_levee_fk_regle FOREIGN KEY (lg_REGLE_ID)
        REFERENCES t_contre_indication_regle (lg_REGLE_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci;

INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`,
                                 `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
VALUES ('KEY_CONTRE_INDICATION_MODE', 'A',
        'CONTRE-INDICATIONS DU DOSSIER CLIENT A LA VENTE : A = AVERTISSEMENT, B = BLOQUER TANT QU''UNE CONTRE-INDICATION ABSOLUE N''EST PAS LEVEE',
        'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW());

-- Decision du 05/12/2026 : l'alerte d'interactions entre les produits de la vente est activee.
UPDATE t_parameters SET str_VALUE = '1', dt_UPDATED = NOW()
 WHERE str_KEY = 'KEY_INTERACTIONS_VENTE' AND str_VALUE <> '1';

INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), d.nom, 'CUSTOMER', d.libelle, NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM (SELECT 'P_CONTRE_INDICATION_LEVER' nom, 'Contre-indications : vendre quand meme (mode B)' libelle
        UNION ALL SELECT 'P_CONTRE_INDICATION_REGLES', 'Contre-indications : gerer les regles') d
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = d.nom);

INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role r
  JOIN t_privilege p ON p.str_NAME IN ('P_CONTRE_INDICATION_LEVER', 'P_CONTRE_INDICATION_REGLES')
 WHERE r.str_NAME IN ('Pharmacien', 'Pharmacien Assistant', 'Administrateur', 'Super Administrateur')
   AND NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = r.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);
-- les profils super administrateur renommes (marque P_PROFIL_SUPER_ADMIN) les recoivent aussi
INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), sa.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role_privelege sa
  JOIN t_privilege marque ON marque.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID AND marque.str_NAME = 'P_PROFIL_SUPER_ADMIN'
  JOIN t_privilege p ON p.str_NAME IN ('P_CONTRE_INDICATION_LEVER', 'P_CONTRE_INDICATION_REGLES')
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = sa.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Contre-indications : regles terrain / allergie x produit controlees a la vente', NULL,
       'Contre-indications', 'contreindications', c.lg_MENU_ID, 98, NULL, 'enable', 'P_CONTRE_INDICATION_REGLES',
       NOW(), NOW(), ''
  FROM t_sous_menu c
 WHERE c.str_COMPOSANT = 'ordonnanceclient'
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'contreindications')
 LIMIT 1;

-- Liste de depart (A RELIRE par un pharmacien). Identifiants fixes : rejouable. Un terrain absent ou retire de la liste
-- de l'officine ne recoit pas de regle.
INSERT IGNORE INTO t_contre_indication_regle (lg_REGLE_ID, lg_TERRAIN_ID, str_TYPE_CIBLE, str_CIBLE, str_EXCLURE,
                                              str_LIBELLE, int_GRAVITE, str_MESSAGE, str_CONDUITE, str_SOURCE,
                                              bool_ACTIF, bool_A_RELIRE, dt_CREATED)
SELECT d.id, t.lg_TERRAIN_ID, 'MOT', d.cible, d.exclure, d.libelle, d.gravite, d.message, d.conduite, d.source, 1, 1,
       NOW()
  FROM (SELECT 'CI_AINS_ULCERE' id, 'TERRAIN_ULCERE' terrain,
               'IBUPROFENE, IBUPROFEN, BRUFEN, ADVIL, NUROFEN, ANTARENE, DICLOFENAC, VOLTARENE, VOLTAREN, KETOPROFENE, PROFENID, NAPROXENE, APRANAX, PIROXICAM, MELOXICAM' cible,
               'COLL, COLLYRE, OVULE, OVULES, POMMADE, PDE, CREME, CR, EMULGEL, GEL DERM, GEL CUTANE, SPRAY CUTANE, PATCH, EMPLATRE' exclure,
               'AINS' libelle, 3 gravite,
               'AINS contre-indiqués en cas d''ulcère gastro-duodénal en évolution ou d''antécédent d''ulcère récidivant.' message,
               'Ne pas délivrer sans avis du prescripteur. Pour la douleur ou la fièvre : paracétamol.' conduite,
               'RCP ibuprofène / diclofénac' source
        UNION ALL SELECT 'CI_AINS_INSUF_CARDIAQUE', 'TERRAIN_INSUF_CARDIAQUE',
               'IBUPROFENE, IBUPROFEN, BRUFEN, ADVIL, NUROFEN, ANTARENE, DICLOFENAC, VOLTARENE, VOLTAREN, KETOPROFENE, PROFENID, NAPROXENE, APRANAX, PIROXICAM, MELOXICAM',
               'COLL, COLLYRE, OVULE, OVULES, POMMADE, PDE, CREME, CR, EMULGEL, GEL DERM, GEL CUTANE, SPRAY CUTANE, PATCH, EMPLATRE',
               'AINS', 3,
               'AINS contre-indiqués en cas d''insuffisance cardiaque sévère (rétention hydrosodée, décompensation).',
               'Ne pas délivrer sans avis du prescripteur. Pour la douleur ou la fièvre : paracétamol.',
               'RCP ibuprofène / diclofénac'
        UNION ALL SELECT 'CI_AINS_ALLERGIE_AINS', 'TERRAIN_ALLERGIE_AINS',
               'IBUPROFENE, IBUPROFEN, BRUFEN, ADVIL, NUROFEN, ANTARENE, DICLOFENAC, VOLTARENE, VOLTAREN, KETOPROFENE, PROFENID, NAPROXENE, APRANAX, PIROXICAM, MELOXICAM, ASPIRINE, ACIDE ACETYLSALICYLIQUE, ASPEGIC, KARDEGIC',
               NULL,
               'AINS (y compris aspirine)', 3,
               'Antécédent d''allergie ou d''asthme déclenché par un AINS : tous les AINS sont contre-indiqués.',
               'Ne pas délivrer. Pour la douleur ou la fièvre : paracétamol, après vérification de la tolérance.',
               'RCP ibuprofène / diclofénac'
        UNION ALL SELECT 'CI_AINS_ANTICOAGULANT', 'TERRAIN_ANTICOAGULANT',
               'IBUPROFENE, IBUPROFEN, BRUFEN, ADVIL, NUROFEN, ANTARENE, DICLOFENAC, VOLTARENE, VOLTAREN, KETOPROFENE, PROFENID, NAPROXENE, APRANAX, PIROXICAM, MELOXICAM',
               'COLL, COLLYRE, OVULE, OVULES, POMMADE, PDE, CREME, CR, EMULGEL, GEL DERM, GEL CUTANE, SPRAY CUTANE, PATCH, EMPLATRE',
               'AINS', 2,
               'Patient sous anticoagulant : les AINS augmentent le risque hémorragique (agression de la muqueuse digestive, effet antiplaquettaire).',
               'Éviter l''association ; pour la douleur ou la fièvre : paracétamol. Sinon, avis du prescripteur et surveillance.',
               'Thésaurus des interactions ANSM (AVK + AINS)'
        UNION ALL SELECT 'CI_AINS_HTA', 'TERRAIN_HTA',
               'IBUPROFENE, IBUPROFEN, BRUFEN, ADVIL, NUROFEN, ANTARENE, DICLOFENAC, VOLTARENE, VOLTAREN, KETOPROFENE, PROFENID, NAPROXENE, APRANAX, PIROXICAM, MELOXICAM',
               'COLL, COLLYRE, OVULE, OVULES, POMMADE, PDE, CREME, CR, EMULGEL, GEL DERM, GEL CUTANE, SPRAY CUTANE, PATCH, EMPLATRE',
               'AINS', 1,
               'Les AINS peuvent élever la pression artérielle et réduire l''effet des antihypertenseurs.',
               'Traitement court, à la dose minimale ; surveiller la tension. Préférer le paracétamol si possible.',
               'RCP ibuprofène / diclofénac'
        UNION ALL SELECT 'CI_CORTICOIDE_DIABETE', 'TERRAIN_DIABETE',
               'CELESTENE, BETAMETHASONE, SOLUPRED, PREDNISOLONE, PREDNISONE, CORTANCYL, DEXAMETHASONE, MEDROL, METHYLPREDNISOLONE',
               'COLL, COLLYRE, OVULE, OVULES, POMMADE, PDE, CREME, CR, GEL DERM, GTTE AURI, SOL AURI, SPRAY NASAL, LOTION',
               'Corticoïdes (voie générale)', 1,
               'Les corticoïdes élèvent la glycémie : risque de déséquilibre du diabète.',
               'Renforcer l''autosurveillance glycémique pendant le traitement ; prévenir le prescripteur si la glycémie monte.',
               'RCP prednisolone / bétaméthasone'
        UNION ALL SELECT 'CI_PENICILLINE_ALLERGIE', 'TERRAIN_ALLERGIE_PENICILLINE',
               'AMOXICILLINE, AMOXIL, CLAMOXYL, AUGMENTIN, AMPICILLINE, OXACILLINE, CLOXACILLINE, PENICILLINE, EXTENCILLINE, ORACILLINE',
               NULL,
               'Pénicillines', 3,
               'Allergie à la pénicilline : toutes les pénicillines sont contre-indiquées (risque de réaction grave).',
               'Ne pas délivrer. Contacter le prescripteur pour un antibiotique d''une autre famille.',
               'RCP des pénicillines'
        UNION ALL SELECT 'CI_SULFAMIDES_ALLERGIE', 'TERRAIN_ALLERGIE_SULFAMIDES',
               'COTRIMOXAZOLE, BACTRIM, SULFAMETHOXAZOLE, SULFADIAZINE',
               NULL,
               'Sulfamides antibactériens', 3,
               'Allergie aux sulfamides : les sulfamides antibactériens sont contre-indiqués.',
               'Ne pas délivrer. Contacter le prescripteur.',
               'RCP cotrimoxazole') d
  JOIN t_terrain_clinique t ON t.lg_TERRAIN_ID = d.terrain;
