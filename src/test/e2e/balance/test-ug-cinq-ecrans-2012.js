/* UNITES GRATUITES : REGLAGE « UG : DEDUITES / COMPTEES » DANS LES CINQ ECRANS DE CHIFFRE (conception validee le 20/12,
 * docs/notices/CONCEPTION_UG_2012.md).
 *
 * Quand le site a KEY_CHECK_UG = 1, la valeur des unites gratuites vendues au comptant est enregistree avec la vente
 * (mvttransaction.montantttcug) et retiree du chiffre. Un bouton a deux positions, visible seulement si le parametre
 * vaut 1, permet de voir le chiffre complet (« comptées ») ; la position par defaut (« déduites ») garde les chiffres
 * d'avant. Ecrans : Balance Vente/Caisse2, Tableau bord pharmacien, Statistique sur TVA2, Rapport activité, Ticket Z.
 *
 * Jeu d'essai, par l'ecran de vente (base de copie du poste, compte e2e, caisse ouverte), KEY_CHECK_UG passe a 1 le temps
 * du test (remis a la fin), stock UG pose sur trois articles :
 *   V1 : P1 (TVA 0) x 3, stock UG 2          -> 2 UG (UG sur une ligne, quantite > 1, plafond du stock UG)
 *   V2 : P2 (TVA 18) x 2 + P1 x 1            -> UG sur deux taux (P1 : ce qui reste de son stock UG)
 *   V3 : P3 (TVA 0) x 2, aucune UG           -> part UG 0
 *   V4 : P2 x 1                              -> UG restantes de P2
 * Part UG attendue de chaque vente : somme des min(stock UG avant la vente, quantite) x prix unitaire, lue en base avant
 * chaque vente ; comparee a mvttransaction.montantttcug et aux lignes (int_UG).
 *
 * Bilan avant / apres, jour du test, par les clics (periode, « rechercher », puis le bouton UG, puis second clic) :
 *   - « déduites »  : variation = ventes du test - part UG ;
 *   - « comptées »  : variation = ventes du test (chiffre complet) ;
 *   - second clic   : retour a la position d'ouverture, memes chiffres qu'avant le clic.
 * Reponses du 20/12 :
 *   - Ticket Z : « comptées » a l'ouverture (le Z se rapproche de l'argent encaisse), le bouton enfonce passe en
 *     « déduites » (deduireUg) ; l'apercu le dit ; impression et envois restent le vrai Z ;
 *   - TVA : calcul non touche ; en « déduites », la part UG n'est retiree que du taux 0 (defaut connu, verifie tel
 *     quel) ; le « Montant TTC » du rapport d'activite, somme des taux de la TVA, suit la TVA.
 * Ecrans de chiffre : chaque demande porte avecUg=true / false ; l'impression en « comptées » aussi, avec « UG
 * COMPTÉES » au titre.
 * Bouton cache quand KEY_CHECK_UG = 0. Ergonomie des cinq ecrans (bouton affiche) a 1280 x 600, 1366 x 768, 1920 x 1080.
 * Nettoyage : ventes du test, stocks et parametres remis (audits/commun.js).
 * Lancement seul : DB_TEST=capitale E2E_BASE_LIBRE=1 BASE=... node src/test/e2e/balance/test-ug-cinq-ecrans-2012.js
 * Sortie : 0 OK, 1 echec, 3 incomplet (contenu d'un PDF de servlet illisible sur le domaine).
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const vues = require('../outils/vues');
const ERGO = require('../outils/ergonomie-ecran');
const ENV_E2E = require('../outils/poste');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { ok, q } = C;

const d0 = new Date();
const JOUR = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
const FR = JOUR.split('-').reverse().join('/');
const N = (x) => Math.round(Number(String(x === undefined || x === null ? '' : x).replace(/[^\d-]/g, '')) || 0);
const TMP = path.join(ENV_E2E.TMP, 'ug-cinq-ecrans-2012'); fs.mkdirSync(TMP, { recursive: true });
const nombres = (t) => (t.match(/\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+/g) || []).map((x) => Number(x.replace(/[^\d]/g, '')));
const nonVerifies = [];

/* ---------------------------------------------------------------- ecran de vente (meme chemin que caisse/test-paiement-mixte-1911.js) */
async function fermerMessages(p) {
  for (let i = 0; i < 4; i++) {
    const t = await vues.texteMessage(p).catch(() => '');
    if (!t) { break; }
    await vues.repondre(p, /imprimer le ticket/i.test(t) ? 'no' : 'ok').catch(() => {});
    await p.waitForTimeout(500);
  }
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
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
  await fermerMessages(p);
}
const stockUg = (pr) => N(q("SELECT IFNULL(int_UG, 0) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + pr.id + "' AND lg_EMPLACEMENT_ID = '1'"));
/* vente au comptant, especes, montant exact ; rend l'identifiant, le net et la part UG attendue */
async function vente(p, lignesVente) {
  let attendu = 0;
  const restant = new Map();
  for (const [pr, qte] of lignesVente) {
    if (!restant.has(pr.id)) { restant.set(pr.id, stockUg(pr)); }
    const ug = Math.min(restant.get(pr.id), qte);
    restant.set(pr.id, restant.get(pr.id) - ug);
    attendu += ug * pr.pu;
  }
  await L.nouvelleVente(p);
  for (const [pr, qte] of lignesVente) { await ajouter(p, pr, qte); }
  const id = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').getCurrent(); return c ? c.lgPREENREGISTREMENTID : null; });
  if (id) { C.etat.ventes.push(id); }
  const net = await p.evaluate(() => { const x = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return x ? Number(x.montantNet) : 0; });
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    if (N(await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue())) === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(500);
  const rep = p.waitForResponse((r) => /\/vente\/cloturer\/vno/.test(r.url()), { timeout: 120000 });
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const corps = await (await rep).json().catch(() => ({}));
  await p.waitForTimeout(1000);
  await fermerMessages(p);
  return { id, net, attendu, ok: corps.success === true, msg: corps.msg || '' };
}

/* ---------------------------------------------------------------- les cinq ecrans */
const lireReponse = async (r) => { try { return await r.json(); } catch (e) { return {}; } };
/* valeur du parametre booleen nom de la demande (adresse ou corps JSON / formulaire) ; absent = false */
function paramDe(r, nom) {
  const u = new URL(r.url());
  if (u.searchParams.has(nom)) { return u.searchParams.get(nom) === 'true'; }
  const corps = r.request().postData() || '';
  try { const j = JSON.parse(corps); if (j && j[nom] !== undefined) { return String(j[nom]) === 'true'; } } catch (e) { /* formulaire */ }
  const m = corps.match(new RegExp('(?:^|&)' + nom + '=([^&]*)'));
  return m ? m[1] === 'true' : false;
}
/* position par defaut et parametre de l'autre position : « déduites » / avecUg (ecrans de chiffre) ; Ticket Z
   (reponse du 20/12) : « comptées » / deduireUg */
const ECRANS = [
  { cle: 'balance', nom: 'Balance', xtype: 'balancesalecahs', libelle: 'Balance Vente/Caisse2', lancer: '#rechercher', defaut: 'deduites', param: 'avecUg',
    api: (r) => /balancesalecash\?/.test(r.url()) && r.request().method() === 'GET' && r.url().includes('dtStart=' + JOUR),
    /* contre-verification Codex 3.4 : chiffres lus dans le tableau affiche (ligne TOTAL de la ventilation), la reponse
       est comparee a part */
    lire: async (p) => p.evaluate(() => { const v = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0].getEl().dom;
      const t = v.querySelector('table.vb-table'); const n = (x) => Math.round(Number(String(x || '').replace(/[^\d-]/g, '')) || 0);
      const l = t ? Array.from(t.querySelectorAll('tr')).find((tr) => tr.querySelector('td.vb-lib') && /^TOTAL$/i.test(tr.querySelector('td.vb-lib').textContent.trim())) : null;
      const c = l ? l.querySelectorAll('td') : null;
      return { ttc: c ? n(c[2].textContent) : 0, net: c ? n(c[4].textContent) : 0 }; }),
    reponse: (j) => ({ ttc: N(j.metaData && j.metaData.montantTTC), net: N(j.metaData && j.metaData.montantNet) }) },
  { cle: 'tableau', nom: 'Tableau de bord', xtype: 'tableauPhama', libelle: 'Tableau bord pharmacien', lancer: '#rechercher', defaut: 'deduites', param: 'avecUg',
    api: (r) => r.url().includes('/api/v1/tableau-board/tableau') && r.url().includes('dtStart=' + JOUR),
    lire: async (p) => p.evaluate((fr) => { const l = Ext.ComponentQuery.query('tableauPhama #tableauBoardGrid')[0].getStore().getRange().find((y) => y.get('dateOperation') === fr);
      return { canet: l ? Math.round(Number(String(l.get('Ca net')).replace(/[^\d-]/g, '')) || 0) : 0 }; }, FR) },
  { cle: 'tva', nom: 'TVA', xtype: 'tvastat', libelle: 'Statistique sur TVA2', lancer: '#rechercher', defaut: 'deduites', param: 'avecUg',
    api: (r) => r.url().includes('/api/v3/tvas') && r.url().includes('dtStart=' + JOUR),
    lire: async (p) => p.evaluate(() => Ext.ComponentQuery.query('tvastat #tvaGrid')[0].getStore().getRange()
      .reduce((o, y) => { o['t' + Math.round(Number(y.get('TAUX')) || 0)] = Math.round(Number(y.get('Total TTC')) || 0); return o; }, {})) },
  { cle: 'recap', nom: 'Rapport d\'activité', xtype: 'recap', libelle: 'Rapport activité', lancer: '#rechercher', defaut: 'deduites', param: 'avecUg',
    api: (r) => r.url().includes('/api/v1/recap/dashboard'),
    lire: async (p) => p.evaluate(() => { const t = Ext.ComponentQuery.query('recap #cartesRecap')[0].getEl().dom;
      const v = (lib) => { const l = Array.from(t.querySelectorAll('#panelCa tr')).find((tr) => tr.children[0] && tr.children[0].textContent.trim() === lib); return l ? Math.round(Number(l.children[1].textContent.replace(/[^\d-]/g, '')) || 0) : 0; };
      return { ttc: v('Montant TTC'), net: v('Montant net') }; }) },
  { cle: 'z', nom: 'Ticket Z', xtype: 'ticketzmanager', libelle: 'Ticket Z', lancer: '#afficher', defaut: 'comptees', param: 'deduireUg',
    api: (r) => /\/caisse\/fetch-tickez/.test(r.url()),
    lire: async (p) => p.evaluate(() => { const c = Array.from(Ext.ComponentQuery.query('ticketzmanager #recap')[0].getEl().dom.querySelectorAll('.ticketz-carte')).find((k) => k.querySelector('h6').textContent.trim() === 'Total général');
      const l = c ? Array.from(c.querySelectorAll('tr')).find((tr) => tr.children[0].textContent.trim() === "CHIFFRE D'AFFAIRES TOTAL GLOBAL") : null;
      return { ca: l ? Math.round(Number(l.children[1].textContent.replace(/[^\d-]/g, '')) || 0) : 0 }; }) }
];

(async () => {
  C.ouvrirCaisse();
  C.parametre('KEY_CHECK_UG', '1');
  const HORS = "AND IFNULL(f.is_scheduled, 0) = 0 AND IFNULL(f.is_sensible, 0) = 0 AND f.int_CIP REGEXP '^[0-9]{6,8}$'"
    + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1";
  const TAUX = (t) => " AND f.lg_CODE_TVA_ID IN (SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = " + t + ")";
  const P1 = C.produit(3, 50, HORS + TAUX(0));
  const P2 = C.produit(3, 50, HORS + TAUX(18) + " AND f.int_PRICE <> " + P1.pu);
  const P3 = C.produit(7, 50, HORS + TAUX(0) + " AND f.lg_FAMILLE_ID <> '" + P1.id + "' AND f.int_PRICE NOT IN (" + P1.pu + ", " + P2.pu + ")");
  for (const pr of [P1, P2, P3]) { pr.cip = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + pr.id + "'"); }
  C.exec("UPDATE t_famille_stock SET int_UG = 2 WHERE lg_FAMILLE_ID = '" + P1.id + "' AND lg_EMPLACEMENT_ID = '1';"
    + " UPDATE t_famille_stock SET int_UG = 3 WHERE lg_FAMILLE_ID = '" + P2.id + "' AND lg_EMPLACEMENT_ID = '1';"
    + " UPDATE t_famille_stock SET int_UG = 0 WHERE lg_FAMILLE_ID = '" + P3.id + "' AND lg_EMPLACEMENT_ID = '1'");

  const sess = await C.connecter();
  const { p, erreurs } = sess;
  const ctx = p.context();
  await ctx.route(/\/api\/v1\/vente\/ticket\//, (r) => r.abort());
  const menuDe = (id) => p.evaluate((x) => { let t = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === x) { t = [n.parentNode.get('text'), n.get('text')]; } }); return t; }, id);
  const visible = (sel) => p.waitForFunction((s) => Ext.ComponentQuery.query(s).some((x) => x.rendered && x.isVisible(true)), sel, { timeout: 60000 });
  const ouvrir = async (e) => {
    const m = await menuDe(e.xtype);
    if (!m) { throw new Error('menu ' + e.libelle + ' absent du volet'); }
    await vues.ouvrirMenu(p, m[0], e.libelle);
    await visible(e.xtype + ' ' + e.lancer);
    await p.waitForTimeout(1000);
  };
  const periode = async (e) => {
    const unique = await p.evaluate((x) => { const f = Ext.ComponentQuery.query(x + ' #dtEnd')[0]; return !!(f && f.champPeriode && f.champPeriode.isVisible(true)); }, e.xtype);
    if (unique) { await vues.saisirPeriode(p, e.xtype + ' #dtEnd', FR, FR); } else {
      await vues.saisir(p, e.xtype + ' #dtEnd', FR);
      await vues.saisir(p, e.xtype + ' #dtStart', FR);
      await vues.saisir(p, e.xtype + ' #dtEnd', FR);
    }
    if (e.cle === 'tableau' && await p.evaluate(() => { const m = Ext.ComponentQuery.query('tableauPhama #monthly')[0]; return !!(m && m.getValue()); })) { await vues.cliquer(p, 'tableauPhama #monthly'); }
  };
  /* une lecture : clic sur sel (lancer ou bouton UG), reponse attendue, chiffres de l'ecran */
  const lire = async (e, sel) => {
    const rep = p.waitForResponse((r) => e.api(r), { timeout: 300000 });
    await vues.cliquer(p, e.xtype + ' ' + sel);
    const r = await rep;
    const j = await lireReponse(r);
    await p.waitForTimeout(1200);
    const chiffres = await e.lire(p, j);
    if (e.reponse) { ok(`${e.nom} : écran = réponse du serveur (${paramDe(r, e.param) ? e.param + '=true' : 'par défaut'})`, JSON.stringify(chiffres) === JSON.stringify(e.reponse(j)), JSON.stringify([chiffres, e.reponse(j)])); }
    return { autre: paramDe(r, e.param), url: r.url().replace(/^.*\?/, '') + ' ' + (r.request().postData() || '').slice(0, 160), chiffres };
  };
  const bouton = (e) => p.evaluate((x) => { const b = Ext.ComponentQuery.query(x + ' #basculeUg')[0]; return b ? { visible: b.isVisible(true), texte: b.getText ? b.getText() : '', presse: !!b.pressed } : null; }, e.xtype);
  /* impression de la position courante : adresse demandee, PDF lu dans la session (comme le test des paires) */
  const imprimer = async (e) => {
    const sel = e.cle === 'z' ? '#apercu' : '#imprimer';
    const demandes = [];
    const surRequete = (r) => { if (/BalancePdfServlet|TvaServlet|\/pdf\?|\/pdf\/|tickez|ticketz/i.test(r.url()) && r.resourceType() !== 'xhr') { demandes.push(r.url()); } };
    ctx.on('request', surRequete);
    const [pg] = await Promise.all([ctx.waitForEvent('page', { timeout: 120000 }), vues.cliquer(p, e.xtype + ' ' + sel)]);
    if (e.cle === 'z') {
      await pg.waitForFunction(() => document.body && /Période/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => {});
      const texte = await pg.evaluate(() => document.body.innerText).catch(() => '');
      const url = pg.url();
      ctx.off('request', surRequete);
      await pg.close().catch(() => {});
      return { url, statut: 200, texte, nombres: nombres(texte) };
    }
    const t0 = Date.now();
    while (!demandes.length && Date.now() - t0 < 30000) { await p.waitForTimeout(200); }
    ctx.off('request', surRequete);
    await pg.close().catch(() => {});
    const url = demandes[0] || '';
    const r = url ? await p.evaluate(async (u) => { const x = await fetch(u); const a = new Uint8Array(await x.arrayBuffer()); let s = '';
      for (let i = 0; i < a.length; i += 8192) { s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); }
      return { statut: x.status, b64: btoa(s) }; }, url) : { statut: 0, b64: '' };
    const f = path.join(TMP, e.cle + '.pdf');
    fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
    let texte = '';
    try { texte = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (x) { texte = ''; }
    return { url, statut: r.statut, texte, nombres: nombres(texte) };
  };

  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    ok('Jeu varié : trois articles (TVA 0 avec UG, TVA 18 avec UG, TVA 0 sans UG), prix différents', P1.pu !== P2.pu && P2.pu !== P3.pu && P1.pu !== P3.pu,
      JSON.stringify([P1, P2, P3].map((x) => [x.cip, x.pu])));

    /* 1. avant les ventes : chaque ecran dans ses deux positions (contre-verification Codex 3.1 : chaque position
       est comparee a sa propre reference, des UG deja presentes dans la journee ne faussent pas le bilan) */
    const avantPos = { deduites: {}, comptees: {} };
    for (const e of ECRANS) {
      await ouvrir(e);
      await periode(e);
      avantPos[e.defaut][e.cle] = await lire(e, e.lancer);
      const b = await bouton(e);
      if (b && b.visible) {
        avantPos[e.defaut === 'deduites' ? 'comptees' : 'deduites'][e.cle] = await lire(e, '#basculeUg');
        await lire(e, '#basculeUg');
      }
    }
    const defautDe = (cle) => ECRANS.find((x) => x.cle === cle).defaut;
    /* reference d'un ecran dans une position (celle par defaut si l'autre n'a pas pu etre lue : ancien code) */
    const ref = (position, cle) => (avantPos[position][cle] || avantPos[defautDe(cle)][cle]).chiffres;
    const avant = avantPos.deduites;

    /* 2. ventes par l'ecran */
    const ventes = [];
    ventes.push(await vente(p, [[P1, 3]]));
    ventes.push(await vente(p, [[P2, 2], [P1, 1]]));
    ventes.push(await vente(p, [[P3, 2]]));
    ventes.push(await vente(p, [[P2, 1]]));
    ok('Jeu d\'essai : quatre ventes au comptant clôturées par l\'écran', ventes.every((v) => v.ok && v.id), JSON.stringify(ventes.map((v) => [v.net, v.attendu, v.msg])));
    const ids = "'" + ventes.map((v) => v.id).join("','") + "'";
    const enregistre = (id) => N(q("SELECT IFNULL(SUM(montantttcug), 0) FROM mvttransaction WHERE pkey = '" + id + "'"));
    const lignesUg = (id) => N(q("SELECT IFNULL(SUM(int_UG * int_PRICE_UNITAIR), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'"));
    ok('Base : part UG enregistrée de chaque vente = min(stock UG, quantité) x prix ; = UG des lignes', ventes.every((v) => enregistre(v.id) === v.attendu && lignesUg(v.id) === v.attendu),
      ventes.map((v) => `attendu ${v.attendu} / enregistré ${enregistre(v.id)} / lignes ${lignesUg(v.id)}`).join(' | '));
    ok('Jeu varié : parts UG non nulles sur deux taux, une vente sans UG', ventes[0].attendu > 0 && ventes[1].attendu > 0 && ventes[2].attendu === 0,
      ventes.map((v) => v.attendu).join(' / '));
    ok('Bilan : un mouvement par vente, montant = net', ventes.every((v) => q("SELECT CONCAT(COUNT(*), ':', IFNULL(SUM(montant), 0)) FROM mvttransaction WHERE pkey = '" + v.id + "'") === '1:' + v.net),
      ventes.map((v) => q("SELECT CONCAT(COUNT(*), ':', IFNULL(SUM(montant), 0)) FROM mvttransaction WHERE pkey = '" + v.id + "'")).join(' | '));
    const totalVentes = N(q('SELECT SUM(int_PRICE) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + ids + ')'));
    const totalUg = ventes.reduce((s, v) => s + v.attendu, 0);
    const parTaux = {}; const ugParTaux = {};
    q('SELECT valeurTva, SUM(int_PRICE), SUM(int_UG * int_PRICE_UNITAIR) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (' + ids + ') GROUP BY valeurTva')
      .split('\n').filter(Boolean).forEach((l) => { const [t, m, u] = l.split('\t'); parTaux['t' + N(t)] = N(m); ugParTaux['t' + N(t)] = N(u); });
    ok('Base : ventes du test = somme des nets ; UG réparties par taux = part totale', totalVentes === ventes.reduce((s, v) => s + v.net, 0)
      && Object.values(ugParTaux).reduce((s, x) => s + x, 0) === totalUg && ugParTaux.t18 > 0 && ugParTaux.t0 > 0, JSON.stringify({ totalVentes, totalUg, parTaux, ugParTaux }));
    /* variation attendue par chiffre, selon la position. TVA (reponse du 20/12 : ne pas toucher) : en « déduites », la
       part UG n'est retiree que du taux 0 (defaut connu) ; le « Montant TTC » du rapport d'activite, somme des taux
       de la TVA, suit la TVA ; son « Montant net » suit la balance. */
    const attendu = (e, k, comptees) => {
      if (comptees) { return e.cle === 'tva' ? (parTaux[k] || 0) : totalVentes; }
      if (e.cle === 'tva') { return (parTaux[k] || 0) - (k === 't0' ? (ugParTaux.t0 || 0) : 0); }
      if (e.cle === 'recap' && k === 'ttc') { return totalVentes - (ugParTaux.t0 || 0); }
      return totalVentes - totalUg;
    };

    /* 3. apres les ventes : position par defaut, autre position (clic), retour (second clic) */
    const pos = { deduites: {}, comptees: {} };
    const apres = pos.deduites, comptees = pos.comptees;
    const LIB = { deduites: 'UG déduites', comptees: 'UG comptées' };
    for (const e of ECRANS) {
      const autre = e.defaut === 'deduites' ? 'comptees' : 'deduites';
      await ouvrir(e);
      await periode(e);
      const d = await lire(e, e.lancer);
      pos[e.defaut][e.cle] = d;
      const b0 = await bouton(e);
      ok(`${e.nom} : bouton visible (KEY_CHECK_UG = 1), « ${LIB[e.defaut]} » à l'ouverture`, !!b0 && b0.visible && !b0.presse && b0.texte === LIB[e.defaut], JSON.stringify(b0));
      ok(`${e.nom} : la recherche par défaut porte ${e.param}=false`, d.autre === false, d.url);
      if (b0 && b0.visible) {
        const c = await lire(e, '#basculeUg');
        pos[autre][e.cle] = c;
        const b1 = await bouton(e);
        ok(`${e.nom} : clic sur le bouton, « ${LIB[autre]} », nouvelle recherche ${e.param}=true`, c.autre === true && b1.presse && b1.texte === LIB[autre], c.url + ' ' + JSON.stringify(b1));
        /* edition de la position « comptées » (ecrans de chiffre) ; Z : apercu en « déduites » */
        const imp = await imprimer(e);
        const lisible = imp.statut === 200 && imp.texte.trim() !== '';
        const marque = e.cle === 'z' ? /UG déduites/ : /UG COMPT[ÉE]ES/i;
        const demandeOk = e.cle === 'z' ? true : new RegExp('[?&]avecUg=true(&|$)').test(imp.url);
        if (!lisible && /Servlet/.test(imp.url) && imp.statut === 404) {
          nonVerifies.push(e.nom + ' PDF');
          console.log(`NON VÉRIFIÉ  ${e.nom} : contenu du PDF (servlet introuvable sur ce domaine) ; demande : ${imp.url.replace(/^.*\?/, '')}`);
          ok(`${e.nom} : impression demandée en « ${LIB[autre]} » (avecUg=true)`, demandeOk, imp.url.replace(/^.*\?/, ''));
        } else {
          const valeurs = Object.values(c.chiffres).filter((x) => x > 0);
          if (e.cle === 'balance') {
            /* contre-verification Codex 3.3 : sur une meme ligne du PDF, brut TTC, remise et net TTC se suivent, et
               brut - remise = net (une seule occurrence d'un nombre ne suffit plus) */
            const lt = imp.texte.split('\n').find((l) => { const nt = nombres(l); return nt.some((x, i) => x === c.chiffres.ttc && nt[i + 2] === c.chiffres.net && x - nt[i + 1] === nt[i + 2]); }) || '';
            ok('Balance : PDF « UG comptées », une même ligne porte brut TTC ' + c.chiffres.ttc + ', remise et net TTC ' + c.chiffres.net + ' (brut − remise = net)', lt !== '', lt.replace(/\s+/g, ' ') || imp.texte.slice(0, 300).replace(/\s+/g, ' '));
          }
          ok(`${e.nom} : ${e.cle === 'z' ? 'aperçu' : 'impression'} en « ${LIB[autre]} » : ${e.cle === 'z' ? '' : 'avecUg=true, '}mention « ${LIB[autre]} », chiffres = écran`,
            demandeOk && lisible && marque.test(imp.texte) && valeurs.every((x) => imp.nombres.includes(x)),
            imp.url.replace(/^.*\?/, '').slice(0, 200) + ' ; ' + imp.texte.split('\n').filter((l) => /UG|Période|PERIODE|Du /i.test(l)).slice(0, 3).join(' | ') + ' ; ' + JSON.stringify(valeurs));
        }
        const r = await lire(e, '#basculeUg');
        const b2 = await bouton(e);
        ok(`${e.nom} : second clic, retour à « ${LIB[e.defaut]} » (${e.param}=false), mêmes chiffres qu'avant le clic`, r.autre === false && !b2.presse && b2.texte === LIB[e.defaut]
          && JSON.stringify(r.chiffres) === JSON.stringify(d.chiffres), JSON.stringify([r.chiffres, d.chiffres]));
      }
      /* bilan avant / apres, chiffre par chiffre, dans les deux positions */
      for (const position of ['deduites', 'comptees']) {
        const lu = pos[position][e.cle];
        const r0 = ref(position, e.cle);
        const cles = Array.from(new Set(Object.keys(r0).concat(lu ? Object.keys(lu.chiffres) : [], e.cle === 'tva' ? Object.keys(parTaux) : [])));
        const ecarts = cles.filter((k) => ((lu ? lu.chiffres[k] || 0 : NaN) - (r0[k] || 0)) !== attendu(e, k, position === 'comptees'))
          .map((k) => `${k} : ${r0[k] || 0} -> ${lu ? lu.chiffres[k] || 0 : '?'} (attendu +${attendu(e, k, position === 'comptees')})`);
        ok(`Bilan ${e.nom}, « ${LIB[position]} » : variation = ventes du test${position === 'deduites' ? ' - part UG' + (e.cle === 'tva' ? ' du taux 0 (défaut connu, décision du 20/12)' : e.cle === 'recap' ? ' (TTC : comme la TVA)' : '') : ' (chiffre complet)'}`,
          !!lu && ecarts.length === 0, ecarts.join(' | ') || JSON.stringify(lu && lu.chiffres));
      }
    }
    /* rapprochement entre ecrans, en variation */
    const v = (p0, cle, k) => (p0[cle] ? p0[cle].chiffres[k] || 0 : NaN) - (ref(p0 === comptees ? 'comptees' : 'deduites', cle)[k] || 0);
    const vTva = (p0) => Object.keys(Object.assign({}, ref(p0 === comptees ? 'comptees' : 'deduites', 'tva'), p0.tva ? p0.tva.chiffres : {})).reduce((t, k) => t + v(p0, 'tva', k), 0);
    const resume = (p0) => ECRANS.map((e) => e.cle + ' ' + (p0[e.cle] ? JSON.stringify(p0[e.cle].chiffres) : '?')).join(' | ');
    ok('Rapprochement « UG déduites » : balance (TTC, net) = tableau de bord = rapport d\'activité (net) = Ticket Z en « déduites »',
      [v(apres, 'balance', 'net'), v(apres, 'tableau', 'canet'), v(apres, 'recap', 'net'), v(apres, 'z', 'ca')].every((x) => x === v(apres, 'balance', 'ttc')), resume(apres));
    ok('Rapprochement « UG déduites » : TVA (total) = rapport d\'activité (TTC) ; écart connu avec la balance = UG des taux > 0 (décision du 20/12 : ne pas toucher)',
      vTva(apres) === v(apres, 'recap', 'ttc') && vTva(apres) - v(apres, 'balance', 'ttc') === totalUg - (ugParTaux.t0 || 0),
      `TVA ${vTva(apres)} ; rapport TTC ${v(apres, 'recap', 'ttc')} ; balance ${v(apres, 'balance', 'ttc')} ; UG taux > 0 ${totalUg - (ugParTaux.t0 || 0)}`);
    ok('Rapprochement « UG comptées » : balance = tableau de bord = TVA = rapport d\'activité = Ticket Z = ventes du test',
      [v(comptees, 'balance', 'ttc'), v(comptees, 'balance', 'net'), v(comptees, 'tableau', 'canet'), vTva(comptees), v(comptees, 'recap', 'ttc'), v(comptees, 'recap', 'net'), v(comptees, 'z', 'ca')].every((x) => x === totalVentes),
      'ventes ' + totalVentes + ' ; ' + resume(comptees));
    ok('Rapprochement « comptées » − « déduites » = part UG enregistrée (base) : balance, tableau de bord, rapport (net), Ticket Z',
      [['balance', 'ttc'], ['balance', 'net'], ['tableau', 'canet'], ['recap', 'net'], ['z', 'ca']].every(([c, k]) => comptees[c] && apres[c] && comptees[c].chiffres[k] - apres[c].chiffres[k] === totalUg),
      'UG ' + totalUg + ' ; ' + resume(comptees));
    fs.writeFileSync(path.join(TMP, 'valeurs.json'), JSON.stringify({ jour: JOUR, ventes, totalVentes, totalUg, parTaux, ugParTaux, avant: avantPos, apres, comptees }, null, 1));

    /* 3 bis. bascule pendant un calcul de la balance (contre-verification Codex 1.1, reproduite par Codex) : la
       reponse de la recherche est retardee de 4 s, le bouton UG est clique pendant ce temps ; a la fin, l'ecran doit
       montrer les chiffres de la position affichee par le bouton */
    {
      const eB = ECRANS[0];
      await ouvrir(eB);
      await periode(eB);
      const demandes = [];
      const retarderReq = async (route) => { const rq = route.request(); demandes.push(new URL(rq.url()).searchParams.get('avecUg') === 'true'); await new Promise((ok2) => setTimeout(ok2, 4000)); await route.continue(); };
      await p.route(/\/api\/v1\/balance\/balancesalecash\?/, retarderReq);
      await vues.cliquer(p, eB.xtype + ' #rechercher');
      await p.waitForTimeout(800);
      await vues.cliquer(p, eB.xtype + ' #basculeUg');
      await p.waitForTimeout(500);
      await p.waitForFunction(() => { const st = Ext.ComponentQuery.query('balancesalecahs #balanceGrid')[0].getStore(); const r = Ext.ComponentQuery.query('balancesalecahs #rechercher')[0];
        return !st.isLoading() && !r.disabled; }, null, { timeout: 60000 });
      await p.waitForTimeout(6000);
      await p.waitForFunction(() => !Ext.ComponentQuery.query('balancesalecahs #balanceGrid')[0].getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(1500);
      await p.unroute(/\/api\/v1\/balance\/balancesalecash\?/, retarderReq);
      const bF = await bouton(eB);
      const chiffresF = await eB.lire(p);
      const attenduF = bF.presse ? comptees.balance.chiffres : apres.balance.chiffres;
      ok('Balance : clic sur « UG » pendant un calcul : la dernière recherche porte la position du bouton, l\'écran montre ses chiffres',
        demandes.length >= 2 && demandes[demandes.length - 1] === bF.presse && JSON.stringify(chiffresF) === JSON.stringify(attenduF),
        JSON.stringify({ demandes, bouton: bF, ecran: chiffresF, attendu: attenduF }));
      if (bF.presse) { await lire(eB, '#basculeUg'); }
    }

    /* 4. ergonomie des cinq ecrans, bouton affiche */
    for (const e of ECRANS) {
      await ouvrir(e);
      await ERGO.controler(p, ok, { racine: e.xtype, libelle: e.libelle });
      const b = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x + ' #basculeUg')[0]; if (!c || !c.isVisible(true)) { return null; }
        const r = c.getEl().dom.getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { dedans: r.right <= window.innerWidth && r.bottom <= window.innerHeight, recouvert: !(el && c.getEl().dom.contains(el)) }; }, e.xtype);
      ok(`${e.nom} : bouton « UG » dans la fenêtre et non recouvert (taille par défaut)`, !!b && b.dedans && !b.recouvert, JSON.stringify(b));
      /* contre-verification Codex 4 : a chaque taille, le bouton reste dans la barre (pas dans un menu de debordement) */
      for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
        await p.setViewportSize({ width: w, height: h });
        await p.waitForTimeout(1200);
        const bt = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x + ' #basculeUg')[0]; if (!c || !c.isVisible(true)) { return { visible: false }; }
          const r = c.getEl().dom.getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { visible: true, dedans: r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight, recouvert: !(el && c.getEl().dom.contains(el)) }; }, e.xtype);
        ok(`[${w}x${h}] ${e.nom} : bouton « UG » visible dans la barre, dans la fenêtre, non recouvert`, bt.visible && bt.dedans && !bt.recouvert, JSON.stringify(bt));
      }
      await p.setViewportSize({ width: 1500, height: 900 });
      await p.waitForTimeout(800);
    }

    /* 5. parametre a 0 : bouton cache */
    C.exec("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = 'KEY_CHECK_UG'");
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && Ext.ComponentQuery.query('navigation')[0], null, { timeout: 120000 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    const reglages = [];
    p.on('response', async (r) => { if (/\/api\/v1\/common\/checkug/.test(r.url())) { reglages.push(await r.json().catch(() => null)); } });
    for (const e of ECRANS) {
      const n0 = reglages.length;
      await ouvrir(e);
      await p.waitForTimeout(1500);
      const b = await bouton(e);
      /* contre-verification Codex 3.5 : le bouton existe, la lecture du reglage a abouti et a rendu false */
      const lus = reglages.slice(n0);
      ok(`${e.nom} : KEY_CHECK_UG = 0, réglage lu (/common/checkug : false), bouton « UG » présent et caché`,
        !!b && !b.visible && lus.length > 0 && lus.every((x) => x && x.success === true && x.data === false), JSON.stringify({ b, lus }));
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Parcours sans exception', false, err.stack || err.message);
    await ENV_E2E.capture(p, 'ug-exception').catch(() => null);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
  }
  if (nonVerifies.length) { console.log('NON VÉRIFIÉ : ' + nonVerifies.join(', ')); }
  const ko = C.bilan();
  process.exit(ko ? 1 : (nonVerifies.length ? 3 : 0));
})();
