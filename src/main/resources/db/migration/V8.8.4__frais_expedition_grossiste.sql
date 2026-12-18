-- Plan du 17/12, point 7 : frais d'expedition du grossiste.
-- Sur la fiche grossiste, « Ajout frais d'expedition » (0 = non, defaut) et le code de la ligne de frais dans le
-- fichier de facture (9905512 par defaut, celui d'UBIPHARM). Case cochee : a l'import, la ligne de ce code n'est ni un
-- produit ni une ligne a reconcilier ; son montant (quantite x prix) est garde sur la commande, puis sur le bon de
-- livraison, et compte dans son montant HT (le HT de la facture du grossiste comprend deja ces frais). Le prix
-- d'achat des produits ne change pas (reponse Q7).
ALTER TABLE `t_grossiste` ADD COLUMN IF NOT EXISTS `bool_FRAIS_EXPEDITION` TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE `t_grossiste` ADD COLUMN IF NOT EXISTS `str_CODE_FRAIS_EXPEDITION` VARCHAR(20) NOT NULL DEFAULT '9905512';
-- montant des frais lus dans le fichier importe (NULL : aucune ligne de frais)
ALTER TABLE `t_order` ADD COLUMN IF NOT EXISTS `int_FRAIS_EXPEDITION_IMPORT` INT NULL;
-- frais d'expedition compris dans int_MHT du bon
ALTER TABLE `t_bon_livraison` ADD COLUMN IF NOT EXISTS `int_FRAIS_EXPEDITION` INT NOT NULL DEFAULT 0;
