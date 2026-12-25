/* TICKET RNE (FNE B2C, demande du 22/12/2026) : rapprochement, hors ligne puis relance, annulation avec avoir,
 * parametre a 0. Vrai chemin de l'ecran : menu Ventes, articles tapes par leur CIP, quantite tapee dans la grille,
 * montant recu tape, « TERMINER LA VENTE » ; « Ventes terminees » pour l'annulation ; menu « Suivi des tickets RNE »
 * pour la relance (ligne cliquee, bouton « Relancer la certification »).
 *
 * Jamais d'envoi a la FNE : la plateforme est simulee par la propriete systeme prestige.rne.simulation du domaine
 * (ok : certification ; horsligne : FNE injoignable), posee et retiree par asadmin (RNE_ASADMIN_PORT).
 *
 * Lancement (domaine d'essai, base copie) :
 *   BASE=http://localhost:11090/prestige DB_TEST=clementine E2E_BASE_LIBRE=1 RNE_ASADMIN_PORT=11048 node src/test/e2e/rne/test-rne-ticket.js
 */
const { execFileSync } = require('child_process');
const L = require('../ligne-comptant/commun');
const K = require('../kit/vente-kit');
const { ok, q, exec, A, vues } = L;

const PORT = process.env.RNE_ASADMIN_PORT || '11048';
const ASADMIN = process.env.ASADMIN || 'D:/payara5/payara5/bin/asadmin.bat';
function simulation(mode) {
  const env = Object.assign({}, process.env, { AS_JAVA: process.env.AS_JAVA || 'C:/Program Files/Eclipse Adoptium/jdk-17.0.20.101-hotspot' });
  const args = mode ? ['--port', PORT, 'create-system-properties', 'prestige.rne.simulation=' + mode]
    : ['--port', PORT, 'delete-system-property', 'prestige.rne.simulation'];
  try { execFileSync('cmd', ['/c', ASADMIN].concat(args), { env, encoding: 'utf8', stdio: 'pipe' }); } catch (e) { if (mode) { throw e; } }
}
const rne = (id) => {
  const r = q("SELECT CONCAT_WS('|', statut, montant, IFNULL(reference,''), IFNULL(qr_url,''), IFNULL(fne_invoice_id,''), essais, IFNULL(avoir_reference,''), IFNULL(moyen_paiement,''), IFNULL(message,''))"
    + " FROM t_rne_vente WHERE vente_id = '" + id + "'");
  if (!r) { return null; }
  const c = r.split('|');
  return { statut: c[0], montant: Number(c[1]), reference: c[2], qr: c[3], fneId: c[4], essais: Number(c[5]), avoir: c[6], moyen: c[7], message: c[8] };
};
const recu = (p, id) => p.evaluate(async (v) => (await fetch('../api/v1/rne/' + v + '/recu')).json(), id);
const apercuVno = (p, id) => p.evaluate(async (v) => (await fetch('../api/v1/vente/ticket/vno/' + v + '/apercu')).json(), id);
const chiffres = (t) => Number(String(t || '').replace(/[^\d]/g, '')) || 0;

/* vente comptant par l'ecran : articles tapes, quantites tapees dans la grille, cloture */
async function vendre(p, produits, quantites) {
  await L.nouvelleVente(p);
  for (const P of produits) { await L.taperArticle(p, L.cip(P)); }
  const g = await K.grille(p);
  for (let i = 0; i < produits.length; i++) {
    const l = K.ligneDe(g, produits[i]);
    if (quantites[i] > 1) { await K.taperQd(p, l.id, quantites[i]); }
  }
  const id = await L.venteCourante(p);
  L.noterVente(id);
  const fin = await K.terminerComptant(p);
  return { id, fin };
}

(async () => {
  const P = [L.produitSimple(3), L.produitSimple(4), L.produitSimple(5)];
  A.ouvrirCaisse();
  A.parametre('KEY_RNE_TICKET', '1');
  simulation('ok');
  const sess = await L.connecterEtOuvrirVente();
  const { p } = sess;
  const ventesRne = [];
  try {
    /* ---- 1. certifiee : rapprochement ecran / reponse / base / recu / ticket ---- */
    const v1 = await vendre(p, P, [3, 1, 2]);
    ventesRne.push(v1.id);
    const b1 = rne(v1.id);
    const mvt = q("SELECT montantNet FROM mvttransaction WHERE pkey = '" + v1.id + "'");
    const netAttendu = Number(mvt) % 5 === 0 ? Number(mvt) : Number(mvt) + (5 - Number(mvt) % 5);
    ok('Clôture : la réponse annonce la vente certifiée RNE', v1.fin.rne && v1.fin.rne.statut === 'CERTIFIE', JSON.stringify(v1.fin.rne));
    ok('Base : t_rne_vente CERTIFIE, un essai, référence, QR et identifiant FNE', b1 && b1.statut === 'CERTIFIE' && b1.essais === 1 && b1.reference && b1.qr && b1.fneId, JSON.stringify(b1));
    ok('Rapprochement montant : net à payer de l\'écran = réponse = base = net du mouvement arrondi',
      b1 && v1.fin.net === b1.montant && v1.fin.rne.montant === b1.montant && b1.montant === netAttendu, JSON.stringify({ ecran: v1.fin.net, rep: v1.fin.rne.montant, base: b1 && b1.montant, mvt }));
    ok('Rapprochement QR et référence : réponse = base', b1 && v1.fin.rne.qr === b1.qr && v1.fin.rne.reference === b1.reference);
    const r1 = await recu(p, v1.id);
    const ligneMontant = (r1.lignes || []).find((x) => /^MONTANT :/.test(x)) || '';
    ok('Reçu RNE = base : numéro, montant, QR, ticket de caisse, mode de paiement espèces',
      r1.certifie === true && r1.qr === b1.qr && r1.reference === b1.reference && chiffres(ligneMontant) === b1.montant
      && r1.lignes.some((x) => x === 'RECU No : ' + b1.reference) && r1.lignes.some((x) => /^MODE DE PAIEMENT : ESPECES$/.test(x))
      && r1.lignes.some((x) => x === 'TICKET DE CAISSE : ' + q("SELECT str_REF_TICKET FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v1.id + "'")),
    JSON.stringify(r1));
    const t1 = await apercuVno(p, v1.id);
    const docs = Array.isArray(t1) ? t1 : (t1.documents || t1.tickets || t1.data || [t1]);
    const netTicket = docs.map((d) => (d && d.blocs ? L.lireTicket(d).net : null)).find((n) => n !== null);
    ok('Ticket de caisse : son « Net à payer » = montant du reçu RNE', chiffres(netTicket) === b1.montant, 'ticket ' + netTicket + ' rne ' + b1.montant);
    ok('Moyen de paiement en base : cash', b1.moyen === 'cash', b1.moyen);

    /* ---- 2. hors ligne : recu provisoire, sans QR ; relance depuis l'ecran de suivi ---- */
    simulation('horsligne');
    const v2 = await vendre(p, [P[1], P[2]], [2, 1]);
    ventesRne.push(v2.id);
    const b2 = rne(v2.id);
    ok('Hors ligne : la vente est enregistrée et marquée NON_CERTIFIE, avec le motif', v2.fin.success !== false && b2 && b2.statut === 'NON_CERTIFIE' && /injoignable/.test(b2.message) && !b2.qr && !b2.reference, JSON.stringify(b2));
    const r2 = await recu(p, v2.id);
    ok('Hors ligne : reçu « TICKET NON CERTIFIÉ », mention d\'attente, sans QR ni numéro',
      r2.certifie === false && r2.qr === '' && /SANS VALEUR FISCALE/.test(r2.lignes[0]) && r2.lignes[1] === 'TICKET NON CERTIFIÉ' /* certification simulee : jamais presentee comme reelle */ && r2.lignes.some((x) => /En attente de certification/.test(x)) && !r2.lignes.some((x) => /RECU No/.test(x)), JSON.stringify(r2));
    simulation('ok');
    await L.ouvrirEcran(p, 'suivirne');
    await L.visible(p, 'suivirne #rneGrille');
    await p.waitForFunction((v) => { const s = Ext.ComponentQuery.query('suivirne #rneGrille')[0].getStore(); return !s.isLoading() && s.findExact('venteId', v) >= 0; }, v2.id, { timeout: 30000 });
    const nonCertifieeListee = await p.evaluate(([v, v1id]) => { const s = Ext.ComponentQuery.query('suivirne #rneGrille')[0].getStore(); return s.findExact('venteId', v) >= 0 && s.findExact('venteId', v1id) < 0; }, [v2.id, v1.id]);
    ok('Écran de suivi « À traiter » : la vente non certifiée y est, la certifiée non', nonCertifieeListee);
    const rangee = await p.evaluate((v) => { const g = Ext.ComponentQuery.query('suivirne #rneGrille')[0]; const n = g.getView().getNode(g.getStore().findExact('venteId', v)); n.id = n.id || 'rne-ligne'; return n.id; }, v2.id);
    await p.click('#' + rangee + ' td');
    await p.waitForTimeout(500);
    const rep = p.waitForResponse((x) => /\/api\/v1\/rne\/.*\/relancer/.test(x.url()), { timeout: 60000 });
    await vues.cliquer(p, 'suivirne #rneRelancer');
    const rr = await (await rep).json();
    await p.waitForTimeout(1500);
    const b2b = rne(v2.id);
    ok('Relance : vente certifiée, deux essais, montant inchangé', rr.success === true && b2b.statut === 'CERTIFIE' && b2b.essais === 2 && b2b.montant === b2.montant && b2b.qr, JSON.stringify(b2b));
    const retour = await p.evaluate(() => Ext.ComponentQuery.query('suivirne #rneRetour')[0].getEl().dom.textContent);
    ok('Écran : le retour affiche la référence certifiée', retour.indexOf(b2b.reference) >= 0, retour);
    const r2b = await recu(p, v2.id);
    ok('Reçu réimprimable certifié après relance : QR = base', r2b.certifie === true && r2b.qr === b2b.qr, JSON.stringify(r2b).slice(0, 200));
    const relanceEncore = await p.evaluate(async (v) => (await fetch('../api/v1/rne/' + v + '/relancer', { method: 'POST' })).json(), v2.id);
    ok('Pas de double certification : une seconde relance ne renvoie rien', rne(v2.id).essais === 2 && rne(v2.id).reference === b2b.reference, JSON.stringify(relanceEncore));

    /* ---- 3. annulation d'une vente certifiee : avoir RNE ---- */
    const ref1 = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v1.id + "'");
    await L.annulerVente(p, ref1);
    const b3 = rne(v1.id);
    ok('Annulation : avoir RNE certifié, référence de l\'avoir gardée, vente d\'origine annulée',
      b3 && b3.statut === 'AVOIR_CERTIFIE' && b3.avoir && q("SELECT IFNULL(b_IS_CANCEL,0) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v1.id + "'") === '1', JSON.stringify(b3));
    const copies = q("SELECT COUNT(*) FROM t_rne_vente r JOIN t_preenregistrement x ON x.lg_PREENREGISTREMENT_ID = r.vente_id WHERE x.lg_PREENGISTREMENT_ANNULE_ID = '" + v1.id + "'");
    ok('Bilan : la vente d\'annulation n\'est pas envoyée comme une nouvelle vente', copies === '0', copies);

    /* ---- 4. parametre a 0 : aucun envoi, aucune trace ---- */
    exec("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = 'KEY_RNE_TICKET'");
    const v4 = await vendre(p, [P[0]], [1]);
    ok('Paramètre à 0 : aucune ligne t_rne_vente, réponse sans certification', rne(v4.id) === null && (!v4.fin.rne || v4.fin.rne.actif === false), JSON.stringify(v4.fin.rne));
    ok('Bilan : exactement deux ventes envoyées à la FNE par le test', q("SELECT COUNT(*) FROM t_rne_vente WHERE vente_id IN (" + A.liste(A.etat.ventes) + ")") === '2');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    L.noterVente(await L.venteCourante(p).catch(() => null));
    await sess.b.close();
    simulation(null);
    exec('DELETE FROM t_rne_vente WHERE vente_id IN (' + A.liste(A.ventesDuTest()) + ')');
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
