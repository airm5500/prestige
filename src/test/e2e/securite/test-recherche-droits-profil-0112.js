/* DEMANDE DU 01/12/2026 : RECHERCHE VIDE DANS LA FENETRE DES DROITS D'UN PROFIL (Profils > Attribution des privileges).
 *
 * Defaut : la recherche lisait val.value, que ExtJS ne met a jour qu'un instant apres la derniere touche. Une saisie
 * suivie aussitot d'Entree (ou du bouton « rechercher ») cherchait a vide : la grille montrait tous les droits alors que
 * le champ affichait la recherche.
 *
 * Parcours par l'ecran, compte e2e-sa (super administrateur), profil Caissiere :
 *  - plusieurs recherches variees, Entree aussitot apres la derniere touche : la requete porte le texte saisi, la
 *    grille ne montre que des droits qui le contiennent, le total = la base ;
 *  - meme chose par le bouton « rechercher » ;
 *  - saisie lente (cas qui marchait deja) : meme resultat ;
 *  - recherche effacee : tous les droits de nouveau ;
 *  - page 2 d'une recherche : la recherche est gardee ;
 *  - « Tout selectionner » / « Tout deselectionner » juste apres la saisie : la requete porte la recherche du champ.
 *    Ces deux requetes sont interceptees et abandonnees : rien n'est ecrit (bilan avant / apres de t_role_privelege).
 * Lancement seul : node src/test/e2e/securite/test-recherche-droits-profil-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const ROLE = q("SELECT lg_ROLE_ID FROM t_role WHERE str_NAME LIKE 'Caissi%' AND str_STATUT = 'enable' ORDER BY lg_ROLE_ID LIMIT 1");
const droitsDuProfil = () => q(`SELECT IFNULL(GROUP_CONCAT(lg_PRIVILEGE_ID ORDER BY lg_PRIVILEGE_ID), '') FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE}'`);
const AVANT = droitsDuProfil();
/* recherches variees : un mot, deux mots, accent, casse differente, un seul resultat */
const RECHERCHES = ['vente', 'Import de BL', 'PRODUIT', 'stock', 'caisse'];
/* total attendu = ce que l'ecran du super administrateur doit trouver (libelle contenant le texte, droits actifs) */
/* meme regle que l'ecran du super administrateur : libelle ou nom contenant le texte, droits actifs, tous types */
const ou = (t) => `str_STATUT = 'enable' AND (str_DESCRIPTION LIKE '%${t.replace(/'/g, "''")}%' OR str_NAME LIKE '%${t.replace(/'/g, "''")}%')`;
const totalBase = (t) => Number(q(`SELECT COUNT(*) FROM t_privilege WHERE ${ou(t)}`));
const libellesBase = (t) => new Set(q(`SELECT str_DESCRIPTION FROM t_privilege WHERE ${ou(t)}`).split('\n'));

(async () => {
  ok('Précondition : profil Caissière', !!ROLE, ROLE);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('rolemanager', 'Profils', ''));
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('rolemanager')[0]; return g && g.isVisible(true); }, null, { timeout: 60000 });
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('rolemanager')[0]; g.getStore().getCount() || g.getStore().load(); return g.getStore().getCount() > 0 && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    const i = await p.evaluate((x) => Ext.ComponentQuery.query('rolemanager')[0].getStore().findExact('lg_ROLE_ID', x), ROLE);
    await p.locator('.x-grid-row').filter({ visible: true }).nth(i).locator('img[data-qtip="Attribution des privileges a ce role"]').click();
    await p.waitForFunction(() => Ext.getCmp('rechercher_bis') && Ext.getCmp('rechercher_bis').isVisible(true), null, { timeout: 30000 });
    await p.waitForFunction(() => { const s = Ext.getCmp('CltgridpanelID').getStore(); return !s.isLoading() && s.getCount() > 0; }, null, { timeout: 60000 });
    const tousTotal = await p.evaluate(() => Ext.getCmp('CltgridpanelID').getStore().getTotalCount());

    const grille = () => p.evaluate(() => { const s = Ext.getCmp('CltgridpanelID').getStore(); const l = []; s.each((r) => { l.push(r.get('str_DESCRIPTION')); }); return { total: s.getTotalCount(), libelles: l }; });
    /* saisie puis lancement ; rend la valeur de search_value envoyee et la grille */
    const chercher = async (texte, comment, lent) => {
      const champ = p.locator('#rechercher_bis-inputEl');
      await champ.click(); await champ.fill('');
      await p.waitForTimeout(300);
      const rep = p.waitForResponse((r) => r.url().includes('roles/privileges?') && r.url().includes('search_value='), { timeout: 30000 });
      await champ.type(texte, { delay: lent ? 120 : 0 });
      if (lent) { await p.waitForTimeout(400); }
      if (comment === 'entree') { await p.keyboard.press('Enter'); } else { await p.locator('#CltgridpanelID').getByText('rechercher', { exact: true }).click(); }
      const r = await rep;
      await p.waitForFunction(() => !Ext.getCmp('CltgridpanelID').getStore().isLoading(), null, { timeout: 30000 });
      await p.waitForTimeout(200);
      return { envoye: new URLSearchParams(r.url().split('?')[1]).get('search_value'), ...(await grille()) };
    };
    for (const [n, t] of RECHERCHES.entries()) {
      for (const comment of ['entree', 'bouton']) {
        const lent = n === 0 && comment === 'entree';
        const g = await chercher(t, comment, lent);
        const attendu = totalBase(t);
        ok(`Recherche « ${t} » (${comment === 'entree' ? 'Entrée' : 'bouton'}${lent ? ', saisie lente' : ', aussitôt'}) : la requête porte le texte saisi`, g.envoye === t, g.envoye);
        ok(`Recherche « ${t} » (${comment}) : grille = droits qui contiennent le texte, total = base (${attendu})`,
          g.total === attendu && g.total < tousTotal && g.libelles.every((x) => libellesBase(t).has(x)), `${g.total} / ${attendu} / ${tousTotal} ${g.libelles.slice(0, 3).join(', ')}`);
      }
    }
    /* page 2 d'une recherche large : la recherche reste */
    const large = await chercher('a', 'entree', false);
    if (large.total > 20) {
      const rep = p.waitForResponse((r) => r.url().includes('roles/privileges?') && r.url().includes('page=2'), { timeout: 30000 });
      await p.evaluate(() => Ext.getCmp('CltgridpanelID').getStore().nextPage());
      const r = await rep;
      await p.waitForFunction(() => !Ext.getCmp('CltgridpanelID').getStore().isLoading(), null, { timeout: 30000 });
      ok('Page 2 : la recherche est gardée', new URLSearchParams(r.url().split('?')[1]).get('search_value') === 'a'
        && (await grille()).libelles.every((x) => libellesBase('a').has(x)));
    } else {
      ok('Page 2 : recherche « a » sur plus d\'une page', false, large.total);
    }
    /* recherche effacee : tout revient */
    const champ = p.locator('#rechercher_bis-inputEl');
    await champ.click(); await champ.fill('');
    const repVide = p.waitForResponse((r) => r.url().includes('roles/privileges?') && r.url().includes('search_value='), { timeout: 30000 });
    await p.keyboard.press('Enter');
    const rv = await repVide;
    await p.waitForFunction(() => !Ext.getCmp('CltgridpanelID').getStore().isLoading(), null, { timeout: 30000 });
    ok('Recherche effacée : tous les droits de nouveau', new URLSearchParams(rv.url().split('?')[1]).get('search_value') === '' && (await grille()).total === tousTotal, (await grille()).total + ' / ' + tousTotal);

    /* « Tout selectionner » / « Tout deselectionner » aussitot apres la saisie : requete interceptee et abandonnee */
    const envoisMasse = [];
    await p.route('**/roles/privileges/toggle-all', (route) => { envoisMasse.push(route.request().postData() || ''); route.abort(); });
    for (const [bouton, coche] of [['Tout sélectionner', 'true'], ['Tout désélectionner', 'false']]) {
      await champ.click(); await champ.fill('');
      await champ.type('stock', { delay: 0 });
      await p.locator('#CltgridpanelID').getByText(bouton, { exact: true }).click();
      await p.waitForFunction(() => Ext.Msg.isVisible(), null, { timeout: 10000 });
      const n = envoisMasse.length;
      await p.evaluate(() => Ext.Msg.down('button[itemId=yes]').btnEl.dom.click());
      await p.waitForTimeout(1500);
      const corps = new URLSearchParams(envoisMasse[n] || '');
      ok(`« ${bouton} » aussitôt après la saisie : la requête porte la recherche du champ`, corps.get('search_value') === 'stock' && corps.get('checked') === coche, envoisMasse[n]);
      await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.hide(); } });
    }
    await p.unroute('**/roles/privileges/toggle-all');
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    ok('Rien n\'est écrit : droits du profil identiques avant / après', droitsDuProfil() === AVANT);
    const nOk = res.filter((r) => r.c).length;
    console.log(`\n${nOk}/${res.length} contrôles réussis`);
    process.exit(nOk === res.length ? 0 : 1);
  }
})();
