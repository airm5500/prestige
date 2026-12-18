-- Retour arriere de valorisation-reserve-doublons.sql : les lignes retirees reprennent leur statut
-- et leur date de modification d'origine. A lancer en entier.
START TRANSACTION;
UPDATE t_type_stock_famille t JOIN sauvegarde_reserve_doublons s USING (lg_TYPE_STOCK_FAMILLE_ID)
SET t.str_STATUT = s.str_STATUT, t.dt_UPDATED = s.dt_UPDATED;
COMMIT;

-- Controle : doit rendre 0
SELECT COUNT(*) AS differences
FROM t_type_stock_famille t JOIN sauvegarde_reserve_doublons s USING (lg_TYPE_STOCK_FAMILLE_ID)
WHERE NOT (t.str_STATUT <=> s.str_STATUT);
