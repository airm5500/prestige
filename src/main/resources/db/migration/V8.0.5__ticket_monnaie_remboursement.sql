-- Ticket monnaie, lot 4 (analyse du 02/12/2026) : remboursement hors vente, en especes.
--
-- 1. Parametre KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT (FCFA entiers) : au-dela, un responsable approuve dans le
--    volet avec son compte. Absent, invalide ou a 0 : TOUT remboursement demande un responsable (jamais « sans
--    limite »). Livre a 0 : l'officine fixe la valeur.
-- 2. Sous-menu « Tickets monnaie » dans SERVICE CLIENT (composant ticketsmonnaie, droit P_TICKET_MONNAIE_CONSULTER,
--    pose par V8.0.4), declare aussi dans correctifs-affichage.js. Le lot 5 y ajoute la liste, le detail et
--    l'historique.
--
-- Rejouable.

INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`,
                                 `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
VALUES ('KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT', '0',
        'TICKET MONNAIE : REMBOURSEMENT SANS APPROBATION JUSQU''A CE MONTANT EN FCFA (0 : TOUJOURS UN RESPONSABLE)',
        'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW());

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`,
                         `str_COMPOSANT`, `lg_MENU_ID`, `int_PRIORITY`, `str_URL`, `str_Status`,
                         `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Tickets monnaie : consultation et remboursement en especes', NULL, 'Tickets monnaie',
       'ticketsmonnaie', c.lg_MENU_ID, 97, NULL, 'enable', 'P_TICKET_MONNAIE_CONSULTER', NOW(), NOW(), ''
  FROM t_sous_menu c
 WHERE c.str_COMPOSANT = 'caissemanger'
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'ticketsmonnaie')
 LIMIT 1;
