-- Trajet vers la base, par poste et par heure (releve du watchdog toutes les 2 min, migration V8.0.9). Lecture seule.
--   tcp     : ouverture d'une connexion TCP vers la base du pool = reseau seul ; depuis le 16/12 (etape C3 du plan des
--             sondes), mesuree toutes les 10 min seulement : un releve sans tcp n'est plus un echec (tcp_mesures) ;
--   requete : SELECT 1 par le pool = reseau + MariaDB.
-- Lecture : tcp eleve ou manquant sur un seul poste -> reseau de ce poste (carte, cable, Wi-Fi, switch, antivirus) ;
-- requete elevee avec tcp normal -> MariaDB ou pool du poste ; tous les postes eleves -> serveur ou reseau commun.
-- Reperes sur un reseau local filaire : tcp < 2 ms, requete < 5 ms.
--
-- Usage : (echo "SET @jour='2026-12-03';"; cat trajet-base-par-poste.sql) | mariadb <base> -t

SET @jour = COALESCE(@jour, CURDATE());
SET SESSION TRANSACTION READ ONLY;

SELECT hote, DATE_FORMAT(mesure_at, '%H:00') heure, COUNT(*) releves,
       ROUND(AVG(bdd_tcp_ms), 1) tcp_moy_ms, MAX(bdd_tcp_ms) tcp_max_ms, COUNT(bdd_tcp_ms) tcp_mesures,
       ROUND(AVG(bdd_requete_ms), 1) requete_moy_ms, MAX(bdd_requete_ms) requete_max_ms,
       SUM(bdd_requete_ms IS NULL) requete_echecs,
       CASE WHEN SUM(bdd_requete_ms IS NULL) > 0 OR MAX(bdd_tcp_ms) > 20 THEN 'RESEAU VERS LA BASE'
            WHEN MAX(bdd_requete_ms) > 50 THEN 'MARIADB OU POOL'
            ELSE 'normal' END verdict
FROM t_serveur_mesure
WHERE mesure_at >= @jour AND mesure_at < @jour + INTERVAL 1 DAY
GROUP BY hote, DATE_FORMAT(mesure_at, '%H:00')
ORDER BY hote, heure;
