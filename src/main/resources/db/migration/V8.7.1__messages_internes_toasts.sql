-- 15/12 : messages entre collegues, groupes d'utilisateurs et toasts (menu « Tâches en attente », onglet « Messages »).
--  - t_message_interne : un message (expediteur, texte, groupe vise s'il y en a un, nom du groupe garde a l'envoi) ;
--  - t_message_interne_dest : une ligne par destinataire (un groupe est eclate a l'envoi entre ses membres actifs, sans
--    l'expediteur) ; signale_le = toast montre (une seule fois), lu_le = message lu ;
--  - t_groupe_utilisateur / t_groupe_utilisateur_membre : groupes (ex. « Caisse ») ;
--  - t_tache_interne_signal : tache deja signalee par un toast a un utilisateur (une seule fois par tache et par personne) ;
--  - KEY_NOTIFICATION_DUREE_TOAST : duree d'affichage des toasts en secondes, 45 par defaut, 0 = jusqu'a la fermeture,
--    de 0 a 600 (une autre valeur est refusee par l'ecran ; lue hors bornes, elle vaut 45).
-- Le texte des messages n'est jamais journalise. Rejouable.

CREATE TABLE IF NOT EXISTS t_message_interne (
    id            VARCHAR(40)   NOT NULL,
    expediteur_id VARCHAR(40)   NOT NULL,
    groupe_id     VARCHAR(40)   NULL COMMENT 'groupe vise (NULL : message a un collegue)',
    groupe_nom    VARCHAR(80)   NULL COMMENT 'nom du groupe a l envoi',
    texte         VARCHAR(1000) NOT NULL,
    cree_le       DATETIME(3)   NOT NULL,
    PRIMARY KEY (id),
    KEY ix_message_interne_exp (expediteur_id, cree_le)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS t_message_interne_dest (
    message_id     VARCHAR(40) NOT NULL,
    destinataire_id VARCHAR(40) NOT NULL,
    signale_le     DATETIME(3) NULL COMMENT 'toast montre au destinataire',
    lu_le          DATETIME(3) NULL COMMENT 'message lu par le destinataire',
    PRIMARY KEY (message_id, destinataire_id),
    KEY ix_message_dest_signal (destinataire_id, signale_le),
    KEY ix_message_dest_lu (destinataire_id, lu_le)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS t_groupe_utilisateur (
    id       VARCHAR(40) NOT NULL,
    nom      VARCHAR(80) NOT NULL,
    cree_par VARCHAR(40) NOT NULL,
    cree_le  DATETIME    NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_groupe_utilisateur_nom (nom)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS t_groupe_utilisateur_membre (
    groupe_id VARCHAR(40) NOT NULL,
    user_id   VARCHAR(40) NOT NULL,
    PRIMARY KEY (groupe_id, user_id),
    KEY ix_groupe_membre_user (user_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE TABLE IF NOT EXISTS t_tache_interne_signal (
    tache_id   VARCHAR(40) NOT NULL,
    user_id    VARCHAR(40) NOT NULL,
    signale_le DATETIME(3) NOT NULL,
    PRIMARY KEY (tache_id, user_id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_NOTIFICATION_DUREE_TOAST', '45',
       'Messages entre collègues et tâches en attente : durée d''affichage des toasts en secondes (0 = jusqu''à la fermeture, de 0 à 600)',
       'CUSTOMER', 'enable', NOW(), NOW()
  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_NOTIFICATION_DUREE_TOAST');
