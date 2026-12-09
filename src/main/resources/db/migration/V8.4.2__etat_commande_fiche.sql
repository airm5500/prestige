-- =====================================================================
-- 09/12/2026, produits sous seuil non suggeres (copie clementine), point 4 : etat de commande de la fiche
-- (t_famille.int_ORERSTATUS, b_CODEINDICATEUR) faux sur la plupart des produits.
--
-- Constat : l'etat n'etait tenu qu'a l'insertion d'une ligne (suggestion, commande) et a quelques changements de
-- statut d'une ligne de commande. Rien a la suppression d'une ligne ou d'une suggestion, rien a la cloture d'une
-- commande (passage a is_Closed) : sur clementine, 2 588 fiches « en suggestion » pour 18 produits suggeres, 304
-- « commande en cours » pour une seule ligne ouverte, 3 497 « entree en stock » sans BL a entrer.
--
-- Correction : tous les declencheurs appellent proc_indicateur_sugges, qui recalcule l'etat (regle dans
-- R__proc_indicateur_sugges.sql) :
--   t_order_detail             : insertion, suppression, changement de statut, de produit ou de commande ;
--   t_order                    : changement de statut ou de « recu » (toutes ses lignes) ;
--   t_suggestion_order_details : insertion, suppression, changement de produit ou de suggestion ;
--   t_suggestion_order         : changement de statut (toutes ses lignes ; commandee, cloturee sortent du calcul).
-- Le declencheur de t_warehouse (entree en stock) est inchange.
-- Puis rattrapage : chaque fiche est recalculee une fois. Seules les fiches dont l'etat change sont reecrites (une ligne
-- d'historique t_famille_history chacune, par le declencheur de t_famille).
--
-- Attention pour les ecritures suivantes (erreur 1442) : une instruction qui modifie t_order_detail, t_order,
-- t_suggestion_order_details ou t_suggestion_order ne doit pas lire t_famille dans la meme instruction (le
-- declencheur la modifie). C'etait deja le cas pour les insertions et t_order_detail.
-- Lecteurs : SearchProduitServcieImpl (STATUS), suggestionManagement.isOnAnotherSuggestion, anciens chemins de vente
-- (b_CODEINDICATEUR <> 1). Test : src/test/e2e/reappro/test-etat-fiche-coherence-0912.js. Rejouable.
-- =====================================================================

-- Procedure : copie identique de R__proc_indicateur_sugges.sql (le rattrapage ci-dessous en a besoin avant que la
-- migration repetable ne passe).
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
IF EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID
           WHERE d.lg_FAMILLE_ID = vCommande AND d.str_STATUT IN ('passed', 'pharma')
             AND COALESCE(o.recu, 0) = 0 AND o.str_STATUT <> 'delete') THEN
  SET vStatut = 3, vIndicateur = 1;
ELSEIF EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID
               WHERE d.lg_FAMILLE_ID = vCommande AND d.str_STATUT = 'is_Process'
                 AND COALESCE(o.recu, 0) = 0 AND o.str_STATUT <> 'delete') THEN
  SET vStatut = 2, vIndicateur = 1;
ELSEIF EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID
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

DROP TRIGGER IF EXISTS t_order_details_indicateur;
DROP TRIGGER IF EXISTS t_order_details_indicateur_update;
DROP TRIGGER IF EXISTS t_order_details_indicateur_delete;
DROP TRIGGER IF EXISTS t_order_indicateur_update;
DROP TRIGGER IF EXISTS t_sugesstion_indicateur;
DROP TRIGGER IF EXISTS t_suggestion_details_indicateur_update;
DROP TRIGGER IF EXISTS t_suggestion_details_indicateur_delete;
DROP TRIGGER IF EXISTS t_suggestion_order_indicateur_update;

DELIMITER $$
CREATE TRIGGER t_order_details_indicateur AFTER INSERT ON t_order_detail FOR EACH ROW
BEGIN
    CALL proc_indicateur_sugges(NEW.lg_FAMILLE_ID);
END$$

CREATE TRIGGER t_order_details_indicateur_update AFTER UPDATE ON t_order_detail FOR EACH ROW
BEGIN
    IF NOT (NEW.str_STATUT <=> OLD.str_STATUT) OR NOT (NEW.lg_FAMILLE_ID <=> OLD.lg_FAMILLE_ID)
            OR NOT (NEW.lg_ORDER_ID <=> OLD.lg_ORDER_ID) THEN
        CALL proc_indicateur_sugges(NEW.lg_FAMILLE_ID);
        IF NOT (NEW.lg_FAMILLE_ID <=> OLD.lg_FAMILLE_ID) THEN
            CALL proc_indicateur_sugges(OLD.lg_FAMILLE_ID);
        END IF;
    END IF;
END$$

CREATE TRIGGER t_order_details_indicateur_delete AFTER DELETE ON t_order_detail FOR EACH ROW
BEGIN
    CALL proc_indicateur_sugges(OLD.lg_FAMILLE_ID);
END$$

CREATE TRIGGER t_order_indicateur_update AFTER UPDATE ON t_order FOR EACH ROW
BEGIN
    DECLARE fini INT DEFAULT 0;
    DECLARE vFamille TYPE OF t_order_detail.lg_FAMILLE_ID;
    DECLARE c CURSOR FOR SELECT DISTINCT lg_FAMILLE_ID FROM t_order_detail WHERE lg_ORDER_ID = NEW.lg_ORDER_ID;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET fini = 1;
    IF NOT (NEW.str_STATUT <=> OLD.str_STATUT) OR NOT (NEW.recu <=> OLD.recu) THEN
        OPEN c;
        boucle: LOOP
            FETCH c INTO vFamille;
            IF fini = 1 THEN
                LEAVE boucle;
            END IF;
            CALL proc_indicateur_sugges(vFamille);
        END LOOP;
        CLOSE c;
    END IF;
END$$

CREATE TRIGGER t_sugesstion_indicateur AFTER INSERT ON t_suggestion_order_details FOR EACH ROW
BEGIN
    CALL proc_indicateur_sugges(NEW.lg_FAMILLE_ID);
END$$

CREATE TRIGGER t_suggestion_details_indicateur_update AFTER UPDATE ON t_suggestion_order_details FOR EACH ROW
BEGIN
    IF NOT (NEW.lg_FAMILLE_ID <=> OLD.lg_FAMILLE_ID)
            OR NOT (NEW.lg_SUGGESTION_ORDER_ID <=> OLD.lg_SUGGESTION_ORDER_ID) THEN
        CALL proc_indicateur_sugges(NEW.lg_FAMILLE_ID);
        IF NOT (NEW.lg_FAMILLE_ID <=> OLD.lg_FAMILLE_ID) THEN
            CALL proc_indicateur_sugges(OLD.lg_FAMILLE_ID);
        END IF;
    END IF;
END$$

CREATE TRIGGER t_suggestion_details_indicateur_delete AFTER DELETE ON t_suggestion_order_details FOR EACH ROW
BEGIN
    CALL proc_indicateur_sugges(OLD.lg_FAMILLE_ID);
END$$

CREATE TRIGGER t_suggestion_order_indicateur_update AFTER UPDATE ON t_suggestion_order FOR EACH ROW
BEGIN
    DECLARE fini INT DEFAULT 0;
    DECLARE vFamille TYPE OF t_suggestion_order_details.lg_FAMILLE_ID;
    DECLARE c CURSOR FOR SELECT DISTINCT lg_FAMILLE_ID FROM t_suggestion_order_details
        WHERE lg_SUGGESTION_ORDER_ID = NEW.lg_SUGGESTION_ORDER_ID;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET fini = 1;
    IF NOT (NEW.str_STATUT <=> OLD.str_STATUT) THEN
        OPEN c;
        boucle: LOOP
            FETCH c INTO vFamille;
            IF fini = 1 THEN
                LEAVE boucle;
            END IF;
            CALL proc_indicateur_sugges(vFamille);
        END LOOP;
        CLOSE c;
    END IF;
END$$

-- Rattrapage : chaque fiche recalculee une fois
CREATE OR REPLACE PROCEDURE tmp_v842_rattrapage()
BEGIN
    DECLARE fini INT DEFAULT 0;
    DECLARE vFamille TYPE OF t_famille.lg_FAMILLE_ID;
    DECLARE c CURSOR FOR SELECT lg_FAMILLE_ID FROM t_famille;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET fini = 1;
    OPEN c;
    boucle: LOOP
        FETCH c INTO vFamille;
        IF fini = 1 THEN
            LEAVE boucle;
        END IF;
        CALL proc_indicateur_sugges(vFamille);
    END LOOP;
    CLOSE c;
END$$
DELIMITER ;

CALL tmp_v842_rattrapage();
DROP PROCEDURE IF EXISTS tmp_v842_rattrapage;
