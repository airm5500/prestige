-- Garde de nuit (demande du 01/12) : une vente commencee ou mise en attente avant minuit reste reprenable (rappel,
-- ticket scanne, liste des ventes en attente) jusqu'a la fin de la garde. Format HH:mm ; 00:00 : aucune garde (regle
-- d'avant) ; 06:10 par defaut. Les ventes en attente de la veille sont retirees apres cette heure. Rejouable.
INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`, `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
    VALUES ('VENTE_FIN_GARDE', '06:10', 'FIN DE LA GARDE DE NUIT (HH:MM) : VENTES DE LA VEILLE REPRENABLES JUSQU''A CETTE HEURE', 'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW());
