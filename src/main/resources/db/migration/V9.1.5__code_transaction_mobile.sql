-- Suite du plan du 27/12, point 3 : 4 derniers caracteres du numero de transaction mobile money, par reglement de vente.
-- Parametre a 0 : rien ne change a l'ecran ; a 1 : la saisie est obligatoire des qu'une part est payee par mobile money.
-- L'index sert a retrouver un code du releve de l'operateur. Rejouable.
ALTER TABLE vente_reglement ADD COLUMN IF NOT EXISTS code_transaction VARCHAR(4) NULL;
CREATE INDEX IF NOT EXISTS idx_vente_reglement_code_transaction ON vente_reglement (code_transaction);

INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED)
SELECT 'KEY_CODE_TRANSACTION_MOBILE', '0',
       'Vente payee par mobile money : 4 derniers caracteres du numero de transaction obligatoires (1 = oui)', 'CUSTOMER',
       'enable', NOW(), NOW()
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_CODE_TRANSACTION_MOBILE');
