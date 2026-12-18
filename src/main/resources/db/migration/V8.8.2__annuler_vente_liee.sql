-- Plan du 17/12, point 10 : ventes liees comptant / assurance. KEY_ANNULER_VENTE_LIEE a 1 : l'annulation d'une vente
-- (Ventes terminees, menu des motifs) propose d'annuler aussi la vente liee, tout ou rien (les deux ventes sont
-- controlees avant toute ecriture). A 0 (defaut) : comme avant, seule la vente choisie est annulee. Rejouable.

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_ANNULER_VENTE_LIEE', '0',
       'Ventes liées comptant / assurance : 1 = l''annulation propose d''annuler aussi la vente liée (tout ou rien), 0 = seule la vente choisie',
       'CUSTOMER', 'enable', NOW(), NOW()
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_ANNULER_VENTE_LIEE');
