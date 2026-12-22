-- Decision du 22/12/2026 : KEY_PRISE_EN_CHARGE_TOTALE (V7.6.20) actif par defaut. A 1, une assurance mise a 100 % sur une
-- ligne de vente assurance, apres confirmation a la caisse, passe en premier et paie toute la ligne
-- (100 % de son prix de reference si elle en a un). A 0 : calcul d'avant.
-- V8.9.5 a V8.9.7 sont reservees au chantier « securite de la base » (branche PRES-/cas4-2212).
-- Rejouable : la mention « actif par defaut » dit que le passage a 1 a deja eu lieu ; un parametre remis a 0 ensuite par
-- l'officine le reste.
UPDATE t_parameters
SET str_VALUE = '1',
    str_DESCRIPTION = 'Vente assurance : une assurance mise a 100 % sur une ligne, apres confirmation, passe en premier et paie toute la ligne, ou 100 % de son prix de reference si elle en a un (1, actif par defaut) ; 0 = elle complete seulement ce que les autres ont laisse',
    dt_UPDATED = NOW()
WHERE str_KEY = 'KEY_PRISE_EN_CHARGE_TOTALE'
  AND IFNULL(str_DESCRIPTION, '') NOT LIKE '%actif par defaut%';
