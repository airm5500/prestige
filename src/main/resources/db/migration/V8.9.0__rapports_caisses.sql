-- Demande du 19/12 : menu « Rapports des caisses » (Centre de support). Le serveur rassemble les rapports du jour
-- (sondes) des caisses qui ont leur propre Payara, a cote du sien. Meme droit que « Stabilité du serveur »
-- (P_SM_SUPPORT_SERVEUR). Liste des caisses reglee a l'ecran ; cle partagee tiree au hasard au premier usage (vide =
-- route des caisses fermee), jamais renvoyee a l'ecran. Aucune donnee existante modifiee. Rejouable.
INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`, `str_COMPOSANT`, `lg_MENU_ID`,
                         `int_PRIORITY`, `str_URL`, `str_Status`, `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), 'Rapports du jour du serveur et des caisses qui ont leur propre Payara', NULL,
       'Rapports des caisses', 'rapportscaisses', '20260710', 5, NULL, 'enable', 'P_SM_SUPPORT_SERVEUR', NOW(), NOW(), ''
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_sous_menu s WHERE s.str_COMPOSANT = 'rapportscaisses')
   AND EXISTS (SELECT 1 FROM t_menu m WHERE m.lg_MENU_ID = '20260710');

INSERT IGNORE INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT) VALUES
 ('SUPPORT_RAPPORT_CAISSES', '[]', 'Stabilité du serveur : caisses à Payara propre dont le rapport du jour est lu au serveur', 'SYSTEME', 'enable'),
 ('SUPPORT_RAPPORT_JETON', '', 'Clé partagée entre le serveur et les caisses pour lire leur rapport du jour (vide = fermé)', 'SYSTEME', 'enable');
