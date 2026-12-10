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
const PLAFOND_MAX = Number(process.env.PLAFOND_MAX || 300); // ms : pire frappe admise, champ par champ
const PLAFOND_LISTE = Number(process.env.PLAFOND_LISTE || 1500); // ms : de la derniere touche du CIP a la liste du bon produit
const FRAPPE = Number(process.env.FRAPPE || 140);          // ms entre deux touches (caissiere rapide)
const NB_PRODUITS = Number(process.env.NB_PRODUITS || 5);
const PRIX_MIN = 300, PRIX_MAX = 900;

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
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE BETWEEN " + PRIX_MIN + " AND " + PRIX_MAX + ""
  + " AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT " + NB_PRODUITS).split('\n').filter(Boolean).map((l) => l.split('|'));
const IDS = PRODUITS.map((p) => "'" + p[0] + "'").join(',');
const stocks = () => q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE, '/', int_NUMBER) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '1' AND lg_FAMILLE_ID IN (" + IDS + ')');
let STOCK_AVANT = '';
let DEBUT = '';
let caisseCreee = false;
let RECU = 0;
let VENTE = null; // identifiant de LA vente du test, lu a l'ecran des la premiere ligne : seule vente retiree
const ventes = () => q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_USER_ID = '" + USER + "' AND dt_CREATED >= '" + DEBUT + "'").split('\n').filter(Boolean);
/* traces liees a la vente du test, table par table (bilan : toutes a 0 apres le retrait) */
const traces = (id) => {
  const l = "'" + id + "'";
  return q("SELECT CONCAT_WS(' ', 'detail=', (SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = " + l + "),"
    + " 'entete=', (SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = " + l + "),"
    + " 'tp=', (SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = " + l + "),"
    + " 'cc=', (SELECT COUNT(*) FROM t_preenregistrement_compte_client WHERE lg_PREENREGISTREMENT_ID = " + l + "),"
    + " 'reglement=', (SELECT COUNT(*) FROM vente_reglement WHERE vente_id = " + l + "),"
    + " 'mvttransaction=', (SELECT COUNT(*) FROM mvttransaction WHERE vente_id = " + l + " OR pkey = " + l + "),"
    + " 'exclu=', (SELECT COUNT(*) FROM vente_exclu WHERE preenregistrement_id = " + l + "),"
    + " 'prixref=', (SELECT COUNT(*) FROM prix_reference_saisie WHERE vente_id = " + l + "))");
};
const TABLES_VENTE = ['t_preenregistrement_compte_client_tiers_payent', 't_preenregistrement_compte_client', 't_ordonnance_client_prevente',
  't_contre_indication_levee', 'notification_vente', 'kit_vente', 't_fidelite_mouvement', 't_preenregistrement_detail'];
function retirer() {
  if (VENTE) {
    const l = "'" + VENTE + "'";
    q('START TRANSACTION; DELETE FROM prix_reference_saisie WHERE vente_id = ' + l + ';'
      + TABLES_VENTE.map((t) => ' DELETE FROM ' + t + ' WHERE lg_PREENREGISTREMENT_ID = ' + l + ';').join('')
      + ' DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = ' + l + '; COMMIT;');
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
  STOCK_AVANT = stocks();
  DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
  poser();
  const navigateur = await lancerNav();
  const version = navigateur.version();
  const ctx = await navigateur.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('prestige.alerteWhatsApp.masquee', String(Date.now() + 1800000)); } catch (e) { /* */ } });
  const page = await ctx.newPage();
  const erreursJs = [], erreursConsole = [], reponses5xx = [], reponses4xx = [];
  page.on('pageerror', (e) => erreursJs.push(String(e.message).slice(0, 200)));
  page.on('console', (m) => { if (m.type() === 'error') { erreursConsole.push(m.text().slice(0, 200)); } });
  let connecte = false; const reponses4xxConnecte = [];
  page.on('response', (r) => { if (r.status() >= 500) { reponses5xx.push(r.status() + ' ' + r.url().slice(0, 120)); } else if (r.status() >= 400) { (connecte ? reponses4xxConnecte : reponses4xx).push(r.status() + ' ' + r.url().slice(0, 120)); } });
  console.log('   navigateur : ' + NAV + ' ' + version + ' ; ' + URL + ' ; base ' + ENV_E2E.BASE);

  /* connexion au clavier */
  await page.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await page.click('#str_login'); await page.keyboard.type(ENV_E2E.LOGIN, { delay: 30 });
  await page.click('#str_password'); await page.keyboard.type('e2etest', { delay: 30 });
  await page.click('#login');
  await page.waitForURL('**/general/**', { timeout: 60000 });
  await page.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await page.waitForTimeout(3000);
  connecte = true;
  await page.evaluate(SONDE);
  /* controle du test lui-meme (mutation) : INJECTER_LENTEUR=ms bloque la page a chaque frappe dans le montant recu */
  if (Number(process.env.INJECTER_LENTEUR || 0) > 0) {
    await page.evaluate((ms) => document.addEventListener('keydown', () => { const a = document.activeElement; if (a && /montantRecu/.test(a.id + ' ' + (window.Ext && Ext.getCmp(a.id.replace(/-inputEl$/, '')) || {}).itemId)) { const t = performance.now(); while (performance.now() - t < ms) { /* */ } } }, true), Number(process.env.INJECTER_LENTEUR));
  }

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
  const delaisListe = [], produitsListe = [];
  for (let i = 0; i < PRODUITS.length; i++) {
    const avant = await lignesPanier();
    await page.click(await sel('doventemanager #contenu [xtype=fieldcontainer] #produit'));
    await page.keyboard.type(PRODUITS[i][1].slice(0, -1), { delay: FRAPPE });
    await page.waitForTimeout(FRAPPE);
    await page.evaluate(() => { window.__tListe = performance.now(); });
    await page.keyboard.type(PRODUITS[i][1].slice(-1));
    /* de la derniere touche a l'affichage de la liste qui montre le produit cherche (et pas celle d'une saisie precedente) */
    const vu = await page.waitForFunction((cip) => {
      const c = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #produit')[0];
      if (!c.picker || !c.picker.isVisible() || c.getStore().isLoading() || !c.getStore().getCount()) { return false; }
      const r = c.getStore().getAt(0);
      return JSON.stringify(r.data).indexOf(cip) >= 0 ? { ms: performance.now() - window.__tListe, n: c.getStore().getCount() } : false;
    }, PRODUITS[i][1], { timeout: 20000, polling: 'raf' }).then((h) => h.jsonValue()).catch(() => null);
    if (vu) { delaisListe.push(vu.ms); produitsListe.push(vu.n); }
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
    if (!VENTE) { VENTE = await page.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); return c.current ? c.current.lgPREENREGISTREMENTID : null; }); }
  }
  /* montant recu, touche par touche : billet(s) arrondi(s) au millier superieur au net */
  const venteEnCours = await page.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); return c.current ? c.current.lgPREENREGISTREMENTID : null; });
  const NET = venteEnCours ? Number(q("SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + venteEnCours + "'")) : 0;
  RECU = Math.ceil((NET + 1) / 1000) * 1000;
  const recu = await sel('doventemanager #contenu #montantRecu');
  await page.click(recu);
  await page.waitForTimeout(Number(process.env.ATTENTE_RECU || 300)); // temps humain entre le clic et la 1re touche (sous 100 ms, Chromium/Edge
  // perdent la 1re touche : selection differee de selectOnFocus ; a 100 ms et plus, aucune perte - essais du 10/12)
  await page.keyboard.press('Control+A');
  await page.keyboard.type(String(RECU), { delay: FRAPPE });
  await page.waitForTimeout(800);
  /* montant a 5 chiffres superieur a la vente : l'ecran demande confirmation (voulu) ; la caissiere confirme */
  let confirme = false;
  const oui = await page.evaluate(() => { const b = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; const o = b && b.down('button[itemId=yes]'); return o && o.el ? '#' + o.el.dom.id : null; });
  if (oui) { await page.click(oui); confirme = true; await page.waitForTimeout(800); }
  console.log('   montant recu ' + RECU + ' pour un net de ' + NET + (confirme ? ' (confirmation a 5 chiffres acceptee)' : ''));
  const dureeTotale = Date.now() - t0;

  const mesures = await page.evaluate(() => ({ frappes: window.__frappes, evt: window.__evt, longues: window.__longues }));
  const etat = await page.evaluate(() => {
    const v = Ext.ComponentQuery.query('doventemanager')[0];
    const val = (x) => { const c = v.down('#contenu ' + x) || v.down(x); return c ? String(c.getValue ? c.getValue() : c.value) : null; };
    const ctrl = testextjs.app.getController('VenteCtr');
    return { recu: val('#montantRecu'), remis: val('#montantRemis'), net: val('#montantNet') || val('#montantField'),
      recus: Ext.ComponentQuery.query('doventemanager #montantRecu').map((c) => c.isVisible() + ':' + c.getValue() + ':' + c.inputEl.dom.value).join(' ; '),
      vente: ctrl.current ? ctrl.current.lgPREENREGISTREMENTID : null,
      defileH: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      defilePanneau: (() => { const e = v.down('#contenu'); const d = e && e.el && e.el.dom; return d ? d.scrollWidth > d.clientWidth + 1 : null; })() };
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
  for (const c of ['produit', 'qtyField', 'montantRecu']) {
    const st = stat(parChamp[c]);
    ok('delai de frappe, champ ' + c + ' : p95 <= ' + PLAFOND_P95 + ' ms et pire <= ' + PLAFOND_MAX + ' ms', st.n > 0 && st.p95 <= PLAFOND_P95 && st.max <= PLAFOND_MAX, JSON.stringify(st));
  }
  const sl = stat(delaisListe);
  console.log('   liste des produits (derniere touche -> liste du bon produit) : ' + JSON.stringify(sl) + ' ; produits par liste : ' + produitsListe.join(','));
  ok('recherche produit : la liste du bon produit s affiche ' + NB_PRODUITS + ' fois, pire <= ' + PLAFOND_LISTE + ' ms', sl.n === NB_PRODUITS && sl.max <= PLAFOND_LISTE, JSON.stringify(sl));

  /* compatibilite */
  const v = etat.vente;
  const lignesBase = v ? q("SELECT CONCAT(COUNT(*), '|', COALESCE(SUM(int_QUANTITY = 2), 0)) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "'") : '0|0';
  ok('compat : aucune erreur JavaScript', erreursJs.length === 0, erreursJs.join(' || '));
  ok('compat : aucune reponse 5xx', reponses5xx.length === 0, reponses5xx.join(' || '));
  ok('compat : ' + NB_PRODUITS + ' lignes en base, quantite 2 chacune', lignesBase === NB_PRODUITS + '|' + NB_PRODUITS, lignesBase);
  const produitsBase = v ? q("SELECT GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "'") : '';
  ok('compat : les lignes en base sont exactement les produits saisis', produitsBase === PRODUITS.map((p) => p[0]).sort().join(','), produitsBase);
  ok('compat : la vente lue a la 1re ligne est celle de la fin', VENTE && VENTE === v, VENTE + ' / ' + v);
  ok('compat : aucune reponse 4xx apres la connexion', reponses4xxConnecte.length === 0, reponses4xxConnecte.join(' || '));
  const net = v ? Number(q("SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'")) : NaN;
  const remis = Number(String(etat.remis).replace(/[^\d-]/g, ''));
  ok('compat : montant recu ' + RECU + ' affiche', RECU > 0 && Number(etat.recu) === RECU, etat.recu + ' (champs : ' + etat.recus + ')');
  ok('compat : monnaie rendue = recu - net', remis === RECU - net, 'remis ' + etat.remis + ' ; net base ' + net);
  ok('compat : pas de defilement horizontal a 1366 x 768 (page et panneau de vente)', !etat.defileH && etat.defilePanneau === false, 'page ' + etat.defileH + ', panneau ' + etat.defilePanneau);
  if (reponses4xx.length) { console.log('   (reponses 4xx avant connexion, pour information : ' + reponses4xx.slice(0, 3).join(' || ') + ')'); }
  if (erreursConsole.length) { console.log('   (console, pour information : ' + erreursConsole.length + ' erreur(s) : ' + erreursConsole.slice(0, 3).join(' || ') + ')'); }

  /* bilan */
  const lignesIds = v ? q("SELECT GROUP_CONCAT(CONCAT('''', lg_PREENREGISTREMENT_DETAIL_ID, '''')) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "'") : '';
  const mvts = lignesIds && lignesIds !== 'NULL' ? q('SELECT COUNT(*) FROM hmvtproduit WHERE lg_PREENREGISTREMENT_DETAIL_ID IN (' + lignesIds + ')') : '0';
  ok('bilan : aucun mouvement de stock pour la vente non cloturee', mvts === '0', mvts);
  const autres = ventes().filter((x) => x !== VENTE);
  ok('bilan : aucune autre vente du compte d essai pendant le test (rien d autre ne sera retire)', autres.length === 0, autres.join(','));
  retirer();
  const reste = VENTE ? traces(VENTE) : '';
  ok('bilan : vente du test retiree, toutes ses traces a 0', !!VENTE && reste !== '' && !/=\s*[1-9]/.test(reste), reste);
  ok('bilan : stock des produits identique avant / apres', stocks() === STOCK_AVANT);
  lever();
  const ko = res.filter((r) => !r.c);
  console.log('\n== ' + NAV + ' ' + version + ' : ' + (res.length - ko.length) + '/' + res.length);
  process.exit(ko.length ? 1 : 0);
})().catch((e) => { console.error('ERREUR: ' + (e && e.stack || e)); try { retirer(); } catch (x) { /* */ } lever(); process.exit(2); });
