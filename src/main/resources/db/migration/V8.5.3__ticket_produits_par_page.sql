-- Demande du 11/12 : nombre de produits par page du ticket de caisse (40 par defaut, comme avant) ; au-dela, le ticket
-- continue sur la page suivante. Parametre absent : cree a 40 ; present : laisse tel quel. Rejouable sans doublon.
INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_TICKET_PRODUITS_PAR_PAGE', '40',
       'Nombre de produits par page ticket : au-dela, le ticket continue sur la page suivante (Page 1/2, 2/2)',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_TICKET_PRODUITS_PAR_PAGE');
