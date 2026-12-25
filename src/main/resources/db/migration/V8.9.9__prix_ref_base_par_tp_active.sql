-- Decision du 22/12/2026 : KEY_PRIX_REF_BASE_PAR_TP (V7.2.36) actif par defaut. A 1, chaque tiers-payant est calcule sur son
-- propre prix de reference (ou le prix de vente s'il n'en a pas). A 0 : le plus petit des prix de reference sert a tous.
-- Exemple : 6 345 F, MUGEFCI 70 % de 5 000, CMU 30 % de 4 000 : 3 500 + 1 200, client 1 645 (a 0 : 2 800 + 1 200, 2 345).
-- Sans prix de reference, ou avec un seul tiers-payant, le calcul est le meme a 0 et a 1.
-- Rejouable : un parametre remis a 0 ensuite par l'officine le reste (mention « actif par defaut »).
UPDATE t_parameters
SET str_VALUE = '1',
    str_DESCRIPTION = 'Vente assurance : base de calcul de chaque tiers-payant = son propre prix de reference (1, actif par defaut) ; 0 = le plus petit des prix de reference de la vente sert a tous',
    dt_UPDATED = NOW()
WHERE str_KEY = 'KEY_PRIX_REF_BASE_PAR_TP'
  AND IFNULL(str_DESCRIPTION, '') NOT LIKE '%actif par defaut%';
