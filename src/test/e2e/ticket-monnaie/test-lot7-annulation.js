/* TICKET MONNAIE, LOT 7 : ANNULATION D'UNE VENTE REGLEE PAR TICKET (vrai chemin des ecrans).
 *
 * Ventes reglees par ticket a l'ecran de vente (client X, bandeau « Monnaie disponible », « Utiliser »), puis annulees
 * par l'ecran « Ventes terminees » (icone, motif, confirmation dans le motif).
 *  A. T1 300 + T2 450 + especes : l'annulation rend 300 a T1 et 450 a T2 (soldes et statut EN_COURS), un mouvement
 *     CORRECTION au credit par ticket, rattache a la vente, aucun mouvement de caisse de ticket.
 *  B. T4 990 entame de la totalite du net (ticket seul) : l'annulation lui rend le net, solde 990.
 *  Une seconde annulation (appel direct) est refusee et ne recredite rien (cle unique).
 * Rapprochement : base (UTILISATION - recredits = 0) = Z (« Ticket monnaie » net 0) = balance = recapitulatif ;
 * especes : seule la part en especes de A est contre-passee. Bandeau d'une nouvelle vente : 1 740 disponibles.
 * Lancement seul : node src/test/e2e/ticket-monnaie/test-lot7-annulation.js
 */
const { C, L, ok, q, n, auJour, heure, nettoyerCaisse, ouvrirCaisse, lire, ticketZ, val, mettreDeCote, depuis } = require('./commun');
const O = require('./utilisation-commun')('7', { T1: ['X', 300, 1], T2: ['X', 450, 2], T4: ['X', 990, 4] });
const { MARQUE, X, NUM, etatTicket, nbMvtTicketCaisse } = O;

const recredits = (venteId) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', t.numero, m.montant, m.sens, m.solde_avant, m.solde_apres, LEFT(m.cle_idempotence, 9))"
  + " ORDER BY t.numero SEPARATOR ','), '') FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE m.type = 'CORRECTION' AND m.vente_id = '" + venteId + "'");
const ref = (venteId) => q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "'");
const annulee = (venteId) => q("SELECT b_IS_CANCEL FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "'") === '1';

(async () => {
  let sess = null;
  try {
    mettreDeCote();
    O.preparer();
    /* le detail d'un ticket demande aussi le droit de consulter */
    q("INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '" + O.ROLE + "-C', '" + O.ROLE + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege WHERE str_NAME = 'P_TICKET_MONNAIE_CONSULTER'");
    ['T1', 'T2'].forEach(O.poserTicket);
    O.poser('1');
    const P = L.produitSimple(77);
    const cip = L.cip(P);
    const petit = C.produit(1, 50, " AND f.int_PRICE BETWEEN 500 AND 800 AND f.int_CIP REGEXP '^[0-9]{7}$'"
      + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID) AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1'
      + ' AND COALESCE(f.is_scheduled, 0) = 0');
    const cipPetit = L.cip(petit);
    const debut = heure(-1);
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1500, height: 900 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
    await ouvrirCaisse(p);

    /* ventes reglees par ticket, par l'ecran */
    const A = await O.nouvelleVente(p, cip);
    await O.associer(p, X);
    const bd0 = await O.bandeau(p);
    ok('Préalable : client X, bandeau « Monnaie disponible : 750 » et case « Utiliser » active', bd0 && bd0.vue && bd0.actif && /750 FCFA/.test(bd0.texte), JSON.stringify(bd0)
      + ' ' + JSON.stringify(await p.evaluate(() => ({ actif: testextjs.app.getController('VenteCtr').ticketMonnaieUtilisationActif, client: !!testextjs.app.getController('VenteCtr').client }))));
    await O.clicUtiliser(p);
    await O.taperRecu(p, A.net - 750);
    const tA = await O.terminer(p);
    O.poserTicket('T4');
    const B = await O.nouvelleVente(p, cipPetit);
    await O.associer(p, X);
    await O.clicUtiliser(p);
    await O.taperRecu(p, 0);
    const tB = await O.terminer(p);
    ok('Préalable : A réglée 750 par T1 + T2 et ' + (A.net - 750) + ' en espèces ; B réglée ' + B.net + ' par T4 seul',
      tA.corps.success === true && tB.corps.success === true && etatTicket('T1') === '0|SOLDE' && etatTicket('T2') === '0|SOLDE' && etatTicket('T4') === (990 - B.net) + '|EN_COURS',
      [etatTicket('T1'), etatTicket('T2'), etatTicket('T4'), JSON.stringify(tA.corps).slice(0, 120)].join(' ; '));

    /* A : annulation par l'ecran « Ventes terminees » */
    const caisseAvant = nbMvtTicketCaisse();
    const httpA = await L.annulerVente(p, ref(A.id));
    ok('A. Annulation par l\'écran : vente annulée', httpA === 200 && annulee(A.id), String(httpA));
    ok('A. T1 et T2 recrédités : 300 et 450, de nouveau EN_COURS', etatTicket('T1') === '300|EN_COURS' && etatTicket('T2') === '450|EN_COURS', etatTicket('T1') + ' ; ' + etatTicket('T2'));
    ok('A. Bilan : un mouvement CORRECTION au crédit par ticket (0 → 300, 0 → 450), rattaché à la vente, aucun mouvement de caisse de ticket',
      recredits(A.id) === NUM + 'T1/300/1/0/300/RECREDIT-,' + NUM + 'T2/450/1/0/450/RECREDIT-' && nbMvtTicketCaisse() === caisseAvant, recredits(A.id));
    const deuxGet = await lire(p, '../api/v1/vente/annulation/' + A.id);
    ok('A. Seconde annulation refusée, rien de recrédité deux fois', !(deuxGet.success === true) && recredits(A.id).split(',').length === 2 && etatTicket('T1') === '300|EN_COURS',
      JSON.stringify(deuxGet).slice(0, 200));

    /* B : ticket seul */
    const httpB = await L.annulerVente(p, ref(B.id));
    ok('B. Annulation : T4 recrédité de ' + B.net + ', solde 990', httpB === 200 && annulee(B.id) && etatTicket('T4') === '990|EN_COURS'
      && recredits(B.id) === NUM + 'T4/' + B.net + '/1/' + (990 - B.net) + '/990/RECREDIT-', etatTicket('T4') + ' ; ' + recredits(B.id));

    /* rapprochement : la part ticket s'annule partout, les especes de A seules sont contre-passees */
    const base = n(q("SELECT SUM(CASE WHEN type = 'UTILISATION' THEN montant WHEN type = 'CORRECTION' THEN -sens * montant ELSE 0 END) FROM ticket_monnaie_mouvement"
      + " WHERE ticket_id LIKE '" + MARQUE + "%' AND vente_id IS NOT NULL"));
    const z = await ticketZ(p, 'ALL', debut, heure(2));
    const bal = await lire(p, '../api/v1/balance/balancesalecash?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const rr = await lire(p, '../api/v1/stats-recette-caisse/data?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const rec = (rr.data || []).reduce((t, l) => t + n(l.montantTicketMonnaieUtilise), 0);
    ok('Rapprochement : part ticket nette 0 en base = Z = balance = récapitulatif', base === 0 && val(z.modes, /^Ticket monnaie/i) === 0
      && n((bal.metaData || {}).montantTicketMonnaieUtilise) === 0 && rec === 0, JSON.stringify({ base, z: z.modes, bal: (bal.metaData || {}).montantTicketMonnaieUtilise, rec }));
    ok('Rapprochement : espèces nettes 0 au Z et à la balance (la part ticket n\'est jamais rendue en espèces)', val(z.modes, /^Esp.*vno/i) === 0 && n((bal.metaData || {}).montantEsp) === 0,
      JSON.stringify({ z: z.modes, esp: (bal.metaData || {}).montantEsp }));

    /* l'ecran de vente revoit la monnaie rendue */
    await O.nouvelleVente(p, cip);
    await O.associer(p, X);
    const bd = await O.bandeau(p);
    ok('Nouvelle vente, client X : « Monnaie disponible : 1 740 » (T1, T2, T4)', bd && bd.vue && /Monnaie disponible : 1[\s  .,]?740 FCFA \(3 tickets/.test(bd.texte.replace(/[\s  ]+/g, ' ')), JSON.stringify(bd));
    const detail = await lire(p, '../api/v1/tickets-monnaie/' + NUM + 'T1');
    ok('Détail du ticket T1 : création, utilisation, correction (annulation de la vente), solde 300', /CORRECTION/.test(JSON.stringify(detail)) && /UTILISATION/.test(JSON.stringify(detail))
      && /"solde":300/.test(JSON.stringify(detail)), JSON.stringify(detail).slice(0, 400));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { O.nettoyerTout(); } catch (e) { ok('Nettoyage des tickets', false, e.message); }
    C.nettoyer();
    try { O.retirerClients(); } catch (e) { ok('Nettoyage des clients', false, e.message); }
    nettoyerCaisse();
    ok('Données du test retirées, paramètre remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID LIKE '" + MARQUE + "%'") === '0' && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID = '" + O.ROLE + "'") === '0'
      && q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + O.PARAM + "'") === O.avantParam && q("SELECT COUNT(*) " + depuis('t_resume_caisse', 'dt_CREATED')) === '0', '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
