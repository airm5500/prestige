/* LIBELLES DE MENUS (besoins du 11/10, point 8) : aucun menu actif n'affiche plus de 25 caracteres (libelle =
 * str_DESCRIPTION) ; les menus renommes gardent leur texte long en infobulle ; l'arbre des menus affiche bien les
 * libelles courts. Sert aussi de garde pour les menus a venir.
 * Retour du 06/12 : la regle vaut pour les menus nouveaux ; les 42 menus anciens (libelles-menus-anciens.js) gardent
 * leur libelle d'origine (V8.3.1, test-libelles-menus-anciens.js).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const ANCIENS = require('./libelles-menus-anciens');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).trim();
const LOGIN = ENV_E2E.LOGIN;

(async () => {
  const longs = q("SELECT CONCAT('M:', lg_MENU_ID, '=', str_DESCRIPTION) FROM t_menu WHERE str_Status = 'enable' AND CHAR_LENGTH(str_DESCRIPTION) > 25"
    + " UNION ALL SELECT CONCAT(str_COMPOSANT, '=', str_DESCRIPTION) FROM t_sous_menu WHERE str_Status = 'enable' AND CHAR_LENGTH(str_DESCRIPTION) > 25"
    + ' AND str_COMPOSANT NOT IN (' + Object.keys(ANCIENS).map((c) => "'" + c + "'").join(',') + ')');
  ok('Aucun libellé de menu actif de plus de 25 caractères (hors menus anciens)', longs === '', longs.replace(/\n/g, ' | '));
  const [fid, fidAide] = q("SELECT str_DESCRIPTION, str_VALUE FROM t_sous_menu WHERE str_COMPOSANT = 'fideliteclients'").split('\t');
  ok('Menu « Points fidélité » (retour du 14/10), texte long en infobulle', fid === 'Points fidélité' && /Points de fidelite des clients/.test(fidAide), fid + ' / ' + fidAide);
  const [ep, epAide] = q("SELECT str_DESCRIPTION, str_VALUE FROM t_sous_menu WHERE str_COMPOSANT = 'etiquetagepro'").split('\t');
  ok('Étiquettes de produits importés → « Étiquettage Pro »', ep === 'Étiquettage Pro' && /produits importes/.test(epAide), ep + ' / ' + epAide);
  ok('Prévisions : infobulle descriptive conservée', /quantit.+recommand/.test(q("SELECT str_VALUE FROM t_sous_menu WHERE str_COMPOSANT = 'analysecommande'")));

  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    await p.waitForLoadState('networkidle').catch(() => {});
    await p.waitForTimeout(2000);
    /* libelles reellement affiches dans l'arbre des menus */
    const noeuds = await p.evaluate(() => { const out = []; Ext.ComponentQuery.query('treepanel').forEach((tr) => tr.getRootNode()
      .cascadeBy((n) => { if (n.get('text')) out.push([String(n.get('id')), n.get('text')]); })); return out; });
    const textes = noeuds.map((n) => n[1]);
    ok('Arbre des menus : « Points fidélité » affiché', textes.includes('Points fidélité'), textes.filter((t) => /fid/i.test(t)).join(','));
    ok('Arbre des menus : « Étiquettage Pro » et « Prévisions » affichés', textes.includes('Étiquettage Pro') && textes.includes('Prévisions'));
    /* exemption par l'identifiant du menu (composant), jamais par le texte : un menu nouveau qui reprendrait le texte
       long d'un menu ancien reste soumis a la garde */
    const longsArbre = noeuds.filter((n) => n[1].length > 25 && !Object.prototype.hasOwnProperty.call(ANCIENS, n[0])).map((n) => n[1]);
    ok('Arbre des menus : aucun libellé de plus de 25 caractères (hors menus anciens)', longsArbre.length === 0, longsArbre.join(' | '));
    ok('Aucune erreur de page', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('deroulement', false, e.stack);
  } finally {
    await b.close();
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' verifications');
    process.exit(ko ? 1 : 0);
  }
})();
