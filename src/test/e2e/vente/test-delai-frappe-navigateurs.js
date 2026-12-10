/*
 * DELAI DE FRAPPE A L'ECRAN DE VENTE, PAR NAVIGATEUR (retour du 10/12, capitale : sur la caisse 1 sous Edge, les
 * frappes - produit, quantite, montant recu - mettent parfois du temps ; la caisse 2 sous Firefox n'a pas le souci).
 *
 * Le test joue la caisse au clavier, comme la caissiere : connexion, ecran de vente, puis pour cinq produits le CIP
 * tape touche par touche, le choix dans la liste, la quantite 2 et Entree ; enfin le montant recu (millier superieur au net) tape touche par
 * touche. Chaque frappe est mesuree dans la page, de deux facons independantes :
 *   - Event Timing (PerformanceObserver « event ») : duree de l'evenement, de la frappe a l'image suivante, telle que
 *     le navigateur la mesure lui-meme (Edge/Chromium et Firefox) ;
 *   - mesure propre : de l'horodatage de la frappe a l'image affichee apres elle (requestAnimationFrame puis tache).
 * Le navigateur est choisi par NAV : edge (Edge installe), firefox (Firefox installe), chromium (reference).
 *
 * Compatibilite, dans chaque navigateur : aucune erreur JavaScript non attrapee, aucune reponse 5xx, cinq lignes dans
 * le panier et en base (quantite 2 chacune), monnaie rendue = montant recu - net a payer (base), pas de defilement
 * horizontal a 1366 x 768.
 * Bilan : la vente abandonnee est retiree (en-tete, lignes, tables liees), le stock des cinq produits est identique
 * avant / apres, aucun mouvement de stock (hmvtproduit) pour ses lignes.
 *
 * Verrous : verrou du domaine (verrou-tests-ecran-<domaine>) et verrou global (mesure de temps), attendus puis leves.
 * Usage : NAV=edge DB_TEST=appaul E2E_BASE_LIBRE=1 E2E_URL=http://localhost:8080/prestige E2E_DOMAINE=domain1
 *         node vente/test-delai-frappe-navigateurs.js
 */
const { chromium, firefox } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const NAV = (process.env.NAV || 'edge').toLowerCase();
const URL = (process.env.E2E_URL || 'http://localhost:8080/prestige').replace(/\/$/, '');
const DOMAINE = process.env.E2E_DOMAINE || 'domain1';
const PLAFOND_P95 = Number(process.env.PLAFOND_P95 || 200); // ms : au-dela, une frappe se ressent
const FRAPPE = Number(process.env.FRAPPE || 140);          // ms entre deux touches (caissiere rapide)
const NB_PRODUITS = Number(process.env.NB_PRODUITS || 5);

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();

/* ---------- verrous ---------- */
const RACINE = 'D:/projet/p3';
const VERROUS = [path.join(RACINE, 'verrou-tests-ecran-' + DOMAINE), path.join(RACINE, 'verrou-tests-ecran')];
const pris = [];
function prendre(dir) {
  const debut = Date.now();
  for (;;) {
    try {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'qui'), 'delai de frappe ' + NAV + ' (' + DOMAINE + '), pid ' + process.pid + ', ' + new Date().toISOString());
      pris.push(dir); return;
    } catch (e) {
      if (e.code !== 'EEXIST') { throw e; }
      if ((Date.now() - debut) % 60000 < 2000) { let qui = ''; try { qui = fs.readFileSync(path.join(dir, 'qui'), 'utf8'); } catch (x) { /* */ } console.log('   verrou occupe (' + qui + '), attente...'); }
      execFileSync(process.execPath, ['-e', 'setTimeout(()=>{},2000)']);
    }
  }
}
function lever() { while (pris.length) { const d = pris.pop(); try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* */ } } }
process.on('exit', lever);

/* ---------- jeu d'essai ---------- */
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const PRODUITS = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE BETWEEN 300 AND 900"
  + " AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT " + NB_PRODUITS).split('\n').filter(Boolean).map((l) => l.split('|'));
const IDS = PRODUITS.map((p) => "'" + p[0] + "'").join(',');
const stocks = () => q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE, '/', int_NUMBER) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '1' AND lg_FAMILLE_ID IN (" + IDS + ')');
const STOCK_AVANT = stocks();
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
let caisseCreee = false;
let RECU = 0;
const ventes = () => q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_USER_ID = '" + USER + "' AND dt_CREATED >= '" + DEBUT + "'").split('\n').filter(Boolean);
const TABLES_VENTE = ['t_preenregistrement_compte_client_tiers_payent', 't_preenregistrement_compte_client', 't_ordonnance_client_prevente',
  't_contre_indication_levee', 'notification_vente', 'kit_vente', 't_fidelite_mouvement', 't_preenregistrement_detail'];
function retirer() {
  const v = ventes();
  if (v.length) {
    const l = v.map((x) => "'" + x + "'").join(',');
    q("DELETE FROM prix_reference_saisie WHERE vente_id IN (" + l + ');'
      + TABLES_VENTE.map((t) => ' DELETE FROM ' + t + ' WHERE lg_PREENREGISTREMENT_ID IN (' + l + ');').join('')
      + ' DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + l + ');');
  }
  if (caisseCreee) { q("DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID = 'e2e-frappe-caisse'"); caisseCreee = false; }
}
function poser() {
  if (q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + USER + "' AND str_STATUT = 'is_Using'") === '0') {
    q("INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED, lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)"
      + " VALUES ('e2e-frappe-caisse', '" + USER + "', 0, 0, CURDATE(), NOW(), '" + USER + "', NOW(), '" + USER + "', 'is_Using')");
    caisseCreee = true;
  }
}

/* ---------- mesure dans la page ---------- */
const SONDE = () => {
  window.__frappes = []; window.__evt = []; window.__longues = [];
  const champ = () => { const a = document.activeElement; if (!a) { return '?'; } const c = window.Ext && Ext.getCmp && a.id && Ext.getCmp(a.id.replace(/-inputEl$/, '')); return (c && (c.itemId || c.name)) || a.id || a.tagName; };
  document.addEventListener('keydown', (e) => {
    const t0 = e.timeStamp, cle = e.key, ch = champ();
    requestAnimationFrame(() => setTimeout(() => { window.__frappes.push({ cle, champ: ch, ms: performance.now() - t0 }); }, 0));
  }, true);
  try {
    new PerformanceObserver((l) => { for (const x of l.getEntries()) { if (/^key|^input$|^beforeinput$/.test(x.name)) { window.__evt.push({ type: x.name, ms: x.duration, traitement: x.processingEnd - x.processingStart }); } } })
      .observe({ type: 'event', durationThreshold: 16, buffered: true });
  } catch (e) { window.__evt = null; }
  try { new PerformanceObserver((l) => { for (const x of l.getEntries()) { window.__longues.push(x.duration); } }).observe({ type: 'longtask', buffered: true }); } catch (e) { window.__longues = null; }
};
const stat = (a) => {
  if (!a || !a.length) { return { n: 0 }; }
  const s = a.slice().sort((x, y) => x - y), p = (k) => s[Math.min(s.length - 1, Math.floor(k * s.length))];
  return { n: s.length, med: Math.round(p(0.5)), p95: Math.round(p(0.95)), max: Math.round(s[s.length - 1]), lentes100: s.filter((x) => x > 100).length };
};

async function lancerNav() {
  const headless = process.env.E2E_VISIBLE !== '1';
  if (NAV === 'edge') { return chromium.launch({ channel: 'msedge', headless }); }
  if (NAV === 'firefox') { return firefox.launch({ channel: 'moz-firefox', executablePath: process.env.FIREFOX || 'C:/Program Files/Mozilla Firefox/firefox.exe', headless }); }
  return chromium.launch({ headless });
}

(async () => {
  ok('jeu d essai : ' + NB_PRODUITS + ' produits au comptant avec stock', PRODUITS.length === NB_PRODUITS, PRODUITS.map((p) => p[1]).join(' '));
  prendre(VERROUS[0]); prendre(VERROUS[1]);
  poser();
  const navigateur = await lancerNav();
  const version = navigateur.version();
  const ctx = await navigateur.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('prestige.alerteWhatsApp.masquee', String(Date.now() + 1800000)); } catch (e) { /* */ } });
  const page = await ctx.newPage();
  const erreursJs = [], erreursConsole = [], reponses5xx = [], reponses4xx = [];
  page.on('pageerror', (e) => erreursJs.push(String(e.message).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') { erreursConsole.push(m.text().slice(0, 200)); } });
  page.on('response', (r) => { if (r.status() >= 500) { reponses5xx.push(r.status() + ' ' + r.url().slice(0, 120)); } else if (r.status() >= 400) { reponses4xx.push(r.status() + ' ' + r.url().slice(0, 120)); } });
  console.log('   navigateur : ' + NAV + ' ' + version + ' ; ' + URL + ' ; base ' + ENV_E2E.BASE);

  /* connexion au clavier */
  await page.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await page.click('#str_login'); await page.keyboard.type(ENV_E2E.LOGIN, { delay: 30 });
  await page.click('#str_password'); await page.keyboard.type('e2etest', { delay: 30 });
  await page.click('#login');
  await page.waitForURL('**/general/**', { timeout: 60000 });
  await page.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.evaluate(SONDE);

  /* ecran de vente */
  await page.evaluate(() => testextjs.app.getController('App').onRedirectTo('doventemanager', { isEdit: false, record: {} }));
  await page.waitForFunction(() => Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #produit').length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const fermerBoite = async () => {
    const sel = await page.evaluate(() => { const b = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; const o = b && b.down('button[itemId=ok]'); return o && o.el ? '#' + o.el.dom.id : null; });
    if (sel) { await page.click(sel); await page.waitForTimeout(400); }
  };
  await fermerBoite();
  await page.evaluate(() => { window.__frappes = []; if (window.__evt) { window.__evt = []; } if (window.__longues) { window.__longues = []; } });

  const sel = (q2) => page.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0]; return c && c.inputEl ? '#' + c.inputEl.id : null; }, q2);
  const lignesPanier = () => page.evaluate(() => {
    for (const g of Ext.ComponentQuery.query('doventemanager gridpanel')) { const s = g.getStore(); if (s && s.getCount() > 0 && s.getAt(0).get('lgPREENREGISTREMENTDETAILID')) { return s.getCount(); } }
    return 0;
  });
  const t0 = Date.now();
  for (let i = 0; i < PRODUITS.length; i++) {
    const avant = await lignesPanier();
    await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #produit'));
    await page.keyboard.type(PRODUITS[i][1], { delay: FRAPPE });
    await page.waitForSelector('.x-boundlist-item', { state: 'visible', timeout: 20000 }).catch(async (e) => {
      const d = await page.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #produit')[0];
        return { saisi: c.inputEl.dom.value, raw: c.getRawValue(), focus: document.activeElement && document.activeElement.id, champ: c.inputEl.id,
          enCours: c.getStore().isLoading(), nb: c.getStore().getCount(), liste: !!(c.picker && c.picker.isVisible()) }; });
      await page.screenshot({ path: path.join(ENV_E2E.TMP, 'delai-frappe-' + NAV + '-liste.png') });
      throw new Error('liste du produit absente : ' + JSON.stringify(d));
    });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #qtyField'));
    await page.keyboard.press('Control+A');
    await page.keyboard.type('2', { delay: FRAPPE });
    await page.keyboard.press('Enter');
    await page.waitForFunction((n) => {
      for (const g of Ext.ComponentQuery.query('doventemanager gridpanel')) { const s = g.getStore(); if (s && s.getCount() > n && s.getAt(0).get('lgPREENREGISTREMENTDETAILID')) { return true; } }
      return false;
    }, avant, { timeout: 20000 }).catch(() => {});
    await fermerBoite();
  }
  /* montant recu, touche par touche : billet(s) arrondi(s) au millier superieur, sous 5 chiffres (a 5 chiffres ou
     au-dela du seuil de monnaie, l'ecran demande une confirmation voulue, hors du sujet de la mesure) */
  const venteEnCours = await page.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); return c.current ? c.current.lgPREENREGISTREMENTID : null; });
  const NET = venteEnCours ? Number(q("SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + venteEnCours + "'")) : 0;
  RECU = Math.ceil((NET + 1) / 1000) * 1000;
  const recu = await sel('doventemanager #contenu #montantRecu');
  await page.click(recu);
  await page.waitForTimeout(Number(process.env.ATTENTE_RECU || 300)); // temps humain entre le clic et la 1re touche (sous 100 ms, Chromium/Edge
  // perdent la 1re touche : selection differee de selectOnFocus ; a 100 ms et plus, aucune perte - essais du 10/12)
  await page.keyboard.press('Control+A');
  await page.keyboard.type(String(RECU), { delay: FRAPPE });
  await page.waitForTimeout(1200);
  const dureeTotale = Date.now() - t0;

  const mesures = await page.evaluate(() => ({ frappes: window.__frappes, evt: window.__evt, longues: window.__longues }));
  const etat = await page.evaluate(() => {
    const v = Ext.ComponentQuery.query('doventemanager')[0];
    const val = (x) => { const c = v.down('#contenu ' + x) || v.down(x); return c ? String(c.getValue ? c.getValue() : c.value) : null; };
    const ctrl = testextjs.app.getController('VenteCtr');
    return { recu: val('#montantRecu'), remis: val('#montantRemis'), net: val('#montantNet') || val('#montantField'),
      recus: Ext.ComponentQuery.query('doventemanager #montantRecu').map((c) => c.isVisible() + ':' + c.getValue() + ':' + c.inputEl.dom.value).join(' ; '),
      vente: ctrl.current ? ctrl.current.lgPREENREGISTREMENTID : null,
      defileH: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  await navigateur.close();

  /* ---------- resultats ---------- */
  const parChamp = {};
  for (const f of mesures.frappes) { (parChamp[f.champ] = parChamp[f.champ] || []).push(f.ms); }
  const toutes = stat(mesures.frappes.map((f) => f.ms));
  console.log('   duree du parcours : ' + dureeTotale + ' ms ; frappes : ' + JSON.stringify(toutes));
  for (const c of Object.keys(parChamp)) { console.log('     champ ' + c + ' : ' + JSON.stringify(stat(parChamp[c]))); }
  console.log('   Event Timing (> 16 ms) : ' + (mesures.evt ? JSON.stringify(stat(mesures.evt.map((e) => e.ms))) + ' ; traitement JS : ' + JSON.stringify(stat(mesures.evt.map((e) => e.traitement))) : 'non pris en charge'));
  console.log('   taches longues (> 50 ms) : ' + (mesures.longues ? JSON.stringify(stat(mesures.longues)) : 'non pris en charge par ce navigateur'));
  fs.writeFileSync(path.join(ENV_E2E.TMP, 'delai-frappe-' + NAV + '.json'), JSON.stringify({ nav: NAV, version, dureeTotale, toutes, parChamp: Object.fromEntries(Object.entries(parChamp).map(([k, v]) => [k, stat(v)])), evt: mesures.evt && stat(mesures.evt.map((e) => e.ms)), longues: mesures.longues && stat(mesures.longues), etat }, null, 1));

  ok('frappes mesurees (' + toutes.n + ')', toutes.n >= NB_PRODUITS * 8 + 4);
  ok('delai de frappe p95 <= ' + PLAFOND_P95 + ' ms', toutes.p95 <= PLAFOND_P95, 'p95 ' + toutes.p95 + ' ms, max ' + toutes.max + ' ms');

  /* compatibilite */
  const v = etat.vente;
  const lignesBase = v ? q("SELECT CONCAT(COUNT(*), '|', COALESCE(SUM(int_QUANTITY = 2), 0)) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "'") : '0|0';
  ok('compat : aucune erreur JavaScript', erreursJs.length === 0, erreursJs.join(' || '));
  ok('compat : aucune reponse 5xx', reponses5xx.length === 0, reponses5xx.join(' || '));
  ok('compat : ' + NB_PRODUITS + ' lignes en base, quantite 2 chacune', lignesBase === NB_PRODUITS + '|' + NB_PRODUITS, lignesBase);
  const net = v ? Number(q("SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'")) : NaN;
  const remis = Number(String(etat.remis).replace(/[^\d-]/g, ''));
  ok('compat : montant recu ' + RECU + ' affiche', RECU > 0 && RECU < 10000 && Number(etat.recu) === RECU, etat.recu + ' (champs : ' + etat.recus + ')');
  ok('compat : monnaie rendue = recu - net', remis === RECU - net, 'remis ' + etat.remis + ' ; net base ' + net);
  ok('compat : pas de defilement horizontal a 1366 x 768', !etat.defileH);
  if (reponses4xx.length) { console.log('   (reponses 4xx, pour information : ' + reponses4xx.slice(0, 3).join(' || ') + ')'); }
  if (erreursConsole.length) { console.log('   (console, pour information : ' + erreursConsole.length + ' erreur(s) : ' + erreursConsole.slice(0, 3).join(' || ') + ')'); }

  /* bilan */
  const lignesIds = v ? q("SELECT GROUP_CONCAT(CONCAT('''', lg_PREENREGISTREMENT_DETAIL_ID, '''')) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "'") : '';
  const mvts = lignesIds && lignesIds !== 'NULL' ? q('SELECT COUNT(*) FROM hmvtproduit WHERE lg_PREENREGISTREMENT_DETAIL_ID IN (' + lignesIds + ')') : '0';
  ok('bilan : aucun mouvement de stock pour la vente non cloturee', mvts === '0', mvts);
  retirer();
  ok('bilan : vente retiree (aucune vente du test en base)', ventes().length === 0);
  ok('bilan : stock des produits identique avant / apres', stocks() === STOCK_AVANT);
  lever();
  const ko = res.filter((r) => !r.c);
  console.log('\n== ' + NAV + ' ' + version + ' : ' + (res.length - ko.length) + '/' + res.length);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => { console.error('ERREUR: ' + (e && e.stack || e)); try { retirer(); } catch (x) { /* */ } lever(); process.exit(2); });
