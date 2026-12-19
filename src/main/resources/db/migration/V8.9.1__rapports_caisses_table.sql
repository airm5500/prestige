-- Demande du 19/12 : la liste des caisses des « Rapports des caisses » ne tient pas dans t_parameters.str_VALUE
-- (254 caracteres) : une ligne par caisse (adresse, port, nom affiche, ordre de la liste). Le parametre
-- SUPPORT_RAPPORT_CAISSES de V8.9.0, jamais utilise en officine, est retire. Rejouable.
CREATE TABLE IF NOT EXISTS t_rapport_caisse (
    ordre   INT          NOT NULL,
    adresse VARCHAR(100) NOT NULL,
    port    INT          NOT NULL,
    libelle VARCHAR(60)  NOT NULL,
    PRIMARY KEY (ordre),
    UNIQUE KEY ux_rapport_caisse (adresse, port)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

DELETE FROM t_parameters WHERE str_KEY = 'SUPPORT_RAPPORT_CAISSES';
