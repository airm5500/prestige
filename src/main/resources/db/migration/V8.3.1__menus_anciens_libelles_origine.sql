-- Retour du 06/12 : la migration V6.9.134 (libelles courts, besoins du 11/10 point 8) visait les menus nouveaux
-- (25 caracteres au plus), mais elle a aussi raccourci 42 sous-menus qui existaient avant, sans que ce soit demande
-- (ex. « Liste des articles vendus récap » devenu « Articles vendus récap »). On leur rend leur libelle d'origine.
--
-- V6.9.134 a garde le libelle d'origine dans str_VALUE (infobulle) : on le recopie dans str_DESCRIPTION (libelle
-- affiche). Seulement si le menu porte encore le libelle court pose par V6.9.134 (un menu renomme depuis n'est pas
-- touche) et si l'infobulle est plus longue que lui. str_VALUE n'est pas modifie. Rejouable sans effet.
-- Les menus nouveaux (Étiquettage Pro, Avis clients, Points fidélité, Pointer BL et avoirs, Prévisions) restent courts.

UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'abcmanager' AND str_DESCRIPTION = 'Classification ABC' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'achatannuel' AND str_DESCRIPTION = 'Achats annuels' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'achatfourManager' AND str_DESCRIPTION = 'Achats fournisseurs' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'achatgrossistemensuel' AND str_DESCRIPTION = 'Achats mensuels grossiste' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'analyseventemanager' AND str_DESCRIPTION = 'Vente / stock famille' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'articlevendurecapitulatif' AND str_DESCRIPTION = 'Articles vendus récap' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'balanceagee' AND str_DESCRIPTION = 'Balance âgée récap' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'balancesalecahsCarnet' AND str_DESCRIPTION = 'Balance carnet' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'categorieayantdroitmanager' AND str_DESCRIPTION = 'Catégories ayants droit' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'cazonegeomanager' AND str_DESCRIPTION = 'CA emplacement / famille' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'clientdesactive' AND str_DESCRIPTION = 'Clients désactivés' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'comparaisonChiffreAffaireManager' AND str_DESCRIPTION = 'Comparaison CA familles' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'compteExploitation' AND str_DESCRIPTION = 'Compte d''exploitation' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'detailentreesortie' AND str_DESCRIPTION = 'Entrées / sorties détail' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'evaluationoffreprixmanager' AND str_DESCRIPTION = 'Offres de prix' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'factureenattenteedition' AND str_DESCRIPTION = 'Dossiers à facturer' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'facturesubrogatoireother' AND str_DESCRIPTION = 'Bons par organisme' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'modelfacturedynamique' AND str_DESCRIPTION = 'Modèles de facture' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'monitoringarticlecomplet' AND str_DESCRIPTION = 'Suivi article complet' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'ouverturecaisseempmanager' AND str_DESCRIPTION = 'Fonds de caisse' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'peremptionquery' AND str_DESCRIPTION = 'Recherche périmés' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'recapOrganisme' AND str_DESCRIPTION = 'Récap par organisme' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'recaptableaupharma' AND str_DESCRIPTION = 'Tableau pharmacien' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'RetrocessionsManager' AND str_DESCRIPTION = 'Rétrocessions' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'RuptureStockManager' AND str_DESCRIPTION = 'Ruptures de stock' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'saisieperime' AND str_DESCRIPTION = 'Saisie des périmés' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statisgammeproduits' AND str_DESCRIPTION = 'Stats produits / gamme' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statislaboratoireproduits' AND str_DESCRIPTION = 'Stats produits / labo' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statistiquefamillearticlemanager' AND str_DESCRIPTION = 'Stats famille article' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statistiqueProvider' AND str_DESCRIPTION = 'CA par grossiste' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statistiqueRayons' AND str_DESCRIPTION = 'CA par emplacement' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statistiqueuniteventemanager' AND str_DESCRIPTION = 'Unités vendues' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'statproductsell' AND str_DESCRIPTION = 'Ventes par produit' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'suppressionsvente' AND str_DESCRIPTION = 'Retraits et abandons' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'tierspayantdesactive' AND str_DESCRIPTION = 'Tiers payants désactivés' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'vendeurcaissiermanager' AND str_DESCRIPTION = 'Vendeurs et caissiers' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'venteavoirclientkmanager' AND str_DESCRIPTION = 'Ventes mensuelles client' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'ventemanagerbis' AND str_DESCRIPTION = 'Ventes sans n° de bon' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'venteproduitannules' AND str_DESCRIPTION = 'Annulés en inventaire' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'ventesocieteManager' AND str_DESCRIPTION = 'Ventes mensuelles société' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'ventesrateesmanager' AND str_DESCRIPTION = 'Ventes ratées' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
UPDATE t_sous_menu SET str_DESCRIPTION = str_VALUE WHERE str_COMPOSANT = 'visualisercaissemanager' AND str_DESCRIPTION = 'Visualiser la caisse' AND CHAR_LENGTH(IFNULL(str_VALUE, '')) > CHAR_LENGTH(str_DESCRIPTION);
