/*
 * MISES EN PAGE A CHAQUE TOUCHE DU MONTANT RECU (gels de la caisse 1 de moaye et de la capitale, 10/12).
 *
 * Profil Firefox de moaye : une touche du montant recu prend jusqu'a 1,3 s. La pile montre
 * montantRecuHandler > majVoletTicketMonnaie > fermerTicketMonnaie > setValue > updateLayout > flushLayouts : le volet
 * du ticket monnaie (lot 3, 03/12) est referme a chaque touche, meme ferme et meme ticket monnaie inactif, et chaque
 * remise a zero de ses champs relance une mise en page de tout l'ecran (trois fois par touche : change, input, keyup).
 * Mesure sur la meme base : 3 mises en page par touche le 02/12, 9 depuis le ticket monnaie.
 *
 * Le test joue la caisse au clavier : connexion, ecran de vente, trois produits (CIP tape, choix dans la liste,
 * quantites 1, 2 et 3), puis le montant recu tape touche par touche. Il compte, pour chaque touche, les mises en page
 * d'ExtJS (Ext.layout.Context.run) et leur duree.
 *   A. Ticket monnaie inactif : au plus 3 mises en page par touche (reference du 02/12), volet jamais affiche.
 *   B. Ticket monnaie actif (parametre mis a 1 pour le test, puis remis) : le volet s'affiche quand il y a de la monnaie
 *      a rendre ; ouvert, il montre la monnaie due et propose les billets de 1 000 ; un montant inferieur au net le
 *      replie et le cache (remis a 0, bouton TERMINER LA VENTE) ; un nouveau montant le reaffiche replie. Au plus
 *      3 mises en page par touche tant que le volet ne change pas d'etat.
 * Bilan : les ventes du test (jamais cloturees, identifiants releves a l'ecran) sont retirees avec leurs lignes, et elles seules ;
 *        le stock des produits est identique
 * avant / apres, aucun mouvement de stock, parametres remis a leur valeur d'origine.
 *
 * Verrous : verrou du domaine et verrou global (durees mesurees), attendus puis leves.
 * Usage : DB_TEST=capitale_propre E2E_BASE_LIBRE=1 E2E_URL=http://localhost:18090/prestige E2E_DOMAINE=domain11
 *         node vente/test-mises-en-page-montant-recu.js
 */
const { firefox, chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const NAV = (process.env.NAV || 'firefox').toLowerCase();
const URL = (process.env.E2E_URL || 'http://localhost:8080/prestige').replace(/\/$/, '');
const DOMAINE = process.env.E2E_DOMAINE || 'domain1';
const PLAFOND_RUNS = Number(process.env.PLAFOND_RUNS || 3); // mises en page par touche, reference du 02/12

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();

/* ---------- verrous ---------- */
const RACINE = 'D:/projet/p3';
const VERROUS = [path.join(RACINE, 'verrou-tests-ecran-' + DOMAINE), path.join(RACINE, 'verrou-tests-ecran')];
const pris = [];
function prendre(dir) {
  for (;;) {
    try {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'qui'), 'mises en page montant recu (' + DOMAINE + '), pid ' + process.pid + ', ' + new Date().toISOString());
      pris.push(dir); return;
    } catch (e) {
      if (e.code !== 'EEXIST') { throw e; }
      console.log('   verrou occupe ' + dir + ', attente...');
      execFileSync(process.execPath, ['-e', 'setTimeout(()=>{},5000)']);
    }
  }
}
function lever() { while (pris.length) { const d = pris.pop(); try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* */ } } }
process.on('exit', lever);

/* ---------- donnees ---------- */
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const PRODUITS = q("SELECT f.int_CIP FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE BETWEEN 300 AND 3000"
  + " AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1 ORDER BY f.lg_FAMILLE_ID LIMIT 3").split('\n').filter(Boolean);
const stockDe = () => q("SELECT GROUP_CONCAT(CONCAT(f.int_CIP, ':', s.int_NUMBER_AVAILABLE, ':', s.int_NUMBER) ORDER BY f.int_CIP) FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID"
  + " WHERE s.lg_EMPLACEMENT_ID = '1' AND f.int_CIP IN ('" + PRODUITS.join("','") + "')");
const PARAM = 'KEY_TICKET_MONNAIE_CREATION_ACTIF';
let PARAM_AVANT = null; // lu sous les verrous
const TABLES_VENTE = ['t_preenregistrement_compte_client_tiers_payent', 't_preenregistrement_compte_client', 't_ordonnance_client_prevente',
  't_contre_indication_levee', 'notification_vente', 'kit_vente', 't_fidelite_mouvement', 't_preenregistrement_detail'];
let DEBUT = '';
/* seules les ventes creees par le navigateur du test sont retirees (identifiants releves a l'ecran) */
const IDS = new Set();
function ventesDuTest() {
  const liste = [...IDS].filter((x) => /^[0-9a-f-]{8,40}$/i.test(x));
  if (!liste.length) { return ''; }
  const ids = q("SELECT GROUP_CONCAT(CONCAT('''', lg_PREENREGISTREMENT_ID, '''')) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('" + liste.join("','") + "')");
  return !ids || ids === 'NULL' ? '' : ids;
}
const autresVentes = () => q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_USER_ID = '" + USER + "' AND dt_CREATED >= '" + DEBUT + "'"
  + (IDS.size ? " AND lg_PREENREGISTREMENT_ID NOT IN ('" + [...IDS].join("','") + "')" : ''));
function retirerVentes() {
  const ids = ventesDuTest();
  if (!ids) { return 0; }
  q('START TRANSACTION; DELETE FROM prix_reference_saisie WHERE vente_id IN (' + ids + ');'
    + TABLES_VENTE.map((t) => ' DELETE FROM ' + t + ' WHERE lg_PREENREGISTREMENT_ID IN (' + ids + ');').join('')
    + ' DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + ids + '); COMMIT;');
  return ids.split(',').length;
}
let caisseCreee = false;
function poserCaisse() {
  if (q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + USER + "' AND str_STATUT = 'is_Using'") === '0') {
    q("INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED, lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)"
      + " VALUES ('e2e-mep-caisse', '" + USER + "', 0, 0, CURDATE(), NOW(), '" + USER + "', NOW(), '" + USER + "', 'is_Using')");
    caisseCreee = true;
  }
}
/* chaque remise en etat est tentee meme si une autre echoue ; les erreurs sont rapportees, jamais avalees */
function nettoyer() {
  let n = 0; const err = [];
  try { n = retirerVentes(); } catch (e) { err.push('ventes : ' + e.message); }
  try { if (PARAM_AVANT !== null) { q("UPDATE t_parameters SET str_VALUE = '" + PARAM_AVANT + "' WHERE str_KEY = '" + PARAM + "'"); } } catch (e) { err.push('parametre : ' + e.message); }
  try { if (caisseCreee) { q("DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID = 'e2e-mep-caisse'"); caisseCreee = false; } } catch (e) { err.push('caisse : ' + e.message); }
  if (err.length) { console.log('FAIL  nettoyage incomplet : ' + err.join(' | ')); }
  return { n, err };
}

(async () => {
  if (PRODUITS.length < 3) { console.log('FAIL  trois produits en stock introuvables'); process.exit(1); }
  console.log('produits : ' + PRODUITS.join(' ') + ' ; ' + PARAM + ' avant : ' + PARAM_AVANT);
  prendre(VERROUS[0]); prendre(VERROUS[1]);
  PARAM_AVANT = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
  DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
  const STOCK_AVANT = stockDe();
  poserCaisse();
  q("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = '" + PARAM + "'");
  const nav = NAV === 'firefox'
    ? await firefox.launch({ channel: 'moz-firefox', executablePath: 'C:/Program Files/Mozilla Firefox/firefox.exe', headless: process.env.E2E_VISIBLE !== '1' })
    : await chromium.launch({ channel: NAV === 'edge' ? 'msedge' : undefined, headless: process.env.E2E_VISIBLE !== '1' });
  const ctx = await nav.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('prestige.alerteWhatsApp.masquee', String(Date.now() + 1800000)); } catch (e) { /* */ } });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(String(e.message).slice(0, 200)));

  await page.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await page.click('#str_login'); await page.keyboard.type(ENV_E2E.LOGIN, { delay: 20 });
  await page.click('#str_password'); await page.keyboard.type('e2etest', { delay: 20 });
  await page.click('#login');
  await page.waitForURL('**/general/**', { timeout: 60000 });
  await page.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await page.waitForTimeout(2500);

  const sel = (x) => page.evaluate((y) => { const c = Ext.ComponentQuery.query(y)[0]; return c && c.inputEl ? '#' + c.inputEl.id : (c && c.el ? '#' + c.el.dom.id : null); }, x);
  const fermerBoite = async () => {
    const s = await page.evaluate(() => { const b = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; const o = b && (b.down('button[itemId=ok]') || b.down('button[itemId=yes]')); return o && o.el ? '#' + o.el.dom.id : null; });
    if (s) { await page.click(s); await page.waitForTimeout(400); }
  };
  const ouvrirVente = async () => {
    await page.evaluate(() => testextjs.app.getController('App').onRedirectTo('doventemanager', { isEdit: false, record: {} }));
    await page.waitForFunction(() => Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #produit').length > 0, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    await fermerBoite();
  };
  const ajouter = async (cip, qte) => {
    await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #produit'));
    await page.keyboard.type(cip, { delay: 120 });
    await page.waitForSelector('.x-boundlist-item', { state: 'visible', timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(300);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #qtyField'));
    await page.keyboard.press('Control+A'); await page.keyboard.type(String(qte)); await page.keyboard.press('Enter');
    await page.waitForTimeout(1000);
    await fermerBoite();
    const id = await page.evaluate(() => { const v = testextjs.app.getController('VenteCtr').current; return v ? v.lgPREENREGISTREMENTID : null; });
    if (id) { IDS.add(id); }
  };
  /* compteur des mises en page : Ext.layout.Context.run, appele par flushLayouts */
  await page.evaluate(() => {
    const C = Ext.layout.Context.prototype; window.__mep = { runs: 0, ms: 0 };
    const o = C.run; C.run = function () { const t = performance.now(); try { return o.apply(this, arguments); } finally { __mep.runs++; __mep.ms += performance.now() - t; } };
  });
  const etat = () => page.evaluate(() => {
    const v = testextjs.app.getController('VenteCtr'), c = (id) => v.tmCmp(id);
    const vis = (x) => !!(x && x.isVisible && x.isVisible(true));
    const b = v.getVnobtnCloture();
    return { volet: vis(c('ticketMonnaieVolet')), ouvrir: vis(c('tmOuvrir')), panneau: vis(c('tmPanneau')), due: c('tmDue') && c('tmDue').getValue(),
      remis: c('tmRemis') && c('tmRemis').getValue(), bouton: b ? b.getText() : '', net: (v.getNetAmountToPay() || {}).montantNet };
  });
  const taperMontant = async (texte) => {
    await page.click(await sel('doventemanager #contenu #montantRecu'));
    await page.keyboard.press('Control+A'); await page.keyboard.press('Delete'); await page.waitForTimeout(600);
    const parTouche = [];
    for (const k of texte) {
      await page.evaluate(() => { __mep.runs = 0; __mep.ms = 0; });
      await page.keyboard.press(k); await page.waitForTimeout(450);
      parTouche.push(await page.evaluate(() => ({ runs: __mep.runs, ms: Math.round(__mep.ms) })));
    }
    await page.waitForTimeout(400);
    return parTouche;
  };

  /* ---------- A. ticket monnaie inactif ---------- */
  await ouvrirVente();
  await ajouter(PRODUITS[0], 1); await ajouter(PRODUITS[1], 2); await ajouter(PRODUITS[2], 3);
  const e0 = await etat();
  ok('A. trois lignes dans le panier, net a payer positif', e0.net > 0, 'net ' + e0.net);
  const montantA = String(Math.ceil((e0.net + 1) / 1000) * 1000 + 250); // monnaie a rendre avec des pieces
  const tA = await taperMontant(montantA);
  const pireA = Math.max(...tA.map((x) => x.runs));
  ok('A. inactif : au plus ' + PLAFOND_RUNS + ' mises en page par touche du montant recu', pireA <= PLAFOND_RUNS, JSON.stringify(tA));
  const eA = await etat();
  ok('A. inactif : volet du ticket monnaie jamais affiche', !eA.volet && !eA.panneau, JSON.stringify(eA));
  ok('A. inactif : bouton TERMINER LA VENTE', /TERMINER LA VENTE/i.test(eA.bouton), eA.bouton);
  const tA2 = await taperMontant('1');
  ok('A. inactif : montant inferieur au net, au plus ' + PLAFOND_RUNS + ' mises en page', tA2[0].runs <= PLAFOND_RUNS, JSON.stringify(tA2));

  /* ---------- B. ticket monnaie actif ---------- */
  q("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = '" + PARAM + "'");
  await ouvrirVente();
  await page.waitForFunction(() => testextjs.app.getController('VenteCtr').ticketMonnaieActif === true, null, { timeout: 15000 }).catch(() => {});
  await ajouter(PRODUITS[0], 2); await ajouter(PRODUITS[2], 1);
  const e1 = await etat();
  const montantB = Math.ceil((e1.net + 1) / 1000) * 1000 + 1000 + 150; // un billet de 1 000 et des pieces a rendre
  const tB = await taperMontant(String(montantB));
  const eB = await etat();
  ok('B. actif : monnaie a rendre, volet affiche et replie (bouton Monnaie manquante)', eB.volet && eB.ouvrir && !eB.panneau, JSON.stringify(eB));
  ok('B. actif : touches sans changement du volet, au plus ' + PLAFOND_RUNS + ' mises en page', tB.slice(1, -1).every((x) => x.runs <= PLAFOND_RUNS) || tB.length < 3, JSON.stringify(tB));
  await page.click(await sel('doventemanager #contenu #tmOuvrir'));
  await page.waitForTimeout(800);
  const eO = await etat();
  const monnaie = montantB - e1.net;
  ok('B. ouvert : monnaie due = montant recu - net', eO.panneau && Number(eO.due) === monnaie, 'due ' + eO.due + ' attendu ' + monnaie);
  ok('B. ouvert : remis propose = billets de 1 000', eO.remis === Math.floor(monnaie / 1000) * 1000, 'remis ' + eO.remis);
  await taperMontant('1');
  const eF = await etat();
  ok('B. montant inferieur au net : volet cache et replie, remis a 0, bouton TERMINER LA VENTE',
    !eF.volet && !eF.panneau && eF.remis === 0 && /TERMINER LA VENTE/i.test(eF.bouton), JSON.stringify(eF));
  await taperMontant(String(montantB));
  const eR = await etat();
  ok('B. nouveau montant : volet reaffiche, replie (pas rouvert de lui-meme)', eR.volet && eR.ouvrir && !eR.panneau && eR.remis === 0, JSON.stringify(eR));
  await page.click(await sel('doventemanager #contenu #tmOuvrir'));
  await page.waitForTimeout(800);
  const eO2 = await etat();
  ok('B. rouvert : monnaie due et remis recalcules', eO2.panneau && Number(eO2.due) === monnaie && eO2.remis === Math.floor(monnaie / 1000) * 1000, JSON.stringify(eO2));
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  const eE = await etat();
  ok('B. Echap : volet replie, toujours affiche', eE.volet && !eE.panneau && /TERMINER LA VENTE/i.test(eE.bouton), JSON.stringify(eE));

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  await nav.close();

  /* ---------- bilan ---------- */
  const ids = ventesDuTest();
  const mvts = ids ? q('SELECT COUNT(*) FROM hmvtproduit WHERE pkey IN (' + ids + ') OR lg_PREENREGISTREMENT_DETAIL_ID IN (SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (' + ids + '))') : '0';
  ok('bilan : aucun mouvement de stock pour les ventes non terminees', mvts === '0', mvts);
  ok('bilan : aucune autre vente du compte d essai pendant le test (rien d autre ne sera retire)', autresVentes() === '0', autresVentes());
  const caisseTest = caisseCreee;
  const { n, err } = nettoyer();
  ok('bilan : les 2 ventes du test retirees, et elles seules', n === 2 && IDS.size === 2 && ventesDuTest() === '' && !err.length, n + ' vente(s) ; ' + err.join(' | '));
  ok('bilan : caisse d essai retiree', !caisseTest || q("SELECT COUNT(*) FROM t_resume_caisse WHERE ld_CAISSE_ID = 'e2e-mep-caisse'") === '0');
  ok('bilan : stock des trois produits identique avant / apres', stockDe() === STOCK_AVANT, STOCK_AVANT + ' / ' + stockDe());
  ok('bilan : parametre ' + PARAM + ' remis a ' + PARAM_AVANT, q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'") === PARAM_AVANT);
  lever();
  const ko = res.filter((r) => !r.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + ' PASS');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error('ERREUR: ' + (e && e.stack || e)); try { nettoyer(); } catch (x) { /* */ } lever(); process.exit(2); });
