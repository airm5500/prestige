-- Plan du 24/12, point 1 : caution DEDUCTIBLE (les ventes sont prises dessus, fonctionnement d'origine) ou
-- INFORMATIVE (gardee pour information, les ventes n'y touchent pas). Les cautions existantes restent deductibles.
ALTER TABLE caution ADD COLUMN IF NOT EXISTS deductible TINYINT(1) NOT NULL DEFAULT 1;
