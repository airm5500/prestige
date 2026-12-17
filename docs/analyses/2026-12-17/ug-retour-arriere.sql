-- Retour arriere de ug-ne-compter-qu-a-partir-de-l-activation.sql : remet les quantites UG d'origine.
-- Le declencheur de t_preenregistrement_detail ajoute des quantites a la statistique mensuelle
-- t_snapshot_famillesell a chaque ligne modifiee : on la garde de cote et on la remet a l'identique.
-- Lancer le script EN ENTIER, en une seule fois (une seule connexion).
DROP TEMPORARY TABLE IF EXISTS tmp_statistique_avant;
CREATE TEMPORARY TABLE tmp_statistique_avant (PRIMARY KEY (lg_SNAPSHOT_PRODUCTSELL_ID))
SELECT * FROM t_snapshot_famillesell;

START TRANSACTION;

UPDATE t_preenregistrement_detail d
JOIN sauvegarde_ug_avant_activation s ON s.lg_PREENREGISTREMENT_DETAIL_ID = d.lg_PREENREGISTREMENT_DETAIL_ID
SET d.int_UG = s.int_UG
WHERE d.int_UG <> s.int_UG;

DELETE s FROM t_snapshot_famillesell s
LEFT JOIN tmp_statistique_avant a ON a.lg_SNAPSHOT_PRODUCTSELL_ID = s.lg_SNAPSHOT_PRODUCTSELL_ID
WHERE a.lg_SNAPSHOT_PRODUCTSELL_ID IS NULL;

UPDATE t_snapshot_famillesell s
JOIN tmp_statistique_avant a ON a.lg_SNAPSHOT_PRODUCTSELL_ID = s.lg_SNAPSHOT_PRODUCTSELL_ID
SET s.int_NUMBER_JANUARY = a.int_NUMBER_JANUARY,
    s.int_NUMBER_FEBRUARY = a.int_NUMBER_FEBRUARY,
    s.int_NUMBER_MARCH = a.int_NUMBER_MARCH,
    s.int_NUMBER_APRIL = a.int_NUMBER_APRIL,
    s.int_NUMBER_MAY = a.int_NUMBER_MAY,
    s.int_NUMBER_JUNE = a.int_NUMBER_JUNE,
    s.int_NUMBER_JULY = a.int_NUMBER_JULY,
    s.int_NUMBER_AUGUST = a.int_NUMBER_AUGUST,
    s.int_NUMBER_SEPTEMBER = a.int_NUMBER_SEPTEMBER,
    s.int_NUMBER_OCTOBER = a.int_NUMBER_OCTOBER,
    s.int_NUMBER_NOVEMBER = a.int_NUMBER_NOVEMBER,
    s.int_NUMBER_DECEMBER = a.int_NUMBER_DECEMBER,
    s.dt_UPDATED = a.dt_UPDATED
WHERE NOT (s.dt_UPDATED <=> a.dt_UPDATED);

COMMIT;

-- Controle : differences doit valoir 0. Ensuite seulement, la table de sauvegarde peut etre supprimee.
SELECT COUNT(*) AS lignes, SUM(d.int_UG <> s.int_UG) AS differences
FROM sauvegarde_ug_avant_activation s
JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = s.lg_PREENREGISTREMENT_DETAIL_ID;
