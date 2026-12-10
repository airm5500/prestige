/* VALIDATEUR DE PRODUCTION : catalogue des modules (demande testRM_Prestige3 du 06/12).
 *
 * Trois campagnes (ventes, fiche article, commandes et receptions), plus des modules transverses (activite globale
 * d'une officine, installation du domaine Payara, charge a 15 postes, delais d'affichage). Chaque module liste :
 *   - e2e : tests node, joues UN PAR UN par lancer-validateur.js. nature :
 *       ecran = clics de l'utilisateur dans le vrai ecran ;
 *       api   = parcours de l'ecran par son API (session du navigateur), non-regression d'un defaut connu ;
 *       base  = lecture de la base seule (invariants) ;
 *       unite = code de l'ecran sans serveur ;
 *     familles : rapprochement, coherence, bilan, rude, ergonomie, non-regression, delai ;
 *   - java : classes JUnit (tests unitaires et de coherence a graine fixe), jouees en un seul appel Maven ;
 *   - risques : ce que le module protege, pour le tableau de bord.
 * Couleur d'un module (tableau de bord) :
 *   rouge  = au moins un test en echec qui porte sur l'argent, le stock ou les droits (critique: true), ou un invariant
 *            de la base viole par l'activite de la campagne ;
 *   orange = un echec non critique, un test interrompu (pas de bilan), ou un module dont aucun test d'ecran n'a tourne ;
 *   vert   = tout passe.
 */
const M = (id, campagne, titre, risques, e2e, java) => ({ id, campagne, titre, risques, e2e, java: java || [] });
const t = (fichier, nature, familles, critique, env) => ({ fichier, nature, familles, critique: critique !== false, env: env || {} });

const MODULES = [
  /* ---------------- CAMPAGNE 1 : VENTES ---------------- */
  M('vente-comptant', 'Ventes', 'Vente au comptant',
    'Montant encaisse faux, stock sorti deux fois, vente close modifiable, annulation qui recredite deux fois.',
    [t('ligne-comptant/test-bilan-ligne-comptant.js', 'ecran', ['bilan', 'rapprochement']),
      t('audits/repro-vente-comptant.js', 'api', ['non-regression', 'rude']),
      t('retours/test-annulation-vente-double.js', 'api', ['rude', 'bilan']),
      t('vente/test-creation-vente-coherence-1911.js', 'unite', ['coherence']),
      t('vente/test-numerotation-ventes.js', 'api', ['non-regression'], false)],
    ['CreditLigneCoherenceTest', 'LigneComptantCoherenceTest', 'LigneComptantProtectionCoherenceTest', 'ClotureVenteIdempotenceTest',
      'AnnulationSansSortieStockTest', 'ControleVenteModifiableTest', 'RetraitLigneVenteTest', 'TicketVenteModifieeCoherenceTest']),
  M('vente-assurance', 'Ventes', 'Vente assurance (tiers payant)',
    'Part organisme / part client fausse, ticket different de la base, plafond ignore, second organisme mal modifie.',
    [t('ligne-comptant/test-rapprochement-ligne-comptant.js', 'ecran', ['rapprochement']),
      t('ligne-comptant/test-non-regression-cloture.js', 'ecran', ['non-regression', 'bilan']),
      t('audits/repro-vente-assurance.js', 'api', ['non-regression', 'rude']),
      t('vente/test-deuxieme-assurance.js', 'api', ['non-regression']),
      t('retours/test-vente-assurance-enchainement.js', 'ecran', ['ergonomie'], false)],
    ['BaseParTiersPayantCoherenceTest', 'PartsParModeCoherenceTest', 'TicketCombineCreditCoherenceTest']),
  M('vente-carnet', 'Ventes', 'Vente carnet (depot) et retours carnet',
    'Solde du carnet faux, retour carnet qui ne rend pas le stock, facturation du carnet differente des ventes.',
    [t('audits/repro-carnet.js', 'api', ['non-regression', 'bilan']),
      t('ligne-comptant/test-promotion-et-carnet.js', 'ecran', ['non-regression']),
      t('carnet-depot/test-facturation-carnet-depot.js', 'ecran', ['rapprochement'])],
    ['ReglementCarnetDepotControleTest']),
  M('caisse', 'Ventes', 'Caisse, billettage, ticket Z',
    'Ecart de caisse faux, billettage mal corrige, ticket Z different de la base, paiement mixte compte en especes.',
    [t('caisse/test-caisse-ouverture-cloture-1511.js', 'ecran', ['ergonomie', 'bilan']),
      t('caisse/test-correction-billetage-0312.js', 'ecran', ['bilan', 'rapprochement']),
      t('audits/test-ecran-gestion-caisse.js', 'ecran', ['rude', 'bilan']),
      t('caisse/test-mvt-caisse.js', 'ecran', ['non-regression']),
      t('caisse/test-paiement-mixte-1911.js', 'ecran', ['rapprochement']),
      t('caisse/test-ticketz.js', 'ecran', ['rapprochement', 'delai']),
      t('plan0512/test-ticketz-balance-especes-0512.js', 'ecran', ['rapprochement']),
      t('caisse/test-liste-caisse-export-1911.js', 'ecran', ['rapprochement'], false)],
    ['BilletageCoherenceTest', 'CorrectionBilletageCoherenceTest', 'TicketZCalculsCoherenceTest', 'SoldeCaisseRecetteTest', 'BalanceTotalEspecesCoherenceTest']),
  M('remise', 'Ventes', 'Remise a la caisse et promotions',
    'Remise appliquee deux fois, remise en assurance, mouvement de caisse sans la remise.',
    [t('audits/repro-remise-caisse.js', 'api', ['non-regression', 'bilan']),
      t('audits/test-ecran-promotion-vente.js', 'ecran', ['non-regression'])],
    ['RemiseAppliqueeCoherenceTest', 'PromotionLigneCoherenceTest']),
  M('kits', 'Ventes', 'Ventes de kits',
    'Composants du kit mal sortis du stock, annulation qui ne rend pas le kit entier, etat des ventes par kit faux.',
    [t('kit/test-kits-menu-0512.js', 'ecran', ['ergonomie']),
      t('kit/test-vente-kit-0512.js', 'ecran', ['bilan', 'rude']),
      t('kit/test-annulation-kit-0512.js', 'ecran', ['bilan']),
      t('kit/test-etat-ventes-kit-0512.js', 'ecran', ['rapprochement'])],
    ['KitReglesCoherenceTest']),
  M('gs1', 'Ventes', 'Lecture GS1 et controle des peremptions a la vente',
    'Lot ou date de peremption mal lus, boite perimee vendue, etiquette scannee sans separateur mal interpretee.',
    [t('retours/test-gs1-controle-lot.js', 'ecran', ['non-regression']),
      t('retours/test-gs1-bascule.js', 'ecran', ['non-regression']),
      t('retours/test-gs1-peremption-lot-seul.js', 'ecran', ['non-regression']),
      t('retours/test-gs1-separateur-perdu.js', 'ecran', ['rude'])],
    ['Gs1Test', 'Gs1ChampsInconnusTest', 'LectureGs1ControleLotTest']),
  M('deconditionnement', 'Ventes', 'Deconditionnement (a la vente et depuis la fiche article)',
    'Boites ouvertes en trop, stock detail faux, historique des mouvements gonfle.',
    /* ui-caisse-deconditionnement.js n'est pas autonome (stocks a poser par l'appelant, LOGIN / PASSWORD / CIP a
       fournir, stocks non remis) : hors du validateur ; la vente avec deconditionnement est jouee par la nouvelle
       officine et par test-historique-deconditionnement.js */
    [t('vente/test-historique-deconditionnement.js', 'api', ['bilan', 'rapprochement']),
      t('validateur/test-deconditionnement-fiche.js', 'ecran', ['bilan', 'rude'])],
    ['DeconditionnementCalculTest', 'DeconditionnementCoherenceTest']),
  M('operateurs', 'Ventes', 'Ventes avec operateurs et statistiques par operateur',
    'Vente attribuee au mauvais vendeur ou caissier, statistiques par operateur differentes de la base.',
    [t('journal/test-vente-vendeur-saisi.js', 'ecran', ['non-regression']),
      t('validateur/test-vente-operateurs.js', 'ecran', ['rapprochement', 'bilan'])],
    ['IndicateursEquipeCoherenceTest', 'VitesseCaissieresCoherenceTest', 'MotifVenteParCaissierCoherenceTest']),
  M('failles-ventes', 'Ventes', 'Failles et usages malicieux a la caisse',
    'Double encaissement, stock negatif, vente close par un profil non autorise, saisie absurde acceptee.',
    [t('validateur/test-rudes-vente.js', 'ecran', ['rude', 'bilan']),
      t('securite/test-faille-droits.js', 'api', ['rude']),
      t('securite/test-cloture-vente-profil-prevente.js', 'api', ['rude']),
      t('securite/test-vente-depot-cloture.js', 'api', ['rude']),
      t('vente/test-prevente-interrompue-0112.js', 'ecran', ['rude'], false)]),

  /* ---------------- CAMPAGNE 2 : FICHE ARTICLE ---------------- */
  M('fiche-consultation', 'Fiche article', 'Consultation de la fiche article',
    'Fiche qui ne s\'ouvre pas, stock affiche faux, historique absent ou faux.',
    [t('ui-fiche-article-refonte.js', 'ecran', ['ergonomie', 'non-regression']),
      t('retours/test-fiche-article-0911.js', 'ecran', ['ergonomie']),
      t('stock/test-fiche-article-lot9-2211.js', 'ecran', ['ergonomie']),
      t('stock/test-historique-fiche-0212.js', 'ecran', ['rapprochement'])],
    ['FicheProduitCoherenceTest', 'HistoriqueFicheCoherenceTest']),
  M('fiche-stock', 'Fiche article', 'Stock de la fiche apres chaque type de mouvement (nouvelle officine simulee)',
    'Stock final different de stock initial + entrees - sorties, mouvement dans le mauvais sens. Nouvelle officine : articles neufs a stock 0,'
      + ' livraisons par l\'ecran, jours d\'activite tires au hasard (graine fixe), grand livre attendu compare a la base, aux mouvements, a la fiche et a la caisse.',
    [t('ui-suivi-mvt-article.js', 'ecran', ['rapprochement']),
      t('validateur/test-nouvelle-officine.js', 'ecran', ['bilan', 'rapprochement', 'coherence'])],
    ['ArticleMvtSqlTest', 'EspaceProduitStockTest', 'EvolutionStockMoisTest', 'DepotStockSqlTest']),
  M('fiche-kits', 'Fiche article', 'Suivi du stock des kits',
    'Stock disponible d\'un kit faux, kit vendu sans stock de composant.',
    [t('validateur/test-stock-kit.js', 'ecran', ['bilan', 'rapprochement'])],
    ['KitReglesCoherenceTest']),
  M('fiche-peremptions', 'Fiche article', 'Suivi des peremptions et des lots',
    'Quantite restante d\'un lot fausse, lot perime non signale.',
    [t('audits/test-fiche-article-qte-restante-lot.js', 'ecran', ['rapprochement']),
      t('points-28-10/test-perimes-quantites.js', 'ecran', ['rapprochement'])],
    ['PeremptionProcheCoherenceTest', 'PeremptionProduitsCoherenceTest', 'PeremptionSaisieCoherenceTest', 'TraceLotCoherenceTest']),
  M('fiche-saisie', 'Fiche article', 'Saisie et modification de la fiche article',
    'Doublon d\'article cree, modification sans trace, creation rapide incomplete.',
    [t('retours/test-article-semblable-0212.js', 'ecran', ['rude']),
      t('stock/test-traces-fiche-2311.js', 'ecran', ['bilan']),
      t('stock/test-traces-lot-2311.js', 'ecran', ['bilan']),
      t('commande/test-creation-rapide-0312.js', 'ecran', ['ergonomie'])],
    ['ModificationFicheCoherenceTest', 'ArticleSemblableCoherenceTest']),

  /* ---------------- CAMPAGNE 3 : COMMANDES ET RECEPTIONS ---------------- */
  M('commandes', 'Commandes', 'Commandes a envoyer',
    'Commande incomplete, quantite perdue, detail qui ne s\'affiche plus.',
    [t('retours/test-commandes-onglets.js', 'ecran', ['ergonomie'], false),
      t('retours/test-commande-en-cours-0825.js', 'ecran', ['non-regression']),
      t('retours/test-lot-b-commandes.js', 'ecran', ['non-regression']),
      t('retours/test-commande-boite-par-scan-2211.js', 'ecran', ['non-regression'])],
    ['FormatCommandeCoherenceTest', 'LotsCommandeCoherenceTest', 'SeuilReapproCoherenceTest']),
  M('reception', 'Commandes', 'Reception (bon de livraison) et entree en stock',
    'Stock entre deux fois, lots cumules, montant TTC du BL faux, double clic qui cree deux BL.',
    [t('achats/test-entree-stock-bilan-1311.js', 'ecran', ['bilan']),
      t('audits/test-ecran-stock-entree-bl.js', 'ecran', ['bilan', 'non-regression']),
      t('commande/test-creation-bl-0312.js', 'ecran', ['rapprochement']),
      t('commande/test-coherence-ttc-bl-0312.js', 'unite', ['coherence']),
      t('achats/test-annulation-bl-ressaisie.js', 'ecran', ['bilan', 'rapprochement']),
      t('retours/test-creer-bl-double-clic.js', 'ecran', ['rude'])],
    ['ReceptionBlCoherenceTest', 'ReceptionBoiteCoherenceTest', 'ReceptionEcartCoherenceTest', 'PmpReceptionTest', 'EntreeStockEnLotCoherenceTest',
      'MontantsBlCoherenceTest', 'PrixLigneBlCoherenceTest', 'ModificationBlCoherenceTest']),
  M('ajustements', 'Commandes', 'Ajustements de stock',
    'Ajustement applique deux fois, sortie hors des lots, stock negatif.',
    [t('audits/test-ecran-ajustement-lots.js', 'ecran', ['bilan']),
      t('retours/test-ajustement-integrite.js', 'api', ['rude', 'bilan'])],
    ['EcartsInventaireCoherenceTest']),
  M('retours-fournisseurs', 'Commandes', 'Retours fournisseurs',
    'Retour rattache au mauvais BL, stock negatif, retour qui ne sort pas des lots.',
    [t('audits/test-ecran-retour-fournisseur.js', 'ecran', ['non-regression']),
      t('audits/test-ecran-retour-lots.js', 'ecran', ['bilan']),
      t('retours/test-retour-fournisseur-stock.js', 'api', ['rude'])],
    ['TableauRetourFournisseurTest', 'RetourFournisseurAttenteTest']),
  M('perimes', 'Commandes', 'Saisie des perimes',
    'Perime saisi au-dela du stock, cloture en erreur, analyse differente de la saisie.',
    [t('audits/test-ecran-saisie-perimes.js', 'ecran', ['rude', 'bilan']),
      t('audits/test-perimes-terminer-1511.js', 'ecran', ['non-regression']),
      t('audits/test-saisie-perimes-api-2211.js', 'ecran', ['non-regression']),
      t('retours/test-perimes-analyse.js', 'ecran', ['rapprochement'], false)],
    ['SaisiePerimesRechercheCoherenceTest', 'SaisiePerimeEchecMessageCoherenceTest']),
  M('failles-stock', 'Commandes', 'Failles et usages malicieux sur le stock',
    'Quantite negative ou absurde acceptee, retour ou perime plus grand que le stock, double validation.',
    [t('validateur/test-rudes-stock.js', 'ecran', ['rude', 'bilan'])]),

  /* ---------------- TRANSVERSES ---------------- */
  M('sens-mouvements', 'Transverse', 'Sens des mouvements de stock (donnees neuves, tous les sens)',
    'Un destockage qui incremente, un stockage qui decremente, une chaine de mouvements rompue.',
    /* demande du 06/12 : l'historique de la base n'est plus juge (PORTEE=historique reste jouable a la main) ; les sens
       sont confirmes sur des mouvements neufs, ecrits par l'ecran ou l'API de l'ecran sur les articles des tests et
       relus avant leur retrait (validateur/sens-neuf.js) : 01, 02, 03, 07, 08, 09, 11 (nouvelle officine), 05 et 06
       (deconditionnement), 12 (vente en depot) */
    [t('validateur/test-chaine.js', 'unite', ['coherence']),
      t('validateur/test-sens-neuf.js', 'unite', ['coherence']),
      t('validateur/invariants-base.js', 'base', ['coherence', 'bilan'], true, { PORTEE: 'campagne' }),
      t('validateur/test-nouvelle-officine.js', 'ecran', ['coherence', 'bilan'], true, { SENS: '1' }),
      t('validateur/test-deconditionnement-fiche.js', 'ecran', ['coherence', 'bilan'], true, { SENS: '1' }),
      t('securite/test-vente-depot-cloture.js', 'ecran', ['coherence', 'bilan'], true, { SENS: '1' })]),
  M('activite', 'Transverse', 'Activite globale d\'une officine (plusieurs postes en meme temps)',
    'Erreur serveur ou blocage quand plusieurs caisses vendent les memes articles, ventes perdues.',
    [t('validateur/test-activite-officine.js', 'ecran', ['rude', 'delai'], true, { PALIERS: '1,4', DUREE_PALIER: '240' })]),
  M('parcours', 'Transverse', 'Parcours de tous les ecrans du menu, erreurs JavaScript',
    'Ecran qui ne s\'ouvre pas ou se dessine vide, erreur JavaScript, erreur serveur 500.',
    [t('recette/recette-ecrans.js', 'ecran', ['ergonomie', 'non-regression', 'delai'], false),
      t('smoke-ecrans.js', 'ecran', ['non-regression'], false)]),
  /* constats de production des 07 et 08/12 (Moaye : 5 fils ; Capitale : bases perdues, pool sans delais) : le validateur
     jouait un utilisateur a la fois sur un domaine deja regle et ne pouvait pas les voir */
  M('installation', 'Transverse', 'Installation du domaine Payara (fils HTTP, pool JDBC, memoire, Java, migrations)',
    'Domaine reste a 5 fils (Moaye 07/12), pool sans verification ni delais (caisse figee sur une coupure, Capitale), memoire d\'origine,'
      + ' Java 11 sur un magasin PKCS12 (deploiement en echec), reglage pose mais domaine non redemarre, migration Flyway manquante.',
    [t('validateur/test-installation-regles.js', 'unite', ['coherence']),
      t('validateur/test-installation.js', 'base', ['non-regression']),
      t('validateur/test-installation.js', 'base', ['non-regression'], false, { NIVEAU: 'conseils' })]),
  M('charge-postes', 'Transverse', 'Essai de charge a 15 postes en meme temps (ventes, recherches, etats lourds)',
    'Ventes et recherches trop lentes quand 15 postes travaillent et qu\'un etat lourd tourne (fils HTTP trop peu nombreux),'
      + ' erreurs du pool de connexions, interblocages MariaDB, erreurs serveur sous charge. Joue seulement sur domain2 ou une copie _perf.',
    [t('validateur/test-charge-regles.js', 'unite', ['coherence']),
      t('validateur/test-charge-postes.js', 'ecran', ['delai', 'rude'])]),
  /* demande du 10/12 : un poste reste quelques minutes sans activite, la recherche qui suit est lente */
  M('reveil-poste', 'Transverse', 'Lenteur au reveil d\'un poste (recherche apres 2, 3 et 10 minutes sans activite)',
    'Premiere recherche lente apres une pause au comptoir : connexion rouverte par le poste, pool de la base rouvert, session expiree.',
    [t('validateur/test-lenteur-reveil.js', 'ecran', ['delai', 'ergonomie'], false)]),
  M('delais', 'Transverse', 'Delais d\'affichage (connexion, deconnexion, menus, recherches courte et longue)',
    'Attente trop longue au comptoir : connexion, ouverture d\'un menu, recherche sur une longue periode.',
    [t('validateur/test-delais-affichage.js', 'ecran', ['delai'], false),
      t('connexion/test-deconnexion-requetes-bloquees-0112.js', 'ecran', ['delai'], false)]),
];

module.exports = { MODULES };
