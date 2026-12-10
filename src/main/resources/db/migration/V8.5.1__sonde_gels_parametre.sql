-- Demande du 10/12 : sonde des gels de page integree a Prestige (gels de la caisse 1 de moaye et de la capitale).
--   SONDE_GELS_ACTIF = 1 : chaque poste mesure le delai de ses touches et ses gels (page bloquee plus de 1 s) et en
--   envoie un resume toutes les 60 s, ecrit dans logs/sonde-gels-AAAA-MM-JJ.log du domaine ; 0 (defaut) : rien.
-- Parametre absent : cree a 0 ; present : laisse tel quel. Rejouable sans erreur ni doublon.

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'SONDE_GELS_ACTIF', '0',
       'Sonde des gels de page : 1 = chaque poste mesure ses touches lentes et ses gels, resume ecrit dans logs/sonde-gels-AAAA-MM-JJ.log du serveur (aucune touche ni texte saisi) ; 0 = rien',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'SONDE_GELS_ACTIF');
