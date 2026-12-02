/* MESURE DU 02/12/2026 : DELAIS DE L'IMPORT DE BL EN MASSE SUR DES FICHIERS REELS (DPCI).
 *
 * Mots de l'utilisateur : « tester l'importation sur la base providence et analyser les delais et le temps mis ; je
 * pense qu'il y a un peu de lenteur ».
 *
 * A lancer sur une COPIE de travail (jamais sur une base d'officine) : DB_TEST=<copie> E2E_BASE_LIBRE=1, fichiers par
 * FICHIERS=chemin1;chemin2 (hors du depot). Pour chaque fichier, par l'ecran (Commandes en cours > « IMPORTER DES BL »,
 * modele et grossiste DPCI) :
 *  - « Analyser » : du clic au tableau affiche ; temps serveur de la requete (attente de la reponse, telechargement) ;
 *    requetes SQL envoyees (compteurs globaux de MariaDB : nombres seulement, jamais le texte) ;
 *  - « Importer » confirme : du clic de confirmation au message de fin ; memes mesures ;
 *  - « OK » : retour a la liste.
 * Plafonds (PLAFOND_ANALYSE_MS, PLAFOND_IMPORT_MS par 1000 lignes) : la mesure echoue au-dessus.
 * Les commandes creees sont retirees a la fin (par utilisateur et date), le compteur des commandes est rendu.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 900) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/\r\n/g, '\n').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const FICHIERS = String(process.env.FICHIERS || '').split(';').filter(Boolean);
const PLAFOND_ANALYSE_MS = Number(process.env.PLAFOND_ANALYSE_MS || 5000);
const PLAFOND_IMPORT_MS = Number(process.env.PLAFOND_IMPORT_MS || 10000); // par 1000 lignes
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const COMPTEURS = ['Questions', 'Com_select', 'Com_insert', 'Com_insert_select', 'Com_update', 'Com_delete', 'Com_commit'];
const statut = () => { const o = {}; q("SHOW GLOBAL STATUS WHERE Variable_name IN (" + COMPTEURS.map((c) => "'" + c + "'").join(',') + ')').split('\n').forEach((l) => { const [k, v] = l.split('\t'); o[k] = Number(v); }); return o; };
const ecart = (a, b) => Object.fromEntries(COMPTEURS.map((k) => [k, b[k] - a[k]]));

function retirer() {
  const cmd = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
  /* le declencheur des lignes de commande passe le produit « en commande » : indicateur recalcule apres retrait */
  const familles = q(`SELECT DISTINCT lg_FAMILLE_ID FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`).split('\n').filter(Boolean);
  for (const o of [`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`,
    `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN (${cmd})`,
    `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`]) {
    try { exec(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  for (let i = 0; i < familles.length; i += 500) {
    try { exec(familles.slice(i, i + 500).map((f) => `CALL proc_indicateur_sugges('${f}');`).join(' ')); } catch (e) { console.log('indicateur : ' + String(e.stderr || e.message).trim()); }
  }
}

process.on('unhandledRejection', (e) => console.log('attente abandonnée : ' + String(e && e.message).slice(0, 120)));

(async () => {
  ok('Précondition : base de copie (E2E_BASE_LIBRE) et fichiers présents', BASE !== 'laborex_v1_db' && FICHIERS.length > 0 && FICHIERS.every((f) => fs.existsSync(f)), BASE + ' ' + FICHIERS.join(' | '));
  if (!FICHIERS.length) { process.exit(1); }
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1200);
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }
    const choisir = async (itemId, texte) => {
      const id = await p.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#' + i).getEl().down('.x-form-trigger').id, itemId);
      await p.locator('#' + id).click();
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + texte + '$') }).first().click();
    };
    /* temps serveur : de l'envoi complet a la premiere octet de la reponse, puis telechargement */
    const tempsReseau = (r) => { const t = r.request().timing(); return { attente: Math.round(t.responseStart - t.requestStart), reception: Math.round(t.responseEnd - t.responseStart) }; };

    for (const f of FICHIERS) {
      const nom = f.split(/[\\/]/).pop();
      const lignes = fs.readFileSync(f, 'latin1').split(/\r?\n/).filter((l) => l.trim()).length;
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(1500);
      await p.locator('#OderGrid').getByText('IMPORTER DES BL', { exact: true }).click();
      await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
      await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(f);
      await choisir('modeleBl', 'DPCI');
      await choisir('grossisteBl', 'DPCI');

      /* analyse */
      let s0 = statut();
      const repA = p.waitForResponse((r) => r.url().includes('import-bl/analyse'), { timeout: 600000 });
      let t0 = Date.now();
      await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
      const ra = await repA;
      await p.waitForFunction(() => { const w = Ext.getCmp('fenetreImportBlMasse'); return w && w.down('#grilleBl').getStore().getCount() > 0 && !w.el.down('.x-mask-msg', true); }, null, { timeout: 600000 });
      const dAnalyse = Date.now() - t0;
      const sqlA = ecart(s0, statut());
      const oa = await ra.json();
      const nonReconnus = (oa.bls || []).reduce((s, x) => s + (x.nonReconnus || 0), 0);
      console.log('MESURE ' + nom + ' analyse : ' + oa.nbBl + ' BL, ' + oa.nbLignes + ' lignes (' + lignes + ' dans le fichier), ' + nonReconnus + ' non reconnue(s) ; écran ' + dAnalyse + ' ms ; serveur ' + JSON.stringify(tempsReseau(ra)) + ' ; SQL ' + JSON.stringify(sqlA));
      ok(nom + ' : analyse ≤ ' + PLAFOND_ANALYSE_MS + ' ms à l\'écran (mesuré ' + dAnalyse + ' ms)', dAnalyse <= PLAFOND_ANALYSE_MS, dAnalyse);

      /* import */
      const n = await p.evaluate(() => Ext.getCmp('fenetreImportBlMasse').coches().length);
      await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /Importer les/ }).first().click();
      await p.waitForTimeout(700);
      s0 = statut();
      const repC = p.waitForResponse((r) => r.url().includes('import-bl/creation'), { timeout: 1800000 });
      t0 = Date.now();
      await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
      const rc = await repC;
      const tRep = Date.now();
      await p.waitForFunction(() => { const w = Ext.getCmp('fenetreImportBlMasse'); return w && /Import terminé|Bilan/.test(w.down('#resumeBl').getEl().dom.innerText); }, null, { timeout: 60000 });
      const dImport = Date.now() - t0;
      const dAffichage = Date.now() - tRep;
      const sqlC = ecart(s0, statut());
      const oc = await rc.json();
      const lignesImportees = q(`SELECT COUNT(*) FROM ligne_import_grossiste l JOIN t_order o ON o.lg_ORDER_ID = l.lg_ORDER_ID WHERE o.dt_CREATED >= '${DEBUT}' AND o.lg_USER_ID = '${ID_SA}' AND o.str_REF_BL_IMPORT IN (${(oa.bls || []).map((x) => "'" + x.numero + "'").join(',') || "''"})`);
      console.log('MESURE ' + nom + ' import : ' + n + ' BL cochés, ' + oc.importes + ' importé(s), ' + oc.ignores + ' ignoré(s), ' + oc.echecs + ' en échec ; ' + lignesImportees + ' lignes tracées ; écran ' + dImport + ' ms (dont affichage du bilan ' + dAffichage + ' ms) ; serveur ' + JSON.stringify(tempsReseau(rc)) + ' ; SQL ' + JSON.stringify(sqlC) + ' ; soit ' + (sqlC.Questions / Math.max(1, oa.nbLignes)).toFixed(1) + ' requêtes et ' + (dImport / Math.max(1, oa.nbLignes)).toFixed(1) + ' ms par ligne');
      const plafond = Math.round(PLAFOND_IMPORT_MS * Math.max(1, oa.nbLignes) / 1000);
      ok(nom + ' : import ≤ ' + plafond + ' ms à l\'écran (' + PLAFOND_IMPORT_MS + ' ms par 1000 lignes ; mesuré ' + dImport + ' ms)', dImport <= plafond && oc.importes === n, dImport);
      await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /^(OK|Fermer)$/ }).first().click();
      await p.waitForTimeout(800);
    }
    ok('Aucune erreur JavaScript', err.length === 0, JSON.stringify(err.slice(0, 3)));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || e.message);
  } finally {
    await b.close().catch(() => {});
    if (!process.env.GARDER) { retirer(); }
    const n = res.filter((r) => r.c).length;
    console.log(n + '/' + res.length + ' contrôles réussis');
    process.exit(n === res.length ? 0 : 1);
  }
})();
