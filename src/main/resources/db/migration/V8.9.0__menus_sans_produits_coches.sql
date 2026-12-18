-- Menus par paire du 18/12 : pour cinq ecrans, le menu existant garde son nom et donne le chiffre « tout compris » ;
-- une copie « ... sans produits cochés » retire les produits coches hors chiffre d'affaires du menu « produits »
-- (t_famille.bool_ACCOUNT = 0, recopie sur t_preenregistrement_detail.bool_ACCOUNT). Meme module, meme rang et meme
-- droit que le menu d'origine : qui voit l'un voit l'autre. Ecrans declares dans correctifs-affichage.js.
-- Rejouable.

INSERT INTO t_sous_menu (`lg_SOUS_MENU_ID`, `str_VALUE`, `str_IMAGE_CSS`, `str_DESCRIPTION`, `str_COMPOSANT`, `lg_MENU_ID`,
                         `int_PRIORITY`, `str_URL`, `str_Status`, `P_KEY`, `dt_CREATED`, `dt_UPDATED`, `icon_CLASS`)
SELECT LEFT(UUID(), 40), CONCAT(o.str_VALUE, ' sans produits cochés'), o.str_IMAGE_CSS,
       CONCAT(o.str_DESCRIPTION, ' sans produits cochés'), c.copie, o.lg_MENU_ID, o.int_PRIORITY, NULL, 'enable', o.P_KEY,
       NOW(), NOW(), o.icon_CLASS
  FROM (SELECT 'ticketzmanager' AS origine, 'ticketzmanagersanscoches' AS copie
        UNION ALL SELECT 'balancesalecahs', 'balancesalecahssanscoches'
        UNION ALL SELECT 'tableauPhama', 'tableauPhamaSansCoches'
        UNION ALL SELECT 'tvastat', 'tvastatsanscoches'
        UNION ALL SELECT 'recap', 'recapsanscoches') c
  JOIN t_sous_menu o ON o.str_COMPOSANT = c.origine
 WHERE o.lg_SOUS_MENU_ID = (SELECT MIN(x.lg_SOUS_MENU_ID) FROM t_sous_menu x WHERE x.str_COMPOSANT = c.origine)
   AND NOT EXISTS (SELECT 1 FROM t_sous_menu d WHERE d.str_COMPOSANT = c.copie);
