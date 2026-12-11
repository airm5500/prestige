-- Plan du 11/12, point 1 (retour de l'utilisateur du 11/12) : le tableau de bord du chargé de commande est un
-- sous-menu de GESTION DES COMMANDES, et non plus un onglet de « Commandes en cours ». Même écran
-- (tableaubordcommande), même droit (P_CEC_TDB_COMMANDE, V8.5.4) : personne ne gagne ni ne perd d'accès.
-- Libellé court (règle : 25 caractères au plus) ; le nom complet dans l'aide au survol (str_VALUE, 100 au plus).
-- Rejouable.

UPDATE t_privilege
   SET str_DESCRIPTION = 'GESTION DES COMMANDES - Tableau de bord du chargé de commande', dt_UPDATED = NOW()
 WHERE str_NAME = 'P_CEC_TDB_COMMANDE';

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40),
       'Tableau de bord du chargé de commande : achats, ruptures, alertes, BL et suggestions du jour',
       NULL, 'Tableau de bord commande', 'tableaubordcommande', '6', 1, NULL, 'enable', 'P_CEC_TDB_COMMANDE', NOW(),
       NOW(), ''
  FROM DUAL
 WHERE EXISTS (SELECT 1 FROM t_menu m WHERE m.lg_MENU_ID = '6')
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'tableaubordcommande');
