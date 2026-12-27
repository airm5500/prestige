-- Site TEDIS reconstruit (27/12) : les promotions donnent le prix public TTC et non plus HT. Les lignes gardees de
-- l'ancien site portent un prix HT dans cette colonne : elles sont retirees pour ne jamais l'afficher sous « Public
-- TTC ». Copie d'un site ferme, relue a la prochaine lecture ; aucune donnee saisie n'est touchee. Rejouable.
DELETE FROM extranet_liste_ligne
WHERE liste IN ('TEDIS_PROMOS_LABO', 'TEDIS_PROMOS_EXCLUSIVES')
  AND JSON_VALID(cellules)
  AND collecte_id IN (SELECT id FROM extranet_collecte WHERE source = 'TEDIS' AND debut < '2026-12-28');
