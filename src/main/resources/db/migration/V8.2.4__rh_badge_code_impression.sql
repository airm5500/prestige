-- Demande 79 (Prestige Pointage, 04/12/2026) : le badge du telephone suit le format choisi sur le web.
-- Format de la DERNIERE impression du badge : 'QR' (QR code : numero, login, secret) ou 'CODE128' (code-barres du
-- numero) ; NULL tant que le badge n'a jamais ete imprime. Ecrit par l'impression des badges (v1/rh/badges/pdf), lu
-- par v1/rh/moi/badge (format servi au telephone) et par la grille « Badges » (colonne « Code »). Rejouable.
ALTER TABLE t_rh_badge ADD COLUMN IF NOT EXISTS code_impression VARCHAR(8) NULL DEFAULT NULL;

-- Reprise : un secret n'existait qu'apres une impression en QR ; ces badges ont ete imprimes en QR.
UPDATE t_rh_badge SET code_impression = 'QR'
 WHERE code_impression IS NULL AND secret_hash IS NOT NULL AND nb_impressions > 0;
