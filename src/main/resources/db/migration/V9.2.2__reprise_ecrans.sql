-- Demande du 28/12 (suite du point 10 du plan du 14/12) : les mois repris d'un autre logiciel apparaissent aussi dans
-- la balance vente / caisse, le récapitulatif d'activité et les tableaux de bord, sur une ligne à part
-- (« Repris d'un autre logiciel ») suivie du total « Prestige + repris ». Les totaux Prestige ne changent pas.
-- Deux réglages :
--   KEY_REPRISE_SAISIE : SIMPLE (CA TTC et achats, par défaut) ou DETAILLEE (comptant, crédit, marge et TVA en plus) ;
--   KEY_REPRISE_PERIODE_PARTIELLE : NON_COMPTE (mois couvert en partie par la période : non compté, signalé ; par
--   défaut) ou PRORATA (compté au prorata des jours, marqué « estimé »).
-- Colonnes facultatives de la saisie détaillée. Rejouable.

ALTER TABLE t_historique_externe ADD COLUMN IF NOT EXISTS comptant_ttc BIGINT NULL COMMENT 'saisie detaillee, facultatif';
ALTER TABLE t_historique_externe ADD COLUMN IF NOT EXISTS credit_ttc BIGINT NULL COMMENT 'saisie detaillee, facultatif';
ALTER TABLE t_historique_externe ADD COLUMN IF NOT EXISTS marge BIGINT NULL COMMENT 'saisie detaillee, facultatif';
ALTER TABLE t_historique_externe ADD COLUMN IF NOT EXISTS tva BIGINT NULL COMMENT 'saisie detaillee, facultatif';

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_REPRISE_SAISIE', 'SIMPLE',
       'Reprise de l''historique : SIMPLE (CA TTC et achats par mois) ou DETAILLEE (comptant, credit, marge et TVA en plus)',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_REPRISE_SAISIE');

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_REPRISE_PERIODE_PARTIELLE', 'NON_COMPTE',
       'Reprise de l''historique, mois couvert en partie par la periode : NON_COMPTE (signale) ou PRORATA (estime au prorata des jours)',
       'CUSTOMER', 'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_REPRISE_PERIODE_PARTIELLE');
