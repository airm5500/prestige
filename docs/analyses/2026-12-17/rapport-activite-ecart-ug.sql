-- Rapport d'activite : ecart entre montant net et modes de reglement selon la part UG (copie fatima, 17/12/2026).
-- Lecture seule (tables temporaires). Part UG enregistree depuis le 11/11/2026, entre 11:17:33 et 13:07:46.
-- ecart_actuel : calcul du logiciel ; ecart_corrige : seule la part UG enregistree avec la vente est retiree.
SELECT 'ventes exclues',COUNT(*) FROM vente_exclu; SELECT 'emplacements',GROUP_CONCAT(DISTINCT lg_EMPLACEMENT_ID) FROM mvttransaction;
CREATE TEMPORARY TABLE v AS SELECT p.lg_PREENREGISTREMENT_ID id,p.dt_UPDATED dt,p.lg_TYPE_VENTE_ID tv,m.montantttcug mug,m.montantnetug mnet,m.montantCredit cr,m.montantRestant rest,IF(m.flag_id IS NOT NULL,m.montantAcc,0) flaged,
 d.ttc,d.ug,d.ug0,d.remise FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey=p.lg_PREENREGISTREMENT_ID JOIN
 (SELECT lg_PREENREGISTREMENT_ID i,SUM(IF(bool_ACCOUNT,int_PRICE,0)) ttc,SUM(int_UG*int_PRICE_UNITAIR) ug,SUM(IF(valeurTva=0,int_UG*int_PRICE_UNITAIR,0)) ug0,SUM(int_PRICE_REMISE) remise FROM t_preenregistrement_detail GROUP BY 1) d ON d.i=p.lg_PREENREGISTREMENT_ID
 WHERE p.str_STATUT='is_Closed' AND p.imported=0 AND p.lg_TYPE_VENTE_ID<>'5' AND m.lg_EMPLACEMENT_ID='1' AND p.lg_PREENREGISTREMENT_ID NOT IN (SELECT preenregistrement_id FROM vente_exclu);
ALTER TABLE v ADD PRIMARY KEY(id);
CREATE TEMPORARY TABLE r AS SELECT vente_id id,SUM(montant_attentu-flaged_amount-amount_non_ca) a,SUM(ug_amount_net) u FROM vente_reglement GROUP BY 1; ALTER TABLE r ADD PRIMARY KEY(id);
SELECT DATE_FORMAT(dt,'%Y-%m') mois,SUM(ttc) ttc_brut,SUM(IF(tv='1',ug,0)) ug_lignes,SUM(ttc-remise-flaged-IF(tv='1',ug,0)) net_actuel,SUM(ttc-flaged-ug0) ttc_rapport,
 SUM(IFNULL(a,0)-IF(tv='1',IFNULL(u,0),0)) modes,SUM(cr) credit, SUM(IFNULL(a,0)-IF(tv='1',IFNULL(u,0),0)+cr)-SUM(ttc-remise-flaged-IF(tv='1',ug,0)) ecart_actuel,
 SUM(IFNULL(a,0)-IF(tv='1',IFNULL(u,0),0)+cr)-SUM(ttc-remise-flaged-IF(tv='1',mug,0)) ecart_corrige, SUM(ug-ug0) ug_taxees FROM v LEFT JOIN r USING(id) GROUP BY 1;
SELECT IF(dt<'2026-11-11 12:00','avant','apres') per,DATE(dt) j,SUM(IF(tv='1',ug,0)) ug,SUM(IFNULL(a,0)-IF(tv='1',IFNULL(u,0),0)+cr)-SUM(ttc-remise-flaged-IF(tv='1',ug,0)) ecart_actuel,SUM(IFNULL(a,0)-IF(tv='1',IFNULL(u,0),0)+cr)-SUM(ttc-remise-flaged-IF(tv='1',mug,0)) ecart_corrige FROM v LEFT JOIN r USING(id) WHERE dt>='2026-11-06' AND dt<'2026-11-18' GROUP BY 1,2 ORDER BY 2;
SELECT COUNT(*) ventes_ug_avant,SUM(ug) total FROM v WHERE ug<>0 AND mug=0 AND dt<'2026-11-11 12:00'; SELECT COUNT(*) ventes_ug_apres,SUM(ug<>mug) differentes,SUM(ug-mug) total FROM v WHERE (ug<>0 OR mug<>0) AND dt>='2026-11-11 12:00';
