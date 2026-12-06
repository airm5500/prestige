/* MENUS ANCIENS (retour du 06/12) : la migration V6.9.134 (libelles courts du 12/10) avait aussi raccourci 42
 * sous-menus qui existaient avant, sans que ce soit demande (la regle des 25 caracteres vaut pour les menus nouveaux).
 * V8.3.1 leur rend leur libelle d'origine. « court » : libelle pose par V6.9.134 ; « ancien » : libelle d'origine
 * (garde en infobulle par V6.9.134, identique au libelle d'une base que V6.9.134 n'a pas touchee). Exception :
 * RetrocessionsManager, deja raccourci avec accord le 07/10 (V6.9.91, « Évolution des rétrocessions ») ; son infobulle
 * (« infobulle ») garde le texte long.
 * Partage par test-libelles-menus.js (garde des 25 caracteres, hors ces menus) et test-libelles-menus-anciens.js.
 */
module.exports = {
  abcmanager: { court: "Classification ABC", ancien: "Classification ABC des produits" },
  achatannuel: { court: "Achats annuels", ancien: "STATISTIQUE ANNUEL DES ACHATS" },
  achatfourManager: { court: "Achats fournisseurs", ancien: "Achats Mensuels Fournisseurs" },
  achatgrossistemensuel: { court: "Achats mensuels grossiste", ancien: "Achats mensuels par grossiste" },
  analyseventemanager: { court: "Vente / stock famille", ancien: "Analyse Vente /Stock Famille" },
  articlevendurecapitulatif: { court: "Articles vendus récap", ancien: "Liste des articles vendus récap" },
  balanceagee: { court: "Balance âgée récap", ancien: "Balance agée récapitulatif" },
  balancesalecahsCarnet: { court: "Balance carnet", ancien: "Balance Vente/Caisse carnet" },
  categorieayantdroitmanager: { court: "Catégories ayants droit", ancien: "Gerer Categorie Ayant Droit" },
  cazonegeomanager: { court: "CA emplacement / famille", ancien: "Analyse du CA par emplacement et famille" },
  clientdesactive: { court: "Clients désactivés", ancien: "Liste des clients désactivés" },
  comparaisonChiffreAffaireManager: { court: "Comparaison CA familles", ancien: "Comparaison chiffre d'affaire des familles" },
  compteExploitation: { court: "Compte d'exploitation", ancien: "PRESENTATION COMPTE D'EXPLOITATION" },
  detailentreesortie: { court: "Entrées / sorties détail", ancien: "Point détaillé entrée/ sortie" },
  evaluationoffreprixmanager: { court: "Offres de prix", ancien: "Evaluation des Offres de Prix" },
  factureenattenteedition: { court: "Dossiers à facturer", ancien: "Liste des dossiers en attente de facturation" },
  facturesubrogatoireother: { court: "Bons par organisme", ancien: "Liste des Bons par Organisme" },
  modelfacturedynamique: { court: "Modèles de facture", ancien: "Createur de modeles de facture" },
  monitoringarticlecomplet: { court: "Suivi article complet", ancien: "Suivi mouvement article complet" },
  ouverturecaisseempmanager: { court: "Fonds de caisse", ancien: "Attribution fonds de caisse" },
  peremptionquery: { court: "Recherche périmés", ancien: "Recherche produits perimes" },
  recapOrganisme: { court: "Récap par organisme", ancien: "Le récapitulatif par compte organisme" },
  recaptableaupharma: { court: "Tableau pharmacien", ancien: "récapitulation Tableau Pharmacien" },
  RetrocessionsManager: { court: "Rétrocessions", ancien: "Évolution des rétrocessions", infobulle: "Évolution mensuelle du solde des rétrocessions" },
  RuptureStockManager: { court: "Ruptures de stock", ancien: "Statistiques rupture stock" },
  saisieperime: { court: "Saisie des périmés", ancien: "Saisie de produits périmés" },
  statisgammeproduits: { court: "Stats produits / gamme", ancien: "Statistiques produits par gamme" },
  statislaboratoireproduits: { court: "Stats produits / labo", ancien: "Statistiques produits par laboratoire" },
  statistiquefamillearticlemanager: { court: "Stats famille article", ancien: "Statistiques famille article" },
  statistiqueProvider: { court: "CA par grossiste", ancien: "Chiffre d'affaires par grossiste" },
  statistiqueRayons: { court: "CA par emplacement", ancien: "Chiffre d'affaires par emplacement" },
  statistiqueuniteventemanager: { court: "Unités vendues", ancien: "Statistiques sur les unités vendues" },
  statproductsell: { court: "Ventes par produit", ancien: "Statistique des ventes produit" },
  suppressionsvente: { court: "Retraits et abandons", ancien: "Produits rétirés et ventes abandonnées" },
  tierspayantdesactive: { court: "Tiers payants désactivés", ancien: "Liste des tiers payants désactivés" },
  vendeurcaissiermanager: { court: "Vendeurs et caissiers", ancien: "Liste des Vendeurs et Caissiers" },
  venteavoirclientkmanager: { court: "Ventes mensuelles client", ancien: "Evolution mensuelle ventes Client" },
  ventemanagerbis: { court: "Ventes sans n° de bon", ancien: "Liste des ventes sans numero de bon" },
  venteproduitannules: { court: "Annulés en inventaire", ancien: "LISTE DES PRODUITS ANNULES EN INVENTAIRE" },
  ventesocieteManager: { court: "Ventes mensuelles société", ancien: "Evolution mensuelle ventes Société" },
  ventesrateesmanager: { court: "Ventes ratées", ancien: "Registre des produits ratés" },
  visualisercaissemanager: { court: "Visualiser la caisse", ancien: "Visualisation de la caisse" },
};
