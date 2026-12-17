-- Retour arriere de ug-ne-compter-qu-a-partir-de-l-activation.sql : remet les quantites UG d'origine.
UPDATE t_preenregistrement_detail d
JOIN sauvegarde_ug_avant_activation s ON s.lg_PREENREGISTREMENT_DETAIL_ID = d.lg_PREENREGISTREMENT_DETAIL_ID
SET d.int_UG = s.int_UG;

-- Controle : differences doit valoir 0. Ensuite seulement, la table de sauvegarde peut etre supprimee.
SELECT COUNT(*) AS lignes, SUM(d.int_UG <> s.int_UG) AS differences
FROM sauvegarde_ug_avant_activation s
JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = s.lg_PREENREGISTREMENT_DETAIL_ID;
