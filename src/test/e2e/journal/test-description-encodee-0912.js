/* FICHIER JOURNAL : la description d'une ligne s'affiche telle qu'elle est ecrite (09/12).
 * Defaut : la description etait collee dans le HTML de la ligne ; un nom de produit portant du balisage
 * (« <img onerror=...> ») etait donc interprete par le navigateur a l'affichage du journal.
 * Attendu : le texte s'affiche mot pour mot, aucune balise n'est creee, aucun script ne part ; une description
 * ordinaire (accents, « & ») s'affiche comme avant.
 * Chemin de l'ecran : menu « Fichier Journal », periode, poste, bouton « Rechercher ».
 * Jeu d'essai : deux lignes de journal marquees E2E-ENC, retirees a la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).trim();
const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const MARQUE = 'E2E-ENC', POSTE = 'E2E-POSTE-ENC', JOUR = '2025-06-11';
const PIEGE = 'ZZE2E <img src=x onerror=window.e2eInjecte=1> <b>gras</b> fin';
const SIMPLE = 'ZZE2E ajustement à l\'essai, rayon A & B, 3 > 2';
const nettoyer = () => q("DELETE FROM t_event_log WHERE lg_EVENT_LOG_ID LIKE '" + MARQUE + "-%'");
/* nom de poste portant du balisage (le nom du poste est saisi librement dans « Ce poste ») */
const POSTE_PIEGE = 'E2E-ENC <img src=x onerror=window.e2eInjecteP=1> poste';
const sql = (t) => t.replace(/'/g, "''");

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    nettoyer();
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    /* un type de journal existant, lu par l'API des filtres comme l'ecran */
    const type = await p.evaluate(() => new Promise((r) => Ext.Ajax.request({ url: '../api/v1/common/log-filtres', method: 'GET',
      success: (x) => { const d = JSON.parse(x.responseText).data || []; const a = d.find((f) => /Ajustement de produit/.test(JSON.stringify(f))) || d[0]; r(a); }, failure: () => r(null) })));
    const ordinal = type && type.order;
    ok('Mise en place : type de journal lu dans les filtres de l\'écran', ordinal !== undefined && ordinal !== null && /^\d+$/.test(String(ordinal)), JSON.stringify(type));
    const ligne = (id, desc) => `('${MARQUE}-${id}', '${JOUR} 10:0${id}:00', '${JOUR} 10:0${id}:00', '${sql(desc)}', '${ENV_E2E.LOGIN}', 'enable', '${ADMIN}', ${ordinal}, '${MARQUE}', '${POSTE}', '10.9.9.8', 'Chrome 120 · Windows')`;
    q("INSERT INTO t_event_log (lg_EVENT_LOG_ID, dt_CREATED, dt_UPDATED, str_DESCRIPTION, str_CREATED_BY, str_STATUT, lg_USER_ID, typeLog, str_TYPE_LOG, remote_host, remote_addr, str_APPLICATION) VALUES "
      + [ligne(1, PIEGE), ligne(2, SIMPLE), ligne(4, 'ZZE2E ligne du poste au nom balisé')].join(','));
    q("UPDATE t_event_log SET remote_host = '" + sql(POSTE_PIEGE) + "' WHERE lg_EVENT_LOG_ID = '" + MARQUE + "-4'");
    /* le declencheur d'insertion impose dt_CREATED = NOW() : la date d'essai est posee ensuite */
    q("UPDATE t_event_log SET dt_CREATED = dt_UPDATED WHERE lg_EVENT_LOG_ID LIKE '" + MARQUE + "-%'");

    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('logfile', 'Fichier Journal', ''));
    await p.waitForFunction(() => Ext.getCmp('logfileGrid') && Ext.getCmp('dt_log_start') && Ext.getCmp('cmbposte'), null, { timeout: 30000 });
    await p.evaluate(([j, poste]) => { Ext.getCmp('dt_log_start').setValue(Ext.Date.parse(j, 'Y-m-d')); Ext.getCmp('dt_end_log').setValue(Ext.Date.parse(j, 'Y-m-d'));
      Ext.getCmp('cmbposte').setValue(poste);
      Ext.ComponentQuery.query('#logfileGrid button[text=Rechercher]')[0].btnEl.dom.setAttribute('data-e2e', 'rech'); }, [JOUR, POSTE]);
    await p.click('[data-e2e=rech]');
    await p.waitForFunction(() => !Ext.getCmp('logfileGrid').getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const vu = await p.evaluate(() => {
      const g = Ext.getCmp('logfileGrid'), racine = g.getView().getEl().dom;
      const corps = [...racine.querySelectorAll('.x-grid-rowbody p:first-child')];
      return { lignes: g.getStore().getCount(), textes: corps.map((x) => x.textContent), images: racine.querySelectorAll('.x-grid-rowbody img').length,
        gras: racine.querySelectorAll('.x-grid-rowbody b').length, injecte: window.e2eInjecte === undefined ? 0 : 1,
        visible: corps.length > 0 && corps[0].getBoundingClientRect().height > 0 };
    });
    ok('Écran : les 2 lignes d\'essai, et elles seules, après « Rechercher » (1280 × 600)', vu.lignes === 2 && vu.textes.length === 2 && vu.visible, JSON.stringify(vu));
    ok('Description avec balisage : affichée mot pour mot', vu.textes.indexOf(PIEGE) >= 0, JSON.stringify(vu.textes));
    ok('Description avec balisage : aucune balise créée dans la ligne, aucun script parti', vu.images === 0 && vu.gras === 0 && vu.injecte === 0, JSON.stringify({ images: vu.images, gras: vu.gras, injecte: vu.injecte }));
    ok('Non-régression : une description ordinaire (accents, « & », « > ») s\'affiche à l\'identique', vu.textes.indexOf(SIMPLE) >= 0, JSON.stringify(vu.textes));
    ok('Rapprochement : texte affiché = texte en base, pour les 2 lignes',
      q("SELECT GROUP_CONCAT(str_DESCRIPTION ORDER BY lg_EVENT_LOG_ID SEPARATOR '||') FROM t_event_log WHERE lg_EVENT_LOG_ID IN ('" + MARQUE + "-1', '" + MARQUE + "-2')") === [PIEGE, SIMPLE].join('||')
      && [PIEGE, SIMPLE].every((t) => vu.textes.indexOf(t) >= 0));
    /* liste des postes : ouverte au clic sur sa fleche, comme l'utilisateur */
    await p.evaluate(() => { const c = Ext.getCmp('cmbposte'); c.getStore().clearFilter(); c.triggerEl.first().dom.setAttribute('data-e2e', 'fleche'); });
    await p.evaluate(() => new Promise((r) => Ext.getCmp('cmbposte').getStore().load({ callback: () => r() })));
    await p.click('[data-e2e=fleche]');
    await p.waitForFunction(() => { const l = Ext.getCmp('cmbposte').getPicker(); return l && l.isVisible() && l.getEl().dom.querySelectorAll('.x-boundlist-item').length > 0; }, null, { timeout: 15000 });
    await p.waitForTimeout(400);
    const liste = await p.evaluate(() => { const d = Ext.getCmp('cmbposte').getPicker().getEl().dom;
      return { textes: [...d.querySelectorAll('.x-boundlist-item')].map((x) => x.textContent).filter((x) => /E2E/.test(x)), images: d.querySelectorAll('img').length, injecte: window.e2eInjecteP === undefined ? 0 : 1 }; });
    ok("Liste des postes : un nom de poste avec balisage s'affiche mot pour mot, sans balise ni script", liste.textes.indexOf(POSTE_PIEGE) >= 0 && liste.textes.indexOf(POSTE) >= 0
      && liste.images === 0 && liste.injecte === 0, JSON.stringify(liste));
    await p.keyboard.press('Escape');
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Test mené jusqu\'au bout', false, String(e.message).split('\n')[0]); }
  await b.close();
  nettoyer();
  ok('Jeu d\'essai retiré', q("SELECT COUNT(*) FROM t_event_log WHERE lg_EVENT_LOG_ID LIKE '" + MARQUE + "-%'") === '0');
  const ko = res.filter((r) => !r.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
  process.exit(ko ? 1 : 0);
})();
