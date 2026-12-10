-- Plan du 08/12, point 6 : suivre les changements de classe ABC (un produit passe de A en B...).
-- Une ligne par changement de classe, ecrite par les deux voies qui posent la classe sur la fiche :
-- reclassement mensuel automatique (origine AUTO) et bouton « Appliquer aux fiches » de l'ecran ABC (APPLIQUER).
-- Rien n'est ecrit quand la classe ne change pas. Une premiere classification est ecrite avec une classe avant vide
-- (depart sans fleche).
-- Changement purement additif : aucune table ni colonne existante n'est modifiee.
CREATE TABLE IF NOT EXISTS t_famille_classe_abc_histo (
    id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    lg_FAMILLE_ID     VARCHAR(40)     NOT NULL,
    str_CLASSE_AVANT  VARCHAR(3)      NOT NULL,
    str_CLASSE_APRES  VARCHAR(3)      NOT NULL,
    dt_CHANGEMENT     DATETIME        NOT NULL,
    str_ORIGINE       VARCHAR(20)     NOT NULL,
    lg_USER_ID        VARCHAR(40)     NULL,
    PRIMARY KEY (id),
    KEY idx_classe_abc_histo_famille (lg_FAMILLE_ID, dt_CHANGEMENT)
);

-- Debut du suivi : un produit reclasse apres cette date sans changer de classe est dit « maintenu ».
INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED)
SELECT 'ABC_HISTO_DEBUT', DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s'),
       'Debut du suivi des changements de classe ABC (ne pas modifier)', 'CUSTOMER', 'enable', NOW()
  FROM DUAL
 WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'ABC_HISTO_DEBUT');
