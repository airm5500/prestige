/* VENTE AU COMPTANT : CHANGER OU RETIRER LE CLIENT ASSOCIE, AVANT LA CLOTURE (retours du 04/12, point 4, reponse c).
 *
 * Une fois le client associe par « ASSOCIER UN CLIENT », le bouton devient « CHANGER LE CLIENT » et « RETIRER »
 * apparait a cote. Le retrait se confirme dans le bouton (premier clic : « CONFIRMER ? » en rouge, second clic : le
 * retrait ; sans second clic, le bouton revient au bout de 5 s). Aucune fenetre surgissante.
 * Trois ventes au comptant en especes, memes articles (2 x P0, 3 x P1), deux clients standard d'essai C1 et C2 :
 *   V1 : associer C1, cloturer ;
 *   V2 : associer C1, changer pour C2, cloturer ;
 *   V3 : associer C1, retirer (un clic : rien ne change ; attente : le bouton revient ; deux clics : retrait), cloturer.
 * A chaque etape : ecran (nom, prenom, telephone, libelles des boutons) = base (lg_CLIENT_ID) ; type, net et lignes
 * inchanges ; historique de C1 et C2 (fiche client : ventes) relu. Apres chaque cloture : base, ticket (apercu vno)
 * et historique ; la vente suivante repart sur « ASSOCIER UN CLIENT » sans « RETIRER ».
 * BILAN : V1, V2, V3 laissent les memes traces (caisse, recettes, reglements, mouvements de stock, dettes, lignes) ;
 * stock = avant - 3 x (2 et 3) ; C1 porte V1 seule, C2 porte V2 seule, V3 sans client ; aucun compte client cree.
 * ERGONOMIE : « CHANGER LE CLIENT » et « RETIRER » visibles, entiers, non recouverts a 1280 x 600, 1366 x 768 et
 * 1920 x 1080 ; le bouton arme « CONFIRMER ? » aussi.
 * Jeu d'essai retire par A.nettoyer() (ventes, clients ZZAUDIT, stocks).
 *   BASE=http://localhost:15090/prestige node src/test/e2e/vente/test-comptant-changer-retirer-client-0412.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = A;
const vues = L.vues;
const BOUTON = 'doventemanager #contenu #btnClientComptant';
const RETIRER = 'doventemanager #contenu #btnRetirerClientComptant';

const cliquable = (p, requete) => p.evaluate((r) => {
  const c = Ext.ComponentQuery.query(r).find((x) => x.isVisible(true));
  if (!c) { return { present: false }; }
  const b = c.el.dom.getBoundingClientRect();
  const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  const t = c.el.dom.querySelector('.x-btn-inner');
  return { present: true, texte: c.getText ? c.getText() : '', dedans: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight,
    recoit: !!e && c.el.dom.contains(e), entier: !t || t.scrollWidth <= t.clientWidth + 1, b: [b.left, b.top, b.right, b.bottom].map(Math.round) };
}, requete);
const boutons = (p) => p.evaluate(([b, r]) => {
  const x = Ext.ComponentQuery.query(b)[0], y = Ext.ComponentQuery.query(r)[0];
  return { bouton: x && x.isVisible(true) ? x.getText() : null, retirer: y && y.isVisible(true) ? y.getText() : null };
}, [BOUTON, RETIRER]);

async function ajouter(p, produit, qte) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(L.cip(produit), { delay: 30 });
  await p.locator('.x-boundlist-item:visible').filter({ hasText: L.cip(produit) }).first().click();
  await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 15000 }).catch(() => {});
  for (let essai = 0; essai < 3; essai++) {
    await p.waitForTimeout(250);
    await vues.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #qtyField');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(qte), { delay: 30 });
    if (await p.evaluate(() => String(Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0].getRawValue())) === String(qte)) { break; }
  }
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
  for (let i = 0; i < 3 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); }
}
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
  return corps;
}
/* « ASSOCIER / CHANGER LE CLIENT » : clic, nom tape dans la recherche, clic sur « Ajouter » de la ligne trouvee */
async function choisirClient(p, nom) {
  await vues.cliquer(p, BOUTON);
  await p.waitForFunction(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()), null, { timeout: 15000 });
  await p.waitForTimeout(700);
  await p.keyboard.type(nom, { delay: 40 });
  const ligne = p.locator('.x-window .x-grid-row').filter({ visible: true, hasText: nom }).first();
  await ligne.waitFor({ timeout: 20000 });
  const maj = p.waitForResponse((r) => /\/vente\/update\/client/.test(r.url()), { timeout: 30000 });
  await ligne.locator('img.x-action-col-icon').first().click();
  const r = await (await maj).json().catch(() => ({}));
  await p.waitForTimeout(1200);
  return r;
}
const ecranVente = (p) => p.evaluate(() => {
  const c = testextjs.app.getController('VenteCtr');
  const v = (s) => { const x = Ext.ComponentQuery.query('doventemanager #contenu ' + s)[0]; return x ? x.getValue() : null; };
  const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
  const zone = Ext.ComponentQuery.query('doventemanager #contenu #infosClientStandard')[0];
  return { type: c.getTypeVenteCombo().getValue(), net: String(v('#montantNet')), lignes: g.getStore().getRange().map((r) => [r.get('intCIP'), r.get('intQUANTITY'), r.get('intPRICE')].join('/')).sort().join(';'),
    nom: v('#nomClient') || '', prenom: v('#prenomClient') || '', tel: v('#telephoneClient') || '', zone: !!zone && zone.isVisible(true),
    client: c.client && c.client.get ? c.client.get('lgCLIENTID') : null };
});
const ligneVente = (id) => q(`SELECT CONCAT_WS('|', lg_TYPE_VENTE_ID, str_TYPE_VENTE, int_PRICE, int_PRICE_REMISE, int_CUST_PART, IFNULL(lg_CLIENT_ID, 'NULL'), str_STATUT) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const clientDe = (id) => ligneVente(id).split('|')[5];
const traces = (id) => ({
  caisse: L.mouvements(id),
  recettes: q(`SELECT IFNULL(GROUP_CONCAT(CAST(int_AMOUNT AS SIGNED) ORDER BY int_AMOUNT SEPARATOR ' ; '), 'aucune') FROM t_recettes WHERE str_REF_FACTURE = '${id}'`),
  reglements: L.reglements(id),
  stock: L.mouvementsStock(id),
  dettes: L.dettes(id),
  lignes: q(`SELECT GROUP_CONCAT(CONCAT_WS('/', lg_FAMILLE_ID, int_QUANTITY, int_PRICE) ORDER BY lg_FAMILLE_ID SEPARATOR ' ; ') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}'`)
});
const stockDe = (pr) => q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${pr.id}' AND lg_EMPLACEMENT_ID = '1'`);
const texteTicket = async (p, id) => {
  const t = await p.evaluate(async (v) => (await fetch('../api/v1/vente/ticket/vno/' + v + '/apercu')).json(), id);
  return ((t && t.tickets) || []).map((x) => x.blocs.map((bl) => bl.elements.map((e) => [e.a, e.b, e.c, e.d].filter(Boolean).join(' ')).join('\n')).join('\n')).join('\n');
};
const historique = (p, clientId) => p.evaluate(async (c) => ((await (await fetch('../api/v1/ordonnance-client/client/' + c + '/ventes')).json()).data || []).map((x) => x.id), clientId);

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    A.parametre('VENTE_EFFET_CHARGEMENT', 'mieux');
    const P = [L.produitSimple(43), L.produitSimple(44)];
    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    const s = Date.now().toString().slice(-6);
    const C = [];
    for (const [i, tel] of [['1', '0745' + s], ['2', '0546' + s]]) {
      const c = { nom: 'ZZCR' + i + s, prenom: A.MARQUE + 'CLIENT' + i, tel };
      const r = await p.evaluate(async (a) => JSON.parse(await (await fetch('../api/v1/client/add/lambda', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strFIRSTNAME: a.nom, strLASTNAME: a.prenom, strADRESSE: a.tel, lgTYPECLIENTID: '6' }) })).text()), c);
      c.id = r.data && r.data.lgCLIENTID;
      C.push(c);
    }
    ok('Précondition : deux clients standard d\'essai créés', C.every((c) => !!c.id), JSON.stringify(C.map((c) => c.id)));
    const comptes0 = q(`SELECT COUNT(*) FROM t_compte_client WHERE lg_CLIENT_ID IN ('${C[0].id}', '${C[1].id}')`);
    const stock0 = P.map(stockDe);
    const ventes = [];
    const affiche = (e, c) => e.nom === c.nom && e.prenom === c.prenom && e.tel === c.tel && e.client === c.id;
    const vide = (e) => e.nom === '' && e.prenom === '' && e.tel === '' && !e.client;

    for (const cas of ['associer', 'changer', 'retirer']) {
      if (ventes.length) { await L.nouvelleVente(p); await p.setViewportSize({ width: 1280, height: 600 }); }
      await ajouter(p, P[0], 2);
      await ajouter(p, P[1], 3);
      const id = await L.venteCourante(p);
      L.noterVente(id);
      ventes.push(id);
      const b0 = await boutons(p);
      ok(`[${cas}] vente neuve : « ASSOCIER UN CLIENT », pas de « RETIRER »`, b0.bouton === 'ASSOCIER UN CLIENT' && b0.retirer === null, JSON.stringify(b0));
      const avant = await ecranVente(p), baseAvant = ligneVente(id);
      const h0 = [await historique(p, C[0].id), await historique(p, C[1].id)];

      /* 1. associer C1 */
      const r1 = await choisirClient(p, C[0].nom);
      const e1 = await ecranVente(p), b1 = await boutons(p);
      ok(`[${cas}] associer C1 : accepté, écran = C1, base = C1`, r1.success === true && affiche(e1, C[0]) && clientDe(id) === C[0].id, JSON.stringify({ e1, base: clientDe(id) }));
      ok(`[${cas}] associer C1 : le bouton devient « CHANGER LE CLIENT », « RETIRER » apparaît`, b1.bouton === 'CHANGER LE CLIENT' && b1.retirer === 'RETIRER', JSON.stringify(b1));
      ok(`[${cas}] associer C1 : type, net, lignes et montants inchangés (écran et base)`, e1.type === avant.type && e1.net === avant.net && e1.lignes === avant.lignes
        && ligneVente(id).split('|').slice(0, 5).join('|') === baseAvant.split('|').slice(0, 5).join('|'), ligneVente(id));
      ok(`[${cas}] associer C1 : historiques de C1 et C2 inchangés (vente non clôturée)`, JSON.stringify([await historique(p, C[0].id), await historique(p, C[1].id)]) === JSON.stringify(h0));
      if (cas === 'associer') {
        for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
          await p.setViewportSize({ width: w, height: h });
          await p.waitForTimeout(600);
          const x = await cliquable(p, BOUTON), y = await cliquable(p, RETIRER);
          ok(`[${w}x${h}] « CHANGER LE CLIENT » et « RETIRER » visibles, entiers, dans l'écran, non recouverts`, [x, y].every((z) => z.present && z.dedans && z.recoit && z.entier), JSON.stringify({ x, y }));
        }
        await p.setViewportSize({ width: 1280, height: 600 });
        await p.waitForTimeout(500);
      }

      if (cas === 'changer') {
        /* 2. changer pour C2 : meme bouton, meme recherche */
        const r2 = await choisirClient(p, C[1].nom);
        const e2 = await ecranVente(p), b2 = await boutons(p);
        ok('[changer] C1 -> C2 : accepté, écran = C2, base = C2', r2.success === true && affiche(e2, C[1]) && clientDe(id) === C[1].id, JSON.stringify({ e2, base: clientDe(id) }));
        ok('[changer] boutons toujours « CHANGER LE CLIENT » et « RETIRER »', b2.bouton === 'CHANGER LE CLIENT' && b2.retirer === 'RETIRER', JSON.stringify(b2));
        ok('[changer] type, net, lignes inchangés ; historiques inchangés', e2.net === avant.net && e2.lignes === avant.lignes
          && JSON.stringify([await historique(p, C[0].id), await historique(p, C[1].id)]) === JSON.stringify(h0));
      }
      if (cas === 'retirer') {
        /* 3a. un seul clic : le bouton s'arme, aucune fenetre, rien ne change */
        let requetes = 0;
        const vues2 = [];
        const compter = (r) => { if (/\/vente\/update\/client/.test(r.url())) { requetes++; vues2.push(r.method() + ' ' + (r.postData() || '')); } };
        p.on('request', compter);
        await vues.cliquer(p, RETIRER);
        await p.waitForTimeout(500);
        const arme = await cliquable(p, RETIRER);
        const fenetres = await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}, window{isVisible()}').length);
        ok('[retirer] premier clic : « CONFIRMER ? » dans le bouton, entier et non recouvert, aucune fenêtre, client gardé', arme.texte === 'CONFIRMER ?' && arme.entier && arme.recoit
          && fenetres === 0 && requetes === 0 && clientDe(id) === C[0].id, JSON.stringify({ arme, fenetres, requetes }));
        /* 3b. sans second clic : retour a « RETIRER » au bout de 5 s */
        await p.waitForTimeout(5500);
        const rendu = await boutons(p);
        ok('[retirer] sans second clic : le bouton revient à « RETIRER », client gardé', rendu.retirer === 'RETIRER' && requetes === 0 && clientDe(id) === C[0].id, JSON.stringify({ rendu, requetes: vues2, base: clientDe(id) }));
        /* 3c. deux clics : retrait */
        await vues.cliquer(p, RETIRER);
        await p.waitForTimeout(600);
        const rep = p.waitForResponse((r) => /\/vente\/update\/client/.test(r.url()), { timeout: 30000 });
        await vues.cliquer(p, RETIRER);
        const r3 = await (await rep).json().catch(() => ({}));
        await p.waitForTimeout(1000);
        p.off('request', compter);
        const e3 = await ecranVente(p), b3 = await boutons(p);
        ok('[retirer] second clic : accepté, écran vidé, base sans client', r3.success === true && vide(e3) && clientDe(id) === 'NULL', JSON.stringify({ e3, base: clientDe(id) }));
        ok('[retirer] le bouton redevient « ASSOCIER UN CLIENT », « RETIRER » disparaît', b3.bouton === 'ASSOCIER UN CLIENT' && b3.retirer === null, JSON.stringify(b3));
        ok('[retirer] type, net, lignes inchangés ; historiques inchangés', e3.type === avant.type && e3.net === avant.net && e3.lignes === avant.lignes
          && JSON.stringify([await historique(p, C[0].id), await historique(p, C[1].id)]) === JSON.stringify(h0));
      }

      /* cloture : base, ticket, historique */
      const attendu = cas === 'associer' ? C[0] : cas === 'changer' ? C[1] : null;
      const corps = await cloturer(p);
      const base = ligneVente(id);
      ok(`[${cas}] clôture : vente terminée, client en base = ${attendu ? attendu.nom : 'aucun'}`, corps.success !== false && /is_Closed/.test(base) && clientDe(id) === (attendu ? attendu.id : 'NULL'), base);
      const ticket = await texteTicket(p, id);
      const ligneClient = ticket.split('\n').filter((x) => C.some((c) => x.indexOf(c.nom) >= 0));
      ok(`[${cas}] ticket : ${attendu ? 'une ligne porte ' + attendu.nom + ' ' + attendu.prenom + ', aucun autre client' : 'aucun client'}`, ticket.length > 0
        && (attendu ? ligneClient.length === 1 && ligneClient[0].indexOf(attendu.nom) >= 0 && ligneClient[0].indexOf(attendu.prenom) >= 0 : ligneClient.length === 0), JSON.stringify(ligneClient));
      const h = [await historique(p, C[0].id), await historique(p, C[1].id)];
      ok(`[${cas}] historique : la vente chez ${attendu ? attendu.nom : 'aucun client'} seulement`, C.every((c, i) => h[i].includes(id) === (attendu === c)), JSON.stringify(h));
      const bApres = await boutons(p);
      ok(`[${cas}] après la clôture : « ASSOCIER UN CLIENT », pas de « RETIRER », écran client vide`, bApres.bouton === 'ASSOCIER UN CLIENT' && bApres.retirer === null && vide(await ecranVente(p)), JSON.stringify(bApres));
    }

    /* bilan */
    const t = ventes.map(traces);
    for (const k of Object.keys(t[0])) {
      ok(`Bilan : ${k} identiques pour V1, V2, V3`, t[1][k] === t[0][k] && t[2][k] === t[0][k], t.map((x) => x[k]).join('  //  '));
    }
    ok('Bilan : un seul mouvement de caisse par vente', ventes.every((v) => q(`SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${v}'`) === '1'));
    ok('Bilan : stock = avant − 3 × (2 et 3)', stockDe(P[0]) === String(Number(stock0[0]) - 6) && stockDe(P[1]) === String(Number(stock0[1]) - 9), P.map(stockDe).join(',') + ' / ' + stock0.join(','));
    ok('Bilan : C1 porte V1 seule, C2 porte V2 seule, V3 sans client', q(`SELECT IFNULL(GROUP_CONCAT(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_CLIENT_ID = '${C[0].id}'`) === ventes[0]
      && q(`SELECT IFNULL(GROUP_CONCAT(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_CLIENT_ID = '${C[1].id}'`) === ventes[1] && clientDe(ventes[2]) === 'NULL');
    ok('Bilan : aucun compte client créé', q(`SELECT COUNT(*) FROM t_compte_client WHERE lg_CLIENT_ID IN ('${C[0].id}', '${C[1].id}')`) === comptes0);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
