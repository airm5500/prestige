-- Plan du 27/12, point 6 : nombre total de tickets d'une vente avec avoir a l'encaissement (assurance : exemplaires des
-- organismes compris). 0 ou 1 : comme une vente ordinaire. Parametre deja present : laisse tel quel. Rejouable.
INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_NOMBRE_TICKETS_AVOIR', '2', 'Nombre de tickets imprimes pour une vente avec avoir', 'CUSTOMER', 'enable',
       NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_NOMBRE_TICKETS_AVOIR');
