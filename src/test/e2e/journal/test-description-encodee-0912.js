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
/* compte d'essai sans mot de passe (personne ne peut s'y connecter), au prenom portant du balisage */
const COMPTE = 'E2E-ENC-U', PRENOM = 'ZZE2E <img src=x onerror=window.e2eInjecteU=1>', NOM = 'Essai';
const nettoyer = () => q("DELETE FROM t_event_log WHERE lg_EVENT_LOG_ID LIKE '" + MARQUE + "-%'; DELETE FROM t_user WHERE lg_USER_ID = '" + COMPTE + "' AND str_LOGIN = '" + COMPTE + "'");
/* nom de poste portant du balisage (le nom du poste est saisi librement dans « Ce poste ») */
const POSTE_PIEGE = 'E2E-ENC <img src=x onerror=window.e2eInjecteP=1> poste';
/* ligne ancienne sans type : la colonne ACTION affiche alors le libelle libre de la ligne */
const ACTION = 'ZZE2E <img src=x onerror=window.e2eInjecteA=1> action';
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
    q("INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_FIRST_NAME, str_LAST_NAME, str_STATUT, dt_CREATED, dt_UPDATED) SELECT '" + COMPTE + "', lg_EMPLACEMENT_ID, '" + COMPTE
      + "', str_TYPE, '" + sql(PRENOM) + "', '" + NOM + "', 'enable', NOW(), NOW() FROM t_user WHERE lg_USER_ID = '" + ADMIN + "'");
    const ligne = (id, desc, qui, sansType) => `('${MARQUE}-${id}', '${JOUR} 10:0${id}:00', '${JOUR} 10:0${id}:00', '${sql(desc)}', '${ENV_E2E.LOGIN}', 'enable', '${qui || ADMIN}', ${sansType ? 'NULL' : ordinal}, '${sansType ? sql(ACTION) : MARQUE}', '${POSTE}', '10.9.9.8', 'Chrome 120 · Windows')`;
    q("INSERT INTO t_event_log (lg_EVENT_LOG_ID, dt_CREATED, dt_UPDATED, str_DESCRIPTION, str_CREATED_BY, str_STATUT, lg_USER_ID, typeLog, str_TYPE_LOG, remote_host, remote_addr, str_APPLICATION) VALUES "
      + [ligne(1, PIEGE), ligne(2, SIMPLE, COMPTE), ligne(3, 'ZZE2E ligne sans type', null, true), ligne(4, 'ZZE2E ligne du poste au nom balisé')].join(','));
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
        cellules: [...racine.querySelectorAll('.x-grid-cell')].map((x) => x.textContent.trim()).filter((x) => /ZZE2E/.test(x)), imagesCellules: racine.querySelectorAll('.x-grid-cell img').length,
        injecteU: window.e2eInjecteU === undefined ? 0 : 1, injecteA: window.e2eInjecteA === undefined ? 0 : 1,
        /* par ligne : description en base, puis texte des colonnes ACTION (1re) et Opérateur (4e) */
        parLigne: (() => { const cols = g.headerCt.getGridColumns(), de = (t) => [...racine.querySelectorAll('tr.x-grid-row td.x-grid-cell-' + cols.find((c) => c.text === t).getId())].map((x) => x.textContent.trim());
          const a = de('ACTION'), o = de('Opérateur');
          return g.getStore().getRange().map((r, i) => ({ desc: r.get('strDESCRIPTION'), action: a[i], operateur: o[i] })); })(),
        visible: corps.length > 0 && corps[0].getBoundingClientRect().height > 0 };
    });
    ok('Écran : les 3 lignes d\'essai, et elles seules, après « Rechercher » (1280 × 600)', vu.lignes === 3 && vu.textes.length === 3 && vu.visible, JSON.stringify(vu));
    ok('Description avec balisage : affichée mot pour mot', vu.textes.indexOf(PIEGE) >= 0, JSON.stringify(vu.textes));
    ok('Description avec balisage : aucune balise créée dans la ligne, aucun script parti', vu.images === 0 && vu.gras === 0 && vu.injecte === 0, JSON.stringify({ images: vu.images, gras: vu.gras, injecte: vu.injecte }));
    ok('Non-régression : une description ordinaire (accents, « & », « > ») s\'affiche à l\'identique', vu.textes.indexOf(SIMPLE) >= 0, JSON.stringify(vu.textes));
    ok('Rapprochement : texte affiché = texte en base, pour les 2 lignes',
      q("SELECT GROUP_CONCAT(str_DESCRIPTION ORDER BY lg_EVENT_LOG_ID SEPARATOR '||') FROM t_event_log WHERE lg_EVENT_LOG_ID IN ('" + MARQUE + "-1', '" + MARQUE + "-2')") === [PIEGE, SIMPLE].join('||')
      && [PIEGE, SIMPLE].every((t) => vu.textes.indexOf(t) >= 0));
    ok('Colonne « Opérateur » : un nom avec balisage s’affiche mot pour mot, sans balise ni script', vu.parLigne.some((l) => l.desc === SIMPLE && l.operateur === PRENOM + ' ' + NOM) && vu.imagesCellules === 0 && vu.injecteU === 0,
      JSON.stringify({ lignes: vu.parLigne, images: vu.imagesCellules, injecte: vu.injecteU }));
    ok('Ligne sans type : la colonne « ACTION » affiche son libellé mot pour mot, sans balise ni script', vu.parLigne.some((l) => l.desc === 'ZZE2E ligne sans type' && l.action === ACTION) && vu.imagesCellules === 0 && vu.injecteA === 0,
      JSON.stringify({ lignes: vu.parLigne, images: vu.imagesCellules, injecte: vu.injecteA }));
    ok('Non-régression : une ligne typée garde le libellé de son type dans « ACTION »', vu.parLigne.filter((l) => l.action === 'Ajustement de produit').length === 2, JSON.stringify(vu.parLigne.map((l) => l.action)));
    /* liste des utilisateurs : ouverte au clic sur sa fleche */
    await p.evaluate(() => { Ext.getCmp('cmbousers').triggerEl.first().dom.setAttribute('data-e2e', 'flecheU'); });
    await p.click('[data-e2e=flecheU]');
    await p.waitForFunction(() => { const c = Ext.getCmp('cmbousers'), l = c.getPicker(); return l && l.isVisible() && !c.getStore().isLoading() && l.getEl().dom.querySelectorAll('.x-boundlist-item').length > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(400);
    const listeU = await p.evaluate(() => { const d = Ext.getCmp('cmbousers').getPicker().getEl().dom;
      return { textes: [...d.querySelectorAll('.x-boundlist-item')].map((x) => x.textContent.trim()).filter((x) => /ZZE2E/.test(x)), nombre: d.querySelectorAll('.x-boundlist-item').length,
        images: d.querySelectorAll('img').length, injecte: window.e2eInjecteU === undefined ? 0 : 1 }; });
    ok('Liste des utilisateurs : un nom avec balisage s’affiche mot pour mot, sans balise ni script', listeU.textes.length === 1 && listeU.textes[0].replace(/\s+/g, ' ') === PRENOM + ' ' + NOM && listeU.images === 0 && listeU.injecte === 0,
      JSON.stringify(listeU));
    await p.keyboard.press('Escape');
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
  try { await b.close(); } catch (e) { console.log('INFO  navigateur déjà fermé'); }
  nettoyer();
  ok('Jeu d\'essai retiré', q("SELECT (SELECT COUNT(*) FROM t_event_log WHERE lg_EVENT_LOG_ID LIKE '" + MARQUE + "-%') + (SELECT COUNT(*) FROM t_user WHERE lg_USER_ID = '" + COMPTE + "')") === '0');
  const ko = res.filter((r) => !r.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
  process.exit(ko ? 1 : 0);
})();
