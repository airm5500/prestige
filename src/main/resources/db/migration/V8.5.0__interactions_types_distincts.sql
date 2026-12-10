-- Interactions en local (contre-verification du 10/12) : une classe et une substance de meme nom sont deux membres
-- distincts. L'unicite d'un couple par source tient compte des types des deux cotes. Rejouable.

-- 1. Rangement : a cle egale (classe et substance homonymes), la classe d'abord, libelles permutes avec les types.
UPDATE t_interaction i
    JOIN (SELECT lg_INTERACTION_ID AS id, str_LIBELLE_A AS la, str_LIBELLE_B AS lb
          FROM t_interaction
          WHERE str_CLE_A = str_CLE_B AND str_TYPE_A = 'DCI' AND str_TYPE_B = 'CLASSE'
          GROUP BY lg_INTERACTION_ID, str_LIBELLE_A, str_LIBELLE_B) x ON x.id = i.lg_INTERACTION_ID
SET i.str_TYPE_A = 'CLASSE', i.str_TYPE_B = 'DCI', i.str_LIBELLE_A = x.lb, i.str_LIBELLE_B = x.la;

-- 2. Nouvelle unicite d'abord, l'ancienne ensuite : la table n'est jamais sans contrainte.
ALTER TABLE t_interaction ADD UNIQUE KEY IF NOT EXISTS t_interaction_uk_types
    (str_CLE_A, str_CLE_B, str_TYPE_A, str_TYPE_B, str_SOURCE);
ALTER TABLE t_interaction DROP INDEX IF EXISTS t_interaction_uk;
