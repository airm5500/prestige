-- =====================================================================
-- Plan du 29/11, point 1 : balance vente / caisse et CA par emplacement sur 3 ans, « comme le menu pilotage » :
-- les mois deja passes ne sont calcules qu'une fois, puis repris tant qu'aucune de leurs ventes n'a change.
--
-- Une empreinte complete des mois coute plus que le calcul lui-meme (appaul : 17 s pour 36 mois), et treize
-- chemins de l'application reecrivent des ventes deja cloturees (annulation, modification, changement de date,
-- ponction, correction TVA, ecrans JSP...). Ces declencheurs notent donc, pour TOUT chemin, le mois d'une vente
-- passee qui change : la vente, ses lignes, son mouvement de caisse, ses reglements, son exclusion ; les mouvements
-- de caisse (achats, autres mouvements) par leur date. « * » : un libelle ou un rangement repris dans tous les mois
-- (mode de reglement, rayon, famille, gamme, laboratoire, produit deplace, utilisateur change d'emplacement).
--
-- Journal en ajout seul (aucune ligne mise a jour, donc aucun verrou partage entre deux ventes) ; la version d'un
-- mois est le plus grand identifiant qui le cite. Une vente du jour ne coute qu'une comparaison de date (une
-- lecture par la cle de sa vente pour une ligne, un reglement, un mouvement) et n'ecrit rien.
-- Lecteurs : rest.service.impl.VersionsMoisService (balance, CA par emplacement).
-- =====================================================================

CREATE TABLE IF NOT EXISTS t_journal_mois_modifie (
    id BIGINT NOT NULL AUTO_INCREMENT,
    mois CHAR(7) NOT NULL,
    dt_MODIF DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_journal_mois (mois, id)
) ENGINE = InnoDB;

DROP PROCEDURE IF EXISTS marquer_mois_modifie;
DROP PROCEDURE IF EXISTS marquer_mois_vente;
DROP TRIGGER IF EXISTS t_preenregistrement_mois_ins;
DROP TRIGGER IF EXISTS t_preenregistrement_mois_upd;
DROP TRIGGER IF EXISTS t_preenregistrement_mois_del;
DROP TRIGGER IF EXISTS t_preenregistrement_detail_mois_ins;
DROP TRIGGER IF EXISTS t_preenregistrement_detail_mois_upd;
DROP TRIGGER IF EXISTS t_preenregistrement_detail_mois_del;
DROP TRIGGER IF EXISTS mvttransaction_mois_ins;
DROP TRIGGER IF EXISTS mvttransaction_mois_upd;
DROP TRIGGER IF EXISTS mvttransaction_mois_del;
DROP TRIGGER IF EXISTS vente_reglement_mois_ins;
DROP TRIGGER IF EXISTS vente_reglement_mois_upd;
DROP TRIGGER IF EXISTS vente_reglement_mois_del;
DROP TRIGGER IF EXISTS vente_exclu_mois_ins;
DROP TRIGGER IF EXISTS vente_exclu_mois_upd;
DROP TRIGGER IF EXISTS vente_exclu_mois_del;
DROP TRIGGER IF EXISTS t_type_reglement_mois_upd;
DROP TRIGGER IF EXISTS t_type_reglement_mois_del;
DROP TRIGGER IF EXISTS t_famille_mois_upd;
DROP TRIGGER IF EXISTS t_famille_mois_del;
DROP TRIGGER IF EXISTS t_zone_geographique_mois_upd;
DROP TRIGGER IF EXISTS t_famillearticle_mois_upd;
DROP TRIGGER IF EXISTS gamme_produit_mois_upd;
DROP TRIGGER IF EXISTS laboratoire_mois_upd;
DROP TRIGGER IF EXISTS t_user_mois_upd;

DELIMITER $$

-- Le mois d'une date passee (avant le 1er du mois en cours) ; « * » tel quel ; rien pour le mois en cours.
CREATE PROCEDURE marquer_mois_modifie(IN p_date DATETIME, IN p_tout TINYINT)
BEGIN
    IF p_tout = 1 THEN
        INSERT INTO t_journal_mois_modifie (mois) VALUES ('*');
    ELSEIF p_date IS NOT NULL AND p_date < DATE_FORMAT(CURDATE(), '%Y-%m-01') THEN
        INSERT INTO t_journal_mois_modifie (mois) VALUES (DATE_FORMAT(p_date, '%Y-%m'));
    END IF;
END$$

-- Le mois de la vente (par sa date de rattachement dt_UPDATED, celle que lisent la balance et le CA)
CREATE PROCEDURE marquer_mois_vente(IN p_vente VARCHAR(100))
BEGIN
    DECLARE v_date DATETIME DEFAULT NULL;
    IF p_vente IS NOT NULL THEN
        /* SET plutot que SELECT ... INTO : une vente absente donne NULL, sans avertissement « aucune ligne » */
        SET v_date = (SELECT dt_UPDATED FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = p_vente LIMIT 1);
        CALL marquer_mois_modifie(v_date, 0);
    END IF;
END$$

-- ------------------------------------------------------------------ ventes
CREATE TRIGGER t_preenregistrement_mois_ins AFTER INSERT ON t_preenregistrement FOR EACH ROW
BEGIN
    CALL marquer_mois_modifie(NEW.dt_UPDATED, 0);
END$$

CREATE TRIGGER t_preenregistrement_mois_upd AFTER UPDATE ON t_preenregistrement FOR EACH ROW
BEGIN
    CALL marquer_mois_modifie(OLD.dt_UPDATED, 0);
    IF NOT (NEW.dt_UPDATED <=> OLD.dt_UPDATED) THEN
        CALL marquer_mois_modifie(NEW.dt_UPDATED, 0);
    END IF;
END$$

CREATE TRIGGER t_preenregistrement_mois_del AFTER DELETE ON t_preenregistrement FOR EACH ROW
BEGIN
    CALL marquer_mois_modifie(OLD.dt_UPDATED, 0);
END$$

-- ------------------------------------------------------------------ lignes de vente
CREATE TRIGGER t_preenregistrement_detail_mois_ins AFTER INSERT ON t_preenregistrement_detail FOR EACH ROW
BEGIN
    CALL marquer_mois_vente(NEW.lg_PREENREGISTREMENT_ID);
END$$

CREATE TRIGGER t_preenregistrement_detail_mois_upd AFTER UPDATE ON t_preenregistrement_detail FOR EACH ROW
BEGIN
    CALL marquer_mois_vente(OLD.lg_PREENREGISTREMENT_ID);
    IF NOT (NEW.lg_PREENREGISTREMENT_ID <=> OLD.lg_PREENREGISTREMENT_ID) THEN
        CALL marquer_mois_vente(NEW.lg_PREENREGISTREMENT_ID);
    END IF;
END$$

CREATE TRIGGER t_preenregistrement_detail_mois_del AFTER DELETE ON t_preenregistrement_detail FOR EACH ROW
BEGIN
    CALL marquer_mois_vente(OLD.lg_PREENREGISTREMENT_ID);
END$$

-- ------------------------------------------------------------------ mouvements de caisse : leur date et leur vente
CREATE TRIGGER mvttransaction_mois_ins AFTER INSERT ON mvttransaction FOR EACH ROW
BEGIN
    CALL marquer_mois_modifie(NEW.mvtdate, 0);
    CALL marquer_mois_vente(NEW.pkey);
END$$

CREATE TRIGGER mvttransaction_mois_upd AFTER UPDATE ON mvttransaction FOR EACH ROW
BEGIN
    CALL marquer_mois_modifie(OLD.mvtdate, 0);
    IF NOT (NEW.mvtdate <=> OLD.mvtdate) THEN
        CALL marquer_mois_modifie(NEW.mvtdate, 0);
    END IF;
    CALL marquer_mois_vente(OLD.pkey);
    IF NOT (NEW.pkey <=> OLD.pkey) THEN
        CALL marquer_mois_vente(NEW.pkey);
    END IF;
END$$

CREATE TRIGGER mvttransaction_mois_del AFTER DELETE ON mvttransaction FOR EACH ROW
BEGIN
    CALL marquer_mois_modifie(OLD.mvtdate, 0);
    CALL marquer_mois_vente(OLD.pkey);
END$$

-- ------------------------------------------------------------------ reglements des ventes
CREATE TRIGGER vente_reglement_mois_ins AFTER INSERT ON vente_reglement FOR EACH ROW
BEGIN
    CALL marquer_mois_vente(NEW.vente_id);
END$$

CREATE TRIGGER vente_reglement_mois_upd AFTER UPDATE ON vente_reglement FOR EACH ROW
BEGIN
    CALL marquer_mois_vente(OLD.vente_id);
    IF NOT (NEW.vente_id <=> OLD.vente_id) THEN
        CALL marquer_mois_vente(NEW.vente_id);
    END IF;
END$$

CREATE TRIGGER vente_reglement_mois_del AFTER DELETE ON vente_reglement FOR EACH ROW
BEGIN
    CALL marquer_mois_vente(OLD.vente_id);
END$$

-- ------------------------------------------------------------------ ventes exclues
CREATE TRIGGER vente_exclu_mois_ins AFTER INSERT ON vente_exclu FOR EACH ROW
BEGIN
    CALL marquer_mois_vente(NEW.preenregistrement_id);
END$$

CREATE TRIGGER vente_exclu_mois_upd AFTER UPDATE ON vente_exclu FOR EACH ROW
BEGIN
    CALL marquer_mois_vente(OLD.preenregistrement_id);
    IF NOT (NEW.preenregistrement_id <=> OLD.preenregistrement_id) THEN
        CALL marquer_mois_vente(NEW.preenregistrement_id);
    END IF;
END$$

CREATE TRIGGER vente_exclu_mois_del AFTER DELETE ON vente_exclu FOR EACH ROW
BEGIN
    CALL marquer_mois_vente(OLD.preenregistrement_id);
END$$

-- ------------------------------------------------------------------ libelles et rangements repris dans tous les mois
CREATE TRIGGER t_type_reglement_mois_upd AFTER UPDATE ON t_type_reglement FOR EACH ROW
BEGIN
    IF NOT (NEW.str_NAME <=> OLD.str_NAME) OR NOT (NEW.lg_TYPE_REGLEMENT_ID <=> OLD.lg_TYPE_REGLEMENT_ID) THEN
        CALL marquer_mois_modifie(NULL, 1);
    END IF;
END$$

CREATE TRIGGER t_type_reglement_mois_del AFTER DELETE ON t_type_reglement FOR EACH ROW
BEGIN
    CALL marquer_mois_modifie(NULL, 1);
END$$

CREATE TRIGGER t_famille_mois_upd AFTER UPDATE ON t_famille FOR EACH ROW
BEGIN
    IF NOT (NEW.lg_ZONE_GEO_ID <=> OLD.lg_ZONE_GEO_ID) OR NOT (NEW.lg_FAMILLEARTICLE_ID <=> OLD.lg_FAMILLEARTICLE_ID)
            OR NOT (NEW.gamme_id <=> OLD.gamme_id) OR NOT (NEW.laboratoire_id <=> OLD.laboratoire_id)
            OR NOT (NEW.lg_GROSSISTE_ID <=> OLD.lg_GROSSISTE_ID) OR NOT (NEW.lg_FAMILLE_ID <=> OLD.lg_FAMILLE_ID) THEN
        CALL marquer_mois_modifie(NULL, 1);
    END IF;
END$$

CREATE TRIGGER t_famille_mois_del AFTER DELETE ON t_famille FOR EACH ROW
BEGIN
    CALL marquer_mois_modifie(NULL, 1);
END$$

CREATE TRIGGER t_zone_geographique_mois_upd AFTER UPDATE ON t_zone_geographique FOR EACH ROW
BEGIN
    IF NOT (NEW.str_LIBELLEE <=> OLD.str_LIBELLEE) OR NOT (NEW.lg_ZONE_GEO_ID <=> OLD.lg_ZONE_GEO_ID) THEN
        CALL marquer_mois_modifie(NULL, 1);
    END IF;
END$$

CREATE TRIGGER t_famillearticle_mois_upd AFTER UPDATE ON t_famillearticle FOR EACH ROW
BEGIN
    IF NOT (NEW.str_LIBELLE <=> OLD.str_LIBELLE) OR NOT (NEW.lg_FAMILLEARTICLE_ID <=> OLD.lg_FAMILLEARTICLE_ID) THEN
        CALL marquer_mois_modifie(NULL, 1);
    END IF;
END$$

CREATE TRIGGER gamme_produit_mois_upd AFTER UPDATE ON gamme_produit FOR EACH ROW
BEGIN
    IF NOT (NEW.libelle <=> OLD.libelle) OR NOT (NEW.id <=> OLD.id) THEN
        CALL marquer_mois_modifie(NULL, 1);
    END IF;
END$$

CREATE TRIGGER laboratoire_mois_upd AFTER UPDATE ON laboratoire FOR EACH ROW
BEGIN
    IF NOT (NEW.libelle <=> OLD.libelle) OR NOT (NEW.id <=> OLD.id) THEN
        CALL marquer_mois_modifie(NULL, 1);
    END IF;
END$$

CREATE TRIGGER t_user_mois_upd AFTER UPDATE ON t_user FOR EACH ROW
BEGIN
    IF NOT (NEW.lg_EMPLACEMENT_ID <=> OLD.lg_EMPLACEMENT_ID) OR NOT (NEW.lg_USER_ID <=> OLD.lg_USER_ID) THEN
        CALL marquer_mois_modifie(NULL, 1);
    END IF;
END$$

DELIMITER ;
