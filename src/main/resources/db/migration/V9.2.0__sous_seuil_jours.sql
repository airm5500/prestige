-- 28/12 : « Sous seuil, a decider ». Un produit remis en suggestion n'est pas ajoute en plus a la suggestion automatique
-- par une vente pendant ce nombre de jours. 15 = comportement actuel ; 0 = une vente l'ajoute aussitot. Rejouable.
INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_SOUS_SEUIL_JOURS', '15',
       'Sous seuil, a decider : nombre de jours pendant lesquels une vente n''ajoute pas en double un produit deja remis en suggestion (0 a 365)',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_SOUS_SEUIL_JOURS');
