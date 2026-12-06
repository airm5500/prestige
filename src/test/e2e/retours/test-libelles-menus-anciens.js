/* MENUS ANCIENS (retour du 06/12) : les 42 sous-menus qui existaient avant les libelles courts du 12/10 retrouvent
 * leur libelle d'origine (V8.3.1), par exemple « Liste des articles vendus récap » et non « Articles vendus récap ».
 *
 * 1. Coherence de la migration, sans rien ecrire : V8.3.1 est rejouee sur une table temporaire du meme nom (elle
 *    masque la vraie pour la seule connexion du test), avec des cas varies : libelle court de V6.9.134 (rendu),
 *    menu renomme a la main depuis (garde), infobulle vide ou plus courte (garde), menu nouveau (garde), menu
 *    desactive (rendu), deuxieme passage (aucun effet).
 * 2. Rapprochement base : chaque menu ancien porte son libelle d'origine ; l'infobulle n'a pas change.
 * 3. Rapprochement ecran : l'arbre des menus affiche, pour chaque menu ancien visible, exactement le libelle de la
 *    base, en entier (ni coupe, ni le libelle court).
 * 4. Bilan avant / apres (si INSTANTANE est donne) : `node test --photo` avant le deploiement ecrit la photo de
 *    t_sous_menu ; apres, seules les 42 descriptions ont change, rien d'autre.
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const ANCIENS = require('./libelles-menus-anciens');

const MIGRATION = path.join(__dirname, '../../../main/resources/db/migration/V8.3.1__menus_anciens_libelles_origine.sql');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN'],
  { input: s, encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const sql = (v) => (v === null ? 'NULL' : "'" + String(v).replace(/'/g, "''") + "'");
const LOGIN = ENV_E2E.LOGIN;
const COMPOSANTS = Object.keys(ANCIENS);
const photo = () => q('SELECT lg_SOUS_MENU_ID, str_COMPOSANT, str_DESCRIPTION, IFNULL(str_VALUE, \'\'), str_Status FROM t_sous_menu ORDER BY lg_SOUS_MENU_ID')
  .split('\n').map((l) => l.split('\t'));

if (process.argv.includes('--photo')) {
  const f = process.env.INSTANTANE || 'instantane-sous-menus.json';
  fs.writeFileSync(f, JSON.stringify(photo()));
  console.log('photo de t_sous_menu ecrite : ' + f);
  process.exit(0);
}

function coherenceMigration() {
  if (!fs.existsSync(MIGRATION)) { ok('Migration V8.3.1 présente', false, MIGRATION); return; }
  const migration = fs.readFileSync(MIGRATION, 'utf8');
  /* cas varies : [composant, description, infobulle, statut, attendu apres migration] */
  const cas = [];
  COMPOSANTS.forEach((c, i) => {
    const a = ANCIENS[c];
    if (i % 7 === 3) cas.push([c, 'Renommé à la main ' + i, a.ancien, 'enable', 'Renommé à la main ' + i]);
    else if (i % 11 === 5) cas.push([c, a.court, '', 'enable', a.court]);
    else if (i % 13 === 6) cas.push([c, a.court, null, 'enable', a.court]);
    else if (i % 9 === 2) cas.push([c, a.court, 'Court', 'enable', a.court]);
    else cas.push([c, a.court, a.ancien, i % 5 === 0 ? 'disable' : 'enable', a.ancien]);
  });
  cas.push(['etiquetagepro', 'Étiquettage Pro', 'Etiquettes de produits importes (CSV, Excel)', 'enable', 'Étiquettage Pro']);
  cas.push(['analysecommande', 'Prévisions', 'Prévisions de ventes, quantité recommandée', 'enable', 'Prévisions']);
  cas.push(['zze2e_autre', 'Articles vendus récap', 'Liste des articles vendus récap', 'enable', 'Articles vendus récap']);
  const inserts = cas.map((x, i) => `INSERT INTO t_sous_menu (lg_SOUS_MENU_ID, str_COMPOSANT, str_DESCRIPTION, str_VALUE, str_Status) VALUES (${sql('zze2e' + i)}, ${sql(x[0])}, ${sql(x[1])}, ${sql(x[2])}, ${sql(x[3])});`).join('\n');
  const lire = "SELECT CONCAT(lg_SOUS_MENU_ID, '\\t', str_DESCRIPTION, '\\t', IFNULL(str_VALUE, '<null>')) FROM t_sous_menu ORDER BY lg_SOUS_MENU_ID;";
  const sortie = q(`CREATE TEMPORARY TABLE zze2e_modele LIKE t_sous_menu;\nCREATE TEMPORARY TABLE t_sous_menu LIKE zze2e_modele;\n${inserts}\n${migration}\nSELECT '#1';\n${lire}\n${migration}\nSELECT '#2';\n${lire}\nDROP TEMPORARY TABLE t_sous_menu;\nDROP TEMPORARY TABLE zze2e_modele;`);
  const [, un, deux] = sortie.split(/^#\d$/m).map((b) => b.trim());
  const lu = new Map(un.split('\n').map((l) => { const [id, d, v] = l.split('\t'); return [id, { d, v }]; }));
  const ecarts = [];
  cas.forEach((x, i) => {
    const r = lu.get('zze2e' + i);
    if (!r || r.d !== x[4]) ecarts.push(x[0] + ' : ' + (r && r.d) + ' au lieu de ' + x[4]);
    if (r && r.v !== (x[2] === null ? '<null>' : x[2])) ecarts.push(x[0] + ' : infobulle changée');
  });
  ok('Migration : ' + cas.length + ' cas variés, chacun au résultat attendu (infobulle intacte)', ecarts.length === 0, ecarts.join(' | '));
  ok('Migration : rendus = libellés courts de V6.9.134 seulement', cas.filter((x) => x[1] !== x[4]).length >= 25, cas.filter((x) => x[1] !== x[4]).length);
  ok('Migration : un deuxième passage ne change rien', un === deux);
  const reel = q('SELECT COUNT(*) FROM t_sous_menu WHERE lg_SOUS_MENU_ID LIKE \'zze2e%\'');
  ok('Migration : la vraie table n\'a pas été touchée', reel === '0', reel);
}

(async () => {
  coherenceMigration();

  /* rapprochement base */
  const base = new Map(q("SELECT str_COMPOSANT, str_DESCRIPTION, IFNULL(str_VALUE, '') FROM t_sous_menu WHERE str_COMPOSANT IN ("
    + COMPOSANTS.map(sql).join(',') + ')').split('\n').map((l) => { const [c, d, v] = l.split('\t'); return [c, { d, v }]; }));
  const ecartsBase = COMPOSANTS.filter((c) => base.has(c) && base.get(c).d !== ANCIENS[c].ancien)
    .map((c) => c + ' = ' + base.get(c).d);
  ok('Base : les ' + base.size + ' menus anciens présents portent leur libellé d\'origine', base.size > 30 && ecartsBase.length === 0,
    base.size + ' présents ; ' + ecartsBase.join(' | '));
  ok('Base : exemple « Liste des articles vendus récap »', base.get('articlevendurecapitulatif') && base.get('articlevendurecapitulatif').d === 'Liste des articles vendus récap',
    base.get('articlevendurecapitulatif') && base.get('articlevendurecapitulatif').d);
  ok('Base : infobulle inchangée (texte d\'origine)', COMPOSANTS.every((c) => !base.has(c) || base.get(c).v === ANCIENS[c].ancien));
  ok('Base : menus nouveaux toujours courts (Étiquettage Pro, Prévisions, Points fidélité)',
    q("SELECT GROUP_CONCAT(str_DESCRIPTION ORDER BY str_COMPOSANT SEPARATOR '|') FROM t_sous_menu WHERE str_COMPOSANT IN ('etiquetagepro','analysecommande','fideliteclients')")
      === 'Prévisions|Étiquettage Pro|Points fidélité');

  /* bilan avant / apres */
  if (process.env.INSTANTANE && fs.existsSync(process.env.INSTANTANE)) {
    const avant = new Map(JSON.parse(fs.readFileSync(process.env.INSTANTANE, 'utf8')).map((r) => [r[0], r]));
    const apres = photo();
    const changes = [];
    apres.forEach((r) => {
      const a = avant.get(r[0]);
      if (!a) changes.push('ajouté ' + r[1]);
      else if (a.join('\t') !== r.join('\t')) changes.push(r[1] + (a[2] !== r[2] ? ' (description)' : '') + (a[3] !== r[3] || a[4] !== r[4] ? ' (autre colonne)' : ''));
    });
    if (apres.length !== avant.size) changes.push('nombre de lignes ' + avant.size + ' → ' + apres.length);
    const attendus = changes.filter((x) => / \(description\)$/.test(x) && COMPOSANTS.includes(x.split(' ')[0]));
    ok('Bilan : seules des descriptions de menus anciens ont changé, rien d\'autre', changes.length > 0 && attendus.length === changes.length,
      changes.filter((x) => !attendus.includes(x)).join(' | ') || attendus.length + ' descriptions');
  }

  /* rapprochement ecran */
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    await p.waitForLoadState('networkidle').catch(() => {});
    await p.waitForTimeout(2000);
    const arbre = await p.evaluate(() => { const out = []; Ext.ComponentQuery.query('treepanel').forEach((tr) => tr.getRootNode()
      .cascadeBy((n) => { if (n.get('text')) out.push(String(n.get('text'))); })); return out; });
    const visibles = COMPOSANTS.filter((c) => base.has(c) && arbre.includes(base.get(c).d));
    const courts = COMPOSANTS.filter((c) => arbre.includes(ANCIENS[c].court) && ANCIENS[c].court !== ANCIENS[c].ancien);
    ok('Écran : les menus anciens visibles affichent le libellé de la base', visibles.length >= 10, visibles.length + ' visibles');
    ok('Écran : aucun libellé court de V6.9.134 dans l\'arbre', courts.length === 0, courts.map((c) => ANCIENS[c].court).join(' | '));
    ok('Écran : « Liste des articles vendus récap » dans l\'arbre', arbre.includes('Liste des articles vendus récap'));

    /* ergonomie : le libelle se lit en entier (ouvre chaque menu parent pour mesurer les lignes) */
    const coupes = await p.evaluate((libelles) => {
      const out = [];
      Ext.ComponentQuery.query('treepanel').forEach((tr) => {
        tr.getRootNode().cascadeBy((n) => { if (!n.isLeaf() && !n.isRoot()) n.expand(); });
      });
      document.querySelectorAll('.x-tree-node-text').forEach((el) => {
        const t = el.textContent.trim();
        if (!libelles.includes(t)) return;
        const cell = el.closest('.x-grid-cell-inner') || el.parentElement;
        if (cell.scrollWidth > cell.clientWidth + 1 && getComputedStyle(cell).whiteSpace === 'nowrap') out.push(t);
      });
      return out;
    }, COMPOSANTS.map((c) => ANCIENS[c].ancien));
    ok('Ergonomie : aucun libellé ancien coupé dans l\'arbre (1280×720)', coupes.length === 0, coupes.join(' | '));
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
