-- Demande du 09/12, point 4 (Stabilite du serveur, onglet « Postes ») : une caisse corrigee (application.mode=client)
-- ou renommee restait signalee « configuree en serveur ». Chaque ligne de poste garde desormais :
--  - fichier_config : le dicisms.properties que ce Payara a lu (Documents du compte, ou D:\...\config en service) ;
--  - machine        : empreinte de la machine (hachage, jamais l'identifiant brut), qui ne change pas avec son nom ;
--  - premier_releve : premiere apparition de la ligne ; une ligne relevee AVANT la premiere apparition d'un autre nom
--                     de la meme machine et du meme domaine est un ancien nom (deux postes vivants ne le sont jamais).
-- Aucune donnee existante modifiee, sauf premier_releve des lignes deja presentes (= leur dernier releve). Rejouable.
ALTER TABLE t_serveur_poste
    ADD COLUMN IF NOT EXISTS fichier_config VARCHAR(255) NULL,
    ADD COLUMN IF NOT EXISTS machine        VARCHAR(64)  NULL,
    ADD COLUMN IF NOT EXISTS premier_releve DATETIME     NULL;
UPDATE t_serveur_poste SET premier_releve = releve_at WHERE premier_releve IS NULL;
