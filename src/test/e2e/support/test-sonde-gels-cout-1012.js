/*
 * COUT DE LA SONDE DES GELS (demande du 10/12) : plafond +2 ms par touche, envoi jamais bloquant.
 *
 * Ecran de vente, au clavier, sonde eteinte (SONDE_GELS_ACTIF = 0) puis allumee (1), en alternance sur 6 tours (3 tours ne suffisent pas : +3 ms de bruit vu le 10/12, 0 sur 6 tours) :
 *   1. frappe reelle dans le montant recu (40 touches par tour) : delai de chaque touche (de l'appui a l'image
 *      suivante, mesure du test, la meme avec et sans sonde) et mises en page d'ExtJS par touche ;
 *   2. cout propre du traitement d'une touche par la sonde : 2 000 touches simulees sur le champ, temps total jusqu'a
 *      la fin des traitements differes, avec et sans sonde ;
 *   3. envoi : duree de l'appel envoyer() avec un resume plein (200 touches lentes, 50 gels) ; il rend la main avant
 *      la reponse du serveur ;
 *   4. sauvegarde locale de 5 000 touches (meme operation que la sonde toutes les 10 s) : duree.
 * Plafonds : mediane du delai reel avec sonde <= sans + 2 ms ; cout propre par touche <= 2 ms ; memes mises en page ;
 *            envoi < 20 ms ; sauvegarde locale < 50 ms (bien en dessous d'un gel).
 * Bilan : ventes du test retirees, parametre remis, lignes du test retirees du fichier du serveur.
 *
 * Mesure de temps : verrou global ET verrou du domaine (rien d'autre ne tourne sur le poste).
 * Usage : E2E_URL=http://localhost:13090/prestige E2E_DOMAINE=domain6
 *         PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain6 node support/test-sonde-gels-cout-1012.js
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
const TOURS = Number(process.env.TOURS || 6);

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();

const VERROUS = [path.join('D:/projet/p3', 'verrou-tests-ecran-' + DOMAINE), path.join('D:/projet/p3', 'verrou-tests-ecran')];
const pris = [];
function prendre(dir) {
  for (;;) {
    try { fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'qui'), 'cout sonde des gels (' + DOMAINE + '), pid ' + process.pid + ', ' + new Date().toISOString()); pris.push(dir); return; } catch (e) {
      if (e.code !== 'EEXIST') { throw e; }
      console.log('   verrou occupe ' + dir + ', attente...');
      execFileSync(process.execPath, ['-e', 'setTimeout(()=>{},5000)']);
    }
  }
}
function lever() { while (pris.length) { const d = pris.pop(); try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* */ } } }
process.on('exit', lever);

const jour = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const FICHIER = () => path.join(LOGS, 'sonde-gels-' + jour() + '.log');
const lignes = () => { try { return fs.readFileSync(FICHIER(), 'utf8').split('\n').filter(Boolean); } catch (e) { return []; } };
let LIGNES_AVANT = 0;
function retirerLignes() {
  const t = lignes(); if (t.length <= LIGNES_AVANT) { return 0; }
  const garde = t.slice(0, LIGNES_AVANT).concat(t.slice(LIGNES_AVANT).filter((l) => { try { return JSON.parse(l).utilisateur !== ENV_E2E.LOGIN; } catch (e) { return true; } }));
  fs.writeFileSync(FICHIER(), garde.length ? garde.join('\n') + '\n' : '');
  return t.length - garde.length;
}

const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const PRODUIT = q("SELECT f.int_CIP FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE BETWEEN 300 AND 3000"
  + " AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
const PARAM = 'SONDE_GELS_ACTIF';
let PARAM_AVANT = null;
const TABLES_VENTE = ['t_preenregistrement_compte_client_tiers_payent', 't_preenregistrement_compte_client', 't_ordonnance_client_prevente',
  't_contre_indication_levee', 'notification_vente', 'kit_vente', 't_fidelite_mouvement', 't_preenregistrement_detail'];
const IDS = new Set();
function retirerVentes() {
  const liste = [...IDS].filter((x) => /^[0-9a-f-]{8,40}$/i.test(x)); if (!liste.length) { return 0; }
  const ids = q("SELECT GROUP_CONCAT(CONCAT('''', lg_PREENREGISTREMENT_ID, '''')) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('" + liste.join("','") + "')");
  if (!ids || ids === 'NULL') { return 0; }
  q('START TRANSACTION; DELETE FROM prix_reference_saisie WHERE vente_id IN (' + ids + ');'
    + TABLES_VENTE.map((t) => ' DELETE FROM ' + t + ' WHERE lg_PREENREGISTREMENT_ID IN (' + ids + ');').join('')
    + ' DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + ids + '); COMMIT;');
  return ids.split(',').length;
}
let caisseCreee = false;
function nettoyer() {
  const err = []; let n = 0, l = 0;
  try { n = retirerVentes(); } catch (e) { err.push('ventes : ' + e.message); }
  try { if (PARAM_AVANT !== null) { q("UPDATE t_parameters SET str_VALUE = '" + PARAM_AVANT + "' WHERE str_KEY = '" + PARAM + "'"); } } catch (e) { err.push('parametre : ' + e.message); }
  try { if (caisseCreee) { q("DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID = 'e2e-sonde-cout'"); caisseCreee = false; } } catch (e) { err.push('caisse : ' + e.message); }
  try { l = retirerLignes(); } catch (e) { err.push('fichier : ' + e.message); }
  if (err.length) { console.log('FAIL  nettoyage incomplet : ' + err.join(' | ')); }
  return { n, l, err };
}
const mediane = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
const moyenne = (a) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
const r1 = (x) => Math.round(x * 100) / 100;

(async () => {
  if (!PRODUIT) { console.log('FAIL  produit introuvable'); process.exit(1); }
  prendre(VERROUS[0]); prendre(VERROUS[1]);
  PARAM_AVANT = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
  LIGNES_AVANT = lignes().length;
  if (q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + USER + "' AND str_STATUT = 'is_Using'") === '0') {
    q("INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED, lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)"
      + " VALUES ('e2e-sonde-cout', '" + USER + "', 0, 0, CURDATE(), NOW(), '" + USER + "', NOW(), '" + USER + "', 'is_Using')");
    caisseCreee = true;
  }
  const nav = NAV === 'firefox'
    ? await firefox.launch({ channel: 'moz-firefox', executablePath: 'C:/Program Files/Mozilla Firefox/firefox.exe', headless: process.env.E2E_VISIBLE !== '1' })
    : await chromium.launch({ channel: NAV === 'edge' ? 'msedge' : undefined, headless: process.env.E2E_VISIBLE !== '1' });
  const ctx = await nav.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('prestige.alerteWhatsApp.masquee', String(Date.now() + 1800000)); } catch (e) { /* */ }
    /* mesure du test, identique avec et sans sonde, posee avant tout script de la page */
    window.__frappes = [];
    window.addEventListener('keydown', (e) => { if (!e.isTrusted) { return; } const t0 = e.timeStamp; requestAnimationFrame(() => setTimeout(() => { window.__frappes.push(performance.now() - t0); }, 0)); }, true);
  });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(String(e.message).slice(0, 200)));

  await page.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await page.click('#str_login'); await page.keyboard.type(ENV_E2E.LOGIN, { delay: 20 });
  await page.click('#str_password'); await page.keyboard.type('e2etest', { delay: 20 });
  await page.click('#login');
  await page.waitForURL('**/general/**', { timeout: 60000 });

  const sel = (x) => page.evaluate((y) => { const c = Ext.ComponentQuery.query(y)[0]; return c && c.inputEl ? '#' + c.inputEl.id : (c && c.el ? '#' + c.el.dom.id : null); }, x);
  const fermerBoite = async () => {
    const s = await page.evaluate(() => { const b = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; const o = b && (b.down('button[itemId=ok]') || b.down('button[itemId=yes]')); return o && o.el ? '#' + o.el.dom.id : null; });
    if (s) { await page.click(s); await page.waitForTimeout(400); }
  };
  const preparer = async (valeur) => {
    q("UPDATE t_parameters SET str_VALUE = '" + valeur + "' WHERE str_KEY = '" + PARAM + "'");
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && window.PrestigeSondeGels, null, { timeout: 90000 });
    await page.waitForTimeout(3000);
    await page.evaluate(() => testextjs.app.getController('App').onRedirectTo('doventemanager', { isEdit: false, record: {} }));
    await page.waitForFunction(() => Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #produit').length > 0, null, { timeout: 30000 });
    await page.waitForTimeout(1500); await fermerBoite();
    await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #produit'));
    await page.keyboard.type(PRODUIT, { delay: 120 });
    await page.waitForSelector('.x-boundlist-item', { state: 'visible', timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #qtyField'));
    await page.keyboard.press('Control+A'); await page.keyboard.type('1'); await page.keyboard.press('Enter');
    await page.waitForTimeout(1200); await fermerBoite();
    const id = await page.evaluate(() => { const v = testextjs.app.getController('VenteCtr').current; return v ? v.lgPREENREGISTREMENTID : null; });
    if (id) { IDS.add(id); }
    await page.evaluate(() => {
      const C = Ext.layout.Context.prototype; window.__mep = { runs: 0 };
      if (!C.__compte) { const o = C.run; C.run = function () { __mep.runs++; return o.apply(this, arguments); }; C.__compte = true; }
    });
    return page.evaluate(() => PrestigeSondeGels.actif);
  };
  const frappeReelle = async () => {
    await page.click(await sel('doventemanager #contenu #montantRecu'));
    await page.keyboard.press('Control+A'); await page.keyboard.press('Delete'); await page.waitForTimeout(500);
    await page.evaluate(() => { __frappes.length = 0; });
    const runs = [];
    for (let i = 0; i < 10; i++) {
      for (const k of ['1', '2', '3', 'Backspace']) {
        await page.evaluate(() => { __mep.runs = 0; });
        await page.keyboard.press(k); await page.waitForTimeout(160);
        runs.push(await page.evaluate(() => __mep.runs));
      }
      await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.waitForTimeout(200);
    }
    await page.waitForTimeout(300);
    return { delais: await page.evaluate(() => __frappes.slice()), runs };
  };
  /* cout propre : 2 000 touches simulees (sans traitement de l'ecran : evenement sur un element hors d'ExtJS) */
  const coutPropre = () => page.evaluate(() => new Promise((fin) => {
    const el = document.createElement('input'); el.id = 'banc-sonde'; document.body.appendChild(el); el.focus();
    const N = 2000, t0 = performance.now();
    for (let i = 0; i < N; i++) { el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true })); }
    const tSync = performance.now() - t0;
    requestAnimationFrame(() => setTimeout(() => setTimeout(() => { const t = performance.now() - t0; el.remove(); fin({ sync: tSync / N, total: t }); }, 0), 0));
  }));

  const mesures = { 0: { delais: [], runs: [], propre: [] }, 1: { delais: [], runs: [], propre: [] } };
  for (let t = 0; t < TOURS; t++) {
    for (const v of (t % 2 ? ['1', '0'] : ['0', '1'])) {
      const actif = await preparer(v);
      ok('tour ' + (t + 1) + ', parametre ' + v + ' : sonde ' + (v === '1' ? 'active' : 'absente'), actif === (v === '1'));
      const f = await frappeReelle();
      mesures[v].delais.push(...f.delais); mesures[v].runs.push(...f.runs);
      mesures[v].propre.push(await coutPropre());
    }
  }
  const s0 = mesures[0], s1 = mesures[1];
  const st = (m) => ({ n: m.delais.length, mediane: r1(mediane(m.delais)), moyenne: r1(moyenne(m.delais)), pire: r1(Math.max(...m.delais)), mepParTouche: r1(moyenne(m.runs)) });
  console.log('   sans sonde : ' + JSON.stringify(st(s0)));
  console.log('   avec sonde : ' + JSON.stringify(st(s1)));
  ok('frappe reelle : mediane du delai avec sonde <= sans + 2 ms', st(s1).mediane <= st(s0).mediane + 2, st(s1).mediane + ' / ' + st(s0).mediane);
  ok('frappe reelle : memes mises en page par touche', st(s1).mepParTouche === st(s0).mepParTouche && Math.max(...s1.runs) === Math.max(...s0.runs), st(s1).mepParTouche + ' / ' + st(s0).mepParTouche);
  /* le traitement differe des 2 000 touches s'ajoute au temps total : (total avec - total sans) / 2 000 */
  const pt0 = moyenne(s0.propre.map((x) => x.total)), pt1 = moyenne(s1.propre.map((x) => x.total));
  const parTouche = (pt1 - pt0) / 2000;
  console.log('   cout propre, 2 000 touches : sans ' + r1(pt0) + ' ms, avec ' + r1(pt1) + ' ms ; par touche ' + r1(parTouche) + ' ms ; part immediate ' + r1(moyenne(s1.propre.map((x) => x.sync)) - moyenne(s0.propre.map((x) => x.sync))) + ' ms');
  ok('cout propre de la sonde : <= 2 ms par touche', parTouche <= 2, r1(parTouche) + ' ms');

  /* envoi : sur une page ou la sonde est active (le dernier tour peut l'avoir laissee eteinte) */
  ok('frappe reelle : une mesure par touche tapee (' + TOURS * 60 + ' de chaque cote)', s0.delais.length === TOURS * 60 && s1.delais.length === TOURS * 60, s0.delais.length + ' / ' + s1.delais.length);
  await preparer('1');
  const envoi = await page.evaluate(() => {
    for (let i = 0; i < 200; i++) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' })); }
    return new Promise((fin) => setTimeout(() => {
      try { const t = performance.now(); const r = PrestigeSondeGels.envoyer(); const d = performance.now() - t; fin({ ms: d, n: r ? r.touches.total : 0 }); } catch (e) { fin({ ms: -1, n: 0, erreur: String(e) }); }
    }, 200));
  });
  ok('envoi : appel rendu en moins de 20 ms (resume parti en arriere-plan)', envoi.ms >= 0 && envoi.ms < 20 && envoi.n > 0, r1(envoi.ms) + ' ms pour ' + envoi.n + ' touches');
  const sauve = await page.evaluate(() => {
    const t = Array.from({ length: 5000 }, (_, i) => ({ date: '2026-12-10', heure: '10:00:00', delaiMs: i % 300, touche: 'x', champ: 'montantRecu-inputEl', ecran: 'doventemanager' }));
    const t0 = performance.now(); localStorage.setItem('banc-sonde', JSON.stringify(t)); const d = performance.now() - t0; localStorage.removeItem('banc-sonde');
    return d;
  });
  ok('sauvegarde locale de 5 000 touches (toutes les 10 s au plus) : moins de 50 ms', sauve < 50, r1(sauve) + ' ms');
  ok('aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  await nav.close();

  const { n, l, err } = nettoyer();
  ok('bilan : ventes du test retirees (' + n + '), lignes du fichier retirees (' + l + '), parametre remis', !err.length && lignes().length === LIGNES_AVANT
    && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'") === PARAM_AVANT, err.join(' | '));
  lever();
  const ko = res.filter((r) => !r.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + ' PASS');
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error('ERREUR: ' + (e && e.stack || e)); try { nettoyer(); } catch (x) { /* */ } lever(); process.exit(2); });
