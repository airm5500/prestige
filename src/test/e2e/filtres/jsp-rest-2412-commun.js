/* AUDIT DU 24/12 : FILTRES DES ECRANS PASSES D'UNE JSP A UNE ROUTE REST. Aide commune des tests « 2412 ».
 *
 * Chaque test passe par le vrai chemin : menu, champ de recherche au clavier, touche Entree, liste deroulante cliquee.
 * Rien de nominatif n'est affiche ni ecrit dans les journaux : seulement des nombres et des identifiants techniques.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); return !!c; }
const base = (s, plus) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, ...plus, '-e', s], { encoding: 'utf8', maxBuffer: 1 << 27 }).replace(/\r/g, '').replace(/\n$/, '');
const q = (s) => base(s, ['-sN', '--raw']);
const lignes = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const nombre = (s) => Number(q(s));
const exec = (s) => base(s, []);
const sql = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "''");
const memes = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

/* menu parent et entree lus dans le menu de l'utilisateur, puis cliques */
async function ouvrir(p, xtype, requeteGrille) {
  const m = await p.evaluate((x) => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!r && n.get('id') === x) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; }, xtype);
  /* ecran sans entree de menu dans cette base (ventes de depot) : ouvert par son composant, comme l'application */
  if (m) { await vues.ouvrirMenu(p, m[0], m[1]); } else { await p.evaluate((x) => testextjs.app.getController('App').onLoadNewComponent(x, x, ''), xtype); }
  await prete(p, requeteGrille, 60000);
}
/* grille visible, chargement fini */
async function prete(p, requete, delai) {
  await p.waitForFunction((r) => { const g = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; return g && !g.getStore().isLoading() && !Ext.Ajax.isLoading(); }, requete, { timeout: delai || 60000 });
  await p.waitForTimeout(300);
}
const lire = (p, requete, champs) => p.evaluate(([r, ch]) => { const g = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0], s = g.getStore();
  return { total: s.getTotalCount(), page: s.currentPage, rangs: g.getView().getNodes().length, l: s.getRange().map((x) => ch.map((c) => x.get(c))) }; }, [requete, champs]);
/* action de l'utilisateur, puis attente de la reponse de la route et de la grille */
async function recharger(p, route, requete, action, champs, demande) {
  const rep = p.waitForResponse((r) => route.test(r.url()) && (!demande || demande(r)), { timeout: 30000 });
  rep.catch(() => {}); /* action en echec : son erreur suffit */
  await action(); await rep; await prete(p, requete);
  return lire(p, requete, champs);
}
/* la demande porte ce texte de recherche (parametre « query » ou « search_value », dans l'adresse ou le corps) */
const porte = (texte) => (r) => { const u = new URL(r.url()), c = new URLSearchParams(r.request().postData() || '');
  const v = [u.searchParams, c].map((x) => x.get('query') || x.get('search_value') || '').join(''); return v.trim() === texte; };
/* texte tape dans le champ, puis Entree */
async function chercher(p, o, texte) {
  return recharger(p, o.route, o.grille, async () => {
    await vues.cliquer(p, o.champ); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete');
    if (texte) { await p.keyboard.type(texte, { delay: 25 }); }
    await p.waitForTimeout(200); /* frappe humaine : le champ a pris son texte */
    await p.keyboard.press('Enter');
  }, o.champs, porte(texte));
}
/* parcours complet : connexion, corps, bilan des erreurs JavaScript, nettoyage toujours joue */
async function jouer(corps, nettoyer) {
  const b = await ENV_E2E.lancer(chromium), err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await corps(p);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally {
    await b.close().catch(() => {});
    if (nettoyer) { try { nettoyer(); } catch (e) { ok('Nettoyage', false, e.message); } }
  }
}
/* une section en echec technique n'empeche pas les suivantes */
async function section(nom, f) { console.log('--- ' + nom); try { await f(); } catch (e) { ok(nom + ' : parcours sans exception', false, e.stack); } }
const finir = () => { const ko = res.filter((x) => !x.c).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0); };
module.exports = { ENV_E2E, vues, ok, q, lignes, nombre, exec, sql, memes, ouvrir, prete, lire, recharger, chercher, jouer, section, finir };
