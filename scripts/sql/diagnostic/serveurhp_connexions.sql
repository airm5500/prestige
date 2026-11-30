-- Diagnostic J30-1 (journee du 30/11, capitale) : pourquoi les postes clients n'arrivent pas a ouvrir
-- une connexion a MariaDB de SERVEURHP.
--
-- LECTURE SEULE : aucune ecriture, aucun FLUSH, aucun SET. Rien n'est modifie sur le serveur.
-- A lancer SUR SERVEURHP, avec le compte root (ou un compte qui a PROCESS et SELECT sur la base mysql),
-- dans HeidiSQL ou dans la console mysql. Les mots de passe ne sont jamais lus.
--
-- Quand le lancer : une premiere fois tout de suite, puis une seconde fois PENDANT un episode de lenteur
-- (alerte POOL_ATTENTE ou ecran fige sur une caisse). Comparer les compteurs des blocs 3 et 6 entre
-- les deux passages : ce qui augmente designe la cause.

-- 1. Version et identite du serveur.
SELECT VERSION() AS version, @@hostname AS machine, @@port AS port, @@datadir AS dossier_donnees,
       @@log_error AS journal_erreurs;

-- 2. Reglages qui decident de l'ouverture d'une connexion.
--    skip_name_resolve = OFF : chaque nouvelle connexion attend la resolution du nom du poste (piste 1).
--    max_connections / max_user_connections / max_connect_errors : limites (piste 2).
--    connect_timeout : duree accordee a la poignee de main cote serveur.
--    wait_timeout : duree avant que MariaDB coupe une connexion au repos (piste 3).
SHOW GLOBAL VARIABLES WHERE Variable_name IN (
    'skip_name_resolve', 'skip_networking', 'bind_address', 'host_cache_size',
    'max_connections', 'max_user_connections', 'max_connect_errors', 'extra_max_connections',
    'connect_timeout', 'wait_timeout', 'interactive_timeout', 'net_read_timeout', 'net_write_timeout',
    'back_log', 'thread_handling', 'thread_cache_size', 'thread_pool_size',
    'require_secure_transport', 'have_ssl', 'performance_schema', 'log_warnings');

-- 3. Compteurs depuis le demarrage de MariaDB.
--    Aborted_connects : connexions refusees ou abandonnees pendant l'ouverture (cle de J30-1).
--    Connection_errors_max_connections : refus pour max_connections atteint.
--    Max_used_connections : le plus haut nombre de connexions simultanees atteint.
SHOW GLOBAL STATUS WHERE Variable_name IN (
    'Uptime', 'Connections', 'Threads_connected', 'Threads_running', 'Threads_created',
    'Max_used_connections', 'Max_used_connections_time',
    'Aborted_connects', 'Aborted_connects_preauth', 'Aborted_clients',
    'Connection_errors_accept', 'Connection_errors_internal', 'Connection_errors_max_connections',
    'Connection_errors_peer_address', 'Connection_errors_select', 'Connection_errors_tcpwrap',
    'Ssl_accepts', 'Ssl_finished_accepts');

-- 4. Connexions ouvertes, par poste et par compte.
--    Si la colonne poste montre des NOMS (CAISSE2...) et non des adresses IP, la resolution de noms est
--    active : c'est un indice fort pour la piste 1.
SELECT SUBSTRING_INDEX(p.HOST, ':', 1) AS poste, p.USER AS compte, COUNT(*) AS connexions,
       SUM(p.COMMAND = 'Sleep') AS au_repos, MAX(p.TIME) AS plus_ancienne_s
FROM information_schema.PROCESSLIST p
GROUP BY SUBSTRING_INDEX(p.HOST, ':', 1), p.USER
ORDER BY connexions DESC;

-- 5. Comptes declares : sous quel nom d'hote chaque compte est autorise.
--    Si le compte de l'application est declare par NOM de poste (et non par adresse IP ou par '%'),
--    activer skip-name-resolve le bloquerait : a savoir avant toute correction.
SELECT u.User AS compte, u.Host AS hote_autorise, u.plugin AS authentification,
       u.max_user_connections, u.max_connections AS max_connexions_par_heure
FROM mysql.user u
ORDER BY u.User, u.Host;

-- 6. Erreurs de connexion par adresse de poste (cache des hotes).
--    Ne renvoie des lignes que si performance_schema = ON (bloc 2) ; sinon resultat vide, c'est normal.
--    COUNT_NAMEINFO_TRANSIENT_ERRORS : resolution du nom en echec temporaire (piste 1).
--    COUNT_HANDSHAKE_ERRORS : poignee de main abandonnee.
--    COUNT_HOST_BLOCKED_ERRORS / SUM_CONNECT_ERRORS : poste bloque par max_connect_errors (piste 2).
--    COUNT_MAX_USER_CONNECTIONS_ERRORS : limite du compte atteinte (piste 2).
SELECT * FROM performance_schema.host_cache ORDER BY SUM_CONNECT_ERRORS DESC;

-- 7. Pendant un episode seulement : ce qui travaille vraiment dans la base (au-dela de 5 s).
--    Vide = la base n'est pas occupee : l'attente est bien a l'ouverture des connexions.
SELECT p.ID, SUBSTRING_INDEX(p.HOST, ':', 1) AS poste, p.USER AS compte, p.DB AS base, p.COMMAND,
       p.TIME AS duree_s, p.STATE AS etat, LEFT(p.INFO, 200) AS requete
FROM information_schema.PROCESSLIST p
WHERE p.COMMAND <> 'Sleep' AND p.TIME >= 5
ORDER BY p.TIME DESC;
