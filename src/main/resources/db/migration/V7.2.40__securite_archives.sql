-- =====================================================================
-- Cas 4, lot 4.C (archives de sauvegarde chiffrées, S6, Q4.3) :
--  - KEY_SECURITE_FICHIER_CLE_ARCHIVES : chemin du fichier de la clé des archives (chiffré DPAPI, écrit par
--    outils/officine/7-cle-archives.ps1) ; vide = C:\ProgramData\Prestige\archives.cle. Jamais la clé elle-même :
--    elle est gardée par le pharmacien hors du serveur ;
--  - t_securite_journal reçoit de nouvelles actions, écrites par les scripts de l'officine (compte de sauvegarde,
--    droit d'insertion posé par 2-configurer-mariadb.ps1 -CreerCompte) et par l'onglet Sécurité :
--    ESSAI_RESTAURATION (OK / ECHEC), CLE_ARCHIVES (OK / REFUSE / ECHEC), ARCHIVE_NON_CHIFFREE (ECHEC).
-- Tout reste inactif tant que KEY_SECURITE_BASE vaut 0. Rejouable ; aucune valeur secrète.
-- =====================================================================

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_SECURITE_FICHIER_CLE_ARCHIVES', '',
       'Sécurité de la base : fichier de la clé des archives de sauvegarde (DPAPI) ; vide = C:\\ProgramData\\Prestige\\archives.cle',
       'SYSTEME', 'enable', NOW(), NOW()
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM t_parameters p WHERE p.str_KEY = 'KEY_SECURITE_FICHIER_CLE_ARCHIVES');

ALTER TABLE t_securite_journal
    MODIFY COLUMN str_ACTION VARCHAR(40) NOT NULL
        COMMENT 'ROTATION, ALIAS, PURGE_COPIES, ESSAI_RESTAURATION, CLE_ARCHIVES, ARCHIVE_NON_CHIFFREE';
