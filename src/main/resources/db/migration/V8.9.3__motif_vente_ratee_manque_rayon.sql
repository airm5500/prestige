-- =====================================================================
-- Ventes ratees : motif « Manque dans nos rayons » (plan du 20/12, point 3).
-- ---------------------------------------------------------------------
-- Le produit est en stock (en reserve) mais absent du rayon au moment de
-- la demande. Simple enregistrement : aucun declencheur, aucune suggestion.
--
-- Place juste avant « Autre » : le nouveau motif prend la priorite 9 et
-- « Autre » passe a 10, SEULEMENT s'il est encore a sa priorite d'origine
-- (un poste qui a personnalise l'ordre de ses motifs n'est pas touche).
-- INSERT IGNORE : rejouable, un motif deja present n'est pas ecrase.
-- Libelle sans accent : aucun risque d'encodage dans la table latin1.
-- =====================================================================

INSERT IGNORE INTO t_motif_vente_ratee (lg_MOTIF_ID, str_LIBELLE, int_PRIORITY, str_STATUT, dt_CREATED, dt_UPDATED)
VALUES ('MVR_MANQUE_RAYON', 'Manque dans nos rayons', 9, 'enable', NOW(), NOW());

UPDATE t_motif_vente_ratee SET int_PRIORITY = 10, dt_UPDATED = NOW()
 WHERE lg_MOTIF_ID = 'MVR_AUTRE' AND int_PRIORITY = 9;
