/* VENTE PAR KIT (05/12/2026) : gestes de l'ecran de vente et lectures en base communs aux tests de la vente par kit
 * (lot 3 : vente ; lot 4 : annulation et modification). Vrai chemin de l'ecran : code tape + Entree, pastille du kit
 * (−, +, ✕), corbeille, QD tapee, cloture au comptant ou en carnet.
 */
const K = require('./commun-kit');
const { L, q, vues } = K;

const nb = (s) => (s === 'aucun' || s === 'aucune' ? 0 : s.split(' ; ').length);

async function taperCode(p, code, attendre) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(code, { delay: 15 });
  const rep = attendre === false ? null : p.waitForResponse((r) => new RegExp(attendre || '/vente/kit/ajouter').test(r.url()), { timeout: 60000 });
  if (rep) { rep.catch(() => {}); }
  await p.keyboard.press('Enter');
  const r = rep ? await rep : null;
  await p.waitForTimeout(1500);
  return r ? r.json().catch(() => ({})) : null;
}
/* lignes de la grille : produit, qd, pu, montant, kits portes (id, nombre, quantite), pastilles affichees */
const grille = (p) => p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => {
  const n = Ext.ComponentQuery.query(g)[0].getView().getNode(r);
  return { id: r.get('lgPREENREGISTREMENTDETAILID'), produit: r.get('lgFAMILLEID'), cip: r.get('intCIP'), qd: r.get('intQUANTITY'), pu: r.get('intPRICEUNITAIR'),
    montant: r.get('intPRICE'), kits: (r.get('kits') || []).map((k) => ({ id: k.kitVenteId, nombre: k.nombre, quantite: k.quantite })), partKits: r.get('quantiteKits') || 0,
    pastilles: n ? Array.from(n.querySelectorAll('.vp-kit-pastille')).map((x) => x.textContent) : [], retirer: !!(n && n.querySelector('.vp-kit-retirer')) };
}), L.GRILLE);
const ligneDe = (g, P) => g.find((x) => x.produit === P.id);
/* clic sur + / − / ✕ de la pastille d'un kit ; attend l'appel si un appel est attendu */
async function pastille(p, kitId, action, attendre) {
  const sel = '.vp-kit-pastille[data-kit="' + kitId + '"] [data-action="' + action + '"]';
  const rep = attendre === false ? null : p.waitForResponse((r) => /\/vente\/kit\/[^/]+\/(nombre|retirer)/.test(r.url()), { timeout: 30000 });
  if (rep) { rep.catch(() => {}); }
  await p.locator(sel).first().click();
  const r = rep ? await rep : null;
  await p.waitForTimeout(r ? 1500 : 700);
  return r ? r.json().catch(() => ({})) : null;
}
async function corbeille(p, detailId) {
  const id = await p.evaluate(([g, d]) => { const gr = Ext.ComponentQuery.query(g)[0]; const r = gr.getStore().getById(d);
    const col = gr.headerCt.getGridColumns().filter((x) => x.xtype === 'actioncolumn')[0]; const c = gr.getView().getCell(r, col);
    c.dom.id = c.dom.id || ('e2e-corb-' + Math.random().toString(36).slice(2)); return c.dom.id; }, [L.GRILLE, detailId]);
  await p.locator('#' + id + ' img').first().click();
  await p.waitForTimeout(900);
}
/* QD d'une ligne tapee dans la grille ; rend la reponse de update/item/vno */
async function taperQd(p, detailId, qte) {
  const id = await p.evaluate(([gq, d]) => { const gr = Ext.ComponentQuery.query(gq)[0]; const r = gr.getStore().getById(d);
    const col = gr.headerCt.getGridColumns().filter((x) => x.dataIndex === 'intQUANTITY')[0]; const c = gr.getView().getCell(r, col);
    c.dom.id = c.dom.id || ('e2e-qd-' + Math.random().toString(36).slice(2)); return c.dom.id; }, [L.GRILLE, detailId]);
  const rep = p.waitForResponse((x) => /update\/item\/vno/.test(x.url()), { timeout: 30000 });
  rep.catch(() => {});
  await p.click('#' + id);
  await p.waitForTimeout(400);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
  await p.keyboard.press('Enter');
  const r = await rep;
  await p.waitForTimeout(1500);
  return r.json().catch(() => ({}));
}
/* base : une entree par ligne (produit/qd/pu/montant) et ses parts de kit (code:quantite:prix) */
const lignesBase = (v) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', d.lg_FAMILLE_ID, d.int_QUANTITY, d.int_PRICE_UNITAIR, d.int_PRICE,
  IFNULL((SELECT GROUP_CONCAT(CONCAT(k.code, ':', l.quantite) ORDER BY k.code) FROM kit_vente_ligne l JOIN kit_vente kv ON kv.id = l.kit_vente_id JOIN kit k ON k.id = kv.kit_id
  WHERE l.lg_PREENREGISTREMENT_DETAIL_ID = d.lg_PREENREGISTREMENT_DETAIL_ID), '-')) ORDER BY d.lg_FAMILLE_ID SEPARATOR ' ; '), 'aucune')
  FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = '${v}'`);
const ligneAttendue = (P, qd, parts) => `${P.id}/${qd}/${P.pu}/${qd * P.pu}/${parts}`;
const base = (lignes) => lignes.sort((a, b) => (a < b ? -1 : 1)).join(' ; ');
const kitsBase = (v) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', k.code, k.version, kv.nombre, kv.statut, kv.montant, IFNULL(kv.vendu_par, '-'), IF(kv.vendu_le IS NULL, '-', 'date'))
  ORDER BY k.code SEPARATOR ' ; '), 'aucun') FROM kit_vente kv JOIN kit k ON k.id = kv.kit_id WHERE kv.lg_PREENREGISTREMENT_ID = '${v}'`);

/* cloture d'une vente carnet a l'ecran : AFFICHER NET, montant recu = net (part client), « TERMINER LA VENTE » */
async function terminerCarnet(p) {
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
  await p.waitForTimeout(2500);
  const m0 = await vues.texteMessage(p);
  if (m0) { console.log('message au net : ' + m0); await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(800); }
  const net = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantNet')[0].getValue()).replace(/\D/g, '')) || 0);
  const recu = await p.evaluate(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0]; return f && !f.readOnly && !f.disabled; });
  if (recu) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.keyboard.press('Tab');
    await p.waitForTimeout(500);
  }
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/assurance/.test(x.url()), { timeout: 120000 });
  rep.catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const x = await Promise.race([rep, (async () => { for (let i = 0; i < 40; i++) { await p.waitForTimeout(1500); const m = await vues.texteMessage(p);
    if (m && !/patienter/i.test(m)) { return { message: m }; } } return { message: 'pas de reponse' }; })()]);
  const corps = x.json ? await x.json().catch(() => ({})) : x;
  await p.waitForTimeout(1200);
  const m = await vues.texteMessage(p);
  if (/imprimer le ticket/i.test(m)) { await vues.repondre(p, 'no'); } else if (m) { await vues.repondre(p, 'ok').catch(() => {}); }
  await p.waitForTimeout(1200);
  return corps;
}

/* client tape puis Entree ; s'il y a une liste, la ligne du client (matricule) est cliquee ; attend le client pose */
async function choisirClientListe(p, nom) {
  const matricule = L.MARQUE + '-' + nom;
  await vues.cliquer(p, 'doventemanager #contenu #clientSearchTextField');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(L.MARQUE + ' ' + nom, { delay: 20 });
  await p.keyboard.press('Enter');
  const ligne = p.locator('.x-window .x-grid-row').filter({ visible: true, hasText: matricule }).first();
  const pose = p.locator('text=(' + matricule + ')').filter({ visible: true }).first();
  await Promise.race([ligne.waitFor({ timeout: 30000 }), pose.waitFor({ timeout: 30000 })]).catch(async (e) => {
    await p.screenshot({ path: process.env.E2E_DEBUG_PNG || 'kit-client.png' }).catch(() => {});
    const t = await p.evaluate(() => Array.from(document.querySelectorAll('.x-window')).filter((w) => w.offsetParent !== null).map((w) => w.innerText.slice(0, 300)).join(' || '));
    throw new Error('client ' + nom + ' introuvable ; fenetres : ' + t + ' ; ' + e.message.slice(0, 80));
  });
  if (await ligne.isVisible().catch(() => false)) { await ligne.click(); }
  await p.waitForFunction(() => !!testextjs.app.getController('VenteCtr').getClient(), null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  for (let i = 0; i < 3 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(500); }
}

/* cloture d'une vente au comptant a l'ecran : net, montant recu tape, « TERMINER LA VENTE », ticket refuse */
async function terminerComptant(p) {
  await p.waitForTimeout(1500);
  const net = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantNet')[0].getValue()).replace(/\D/g, '')));
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
    if (saisi === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(500);
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 120000 });
  rep.catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const x = await Promise.race([rep, (async () => { for (let i = 0; i < 40; i++) { await p.waitForTimeout(1500); const m = await vues.texteMessage(p);
    if (m && !/patienter/i.test(m)) { return { message: m }; } } return { message: 'pas de reponse' }; })()]);
  const corps = x.json ? await x.json().catch(() => ({})) : x;
  corps.net = net;
  await p.waitForTimeout(1200);
  const m = await vues.texteMessage(p);
  if (/imprimer le ticket/i.test(m)) { await vues.repondre(p, 'no'); }
  await p.waitForTimeout(1200);
  return corps;
}

/* lot 4 : ventes terminees, modification, vente close a l'ecran */
/* « Ventes terminées » : recherche par reference ; rend l'id DOM de la ligne */
async function chercherVente(p, id, ref) {
  await L.ouvrirEcran(p, 'ventemanager');
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  await p.waitForTimeout(1200);
  await vues.cliquer(p, 'ventemanager #query');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(ref, { delay: 20 });
  await p.keyboard.press('Enter');
  await p.waitForFunction((v) => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0], s = g.getStore();
    return !s.isLoading() && s.findExact('lgPREENREGISTREMENTID', v) >= 0; }, id, { timeout: 60000 });
  await p.waitForTimeout(800);
  return p.evaluate((v) => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0], s = g.getStore();
    return g.getView().getNode(s.getAt(s.findExact('lgPREENREGISTREMENTID', v))).id; }, id);
}
/* « Modifier » une vente close : motif choisi, la copie s'ouvre dans l'ecran de vente ; rend l'id de la copie */
async function modifier(p, id, ref) {
  const ligne = await chercherVente(p, id, ref);
  await p.locator(`#${ligne} img[data-qtip="Modifier"]`).filter({ visible: true }).first().click();
  await vues.choisirMotif(p);
  await p.waitForFunction((v) => { const c = testextjs.app.getController('VenteCtr'); return c.current && c.current.lgPREENREGISTREMENTID
    && c.current.lgPREENREGISTREMENTID !== v && Ext.ComponentQuery.query('doventemanager #btnCloture').some((x) => x.isVisible(true)); }, id, { timeout: 60000 });
  await p.waitForTimeout(2000);
  const copie = await L.venteCourante(p);
  L.noterVente(copie);
  return copie;
}
/* vente faite a l'ecran : codes tapes (kits ou CIP), cloture au comptant ; rend { id, ref } */
async function vendre(p, codes) {
  await L.nouvelleVente(p);
  for (const c of codes) {
    await taperCode(p, c.code, c.kit ? undefined : '/vente/add/item|/vente/add/vno');
  }
  const id = await L.venteCourante(p);
  L.noterVente(id);
  const cl = await terminerComptant(p);
  return { id, ref: L.vente(id).ref, cloture: cl };
}

module.exports = { chercherVente, modifier, vendre, nb, taperCode, grille, ligneDe, pastille, corbeille, taperQd, lignesBase, ligneAttendue, base, kitsBase, terminerCarnet, choisirClientListe, terminerComptant };
