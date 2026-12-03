/* TICKET MONNAIE, LOT 6 (suite) : PART TICKET DANS LA BALANCE PARAPHARMACIE (vrai chemin de l'ecran de vente).
 *
 * Constat : la balance parapharmacie range tout le montant para d'une vente dans le mode de la vente (especes), meme
 * la part reglee par ticket monnaie : les especes y sont gonflees de la part ticket, qui n'entre jamais en caisse.
 * Regle : la part ticket d'une vente qui tombe sur la parapharmacie est la part hors chiffre d'affaires de la ligne
 * « Ticket monnaie » (vente_reglement.amount_non_ca, la meme repartition que la balance des ventes), bornee au montant
 * para ; le reste va au mode de la vente.
 * Produits d'essai : deux produits passes hors chiffre d'affaires (bool_ACCOUNT = 0) le temps du test, remis ensuite.
 * Cas joues, un ticket du client X par vente :
 *  E1. produit para seul, ticket 300 + especes : para « Ticket monnaie » +300, especes + (net - 300).
 *  E2. produit para + produit du chiffre d'affaires, ticket 450 + especes : la part ticket se partage entre les deux
 *      balances (para + ventes = 450), sans part negative.
 *  E3. produit para seul, reglee par le ticket seul (ticket plus grand que le net) : para « Ticket monnaie » + net, especes 0.
 * Rapprochement : par vente, balance para + balance des ventes = ticket utilise (base) et especes recues ; en fin : Z
 * (« Ticket monnaie ») = base = para + ventes ; ecran de la balance para (champ du resume, colonne de la grille) = API.
 * Ergonomie : champ du resume visible a 1 280 x 600, aucune fenetre surgissante.
 * Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot6c-balance-para.js
 */
const { C, L, ok, q, n, auJour, heure, nettoyerCaisse, ouvrirCaisse, ajouter, lire, ticketZ, val, mettreDeCote, depuis } = require('./commun');
const O = require('./utilisation-commun')('6C', { T1: ['X', 300, 1], T2: ['X', 450, 2], T3: ['X', 9900, 3] });
const { MARQUE, X, NUM, etatTicket } = O;

const PARA = () => '../api/v2/caisse/balanceparas?dtStart=' + auJour() + '&dtEnd=' + auJour();
const VENTES = () => '../api/v1/balance/balancesalecash?dtStart=' + auJour() + '&dtEnd=' + auJour();
const CHAMPS = ['montantTicketMonnaieUtilise', 'montantEsp', 'montantNet'];
async function releve(p) {
  const pa = (await lire(p, PARA())).metaData || {}, ve = (await lire(p, VENTES())).metaData || {};
  const r = {};
  CHAMPS.forEach((k) => { r['para.' + k] = n(pa[k]); r['ventes.' + k] = n(ve[k]); });
  return r;
}
const ecart = (a, b) => { const r = {}; Object.keys(b).forEach((k) => { r[k] = b[k] - a[k]; }); return r; };
const horsCa = [];
function passerHorsCa(P) {
  horsCa.push([P.id, q("SELECT IFNULL(bool_ACCOUNT, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '" + P.id + "'")]);
  q("UPDATE t_famille SET bool_ACCOUNT = 0 WHERE lg_FAMILLE_ID = '" + P.id + "'");
}
const remettreCa = () => horsCa.forEach(([id, v]) => q("UPDATE t_famille SET bool_ACCOUNT = " + v + " WHERE lg_FAMILLE_ID = '" + id + "'"));
const utilise = (venteId) => n(q("SELECT IFNULL(SUM(montant), 0) FROM ticket_monnaie_mouvement WHERE type = 'UTILISATION' AND vente_id = '" + venteId + "'"));
const netCourant = (p) => p.evaluate((c) => eval(c).current.intPRICE, O.VCTR);

(async () => {
  let sess = null;
  try {
    mettreDeCote();
    O.preparer();
    O.poser('1');
    const P1 = L.produitSimple(78), P2 = L.produitSimple(79), P3 = L.produitSimple(80);
    passerHorsCa(P1);
    passerHorsCa(P3);
    const debut = heure(-1);
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1500, height: 900 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
    await ouvrirCaisse(p);
    const depart = await releve(p);

    /* une vente par l'ecran : produits, client X, « Utiliser », especes, « TERMINER LA VENTE » */
    async function vendre(nom, ticket, produits) {
      O.poserTicket(ticket);
      const v = await O.nouvelleVente(p, L.cip(produits[0]));
      for (const P of produits.slice(1)) { await ajouter(p, L.cip(P)); }
      v.net = await netCourant(p);
      await O.associer(p, X);
      await O.clicUtiliser(p);
      const t = O.T[ticket][1];
      v.ticket = Math.min(t, v.net);
      v.especes = v.net - v.ticket;
      await O.taperRecu(p, v.especes);
      const avant = await releve(p);
      v.fin = await O.terminer(p);
      v.ecart = ecart(avant, await releve(p));
      ok(nom + '. Vente close : ticket ' + v.ticket + ' (base), espèces ' + v.especes, v.fin.corps.success === true && utilise(v.id) === v.ticket
        && etatTicket(ticket) === (t - v.ticket) + '|' + (t - v.ticket === 0 ? 'SOLDE' : 'EN_COURS'), JSON.stringify(v.fin.corps).slice(0, 300) + ' ' + etatTicket(ticket));
      ok(nom + '. Rapprochement : balance para + balance des ventes = ticket utilisé ' + v.ticket + ' et espèces ' + v.especes,
        v.ecart['para.montantTicketMonnaieUtilise'] + v.ecart['ventes.montantTicketMonnaieUtilise'] === v.ticket
        && v.ecart['para.montantEsp'] + v.ecart['ventes.montantEsp'] === v.especes, JSON.stringify(v.ecart));
      return v;
    }

    const E1 = await vendre('E1', 'T1', [P1]);
    ok('E1. Produit para seul : balance para « Ticket monnaie » +300, espèces +' + (E1.net - 300) + ', net +' + E1.net,
      E1.ecart['para.montantTicketMonnaieUtilise'] === 300 && E1.ecart['para.montantEsp'] === E1.net - 300 && E1.ecart['para.montantNet'] === E1.net, JSON.stringify(E1.ecart));

    const E2 = await vendre('E2', 'T2', [P1, P2]);
    const paraE2 = E2.ecart['para.montantNet'];
    ok('E2. Produit para + produit du CA : part ticket para entre 0 et 450, espèces para = net para (' + paraE2 + ') - part ticket para',
      E2.ecart['para.montantTicketMonnaieUtilise'] >= 0 && E2.ecart['para.montantTicketMonnaieUtilise'] <= 450 && E2.ecart['ventes.montantTicketMonnaieUtilise'] >= 0
      && E2.ecart['para.montantEsp'] === paraE2 - E2.ecart['para.montantTicketMonnaieUtilise'] && paraE2 > 0 && paraE2 < E2.net, JSON.stringify(E2.ecart));

    const E3 = await vendre('E3', 'T3', [P3]);
    ok('E3. Produit para réglé par le ticket seul : balance para « Ticket monnaie » +' + E3.net + ', espèces 0', E3.especes === 0
      && E3.ecart['para.montantTicketMonnaieUtilise'] === E3.net && E3.ecart['para.montantEsp'] === 0 && E3.ecart['para.montantNet'] === E3.net, JSON.stringify(E3.ecart));

    /* rapprochement de fin : Z = base = para + ventes ; ecran de la balance para = API */
    const fin = ecart(depart, await releve(p));
    const base = utilise(E1.id) + utilise(E2.id) + utilise(E3.id);
    const z = await ticketZ(p, 'ALL', debut, heure(2));
    ok('Rapprochement : Z « Ticket monnaie » = base ' + base + ' = balance para + balance des ventes', val(z.modes, /^Ticket monnaie/i) === base
      && fin['para.montantTicketMonnaieUtilise'] + fin['ventes.montantTicketMonnaieUtilise'] === base, JSON.stringify({ z: z.modes, fin }));
    const api = (await lire(p, PARA())).metaData || {};
    await p.setViewportSize({ width: 1280, height: 600 });
    await L.ouvrirEcran(p, 'balancepara');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('balancepara #balanceGrid')[0];
      return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(800);
    const ecran = await p.evaluate(() => { const g = Ext.ComponentQuery.query('balancepara #balanceGrid')[0];
      const f = Ext.ComponentQuery.query('balancepara #montantTicketMonnaieUtilise')[0], e = Ext.ComponentQuery.query('balancepara #montantEsp')[0];
      return { grille: g ? g.getStore().getRange().reduce((a, r) => a + (r.get('montantTicketMonnaieUtilise') || 0), 0) : null,
        colonne: Ext.ComponentQuery.query('balancepara gridcolumn').some((x) => x.dataIndex === 'montantTicketMonnaieUtilise' && !x.hidden),
        champ: f ? { vue: f.isVisible(true), valeur: f.getValue(), dansEcran: (() => { const b = f.getEl().dom.getBoundingClientRect();
          return b.height > 0 && b.left >= 0 && b.top >= 0 && b.right <= window.innerWidth && b.bottom <= window.innerHeight; })() } : null,
        especes: e ? e.getValue() : null }; });
    ok('Écran de la balance parapharmacie : champ et colonne « Ticket monnaie » = ' + n(api.montantTicketMonnaieUtilise) + ', espèces = ' + n(api.montantEsp),
      n(api.montantTicketMonnaieUtilise) > 0 && ecran.champ && ecran.champ.vue && n(ecran.champ.valeur) === n(api.montantTicketMonnaieUtilise) && ecran.colonne
      && ecran.grille === n(api.montantTicketMonnaieUtilise) && n(ecran.especes) === n(api.montantEsp), JSON.stringify({ ecran, api: api.montantTicketMonnaieUtilise }));
    ok('Ergonomie 1 280 × 600 : champ « Ticket monnaie » du résumé entièrement visible', ecran.champ && ecran.champ.dansEcran, JSON.stringify(ecran.champ));
    ok('Aucune fenêtre surgissante', (await O.fenetres(p)).length === 0, JSON.stringify(await O.fenetres(p)));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { remettreCa(); } catch (e) { ok('Produits remis dans le chiffre d\'affaires', false, e.message); }
    try { O.nettoyerTout(); } catch (e) { ok('Nettoyage des tickets', false, e.message); }
    C.nettoyer();
    try { O.retirerClients(); } catch (e) { ok('Nettoyage des clients', false, e.message); }
    nettoyerCaisse();
    ok('Données du test retirées, paramètre et produits remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID LIKE '" + MARQUE + "%'") === '0' && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID = '" + O.ROLE + "'") === '0'
      && q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + O.PARAM + "'") === O.avantParam
      && horsCa.every(([id, v]) => q("SELECT IFNULL(bool_ACCOUNT, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'") === v)
      && q("SELECT COUNT(*) " + depuis('t_resume_caisse', 'dt_CREATED')) === '0', '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
