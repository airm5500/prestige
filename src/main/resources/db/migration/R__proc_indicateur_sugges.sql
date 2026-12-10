-- Indicateur de commande du produit (t_famille.int_ORERSTATUS, b_CODEINDICATEUR), appele par les declencheurs de
-- t_warehouse (entree en stock), t_order_detail, t_order, t_suggestion_order_details et t_suggestion_order.
--
-- Mesure du 03/11 : le parametre etait cree dans le jeu de caracteres par defaut de la base (utf8mb4) alors que les
-- colonnes lg_FAMILLE_ID sont en utf8mb3 ; la comparaison convertissait la colonne et l'index n'etait plus utilise :
-- parcours complet de l'index de t_famille (22 000 lignes) et de t_suggestion_order_details a chaque appel, soit
-- environ 100 ms par ligne d'un bon a l'entree en stock (bon de 40 lignes : 6,5 s, ramenes a 1,5 s).
-- L'identifiant est recopie dans des variables du type exact de chaque colonne (TYPE OF), ce qui garde l'index quel
-- que soit le jeu de caracteres de la base.
--
-- 09/12 (clementine : 2 588 fiches « en suggestion » pour 18 produits reellement suggeres, 304 « commande en cours »
-- pour une seule ligne ouverte) : l'etat est recalcule a chaque changement, y compris a la suppression d'une ligne et a
-- la cloture d'une commande. Seules comptent les commandes non recues (recu = 0, non supprimees) et les suggestions
-- ouvertes (auto, pending, is_Process). Ordre et valeurs :
--   3 / 1 : ligne de commande passee ou envoyee (passed, pharma) ;
--   2 / 1 : ligne de commande en cours de saisie (is_Process) ;
--   4 / 3 : BL cree, entree en stock attendue (ENTREE_STOCK ; avant : « > 1 » ligne, une seule ligne etait ignoree) ;
--   1 / 1 : produit dans une suggestion ouverte ;
--   0 / 0 : rien en cours.
-- La fiche n'est reecrite que si l'etat change (chaque mise a jour de t_famille ecrit une ligne d'historique).
-- 10/12 (interblocages 1213 de l'essai de charge a 15 postes) : sans indication, MariaDB lisait t_order_detail par
-- l'index de statut (t_order_detailIdex : parcours d'intervalle, ou intersection avec l'index produit). Dans un
-- declencheur ces lectures verrouillent : toutes les lignes du statut et leurs intervalles, donc l'ajout d'un AUTRE
-- produit en commande attendait (1205) ou s'interbloquait (1213). FORCE INDEX (lg_FAMILLE_ID) : seules les lignes du
-- produit sont lues et verrouillees. La regle ne change pas.
-- COPIE IDENTIQUE dans V8.4.8__indicateur_ajout_sans_verrou_intervalle.sql ; V8.4.2__etat_commande_fiche.sql (deja
-- passee, rattrapage) garde le meme texte sans FORCE INDEX (test EtatCommandeFicheSqlTest).
DELIMITER @@
CREATE OR REPLACE PROCEDURE proc_indicateur_sugges(IN lgFAMILLEID VARCHAR(40))
BEGIN
DECLARE vStatut INT DEFAULT 0;
DECLARE vIndicateur INT DEFAULT 0;
DECLARE vFamille TYPE OF t_famille.lg_FAMILLE_ID;
DECLARE vCommande TYPE OF t_order_detail.lg_FAMILLE_ID;
DECLARE vSuggestion TYPE OF t_suggestion_order_details.lg_FAMILLE_ID;
SET vFamille = lgFAMILLEID;
SET vCommande = lgFAMILLEID;
SET vSuggestion = lgFAMILLEID;
IF EXISTS (SELECT 1 FROM t_order_detail d FORCE INDEX (lg_FAMILLE_ID) JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID
           WHERE d.lg_FAMILLE_ID = vCommande AND d.str_STATUT IN ('passed', 'pharma')
             AND COALESCE(o.recu, 0) = 0 AND o.str_STATUT <> 'delete') THEN
  SET vStatut = 3, vIndicateur = 1;
ELSEIF EXISTS (SELECT 1 FROM t_order_detail d FORCE INDEX (lg_FAMILLE_ID) JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID
               WHERE d.lg_FAMILLE_ID = vCommande AND d.str_STATUT = 'is_Process'
                 AND COALESCE(o.recu, 0) = 0 AND o.str_STATUT <> 'delete') THEN
  SET vStatut = 2, vIndicateur = 1;
ELSEIF EXISTS (SELECT 1 FROM t_order_detail d FORCE INDEX (lg_FAMILLE_ID) JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID
               WHERE d.lg_FAMILLE_ID = vCommande AND d.str_STATUT = 'ENTREE_STOCK'
                 AND COALESCE(o.recu, 0) = 0 AND o.str_STATUT <> 'delete') THEN
  SET vStatut = 4, vIndicateur = 3;
ELSEIF EXISTS (SELECT 1 FROM t_suggestion_order_details d
               JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID
               WHERE d.lg_FAMILLE_ID = vSuggestion AND s.str_STATUT IN ('auto', 'pending', 'is_Process')) THEN
  SET vStatut = 1, vIndicateur = 1;
END IF;
UPDATE t_famille SET int_ORERSTATUS = vStatut, b_CODEINDICATEUR = vIndicateur
 WHERE lg_FAMILLE_ID = vFamille AND NOT (int_ORERSTATUS <=> vStatut AND b_CODEINDICATEUR <=> vIndicateur);
END @@
DELIMITER ;
