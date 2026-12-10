-- =====================================================================
-- Interactions medicamenteuses en local (support et decisions du 08/12/2026).
-- La vente ne lit plus aucun site : elle lit t_interaction, remplie en
-- tache de fond (Mayite, chaque semaine et par bouton), par fichier et par
-- l'officine. Voir docs/notices/INTERACTIONS_LOCALES.md.
--
-- 1. t_interaction : un couple sans ordre (cle A <= cle B), unique par
--    source. Cle = libelle sans accents ni casse (InteractionsLocales.cle).
--    Gravite : 4 contre-indication, 3 association deconseillee,
--    2 precaution d'emploi, 1 a prendre en compte. Un couple tire d'un
--    texte libre (Mayite) est A RELIRE ; il s'affiche avec cette mention.
--    str_ORIGINE : cle de la DCI dont la page Mayite a donne le couple.
-- 2. t_interaction_classe : classe -> substance (« AINS » -> ibuprofene),
--    les textes citant souvent une classe.
-- 3. t_interaction_maj : journal des mises a jour (lu par le menu).
-- 4. t_interaction_proposition_dci : liens article -> DCI trouves par
--    Mayite, proposes dans l'onglet « Gestion DCI » (jamais d'office).
-- 5. Parametres de la mise a jour hebdomadaire ; droit
--    P_INTERACTIONS_REGLES et menu « Interactions » (SERVICE CLIENT).
-- 6. Couples de depart, A RELIRE par un pharmacien.
-- KEY_INTERACTIONS_VENTE n'est pas touche (reste a 0 depuis V8.3.7).
-- Rejouable.
-- =====================================================================
CREATE TABLE IF NOT EXISTS t_interaction (
    lg_INTERACTION_ID VARCHAR(40)   NOT NULL,
    str_TYPE_A        VARCHAR(10)   NOT NULL,
    str_CLE_A         VARCHAR(120)  NOT NULL,
    str_LIBELLE_A     VARCHAR(120)  NOT NULL,
    str_TYPE_B        VARCHAR(10)   NOT NULL,
    str_CLE_B         VARCHAR(120)  NOT NULL,
    str_LIBELLE_B     VARCHAR(120)  NOT NULL,
    int_GRAVITE       TINYINT       NOT NULL DEFAULT 1,
    str_NIVEAU        VARCHAR(40)   NOT NULL,
    str_ANALYSE       VARCHAR(1000) NULL,
    str_CONSEIL       VARCHAR(1000) NULL,
    str_SOURCE        VARCHAR(10)   NOT NULL,
    str_REF_SOURCE    VARCHAR(60)   NULL,
    str_ORIGINE       VARCHAR(120)  NULL,
    str_EXTRAIT       VARCHAR(500)  NULL,
    str_EMPREINTE     VARCHAR(64)   NULL,
    bool_ACTIF        TINYINT(1)    NOT NULL DEFAULT 1,
    bool_A_RELIRE     TINYINT(1)    NOT NULL DEFAULT 0,
    dt_SOURCE         DATETIME      NULL,
    lg_USER_ID        VARCHAR(40)   NULL,
    dt_CREATED        DATETIME      NOT NULL,
    dt_UPDATED        DATETIME      NULL,
    PRIMARY KEY (lg_INTERACTION_ID),
    UNIQUE KEY t_interaction_uk (str_CLE_A, str_CLE_B, str_SOURCE),
    KEY t_interaction_ix_b (str_CLE_B, bool_ACTIF),
    KEY t_interaction_ix_origine (str_SOURCE, str_ORIGINE)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS t_interaction_classe (
    str_CLE_CLASSE     VARCHAR(120) NOT NULL,
    str_LIBELLE_CLASSE VARCHAR(120) NOT NULL,
    str_CLE_DCI        VARCHAR(120) NOT NULL,
    str_LIBELLE_DCI    VARCHAR(120) NOT NULL,
    str_SOURCE         VARCHAR(10)  NOT NULL,
    dt_CREATED         DATETIME     NOT NULL,
    PRIMARY KEY (str_CLE_CLASSE, str_CLE_DCI, str_SOURCE),
    KEY t_interaction_classe_ix_dci (str_CLE_DCI)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS t_interaction_maj (
    lg_MAJ_ID       VARCHAR(40)  NOT NULL,
    str_ORIGINE     VARCHAR(10)  NOT NULL,
    str_DECLENCHEUR VARCHAR(10)  NOT NULL,
    lg_USER_ID      VARCHAR(40)  NULL,
    dt_DEBUT        DATETIME     NOT NULL,
    dt_FIN          DATETIME     NULL,
    str_ETAT        VARCHAR(12)  NOT NULL,
    int_LUES        INT          NOT NULL DEFAULT 0,
    int_CREES       INT          NOT NULL DEFAULT 0,
    int_MODIFIEES   INT          NOT NULL DEFAULT 0,
    int_INCHANGEES  INT          NOT NULL DEFAULT 0,
    int_PROPOSITIONS INT         NOT NULL DEFAULT 0,
    int_ERREURS     INT          NOT NULL DEFAULT 0,
    str_MESSAGE     VARCHAR(500) NULL,
    PRIMARY KEY (lg_MAJ_ID),
    KEY t_interaction_maj_ix_debut (dt_DEBUT)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci;

CREATE TABLE IF NOT EXISTS t_interaction_proposition_dci (
    lg_FAMILLE_ID  VARCHAR(40)  NOT NULL,
    str_NOM_DCI    VARCHAR(120) NOT NULL,
    str_REF_SOURCE VARCHAR(60)  NULL,
    str_NOM_SOURCE VARCHAR(200) NULL,
    dt_CREATED     DATETIME     NOT NULL,
    PRIMARY KEY (lg_FAMILLE_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3 COLLATE=utf8mb3_general_ci;

INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`,
                                 `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
VALUES ('KEY_INTERACTIONS_MAJ_JOUR', '7',
        'INTERACTIONS : JOUR DE LA MISE A JOUR MAYITE HEBDOMADAIRE (1 = LUNDI ... 7 = DIMANCHE, 0 = JAMAIS), LA NUIT',
        'SYSTEME', 'enable', NULL, NULL, NOW(), NOW()),
       ('KEY_INTERACTIONS_MAJ_PAGES', '1500',
        'INTERACTIONS : NOMBRE MAXIMAL DE PAGES MAYITE LUES PAR MISE A JOUR (LA SUIVANTE REPREND LA OU ELLE S''EST ARRETEE)',
        'SYSTEME', 'enable', NULL, NULL, NOW(), NOW()),
       ('KEY_INTERACTIONS_MAJ_DELAI_MS', '2000',
        'INTERACTIONS : PAUSE ENTRE DEUX PAGES MAYITE (MILLISECONDES)', 'SYSTEME', 'enable', NULL, NULL, NOW(), NOW()),
       ('KEY_INTERACTIONS_MAJ_REPRISE', '',
        'INTERACTIONS : POINT DE REPRISE DE LA MISE A JOUR MAYITE (TENU PAR PRESTIGE)', 'SYSTEME', 'enable', NULL, NULL,
        NOW(), NOW());

INSERT INTO t_privilege (lg_PRIVELEGE_ID, str_NAME, str_TYPE, str_DESCRIPTION, lg_PRIVELEGE_ID_DEP, dt_CREATED,
                         lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
SELECT LEFT(UUID(), 40), 'P_INTERACTIONS_REGLES', 'CUSTOMER', 'Interactions : gerer et mettre a jour les couples',
       NULL, NOW(), NULL, NOW(), NULL, 'enable'
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_INTERACTIONS_REGLES');

INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role r
  JOIN t_privilege p ON p.str_NAME = 'P_INTERACTIONS_REGLES'
 WHERE r.str_NAME IN ('Pharmacien', 'Pharmacien Assistant', 'Administrateur', 'Super Administrateur')
   AND NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = r.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);
INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)
SELECT LEFT(UUID(), 40), sa.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role_privelege sa
  JOIN t_privilege marque ON marque.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID AND marque.str_NAME = 'P_PROFIL_SUPER_ADMIN'
  JOIN t_privilege p ON p.str_NAME = 'P_INTERACTIONS_REGLES'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege rp WHERE rp.lg_ROLE_ID = sa.lg_ROLE_ID
                      AND rp.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Interactions : couples de substances et de classes controles a la vente', NULL,
       'Interactions', 'interactionsmedicaments', c.lg_MENU_ID, 99, NULL, 'enable', 'P_INTERACTIONS_REGLES',
       NOW(), NOW(), ''
  FROM t_sous_menu c
 WHERE c.str_COMPOSANT = 'ordonnanceclient'
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'interactionsmedicaments')
 LIMIT 1;

-- Classes de depart (A RELIRE). Cles : minuscules, sans accents, un espace entre les mots.
INSERT IGNORE INTO t_interaction_classe (str_CLE_CLASSE, str_LIBELLE_CLASSE, str_CLE_DCI, str_LIBELLE_DCI, str_SOURCE,
                                         dt_CREATED)
VALUES
       ('ains', 'AINS', 'ibuprofene', 'Ibuprofène', 'DEPART', NOW()),
       ('ains', 'AINS', 'diclofenac', 'Diclofénac', 'DEPART', NOW()),
       ('ains', 'AINS', 'ketoprofene', 'Kétoprofène', 'DEPART', NOW()),
       ('ains', 'AINS', 'naproxene', 'Naproxène', 'DEPART', NOW()),
       ('ains', 'AINS', 'piroxicam', 'Piroxicam', 'DEPART', NOW()),
       ('ains', 'AINS', 'meloxicam', 'Méloxicam', 'DEPART', NOW()),
       ('ains', 'AINS', 'acide mefenamique', 'Acide méfénamique', 'DEPART', NOW()),
       ('ains', 'AINS', 'indometacine', 'Indométacine', 'DEPART', NOW()),
       ('ains', 'AINS', 'celecoxib', 'Célécoxib', 'DEPART', NOW()),
       ('anticoagulants oraux', 'Anticoagulants oraux', 'warfarine', 'Warfarine', 'DEPART', NOW()),
       ('anticoagulants oraux', 'Anticoagulants oraux', 'acenocoumarol', 'Acénocoumarol', 'DEPART', NOW()),
       ('anticoagulants oraux', 'Anticoagulants oraux', 'fluindione', 'Fluindione', 'DEPART', NOW()),
       ('iec', 'IEC', 'captopril', 'Captopril', 'DEPART', NOW()),
       ('iec', 'IEC', 'enalapril', 'Énalapril', 'DEPART', NOW()),
       ('iec', 'IEC', 'lisinopril', 'Lisinopril', 'DEPART', NOW()),
       ('iec', 'IEC', 'ramipril', 'Ramipril', 'DEPART', NOW()),
       ('iec', 'IEC', 'perindopril', 'Périndopril', 'DEPART', NOW()),
       ('diuretiques epargneurs de potassium', 'Diurétiques épargneurs de potassium', 'spironolactone', 'Spironolactone', 'DEPART', NOW()),
       ('diuretiques epargneurs de potassium', 'Diurétiques épargneurs de potassium', 'amiloride', 'Amiloride', 'DEPART', NOW()),
       ('diuretiques epargneurs de potassium', 'Diurétiques épargneurs de potassium', 'eplerenone', 'Éplérénone', 'DEPART', NOW()),
       ('derives nitres', 'Dérivés nitrés', 'isosorbide dinitrate', 'Isosorbide dinitrate', 'DEPART', NOW()),
       ('derives nitres', 'Dérivés nitrés', 'trinitrine', 'Trinitrine', 'DEPART', NOW()),
       ('derives nitres', 'Dérivés nitrés', 'molsidomine', 'Molsidomine', 'DEPART', NOW()),
       ('inhibiteurs de la phosphodiesterase de type 5', 'Inhibiteurs de la phosphodiestérase de type 5', 'sildenafil', 'Sildénafil', 'DEPART', NOW()),
       ('inhibiteurs de la phosphodiesterase de type 5', 'Inhibiteurs de la phosphodiestérase de type 5', 'tadalafil', 'Tadalafil', 'DEPART', NOW()),
       ('inhibiteurs de la phosphodiesterase de type 5', 'Inhibiteurs de la phosphodiestérase de type 5', 'vardenafil', 'Vardénafil', 'DEPART', NOW()),
       ('fluoroquinolones', 'Fluoroquinolones', 'ciprofloxacine', 'Ciprofloxacine', 'DEPART', NOW()),
       ('fluoroquinolones', 'Fluoroquinolones', 'ofloxacine', 'Ofloxacine', 'DEPART', NOW()),
       ('fluoroquinolones', 'Fluoroquinolones', 'levofloxacine', 'Lévofloxacine', 'DEPART', NOW()),
       ('fluoroquinolones', 'Fluoroquinolones', 'norfloxacine', 'Norfloxacine', 'DEPART', NOW()),
       ('sels de fer', 'Sels de fer', 'sulfate ferreux', 'Sulfate ferreux', 'DEPART', NOW()),
       ('sels de fer', 'Sels de fer', 'fumarate ferreux', 'Fumarate ferreux', 'DEPART', NOW()),
       ('sels de fer', 'Sels de fer', 'fer', 'Fer', 'DEPART', NOW());

-- Couples de depart (references usuelles, A RELIRE par un pharmacien). Identifiants fixes : rejouable.
INSERT IGNORE INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A, str_TYPE_B, str_CLE_B,
                                  str_LIBELLE_B, int_GRAVITE, str_NIVEAU, str_ANALYSE, str_CONSEIL, str_SOURCE,
                                  bool_ACTIF, bool_A_RELIRE, dt_CREATED)
VALUES
       ('DEPART_01', 'CLASSE', 'ains', 'AINS', 'CLASSE', 'ains', 'AINS', 3, 'Association déconseillée', 'Majoration du risque ulcérogène et hémorragique digestif.', 'Éviter d''associer deux AINS.', 'DEPART', 1, 1, NOW()),
       ('DEPART_02', 'CLASSE', 'ains', 'AINS', 'CLASSE', 'anticoagulants oraux', 'Anticoagulants oraux', 3, 'Association déconseillée', 'Augmentation du risque hémorragique.', 'Préférer le paracétamol ; sinon avis du prescripteur et surveillance.', 'DEPART', 1, 1, NOW()),
       ('DEPART_03', 'CLASSE', 'ains', 'AINS', 'CLASSE', 'iec', 'IEC', 2, 'Précaution d''emploi', 'Insuffisance rénale aiguë chez le patient à risque (âgé, déshydraté).', 'Bien boire ; surveiller la fonction rénale.', 'DEPART', 1, 1, NOW()),
       ('DEPART_04', 'CLASSE', 'diuretiques epargneurs de potassium', 'Diurétiques épargneurs de potassium', 'CLASSE', 'iec', 'IEC', 3, 'Association déconseillée', 'Hyperkaliémie potentiellement létale.', 'Avis du prescripteur ; contrôle de la kaliémie.', 'DEPART', 1, 1, NOW()),
       ('DEPART_05', 'CLASSE', 'derives nitres', 'Dérivés nitrés', 'CLASSE', 'inhibiteurs de la phosphodiesterase de type 5', 'Inhibiteurs de la phosphodiestérase de type 5', 4, 'Contre-indication', 'Hypotension brutale, risque de syncope.', 'Ne pas délivrer ensemble.', 'DEPART', 1, 1, NOW()),
       ('DEPART_06', 'DCI', 'clarithromycine', 'Clarithromycine', 'DCI', 'simvastatine', 'Simvastatine', 4, 'Contre-indication', 'Risque majoré de rhabdomyolyse.', 'Ne pas associer ; avis du prescripteur.', 'DEPART', 1, 1, NOW()),
       ('DEPART_07', 'DCI', 'erythromycine', 'Érythromycine', 'DCI', 'simvastatine', 'Simvastatine', 4, 'Contre-indication', 'Risque majoré de rhabdomyolyse.', 'Ne pas associer ; avis du prescripteur.', 'DEPART', 1, 1, NOW()),
       ('DEPART_08', 'CLASSE', 'fluoroquinolones', 'Fluoroquinolones', 'CLASSE', 'sels de fer', 'Sels de fer', 2, 'Précaution d''emploi', 'Diminution de l''absorption de la fluoroquinolone.', 'Prendre le fer à plus de 2 heures d''intervalle.', 'DEPART', 1, 1, NOW()),
       ('DEPART_09', 'DCI', 'doxycycline', 'Doxycycline', 'CLASSE', 'sels de fer', 'Sels de fer', 2, 'Précaution d''emploi', 'Diminution de l''absorption de la doxycycline.', 'Prendre le fer à plus de 2 heures d''intervalle.', 'DEPART', 1, 1, NOW()),
       ('DEPART_10', 'DCI', 'ethinylestradiol', 'Éthinylestradiol', 'DCI', 'rifampicine', 'Rifampicine', 3, 'Association déconseillée', 'Diminution de l''efficacité contraceptive.', 'Utiliser en plus une contraception mécanique.', 'DEPART', 1, 1, NOW()),
       ('DEPART_11', 'CLASSE', 'ains', 'AINS', 'DCI', 'methotrexate', 'Méthotrexate', 2, 'Précaution d''emploi', 'Augmentation de la toxicité hématologique du méthotrexate.', 'Surveiller la numération et la fonction rénale.', 'DEPART', 1, 1, NOW()),
       ('DEPART_12', 'DCI', 'allopurinol', 'Allopurinol', 'DCI', 'azathioprine', 'Azathioprine', 3, 'Association déconseillée', 'Augmentation de la toxicité hématologique de l''azathioprine.', 'Avis du prescripteur ; surveillance de la numération.', 'DEPART', 1, 1, NOW());
