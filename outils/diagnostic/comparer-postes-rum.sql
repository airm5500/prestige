-- Diagnostic par couche, lecture seule : compare, pour un meme appel, le temps vu par chaque poste (t_rum)
-- au temps des autres postes, et le croise avec l'etat de la machine du poste (t_serveur_mesure).
--
--   * un seul poste lent sur des appels rapides ailleurs  -> poste ou reseau de ce poste (systeme, antivirus, carte,
--     cable, Wi-Fi) : lancer outils/diagnostic/collecter-poste.ps1 sur ce poste ;
--   * tous les postes lents sur le meme appel              -> serveur, MariaDB ou code de l'appel ;
--   * poste lent et CPU de son Payara proche de 0         -> Payara attend la base : reseau vers MariaDB ou MariaDB.
--
-- Usage : (echo "SET @jour='2026-12-03';"; cat comparer-postes-rum.sql) | mariadb <base> -t

SET @jour = COALESCE(@jour, CURDATE());
SET SESSION TRANSACTION READ ONLY;

-- 1. Synthese par poste : temps moyen des appels API et ecart au meilleur poste sur les memes appels
WITH appels AS (
    SELECT poste, cle, SUM(nombre) n, SUM(total_ms) / SUM(nombre) moy, MAX(max_ms) mx, SUM(echecs) ech
    FROM t_rum WHERE type = 'API' AND minute >= @jour AND minute < @jour + INTERVAL 1 DAY
    GROUP BY poste, cle
), communs AS (
    SELECT a.poste, a.cle, a.n, a.moy, a.ech, MIN(b.moy) meilleur_autre
    FROM appels a JOIN appels b ON b.cle = a.cle AND b.poste <> a.poste AND b.n >= 3
    WHERE a.n >= 3 GROUP BY a.poste, a.cle, a.n, a.moy, a.ech
)
SELECT poste,
       COUNT(*) appels_communs,
       ROUND(SUM(moy * n) / SUM(n)) moy_ms,
       ROUND(SUM(meilleur_autre * n) / SUM(n)) moy_meilleur_autre_ms,
       ROUND(SUM(moy * n) / NULLIF(SUM(meilleur_autre * n), 0), 1) facteur,
       SUM(moy > 5 * meilleur_autre AND moy > 500) appels_5x_plus_lents,
       SUM(ech) echecs,
       CASE WHEN SUM(moy * n) > 4 * SUM(meilleur_autre * n) THEN 'POSTE OU RESEAU DU POSTE'
            WHEN SUM(moy * n) > 2 * SUM(meilleur_autre * n) THEN 'A SURVEILLER'
            ELSE 'normal' END verdict
FROM communs GROUP BY poste ORDER BY facteur DESC;

-- 2. Appels lents partout (serveur, base ou code) : moyenne > 1 s sur au moins deux postes
WITH appels AS (
    SELECT poste, cle, SUM(nombre) n, SUM(total_ms) / SUM(nombre) moy
    FROM t_rum WHERE type = 'API' AND minute >= @jour AND minute < @jour + INTERVAL 1 DAY
    GROUP BY poste, cle
)
SELECT cle, COUNT(*) postes, SUM(n) appels, ROUND(MIN(moy)) moy_min_ms, ROUND(MAX(moy)) moy_max_ms
FROM appels WHERE n >= 3 GROUP BY cle HAVING COUNT(*) >= 2 AND MIN(moy) > 1000 ORDER BY MIN(moy) DESC LIMIT 20;

-- 3. Minute par minute (pas de 5 min) : poste lent et etat de sa machine a la meme minute
SELECT DATE_FORMAT(r.minute, '%H:%i') heure, r.poste, SUM(r.nombre) appels,
       ROUND(SUM(r.total_ms) / SUM(r.nombre)) moy_ms, MAX(r.max_ms) max_ms, SUM(r.echecs) echecs,
       (SELECT CONCAT('cpu payara ', m.cpu_serveur_pct, ' %, cpu machine ', m.cpu_machine_pct, ' %, ram libre ',
                      m.ram_libre_mo, ' Mo, connexions base ', m.bdd_connexions)
          FROM t_serveur_mesure m
         WHERE UPPER(m.hote) = UPPER(SUBSTRING_INDEX(r.poste, '/', 1))
           AND m.mesure_at BETWEEN r.minute - INTERVAL 4 MINUTE AND r.minute + INTERVAL 4 MINUTE
         ORDER BY ABS(TIMESTAMPDIFF(SECOND, m.mesure_at, r.minute)) LIMIT 1) machine
FROM t_rum r
WHERE r.type = 'API' AND r.minute >= @jour AND r.minute < @jour + INTERVAL 1 DAY
GROUP BY r.minute, r.poste
HAVING SUM(r.total_ms) / SUM(r.nombre) > 1000 OR SUM(r.echecs) > 0
ORDER BY r.minute, r.poste;
