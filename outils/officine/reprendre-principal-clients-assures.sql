-- Reprise de l'assurance principale des clients qui n'en ont plus (capitale, journal du 02/12/2026).
--
-- Constat : des clients actifs ont encore une assurance active, mais aucune en priorite 1 : leur ancienne assurance
-- principale a ete supprimee sans que sa priorite soit reprise (anciens chemins, depuis 2024). La fenetre
-- « Modifier infos client » de la vente plantait sur ces clients. Depuis la correction, l'enregistrement de la fiche
-- repare le client modifie ; ce script, lance a la main et hors Flyway, repare les autres en une fois.
--
-- Client vise : client actif, qui a au moins un lien actif vers un organisme, et aucun lien actif en priorite 1.
-- Pour chacun, le lien repris (meme regle que l'ecran, ClientServiceImpl.principalDeRepli) est, parmi ses liens actifs :
--   1. le regime obligatoire (RO) qui n'est pas un carnet ;
--   2. sinon le lien de plus petite priorite (priorite absente ou inferieure a 1 en dernier) ;
--   3. a egalite, le plus ancien, puis le plus petit identifiant.
-- Ce lien passe en priorite 1. Il devient aussi RO s'il n'est pas un carnet et que le client n'a aucun RO actif.
-- Rien d'autre ne change : aucun lien supprime, aucun lien reactive, aucune vente touchee, les autres priorites gardees.
-- Le script n'affiche aucun nom ni aucun matricule : seulement des nombres de clients.
--
-- Usage : mariadb -u <utilisateur> -p <base> < reprendre-principal-clients-assures.sql
--   1. Lancer tel quel (@ecrire = 0) : apercu, rien n'est ecrit.
--   2. Apres accord de la pharmacie, passer @ecrire a 1 et relancer : reprise, puis controle.
-- Le script peut etre relance : un client repris a un lien actif en priorite 1 et n'est plus vise.

SET @ecrire = 0;        -- 0 : apercu seulement ; 1 : reprise
SET @clients = '%';     -- identifiants de clients vises (LIKE) ; '%' : tous

-- Liens actifs des clients vises
DROP TEMPORARY TABLE IF EXISTS rpc_liens;
CREATE TEMPORARY TABLE rpc_liens AS
SELECT l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID AS id, l.lg_COMPTE_CLIENT_ID AS compte,
       (COALESCE(l.b_IS_RO, 0) = 1 AND COALESCE(t.lg_TYPE_TIERS_PAYANT_ID, '') <> '2') AS ro_hors_carnet,
       (COALESCE(t.lg_TYPE_TIERS_PAYANT_ID, '') = '2') AS carnet,
       CASE WHEN l.int_PRIORITY IS NULL OR l.int_PRIORITY < 1 THEN 2147483647 ELSE l.int_PRIORITY END AS rang,
       l.dt_CREATED AS cree
FROM t_compte_client_tiers_payant l
JOIN t_compte_client cc ON cc.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID
JOIN t_client c ON c.lg_CLIENT_ID = cc.lg_CLIENT_ID
LEFT JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID = l.lg_TIERS_PAYANT_ID
WHERE l.str_STATUT = 'enable' AND c.str_STATUT = 'enable' AND c.lg_CLIENT_ID LIKE @clients;

-- Comptes sans lien actif en priorite 1
DROP TEMPORARY TABLE IF EXISTS rpc_comptes;
CREATE TEMPORARY TABLE rpc_comptes AS
SELECT compte, MAX(ro_hors_carnet) AS a_un_ro
FROM rpc_liens
GROUP BY compte
HAVING SUM(rang = 1) = 0;

-- Lien repris par compte (une copie de rpc_liens : MariaDB n'ouvre pas deux fois une table temporaire)
DROP TEMPORARY TABLE IF EXISTS rpc_liens2;
CREATE TEMPORARY TABLE rpc_liens2 AS SELECT * FROM rpc_liens;
DROP TEMPORARY TABLE IF EXISTS rpc_cible;
CREATE TEMPORARY TABLE rpc_cible AS
SELECT x.compte, x.a_un_ro,
       (SELECT l.id FROM rpc_liens2 l WHERE l.compte = x.compte
        ORDER BY l.ro_hors_carnet DESC, l.rang, l.cree IS NULL, l.cree, BINARY l.id LIMIT 1) AS id
FROM rpc_comptes x;
ALTER TABLE rpc_cible ADD COLUMN carnet TINYINT NULL, ADD COLUMN devient_ro TINYINT NULL;
UPDATE rpc_cible r JOIN rpc_liens l ON l.id = r.id SET r.carnet = l.carnet, r.devient_ro = (r.a_un_ro = 0 AND l.carnet = 0);

-- ETAPE 1 : apercu (aucune ecriture)
SELECT
    (SELECT COUNT(*) FROM rpc_cible) AS clients_a_reprendre,
    (SELECT COUNT(*) FROM rpc_cible WHERE a_un_ro = 1) AS repris_par_leur_ro,
    (SELECT COUNT(*) FROM rpc_cible WHERE a_un_ro = 0 AND carnet = 0) AS repris_et_devenant_ro,
    (SELECT COUNT(*) FROM rpc_cible WHERE carnet = 1) AS repris_sur_un_carnet;

-- ETAPE 2 : reprise (seulement si @ecrire = 1), avec copie des liens vises pour le retour arriere
START TRANSACTION;
CREATE TABLE IF NOT EXISTS t_compte_client_tiers_payant_reprise_principal (
    lg_COMPTE_CLIENT_TIERS_PAYANT_ID VARCHAR(40) NOT NULL,
    ancienne_priorite INT NULL,
    ancien_ro TINYINT NULL,
    ancien_dt_updated DATETIME NULL,
    dt_reprise DATETIME NOT NULL,
    PRIMARY KEY (lg_COMPTE_CLIENT_TIERS_PAYANT_ID, dt_reprise)
);
SET @maintenant = NOW();
INSERT INTO t_compte_client_tiers_payant_reprise_principal
    (lg_COMPTE_CLIENT_TIERS_PAYANT_ID, ancienne_priorite, ancien_ro, ancien_dt_updated, dt_reprise)
SELECT l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID, l.int_PRIORITY, l.b_IS_RO, l.dt_UPDATED, @maintenant
FROM t_compte_client_tiers_payant l JOIN rpc_cible r ON r.id = l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID
WHERE @ecrire = 1;
UPDATE t_compte_client_tiers_payant l JOIN rpc_cible r ON r.id = l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID
SET l.int_PRIORITY = 1, l.b_IS_RO = IF(r.devient_ro = 1, 1, l.b_IS_RO), l.dt_UPDATED = @maintenant
WHERE @ecrire = 1 AND l.str_STATUT = 'enable';
SELECT IF(@ecrire = 1, ROW_COUNT(), 0) AS clients_repris;   -- doit etre egal a clients_a_reprendre
COMMIT;

-- ETAPE 3 : controle (apres reprise : doit afficher 0)
SELECT IF(@ecrire = 1, COUNT(*), NULL) AS encore_sans_principal
FROM rpc_cible r
WHERE NOT EXISTS (SELECT 1 FROM t_compte_client_tiers_payant l
                  WHERE l.lg_COMPTE_CLIENT_ID = r.compte AND l.str_STATUT = 'enable' AND l.int_PRIORITY = 1);

DROP TEMPORARY TABLE IF EXISTS rpc_cible;
DROP TEMPORARY TABLE IF EXISTS rpc_comptes;
DROP TEMPORARY TABLE IF EXISTS rpc_liens2;
DROP TEMPORARY TABLE IF EXISTS rpc_liens;

-- RETOUR ARRIERE (si besoin), pour une reprise donnee (date affichee par :
-- SELECT DISTINCT dt_reprise FROM t_compte_client_tiers_payant_reprise_principal) :
-- UPDATE t_compte_client_tiers_payant l JOIN t_compte_client_tiers_payant_reprise_principal s ON s.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID
-- SET l.int_PRIORITY = s.ancienne_priorite, l.b_IS_RO = s.ancien_ro, l.dt_UPDATED = s.ancien_dt_updated
-- WHERE s.dt_reprise = '<date>';
