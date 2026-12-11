-- Reprise apres inactivite (demande du 10/12) : chaque mesure du navigateur garde le poste ou elle a ete constatee,
-- son nom et son adresse IP (le navigateur sur la machine du Payara : nom et adresse reseau de cette machine ; un
-- navigateur distant : son adresse et son nom reseau). L'adresse entre dans la cle : deux postes derriere le meme
-- Payara restent distincts. Type REPRISE : premieres actions apres une pause (mesures-rum.js).
ALTER TABLE t_rum ADD COLUMN IF NOT EXISTS adresse VARCHAR(45) NOT NULL DEFAULT '';
ALTER TABLE t_rum ADD COLUMN IF NOT EXISTS machine VARCHAR(80) NOT NULL DEFAULT '';
ALTER TABLE t_rum DROP PRIMARY KEY, ADD PRIMARY KEY (minute, poste, utilisateur, type, cle, adresse);
