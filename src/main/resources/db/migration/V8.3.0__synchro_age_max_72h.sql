-- Synchronisations des terminaux (05/12/2026, docs/notices/SYNCHRONISATIONS_TERMINAUX.md) : age maximal d'une
-- operation saisie hors ligne porte a 72 h par defaut (demande du 05/12). V8.2.9 l'avait livre a 0 (aucune limite) ;
-- seule la valeur livree est remplacee : une autre valeur deja reglee est gardee. 0 reste possible a la main.
--
-- Rejouable.

UPDATE t_parameters
SET str_VALUE       = '72',
    str_DESCRIPTION = 'TERMINAUX : AGE MAXIMAL EN HEURES D''UNE OPERATION SAISIE HORS LIGNE (72 PAR DEFAUT ; 0 : AUCUNE LIMITE)',
    dt_UPDATED      = NOW()
WHERE str_KEY = 'KEY_SYNCHRO_AGE_MAX_HEURES'
  AND TRIM(str_VALUE) = '0';

INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`,
                                 `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
VALUES ('KEY_SYNCHRO_AGE_MAX_HEURES', '72',
        'TERMINAUX : AGE MAXIMAL EN HEURES D''UNE OPERATION SAISIE HORS LIGNE (72 PAR DEFAUT ; 0 : AUCUNE LIMITE)',
        'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW());
