/*
 * SONDE DES GELS INTEGREE (demande du 10/12) : par le vrai chemin de l'ecran de vente, au clavier.
 *
 *   A. SONDE_GELS_ACTIF = 0 : rien n'est installe (pas de pastille, aucun envoi), le fichier du serveur ne bouge pas.
 *   B. SONDE_GELS_ACTIF = 1 : pastille presente, boutons du bas de la vente visibles et non recouverts a 1280 x 600,
 *      1366 x 768 et 1920 x 1080 ; un mot temoin est tape dans la recherche produit, des quantites et un montant recu ;
 *      une touche lente (> 300 ms) et un gel (> 1 s) sont provoques.
 *      Rapprochement : le resume envoye par la caisse = la ligne ecrite par le serveur (tranches, total, pire delai,
 *      touches lentes une a une, gels un a un) ; somme des lignes du test = compteurs de la caisse.
 *      Rien de saisi au serveur : ni le mot temoin ni aucun chiffre tape, ni dans les corps envoyes ni dans le fichier.
 *      Le releve des touches (avec la touche) reste sur le poste : localStorage, et fichier telecharge par le bouton.
 *   C. Retour a 0 en cours de route : l'envoi suivant n'ecrit rien et la caisse retire sa pastille.
 * Bilan : vente non terminee retiree (et elle seule), stock identique, aucun mouvement, parametre remis, lignes du test
 *         retirees du fichier du serveur (et elles seules).
 *
 * Verrou du domaine, attendu puis leve.
 * Usage : E2E_URL=http://localhost:13090/prestige E2E_DOMAINE=domain6
 *         PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain6 node support/test-sonde-gels-1012.js
 */
const { firefox, chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const NAV = (process.env.NAV || 'firefox').toLowerCase();
const URL = (process.env.E2E_URL || 'http://localhost:8080/prestige').replace(/\/$/, '');
const DOMAINE = process.env.E2E_DOMAINE || 'domain1';
const LOGS = path.join(process.env.PAYARA_DOMAINE || ('D:/payara5/payara5/glassfish/domains/' + DOMAINE), 'logs');
const TEMOIN = 'ZQXWKJ';

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();

/* ---------- verrou ---------- */
const VERROU = path.join('D:/projet/p3', 'verrou-tests-ecran-' + DOMAINE);
let verrouPris = false;
function prendre() {
  for (;;) {
    try { fs.mkdirSync(VERROU); fs.writeFileSync(path.join(VERROU, 'qui'), 'sonde des gels, pid ' + process.pid + ', ' + new Date().toISOString()); verrouPris = true; return; } catch (e) {
      if (e.code !== 'EEXIST') { throw e; }
      console.log('   verrou occupe ' + VERROU + ', attente...');
      execFileSync(process.execPath, ['-e', 'setTimeout(()=>{},5000)']);
    }
  }
}
function lever() { if (verrouPris) { try { fs.rmSync(VERROU, { recursive: true, force: true }); } catch (e) { /* */ } verrouPris = false; } }
process.on('exit', lever);

/* ---------- fichier du serveur ---------- */
const jour = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const FICHIER = () => path.join(LOGS, 'sonde-gels-' + jour() + '.log');
const lignes = () => { try { return fs.readFileSync(FICHIER(), 'utf8').split('\n').filter(Boolean); } catch (e) { return []; } };
let LIGNES_AVANT = 0;
const lignesDuTest = () => lignes().slice(LIGNES_AVANT).map((l) => JSON.parse(l)).filter((o) => o.utilisateur === ENV_E2E.LOGIN);
function retirerLignes() {
  const t = lignes(); if (t.length <= LIGNES_AVANT) { return 0; }
  const garde = t.slice(0, LIGNES_AVANT).concat(t.slice(LIGNES_AVANT).filter((l) => { try { return JSON.parse(l).utilisateur !== ENV_E2E.LOGIN; } catch (e) { return true; } }));
  fs.writeFileSync(FICHIER(), garde.length ? garde.join('\n') + '\n' : '');
  return t.length - garde.length;
}

/* ---------- donnees ---------- */
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const PRODUIT = q("SELECT f.int_CIP FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE BETWEEN 300 AND 3000"
  + " AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
const stockDe = () => q("SELECT CONCAT(s.int_NUMBER_AVAILABLE, ':', s.int_NUMBER) FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE s.lg_EMPLACEMENT_ID = '1' AND f.int_CIP = '" + PRODUIT + "'");
const PARAM = 'SONDE_GELS_ACTIF';
let PARAM_AVANT = null;
const TABLES_VENTE = ['t_preenregistrement_compte_client_tiers_payent', 't_preenregistrement_compte_client', 't_ordonnance_client_prevente',
  't_contre_indication_levee', 'notification_vente', 'kit_vente', 't_fidelite_mouvement', 't_preenregistrement_detail'];
const IDS = new Set();
let DEBUT = '';
function ventesDuTest() {
  const liste = [...IDS].filter((x) => /^[0-9a-f-]{8,40}$/i.test(x));
  if (!liste.length) { return ''; }
  const ids = q("SELECT GROUP_CONCAT(CONCAT('''', lg_PREENREGISTREMENT_ID, '''')) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('" + liste.join("','") + "')");
  return !ids || ids === 'NULL' ? '' : ids;
}
function retirerVentes() {
  const ids = ventesDuTest(); if (!ids) { return 0; }
  q('START TRANSACTION; DELETE FROM prix_reference_saisie WHERE vente_id IN (' + ids + ');'
    + TABLES_VENTE.map((t) => ' DELETE FROM ' + t + ' WHERE lg_PREENREGISTREMENT_ID IN (' + ids + ');').join('')
    + ' DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + ids + '); COMMIT;');
  return ids.split(',').length;
}
let caisseCreee = false;
function poserCaisse() {
  if (q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + USER + "' AND str_STATUT = 'is_Using'") === '0') {
    q("INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED, lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)"
      + " VALUES ('e2e-sonde-caisse', '" + USER + "', 0, 0, CURDATE(), NOW(), '" + USER + "', NOW(), '" + USER + "', 'is_Using')");
    caisseCreee = true;
  }
}
function nettoyer() {
  const err = []; let n = 0, l = 0;
  try { n = retirerVentes(); } catch (e) { err.push('ventes : ' + e.message); }
  try { if (PARAM_AVANT !== null) { q("UPDATE t_parameters SET str_VALUE = '" + PARAM_AVANT + "' WHERE str_KEY = '" + PARAM + "'"); } } catch (e) { err.push('parametre : ' + e.message); }
  try { if (caisseCreee) { q("DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID = 'e2e-sonde-caisse'"); caisseCreee = false; } } catch (e) { err.push('caisse : ' + e.message); }
  try { l = retirerLignes(); } catch (e) { err.push('fichier : ' + e.message); }
  if (err.length) { console.log('FAIL  nettoyage incomplet : ' + err.join(' | ')); }
  return { n, l, err };
}

(async () => {
  if (!PRODUIT) { console.log('FAIL  produit en stock introuvable'); process.exit(1); }
  prendre();
  PARAM_AVANT = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
  DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
  LIGNES_AVANT = lignes().length;
  const STOCK_AVANT = stockDe();
  poserCaisse();
  q("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = '" + PARAM + "'");

  const nav = NAV === 'firefox'
    ? await firefox.launch({ channel: 'moz-firefox', executablePath: 'C:/Program Files/Mozilla Firefox/firefox.exe', headless: process.env.E2E_VISIBLE !== '1' })
    : await chromium.launch({ channel: NAV === 'edge' ? 'msedge' : undefined, headless: process.env.E2E_VISIBLE !== '1' });
  const ctx = await nav.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('prestige.alerteWhatsApp.masquee', String(Date.now() + 1800000)); } catch (e) { /* */ } });
  /* corps envoyes : le navigateur Firefox pilote ne rend pas le corps des XMLHttpRequest interceptees ; on releve donc,
     avant tout script de la page, ce qui est passe a send() et a sendBeacon() vers la sonde du serveur */
  await ctx.addInitScript(() => {
    window.__corpsSonde = [];
    const o = XMLHttpRequest.prototype.open, s = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__u = String(u || ''); return o.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) { if (/support\/sonde-gels/.test(this.__u) && b) { __corpsSonde.push(String(b)); } return s.apply(this, arguments); };
    /* fermeture (12/12) : fetch keepalive, qui garde l'en-tete du poste ; sendBeacon en secours */
    const f = window.fetch;
    window.fetch = function (u, i) { if (/support\/sonde-gels$/.test(String(u).split('?')[0]) && i && typeof i.body === 'string') { __corpsSonde.push(i.body); } return f.apply(this, arguments); };
    if (navigator.sendBeacon) {
      const sb = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function (u, b) { if (/sonde-gels/.test(u)) { __corpsSonde.push(b instanceof Blob ? '[blob ' + b.size + ']' : String(b)); } return sb(u, b); };
    }
  });
  const page = await ctx.newPage();
  const erreurs = [], corps = [], appelsSonde = [];
  page.on('pageerror', (e) => erreurs.push(String(e.message).slice(0, 200)));
  /* tout ce qui part vers la sonde du serveur, pris sur le reseau (corps compris) */
  await page.route(/\/api\/v1\/support\/sonde-gels/, (route) => {
    const r = route.request(); appelsSonde.push(r.method() + ' ' + r.url().replace(/^.*\/api\//, ''));
    return route.continue();
  });

  const connecter = async () => {
    await page.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await page.click('#str_login'); await page.keyboard.type(ENV_E2E.LOGIN, { delay: 20 });
    await page.click('#str_password'); await page.keyboard.type('e2etest', { delay: 20 });
    await page.click('#login');
    await page.waitForURL('**/general/**', { timeout: 60000 });
    await page.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await page.waitForTimeout(2500);
  };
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
    await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #qtyField'));
    await page.keyboard.press('Control+A'); await page.keyboard.type(String(qte)); await page.keyboard.press('Enter');
    await page.waitForTimeout(1000);
    await fermerBoite();
    const id = await page.evaluate(() => { const v = testextjs.app.getController('VenteCtr').current; return v ? v.lgPREENREGISTREMENTID : null; });
    if (id) { IDS.add(id); }
  };
  /* boutons du bas de la vente : visibles et c'est eux qui recoivent le clic (pas la pastille) */
  const boutonsDuBas = () => page.evaluate(() => {
    const r = [];
    Ext.ComponentQuery.query('doventemanager button{isVisible(true)}').forEach((b) => {
      const e = b.el && b.el.dom; if (!e) { return; }
      const z = e.getBoundingClientRect(); if (z.top < window.innerHeight * 0.6 || z.width < 4) { return; }
      const x = z.left + z.width / 2, y = z.top + z.height / 2, h = document.elementFromPoint(x, y);
      const p = document.getElementById('sondeGelsPastille'), pz = p && p.getBoundingClientRect();
      const recouvre = !!(pz && pz.width && !(pz.right <= z.left || pz.left >= z.right || pz.bottom <= z.top || pz.top >= z.bottom));
      r.push({ t: (b.getText && b.getText()) || b.itemId || '', visible: z.bottom <= window.innerHeight && z.top >= 0, recoit: !!(h && e.contains(h)), recouvre });
    });
    return r;
  });

  /* ---------- A. parametre a 0 ---------- */
  await connecter();
  const eA = await page.evaluate(() => ({ s: window.PrestigeSondeGels, p: !!document.getElementById('sondeGelsPastille') }));
  ok('A. parametre 0 : sonde non installee, pas de pastille', eA.s && eA.s.actif === false && !eA.p, JSON.stringify(eA));
  await ouvrirVente();
  await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #produit'));
  await page.keyboard.type(TEMOIN, { delay: 80 });
  await page.waitForTimeout(800);
  const TAILLES = [[1280, 600], [1366, 768], [1920, 1080]], REF = {};
  for (const [w, h] of TAILLES) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900);
    REF[w] = (await boutonsDuBas()).filter((x) => x.visible && x.recoit).map((x) => x.t);
  }
  await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(600);
  ok('A. parametre 0 : seul l appel d etat, aucun envoi', appelsSonde.length === 1 && /GET .*sonde-gels\/etat/.test(appelsSonde[0]) && corps.length === 0, appelsSonde.join(', '));
  ok('A. parametre 0 : fichier du serveur inchange', lignes().length === LIGNES_AVANT, lignes().length + ' / ' + LIGNES_AVANT);

  /* ---------- B. parametre a 1 ---------- */
  q("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = '" + PARAM + "'");
  /* releves de la sonde : un par onglet depuis le 12/12 (prestige.sondeGels.touches.<onglet>) */
  await page.evaluate(() => { try { Object.keys(localStorage).filter((k) => k.indexOf('prestige.sondeGels.touches') === 0).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* */ } });
  /* rechargement de la page, session gardee (comme F5 a la caisse) */
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  await page.waitForFunction(() => window.PrestigeSondeGels && PrestigeSondeGels.actif === true, null, { timeout: 15000 }).catch(() => {});
  const eB = await page.evaluate(() => ({ actif: PrestigeSondeGels.actif, p: (document.getElementById('sondeGelsPastille') || {}).textContent }));
  ok('B. parametre 1 : sonde installee, pastille affichee', eB.actif === true && /gels 0/.test(eB.p || ''), JSON.stringify(eB));
  await ouvrirVente();
  for (const [w, h] of TAILLES) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900);
    const b = await boutonsDuBas(), avec = b.filter((x) => x.visible && x.recoit).map((x) => x.t);
    ok('B. ' + w + ' x ' + h + ' : boutons du bas visibles et cliquables sans sonde le restent avec, aucun recouvert par la pastille',
      REF[w].length > 0 && REF[w].every((t) => avec.indexOf(t) >= 0) && b.every((x) => !x.recouvre || !x.visible),
      JSON.stringify(avec) + ' / sans : ' + JSON.stringify(REF[w]) + ' ; recouverts : ' + JSON.stringify(b.filter((x) => x.recouvre)));
  }
  await page.setViewportSize({ width: 1366, height: 768 }); await page.waitForTimeout(600);
  /* mot temoin tape dans la recherche produit, puis efface ; produit, quantite 3, montant recu */
  await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #produit'));
  await page.keyboard.type(TEMOIN, { delay: 90 });
  await page.waitForTimeout(600);
  await page.keyboard.press('Control+A'); await page.keyboard.press('Delete'); await page.waitForTimeout(400);
  await ajouter(PRODUIT, 3);
  /* une touche lente : la page est occupee 450 ms au moment de la touche */
  await page.evaluate(() => document.addEventListener('keydown', function f(e) { if (e.key === '7') { const t = performance.now(); while (performance.now() - t < 450) { /* */ } document.removeEventListener('keydown', f, true); } }, true));
  await page.click(await sel('doventemanager #contenu #montantRecu'));
  await page.keyboard.press('Control+A'); await page.keyboard.press('Delete');
  for (const k of '9750') { await page.keyboard.press(k); await page.waitForTimeout(250); }
  /* un gel : la page ne rend pas la main pendant 1,6 s */
  await page.evaluate(() => { const t = performance.now(); while (performance.now() - t < 1600) { /* */ } });
  await page.waitForTimeout(800);
  const cumulCaisse = await page.evaluate(() => PrestigeSondeGels.cumul());
  /* depuis la sonde 1.3 (12/12), un gel des 30 premieres secondes apres l'installation est compte a part (gelsDemarrage) */
  ok('B. caisse : une touche lente et un gel comptes', cumulCaisse.lentes >= 1 && (cumulCaisse.gels + (cumulCaisse.gelsDemarrage || 0)) >= 1
    && cumulCaisse.total >= 15, JSON.stringify(cumulCaisse));
  const nCorps = (await page.evaluate(() => __corpsSonde.length));
  const envoye = await page.evaluate(() => PrestigeSondeGels.envoyer());
  await page.waitForTimeout(1500);
  const cumulApres = await page.evaluate(() => PrestigeSondeGels.cumul());
  const lt = lignesDuTest();
  const derniere = lt[lt.length - 1] || {};
  ok('B. rapprochement : une ligne ecrite par le serveur pour cet envoi (meme numero)', derniere.sequence === envoye.sequence, JSON.stringify(derniere).slice(0, 300));
  ok('B. rapprochement : tranches et total identiques', JSON.stringify(derniere.touches) === JSON.stringify(Object.assign({}, envoye.touches))
    || ['total', 'moins100', 'de100a300', 'de300a1000', 'plus1000', 'pireMs'].every((k) => derniere.touches && derniere.touches[k] === envoye.touches[k]), JSON.stringify(derniere.touches) + ' / ' + JSON.stringify(envoye.touches));
  ok('B. rapprochement : touches lentes une a une (heure, delai, champ, ecran)', JSON.stringify((derniere.lentes || []).map((l) => [l.heure, l.delaiMs, l.champ, l.ecran]))
    === JSON.stringify(envoye.lentes.map((l) => [l.heure, l.delaiMs, l.champ, l.ecran])), JSON.stringify(derniere.lentes));
  ok('B. rapprochement : gels un a un (heure, duree, ecran)', JSON.stringify((derniere.gels || []).map((g) => [g.heure, g.dureeMs, g.ecran]))
    === JSON.stringify(envoye.gels.map((g) => [g.heure, g.dureeMs, g.ecran])) && (derniere.gels || []).some((g) => g.dureeMs >= 1500), JSON.stringify(derniere.gels).slice(0, 300));
  ok('B. rapprochement : ecran de vente et champ du montant recu nommes', (derniere.lentes || []).some((l) => l.champ === 'montantRecu-inputEl') && (derniere.parEcran || {}).doventemanager,
    JSON.stringify(derniere.parEcran));
  const somme = lt.reduce((s, l) => s + l.touches.total, 0);
  ok('B. rapprochement : somme des lignes du test = touches comptees par la caisse', somme === cumulApres.total && cumulApres.total === cumulCaisse.total, somme + ' / ' + cumulApres.total);
  ok('B. poste, utilisateur et navigateur donnes par le serveur', derniere.utilisateur === ENV_E2E.LOGIN && derniere.poste && /[0-9]/.test(derniere.adresse || '') && /Firefox|Chrome|Edge/.test(derniere.navigateur), derniere.poste + ' ' + derniere.navigateur);
  /* rien de saisi au serveur */
  corps.push(...(await page.evaluate(() => __corpsSonde)));
  const tout = corps.join('\n') + '\n' + lignes().slice(LIGNES_AVANT).join('\n');
  ok('B. rien de saisi : mot temoin absent des envois et du fichier', tout.indexOf(TEMOIN) < 0 && tout.indexOf(PRODUIT) < 0 && !/[^0-9]9750[^0-9]/.test(tout), '');
  ok('B. rien de saisi : aucun champ « touche » envoye', !/"touche"/.test(tout) && corps.length > nCorps, corps.length + ' / ' + nCorps + ' ' + appelsSonde.join(',') + ' ' + (tout.match(/.{0,60}"touche".{0,60}/) || [''])[0]);
  /* champ mot de passe : aucun caractere garde, meme sur le poste */
  await page.evaluate(() => { const i = document.createElement('input'); i.type = 'password'; i.id = 'mdpEssai'; i.style.cssText = 'position:fixed;top:0;left:0'; document.body.appendChild(i); });
  await page.click('#mdpEssai'); await page.keyboard.type('BHMNTV', { delay: 60 }); await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('mdpEssai').remove());
  const releveLocal = "localStorage.getItem('prestige.sondeGels.touches.' + PrestigeSondeGels.onglet) || '{\"touches\":[]}'";
  const localMdp = await page.evaluate((r) => { PrestigeSondeGels.envoyer(); return eval(r); }, releveLocal);
  ok('B. mot de passe : touches comptees mais aucun caractere garde sur le poste', !/"touche":"[BHMNTV]"/.test(localMdp) && (localMdp.match(/"touche":"\*"/g) || []).length === 6, '');
  /* la touche reste sur le poste */
  const local = JSON.parse(await page.evaluate((r) => eval(r), releveLocal)).touches || [];
  ok('B. poste : les touches gardees localement, avec la touche (mot temoin)', local.map((x) => x.touche).join('').indexOf(TEMOIN) >= 0, local.length + ' touche(s)');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('#sondeGelsTelecharger')]);
  const fichierDl = await dl.path();
  const releve = JSON.parse(fs.readFileSync(fichierDl, 'utf8'));
  ok('B. bouton de la pastille : releve telecharge, touches avec leur delai', /^sonde-gels-.*\.json$/.test(dl.suggestedFilename()) && releve.touches.length >= cumulCaisse.total
    && releve.touches.map((x) => x.touche).join('').indexOf(TEMOIN) >= 0, dl.suggestedFilename() + ' ' + releve.touches.length);

  /* fermeture : la page est quittee (rechargement), le resume part (fetch keepalive, ou sendBeacon) et le serveur l'ecrit */
  await page.click(await sel('doventemanager #contenu #montantRecu'));
  await page.keyboard.press('End'); await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace');
  await page.waitForTimeout(500);
  const avantFermeture = lignesDuTest().length;
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await page.waitForTimeout(2500);
  const ltF = lignesDuTest(), lf = ltF[ltF.length - 1] || {};
  ok('B. fermeture : resume envoye a la fermeture et ecrit (3 touches, numero 3)', ltF.length === avantFermeture + 1 && lf.sequence === 3 && lf.touches && lf.touches.total === 3,
    JSON.stringify(lf.touches) + ' seq ' + lf.sequence);
  await ouvrirVente();

  /* ---------- D. operations de la vente (11/12) : serveur ralenti depuis le navigateur, action par action ---------- */
  const RETARD = { 'vente/add/': 0, 'vente/update/item/': 1200, 'vente/remove/': 1200, 'vente/cloturer/': 2300, '/attente': 1200 };
  let lent = true;
  await page.route(/\/api\/v1\/(vente\/(add|update\/item|remove|cloturer)\/|vente-saisie\/[^/]+\/attente)/, async (route) => {
    const u = route.request().url(), k = Object.keys(RETARD).find((x) => u.indexOf(x) >= 0);
    const ms = k === 'vente/add/' ? (lent ? 1300 : 0) : RETARD[k] || 0;
    if (ms) { await new Promise((r) => setTimeout(r, ms)); }
    /* validation : refusee apres le retard (la vente n'est jamais cloturee : ni stock ni caisse touches) */
    if (k === 'vente/cloturer/') { return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: false, msg: 'Refus du test de la sonde' }) }); }
    return route.continue();
  });
  const opAvant = await page.evaluate(() => PrestigeSondeGels.cumul());
  await ajouter(PRODUIT, 2);           // ajout lent (1,3 s au serveur)
  lent = false;
  const PRODUIT2 = q("SELECT f.int_CIP FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE BETWEEN 300 AND 3000 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.int_CIP <> '" + PRODUIT + "' AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  await ajouter(PRODUIT2, 1);          // ajout rapide
  /* modification de la quantite dans la grille : clic sur la cellule, 4, Entree */
  const cellule = await page.evaluate(() => {
    const g = testextjs.app.getController('VenteCtr').getVnogrid(), c = g.columns.find((x) => x.dataIndex === 'intQUANTITY');
    const d = g.getView().getCell(g.getStore().getAt(0), c); if (!d) { return null; } d.dom.setAttribute('data-e2e', 'qte'); return true;
  });
  if (cellule) { await page.click('[data-e2e=qte]'); await page.waitForTimeout(500); await page.keyboard.press('Control+A'); await page.keyboard.type('4'); await page.keyboard.press('Enter'); await page.waitForTimeout(2500); await fermerBoite(); }
  /* suppression de la deuxieme ligne : icone de la ligne */
  await page.evaluate(() => { const g = testextjs.app.getController('VenteCtr').getVnogrid(), n = g.getView().getNode(g.getStore().getCount() - 1), i = n && n.querySelector('.x-action-col-icon'); if (i) { i.setAttribute('data-e2e', 'suppr'); } });
  await page.click('[data-e2e=suppr]'); await page.waitForTimeout(2500); await fermerBoite();
  /* validation refusee par le serveur apres 2,3 s */
  await page.click(await sel('doventemanager #contenu #montantRecu'));
  await page.keyboard.press('Control+A'); await page.keyboard.type('9000'); await page.keyboard.press('Enter');
  await page.waitForTimeout(1500); await fermerBoite();
  const bTerminer = await page.evaluate(() => { const b = testextjs.app.getController('VenteCtr').getVnobtnCloture(); return b && b.el ? '#' + b.el.dom.id : null; });
  if (bTerminer) { await page.click(bTerminer); await page.waitForTimeout(4000); await fermerBoite(); await fermerBoite(); }
  /* mise en attente */
  await page.click(await sel('doventemanager #contenu [xtype=toolbar] #btnStandBy')).catch(() => {});
  await page.waitForTimeout(3000); await fermerBoite();
  const opApres = await page.evaluate(() => PrestigeSondeGels.cumul());
  const envoyeD = await page.evaluate(() => PrestigeSondeGels.envoyer());
  await page.waitForTimeout(1500);
  await page.unroute(/\/api\/v1\/(vente\/(add|update\/item|remove|cloturer)\/|vente-saisie\/[^/]+\/attente)/);
  const ltD = lignesDuTest(), lD = ltD[ltD.length - 1] || {};
  const ops = (envoyeD && envoyeD.operations) || {}, opsL = (envoyeD && envoyeD.operationsLentes) || [];
  console.log('   operations : ' + JSON.stringify(ops) + ' ; lentes : ' + JSON.stringify(opsL.map((o) => o.action + ' ' + o.totalMs + '/' + o.serveurMs)));
  const lentesDe = (a) => opsL.filter((o) => o.action === a);
  ok('D. ajout : exactement deux ajouts comptes, un seul lent (>= 1 s, part serveur >= 1,3 s)', ops.ajout && ops.ajout.n === 2 && lentesDe('ajout').length === 1 && lentesDe('ajout')[0].serveurMs >= 1250, JSON.stringify(ops.ajout));
  ok('D. modification de quantite lente', ops.modification && ops.modification.n === 1 && lentesDe('modification').length === 1 && lentesDe('modification')[0].totalMs >= 1200, JSON.stringify(ops.modification));
  ok('D. suppression lente', lentesDe('suppression').length === 1 && lentesDe('suppression')[0].totalMs >= 1200, JSON.stringify(ops.suppression));
  ok('D. validation lente (seuil 2 s)', lentesDe('validation').length === 1 && lentesDe('validation')[0].totalMs >= 2300, JSON.stringify(ops.validation));
  ok('D. mise en attente lente', lentesDe('attente').length === 1 && lentesDe('attente')[0].totalMs >= 1200, JSON.stringify(ops.attente));
  ok('D. chaque operation lente : total = serveur + navigateur, ecran de vente', opsL.length > 0 && opsL.every((o) => o.totalMs === o.serveurMs + o.navigateurMs && o.ecran === 'doventemanager'), '');
  ok('D. caisse : compteurs = somme des operations envoyees', opApres.operationsLentes - opAvant.operationsLentes === opsL.length
    && opApres.operations - opAvant.operations === Object.keys(ops).reduce((t, k) => t + ops[k].n, 0), JSON.stringify(opApres));
  ok('D. rapprochement : la ligne du serveur = le resume envoye (operations et operations lentes une a une)', lD.sequence === envoyeD.sequence
    && JSON.stringify(Object.keys(ops).sort().map((k) => [k, ops[k].n, ops[k].lentes, ops[k].pireMs])) === JSON.stringify(Object.keys(lD.operations || {}).sort().map((k) => [k, lD.operations[k].n, lD.operations[k].lentes, lD.operations[k].pireMs]))
    && JSON.stringify(opsL.map((o) => [o.heure, o.action, o.totalMs, o.serveurMs, o.statut])) === JSON.stringify((lD.operationsLentes || []).map((o) => [o.heure, o.action, o.totalMs, o.serveurMs, o.statut])),
    JSON.stringify(lD.operationsLentes).slice(0, 300));
  ok('D. rien de la vente au serveur : ni CIP, ni quantite, ni montant', [PRODUIT, PRODUIT2, '9000'].every((x) => JSON.stringify(lD).indexOf(x) < 0), '');
  await ouvrirVente();

  /* ---------- C. retour a 0 ---------- */
  q("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = '" + PARAM + "'");
  const nLignes = lignes().length;
  const boite = await page.evaluate(() => { const b = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; return b ? (b.msg && b.msg.getValue ? b.msg.getValue() : 'boite') : ''; });
  if (boite) { console.log('   boite ouverte avant C : ' + String(boite).replace(/<[^>]+>/g, ' ').slice(0, 200)); }
  await fermerBoite();
  await page.click(await sel('doventemanager #contenu #montantRecu'));
  await page.keyboard.press('1'); await page.waitForTimeout(400);
  await page.evaluate(() => PrestigeSondeGels.envoyer());
  await page.waitForTimeout(1500);
  const eC = await page.evaluate(() => !!document.getElementById('sondeGelsPastille'));
  ok('C. parametre remis a 0 : rien ecrit, pastille retiree', lignes().length === nLignes && !eC, lignes().length + ' / ' + nLignes);

  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  await nav.close();

  /* ---------- bilan ---------- */
  const ids = ventesDuTest();
  const mvts = ids ? q('SELECT COUNT(*) FROM hmvtproduit WHERE pkey IN (' + ids + ')') : '0';
  ok('bilan : aucun mouvement de stock (vente non terminee)', mvts === '0', mvts);
  const autres = q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_USER_ID = '" + USER + "' AND dt_CREATED >= '" + DEBUT + "'" + (IDS.size ? " AND lg_PREENREGISTREMENT_ID NOT IN ('" + [...IDS].join("','") + "')" : ''));
  ok('bilan : aucune autre vente du compte d essai pendant le test', autres === '0', autres);
  const nLt = lignesDuTest().length;
  const { n, l, err } = nettoyer();
  ok('bilan : les ventes du test retirees, et elles seules', n === IDS.size && n >= 2 && ventesDuTest() === '' && !err.length, n + ' ; ' + err.join(' | '));
  ok('bilan : lignes du test retirees du fichier, et elles seules', l === nLt && lignes().length === LIGNES_AVANT, l + ' / ' + nLt);
  ok('bilan : stock identique', stockDe() === STOCK_AVANT, STOCK_AVANT + ' / ' + stockDe());
  ok('bilan : parametre remis a ' + PARAM_AVANT, q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'") === PARAM_AVANT);
  lever();
  const ko = res.filter((r) => !r.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + ' PASS');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error('ERREUR: ' + (e && e.stack || e)); try { nettoyer(); } catch (x) { /* */ } lever(); process.exit(2); });
