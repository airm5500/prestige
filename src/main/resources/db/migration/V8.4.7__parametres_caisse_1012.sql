-- Demande du 10/12 : reglage commun a toutes les officines.
--   KEY_IMPRIMER_TICKET_CAISSE = 0 : pas d'impression automatique du ticket de caisse ;
--   KEY_PRIX_REF_CAISSE        = 1 : prix et taux de reference saisissables dans la grille de vente assurance ;
--   KEY_LIGNE_COMPTANT_VO      = 1 : lignes au comptant (colonne C) en vente assurance.
-- Parametre absent : cree avec la valeur voulue ; present : valeur remplacee. Rejouable sans erreur ni doublon.

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_IMPRIMER_TICKET_CAISSE', '0', 'Impression auto ticket de caisse', 'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_IMPRIMER_TICKET_CAISSE');

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_PRIX_REF_CAISSE', '1',
       'Vente assurance : prix et taux de reference saisissables dans la grille (colonnes par tiers-payant, ecriture dans la fiche article) ; 0 = grille inchangee',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_PRIX_REF_CAISSE');

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_LIGNE_COMPTANT_VO', '1',
       'Vente assurance : lignes au comptant (colonne C) ; a la cloture, les lignes cochees forment une vente comptant liee ; 0 = ecran, calcul, cloture et tickets inchanges',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_LIGNE_COMPTANT_VO');

UPDATE t_parameters SET str_VALUE = '0', dt_UPDATED = NOW()
WHERE str_KEY = 'KEY_IMPRIMER_TICKET_CAISSE' AND (str_VALUE IS NULL OR str_VALUE <> '0');
UPDATE t_parameters SET str_VALUE = '1', dt_UPDATED = NOW()
WHERE str_KEY = 'KEY_PRIX_REF_CAISSE' AND (str_VALUE IS NULL OR str_VALUE <> '1');
UPDATE t_parameters SET str_VALUE = '1', dt_UPDATED = NOW()
WHERE str_KEY = 'KEY_LIGNE_COMPTANT_VO' AND (str_VALUE IS NULL OR str_VALUE <> '1');
