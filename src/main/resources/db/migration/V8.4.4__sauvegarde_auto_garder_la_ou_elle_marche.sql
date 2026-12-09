-- Demande du 09/12, point 5, choix de l'utilisateur « Garder là où elle marche ».
-- Avant : KEY_SAUVEGARDE_ACTIVE absent (ou valeur autre que 0) = sauvegarde automatique active. Depuis V8.4.3 et
-- SauvegardeService.estActive : seule la valeur 1 l'active. Pour qu'une officine où elle tourne ne la perde pas à la
-- mise à jour, le réglage est figé une fois pour toutes :
--   1 là où une sauvegarde AUTOMATIQUE a déjà réussi (t_sauvegarde) ;
--   0 ailleurs (installation neuve, ou sauvegarde automatique jamais réussie).
-- Une valeur 0 ou 1 déjà posée est gardée telle quelle (choix fait dans l'écran), même entourée d'espaces, de
-- tabulations ou de retours à la ligne (SauvegardeService.estActive les retire). Une valeur vide ou autre, que
-- l'ancien code lisait « active », suit la même règle que l'absence. Rejouable.
INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT)
SELECT 'KEY_SAUVEGARDE_ACTIVE',
       CASE WHEN EXISTS (SELECT 1 FROM t_sauvegarde WHERE origine = 'AUTOMATIQUE' AND statut = 'REUSSIE')
            THEN '1' ELSE '0' END,
       'Sauvegardes : automatique (1) ou non (0, ou absent), aux horaires de KEY_SAUVEGARDE_HORAIRES',
       'SYSTEME', 'enable'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_SAUVEGARDE_ACTIVE');

UPDATE t_parameters
SET str_VALUE = CASE WHEN EXISTS (SELECT 1 FROM t_sauvegarde WHERE origine = 'AUTOMATIQUE' AND statut = 'REUSSIE')
                     THEN '1' ELSE '0' END
WHERE str_KEY = 'KEY_SAUVEGARDE_ACTIVE'
  AND (str_VALUE IS NULL OR str_VALUE NOT REGEXP '^[[:space:]]*[01][[:space:]]*$');
