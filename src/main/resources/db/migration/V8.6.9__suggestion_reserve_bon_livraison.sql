-- Plan du 15/12, point 7 : BL d'origine d'une suggestion automatique creee par une entree en stock. La liste des
-- suggestions affiche, apres la reference, une icone qui donne le BL : date et heure d'entree, numero, grossiste, date
-- du BL, montants HT, TVA, TTC et operateur. Le numero seul (dans le commentaire) ne suffit pas : deux grossistes
-- peuvent livrer sous le meme numero.
-- Colonne en fin de table, sans valeur par defaut : ajout instantane (MariaDB 10.3 et plus). Ecrite a la creation de
-- la suggestion du bon (SuggestionReserveServiceImpl.rattacherAuBon), lue par la liste (lister). Rejouable.

ALTER TABLE t_suggestion_reserve ADD COLUMN IF NOT EXISTS lg_BON_LIVRAISON_ID VARCHAR(40) NULL;

-- Reprise des suggestions deja creees par une entree en stock : le BL est retrouve par le numero du commentaire
-- (« Entree en stock du BL <numero> »), seulement s'il n'y a qu'un BL clos a ce numero ; sinon la suggestion reste
-- sans BL (pas d'icone) plutot que de montrer un BL qui n'est peut-etre pas le sien.
UPDATE t_suggestion_reserve s
JOIN (SELECT str_REF_LIVRAISON, MIN(lg_BON_LIVRAISON_ID) AS bl FROM t_bon_livraison WHERE str_STATUT = 'is_Closed'
      GROUP BY str_REF_LIVRAISON HAVING COUNT(*) = 1) b
  ON b.str_REF_LIVRAISON = SUBSTRING(s.str_COMMENTAIRE, LOCATE(' du BL ', s.str_COMMENTAIRE) + 7)
SET s.lg_BON_LIVRAISON_ID = b.bl
WHERE s.lg_BON_LIVRAISON_ID IS NULL AND s.str_ORIGINE = 'AUTOMATIQUE' AND s.str_COMMENTAIRE LIKE 'Entr_e en stock du BL %';
