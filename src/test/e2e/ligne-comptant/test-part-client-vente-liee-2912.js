/* DEFAUT DU 29/12/2026 : PART DU CLIENT DIFFERENTE DE 5 F ENTRE LE TICKET ASSURANCE ET LA CAISSE.
 *
 * Vente assurance avec remise et une ligne « C » (au comptant). L'ecran, la caisse et le ticket combine partagent le net
 * de l'operation : comptant arrondi au multiple de 5 superieur, part du client = net - comptant. Le ticket assurance
 * arrondissait la part seule. Cas de clementine : part exacte 4 928, comptant exact 2 694 ; ecran, base et caisse
 * 7 620 = 4 925 + 2 695 ; ticket assurance 4 930 (« Part du client », « NET À PAYER », « Réglé »).
 *
 * Les prix sont POSES PAR LE TEST (t_famille.int_PRICE, remis a la fin) : le resultat ne depend pas de la base.
 *  A. cas de clementine, especes : ecran = base (mouvement, recette, reglement) = premier ticket (corps envoye par
 *     l'ecran) = reimpression = ticket combine = montant certifie (FNE simulee) ; puis vente d'origine d'un ticket de
 *     vente modifiee ; puis annulation : la contre-ecriture porte le meme montant ;
 *  B. autres prix, regle en differe : meme part sur le ticket assurance et le combine ;
 *  C. sans ligne comptant, meme part exacte (4 928) : 4 930 partout, comme avant.
 * AUCUNE IMPRESSION : la demande d'impression de l'ecran est interceptee. AUCUN APPEL A LA FNE : reponse simulee par la
 * propriete prestige.rne.simulation, posee avant toute vente (sinon le test s'arrete) et retiree a la fin.
 * Lancement : BASE=... DB_TEST=... E2E_BASE_LIBRE=1 RNE_ASADMIN_PORT=<port d'administration du domaine d'essai> node src/test/e2e/ligne-comptant/test-part-client-vente-liee-2912.js
 */
const fs = require('fs');
const { execFileSync } = require('child_process');
const C = require('./commun');
const K = require('../kit/vente-kit');
const { ok, q, exec, A } = C;

const sup5 = (v) => Math.ceil(v / 5) * 5;
const proche5 = (v) => Math.round(v / 5) * 5;

/* La simulation doit etre celle du serveur appele : le port de BASE et RNE_ASADMIN_PORT sont relus dans le domain.xml de
   PAYARA_DOMAINE, ou la propriete doit apparaitre une fois posee. Au moindre doute, arret avant toute vente (Codex 29/12). */
const DOMAINE_XML = () => fs.readFileSync(process.env.PAYARA_DOMAINE + '/config/domain.xml', 'utf8');
const PROPRIETE = () => (DOMAINE_XML().match(/<system-property[^>]*name="prestige\.rne\.simulation"[^>]*>/) || [''])[0].replace(/.*value="([^"]*)".*/, '$1');
function asadmin(args) {
  const env = Object.assign({}, process.env, { AS_JAVA: process.env.AS_JAVA || 'C:/Program Files/Eclipse Adoptium/jdk-17.0.20.101-hotspot' });
  execFileSync('cmd', ['/c', process.env.ASADMIN || 'D:/payara5/payara5/bin/asadmin.bat', '--port', process.env.RNE_ASADMIN_PORT].concat(args), { env, encoding: 'utf8', stdio: 'pipe' });
}
let simulationAvant = null;
function poserSimulation() {
  if (!process.env.RNE_ASADMIN_PORT || !process.env.PAYARA_DOMAINE || !process.env.BASE) { throw new Error('BASE, PAYARA_DOMAINE et RNE_ASADMIN_PORT obligatoires'); }
  const port = (nom) => (DOMAINE_XML().match(/<network-listener [^>]*>/g) || []).filter((x) => x.includes('name="' + nom + '"')).map((x) => (x.match(/ port="(\d+)"/) || [])[1])[0];
  if (port('http-listener-1') !== new URL(process.env.BASE).port || port('admin-listener') !== process.env.RNE_ASADMIN_PORT) {
    throw new Error('BASE et RNE_ASADMIN_PORT ne sont pas ceux de ' + process.env.PAYARA_DOMAINE + ' : aucune vente');
  }
  simulationAvant = PROPRIETE();
  asadmin(['create-system-properties', 'prestige.rne.simulation=ok']);
  if (PROPRIETE() !== 'ok') { throw new Error('Simulation FNE non posee : aucune vente'); }
}
function rendreSimulation() {
  if (simulationAvant === null) { return; }
  try { asadmin(simulationAvant ? ['create-system-properties', 'prestige.rne.simulation=' + simulationAvant] : ['delete-system-property', 'prestige.rne.simulation']); } catch (e) { console.log('  (simulation) ' + String(e.message).slice(0, 200)); }
  ok('Simulation FNE remise comme avant le test', PROPRIETE() === simulationAvant, PROPRIETE() || 'absente');
}
function poserPrix(P, prix) {
  const avant = q("SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '" + P.id + "'");
  A.etat.restaurations.push("UPDATE t_famille SET int_PRICE = " + avant + " WHERE lg_FAMILLE_ID = '" + P.id + "'");
  exec("UPDATE t_famille SET int_PRICE = " + prix + " WHERE lg_FAMILLE_ID = '" + P.id + "'");
  P.pu = prix;
}
const premierTicket = (p, corps) => p.evaluate(async (b) => (await fetch('../api/v1/vente/ticket/vo/apercu-cloture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: b })).json(), corps);
const valeur = (t, cle) => { const k = Object.keys(t.paires).find((x) => x.toLowerCase() === cle.toLowerCase()); return k === undefined ? null : C.chiffres(t.paires[k]); };
const certifie = (id) => Number(q("SELECT IFNULL(MAX(montant), -1) FROM t_rne_vente WHERE vente_id = '" + id + "' AND mode = 'TEST'"));

(async () => {
  poserSimulation();
  let sess = null, p = null;
  try {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre('KEY_PRIX_REF_CAISSE', '0');
  A.parametre('KEY_RNE_TICKET', '1');
  const TP = A.tiersPayant('PL', '1');
  const P = [C.produitSimple(9), C.produitSimple(10), C.produitSimple(11), C.produitSimple(12), C.produitSimple(13), C.produitSimple(14)];
  [3220, 2835, 3615, 1465, 1280, 2110].forEach((prix, i) => poserPrix(P[i], prix));
  const CIP = P.map(C.cip);
  C.remiseEssai(5, P);
  A.ouvrirCaisse();
  sess = await C.connecterEtOuvrirVente();
  p = sess.p;
  const { api } = sess;
  /* rien ne sort sur l'imprimante du poste */
  await p.route(/\/api\/v1\/vente\/ticket\/(vo|vno|combine)(\/[^/?]+)?(\?.*)?$/, (r) => (/apercu/.test(r.request().url()) ? r.continue()
    : r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' })));
    await A.clientAssure(api, 'PARTL', [{ tp: TP, taux: 70 }]);

    /* une vente par le vrai ecran ; lignes : [rang du produit, quantite, cochee] */
    const vendre = async (lignes, bon, mode) => {
      await C.passerEnAssurance(p);
      await C.choisirClient(p, C.MARQUE + ' PARTL');
      await C.saisirBon(p, 1, C.MARQUE + bon);
      for (const [i, n] of lignes) {
        await C.taperArticle(p, CIP[i]);
        if (n > 1) { await K.taperQd(p, K.ligneDe(await K.grille(p), P[i]).id, n); await p.waitForTimeout(800); }
      }
      const id = await C.venteCourante(p);
      C.noterVente(id);
      await C.choisirRemise(p, C.MARQUE + ' 5');
      for (const [i, , c] of lignes) { if (c) { await C.cocher(p, CIP[i]); } }
      const net = p.waitForResponse((x) => /\/vente\/net\/assurance/.test(x.url()), { timeout: 30000 });
      await p.evaluate(() => testextjs.app.getController('VenteCtr').autoComputeNetAssurance());
      await net; await p.waitForTimeout(1200);
      const rail = await C.rail(p);
      const clot = await C.terminerVente(p, true, mode);
      C.noterVente(clot.venteLiee);
      return { id, vno: clot.venteLiee || null, rail, clot, vo: C.vente(id) };
    };

    /* ---- A. cas de clementine ---- */
    const a = await vendre([[0, 2], [1, 1, true], [2, 3]], '-BON-A');
    const vnoA = C.vente(a.vno);
    ok('A. Prix posés : total 17 285, remise 258, part exacte 4 928, comptant exact 2 694 (la part seule s\'arrondirait à 4 930)',
      a.vo.prix === 17285 && a.vo.remise === 258 && a.vo.partClient === 4928 && vnoA.prix - vnoA.remise === 2694, JSON.stringify({ vo: a.vo, vno: vnoA }));
    ok('A. Écran : net 7 620 = part du client 4 925 + comptant 2 695', a.rail.net.valeur === 7620 && a.rail.partClient.valeur === 4925 && a.rail.comptant.valeur === 2695, JSON.stringify(a.rail));
    ok('A. Caisse : mouvement, recette et règlement de la vente assurance = 4 925 ; comptant = 2 695',
      C.mouvements(a.id).split('/')[6] === '4925' && C.recettes(a.id).startsWith('4925/') && C.reglements(a.id).split('/')[1] === '4925' && C.mouvements(a.vno).split('/')[6] === '2695',
      C.mouvements(a.id) + ' | ' + C.recettes(a.id) + ' | ' + C.reglements(a.id) + ' || ' + C.mouvements(a.vno));
    const verifier = (nom, t, attendu, regle) => ok(nom + ' : « Part du client » et « NET À PAYER » = ' + attendu + (regle ? ', « Réglé » aussi' : ''),
      valeur(t, 'Part du client') === attendu && t.net === attendu && (!regle || valeur(t, 'Réglé') === attendu), JSON.stringify(t.paires));
    const p1 = await premierTicket(p, a.clot.ticket.demande);
    verifier('A. Premier ticket assurance (corps envoyé par l\'écran)', C.lireTicket(p1.tickets[0]), 4925, true);
    const re = await C.apercu(p, a.id, false);
    verifier('A. Ticket assurance réimprimé', C.lireTicket(re.tickets[0]), 4925, true);
    const co = C.lireTicket((await C.apercu(p, a.id, true)).tickets[0]);
    ok('A. Ticket combiné : part du client 4 925, comptant 2 695, net 7 620', valeur(co, 'Part du client') === 4925 && valeur(co, '*Comptant*') === 2695 && co.net === 7620, JSON.stringify(co.paires));
    ok('A. Reçu certifié (simulé) : 4 925 pour l\'assurance, 2 695 pour le comptant, somme = net encaissé', certifie(a.id) === 4925 && certifie(a.vno) === 2695, certifie(a.id) + ' + ' + certifie(a.vno));

    /* ---- C. sans vente liee, meme part exacte ---- */
    await C.nouvelleVente(p);
    const c = await vendre([[0, 2], [2, 3]], '-BON-C');
    ok('C. Sans ligne au comptant : part exacte 4 928, écran et caisse 4 930', !c.vno && c.vo.partClient === 4928 && c.rail.net.valeur === 4930 && C.mouvements(c.id).split('/')[6] === '4930',
      JSON.stringify(c.rail) + ' ' + C.mouvements(c.id));
    verifier('C. Premier ticket assurance', C.lireTicket((await premierTicket(p, c.clot.ticket.demande)).tickets[0]), 4930);
    verifier('C. Ticket réimprimé', C.lireTicket((await C.apercu(p, c.id, false)).tickets[0]), 4930);
    ok('C. Reçu certifié (simulé) : 4 930', certifie(c.id) === 4930, certifie(c.id));

    /* ---- B. autres prix, differe ---- */
    await C.nouvelleVente(p);
    const b = await vendre([[3, 1], [4, 1, true], [5, 2]], '-BON-B', 'differe');
    const vnoB = C.vente(b.vno), exactB = vnoB.prix - vnoB.remise;
    const partB = Math.max(0, proche5(b.vo.partClient + exactB) - sup5(exactB));
    ok('B. Différé, autres prix : écran = net de l\'opération − comptant arrondi', b.rail.partClient.valeur === partB && b.rail.comptant.valeur === sup5(exactB)
      && b.vo.statutVente === 'Differe', JSON.stringify({ rail: b.rail, vo: b.vo, vno: vnoB }));
    ok('B. Les prix posés distinguent les deux arrondis', partB !== proche5(b.vo.partClient), partB + ' / ' + proche5(b.vo.partClient));
    verifier('B. Premier ticket assurance', C.lireTicket((await premierTicket(p, b.clot.ticket.demande)).tickets[0]), partB);
    verifier('B. Ticket réimprimé', C.lireTicket((await C.apercu(p, b.id, false)).tickets[0]), partB);
    const cb = C.lireTicket((await C.apercu(p, b.id, true)).tickets[0]);
    ok('B. Ticket combiné : même part du client', valeur(cb, 'Part du client') === partB, JSON.stringify(cb.paires));

    /* ---- A, suite : ticket de vente modifiee dont A est la vente d'origine (lien pose le temps de la lecture) ---- */
    exec("UPDATE t_preenregistrement SET copy = 1, lg_PARENT_ID = '" + a.id + "' WHERE lg_PREENREGISTREMENT_ID = '" + c.id + "'");
    const mo = await p.evaluate(async (v) => (await fetch('../api/v1/vente/ticket/modifiee/' + v + '/apercu')).json(), c.id);
    exec("UPDATE t_preenregistrement SET copy = 0, lg_PARENT_ID = NULL WHERE lg_PREENREGISTREMENT_ID = '" + c.id + "'");
    const tm = mo.tickets && mo.tickets[0] ? C.lireTicket(mo.tickets[0]) : { totaux: [] };
    const partsM = tm.totaux.filter((t) => /part du client/i.test(t.paire)).map((t) => t.valeur);
    ok('A. Ticket de vente modifiée : part de la vente d\'origine 4 925, de la nouvelle 4 930', partsM[0] === 4925 && partsM[1] === 4930, JSON.stringify(tm.totaux));

    /* ---- A, fin : annulation ---- */
    const st = await C.annulerVente(p, a.vo.ref);
    const contre = q("SELECT IFNULL(MAX(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_PARENT_ID = '" + a.id + "' AND int_PRICE < 0");
    C.noterVente(contre);
    const an = C.lireTicket((await C.apercu(p, contre, false)).tickets[0]);
    ok('A. Annulation : montant rendu en caisse = « Part du client » du ticket d\'annulation = 4 925', st === 200 && Math.abs(Number(C.mouvements(contre).split('/')[6])) === 4925
      && Math.abs(valeur(an, 'Part du client')) === 4925 && Math.abs(an.net) === 4925, C.mouvements(contre) + ' ' + JSON.stringify(an.paires));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + (sess ? sess.erreurs.join(' | ') : ''));
  } finally {
    try {
      if (sess) { C.noterVente(await C.venteCourante(p).catch(() => null)); await sess.b.close(); }
      if (A.etat.ventes.length) { exec("DELETE FROM t_rne_vente WHERE vente_id IN ('" + A.etat.ventes.join("','") + "')"); }
      A.nettoyer();
    } catch (e) { ok('Nettoyage sans exception', false, e.stack); }
    rendreSimulation();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
