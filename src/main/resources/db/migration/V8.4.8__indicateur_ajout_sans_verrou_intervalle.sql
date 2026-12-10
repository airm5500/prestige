-- =====================================================================
-- 10/12/2026, interblocages a la cloture des ventes (essai de charge a 15 postes du validateur, domain2, capitale).
--
-- Constat (journal MariaDB, innodb_print_all_deadlocks) : chaque ligne ajoutee a une commande (t_order_detail) ou a
-- une suggestion (t_suggestion_order_details) appelait proc_indicateur_sugges depuis le declencheur d'insertion. Dans
-- un declencheur, les IF EXISTS (SELECT ...) de la procedure sont des lectures VERROUILLANTES : verrous partages sur
-- les lignes lues ET sur les intervalles qui les suivent, jusqu'a la fin de la transaction (lecture repetable), en
-- partie par l'index de str_STATUT (toutes les lignes « is_Process » d'un coup). La suggestion par quantites vendues
-- (des milliers de lignes, une seule transaction de 15 a 20 s) accumulait ainsi des dizaines de milliers de verrous,
-- et chaque ajout d'un article en commande (insertion dans ces intervalles) ou chaque vente du meme produit
-- s'interbloquait avec elle : 91 interblocages en 19 minutes le 10/12 (1213, « Deadlock found »).
--
-- Correction : a l'INSERTION d'une ligne, l'etat de la fiche n'est plus recalcule par la lecture de toutes les lignes
-- du produit. Une ligne ajoutee ne peut que RELEVER l'etat (ordre de la regle de R__proc_indicateur_sugges.sql :
-- commande passee 3/1 > commande en cours 2/1 > entree en stock attendue 4/3 > suggestion ouverte 1/1 > rien 0/0) :
-- l'etat de la fiche devient le plus haut des deux, l'etat present (lu et ecrit par le seul UPDATE de t_famille, sur
-- sa cle) et celui de la nouvelle ligne. L'en-tete (commande non recue et non supprimee, suggestion ouverte) est lu par
-- sa cle, en lecture verrouillante partagee (LOCK IN SHARE MODE) : c'est le verrou que la cle etrangere de la ligne
-- pose deja sur cette meme ligne d'en-tete, et la lecture voit l'en-tete valide le plus recent (une lecture simple
-- lirait l'instantane de la transaction : une commande recue ou une suggestion fermee entre-temps par une autre
-- transaction y paraitrait encore ouverte ; relecture Codex du 10/12, scenarios 4 et 5 d'interblocage-indicateur.sh).
-- Plus aucun verrou d'intervalle a l'insertion.
-- Resultat identique au recalcul complet tant que l'etat present est juste, ce que tiennent les autres declencheurs
-- (modification, suppression, en-tetes : recalcul complet inchange, V8.4.2) et le rattrapage de V8.4.2.
-- Test : src/test/e2e/perf/interblocage-indicateur.sh (interblocages avant / apres, ordres rejoues a l'identique) et
-- src/test/e2e/perf/coherence-indicateur-ajout.js (milliers d'operations tirees au hasard : etat = regle complete).
-- Rejouable.
-- =====================================================================

-- 1. Recalcul complet (declencheurs de modification, de suppression et d'en-tete, rattrapage) : les lectures de
-- t_order_detail passaient par l'index de statut (t_order_detailIdex, parcours d'intervalle ou intersection) et
-- verrouillaient toutes les lignes d'un statut. Copie de R__proc_indicateur_sugges.sql avec FORCE INDEX (lg_FAMILLE_ID)
-- sur ces trois lectures : seules les lignes du produit sont verrouillees. La regle ne change pas (preuve a deux
-- connexions de la session principale, 10/12 : V8.4.2 en 1205, avec FORCE INDEX en 15 ms ; repris dans
-- interblocage-indicateur.sh, scenario 3). COPIE IDENTIQUE de R__ (test EtatCommandeFicheSqlTest).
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

-- 2. Insertion d'une ligne : mise a jour incrementale, sans lecture des lignes du produit.

DELIMITER @@
CREATE OR REPLACE PROCEDURE proc_indicateur_ajout(IN lgFAMILLEID VARCHAR(40), IN pStatut INT, IN pIndicateur INT)
BEGIN
DECLARE vFamille TYPE OF t_famille.lg_FAMILLE_ID;
SET vFamille = lgFAMILLEID;
-- rang : 3 (passee) > 2 (en cours) > 4 (entree en stock) > 1 (suggestion) > 0 (rien, ou valeur inconnue)
UPDATE t_famille SET int_ORERSTATUS = pStatut, b_CODEINDICATEUR = pIndicateur
 WHERE lg_FAMILLE_ID = vFamille
   AND (CASE pStatut WHEN 3 THEN 4 WHEN 2 THEN 3 WHEN 4 THEN 2 WHEN 1 THEN 1 ELSE 0 END)
       >= (CASE int_ORERSTATUS WHEN 3 THEN 4 WHEN 2 THEN 3 WHEN 4 THEN 2 WHEN 1 THEN 1 ELSE 0 END)
   AND NOT (int_ORERSTATUS <=> pStatut AND b_CODEINDICATEUR <=> pIndicateur);
END @@
DELIMITER ;

DROP TRIGGER IF EXISTS t_order_details_indicateur;
DROP TRIGGER IF EXISTS t_sugesstion_indicateur;

DELIMITER $$
CREATE TRIGGER t_order_details_indicateur AFTER INSERT ON t_order_detail FOR EACH ROW
BEGIN
    DECLARE vActive INT DEFAULT 0;
    DECLARE vCommande TYPE OF t_order.lg_ORDER_ID;
    IF NEW.lg_FAMILLE_ID IS NOT NULL AND NEW.str_STATUT IN ('passed', 'pharma', 'is_Process', 'ENTREE_STOCK') THEN
        SET vCommande = NEW.lg_ORDER_ID;
        SELECT COUNT(*) INTO vActive FROM t_order o
         WHERE o.lg_ORDER_ID = vCommande AND COALESCE(o.recu, 0) = 0 AND o.str_STATUT <> 'delete' LOCK IN SHARE MODE;
        IF vActive > 0 THEN
            IF NEW.str_STATUT IN ('passed', 'pharma') THEN
                CALL proc_indicateur_ajout(NEW.lg_FAMILLE_ID, 3, 1);
            ELSEIF NEW.str_STATUT = 'is_Process' THEN
                CALL proc_indicateur_ajout(NEW.lg_FAMILLE_ID, 2, 1);
            ELSE
                CALL proc_indicateur_ajout(NEW.lg_FAMILLE_ID, 4, 3);
            END IF;
        END IF;
    END IF;
END$$

CREATE TRIGGER t_sugesstion_indicateur AFTER INSERT ON t_suggestion_order_details FOR EACH ROW
BEGIN
    DECLARE vOuverte INT DEFAULT 0;
    DECLARE vSuggestion TYPE OF t_suggestion_order.lg_SUGGESTION_ORDER_ID;
    IF NEW.lg_FAMILLE_ID IS NOT NULL THEN
        SET vSuggestion = NEW.lg_SUGGESTION_ORDER_ID;
        SELECT COUNT(*) INTO vOuverte FROM t_suggestion_order s
         WHERE s.lg_SUGGESTION_ORDER_ID = vSuggestion AND s.str_STATUT IN ('auto', 'pending', 'is_Process')
         LOCK IN SHARE MODE;
        IF vOuverte > 0 THEN
            CALL proc_indicateur_ajout(NEW.lg_FAMILLE_ID, 1, 1);
        END IF;
    END IF;
END$$
DELIMITER ;
