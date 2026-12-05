-- Synchronisations des terminaux (05/12/2026, docs/notices/SYNCHRONISATIONS_TERMINAUX.md).
--
-- 1. KEY_OFFICINE_IDENTIFIANT : identifiant stable et aleatoire de CETTE base, tire une seule fois ici. Le telephone le
--    lit a la connexion (v1/app-vente/capacites) et l'attache a chaque operation mise en file (en-tete X-Officine) :
--    une operation saisie dans une autre officine est refusee sans rien ecrire. Pas lg_OFFICINE_ID : il est le meme
--    dans les bases copiees d'un modele.
-- 2. KEY_SYNCHRO_AGE_MAX_HEURES : age maximal d'une operation en file (en-tete X-Saisie-Le). Livre a 0 : aucune
--    limite, rien ne change.
-- 3. t_synchro_terminal : une ligne par envoi venu d'une file (appareil, utilisateur, type, route, cle, heure de
--    saisie, heure de reception, resultat). Jamais le corps de la requete.
-- 4. t_synchro_terminal_etat : ce que chaque terminal annonce a la connexion (operations en attente, plus ancienne).
-- 5. Droit P_SM_SYNCHRO_TERMINAUX et sous-menu « Synchronisations des terminaux » (a cote de « Fichier Journal »),
--    declare aussi dans correctifs-affichage.js.
--
-- Rejouable.

INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`,
                                 `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
VALUES ('KEY_OFFICINE_IDENTIFIANT', REPLACE(UUID(), '-', ''),
        'IDENTIFIANT DE CETTE OFFICINE POUR LES TERMINAUX (NE PAS COPIER D''UNE OFFICINE A L''AUTRE)',
        'SYSTEME', 'enable', NULL, NULL, NOW(), NOW());

INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`,
                                 `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
VALUES ('KEY_SYNCHRO_AGE_MAX_HEURES', '0',
        'TERMINAUX : AGE MAXIMAL EN HEURES D''UNE OPERATION SAISIE HORS LIGNE (0 : AUCUNE LIMITE)',
        'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW());

CREATE TABLE IF NOT EXISTS t_synchro_terminal (
    id BIGINT NOT NULL AUTO_INCREMENT,
    recu_le DATETIME(3) NOT NULL,
    saisie_le DATETIME NULL,
    appareil VARCHAR(12) NULL,
    poste VARCHAR(60) NULL,
    utilisateur_id VARCHAR(40) NULL,
    type_operation VARCHAR(30) NOT NULL,
    route VARCHAR(200) NOT NULL,
    client_ref VARCHAR(64) NULL,
    officine_origine VARCHAR(40) NULL,
    officine_origine_nom VARCHAR(60) NULL,
    resultat VARCHAR(12) NOT NULL,
    code VARCHAR(30) NULL,
    motif VARCHAR(255) NULL,
    statut_http SMALLINT NULL,
    duree_ms INT NULL,
    PRIMARY KEY (id),
    KEY idx_synchro_terminal_recu (recu_le),
    KEY idx_synchro_terminal_ref (client_ref),
    KEY idx_synchro_terminal_appareil (appareil, recu_le)
);

CREATE TABLE IF NOT EXISTS t_synchro_terminal_etat (
    terminal VARCHAR(64) NOT NULL,
    appareil VARCHAR(12) NULL,
    poste VARCHAR(60) NULL,
    utilisateur_id VARCHAR(40) NULL,
    en_attente INT NOT NULL,
    plus_ancienne DATETIME NULL,
    par_type VARCHAR(500) NULL,
    officine_annoncee VARCHAR(40) NULL,
    annonce_le DATETIME(3) NOT NULL,
    PRIMARY KEY (terminal)
);

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`,
                         `dt_CREATED`, `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_SM_SYNCHRO_TERMINAUX', 'CUSTOMER',
       'MENU PHARMACIEN - Synchronisations des terminaux (envois hors ligne)', NULL, NOW(), NULL, NOW(), NULL, 'enable'
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_SM_SYNCHRO_TERMINAUX');

-- profils administrateur, super administrateur, pharmacien, et le compte admin
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), src.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT rp.lg_ROLE_ID FROM t_role_privelege rp
          JOIN t_privilege modele ON modele.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
         WHERE modele.str_NAME IN ('P_PROFIL_SUPER_ADMIN', 'P_PROFIL_ADMIN', 'P_PROFIL_PHARMACIEN')
        UNION
        SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID
         WHERE u.str_LOGIN = 'admin') src
  JOIN t_privilege cible ON cible.str_NAME = 'P_SM_SYNCHRO_TERMINAUX'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = src.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Envois des terminaux hors ligne : recus, deja recus, refuses ; operations en attente',
       NULL, 'Synchronisations des terminaux', 'synchroterminaux', c.lg_MENU_ID, c.int_PRIORITY + 1, NULL,
       'enable', 'P_SM_SYNCHRO_TERMINAUX', NOW(), NOW(), ''
  FROM t_sous_menu c
 WHERE c.str_COMPOSANT = 'logfile'
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'synchroterminaux')
 LIMIT 1;

-- base sans « Fichier Journal » : rattachement au menu '10', comme les autres journaux
INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Envois des terminaux hors ligne : recus, deja recus, refuses ; operations en attente',
       NULL, 'Synchronisations des terminaux', 'synchroterminaux', '10', 1, NULL,
       'enable', 'P_SM_SYNCHRO_TERMINAUX', NOW(), NOW(), ''
  FROM t_menu m
 WHERE m.lg_MENU_ID = '10'
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'synchroterminaux')
 LIMIT 1;
