-- Interactions en local (contre-verification du 10/12) : une classe et une substance de meme nom sont deux membres
-- distincts. L'unicite d'un couple par source tient compte des types des deux cotes. Rejouable.
ALTER TABLE t_interaction DROP INDEX IF EXISTS t_interaction_uk;
ALTER TABLE t_interaction ADD UNIQUE KEY IF NOT EXISTS t_interaction_uk_types
    (str_CLE_A, str_CLE_B, str_TYPE_A, str_TYPE_B, str_SOURCE);
