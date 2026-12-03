-- Diagnostic par couche, lecture seule : compare, pour un meme appel, le temps vu par chaque poste (t_rum)
-- au temps des autres postes, et le croise avec l'etat de la machine du poste (t_serveur_mesure, t_serveur_vie).
--
--   * un seul poste lent sur des appels rapides ailleurs  -> poste ou reseau de ce poste (systeme, antivirus, carte,
--     cable, Wi-Fi) : lancer outils/diagnostic/collecter-poste.ps1 sur ce poste ;
--   * tous les postes lents sur le meme appel              -> serveur, MariaDB ou code de l'appel ;
--   * poste lent et CPU de son Payara proche de 0         -> Payara attend la base : reseau vers MariaDB ou MariaDB ;
--   * lenteur reguliere (chaque appel lent, max proche de la moyenne) -> latence a chaque aller-retour : reseau du
--     poste vers la base ou machine du poste ; lenteur par pics (moyenne correcte, max > 10 x moyenne) -> file
--     d'attente du Payara du poste ;
--   * appels sans reponse (delai du navigateur atteint)   -> Payara sature ou injoignable : ses fils HTTP (5 par
--     defaut) sont pris, ou le navigateur n'atteint pas Payara. Si la surveillance des fils est coupee, le 0 de
--     « fils HTTP actifs » ne prouve rien (colonne mesure_aveugle).
--
-- Les minutes « sans reponse » et les 10 minutes qui suivent un demarrage de Payara sont sorties de la comparaison
-- (section 1) et listees a part (section 0) : elles disent autre chose que la lenteur du trajet.
--
-- Usage : (echo "SET @jour='2026-12-03';"; cat comparer-postes-rum.sql) | mariadb <base> -t

SET @jour = COALESCE(@jour, CURDATE());
SET SESSION TRANSACTION READ ONLY;

-- Minutes a part, par poste : sans reponse (au moins la moitie des appels en echec) ou juste apres un demarrage
-- Minutes a part, par poste (CTE diag_minutes, repetee dans chaque requete : lecture seule, aucune table creee) :
-- sans reponse (au moins la moitie des appels en echec) ou dans les 10 minutes qui suivent un demarrage de Payara.

-- 0. Periodes mises a part
WITH diag_minutes AS (
    SELECT r.poste, r.minute, SUM(r.nombre) appels, SUM(r.echecs) echecs, MAX(r.max_ms) max_ms,
           (SELECT TIMESTAMPDIFF(MINUTE, MAX(v.demarre_at), r.minute) FROM t_serveur_vie v
             WHERE UPPER(v.hote) = UPPER(SUBSTRING_INDEX(r.poste, '/', 1)) AND v.demarre_at <= r.minute) depuis_demarrage
    FROM t_rum r
    WHERE r.type = 'API' AND r.minute >= @jour AND r.minute < @jour + INTERVAL 1 DAY
    GROUP BY r.poste, r.minute
)
SELECT DATE_FORMAT(d.minute, '%H:%i') heure, d.poste, d.appels, d.echecs, d.max_ms, d.depuis_demarrage,
       CASE WHEN 2 * d.echecs >= d.appels THEN 'SANS REPONSE' ELSE 'DEMARRAGE' END motif,
       (SELECT CASE WHEN p.reglages LIKE '%fils OFF%' THEN 'oui : fils HTTP non surveilles' ELSE 'non' END
          FROM t_serveur_poste p WHERE UPPER(p.hote) = UPPER(SUBSTRING_INDEX(d.poste, '/', 1)) LIMIT 1) mesure_aveugle
FROM diag_minutes d
WHERE 2 * d.echecs >= d.appels OR d.depuis_demarrage < 10
ORDER BY d.minute, d.poste;

-- 1. Synthese par poste : temps moyen des appels API et ecart au meilleur poste sur les memes appels
WITH diag_minutes AS (
    SELECT r.poste, r.minute, SUM(r.nombre) appels, SUM(r.echecs) echecs, MAX(r.max_ms) max_ms,
           (SELECT TIMESTAMPDIFF(MINUTE, MAX(v.demarre_at), r.minute) FROM t_serveur_vie v
             WHERE UPPER(v.hote) = UPPER(SUBSTRING_INDEX(r.poste, '/', 1)) AND v.demarre_at <= r.minute) depuis_demarrage
    FROM t_rum r
    WHERE r.type = 'API' AND r.minute >= @jour AND r.minute < @jour + INTERVAL 1 DAY
    GROUP BY r.poste, r.minute
), appels AS (
    SELECT r.poste, r.cle, SUM(r.nombre) n, SUM(r.total_ms) / SUM(r.nombre) moy, MAX(r.max_ms) mx, SUM(r.echecs) ech
    FROM t_rum r JOIN diag_minutes d ON d.poste = r.poste AND d.minute = r.minute
    WHERE r.type = 'API' AND r.minute >= @jour AND r.minute < @jour + INTERVAL 1 DAY
      AND 2 * d.echecs < d.appels AND COALESCE(d.depuis_demarrage, 999) >= 10
    GROUP BY r.poste, r.cle
), communs AS (
    SELECT a.poste, a.cle, a.n, a.moy, a.mx, a.ech, MIN(b.moy) meilleur_autre
    FROM appels a JOIN appels b ON b.cle = a.cle AND b.poste <> a.poste AND b.n >= 3
    WHERE a.n >= 3 GROUP BY a.poste, a.cle, a.n, a.moy, a.mx, a.ech
)
SELECT poste,
       COUNT(*) appels_communs,
       ROUND(SUM(moy * n) / SUM(n)) moy_ms,
       ROUND(SUM(meilleur_autre * n) / SUM(n)) moy_meilleur_autre_ms,
       ROUND(SUM(moy * n) / NULLIF(SUM(meilleur_autre * n), 0), 1) facteur,
       SUM(moy > 5 * meilleur_autre AND moy > 500) appels_5x_plus_lents,
       SUM(ech) echecs,
       SUM(moy > 3 * meilleur_autre AND mx <= 3 * moy) lents_reguliers,
       SUM(moy > 3 * meilleur_autre AND mx > 10 * moy AND mx > 3000) lents_par_pics,
       CASE WHEN SUM(moy * n) <= 2 * SUM(meilleur_autre * n) THEN 'normal'
            WHEN SUM(moy * n) <= 4 * SUM(meilleur_autre * n) THEN 'A SURVEILLER'
            WHEN SUM(moy > 3 * meilleur_autre AND mx <= 3 * moy)
                 >= SUM(moy > 3 * meilleur_autre AND mx > 10 * moy AND mx > 3000)
                 THEN 'LATENCE REGULIERE : reseau du poste vers la base, ou machine du poste'
            ELSE 'PICS : file d attente du Payara du poste (fils HTTP, appels en boucle)' END verdict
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
WITH diag_minutes AS (
    SELECT r.poste, r.minute, SUM(r.nombre) appels, SUM(r.echecs) echecs, MAX(r.max_ms) max_ms,
           (SELECT TIMESTAMPDIFF(MINUTE, MAX(v.demarre_at), r.minute) FROM t_serveur_vie v
             WHERE UPPER(v.hote) = UPPER(SUBSTRING_INDEX(r.poste, '/', 1)) AND v.demarre_at <= r.minute) depuis_demarrage
    FROM t_rum r
    WHERE r.type = 'API' AND r.minute >= @jour AND r.minute < @jour + INTERVAL 1 DAY
    GROUP BY r.poste, r.minute
)
SELECT DATE_FORMAT(r.minute, '%H:%i') heure, r.poste, SUM(r.nombre) appels,
       ROUND(SUM(r.total_ms) / SUM(r.nombre)) moy_ms, MAX(r.max_ms) max_ms, SUM(r.echecs) echecs,
       MAX(d.depuis_demarrage) depuis_demarrage_min,
       (SELECT CONCAT('cpu payara ', m.cpu_serveur_pct, ' %, cpu machine ', m.cpu_machine_pct, ' %, ram libre ',
                      m.ram_libre_mo, ' Mo, connexions base ', m.bdd_connexions)
          FROM t_serveur_mesure m
         WHERE UPPER(m.hote) = UPPER(SUBSTRING_INDEX(r.poste, '/', 1))
           AND m.mesure_at BETWEEN r.minute - INTERVAL 4 MINUTE AND r.minute + INTERVAL 4 MINUTE
         ORDER BY ABS(TIMESTAMPDIFF(SECOND, m.mesure_at, r.minute)) LIMIT 1) machine
FROM t_rum r JOIN diag_minutes d ON d.poste = r.poste AND d.minute = r.minute
WHERE r.type = 'API' AND r.minute >= @jour AND r.minute < @jour + INTERVAL 1 DAY
GROUP BY r.minute, r.poste
HAVING SUM(r.total_ms) / SUM(r.nombre) > 1000 OR SUM(r.echecs) > 0
ORDER BY r.minute, r.poste;

