/*
 * REPRISE APRES INACTIVITE (demande du 10/12) : lenteurs signalees quand on revient a un poste laisse 2-3 min ou plus.
 *
 * mesures-rum.js repere un retour apres une pause (aucune touche ni clic pendant le seuil, 2 min en production ; le test
 * le ramene a 4 s) et mesure les premieres actions du retour, puis les envoie avec les autres mesures (t_rum, type
 * REPRISE) :
 *   - « inactivite <palier> » : duree de la pause ;
 *   - « touche <palier> » : delai des 10 premieres touches (appui -> image) ;
 *   - « appel <palier> » / « appel-serveur <palier> » : premier appel au serveur, duree totale et temps du serveur ;
 *   - « recherche <palier> <chemin> » / « recherche-serveur ... » : premiere recherche (liste distante) ;
 *   - « gel <palier> » : page bloquee plus de 1 s dans la minute du retour ;
 *   - hors reprise, « recherche actif <chemin> » et « touche actif » servent de reference.
 * Le temps du serveur vient de l'en-tete Server-Timing (app;dur=) pose sur chaque reponse de l'API.
 *
 * Le test joue la caisse : ecran de vente, un CIP tape dans Produit (reference), pause, puis retour et nouveau CIP.
 * Il verifie : lignes REPRISE en base pour ce compte, temps du serveur <= duree totale, aucun texte saisi ni CIP dans
 * les cles, en-tete Server-Timing present, onglet Experience utilisateur > « Reprise apres une pause » rempli, aucune
 * fenetre ni erreur JavaScript ; chaque mesure porte le poste (nom et adresse IP). Aucune vente creee (CIP jamais valide). Mesures et caisse d'essai retirees, parametre
 * SUPPORT_RUM_ACTIF remis.
 *
 * Usage : DB_TEST=capitale_propre E2E_BASE_LIBRE=1 E2E_URL=http://localhost:18090/prestige E2E_DOMAINE=domain11
 *         node support/test-reprise-inactivite.js
 */
const { firefox } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL = (process.env.E2E_URL || 'http://localhost:8080/prestige').replace(/\/$/, '');
const DOMAINE = process.env.E2E_DOMAINE || 'domain1';
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();

const RACINE = 'D:/projet/p3';
const VERROU = path.join(RACINE, 'verrou-tests-ecran-' + DOMAINE);
let pris = false;
function prendre() {
  for (;;) {
    try { fs.mkdirSync(VERROU); fs.writeFileSync(path.join(VERROU, 'qui'), 'reprise inactivite, pid ' + process.pid); pris = true; return; } catch (e) {
      if (e.code !== 'EEXIST') { throw e; }
      console.log('   verrou occupe, attente...'); execFileSync(process.execPath, ['-e', 'setTimeout(()=>{},5000)']);
    }
  }
}
function lever() { if (pris) { try { fs.rmSync(VERROU, { recursive: true, force: true }); } catch (e) { /* */ } pris = false; } }
process.on('exit', lever);

const LOGIN = ENV_E2E.LOGIN;
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + LOGIN + "'");
const CIPS = q("SELECT f.int_CIP FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' ORDER BY f.lg_FAMILLE_ID LIMIT 2").split('\n').filter(Boolean);
let RUM_AVANT = null, DEBUT = '', caisseCreee = false;
function nettoyer() {
  const err = [];
  try { if (DEBUT) { q("DELETE FROM t_rum WHERE utilisateur IN ('" + LOGIN + "', '" + ENV_E2E.LOGIN_SUPPORT + "') AND minute >= '" + DEBUT + "'"); } } catch (e) { err.push('mesures : ' + e.message); }
  try { if (RUM_AVANT !== null) { q("UPDATE t_parameters SET str_VALUE = '" + RUM_AVANT + "' WHERE str_KEY = 'SUPPORT_RUM_ACTIF'"); } } catch (e) { err.push('parametre : ' + e.message); }
  try { if (caisseCreee) { q("DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID = 'e2e-reprise-caisse'"); caisseCreee = false; } } catch (e) { err.push('caisse : ' + e.message); }
  return err;
}

(async () => {
  let nav = null, ventesAvant = null;
  const dialogues = [], erreurs = [];
  try {
    prendre();
    RUM_AVANT = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SUPPORT_RUM_ACTIF'");
    /* les mesures sont rangees par tranche de 5 minutes */
    DEBUT = q("SELECT DATE_FORMAT(NOW() - INTERVAL 1 MINUTE - INTERVAL (MINUTE(NOW() - INTERVAL 1 MINUTE) % 5) MINUTE, '%Y-%m-%d %H:%i:00')");
    ventesAvant = q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_USER_ID = '" + USER + "'");
    q("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = 'SUPPORT_RUM_ACTIF'");
    if (q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + USER + "' AND str_STATUT = 'is_Using'") === '0') {
      q("INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED, lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)"
        + " VALUES ('e2e-reprise-caisse', '" + USER + "', 0, 0, CURDATE(), NOW(), '" + USER + "', NOW(), '" + USER + "', 'is_Using')");
      caisseCreee = true;
    }
    nav = await firefox.launch({ channel: 'moz-firefox', executablePath: 'C:/Program Files/Mozilla Firefox/firefox.exe', headless: process.env.E2E_VISIBLE !== '1' });
    const page = await (await nav.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    page.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    page.on('pageerror', (e) => erreurs.push(String(e.message).slice(0, 200)));
    await page.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await page.click('#str_login'); await page.keyboard.type(LOGIN, { delay: 20 });
    await page.click('#str_password'); await page.keyboard.type('e2etest', { delay: 20 });
    await page.click('#login');
    await page.waitForURL('**/general/**', { timeout: 60000 });
    await page.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && window.PrestigeRum, null, { timeout: 90000 });
    await page.waitForTimeout(2000);
    const reglable = await page.evaluate(() => typeof window.PrestigeRum.reglerReprise === 'function');
    ok('mesures-rum.js sait reperer une reprise apres inactivite', reglable);

    /* Server-Timing sur une reponse de l'API */
    const st = await page.evaluate(async () => (await fetch('../api/v1/app-params/value/SUPPORT_RUM_ACTIF')).headers.get('Server-Timing'));
    ok('En-tete Server-Timing (temps du serveur) sur les reponses de l API', /^app;dur=\d+(\.\d+)?$/.test(st || ''), st);

    await page.evaluate(() => testextjs.app.getController('App').onRedirectTo('doventemanager', { isEdit: false, record: {} }));
    await page.waitForFunction(() => Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #produit').length > 0, null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    /* seuil de pause ramene a 6 s, minute du retour ramenee a 5 s ; l'horloge d'inactivite repart d'ici */
    if (reglable) { await page.evaluate(() => window.PrestigeRum.reglerReprise({ seuilMs: 6000, fenetreMs: 5000 })); }
    const produit = await page.evaluate(() => '#' + Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #produit')[0].inputEl.id);
    const chercher = async (cip) => {
      await page.click(produit);
      await page.keyboard.press('Control+A'); await page.keyboard.press('Delete');
      await page.keyboard.type(cip, { delay: 150 });
      await page.waitForSelector('.x-boundlist-item', { state: 'visible', timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(800);
      await page.keyboard.press('Escape');
    };
    /* reference : recherche en pleine activite */
    await chercher(CIPS[0]);
    /* pause, puis retour : clic dans Produit et nouveau CIP */
    await page.waitForTimeout(7000);
    await chercher(CIPS[1]);
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.PrestigeRum.envoyer(false));
    await page.waitForTimeout(2500);

    const lignes = q("SELECT cle, nombre, total_ms, max_ms FROM t_rum WHERE utilisateur = '" + LOGIN + "' AND type = 'REPRISE' AND minute >= '" + DEBUT + "' ORDER BY cle")
      .split('\n').filter(Boolean).map((l) => { const [cle, n, t, m] = l.split('\t'); return { cle, n: +n, t: +t, m: +m }; });
    const trouve = (re) => lignes.find((x) => re.test(x.cle));
    console.log('   lignes REPRISE : ' + lignes.map((x) => x.cle + '=' + x.n + 'x/' + x.m + 'ms').join(' ; '));
    const pause = trouve(/^inactivite moins-5min$/);
    ok('Pause notee : « inactivite moins-5min », duree >= seuil', pause && pause.n === 1 && pause.m >= 6000 && pause.m < 60000, JSON.stringify(pause));
    const touche = trouve(/^touche moins-5min$/);
    ok('Touches du retour mesurees (« touche moins-5min », au plus 10)', touche && touche.n >= 3 && touche.n <= 10, JSON.stringify(touche));
    ok('Touches de reference mesurees (« touche actif »)', !!trouve(/^touche actif$/));
    const rech = trouve(/^recherche moins-5min v1\.vente\.search$/), rechS = trouve(/^recherche-serveur moins-5min v1\.vente\.search$/);
    ok('Premiere recherche du retour : duree totale et temps du serveur', rech && rechS && rech.n === 1 && rechS.n === 1, JSON.stringify([rech, rechS]));
    ok('Temps du serveur <= duree totale de la recherche', rech && rechS && rechS.m <= rech.m, JSON.stringify([rech, rechS]));
    ok('Recherche de reference (« recherche actif v1.vente.search »)', !!trouve(/^recherche actif v1\.vente\.search$/));
    const appel = trouve(/^appel moins-5min$/), appelS = trouve(/^appel-serveur moins-5min$/);
    ok('Premier appel du retour : duree totale et temps du serveur', appel && appelS && appel.n === 1 && appelS.m <= appel.m, JSON.stringify([appel, appelS]));
    const fuite = q("SELECT COUNT(*) FROM t_rum WHERE utilisateur = '" + LOGIN + "' AND minute >= '" + DEBUT + "' AND (cle LIKE '%" + CIPS[0] + "%' OR cle LIKE '%" + CIPS[1] + "%' OR cle LIKE '%query%' OR cle LIKE '%?%')");
    ok('Aucun texte saisi, aucun CIP ni parametre dans les mesures', fuite === '0', fuite);

    /* lecteur : Stabilite du serveur > Experience utilisateur > Reprise apres une pause (compte support, l'ecran lui
       est reserve) */
    const lecteur = await (await nav.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    lecteur.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    lecteur.on('pageerror', (e) => erreurs.push(String(e.message).slice(0, 200)));
    await lecteur.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await lecteur.click('#str_login'); await lecteur.keyboard.type(ENV_E2E.LOGIN_SUPPORT, { delay: 20 });
    await lecteur.click('#str_password'); await lecteur.keyboard.type('e2etest', { delay: 20 });
    await lecteur.click('#login');
    await lecteur.waitForURL('**/general/**', { timeout: 60000 });
    await lecteur.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await lecteur.waitForTimeout(1500);
    await lecteur.evaluate(() => testextjs.app.getController('App').onRedirectTo('supportserveur', {}));
    await lecteur.waitForTimeout(3000);
    await lecteur.click('.supportserveur .x-tab:has-text("Expérience utilisateur")');
    await lecteur.waitForFunction(() => { const g = Ext.ComponentQuery.query('supportserveur #reprisesRum')[0]; return g && g.getStore().getCount() > 0; }, null, { timeout: 30000 }).catch(() => {});
    const ecran = await lecteur.evaluate(() => { const g = Ext.ComponentQuery.query('supportserveur #reprisesRum')[0];
      return g ? { titre: g.title, cles: g.getStore().collect('cle'), visible: g.isVisible(true) } : null; });
    ok('Ecran : grille « Reprise apres une pause » avec les mesures du test', ecran && ecran.visible && /pause/i.test(ecran.titre)
      && ecran.cles.some((c) => /^recherche moins-5min/.test(c)) && ecran.cles.some((c) => /^inactivite moins-5min/.test(c)), JSON.stringify(ecran));
    const api = await lecteur.evaluate(async () => (await (await fetch('../api/v1/support/serveur/rum?heures=1')).json()).reprises || []);
    ok('Rapprochement base / API / ecran : memes cles et memes comptes', lignes.every((l) => { const a = api.find((x) => x.cle === l.cle); return a && a.nombre === l.n && a.maxMs === l.m; })
      && ecran && lignes.every((l) => ecran.cles.indexOf(l.cle) >= 0), JSON.stringify(api).slice(0, 300));
    const ip = q("SELECT GROUP_CONCAT(DISTINCT CONCAT(machine, ' ', adresse)) FROM t_rum WHERE utilisateur = '" + LOGIN + "' AND type = 'REPRISE' AND minute >= '" + DEBUT + "'");
    ok('Poste de la mesure : nom et adresse IP (pas l adresse de bouclage)', /^[A-Za-z0-9.-]+ \d+\.\d+\.\d+\.\d+$/.test(ip) && !/ 127\./.test(ip), ip);
    ok('Ecran : poste et adresse affiches', ecran && await lecteur.evaluate(() => { const st = Ext.ComponentQuery.query('supportserveur #reprisesRum')[0].getStore();
      return st.getCount() > 0 && st.findBy((r) => !r.get('machine') || !r.get('adresse')) < 0; }));
    ok('Aucune fenetre, aucune erreur JavaScript', dialogues.length === 0 && erreurs.length === 0, dialogues.concat(erreurs).join(' | '));
  } catch (e) {
    ok('Execution sans exception', false, e.stack);
  } finally {
    if (nav) { await nav.close().catch(() => {}); }
    const err = nettoyer();
    try { ok('Aucune vente creee', ventesAvant !== null && q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_USER_ID = '" + USER + "'") === ventesAvant); } catch (e) { ok('Aucune vente creee', false, e.message); }
    ok('Mesures du test, caisse d essai et parametre remis', !err.length && q("SELECT COUNT(*) FROM t_rum WHERE utilisateur IN ('" + LOGIN + "', '" + ENV_E2E.LOGIN_SUPPORT + "') AND minute >= '" + DEBUT + "'") === '0'
      && q("SELECT COUNT(*) FROM t_resume_caisse WHERE ld_CAISSE_ID = 'e2e-reprise-caisse'") === '0'
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SUPPORT_RUM_ACTIF'") === RUM_AVANT, err.join(' | '));
    lever();
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' PASS');
    process.exit(ko ? 1 : 0);
  }
})();
