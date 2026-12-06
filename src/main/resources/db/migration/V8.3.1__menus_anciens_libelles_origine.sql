-- Retour du 06/12 : la migration V6.9.134 (libelles courts, besoins du 11/10 point 8) visait les menus nouveaux
-- (25 caracteres au plus), mais elle a aussi raccourci 42 sous-menus qui existaient avant, sans que ce soit demande
-- (ex. « Liste des articles vendus récap » devenu « Articles vendus récap »). On leur rend leur libelle d'origine.
--
-- V6.9.134 a garde le libelle d'origine dans str_VALUE (infobulle) : on le recopie dans str_DESCRIPTION (libelle
-- affiche). Seulement si le menu porte encore le libelle court pose par V6.9.134 (un menu renomme depuis n'est pas
-- touche, comparaison exacte, casse et accents compris) et si l'infobulle est plus longue que lui. str_VALUE n'est pas
-- modifie. Rejouable sans effet.
-- Exception : « Rétrocessions » reprend « Évolution des rétrocessions », son libelle avant V6.9.134 (raccourci avec
-- accord le 07/10, V6.9.91) ; l'infobulle garde le texte long.
-- Les menus nouveaux (Étiquettage Pro, Avis clients, Points fidélité, Pointer BL et avoirs, Prévisions) restent courts.

UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'abcmanager' AND BINARY str_DESCRIPTION = BINARY 'Classification ABC' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'achatannuel' AND BINARY str_DESCRIPTION = BINARY 'Achats annuels' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'achatfourManager' AND BINARY str_DESCRIPTION = BINARY 'Achats fournisseurs' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'achatgrossistemensuel' AND BINARY str_DESCRIPTION = BINARY 'Achats mensuels grossiste' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'analyseventemanager' AND BINARY str_DESCRIPTION = BINARY 'Vente / stock famille' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'articlevendurecapitulatif' AND BINARY str_DESCRIPTION = BINARY 'Articles vendus récap' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'balanceagee' AND BINARY str_DESCRIPTION = BINARY 'Balance âgée récap' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'balancesalecahsCarnet' AND BINARY str_DESCRIPTION = BINARY 'Balance carnet' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'categorieayantdroitmanager' AND BINARY str_DESCRIPTION = BINARY 'Catégories ayants droit' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'cazonegeomanager' AND BINARY str_DESCRIPTION = BINARY 'CA emplacement / famille' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'clientdesactive' AND BINARY str_DESCRIPTION = BINARY 'Clients désactivés' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'comparaisonChiffreAffaireManager' AND BINARY str_DESCRIPTION = BINARY 'Comparaison CA familles' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'compteExploitation' AND BINARY str_DESCRIPTION = BINARY 'Compte d''exploitation' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'detailentreesortie' AND BINARY str_DESCRIPTION = BINARY 'Entrées / sorties détail' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'evaluationoffreprixmanager' AND BINARY str_DESCRIPTION = BINARY 'Offres de prix' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'factureenattenteedition' AND BINARY str_DESCRIPTION = BINARY 'Dossiers à facturer' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'facturesubrogatoireother' AND BINARY str_DESCRIPTION = BINARY 'Bons par organisme' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'modelfacturedynamique' AND BINARY str_DESCRIPTION = BINARY 'Modèles de facture' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'monitoringarticlecomplet' AND BINARY str_DESCRIPTION = BINARY 'Suivi article complet' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'ouverturecaisseempmanager' AND BINARY str_DESCRIPTION = BINARY 'Fonds de caisse' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'peremptionquery' AND BINARY str_DESCRIPTION = BINARY 'Recherche périmés' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'recapOrganisme' AND BINARY str_DESCRIPTION = BINARY 'Récap par organisme' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'recaptableaupharma' AND BINARY str_DESCRIPTION = BINARY 'Tableau pharmacien' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = 'Évolution des rétrocessions' WHERE str_COMPOSANT = 'RetrocessionsManager' AND BINARY str_DESCRIPTION = BINARY 'Rétrocessions';
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'RuptureStockManager' AND BINARY str_DESCRIPTION = BINARY 'Ruptures de stock' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'saisieperime' AND BINARY str_DESCRIPTION = BINARY 'Saisie des périmés' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statisgammeproduits' AND BINARY str_DESCRIPTION = BINARY 'Stats produits / gamme' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statislaboratoireproduits' AND BINARY str_DESCRIPTION = BINARY 'Stats produits / labo' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statistiquefamillearticlemanager' AND BINARY str_DESCRIPTION = BINARY 'Stats famille article' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statistiqueProvider' AND BINARY str_DESCRIPTION = BINARY 'CA par grossiste' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statistiqueRayons' AND BINARY str_DESCRIPTION = BINARY 'CA par emplacement' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statistiqueuniteventemanager' AND BINARY str_DESCRIPTION = BINARY 'Unités vendues' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statproductsell' AND BINARY str_DESCRIPTION = BINARY 'Ventes par produit' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'suppressionsvente' AND BINARY str_DESCRIPTION = BINARY 'Retraits et abandons' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'tierspayantdesactive' AND BINARY str_DESCRIPTION = BINARY 'Tiers payants désactivés' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'vendeurcaissiermanager' AND BINARY str_DESCRIPTION = BINARY 'Vendeurs et caissiers' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'venteavoirclientkmanager' AND BINARY str_DESCRIPTION = BINARY 'Ventes mensuelles client' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'ventemanagerbis' AND BINARY str_DESCRIPTION = BINARY 'Ventes sans n° de bon' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'venteproduitannules' AND BINARY str_DESCRIPTION = BINARY 'Annulés en inventaire' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'ventesocieteManager' AND BINARY str_DESCRIPTION = BINARY 'Ventes mensuelles société' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'ventesrateesmanager' AND BINARY str_DESCRIPTION = BINARY 'Ventes ratées' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'visualisercaissemanager' AND BINARY str_DESCRIPTION = BINARY 'Visualiser la caisse' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
