/* DEMANDE DU 12/12 (POINT 3) : VENTE ASSURANCE (A CREDIT DU TIERS-PAYANT) VALIDEE AVEC DEUX REGLEMENTS.
 *
 * Par l'ecran (compte de test, 1280 x 600), client d'essai a un tiers-payant (70 %), articles tapes par leur CIP avec
 * leur quantite, « AFFICHER NET A PAYER », puis :
 *  A. especes + WAVE : especes tapees sous la part client, Entree, « associer un autre mode » : Oui, WAVE ; part Wave
 *     confirmee (Entree), billet tendu = part especes + 500 (monnaie) ; « TERMINER LA VENTE » ;
 *  B. WAVE + ORANGE : mode WAVE choisi dans la liste des modes, « Associer un autre paiement mobile », ORANGE ; part Wave
 *     tapee, le complement passe en Orange ; « TERMINER LA VENTE ».
 * Controles, pour chaque vente :
 *  - rapprochement : part client et part du tiers-payant a l'ecran = base (vente, ligne tiers-payant) = ticket ;
 *    parts des deux modes saisies a l'ecran = reglements en base (une ligne par mode, montants) = ticket ;
 *    part client + part tiers-payant = total des lignes ; part tiers-payant = 70 % (a 1 F pres) ;
 *  - bilan avant / apres : stock de chaque produit - quantite vendue, un seul mouvement de caisse (montant = part
 *    client), recettes = part client, deux reglements, une ligne tiers-payant, aucune dette, rien d'autre ;
 *  - aucune erreur JavaScript, aucune fenetre du navigateur.
 * Tout est retire a la fin (audits/commun.js). Lancement seul : node src/test/e2e/vente/test-assurance-deux-reglements-1212.js
 */
const L = require('../ligne-comptant/commun');
const { ok, q, A, vues } = L;

const nombre = (v) => Number(String(v === undefined || v === null ? '' : v).replace(/[^\d-]/g, '')) || 0;
const STOCK = 80;

async function fermerMessages(p) {
  const vus = [];
  for (let i = 0; i < 4; i++) {
    const t = await vues.texteMessage(p).catch(() => '');
    if (!t) { break; }
    vus.push(t);
    await vues.repondre(p, /imprimer le ticket/i.test(t) ? 'no' : 'ok').catch(() => {});
    await p.waitForTimeout(500);
  }
  return vus;
}
/* article par son CIP dans la liste, quantite, Entree */
async function ajouter(p, produit, qte) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(produit.cip, { delay: 40 });
  await p.waitForSelector('.x-boundlist-item:visible', { timeout: 20000 });
  await p.locator('.x-boundlist-item:visible').filter({ hasText: produit.cip }).first().click();
  await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 15000 }).catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #qtyField');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(assurance|item|vno)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
  await fermerMessages(p);
}
async function taper(p, requete, montant) {
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, requete);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(montant), { delay: 40 });
    await p.waitForTimeout(300);
    if (nombre(await p.evaluate((r) => Ext.ComponentQuery.query(r)[0].getValue(), requete)) === montant) { return; }
  }
}
const RECU = 'doventemanager #contenu #montantRecu';
const EXTRA = 'doventemanager #contenu #montantExtra';

/* vente assurance preparee jusqu'au net affiche ; renvoie l'identifiant et le rail */
async function preparer(p, client, bon, articles) {
  await L.nouvelleVente(p);
  await L.passerEnAssurance(p);
  await L.choisirClient(p, client);
  await L.saisirBon(p, 1, bon);
  for (const [produit, qte] of articles) { await ajouter(p, produit, qte); }
  const id = await L.venteCourante(p);
  L.noterVente(id);
  /* « AFFICHER NET A PAYER » ; un clic perdu (bouton pas encore actif apres le dernier ajout) est redonne une fois */
  for (let essai = 0; essai < 2; essai++) {
    const net = p.waitForResponse((x) => /\/vente\/net\/assurance/.test(x.url()), { timeout: 20000 });
    await fermerMessages(p);
    await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
    if (await net.then(() => true, () => false)) { break; }
  }
  await p.waitForTimeout(1200);
  await fermerMessages(p);
  return { id, rail: await L.rail(p) };
}
async function cloturer(p) {
  const ecran = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'), e = c.getMontantExtra(), r = c.getMontantRecu();
    return { mode: c.getVnotypeReglement().getValue(), extraMode: c.extraModeReglementId || null, extra: e && e.isVisible(true) ? Number(e.getValue()) || 0 : 0,
      recu: Number(r.getValue()) || 0, monnaie: Number(String((Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldset] [xtype=container] #montantRemis')[0] || { getValue: () => 0 }).getValue()).replace(/\D/g, '')) || 0 }; });
  const demande = p.waitForRequest((r) => /\/vente\/cloturer\/(assurance|vno)/.test(r.url()), { timeout: 60000 }).then((r) => JSON.parse(r.postData() || '{}')).catch(() => null);
  const rep = p.waitForResponse((r) => /\/vente\/cloturer\/(assurance|vno)/.test(r.url()), { timeout: 120000 });
  rep.catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const x = await Promise.race([rep, new Promise((res) => setTimeout(() => res(null), 60000))]);
  const corps = x ? await x.json().catch(() => ({})) : { success: false, msg: 'pas de clôture demandée' };
  await p.waitForTimeout(1000);
  const messages = await fermerMessages(p);
  return { ecran, corps, demande: await Promise.race([demande, new Promise((res) => setTimeout(() => res(null), 1000))]), messages };
}

/* ---- lectures en base ---- */
const reglements = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(type_regelement, ':', montant) ORDER BY CAST(type_regelement AS UNSIGNED)), '-') FROM vente_reglement WHERE vente_id = '" + id + "'");
const mouvements = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(IFNULL(typeReglementId, '-'), ':', montant, ':', montantPaye, ':', montantCredit) SEPARATOR ' ; '), '-') FROM mvttransaction WHERE pkey = '" + id + "'");
const recettes = (id) => Number(q("SELECT IFNULL(SUM(int_AMOUNT), 0) FROM t_recettes WHERE str_REF_FACTURE = '" + id + "'"));
const nbRecettes = (id) => q("SELECT COUNT(*) FROM t_recettes WHERE str_REF_FACTURE = '" + id + "'");
const partTpBase = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(int_PERCENT, ':', int_PRICE)), '-') FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
const libelleMode = (m) => q("SELECT str_NAME FROM t_type_reglement WHERE lg_TYPE_REGLEMENT_ID = '" + m + "'");

/* ticket de la vente (apercu de reedition) : toutes les lignes en texte */
async function ticket(p, id) {
  const t = await L.apercu(p, id).catch(() => null);
  const tickets = t && t.tickets ? t.tickets : (t && t.blocs ? [t] : []);
  if (!tickets.length) { return { lignes: [], brut: JSON.stringify(t).slice(0, 300) }; }
  const lignes = [];
  for (const b of [].concat(...tickets.map((x) => x.blocs || []))) { for (const e of b.elements) { lignes.push([e.a, e.b, e.c, e.d].filter((x) => x !== undefined && x !== null && x !== '').join(' ')); } }
  return { lignes, brut: '' };
}
/* dernier nombre d'une ligne du ticket (montant en fin de ligne, separateurs de milliers compris) */
const dernierNombre = (l) => { const m = String(l).match(/(\d[\d\s\u00a0\u202f.]*?)\s*(F\s*CFA|FCFA|F)?\s*$/); return m ? nombre(m[1]) : null; };
/* une ligne du ticket porte le libelle (mot cle) et le montant */
const ticketPorte = (tk, motCle, montant) => tk.lignes.some((l) => new RegExp(motCle, 'i').test(l) && dernierNombre(l) === montant);

async function controler(p, nom, v, attendu, produits) {
  const { id, rail } = v;
  const net = rail.net.valeur, tpEcran = rail.montantTp;
  const vente = L.vente(id);
  const total = Number(q("SELECT IFNULL(SUM(int_PRICE), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'"));
  /* la part client en base n'est pas arrondie ; le net affiche, les reglements, la caisse et le ticket le sont a 5 F
   * (constat preexistant du 12/12, hors du perimetre) : ecart < 5 admis, le reste est controle au franc pres */
  ok(nom + ' : vente close, part client en base = écran (' + net + ', arrondi à 5 F), part client + part tiers-payant = total des lignes',
    vente.statut === 'is_Closed' && !vente.annulee && Math.abs(vente.partClient - net) < 5 && net % 5 === 0 && vente.partClient + tpEcran === total, JSON.stringify(vente) + ' tp ' + tpEcran + ' total ' + total);
  ok(nom + ' : ligne tiers-payant 70 %, part = écran = 70 % du total (à 1 F près)', partTpBase(id) === '70:' + tpEcran && Math.abs(tpEcran - total * 0.7) <= 1,
    partTpBase(id) + ' écran ' + tpEcran + ' ; 70 % = ' + total * 0.7);
  const attenduRegl = Object.keys(attendu).sort((x, y) => Number(x) - Number(y)).map((m) => m + ':' + attendu[m]).join(',');
  ok(nom + ' : règlements en base = parts saisies à l\'écran (' + attenduRegl + '), somme = part client', reglements(id) === attenduRegl
    && Object.values(attendu).reduce((s, x) => s + x, 0) === net, reglements(id));
  const mvt = mouvements(id);
  ok(nom + ' : un seul mouvement de caisse, montant payé = part client', mvt.split(' ; ').length === 1 && Number(mvt.split(':')[2]) === net, mvt);
  ok(nom + ' : recettes = part client', recettes(id) === net, recettes(id) + ' (' + nbRecettes(id) + ' ligne(s))');
  ok(nom + ' : aucune dette (part client réglée)', L.dettes(id) === 'aucune', L.dettes(id));
  const ecarts = produits.filter(([pr, qte]) => A.stock(pr) !== STOCK - qte);
  ok(nom + ' : stock de chaque produit - quantité vendue, sorti une seule fois', ecarts.length === 0
    && L.mouvementsStock(id).split(' ; ').length === produits.length, produits.map(([pr, qte]) => A.stock(pr) + '/' + (STOCK - qte)).join(' ') + ' ; ' + L.mouvementsStock(id));
  const tk = await ticket(p, id);
  const manque = Object.keys(attendu).filter((m) => !ticketPorte(tk, libelleMode(m).split(/\s+/)[0], attendu[m]));
  ok(nom + ' : ticket : chaque mode avec son montant (' + Object.keys(attendu).map((m) => libelleMode(m) + ' ' + attendu[m]).join(', ') + ')', tk.lignes.length > 0 && manque.length === 0,
    'manque ' + manque.join(',') + ' ; ' + tk.lignes.join(' | ').slice(0, 2500) + tk.brut);
  ok(nom + ' : ticket : part du tiers-payant (' + tpEcran + ') et part client (' + net + ')', tk.lignes.some((l) => dernierNombre(l) === tpEcran)
    && tk.lignes.some((l) => dernierNombre(l) === net), tk.lignes.join(' | ').slice(0, 600));
}

(async () => {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '0');
  A.parametre('KEY_PRIX_REF_CAISSE', '0');
  const TP = A.tiersPayant('RG', '1');
  const HORS = " AND f.int_PRICE BETWEEN 1000 AND 9000 AND IFNULL(f.is_scheduled, 0) = 0 AND f.int_CIP REGEXP '^[0-9]{6,8}$'"
    + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)';
  const P = [30, 31, 32, 33].map((r) => { const x = A.produit(r, STOCK, HORS); x.cip = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + x.id + "'"); return x; });
  A.ouvrirCaisse();
  const s = await A.connecter();
  const { p, api } = s;
  await p.setViewportSize({ width: 1280, height: 600 });
  await p.context().route(/\/api\/v1\/vente\/ticket\/vo\/[^/]+$/, (r) => r.abort());
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    await A.clientAssure(api, 'REGL', [{ tp: TP, taux: 70 }]);
    const client = L.MARQUE + ' REGL';
    ok('Jeu d\'essai : quatre produits de prix différents, client à un tiers-payant 70 %', new Set(P.map((x) => x.pu)).size === 4, P.map((x) => x.cip + ':' + x.pu).join(' '));

    /* A. especes + WAVE */
    const artA = [[P[0], 2], [P[1], 3]];
    const vA = await preparer(p, client, L.MARQUE + '-BON-RGA', artA);
    const netA = vA.rail.net.valeur, waveA = Math.round(netA / 3 / 5) * 5;
    await taper(p, RECU, netA - waveA);
    await p.keyboard.press('Enter');
    await vues.attendreMessage(p, 'associer un autre mode', 15000);
    await vues.repondre(p, 'yes');
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid')[0]; return w && w.isVisible() && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
    await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /^\s*\d*\s*WAVE\s*$/ }).first().click();
    await p.waitForTimeout(1500);
    if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
      await p.locator('.x-window:visible .x-btn').filter({ hasText: 'WAVE' }).first().click();
      await p.waitForTimeout(1500);
    }
    await taper(p, EXTRA, waveA);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(500);
    await taper(p, RECU, netA - waveA + 500);
    await p.keyboard.press('Tab');
    await p.waitForTimeout(800);
    const cA = await cloturer(p);
    ok('A. Espèces + Wave : écran (espèces ' + (netA - waveA) + ' + 500 tendus, Wave ' + waveA + '), monnaie 500 affichée, vente terminée',
      cA.corps.success === true && cA.ecran.mode === '1' && cA.ecran.extraMode === '10' && cA.ecran.extra === waveA && cA.ecran.monnaie === 500,
      JSON.stringify({ ecran: cA.ecran, corps: cA.corps.msg, messages: cA.messages, reglementsEnvoyes: cA.demande && cA.demande.reglements }));
    if (cA.corps.success) { await controler(p, 'A', vA, { 1: netA - waveA, 10: waveA }, artA); }

    /* B. WAVE + ORANGE */
    const artB = [[P[2], 2], [P[3], 1], [P[0], 4]];
    const vB = await preparer(p, client, L.MARQUE + '-BON-RGB', artB);
    const netB = vB.rail.net.valeur, waveB = Math.round(netB * 0.6 / 5) * 5;
    await vues.choisir(p, 'doventemanager #typeReglement', 'WAVE');
    await p.waitForTimeout(1500);
    if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
      await p.locator('.x-window:visible .x-btn').filter({ hasText: 'WAVE' }).first().click();
      await p.waitForTimeout(1500);
    }
    const bouton = await p.evaluate(() => { const b = Ext.ComponentQuery.query('doventemanager #contenu #btnExtraMode')[0]; return !!b && b.isVisible(true); });
    ok('B. Mode WAVE choisi : le bouton « Associer un autre paiement mobile » est proposé en vente assurance', bouton);
    if (bouton) {
      await vues.cliquer(p, 'doventemanager #contenu #btnExtraMode');
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid').filter((x) => x.isVisible())[0]; return w && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
      await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /ORANGE/ }).first().click();
      await p.waitForTimeout(1500);
      if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
        await p.locator('.x-window:visible .x-btn').filter({ hasText: 'ORANGE' }).first().click();
        await p.waitForTimeout(1500);
      }
      await taper(p, RECU, waveB);
      await p.keyboard.press('Tab');
      await p.waitForTimeout(800);
      const cB = await cloturer(p);
      ok('B. Wave + Orange : écran (Wave ' + waveB + ', Orange ' + (netB - waveB) + '), vente terminée, deux règlements envoyés',
        cB.corps.success === true && cB.ecran.mode === '10' && cB.ecran.extraMode === '7' && cB.ecran.extra === netB - waveB
        && !!cB.demande && (cB.demande.reglements || []).length === 2,
        JSON.stringify({ ecran: cB.ecran, corps: cB.corps.msg, messages: cB.messages, reglementsEnvoyes: cB.demande && cB.demande.reglements }));
      if (cB.corps.success) { await controler(p, 'B', vB, { 7: netB - waveB, 10: waveB }, artB.slice(0, 2).concat([[P[0], 6]])); }
    }
    /* E. contre-verification Codex (12/12) : Wave + Orange en assurance, parts incoherentes -> refus a l'ecran, comme au
     *    comptant (deux parts > 0, somme = net) ; aucune cloture, aucun reglement, aucun mouvement */
    if (bouton) {
      const artE = [[P[1], 1], [P[2], 1]];
      const vE = await preparer(p, client, L.MARQUE + '-BON-RGE', artE);
      const netE = vE.rail.net.valeur;
      await vues.choisir(p, 'doventemanager #typeReglement', 'WAVE');
      await p.waitForTimeout(1500);
      if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
        await p.locator('.x-window:visible .x-btn').filter({ hasText: 'WAVE' }).first().click();
        await p.waitForTimeout(1500);
      }
      await vues.cliquer(p, 'doventemanager #contenu #btnExtraMode');
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid').filter((x) => x.isVisible())[0]; return w && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
      await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /ORANGE/ }).first().click();
      await p.waitForTimeout(1500);
      if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
        await p.locator('.x-window:visible .x-btn').filter({ hasText: 'ORANGE' }).first().click();
        await p.waitForTimeout(1500);
      }
      /* l'ecran complete lui-meme la part du second mode (net - part principale) : une somme differente du net ne se
       * saisit pas ; reste la part principale a 0, que le comptant refuse (deux parts > 0) */
      for (const [cas, wave] of [['E. part Wave à 0 (Orange complétée au net ' + netE + ')', 0]]) {
        await taper(p, RECU, wave);
        await p.keyboard.press('Tab');
        await p.waitForTimeout(800);
        const cE = await cloturer(p);
        const etatE = q("SELECT CONCAT_WS('|', str_STATUT, (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID), (SELECT COUNT(*) FROM mvttransaction m WHERE m.pkey = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '" + vE.id + "'");
        ok(cas + ' : clôture refusée à l\'écran (« somme des deux modes »), vente non close, aucun règlement ni mouvement',
          cE.corps.success !== true && !cE.demande && etatE === 'is_Process|0|0' && cE.messages.some((m) => /somme des deux modes/i.test(m)),
          JSON.stringify({ ecran: cE.ecran, corps: cE.corps.msg, messages: cE.messages, envoye: cE.demande && cE.demande.reglements, base: etatE }));
      }
    }
    /* F. contre-verification Codex (12/12) : ligne cochee « C » + Wave + Orange (Orange > Wave, Orange couvre la ligne
     *    comptant) : la cloture cree la vente comptant liee et repartit les reglements ; chaque vente : somme de ses
     *    reglements = montant paye de son mouvement, mode du mouvement parmi ses reglements ; total des deux = parts saisies */
    if (bouton) {
      A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
      const artF = [[P[3], 1], [P[1], 2], [P[2], 1]];
      const vF = await preparer(p, client, L.MARQUE + '-BON-RGF', artF);
      await L.cocher(p, P[3].cip, true);
      await p.waitForTimeout(1500);
      await fermerMessages(p);
      for (let essai = 0; essai < 2; essai++) {
        const net = p.waitForResponse((x) => /\/vente\/net\/assurance/.test(x.url()), { timeout: 20000 });
        await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
        if (await net.then(() => true, () => false)) { break; }
      }
      await p.waitForTimeout(1200);
      await fermerMessages(p);
      const railF = await L.rail(p);
      const netF = railF.net.valeur, waveF = 500;
      await vues.choisir(p, 'doventemanager #typeReglement', 'WAVE');
      await p.waitForTimeout(1500);
      if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
        await p.locator('.x-window:visible .x-btn').filter({ hasText: 'WAVE' }).first().click();
        await p.waitForTimeout(1500);
      }
      await vues.cliquer(p, 'doventemanager #contenu #btnExtraMode');
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid').filter((x) => x.isVisible())[0]; return w && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
      await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /ORANGE/ }).first().click();
      await p.waitForTimeout(1500);
      if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
        await p.locator('.x-window:visible .x-btn').filter({ hasText: 'ORANGE' }).first().click();
        await p.waitForTimeout(1500);
      }
      await taper(p, RECU, waveF);
      await p.keyboard.press('Tab');
      await p.waitForTimeout(800);
      const cF = await cloturer(p);
      const lieeF = L.venteLieeDe(vF.id);
      if (lieeF) { L.noterVente(lieeF); }
      ok('F. Ligne « C » + Wave ' + waveF + ' + Orange ' + (netF - waveF) + ' : vente terminée, vente comptant liée créée', cF.corps.success === true && !!lieeF,
        JSON.stringify({ rail: railF, ecran: cF.ecran, corps: cF.corps.msg, messages: cF.messages, envoye: cF.demande && cF.demande.reglements, liee: lieeF }));
      if (cF.corps.success && lieeF) {
        const somme = (r) => r === '-' ? 0 : r.split(',').reduce((s, x) => s + Number(x.split(':')[1]), 0);
        const modes = (r) => r === '-' ? [] : r.split(',').map((x) => x.split(':')[0]);
        const parMode = {};
        for (const id of [vF.id, lieeF]) {
          const r = reglements(id);
          const m = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(IFNULL(typeReglementId, '-'), ':', montantPaye) SEPARATOR ';'), '-') FROM mvttransaction WHERE pkey = '" + id + "'");
          const [modeMvt, paye] = m.split(':');
          ok('F. ' + (id === vF.id ? 'vente assurance' : 'vente comptant liée') + ' : un mouvement, montant payé = somme de ses règlements, mode du mouvement parmi ses règlements',
            m.indexOf(';') < 0 && Number(paye) === somme(r) && modes(r).indexOf(modeMvt) >= 0, 'règlements ' + r + ' ; mouvement ' + m);
          for (const x of (r === '-' ? [] : r.split(','))) { const [k, v] = x.split(':'); parMode[k] = (parMode[k] || 0) + Number(v); }
        }
        ok('F. Total des règlements des deux ventes = parts saisies (Wave ' + waveF + ', Orange ' + (netF - waveF) + ')', parMode['10'] === waveF && parMode['7'] === netF - waveF, JSON.stringify(parMode));
      }
      A.parametre('KEY_LIGNE_COMPTANT_VO', '0');
    }
    /* C. carnet (non-regression, decision du 12/12 : rien ne change) : mode WAVE, pas de second mode mobile */
    /* tiers payant carnet (type 2) ; une base sans modele de ce type (providence) copie un tiers payant d'assurance */
    const TPC = q("SELECT COUNT(*) FROM t_tiers_payant WHERE lg_TYPE_TIERS_PAYANT_ID = '2' AND str_STATUT = 'enable'") !== '0' ? A.tiersPayant('RC', '2') : A.tiersPayant('RC', '1', "lg_TYPE_TIERS_PAYANT_ID = '2'");
    await A.clientAssure(api, 'REGLC', [{ tp: TPC, taux: 100 }]);
    /* la recherche d'une vente carnet ne propose que les clients de type 2 (ClientServiceImpl.findClientAssurance) */
    A.exec("UPDATE t_client SET lg_TYPE_CLIENT_ID = '2' WHERE lg_CLIENT_ID = '" + L.MARQUE + "-CL-REGLC'");
    await L.nouvelleVente(p);
    await L.choisirType(p, 'Carnet', '3');
    /* le bouton ne depend que du type de vente : une base sans carnet reel (providence) ne trouve pas le client
     * d'essai ; on ferme le message et on controle le bouton sans client ni article */
    const clientCarnet = await require('../kit/vente-kit').choisirClientListe(p, 'REGLC').then(() => true, async () => {
      await fermerMessages(p);
      /* fenetre de recherche des clients restee ouverte : fermee par sa croix */
      for (const croix of await p.locator('.x-window:visible .x-tool-close').all()) { await croix.click().catch(() => {}); }
      await p.waitForTimeout(800);
      return false;
    });
    if (clientCarnet) {
      await ajouter(p, P[1], 1);
      L.noterVente(await L.venteCourante(p));
    }
    await vues.choisir(p, 'doventemanager #typeReglement', 'WAVE');
    await p.waitForTimeout(1500);
    if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
      await p.locator('.x-window:visible .x-btn').filter({ hasText: 'WAVE' }).first().click().catch(() => {});
      await p.waitForTimeout(1500);
    }
    const boutonCarnet = await p.evaluate(() => { const b = Ext.ComponentQuery.query('doventemanager #contenu #btnExtraMode')[0]; return !!b && b.isVisible(true); });
    ok('C. Carnet, mode WAVE : pas de bouton « Associer un autre paiement mobile » (inchangé)', !boutonCarnet);

    /* D. comptant WAVE + ORANGE (non-regression) : client d'essai associe, deux reglements, un mouvement */
    const cree = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: 'ZZREGLD', strLASTNAME: L.MARQUE + 'REGLD', strADRESSE: '', lgTYPECLIENTID: '6', consentSms: 'false' });
    const choisirClientLambda = async () => {
      if (!(await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible())))) { return; }
      await p.evaluate(() => { const g = Ext.ComponentQuery.query('clientLambda #lambdaClientGrid')[0]; const st = g.getStore();
        st.getProxy().extraParams = Ext.apply(st.getProxy().extraParams || {}, { query: 'ZZREGLD' }); st.load(); });
      const ligne = p.locator('.x-window:visible .x-grid-row').filter({ hasText: 'ZZREGLD' }).first();
      await ligne.waitFor({ timeout: 20000 });
      await ligne.locator('.x-action-col-icon').first().click();
      await p.waitForTimeout(1500);
      await fermerMessages(p);
    };
    const stockAvantD = A.stock(P[3]);
    await L.nouvelleVente(p);
    await ajouter(p, P[3], 2);
    const idD = await L.venteCourante(p);
    L.noterVente(idD);
    const netD = await p.evaluate(() => { const x = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return x ? Number(x.montantNet) : 0; });
    const waveD = Math.round(netD * 0.4 / 5) * 5;
    await vues.choisir(p, 'doventemanager #typeReglement', 'WAVE');
    await p.waitForTimeout(1500);
    await choisirClientLambda();
    const boutonD = await p.evaluate(() => { const b = Ext.ComponentQuery.query('doventemanager #contenu #btnExtraMode')[0]; return !!b && b.isVisible(true); });
    ok('D. Comptant, mode WAVE : le bouton « Associer un autre paiement mobile » est proposé', !!cree.data && boutonD, JSON.stringify(cree).slice(0, 200));
    if (boutonD) {
      await vues.cliquer(p, 'doventemanager #contenu #btnExtraMode');
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid').filter((x) => x.isVisible())[0]; return w && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
      await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /ORANGE/ }).first().click();
      await p.waitForTimeout(1500);
      await choisirClientLambda();
      await taper(p, RECU, waveD);
      await p.keyboard.press('Tab');
      await p.waitForTimeout(800);
      const cD = await cloturer(p);
      ok('D. Comptant Wave + Orange : vente terminée, deux règlements envoyés (Wave ' + waveD + ', Orange ' + (netD - waveD) + ')',
        cD.corps.success === true && cD.ecran.mode === '10' && cD.ecran.extraMode === '7' && !!cD.demande && (cD.demande.reglements || []).length === 2,
        JSON.stringify({ ecran: cD.ecran, corps: cD.corps.msg, messages: cD.messages, reglementsEnvoyes: cD.demande && cD.demande.reglements }));
      ok('D. Règlements en base = écran (7:' + (netD - waveD) + ',10:' + waveD + '), un mouvement de caisse = net, recettes = net, stock - 2',
        reglements(idD) === '7:' + (netD - waveD) + ',10:' + waveD && mouvements(idD).split(' ; ').length === 1 && Number(mouvements(idD).split(':')[2]) === netD
        && recettes(idD) === netD && A.stock(P[3]) === stockAvantD - 2, reglements(idD) + ' ; ' + mouvements(idD) + ' ; ' + recettes(idD) + ' ; stock ' + A.stock(P[3]));
    }
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', s.erreurs.length === 0 && dialogues.length === 0, s.erreurs.concat(dialogues).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + s.erreurs.join(' | '));
  } finally {
    L.noterVente(await L.venteCourante(p).catch(() => null));
    await s.b.close();
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
