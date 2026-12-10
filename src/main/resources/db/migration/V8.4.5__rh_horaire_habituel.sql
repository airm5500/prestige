-- =====================================================================
-- Plan du 08/12, point 3 : horaire habituel de chaque employe, par version.
--
-- Une version = un employe et une date d'effet (depuis) ; elle porte une ligne marqueur (jour_semaine = 0) et une
-- ligne par jour travaille (1 = lundi ... 7 = dimanche) : debut, fin, pause. Quand le planning du jour n'est pas
-- saisi et que l'employe a pointe, l'horaire de la version en vigueur ce jour-la sert de reference au retard, au
-- depart anticipe et aux heures prevues (decision du 09/12). La premiere version vaut aussi pour le passe
-- (depuis = 2000-01-01) ; une modification vaut a partir du jour ou elle est enregistree : les rapports des jours
-- passes ne changent pas. Fin avant debut = fin le lendemain (garde de nuit), comme t_planning. Rejouable.
-- =====================================================================
CREATE TABLE IF NOT EXISTS t_horaire_habituel (
    employe_id    VARCHAR(40)  NOT NULL,
    depuis        DATE         NOT NULL,
    jour_semaine  TINYINT      NOT NULL,
    debut         TIME         NULL,
    fin           TIME         NULL,
    pause_minutes INT          NOT NULL DEFAULT 0,
    updated_at    DATETIME     NULL,
    updated_by    VARCHAR(40)  NULL,
    PRIMARY KEY (employe_id, depuis, jour_semaine)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb3;
