-- Plan du 15/12, point 9 : chaque tentative de traitement d'une ligne de suggestion de reserve est gardee (date,
-- operateur, resultat, code, motif, quantite, mouvement). Le detail de la ligne ne garde que la derniere ; le bouton
-- « i » de la fenetre de traitement montre toutes les tentatives dans l'historique du produit.
-- Table nouvelle, ecrite dans la transaction du traitement de la ligne (SuggestionReserveServiceImpl.traiterLigneIsolee),
-- relue par SuggestionReserveServiceImpl.historiqueLigne. Aucune donnee client.
CREATE TABLE IF NOT EXISTS t_suggestion_reserve_tentative (
    lg_TENTATIVE_ID VARCHAR(40) NOT NULL,
    lg_SUGGESTION_RESERVE_DETAIL_ID VARCHAR(40) NOT NULL,
    dt_CREATED DATETIME NOT NULL,
    lg_USER_ID VARCHAR(40) NULL,
    str_ETAT VARCHAR(20) NOT NULL,
    str_CODE_ECHEC VARCHAR(60) NULL,
    str_MOTIF VARCHAR(255) NULL,
    int_QTE_DEMANDEE INT NOT NULL DEFAULT 0,
    int_QTE_DEPLACEE INT NOT NULL DEFAULT 0,
    lg_MOUVEMENT_ID VARCHAR(40) NULL,
    PRIMARY KEY (lg_TENTATIVE_ID),
    KEY idx_tentative_detail_date (lg_SUGGESTION_RESERVE_DETAIL_ID, dt_CREATED),
    -- une ligne supprimee emporte ses tentatives : jamais de tentative orpheline
    CONSTRAINT fk_tentative_detail FOREIGN KEY (lg_SUGGESTION_RESERVE_DETAIL_ID)
        REFERENCES t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID) ON DELETE CASCADE
) ENGINE = InnoDB DEFAULT CHARSET = utf8 COLLATE = utf8_general_ci;
