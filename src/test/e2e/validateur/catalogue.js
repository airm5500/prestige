/* VALIDATEUR DE PRODUCTION : catalogue des modules (demande testRM_Prestige3 du 06/12).
 *
 * Trois campagnes (ventes, fiche article, commandes et receptions), plus deux modules transverses (activite globale
 * d'une officine, delais d'affichage). Chaque module liste :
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
  M('ergonomie', 'Transverse', 'Balayage d\'ergonomie de tous les menus (Firefox, 1280x600 et 1366x768)',
    'Bouton cache par une barre de defilement, icone rognee, defilement horizontal, ecran qui ne remplit pas sa zone au premier affichage, '
      + 'erreur JavaScript : defauts du 14/12 que la campagne ne voyait pas (Chromium sans fenetre ne dessine pas les barres de defilement).',
    [t('validateur/test-balayage-ergonomie.js', 'ecran', ['ergonomie', 'non-regression'], false)]),
  M('delais', 'Transverse', 'Delais d\'affichage (connexion, deconnexion, menus, recherches courte et longue)',
    'Attente trop longue au comptoir : connexion, ouverture d\'un menu, recherche sur une longue periode.',
    [t('validateur/test-delais-affichage.js', 'ecran', ['delai'], false),
      t('connexion/test-deconnexion-requetes-bloquees-0112.js', 'ecran', ['delai'], false),
      /* frappe a la caisse : delai touche -> affichage dans « Produit », « Quantite » et une vente de 12 lignes tapee
         d'un trait (regression du 02/12, e30748294, trouvee par bisection) */
      Object.assign(t('gels-vente/test-frappe-affichage-1212.js', 'ecran', ['delai', 'non-regression'], false), { mesure: true })]),
];

/* CAMPAGNE RAPIDE (retours du 14/12) : environ 45 min, pour une livraison urgente ; la campagne complete (environ
 * 3 h 30) reste le mode par defaut, jouee la nuit. Elle joue :
 *   - tous les tests unitaires Java du catalogue (un seul appel Maven, 2 a 4 min d'apres les campagnes du 06 au 13/12) ;
 *   - les tests d'ecran ci-dessous, choisis sur l'historique (docs/validateur/<date>/resultats.json et constats.json des
 *     campagnes du 06 au 14/12, journaux D:/projet/p3/validateur-fusion-1112-*.log) : ceux qui ont deja attrape un vrai
 *     defaut, puis ceux qui couvrent seuls un risque d'argent, de stock ou de caisse. Duree = mediane des campagnes ;
 *   - le balayage d'ergonomie.
 * Ne sont PAS joues en mode rapide : parcours des ecrans par la recette (26 min, couverte par le balayage), activite
 * multi-postes (8 min), delais d'affichage, fiche article lot 9 (9 min), GS1, kits, commandes, saisie de fiche.
 * Le tableau de bord affiche le mode en tete : une campagne rapide n'est jamais une campagne complete. */
const RAPIDE = [
  /* ventes au comptant, montants et annulation */
  { fichier: 'ligne-comptant/test-bilan-ligne-comptant.js', s: 135, raison: 'a attrape l\'annulation qui ne rendait pas le stock (P2 +3, P3 +1) et des jeux d\'essai non retires (campagnes du 11 au 13/12)' },
  { fichier: 'audits/repro-vente-comptant.js', s: 40, raison: 'seul test de non-regression du montant encaisse d\'une vente au comptant par l\'API de l\'ecran' },
  { fichier: 'retours/test-annulation-vente-double.js', s: 9, raison: 'annulation : une vente annulee deux fois ne doit recrediter le stock qu\'une fois' },
  { fichier: 'vente/test-numerotation-ventes.js', s: 54, raison: 'numerotation des ventes ; en echec sur la fusion du 11/12' },
  /* assurance : parts des organismes */
  { fichier: 'audits/repro-vente-assurance.js', s: 59, raison: 'a attrape CA-03 (vente ordinaire apres une vente depot enregistree comme exclue, fusion du 11/12) ; parts organisme / client' },
  { fichier: 'vente/test-deuxieme-assurance.js', s: 6, raison: 'part du second organisme apres modification' },
  { fichier: 'ligne-comptant/test-rapprochement-ligne-comptant.js', s: 50, raison: 'ticket assurance rapproche de la base (parts, total)' },
  /* carnet */
  { fichier: 'audits/repro-carnet.js', s: 13, raison: 'solde du carnet et retour carnet' },
  { fichier: 'carnet-depot/test-facturation-carnet-depot.js', s: 18, raison: 'facturation du carnet egale aux ventes' },
  /* caisse et ticket Z */
  { fichier: 'caisse/test-ticketz.js', s: 14, raison: 'ticket Z rapproche de la base ; en echec deux fois (delai sur 24 jours)' },
  { fichier: 'plan0512/test-ticketz-balance-especes-0512.js', s: 44, raison: 'especes du ticket Z egales a la balance ; 3 echecs sur 16 campagnes' },
  { fichier: 'caisse/test-correction-billetage-0312.js', s: 57, raison: 'a attrape la 4e correction de billetage acceptee (fusion du 11/12)' },
  { fichier: 'audits/test-ecran-gestion-caisse.js', s: 38, raison: 'ecart de caisse a la cloture ; 2 echecs sur 16 campagnes' },
  { fichier: 'caisse/test-liste-caisse-export-1911.js', s: 100, raison: 'a attrape la grille vide sous un total juste apres une recherche plus courte (corrige le 06/12) ; 4 echecs sur 16' },
  /* stock et mouvements */
  { fichier: 'validateur/test-rudes-stock.js', s: 84, raison: 'a attrape 6 defauts corriges le 06/12 (ajustement rendant le stock negatif, quantite 0 sans message, refus de cloture jamais lu, controle sur stock memorise, « +2 » refuse)' },
  { fichier: 'validateur/test-deconditionnement-fiche.js', s: 54, raison: 'a attrape le mouvement 05 en boites au lieu de details et le deconditionnement de 0 boite accepte (06/12) ; en echec sur la fusion du 11/12' },
  { fichier: 'retours/test-ajustement-integrite.js', s: 6, raison: 'ajustement applique une seule fois' },
  { fichier: 'ui-suivi-mvt-article.js', s: 7, raison: 'suivi des mouvements d\'un article rapproche de la base' },
  { fichier: 'audits/test-ecran-retour-lots.js', s: 12, raison: 'a attrape RF-05 (retour fournisseur valide sans lot : lots inchanges, corrige par 40ebc0343) ; seul test des lots du retour fournisseur (ajout apres la contre-verification Codex du 14/12)' },
  { fichier: 'audits/test-ecran-saisie-perimes.js', s: 15, raison: 'a attrape PE-01 et PE-03 (lots qui ne perdent pas les boites retirees, stock insuffisant non signale)' },
  /* reception de BL et annulations */
  { fichier: 'audits/test-ecran-stock-entree-bl.js', s: 30, raison: 'entree en stock d\'un BL ; jeu d\'essai non remis attrape le 11/12' },
  { fichier: 'commande/test-creation-bl-0312.js', s: 24, raison: 'montants du BL cree rapproches de la base' },
  { fichier: 'achats/test-annulation-bl-ressaisie.js', s: 49, raison: 'annulation de BL : stock et lots rendus, ressaisie juste' },
  { fichier: 'retours/test-creer-bl-double-clic.js', s: 20, raison: 'double clic qui creerait deux BL' },
  /* droits a la caisse */
  { fichier: 'securite/test-cloture-vente-profil-prevente.js', s: 30, raison: 'vente close par un profil non autorise ; 3 echecs sur 15 campagnes' },
  /* sens des mouvements de toute l'activite de la campagne, en dernier */
  { fichier: 'validateur/invariants-base.js', env: { PORTEE: 'campagne' }, s: 1, raison: 'invariants de la base sur l\'activite creee par la campagne ; 2 echecs sur 14' },
  /* ergonomie */
  { fichier: 'validateur/test-balayage-ergonomie.js', s: 900, raison: 'balayage d\'ergonomie de tous les menus sous Firefox (defauts du 14/12)' },
];
const estRapide = (t) => RAPIDE.some((x) => x.fichier === t.fichier && JSON.stringify(x.env || {}) === JSON.stringify(t.env || {}));

module.exports = { MODULES, RAPIDE, estRapide };
