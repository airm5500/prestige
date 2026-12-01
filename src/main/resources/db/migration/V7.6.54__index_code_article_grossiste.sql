-- Demande du 01/12/2026 : analyse de l'import de BL en masse (et import d'une commande) plus rapide quand le fichier a
-- des produits inconnus. La recherche d'un code par code article chez le grossiste (str_CODE_ARTICLE LIKE 'code%')
-- suit desormais cet index au lieu de parcourir tous les liens grossiste.
CREATE INDEX IF NOT EXISTS idx_famille_grossiste_code_article ON t_famille_grossiste (str_CODE_ARTICLE);
