/* VENTE AU COMPTANT : « ASSOCIER UN CLIENT » PENDANT LA VENTE (retours du 04/12, point 4).
 *
 * Le bouton (btnClientComptant, depuis le 01/09) ouvre la recherche de client et rattache la vente en cours
 * (v1/vente/update/client) avant la cloture, sans changer le type de vente ni les montants. Ce test joue le chemin
 * de la caissiere au clavier et a la souris, et controle tout ce qu'il laisse :
 *   - deux ventes au comptant en especes, memes articles et memes quantites (2 x P0, 3 x P1) : A sans client,
 *     B avec un client standard d'essai (ZZAUDIT, cree pour le test) associe par le bouton, recherche tapee ;
 *   - RAPPROCHEMENT client : ecran (nom, prenom, telephone) = base (t_preenregistrement.lg_CLIENT_ID) = ticket
 *     (apercu, « Client ») = historique du client (fiche : ventes du client) ;
 *   - avant / apres l'association : type de vente, net, lignes et montants identiques (base et ecran) ;
 *   - BILAN : B laisse exactement les traces de A (mouvements de caisse, recettes, reglements, mouvements de stock,
 *     stock du produit), un seul client rattache, aucun compte client ni differe cree ; A sans client, ticket sans client ;
 *   - annulation de B (liste des ventes terminees) : stock rendu, B sortie de l'historique du client ;
 *   - ergonomie a 1280 x 600 et 1366 x 768 : bouton visible et non recouvert (il recoit le clic), fenetre de recherche
 *     entiere dans l'ecran, son champ de recherche et la ligne trouvee cliquables.
 * Jeu d'essai retire par A.nettoyer() (ventes, client ZZAUDIT, stocks).
 *   BASE=http://localhost:15090/prestige node src/test/e2e/vente/test-comptant-associer-client-0412.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = A;
const vues = L.vues;
const BOUTON = 'doventemanager #contenu #btnClientComptant';

/* element ExtJS dans l'ecran et non recouvert en son milieu (c'est lui qui recevra le clic) */
const cliquable = (p, requete) => p.evaluate((r) => {
  const c = Ext.ComponentQuery.query(r).find((x) => x.isVisible(true));
  if (!c) { return { present: false }; }
  const b = c.el.dom.getBoundingClientRect();
  const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return { present: true, dedans: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, recoit: !!e && c.el.dom.contains(e), b: [b.left, b.top, b.right, b.bottom].map(Math.round) };
}, requete);

async function ajouter(p, produit, qte) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(L.cip(produit), { delay: 30 });
  await p.locator('.x-boundlist-item:visible').filter({ hasText: L.cip(produit) }).first().click();
  await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 15000 }).catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #qtyField');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
  for (let i = 0; i < 3 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); }
}
/* cloture au comptant en especes, montant exact tape au clavier, « TERMINER LA VENTE », pas de ticket imprime */
async function cloturer(p) {
  const net = await p.evaluate(() => { const x = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return x ? Number(x.montantNet) : 0; });
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    if (Number(String(await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue())).replace(/\D/g, '')) === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(500);
  const rep = p.waitForResponse((r) => /\/vente\/cloturer\/vno/.test(r.url()), { timeout: 120000 });
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const corps = await (await rep).json().catch(() => ({}));
  await p.waitForTimeout(1200);
  for (let i = 0; i < 3; i++) {
    const m = await vues.texteMessage(p);
    if (!m) { break; }
    await vues.repondre(p, /imprimer/i.test(m) ? 'no' : 'ok').catch(() => {});
    await p.waitForTimeout(500);
  }
  corps.net = net;
  return corps;
}
const ecranVente = (p) => p.evaluate(() => {
  const c = testextjs.app.getController('VenteCtr');
  const v = (s) => { const x = Ext.ComponentQuery.query('doventemanager #contenu ' + s)[0]; return x ? x.getValue() : null; };
  const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
  return { type: c.getTypeVenteCombo().getValue(), net: String(v('#montantNet')), lignes: g.getStore().getRange().map((r) => [r.get('intCIP'), r.get('intQUANTITY'), r.get('intPRICE')].join('/')).join(';'),
    nom: v('#nomClient'), prenom: v('#prenomClient'), tel: v('#telephoneClient') };
});
const ligneVente = (id) => q(`SELECT CONCAT_WS('|', lg_TYPE_VENTE_ID, str_TYPE_VENTE, int_PRICE, int_PRICE_REMISE, int_CUST_PART, IFNULL(lg_CLIENT_ID, 'NULL'), str_STATUT) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
/* traces d'une vente sans ses identifiants : on compare A et B */
const traces = (id) => ({
  caisse: L.mouvements(id),
  recettes: q(`SELECT IFNULL(GROUP_CONCAT(CAST(int_AMOUNT AS SIGNED) ORDER BY int_AMOUNT SEPARATOR ' ; '), 'aucune') FROM t_recettes WHERE str_REF_FACTURE = '${id}'`),
  reglements: L.reglements(id),
  stock: L.mouvementsStock(id),
  dettes: L.dettes(id),
  lignes: q(`SELECT GROUP_CONCAT(CONCAT_WS('/', lg_FAMILLE_ID, int_QUANTITY, int_PRICE) ORDER BY lg_FAMILLE_ID SEPARATOR ' ; ') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}'`)
});
const stockDe = (pr) => q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${pr.id}' AND lg_EMPLACEMENT_ID = '1'`);
/* lignes de texte du ticket (apercu, sans impression) : un ticket = blocs d'elements (a, b, c, d) */
/* apercus sans impression : ticket de la vente au comptant (vno) et reedition depuis « Ventes terminees » */
const apercuVno = (p, id, route) => p.evaluate(async ([v, r]) => (await fetch('../api/v1/vente/ticket/' + r + '/' + v + '/apercu')).json(), [id, route || 'vno']);
const texteTicket = async (p, id, route) => { const t = await apercuVno(p, id, route);
  const tickets = (t && t.tickets) || (t && t.blocs ? [t] : []);
  return tickets.map((x) => x.blocs.map((bl) => bl.elements.map((e) => [e.a, e.b, e.c, e.d].filter(Boolean).join(' ')).join('\n')).join('\n')).join('\n'); };

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    A.parametre('VENTE_EFFET_CHARGEMENT', 'mieux');
    const P = [L.produitSimple(41), L.produitSimple(42)];
    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    const suffixe = Date.now().toString().slice(-6);
    const NOM = 'ZZAC' + suffixe, PRENOM = A.MARQUE + 'ASSOCIE', TEL = '0744' + suffixe;
    const cree = await p.evaluate(async (a) => JSON.parse(await (await fetch('../api/v1/client/add/lambda', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strFIRSTNAME: a.nom, strLASTNAME: a.prenom, strADRESSE: a.tel, lgTYPECLIENTID: '6' }) })).text()), { nom: NOM, prenom: PRENOM, tel: TEL });
    const clientId = cree.data && cree.data.lgCLIENTID;
    ok('Précondition : client standard d\'essai créé', !!clientId, JSON.stringify(cree).slice(0, 160));
    const stock0 = P.map(stockDe);

    /* ---------------- vente A : comptant especes, sans client ---------------- */
    await ajouter(p, P[0], 2);
    await ajouter(p, P[1], 3);
    const idA = await L.venteCourante(p);
    L.noterVente(idA);
    const corpsA = await cloturer(p);
    ok('Vente A (sans client) clôturée', corpsA.success !== false && /is_Closed/.test(ligneVente(idA)), ligneVente(idA));

    /* ---------------- vente B : memes articles, client associe par le bouton ---------------- */
    await L.nouvelleVente(p);
    await ajouter(p, P[0], 2);
    await ajouter(p, P[1], 3);
    const idB = await L.venteCourante(p);
    L.noterVente(idB);
    const avant = await ecranVente(p);
    const baseAvant = ligneVente(idB);
    for (const [w, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const c = await cliquable(p, BOUTON);
      ok(`[${w}x${h}] bouton « ASSOCIER UN CLIENT » visible, dans l'écran, non recouvert`, c.present && c.dedans && c.recoit, JSON.stringify(c));
    }
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(500);
    await vues.cliquer(p, BOUTON);
    await p.waitForFunction(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()), null, { timeout: 15000 });
    await p.waitForTimeout(700);
    const fen = await p.evaluate(() => { const w = Ext.ComponentQuery.query('clientLambda')[0]; const b = w.el.dom.getBoundingClientRect();
      return { dedans: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, focus: document.activeElement === w.down('#queryClientLambda').inputEl.dom }; });
    ok('[1280x600] fenêtre de recherche entière dans l\'écran, curseur dans la recherche', fen.dedans && fen.focus, JSON.stringify(fen));
    await p.keyboard.type(NOM, { delay: 40 });
    const ligne = p.locator('.x-window .x-grid-row').filter({ visible: true, hasText: NOM }).first();
    await ligne.waitFor({ timeout: 20000 });
    const cAjout = await ligne.locator('img.x-action-col-icon').first();
    const maj = p.waitForResponse((r) => /\/vente\/update\/client/.test(r.url()), { timeout: 30000 });
    await cAjout.click();
    const rMaj = await (await maj).json().catch(() => ({}));
    await p.waitForTimeout(1200);
    ok('Clic sur « Ajouter » : rattachement accepté par le serveur', rMaj.success === true, JSON.stringify(rMaj));
    const apres = await ecranVente(p);
    const baseApres = ligneVente(idB);
    ok('Écran : nom, prénom, téléphone du client affichés', apres.nom === NOM && apres.prenom === PRENOM && apres.tel === TEL, JSON.stringify(apres));
    ok('Base : la vente en cours porte ce client', baseApres.split('|')[5] === clientId && /is_Process/.test(baseApres), baseApres);
    ok('Type de vente, net et lignes inchangés par l\'association (écran)', avant.type === apres.type && avant.net === apres.net && avant.lignes === apres.lignes, JSON.stringify({ avant, apres }));
    ok('Type, montants, part client inchangés par l\'association (base)', baseAvant.split('|').slice(0, 5).join('|') === baseApres.split('|').slice(0, 5).join('|'), baseAvant + ' -> ' + baseApres);
    const bouton = await p.evaluate((r) => { const b = Ext.ComponentQuery.query(r)[0]; return b ? b.isVisible(true) : false; }, BOUTON);
    console.log('NOTE  bouton après association : ' + (bouton ? 'encore visible' : 'masqué'));
    const corpsB = await cloturer(p);
    ok('Vente B (avec client) clôturée', corpsB.success !== false && /is_Closed/.test(ligneVente(idB)), ligneVente(idB));

    /* ---------------- rapprochement et bilan ---------------- */
    const vA = ligneVente(idA).split('|'), vB = ligneVente(idB).split('|');
    ok('Base : A sans client, B avec le client, même type (1 / VNO) et mêmes montants', vA[5] === 'NULL' && vB[5] === clientId && vA[0] === '1' && vB[0] === '1'
      && vA.slice(0, 5).join('|') === vB.slice(0, 5).join('|'), vA.join('|') + ' / ' + vB.join('|'));
    const tA = traces(idA), tB = traces(idB);
    for (const k of Object.keys(tA)) {
      ok(`Bilan : ${k} de B identiques à ceux de A (vente sans client)`, tA[k] === tB[k], tA[k] + '  //  ' + tB[k]);
    }
    ok('Bilan : un seul mouvement de caisse par vente', q(`SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${idB}'`) === '1');
    ok('Bilan : stock = avant − 2×(2 et 3)', stockDe(P[0]) === String(Number(stock0[0]) - 4) && stockDe(P[1]) === String(Number(stock0[1]) - 6), P.map(stockDe).join(',') + ' / ' + stock0.join(','));
    ok('Bilan : un seul client rattaché, aucun compte client créé pour lui', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_CLIENT_ID = '${clientId}'`) === '1'
      && q(`SELECT COUNT(*) FROM t_compte_client WHERE lg_CLIENT_ID = '${clientId}'`) === q(`SELECT COUNT(*) FROM t_compte_client WHERE lg_CLIENT_ID = '${clientId}' AND dt_CREATED < (SELECT dt_CREATED FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${idB}')`));
    const ticketB = await texteTicket(p, idB), ticketA = await texteTicket(p, idA);
    const reedition = await texteTicket(p, idB, 'reedition');
    ok('Réédition (« Ventes terminées ») de B : le client y figure', reedition.indexOf(NOM) >= 0 && reedition.indexOf(PRENOM) >= 0, reedition.slice(0, 300));
    const ligneClient = ticketB.split('\n').find((x) => x.indexOf(NOM) >= 0) || '';
    ok('Ticket de B : une ligne porte le client (nom et prénom, comme en base et à l’écran)', ligneClient.indexOf(PRENOM) >= 0, ligneClient || ticketB.slice(0, 400));
    /* rapprochement ticket / base : articles (quantite, prix, montant) et net, identiques pour A et B */
    const lu = async (id) => { const t = await apercuVno(p, id); if (!t.tickets || !t.tickets.length) { return { erreur: JSON.stringify(t).slice(0, 200) }; }
      const x = L.lireTicket(t.tickets[0]);
      return { articles: x.articles.map((r) => [r.quantite, r.pu, r.montant].join('/')).sort().join(' ; '), net: x.net }; };
    const lA = await lu(idA), lB = await lu(idB);
    const baseArticles = (id) => q(`SELECT GROUP_CONCAT(x ORDER BY x SEPARATOR ' ; ') FROM (SELECT CONCAT_WS('/', int_QUANTITY, int_PRICE_UNITAIR, int_PRICE) x FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}') d`);
    ok('Tickets A et B : mêmes articles (quantité, prix, montant) = base, même net = base', ticketA.length > 0 && lA.articles === lB.articles
      && lB.articles === baseArticles(idB) && lA.net === lB.net && String(lB.net) === vB[2], JSON.stringify({ lA, lB, base: baseArticles(idB), prix: vB[2] }));
    ok('Ticket de A : aucun client', ticketA.indexOf(NOM) < 0);
    const histo = await p.evaluate(async (id) => (await fetch('../api/v1/ordonnance-client/client/' + id + '/ventes')).json(), clientId);
    const refB = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${idB}'`);
    const hB = (histo.data || []).find((x) => x.id === idB);
    ok('Historique du client : la vente B, avec sa référence, son montant et ses 5 boîtes', hB && hB.ref === refB && String(hB.montant) === vB[2] && hB.qte === 5 && histo.data.length === 1, JSON.stringify(histo).slice(0, 300));
    const liste = await p.evaluate(async (ref) => (await fetch('../api/v1/ventestats?query=' + encodeURIComponent(ref) + '&start=0&limit=5&page=1')).json(), refB);
    const rangee = (liste.data || []).find((x) => x.lgPREENREGISTREMENTID === idB || x.strREF === refB);
    console.log('NOTE  liste des ventes terminées, champs client de B : ' + JSON.stringify(rangee ? Object.fromEntries(Object.entries(rangee).filter(([k]) => /client|custom/i.test(k))) : null));

    /* ---------------- annulation de B ---------------- */
    const st = await L.annulerVente(p, refB);
    ok('Annulation de B par la liste des ventes terminées', st === 200 && q(`SELECT IFNULL(b_IS_CANCEL, 0) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${idB}'`) === '1', 'http ' + st);
    ok('Annulation : stock de B rendu (A seule reste décomptée)', stockDe(P[0]) === String(Number(stock0[0]) - 2) && stockDe(P[1]) === String(Number(stock0[1]) - 3), P.map(stockDe).join(','));
    const histo2 = await p.evaluate(async (id) => (await fetch('../api/v1/ordonnance-client/client/' + id + '/ventes')).json(), clientId);
    ok('Annulation : B sort de l\'historique du client', !(histo2.data || []).some((x) => x.id === idB), JSON.stringify(histo2).slice(0, 200));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
