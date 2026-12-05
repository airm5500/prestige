/* TICKET MONNAIE, LOT 2 : LES LECTEURS DE LA CAISSE LISENT LES MOUVEMENTS DU TICKET, UNE FOIS, A PART.
 *
 * Mouvements du ticket (lot 1, types 11 et 12), ecrits comme le service de caisse les ecrit : un vrai mouvement est
 * enregistre par l'ecran « Mouvements de caisse » (entree ou sortie en especes), puis son type passe a 11 (monnaie
 * conservee) ou 12 (remboursement) dans t_mvt_caisse et mvttransaction ; tout le reste (montant signe, reglement,
 * transaction, caisse, date) est celui de l'ecran.
 * Jeu d'essai : fond FOND ; une vente au comptant (le client tend un billet rond) ; monnaie conservee 1 350 (11) ;
 * remboursements 500 et 350 (12) ; une entree ordinaire 700 (5) et une sortie ordinaire 300 (4).
 * Rapprochement (montants differents, chaque lecteur compare ligne a ligne) :
 *  - Ticket Z « ALL » : lignes « Monnaie conservée (ticket) » 1 350 et « Ticket monnaie remboursé » -850, a part des
 *    entrees et sorties ordinaires (700 et fond - 300) ; total espece = net + 700 + fond - 300 + 1 350 - 850 ;
 *  - Ticket Z ventes seules : la monnaie conservee (encaissee a la vente) y figure et entre dans le total espece ; pas
 *    les remboursements ;
 *  - balance : montantTicketMonnaieConserve 1 350, montantTicketMonnaieRembourse -850 (metaData) et ventilation
 *    caisse.ticketMonnaieConserve / ticketMonnaieRembourse (nombre, montant) ; entrees et sorties ordinaires inchangees ;
 *  - recapitulatif recette : memes deux montants, solde qui les compte une fois ;
 *  - mouvements de caisse (journal) : les trois mouvements de ticket y figurent, especes = fond + 700 - 300 + 1 350 - 850 ;
 *  - cloture de caisse (billetage) et gestion de caisse : especes attendues = net + 700 - 300 + 1 350 - 850 (fond
 *    exclu), comptees une seule fois ; base = ecran ;
 *  - ecran : la carte du Ticket Z affiche la rubrique (balance et recapitulatif : controle d ecran au lot 6).
 * Coherence : especes attendues = ventes especes + entrees - sorties + conservee - remboursee, sur chaque lecteur.
 * Bilan : sans mouvement de ticket, le test du lot 0 reste identique (lance a part).
 * Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot2-lecteurs.js
 */
const { C, L, ok, q, FOND, U, n, auJour, heure, depuis, nettoyerCaisse, ouvrirCaisse, cloturerCaisse, ajouter, terminer,
  mouvementCaisse, lire, ticketZ, cle, val, mettreDeCote } = require('./commun');

const CONSERVEE = 1350;
const REMBOURSEMENTS = [500, 350];
const ENTREE = 700;
const SORTIE = 300;
const MARQUE_MVT = 'ZZE2E-TM2-' + String(Date.now()).slice(-6);
const REMBOURSE = REMBOURSEMENTS.reduce((s, x) => s + x, 0);

/* mouvement de ticket : enregistre par l'ecran, puis son type passe a 11 ou 12 (t_mvt_caisse et mvttransaction) */
async function mouvementTicket(p, type, montant, suffixe) {
  const commentaire = MARQUE_MVT + '-' + suffixe;
  await mouvementCaisse(p, type === '11' ? 'entree' : 'sortie', montant, commentaire);
  const id = q("SELECT lg_MVT_CAISSE_ID FROM t_mvt_caisse WHERE str_COMMENTAIRE = '" + commentaire + "'");
  if (!id) { throw new Error('Mouvement introuvable : ' + commentaire); }
  q("UPDATE t_mvt_caisse SET lg_TYPE_MVT_CAISSE_ID = '" + type + "' WHERE lg_MVT_CAISSE_ID = '" + id + "';"
    + " UPDATE mvttransaction SET typeMvtCaisseId = '" + type + "' WHERE pkey = '" + id + "'");
  return id;
}
/* texte visible d'un ecran ExtJS */
const texteEcran = (p, requete) => p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0];
  return c ? c.getEl().dom.innerText : ''; }, requete);

(async () => {
  let sess = null;
  try {
    mettreDeCote();
    const P = L.produitSimple(74);
    const cip = L.cip(P);
    const debut = heure(-1);
    sess = await C.connecter();
    const p = sess.p;
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });

    await ouvrirCaisse(p);
    await L.nouvelleVente(p);
    await ajouter(p, cip);
    const id = await L.venteCourante(p);
    L.noterVente(id);
    const v = await terminer(p, (net) => Math.ceil((net + 1) / 5000) * 5000);
    ok('Vente au comptant clôturée par l\'écran', v.http === 200, JSON.stringify(v));
    const net = v.net;

    await mouvementTicket(p, '11', CONSERVEE, 'C');
    await mouvementTicket(p, '12', REMBOURSEMENTS[0], 'R1');
    await mouvementTicket(p, '12', REMBOURSEMENTS[1], 'R2');
    await mouvementCaisse(p, 'entree', ENTREE, MARQUE_MVT + '-E');
    await mouvementCaisse(p, 'sortie', SORTIE, MARQUE_MVT + '-S');
    const enBase = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', m.lg_TYPE_MVT_CAISSE_ID, CAST(m.int_AMOUNT AS SIGNED), t.typeMvtCaisseId, CAST(t.montant AS SIGNED))"
      + " ORDER BY m.lg_TYPE_MVT_CAISSE_ID, m.int_AMOUNT), '') FROM t_mvt_caisse m JOIN mvttransaction t ON t.pkey = m.lg_MVT_CAISSE_ID WHERE m.str_COMMENTAIRE LIKE '" + MARQUE_MVT + "%'");
    ok('Base : mouvements de ticket 11 (+1 350) et 12 (-500, -350), ordinaires 4 (-300) et 5 (+700), transaction de même type et montant',
      enBase === '11/1350/11/1350,12/-500/12/-500,12/-350/12/-350,4/-300/4/-300,5/700/5/700', enBase);

    const especesAttendues = net + ENTREE - SORTIE + CONSERVEE - REMBOURSE;
    const fin = heure(2);

    /* ---- Ticket Z ---- */
    const zAll = await ticketZ(p, 'ALL', debut, fin);
    const zVente = await ticketZ(p, 'VENTE', debut, fin);
    ok('Ticket Z « ALL » : monnaie conservée ' + CONSERVEE + ' et remboursée -' + REMBOURSE + ' à part ; entrée ' + ENTREE + ' et « Espèce Sortie » (fond - ' + SORTIE + ') inchangées',
      val(zAll.modes, /^Esp[eè]ce\((vno|COMPT)/i) === net && val(zAll.modes, /^Esp[eè]ce Entr/i) === ENTREE && val(zAll.modes, /^Esp[eè]ce Sortie/i) === FOND - SORTIE
      && val(zAll.modes, /^Monnaie conserv/i) === CONSERVEE && val(zAll.modes, /^Ticket monnaie rembours/i) === -REMBOURSE, JSON.stringify(zAll));
    ok('Ticket Z « ALL » : total espèce = net + entrée + fond - sortie + conservée - remboursée (' + (net + ENTREE + FOND - SORTIE + CONSERVEE - REMBOURSE) + '), une seule fois',
      val(zAll.totaux, /^(POINT CAISSI|Total esp[eè]ce$)/i) === net + ENTREE + FOND - SORTIE + CONSERVEE - REMBOURSE
      && val(zAll.general, /^TOTAL ESP/i) === net + ENTREE + FOND - SORTIE + CONSERVEE - REMBOURSE, JSON.stringify([zAll.totaux, zAll.general]));
    ok('Ticket Z ventes seules : monnaie conservée ' + CONSERVEE + ' (encaissée à la vente) comptée dans le total espèce, pas les remboursements ni les entrées et sorties',
      val(zVente.modes, /^Esp[eè]ce\((vno|COMPT)/i) === net && val(zVente.modes, /^Monnaie conserv/i) === CONSERVEE && cle(zVente.modes, /rembours|Entr|Sortie/i) === undefined
      && val(zVente.totaux, /^(POINT CAISSI|Total esp[eè]ce$)/i) === net + CONSERVEE, JSON.stringify(zVente));

    /* ---- balance ---- */
    const bal = await lire(p, '../api/v1/balance/balancesalecash?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const md = bal.metaData || {};
    const cv = (bal.ventilation || {}).caisse || {};
    ok('Balance : conservée ' + CONSERVEE + ', remboursée -' + REMBOURSE + ' ; entrée ' + ENTREE + ', sortie -' + SORTIE + ', fond, CA et espèces des ventes inchangés',
      n(md.montantTicketMonnaieConserve) === CONSERVEE && n(md.montantTicketMonnaieRembourse) === -REMBOURSE && n(md.montantEntre) === ENTREE
      && n(md.montantSortie) === -SORTIE && n(md.fondCaisse) === FOND && n(md.montantTTC) === net && n(md.montantEsp) === net,
      JSON.stringify({ c: md.montantTicketMonnaieConserve, r: md.montantTicketMonnaieRembourse, e: md.montantEntre, s: md.montantSortie, f: md.fondCaisse, ttc: md.montantTTC, esp: md.montantEsp }));
    ok('Balance, ventilation : ticketMonnaieConserve 1 mouvement ' + CONSERVEE + ', ticketMonnaieRembourse 2 mouvements -' + REMBOURSE + ' ; entrées et sorties ordinaires seules',
      n(cv.ticketMonnaieConserve && cv.ticketMonnaieConserve.montant) === CONSERVEE && n(cv.ticketMonnaieConserve && cv.ticketMonnaieConserve.nombre) === 1
      && n(cv.ticketMonnaieRembourse && cv.ticketMonnaieRembourse.montant) === -REMBOURSE && n(cv.ticketMonnaieRembourse && cv.ticketMonnaieRembourse.nombre) === 2
      && n(cv.entrees && cv.entrees.montant) === ENTREE && n(cv.sorties && cv.sorties.montant) === -SORTIE, JSON.stringify(cv));

    /* ---- recapitulatif recette ---- */
    const rr = await lire(p, '../api/v1/stats-recette-caisse/data?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const lg = ((rr.data || [])[0]) || {};
    ok('Récapitulatif recette : conservée ' + CONSERVEE + ', remboursée -' + REMBOURSE + ', entrées et sorties ordinaires seules, solde = ancien solde + conservée - remboursée',
      n(lg.montantTicketMonnaieConserve) === CONSERVEE && n(lg.montantTicketMonnaieRembourse) === -REMBOURSE && n(lg.montantEntre) === ENTREE
      && n(lg.montantSortie) === -SORTIE && n(lg.montantEspece) === net && n(lg.montantSolde) === net + ENTREE + SORTIE + CONSERVEE - REMBOURSE,
      JSON.stringify(lg));

    /* ---- journal des mouvements de caisse ---- */
    const mv = await lire(p, '../api/v1/caisse/mvtcaisses?start=0&limit=50&user=' + U + '&dtStart=' + auJour() + '&dtEnd=' + auJour());
    const mvEsp = (mv.metaData || []).find((x) => /esp/i.test(String(x.modeReglement))) || {};
    ok('Mouvements de caisse : 6 mouvements (fond, entrée, sortie, conservée, 2 remboursements), espèces = fond + 700 - 300 + 1 350 - 850',
      (mv.data || []).length === 6 && n(mvEsp.amount) === FOND + ENTREE - SORTIE + CONSERVEE - REMBOURSE, JSON.stringify({ metaData: mv.metaData, lignes: (mv.data || []).map((x) => [x.typeMvt || x.typeMouvement, x.montant]) }));

    /* ---- ecrans : la rubrique est affichee ---- */
    await L.vues.ouvrirMenu(p, 'GESTION COURANTE', 'Ticket Z');
    await p.waitForSelector('.ticketz-carte, .ticketz-vide', { timeout: 60000 });
    await p.waitForTimeout(800);
    const ecranZ = await p.evaluate(() => Array.from(document.querySelectorAll('.ticketz-carte')).map((c) => c.innerText).join('\n'));
    ok('Écran Ticket Z : la carte affiche « Monnaie conservée (ticket) » et « Ticket monnaie remboursé »', /Monnaie conserv/i.test(ecranZ) && /Ticket monnaie rembours/i.test(ecranZ), ecranZ.slice(0, 400));

    /* ---- cloture et gestion de caisse : especes attendues comptees une fois ---- */
    ok('Clôture de caisse par l\'écran', await cloturerCaisse(p, [Math.floor(especesAttendues / 10000), Math.floor((especesAttendues % 10000) / 5000), 0]), '');
    const rc = await lire(p, '../api/v1/caisse/resumecaisse?dtStart=' + auJour() + '&dtEnd=' + auJour() + '&userId=' + U + '&start=0&limit=20');
    const res = (rc.data || []).find((x) => n(x.intSOLDEMATIN) === FOND) || {};
    const soir = q("SELECT IFNULL(GROUP_CONCAT(CAST(int_SOLDE_SOIR AS SIGNED)), '') " + depuis('t_resume_caisse', 'dt_CREATED'));
    ok('Gestion de caisse = base : espèces attendues = net + entrée - sortie + conservée - remboursée (' + especesAttendues + '), fond exclu, une seule fois',
      n(res.intSOLDESOIR) === especesAttendues && n(soir) === especesAttendues, JSON.stringify({ soir: res.intSOLDESOIR, base: soir, lignes: res.ligneResumeCaisses, reglements: res.ligneReglements }));
    ok('Cohérence : chaque lecteur donne la même variation d\'espèces due au ticket (+' + CONSERVEE + ' -' + REMBOURSE + ')',
      val(zAll.totaux, /^(POINT CAISSI|Total esp[eè]ce$)/i) - (net + ENTREE + FOND - SORTIE) === CONSERVEE - REMBOURSE
      && n(md.montantTicketMonnaieConserve) + n(md.montantTicketMonnaieRembourse) === CONSERVEE - REMBOURSE
      && n(lg.montantTicketMonnaieConserve) + n(lg.montantTicketMonnaieRembourse) === CONSERVEE - REMBOURSE
      && n(res.intSOLDESOIR) - (net + ENTREE - SORTIE) === CONSERVEE - REMBOURSE, '');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    nettoyerCaisse();
    ok('Données du test retirées', q("SELECT COUNT(*) FROM t_mvt_caisse WHERE str_COMMENTAIRE LIKE '" + MARQUE_MVT + "%'") === '0'
      && q("SELECT COUNT(*) " + depuis('t_resume_caisse', 'dt_CREATED')) === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
