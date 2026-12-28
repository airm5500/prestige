-- Site TEDIS reconstruit (27/12) : les promotions donnent le prix public TTC et non plus HT. A l'installation, toutes
-- les lignes gardees viennent de l'ancien site et portent un prix HT : elles sont retirees pour ne jamais l'afficher
-- sous « Public TTC ». Copie d'un site ferme, relue a la prochaine lecture ; aucune donnee saisie n'est touchee.
DELETE FROM extranet_liste_ligne WHERE liste IN ('TEDIS_PROMOS_LABO', 'TEDIS_PROMOS_EXCLUSIVES');
