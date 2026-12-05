/* VENTE PAR KIT (05/12/2026), lot 3 : LE KIT DANS L'ECRAN DE VENTE, joue au clavier et a la souris.
 *
 * Jeu d'essai : trois produits (stocks 50, 40 et 3), deux kits crees par le menu (API v1/kits de la session) :
 *   K1 = P0 x 2 + P1 x 3, K2 = P2 x 2 + P0 x 1 ; FORCER_STOCK_VENTE a 0 (stock insuffisant refuse).
 *  A. comptant : code de K1 tape + Entree -> la vente est creee ; une ligne par composant (QD 2 et 3, prix de la fiche),
 *     chacune avec la pastille du kit ; K1 tape de nouveau -> 2 kits (QD 4 et 6) ; « − » puis « + » de la pastille ;
 *     QD d'une ligne de kit tapee sous la part du kit (3 < 4) : refus, ligne inchangee ; P0 tape seul -> MEME ligne
 *     (une ligne par produit, cle un_vente_produit) : QD 5 dont 4 du kit ; K2 ajoute : P2 x2, P0 passe a 6 (deux
 *     pastilles) ; « + » de K2 refuse (stock de P2 : 3 < 4), K2 reste a 1 ; corbeille d'une ligne de kit : message,
 *     rien ne part ; ✕ de K2 : 1er clic « Retirer le kit ? » (rien ne part), 2e clic : K2 retire en entier (P2 retire,
 *     P0 revient a 5) ; « Assurance » refuse (la vente porte un kit) ; refus du serveur (API) : ligne de kit sous sa
 *     part, retiree seule, kit en assurance, 0 kit, 1000 kits ; cloture a l'ecran.
 *     RAPPROCHEMENT : grille = base (lignes, kit_vente, kit_vente_ligne) = ticket (apercu) = calcul (pu fiche x
 *     composant x nombre).
 *     BILAN : stock P0 −5 (4 du kit + 1 hors kit), P1 −6, P2 inchange ; un mouvement de caisse, une recette, un
 *     reglement au net ; kit_vente VENDU (qui, quand, montant = somme de ses parts), aucune trace de K2.
 *  B. carnet : client carnet, K1 x 1 tape, cloture a l'ecran : kit VENDU, stock −2 / −3.
 *  C. assurance : K1 tape -> « Kit non ajouté » (jamais en assurance), aucune ligne, aucune trace.
 *  D. parametre a 0 : K1 tape -> rien n'est ajoute (comme un code inconnu) ; kit/ajouter refuse par le serveur ;
 *     kit deja dans une vente puis parametre a 0 : cloture refusee.
 * Base de travail seulement. Lancement seul :
 *   BASE=http://localhost:17090/prestige node src/test/e2e/kit/test-vente-kit-0512.js
 */
const K = require('./commun-kit');
const { L, A, q, exec, ok, vues } = K;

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

(async () => {
  let sess = null;
  try {
    K.nettoyerKits();
    K.accorderDroits();
    K.parametreKit(1);
    A.parametre('FORCER_STOCK_VENTE', '0');
    A.parametre('KEY_LIGNE_COMPTANT_VO', '0');
    const P = [L.produitSimple(61), L.produitSimple(62), L.produitSimple(63)];
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 40, int_NUMBER = 40 WHERE lg_FAMILLE_ID = '${P[1].id}' AND lg_EMPLACEMENT_ID = '1'`);
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 3, int_NUMBER = 3 WHERE lg_FAMILLE_ID = '${P[2].id}' AND lg_EMPLACEMENT_ID = '1'`);
    const CIP = P.map(L.cip);
    A.ouvrirCaisse();
    const suf = Date.now().toString().slice(-5);
    const K1 = K.PREFIXE + 'V1-' + suf, K2 = K.PREFIXE + 'V2-' + suf;

    sess = await L.connecterEtOuvrirVente();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1366, height: 768 });
    const c1 = await api('POST', '../api/v1/kits', { code: K1, libelle: 'Kit essai un ' + suf, composants: [{ produitId: P[0].id, quantite: 2 }, { produitId: P[1].id, quantite: 3 }] });
    const c2 = await api('POST', '../api/v1/kits', { code: K2, libelle: 'Kit essai deux ' + suf, composants: [{ produitId: P[2].id, quantite: 2 }, { produitId: P[0].id, quantite: 1 }] });
    ok('Préparation : deux kits créés', c1.success && c2.success, JSON.stringify(c1).slice(0, 200) + JSON.stringify(c2).slice(0, 200));
    const stock0 = P.map((x) => A.stock(x));

    /* ======================= A. comptant ======================= */
    const r1 = await taperCode(p, K1);
    const vA = await L.venteCourante(p);
    L.noterVente(vA);
    let g = await grille(p);
    const kitA = g.length && g[0].kits.length ? g[0].kits[0].id : null;
    ok('A1. Code du kit tapé + Entrée : la vente est créée, une ligne par composant (QD 2 et 3), prix de la fiche, part du kit',
      r1.success && !!vA && g.length === 2 && g.every((x) => x.kits.length === 1 && x.kits[0].id === kitA && x.partKits === x.qd && x.montant === x.pu * x.qd)
      && ligneDe(g, P[0]).qd === 2 && ligneDe(g, P[1]).qd === 3 && ligneDe(g, P[0]).pu === P[0].pu && ligneDe(g, P[1]).pu === P[1].pu,
      JSON.stringify(r1).slice(0, 200) + ' ' + JSON.stringify(g));
    ok('A1. Pastille « KIT … ×1 » sur chaque ligne', g.every((x) => x.pastilles.length === 1 && /KIT Kit essai un/.test(x.pastilles[0]) && /×1/.test(x.pastilles[0])),
      g.map((x) => x.pastilles.join('+')).join(' | '));
    ok('A1. Base = grille : lignes, parts du kit, kit_vente EN_COURS ×1',
      lignesBase(vA) === base([ligneAttendue(P[0], 2, K1 + ':2'), ligneAttendue(P[1], 3, K1 + ':3')]) && /\/1\/EN_COURS\//.test(kitsBase(vA)),
      lignesBase(vA) + ' || ' + kitsBase(vA));

    const r2 = await taperCode(p, K1);
    g = await grille(p);
    ok('A2. Le même kit tapé de nouveau : 2 kits, QD 4 et 6, toujours deux lignes', r2.success && g.length === 2
      && ligneDe(g, P[0]).qd === 4 && ligneDe(g, P[1]).qd === 6 && g.every((x) => x.kits[0].nombre === 2 && /×2/.test(x.pastilles[0])), JSON.stringify(g));

    const r3 = await pastille(p, kitA, 'moins');
    g = await grille(p);
    const moins = ligneDe(g, P[1]).qd;
    const r4 = await pastille(p, kitA, 'plus');
    g = await grille(p);
    ok('A3. « − » puis « + » de la pastille : 1 kit (QD 3) puis 2 kits (QD 6)', r3.success && r4.success && moins === 3 && ligneDe(g, P[1]).qd === 6,
      moins + ' ' + JSON.stringify(g));

    const rq = await taperQd(p, ligneDe(g, P[0]).id, 3);
    await p.waitForTimeout(500);
    const msgQd = await vues.texteMessage(p);
    if (msgQd) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(800); }
    g = await grille(p);
    ok('A4. QD de la ligne P0 tapée à 3, sous la part du kit (4) : refus, ligne inchangée', !rq.success && /kit/i.test((rq.msg || '') + msgQd)
      && ligneDe(g, P[0]).qd === 4 && lignesBase(vA).includes(ligneAttendue(P[0], 4, K1 + ':4')), JSON.stringify(rq).slice(0, 200) + ' | ' + msgQd);

    const rLibre = await taperCode(p, CIP[0], '/vente/add/item');
    g = await grille(p);
    ok('A5. P0 tapé seul : la même ligne passe à 5 (une ligne par produit), dont 4 du kit, montant au prix de la fiche',
      rLibre.success && g.length === 2 && ligneDe(g, P[0]).qd === 5 && ligneDe(g, P[0]).partKits === 4 && ligneDe(g, P[0]).montant === 5 * P[0].pu
      && lignesBase(vA).includes(ligneAttendue(P[0], 5, K1 + ':4')), JSON.stringify(rLibre).slice(0, 150) + ' ' + lignesBase(vA));

    const r5 = await taperCode(p, K2);
    g = await grille(p);
    const kitB = ((ligneDe(g, P[2]) || { kits: [{}] }).kits[0] || {}).id;
    ok('A6. K2 ajouté : P2 ×2 (nouvelle ligne), P0 passe à 6 et porte deux pastilles (K1 4, K2 1)', r5.success && !!kitB && g.length === 3
      && ligneDe(g, P[2]).qd === 2 && ligneDe(g, P[0]).qd === 6 && ligneDe(g, P[0]).pastilles.length === 2 && ligneDe(g, P[0]).partKits === 5
      && lignesBase(vA) === base([ligneAttendue(P[0], 6, [K1 + ':4', K2 + ':1'].sort().join(',')), ligneAttendue(P[1], 6, K1 + ':6'), ligneAttendue(P[2], 2, K2 + ':2')]),
      lignesBase(vA));
    const r6 = await pastille(p, kitB, 'plus');
    await p.waitForTimeout(500);
    const msg6 = await vues.texteMessage(p);
    if (msg6) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(800); }
    g = await grille(p);
    ok('A7. « + » sur K2 refusé (stock de P2 : 3, 4 demandées) : message, K2 reste à 1, lignes inchangées', !r6.success && /stock/i.test((r6.msg || '') + msg6)
      && ligneDe(g, P[2]).qd === 2 && ligneDe(g, P[0]).qd === 6, JSON.stringify(r6).slice(0, 200) + ' | ' + msg6);

    let retraits = 0;
    const compteurR = (r) => { if (/\/vente\/(kit\/[^/]+\/retirer|remove\/vno\/item)/.test(r.url())) { retraits++; } };
    p.on('request', compteurR);
    await corbeille(p, ligneDe(g, P[2]).id);
    const toastCorb = await L.toast(p);
    const apresCorb = retraits;
    await pastille(p, kitB, 'retirer', false);
    const arme = await grille(p);
    const apres1 = retraits;
    const rr = await pastille(p, kitB, 'retirer');
    p.off('request', compteurR);
    g = await grille(p);
    ok('A8. Corbeille d\'une ligne de kit : message, rien ne part', apresCorb === 0 && /kit/.test(toastCorb), apresCorb + ' | ' + toastCorb);
    ok('A8. ✕ de K2 : 1er clic « Retirer le kit ? » sans envoi, 2e clic : K2 retiré en entier (P2 retiré, P0 revient à 5)',
      apres1 === 0 && ligneDe(arme, P[2]).retirer && rr && rr.success && retraits === 1 && g.length === 2 && !ligneDe(g, P[2]) && ligneDe(g, P[0]).qd === 5
      && q(`SELECT COUNT(*) FROM kit_vente WHERE id = '${kitB}'`) === '0' && q(`SELECT COUNT(*) FROM kit_vente_ligne WHERE kit_vente_id = '${kitB}'`) === '0',
      JSON.stringify(rr).slice(0, 150) + ' ' + JSON.stringify(g));

    /* passage en assurance refuse par le serveur */
    await p.locator('text=/^\\s*Assurance\\s*$/').filter({ visible: true }).first().click();
    await p.waitForTimeout(2500);
    const msgType = await vues.texteMessage(p);
    if (msgType) { await vues.repondre(p, 'ok').catch(() => {}); }
    await p.waitForTimeout(800);
    ok('A9. « Assurance » refusé tant que la vente porte un kit (message), la vente reste au comptant',
      /kit/i.test(msgType) && q(`SELECT lg_TYPE_VENTE_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${vA}'`) === '1', msgType);
    if (await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #typeVente')[0].getValue()) !== '1') {
      await L.choisirType(p, 'Au comptant', '1').catch(() => {});
      if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); }
    }

    /* refus du serveur, chemins hors ecran */
    const lk = ligneDe(g, P[0]);
    const s1 = await api('POST', '../api/v1/vente/update/item/vno', { itemId: lk.id, qte: 1, qteServie: 1, itemPu: lk.pu, produitId: lk.produit, venteId: vA });
    const s1b = await api('POST', '../api/v1/vente/update/item/vno', { itemId: lk.id, qte: 5, qteServie: 5, itemPu: lk.pu - 100, produitId: lk.produit, venteId: vA });
    const s2 = await api('POST', '../api/v1/vente/remove/vno/item/' + lk.id);
    const s3 = await api('POST', '../api/v1/vente/kit/ajouter', { kitCode: K1, nombre: 1, typeVenteId: '2', venteId: null, natureVenteId: '1' });
    const s4 = await api('POST', '../api/v1/vente/kit/' + kitA + '/nombre?nombre=0');
    const s5 = await api('POST', '../api/v1/vente/kit/ajouter', { kitCode: K1, nombre: 1000, typeVenteId: '1', venteId: vA });
    ok('A10. Serveur : ligne de kit sous sa part, prix changé, retirée seule, kit en assurance, 0 kit, 1000 kits : tout refusé, base inchangée',
      !s1.success && !s1b.success && !s2.success && !s3.success && !s4.success && !s5.success && lignesBase(vA).includes(ligneAttendue(P[0], 5, K1 + ':4'))
      && /\/2\/EN_COURS\//.test(kitsBase(vA)), [s1, s1b, s2, s3, s4, s5].map((x) => (x.msg || x.brut || '').slice(0, 60)).join(' | '));

    /* rapprochement avant cloture : grille = base */
    g = await grille(p);
    const montantGrille = g.reduce((s, x) => s + x.montant, 0);
    const montantKit = 2 * (2 * P[0].pu + 3 * P[1].pu);
    ok('A11. Rapprochement : total de la grille = base = 2 kits au prix de la fiche + P0 libre',
      montantGrille === montantKit + P[0].pu && Number(q(`SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${vA}'`)) === montantGrille,
      montantGrille + ' / ' + (montantKit + P[0].pu));

    const avantA = P.map((x) => A.stock(x));
    const clA = await terminerComptant(p);
    const venteA = L.vente(vA);
    ok('A12. Clôture à l\'écran acceptée', clA.success === true && venteA.statut === 'is_Closed', JSON.stringify(clA).slice(0, 300));
    const kA = kitsBase(vA);
    ok('A13. kit_vente VENDU, 2 kits, montant = somme de ses parts (quantité × prix), vendu par l\'utilisateur, date posée',
      kA === `${K1}/1/2/VENDU/${montantKit}/${A.ADMIN}/date`, kA + ' / attendu ' + `${K1}/1/2/VENDU/${montantKit}/${A.ADMIN}/date`);
    const apresA = P.map((x) => A.stock(x));
    ok('A14. Bilan stock : P0 −5 (4 du kit + 1 libre), P1 −6, P2 inchangé (K2 retiré)', apresA[0] === avantA[0] - 5 && apresA[1] === avantA[1] - 6 && apresA[2] === avantA[2],
      avantA.join('/') + ' -> ' + apresA.join('/'));
    const net = venteA.prix - venteA.remise;
    ok('A15. Bilan caisse : un mouvement, une recette, un règlement, au net', nb(L.mouvements(vA)) === 1 && nb(L.recettes(vA)) === 1 && nb(L.reglements(vA)) === 1
      && L.recettes(vA).startsWith(net + '/'), L.mouvements(vA) + ' | ' + L.recettes(vA) + ' | ' + L.reglements(vA));
    ok('A16. Mouvements de stock : une sortie par ligne (2 lignes)', nb(L.mouvementsStock(vA)) === 2, L.mouvementsStock(vA));
    const t = await L.apercu(p, vA).catch(() => null);
    const tv = await p.evaluate(async (v) => (await fetch('../api/v1/vente/ticket/vno/' + v + '/apercu')).json(), vA);
    const art = tv && tv.tickets && tv.tickets[0] ? L.lireTicket(tv.tickets[0]).articles : [];
    const qteTicket = art.reduce((s, a) => s + (a.quantite || 0), 0), montantTicket = art.reduce((s, a) => s + (a.montant || 0), 0);
    ok('A17. Rapprochement ticket : 2 articles, quantités 5 + 6, montant = base', art.length === 2 && qteTicket === 11 && montantTicket === venteA.prix,
      JSON.stringify(art).slice(0, 400) + (t ? '' : ''));

    /* ======================= B. carnet ======================= */
    const CARNET = A.tiersPayant('KCA', '2');
    await A.clientAssure(api, 'KCAR', [{ tp: CARNET, taux: 100 }]);
    /* client carnet : type de client 2 (la recherche de l'ecran en Carnet ne montre que ceux-la) */
    exec("UPDATE t_client SET lg_TYPE_CLIENT_ID = '2' WHERE lg_CLIENT_ID = '" + L.MARQUE + "-CL-KCAR'");
    await L.nouvelleVente(p);
    await L.choisirType(p, 'Carnet', '3');
    await choisirClientListe(p, 'KCAR');
    await L.saisirBon(p, 1, L.MARQUE + '-BON-K' + suf);
    const avantB = P.map((x) => A.stock(x));
    const rB = await taperCode(p, K1);
    const vB = await L.venteCourante(p);
    L.noterVente(vB);
    g = await grille(p);
    ok('B1. Carnet : kit ajouté (deux lignes portant le kit)', rB.success && g.length === 2 && g.every((x) => x.kits.length === 1), JSON.stringify(rB).slice(0, 200));
    const clB = await terminerCarnet(p);
    ok('B2. Carnet : clôture acceptée, kit VENDU ×1', clB.success === true && new RegExp('^' + K1 + '/1/1/VENDU/' + (2 * P[0].pu + 3 * P[1].pu) + '/').test(kitsBase(vB)),
      JSON.stringify(clB).slice(0, 200) + ' | ' + kitsBase(vB));
    const apresB = P.map((x) => A.stock(x));
    ok('B3. Carnet : stock P0 −2, P1 −3', apresB[0] === avantB[0] - 2 && apresB[1] === avantB[1] - 3, avantB.join('/') + ' -> ' + apresB.join('/'));

    /* ======================= C. assurance ======================= */
    const RO = A.tiersPayant('KRO', '1');
    await A.clientAssure(api, 'KASS', [{ tp: RO, taux: 70 }]);
    await L.nouvelleVente(p);
    await L.passerEnAssurance(p);
    await choisirClientListe(p, 'KASS');
    await taperCode(p, K1, '/vente/kit/chercher');
    await p.waitForTimeout(800);
    const msgC = await vues.texteMessage(p);
    if (msgC) { await vues.repondre(p, 'ok').catch(() => {}); }
    const vC = await L.venteCourante(p);
    ok('C1. Assurance : « Kit non ajouté » (jamais en assurance), aucune vente ni ligne, aucune trace',
      /assurance/i.test(msgC) && !vC && q(`SELECT COUNT(*) FROM kit_vente kv JOIN kit k ON k.id = kv.kit_id WHERE k.code = '${K1}' AND kv.statut = 'EN_COURS'`) === '0', msgC + ' | ' + vC);

    /* ======================= D. parametre a 0 ======================= */
    /* la vente assurance sans article (client seul) est abandonnee : la page est rechargee, comme a la caisse */
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => { const n = window.Ext && window.testextjs && testextjs.app && Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await L.nouvelleVente(p);
    const rD0 = await taperCode(p, K1);
    const vD = await L.venteCourante(p);
    L.noterVente(vD);
    exec("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = 'KEY_VENTE_PAR_KIT'");
    const clD = await terminerComptant(p);
    const msgD = clD.message || clD.msg || '';
    if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); }
    ok('D1. Kit dans la vente puis paramètre à 0 : clôture refusée (motif « désactivée »), vente en cours, stock intact',
      rD0.success && !clD.success && /désactivée/i.test(msgD) && L.vente(vD).statut !== 'is_Closed', JSON.stringify(clD).slice(0, 300));
    await p.evaluate(() => testextjs.app.getController('VenteCtr').refresh());
    await p.waitForTimeout(1500);
    const avantD = P.map((x) => A.stock(x));
    let kitReq = 0;
    const compteurK = (r) => { if (/\/vente\/kit\/ajouter/.test(r.url())) { kitReq++; } };
    p.on('request', compteurK);
    await taperCode(p, K1, '/vente/kit/chercher');
    p.off('request', compteurK);
    const sD = await api('POST', '../api/v1/vente/kit/ajouter', { kitCode: K1, nombre: 1, typeVenteId: '1', venteId: vD });
    ok('D2. Paramètre à 0 : le code du kit n\'ajoute rien (comme un code inconnu), le serveur refuse kit/ajouter',
      kitReq === 0 && !sD.success && /désactivée/.test(sD.msg || '') && P.map((x) => A.stock(x)).join('/') === avantD.join('/'), kitReq + ' | ' + (sD.msg || ''));

    /* ======================= ergonomie ======================= */
    exec("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = 'KEY_VENTE_PAR_KIT'");
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(1200);
      const vis = await p.evaluate(() => { const e = document.querySelector('.vp-kit-pastille .vp-kit-plus'); if (!e) { return null; }
        e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); const x = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { recoit: !!x && (x === e || e.contains(x)), dedans: b.right <= innerWidth && b.bottom <= innerHeight && b.left >= 0 && b.top >= 0 }; });
      const btn = await K.cliquable(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
      ok(`E. ${w}×${h} : « + » de la pastille et « TERMINER LA VENTE » visibles et non recouverts`, vis && vis.recoit && vis.dedans && btn.present && btn.recoit && btn.dedans,
        JSON.stringify(vis) + ' ' + JSON.stringify(btn));
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + (sess ? sess.erreurs.join(' | ') : ''));
  } finally {
    if (sess) {
      L.noterVente(await L.venteCourante(sess.p).catch(() => null));
      await sess.b.close();
    }
    K.nettoyerKits();
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
