-- Pontmain (03/12) : trajet vers la base dans le releve de sante de chaque poste (SupportWatchdog, toutes les 2 min).
-- bdd_tcp_ms     : ouverture d'une connexion TCP vers la base du pool (reseau seul), mediane de 3 essais ;
-- bdd_requete_ms : aller-retour d'un SELECT 1 par le pool (reseau + MariaDB), mediane de 3 essais.
-- Null : base injoignable ou mesure impossible. Lues par ServeurVieService.mesures et outils/diagnostic.
ALTER TABLE t_serveur_mesure
    ADD COLUMN IF NOT EXISTS bdd_tcp_ms DECIMAL(8, 1) NULL,
    ADD COLUMN IF NOT EXISTS bdd_requete_ms DECIMAL(8, 1) NULL;
