-- Support du 08/12 (capitale et appaul) : environ 2 400 demandes d'interactions de plus de 5 s a l'ecran de vente, le
-- site des monographies ne repondant pas. Demande de l'utilisateur du 08/12 : monographies et alerte d'interactions
-- coupees en attendant une source locale (donnees en base, recherche sans internet).
UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY IN ('KEY_MONOGRAPHIE_ACTIF', 'KEY_INTERACTIONS_VENTE');
