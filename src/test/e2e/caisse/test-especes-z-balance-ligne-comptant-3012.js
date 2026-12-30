/* ESPECES DU TICKET Z ET DE LA BALANCE : VENTE ASSURANCE AVEC UN PRODUIT COCHE « COMPTANT », PAYEE EN ESPECES + WAVE.
 *
 * Question du 30/12 (ecart de 1 655 F a capitale, vente du 15/12). La cloture cree deux ventes et partage les deux
 * reglements. Avant le 12/12 (9727cb800), le mouvement de caisse de chaque vente gardait le mode principal « especes »,
 * meme quand tout son reglement etait en Wave : le ticket Z (mouvement) comptait des especes en trop, pas la balance
 * (reglement).
 *  1. Wave couvre toute la vente comptant liee (exemple reel : 1 655 F le 15/12) ;
 *  2. Wave couvre toute la part client de la vente assurance (exemple reel : 3 525 F le 01/12).
 * Vrai chemin : ecran de vente, puis ecrans « Ticket Z » et « Balance Vente/Caisse » lus avant et apres chaque vente.
 *  - bilan : TOTAL ESP du Z et TOTAL ESPECES de la balance augmentent des seules especes donnees ; TOTAL WAVE de la part
 *    Wave ;
 *  - rapprochement : meme variation aux deux ecrans ;
 *  - base : mode du mouvement parmi les reglements de sa vente, montants egaux.
 * Tout est retire a la fin. Lancement seul : node src/test/e2e/caisse/test-especes-z-balance-ligne-comptant-3012.js
 */
const L = require('../ligne-comptant/commun');
const { ok, q, A, vues } = L;

const nombre = (v) => Number(String(v === undefined || v === null ? '' : v).replace(/[^\d-]/g, '')) || 0;
const STOCK = 80;
const RECU = 'doventemanager #contenu #montantRecu';
const EXTRA = 'doventemanager #contenu #montantExtra';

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

const attenteClient = async (p) => {
  await p.waitForTimeout(1500);
  if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
    await p.locator('.x-window:visible .x-btn').filter({ hasText: 'WAVE' }).first().click();
    await p.waitForTimeout(1500);
  }
};
const JJ = q("SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')");

/* libelle du menu lu dans le menu charge : « Ticket Z » s'appelle « Recapitulatif de caisse » a appaul */
const ouvrir = async (p, xtype) => { const [parent, texte] = await p.evaluate((x) => { let t = ['', '']; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === x) { t = [n.parentNode.get('text'), n.get('text')]; } }); return t; }, xtype);
  await vues.ouvrirMenu(p, parent, texte); };
/* totaux lus sur les deux ecrans, pour la journee */
async function lireEcrans(p) {
  await ouvrir(p, 'ticketzmanager');
  await p.waitForSelector('.ticketz-carte, .ticketz-vide', { timeout: 60000 });
  await vues.saisir(p, 'ticketzmanager #dtStart', JJ);
  await vues.saisir(p, 'ticketzmanager #dtEnd', JJ);
  const repZ = p.waitForResponse((r) => /\/caisse\/fetch-tickez/.test(r.url()), { timeout: 60000 });
  await p.click('.ticketz .x-btn:has-text("Afficher")');
  await repZ;
  await p.waitForTimeout(800);
  const z = await p.evaluate(() => { const c = Array.from(document.querySelectorAll('.ticketz-carte')).find((x) => /Total général/.test(x.querySelector('h6').textContent));
    const o = {}; if (c) { c.querySelectorAll('tr').forEach((tr) => { o[tr.children[0].textContent.trim()] = tr.children[1].textContent; }); } return o; });
  await ouvrir(p, 'balancesalecahs');
  await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs #balanceGrid').length > 0, null, { timeout: 30000 });
  await vues.saisir(p, 'balancesalecahs #dtStart', JJ);
  await vues.saisir(p, 'balancesalecahs #dtEnd', JJ);
  const repB = p.waitForResponse((r) => /balancesalecash/.test(r.url()) && !/pdf/.test(r.url()) && r.request().method() === 'GET', { timeout: 180000 });
  await vues.cliquer(p, 'balancesalecahs #rechercher');
  await repB;
  await p.waitForTimeout(1200);
  const b = await p.evaluate(() => { const v = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0]; const c = v && v.getEl() && v.getEl().dom.querySelector('[data-vb="totalEspeces"]'); return c ? c.textContent : '0'; });
  return { zEsp: nombre(z['TOTAL ESP']), zWave: nombre(z['TOTAL WAVE']), bEsp: nombre(b) };
}

(async () => {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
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
  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    await A.clientAssure(api, 'REGL', [{ tp: TP, taux: 70 }]);
    let avant = await lireEcrans(p);
    const CAS = [
      { nom: '1. Wave couvre la vente comptant liée', articles: [[P[3], 1], [P[1], 2], [P[2], 1]], wave: (c, a) => c + Math.round(a / 2 / 5) * 5, toutWave: 'vente comptant liée' },
      { nom: '2. Wave couvre la part client de la vente assurance', articles: [[P[3], 3], [P[1], 1]], wave: (c, a) => a + 200, toutWave: 'vente assurance' }
    ];
    for (const [i, cas] of CAS.entries()) {
      const v = await preparer(p, L.MARQUE + ' REGL', L.MARQUE + '-BON-Z' + i, cas.articles);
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
      const rail = await L.rail(p);
      const net = rail.net.valeur, comptant = rail.comptant.valeur, wave = cas.wave(comptant, net - comptant), esp = net - wave;
      await taper(p, RECU, esp);
      await p.keyboard.press('Enter');
      await vues.attendreMessage(p, 'associer un autre mode', 15000);
      await vues.repondre(p, 'yes');
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid').filter((x) => x.isVisible())[0]; return w && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
      await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /^\s*\d*\s*WAVE\s*$/ }).first().click();
      await attenteClient(p);
      await taper(p, EXTRA, wave);
      await p.keyboard.press('Enter');
      await p.waitForTimeout(500);
      const c = await cloturer(p);
      const liee = L.venteLieeDe(v.id);
      if (liee) { L.noterVente(liee); }
      ok(cas.nom + ' : vente terminée, espèces ' + esp + ' + Wave ' + wave + ' pour ' + comptant + ' de comptant et ' + (net - comptant) + ' de part client', c.corps.success === true && !!liee && c.ecran.mode === '1',
        JSON.stringify({ ecran: c.ecran, msg: c.corps.msg, messages: c.messages }));
      if (!c.corps.success || !liee) { continue; }
      for (const [nom, id] of [['vente assurance', v.id], ['vente comptant liée', liee]]) {
        const r = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(type_regelement, ':', montant) ORDER BY montant DESC), '-') FROM vente_reglement WHERE vente_id = '" + id + "' AND montant > 0");
        const m = q("SELECT GROUP_CONCAT(CONCAT(typeReglementId, ':', montantPaye) SEPARATOR ';') FROM mvttransaction WHERE pkey = '" + id + "'");
        ok(cas.nom + ' : ' + nom + ', mode du mouvement parmi ses règlements et même montant', r.split(',').map((x) => x.split(':')[0]).includes(m.split(':')[0])
          && r.split(',').reduce((t, x) => t + Number(x.split(':')[1]), 0) === Number(m.split(':')[1]), 'règlement ' + r + ' ; mouvement ' + m);
      }
      /* relecture Codex (30/12) : le cas vise est bien celui de l'ecart (vente reglee en totalite en Wave) */
      const cible = cas.toutWave === 'vente assurance' ? v.id : liee;
      const modesCible = q("SELECT GROUP_CONCAT(type_regelement) FROM vente_reglement WHERE montant > 0 AND vente_id = '" + cible + "'");
      ok(cas.nom + ' : jeu exact, la ' + cas.toutWave + ' est réglée en totalité en Wave', modesCible === '10', modesCible);
      /* vente a un seul reglement : le Z affiche le montant du mouvement AVANT arrondi a 5 F (montantRegle) ; l'ecart
         d'arrondi (1 ou 2 F par vente, plus si le prix n'est pas multiple de 5) est lu en base, par mode */
      const arrondi = (mode) => nombre(q("SELECT IFNULL(SUM(m.montantRegle - m.montantPaye), 0) FROM mvttransaction m WHERE m.pkey IN ('" + v.id + "', '" + liee + "') AND m.typeReglementId = '" + mode
        + "' AND (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = m.pkey) = 1"));
      const espZ = esp + arrondi('1'), waveZ = wave + arrondi('10');
      const apres = await lireEcrans(p);
      const d = { zEsp: apres.zEsp - avant.zEsp, bEsp: apres.bEsp - avant.bEsp, zWave: apres.zWave - avant.zWave };
      const detail = JSON.stringify({ avant, apres, variation: d });
      ok(cas.nom + ' : balance, total espèces + ' + esp, d.bEsp === esp, detail);
      ok(cas.nom + ' : ticket Z, TOTAL ESP + ' + espZ + ' et TOTAL WAVE + ' + waveZ + ' (parts données ' + esp + ' et ' + wave + ', à l\'arrondi près)',
        d.zEsp === espZ && d.zWave === waveZ && Math.abs(esp - espZ) < 5 && Math.abs(wave - waveZ) < 5, detail);
      ok(cas.nom + ' : ticket Z et balance varient du même montant d\'espèces', d.zEsp === d.bEsp, d.zEsp + ' / ' + d.bEsp);
      avant = apres;
    }
    ok('Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + s.erreurs.join(' | '));
  } finally {
    L.noterVente(await L.venteCourante(p).catch(() => null));
    await s.b.close();
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
