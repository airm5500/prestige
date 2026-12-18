-- Demande 84 de l'equipe mobile (17/12) : POST v1/fichearticle/produit/update-lite-info changeait l'emplacement
-- (rayonId) de n'importe quel produit pour tout compte connecte. Ce changement exige desormais P_MAJ_EMPLACEMENT
-- (403 sinon). Les autres champs de la route (codes geo, colisage, EAN) ne changent pas de regle.
-- Personne ne perd l'acces le jour du deploiement : le menu mobile « Mise a jour Emplacement » n'est conditionne par
-- aucun droit et s'ouvre a tout compte connecte, donc le droit est donne a TOUS les roles existants (le gerant le
-- retire ensuite, par la gestion des droits, aux profils qui ne doivent pas deplacer les produits). Rejouable.
INSERT INTO t_privilege (`lg_PRIVELEGE_ID`, `str_NAME`, `str_TYPE`, `str_DESCRIPTION`, `lg_PRIVELEGE_ID_DEP`, `dt_CREATED`,
                         `lg_CREATED_BY`, `dt_UPDATED`, `lg_UPDATED_BY`, `str_STATUT`)
SELECT LEFT(UUID(), 40), 'P_MAJ_EMPLACEMENT', 'CUSTOMER',
       'GESTION DU STOCK - Changer l''emplacement des produits (mise a jour emplacement, application mobile)', NULL,
       NOW(), NULL, NOW(), NULL, 'enable'
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_privilege p WHERE p.str_NAME = 'P_MAJ_EMPLACEMENT');

INSERT INTO t_role_privelege (`lg_ROLE_PRIVILEGE`, `lg_ROLE_ID`, `lg_PRIVILEGE_ID`, `dt_CREATED`, `dt_UPDATED`)
SELECT LEFT(UUID(), 40), r.lg_ROLE_ID, cible.lg_PRIVELEGE_ID, NOW(), NOW()
  FROM t_role r
  JOIN t_privilege cible ON cible.str_NAME = 'P_MAJ_EMPLACEMENT'
 WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege deja WHERE deja.lg_ROLE_ID = r.lg_ROLE_ID
                      AND deja.lg_PRIVILEGE_ID = cible.lg_PRIVELEGE_ID);
