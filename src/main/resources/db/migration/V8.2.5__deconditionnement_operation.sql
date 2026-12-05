-- Gestion des details, lot 5 (05/12/2026) : deconditionnement depuis l'onglet « Suggestion détail », et defaut D4 du
-- deconditionnement existant (double clic ou relance : deux operations).
--
-- Une ligne par deconditionnement fait avec une cle d'idempotence (fiche article et onglet Suggestion détail) :
--   cle : envoyee par l'ecran, unique : la meme cle ne deconditionne qu'une fois ; un second envoi (double clic,
--         reprise apres coupure) relit cette ligne et rend le meme resultat, sans rien ecrire ;
--   source : 'fiche' (fenetre de la fiche article) ou 'suggestion' (onglet Suggestion détail) ;
--   stocks avant / apres de la boite et du detail, sur l'emplacement de l'utilisateur, tels que l'operation les a
--   ecrits ; lg_DECONDITIONNEMENT_* : les deux t_deconditionnement de l'operation.
-- Relue par DeconditionServiceImpl.operation (reponse rejouee) et par les tests de bilan.
CREATE TABLE IF NOT EXISTS t_deconditionnement_operation (
    id BIGINT NOT NULL AUTO_INCREMENT,
    cle VARCHAR(64) NOT NULL,
    source VARCHAR(12) NOT NULL,
    lg_FAMILLE_ID VARCHAR(40) NOT NULL,
    lg_FAMILLE_PARENT_ID VARCHAR(40) NOT NULL,
    lg_EMPLACEMENT_ID VARCHAR(40) NOT NULL,
    lg_USER_ID VARCHAR(40) NOT NULL,
    boites INT NOT NULL,
    contenance INT NOT NULL,
    unites INT NOT NULL,
    stock_boite_avant INT NOT NULL,
    stock_boite_apres INT NOT NULL,
    stock_detail_avant INT NOT NULL,
    stock_detail_apres INT NOT NULL,
    lg_DECONDITIONNEMENT_BOITE_ID VARCHAR(40) NULL,
    lg_DECONDITIONNEMENT_DETAIL_ID VARCHAR(40) NULL,
    dt_CREATED DATETIME NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_deconditionnement_operation_cle (cle),
    KEY idx_deconditionnement_operation_detail (lg_FAMILLE_ID, dt_CREATED),
    KEY idx_deconditionnement_operation_date (dt_CREATED)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;
