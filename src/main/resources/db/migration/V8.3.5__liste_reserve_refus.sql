-- =====================================================================
-- Plan du 08/12, point 5 : LISTE RESERVE, refus conserves.
-- Un refus de l'enregistrement de la liste (seuil au-dessus de la capacite, retrait d'un produit qui a du stock
-- reserve...) est garde en base, un par produit et par emplacement (le dernier remplace le precedent). Il est lu par
-- la liste (colonne Etat, filtre « Refusés »), l'Excel et le PDF. Il disparait quand le produit est enregistre sans
-- refus. Rejouable.
-- =====================================================================
CREATE TABLE IF NOT EXISTS t_liste_reserve_refus (
    lg_FAMILLE_ID     varchar(40)  NOT NULL,
    lg_EMPLACEMENT_ID varchar(40)  NOT NULL,
    motif             varchar(255) NOT NULL,
    lg_USER_ID        varchar(40)  DEFAULT NULL,
    dt_CREATED        datetime     NOT NULL,
    PRIMARY KEY (lg_FAMILLE_ID, lg_EMPLACEMENT_ID),
    KEY ix_liste_reserve_refus_empl (lg_EMPLACEMENT_ID)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;
