-- Plan du 03/12, point 2 : le controle d'une suggestion de reserve traitee devient un pointage, produit par produit.
-- int_STOCK_THEORIQUE_CONTROLE : stock Prestige de la destination (rayon si « reserve -> rayon », reserve sinon) au
--                                moment du controle, ventes et ajustements compris ; affiche pour information.
-- int_STOCK_REEL_CONTROLE      : stock reel compte par l'utilisateur ; le rapport s'appuie sur lui.
-- Un ecart reste au rapport : aucun stock n'est ajuste. Null : ligne non pointee (controle anterieur au 03/12).
-- Lues par SuggestionReserveServiceImpl.pointage (ecran de controle, rapport, mobile).
ALTER TABLE t_suggestion_reserve_detail
    ADD COLUMN IF NOT EXISTS int_STOCK_THEORIQUE_CONTROLE INT NULL,
    ADD COLUMN IF NOT EXISTS int_STOCK_REEL_CONTROLE INT NULL;
