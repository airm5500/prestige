-- =====================================================================
-- Demande 75 des applications (30/11) : reglages du controle des BL et de l'inventaire definis sur le serveur, au lieu
-- de chaque terminal. Rejouable.
--
-- Partie A (Prestige Mobile, PrestigePOS) :
--   KEY_BL_COMPARAISON_STOCK (0 Theorique, 1 Machine ; 0 par defaut, comme les terminaux) ;
--   P_BL_MODIFIER_CONTROLE_LIVRAISON  verifie sur POST v1/commande/item/checked-quantities ;
--   P_BL_MODIFIER_POINTAGE            verifie sur POST v1/commande/bon/items/checked-quantities.
--   Ces deux routes n'exigeaient aucun droit : pour que personne ne perde rien, les deux droits vont a tout role qui a
--   un menu de reception ou de pointage des BL (ceux qui recoivent P_BL_MOBILE_SCANNER, plus le pointage et la
--   presaisie des BL) et aux profils pharmacien et administrateur.
-- Partie B (Prestige Inventaire) :
--   KEY_INVENTAIRE_CUMUL_QUANTITE (0 non, 1 oui ; 0 par defaut) ;
--   P_INVENTAIRE_VOIR_STOCK_THEORIQUE et P_INVENTAIRE_VOIR_DEJA_COMPTE : lignes d'inventaire sans stock theorique ou
--   sans quantite deja comptee pour qui ne les a pas ; donnes aux profils pharmacien et administrateur et a tout role
--   qui a un menu ou un droit des inventaires.
-- =====================================================================

INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`, `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
    VALUES ('KEY_BL_COMPARAISON_STOCK', '0', 'Comparaison stock BL (0 : Théorique, 1 : Machine)', 'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW());
INSERT IGNORE INTO t_parameters (`str_KEY`, `str_VALUE`, `str_DESCRIPTION`, `str_TYPE`, `str_STATUT`, `str_IS_EN_KRYPTED`, `str_SECTION_KEY`, `dt_CREATED`, `dt_UPDATED`)
    VALUES ('KEY_INVENTAIRE_CUMUL_QUANTITE', '0', 'Inventaire : cumul de quantité (produit déjà compté : Remplacer ou Ajouter)', 'CUSTOMER', 'enable', NULL, NULL, NOW(), NOW());

INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`,
                         `dt_CREATED`, `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), n.nom, 'CUSTOMER', n.libelle, NULL, NOW(), NULL, NOW(), NULL, 'enable'
  FROM (SELECT 'P_BL_MODIFIER_CONTROLE_LIVRAISON' AS nom,
               'RECEPTION BL - Modifier le contrôle livraison (quantités contrôlées)' AS libelle
        UNION ALL SELECT 'P_BL_MODIFIER_POINTAGE', 'RECEPTION BL - Modifier le pointage BL (quantités pointées)'
        UNION ALL SELECT 'P_INVENTAIRE_VOIR_STOCK_THEORIQUE', 'Inventaire : afficher le stock théorique'
        UNION ALL SELECT 'P_INVENTAIRE_VOIR_DEJA_COMPTE', 'Inventaire : voir la quantité déjà comptée') n
 WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = n.nom);

-- Partie A : roles des menus de reception et de pointage des BL, pharmacien et administrateurs
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role r
  JOIN t_privilege cible ON cible.str_NAME IN ('P_BL_MODIFIER_CONTROLE_LIVRAISON', 'P_BL_MODIFIER_POINTAGE')
 WHERE (r.str_NAME IN ('Pharmacien', 'Administrateur', 'Super Administrateur', 'SYSTEM_USER')
        OR EXISTS (SELECT 1 FROM t_role_privelege rp
                     JOIN t_privilege menu ON menu.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
                    WHERE rp.lg_ROLE_ID = r.lg_ROLE_ID
                      AND menu.str_NAME IN ('P_BL_MOBILE_SCANNER', 'P_SM_BL', 'P_SM_COMMANDE_PROCESS',
                                            'P_SM_FAMILLE', 'P_SM_ETAT_STOCK', 'P_ENTREE_EN_STOCK',
                                            'P_SM_POINTAGE_BL', 'P_SM_PRESAISIE_BL')))
   AND NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

-- Partie B : roles des menus et droits des inventaires, pharmacien et administrateurs
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role r
  JOIN t_privilege cible ON cible.str_NAME IN ('P_INVENTAIRE_VOIR_STOCK_THEORIQUE', 'P_INVENTAIRE_VOIR_DEJA_COMPTE')
 WHERE (r.str_NAME IN ('Pharmacien', 'Administrateur', 'Super Administrateur', 'SYSTEM_USER')
        OR EXISTS (SELECT 1 FROM t_role_privelege rp
                     JOIN t_privilege menu ON menu.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
                    WHERE rp.lg_ROLE_ID = r.lg_ROLE_ID
                      AND menu.str_NAME IN ('P_SM_INVENTAIRE', 'P_SM_ECART_INVENTAIRE', 'P_CREER_INVENTAIRE',
                                            'P_CLOTURER_INVENTAIRE', 'P_SHOW_INVENTAIRE')))
   AND NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);

-- role du compte admin, quel que soit son nom (regle des droits nouveaux)
INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), x.lg_ROLE_ID, x.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM (SELECT DISTINCT ru.lg_ROLE_ID, cible.lg_PRIVELEGE_ID
          FROM t_privilege cible
          JOIN t_user u ON u.str_LOGIN = 'admin'
          JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID
         WHERE cible.str_NAME IN ('P_BL_MODIFIER_CONTROLE_LIVRAISON', 'P_BL_MODIFIER_POINTAGE',
                                  'P_INVENTAIRE_VOIR_STOCK_THEORIQUE', 'P_INVENTAIRE_VOIR_DEJA_COMPTE')) x
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja
                    WHERE deja.lg_ROLE_ID = x.lg_ROLE_ID AND deja.lg_PRIVILEGE_ID = x.lg_PRIVELEGE_ID);
