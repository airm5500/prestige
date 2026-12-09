-- =====================================================================
-- Plan du 08/12, point 3 : horaire habituel de chaque employe.
--
-- Une ligne par employe et par jour de la semaine travaille (1 = lundi ... 7 = dimanche) : debut, fin, pause. Un jour
-- sans ligne n'a pas d'horaire habituel. Quand le planning du jour n'est pas saisi et que l'employe a pointe, cet
-- horaire sert de reference au calcul du retard, du depart anticipe et des heures prevues (decision du 09/12).
-- Une fin avant le debut = fin le lendemain (garde de nuit), comme t_planning. Rejouable.
-- =====================================================================
CREATE TABLE IF NOT EXISTS t_horaire_habituel (
    employe_id    VARCHAR(40)  NOT NULL,
    jour_semaine  TINYINT      NOT NULL,
    debut         TIME         NOT NULL,
    fin           TIME         NOT NULL,
    pause_minutes INT          NOT NULL DEFAULT 0,
    updated_at    DATETIME     NULL,
    updated_by    VARCHAR(40)  NULL,
    PRIMARY KEY (employe_id, jour_semaine)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
