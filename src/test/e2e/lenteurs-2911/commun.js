/* LENTEURS DU 29/11 : aide commune des tests d'ecran (classification ABC, 20/80, feuille de match, produits vendus
 * annules, creation de suggestion).
 *
 * Vrai chemin : connexion par le formulaire, menu ouvert dans le volet (libelle lu dans l'arbre du menu, comme il est
 * affiche), dates tapees au clavier, boutons cliques. La base ne sert qu'a preparer et a controler.
 * Les fichiers (PDF, Excel, CSV) sont ceux que le navigateur recoit apres le clic : le corps de la reponse est garde
 * tel quel, sans second appel au serveur.
 */
const fs = require('fs');
const path = require('path');
/* outils/poste.js d'abord : execFileSync est pris apres la pose des lectures sures (outils/lecture-sure.js) */
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const vues = require('../outils/vues');

const res = [];
const DOSSIER_EDITIONS = process.env.E2E_DOSSIER_EDITIONS === undefined
  ? 'D:/payara5/payara5/glassfish/domains/domain1/applications/prestige/data/reports/pdf' : process.env.E2E_DOSSIER_EDITIONS;
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); return !!c; }
function bilan() { const n = res.filter(Boolean).length; console.log(n + '/' + res.length + (n === res.length ? ' OK' : ' ÉCHEC')); return n === res.length; }

const mariadb = (args, input) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, ...args],
  { input, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).replace(/\r\n/g, '\n');
const q = (s) => mariadb(['-sN', '--raw'], s).trim();
const lignes = (s) => { const t = mariadb(['-sN', '--raw'], s); return t.split('\n').filter((l) => l !== '').map((l) => l.split('\t')); };
const fr = (iso) => iso.split('-').reverse().join('/');
const decaler = (iso, j) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + j); return d.toISOString().slice(0, 10); };
const nombre = (x) => Number(String(x === undefined || x === null ? '' : x).replace(/[\s  ]/g, '').replace(',', '.')) || 0;

/* Dernier jour de vente de la base d'essai (les donnees ne sont pas celles du jour) */
function derniereVente() {
  return q("SELECT DATE(MAX(dt_UPDATED)) FROM t_preenregistrement WHERE str_STATUT='is_Closed' AND b_IS_CANCEL=0 AND dt_UPDATED <= NOW()");
}
function emplacementLogin() {
  return q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN='${ENV_E2E.LOGIN}'`);
}

/* Procedures d'avant (V7.0.1, V6.0.4) reinstallees sous un nom d'essai : la reference « ancien code » des
   rapprochements. Retirees par retirerAnciennes. */
const MIGRATIONS = path.join(__dirname, '..', '..', '..', 'main', 'resources', 'db', 'migration');
const SUFFIXE = '_ancien_essai2911';
function installerAnciennes() {
  const corps = (f) => { const t = fs.readFileSync(path.join(MIGRATIONS, f), 'utf8'); return t.slice(t.indexOf('DROP PROCEDURE')); };
  mariadb([], (corps('V7.0.1__abc_somme_par_produit.sql') + '\n' + corps('V6.0.4__optimisation_proc_vingt_quatre_vingt.sql'))
    .replace(/(analyse_(?:abc|20_80)_par_(?:ca|quantite|marge))\b/g, '$1' + SUFFIXE));
}
function retirerAnciennes() {
  q(['abc', '20_80'].map((a) => ['ca', 'quantite', 'marge'].map((t) => `DROP PROCEDURE IF EXISTS analyse_${a}_par_${t}${SUFFIXE};`).join('\n')).join('\n'));
}
function appelAncien(proc, du, au, empl, famille, rayon, grossiste) {
  return lignes(`CALL analyse_${proc}${SUFFIXE}('${du}','${au}','${empl}','${famille || ''}','${rayon || ''}','${grossiste || ''}')`);
}

/* Listes triees par un critere sans departage (ancien 20/80) : meme suite de valeurs du critere, memes lignes dans
   chaque groupe d'ex aequo, sauf le dernier groupe retenu (limite des 80 %), dont seul le nombre compte.
   Les lignes sont des chaines « a|b|c » ; crit = rang du critere. Rend null si tout concorde, sinon l'ecart. */
function ecartExAequo(base, ecran, crit) {
  if (base.length !== ecran.length) { return `${base.length} lignes en base, ${ecran.length} à l'écran`; }
  const v = (l) => l.split('|')[crit];
  for (let i = 0; i < base.length; i++) { if (v(base[i]) !== v(ecran[i])) { return `ligne ${i + 1} : ${base[i]} / ${ecran[i]}`; } }
  const groupes = (t) => { const g = new Map(); t.forEach((l) => { const k = v(l); if (!g.has(k)) { g.set(k, []); } g.get(k).push(l); }); return g; };
  const gb = groupes(base), ge = groupes(ecran), dernier = base.length ? v(base[base.length - 1]) : null;
  for (const [k, lb] of gb) {
    if (k !== dernier && lb.slice().sort().join('\n') !== (ge.get(k) || []).slice().sort().join('\n')) { return `ex aequo à ${k} : lignes différentes`; }
  }
  return null;
}

/* Ouverture d'un ecran par son menu : libelle du parent et de l'entree tels que le volet les affiche */
async function ouvrir(p, xtype) {
  const m = await p.evaluate((x) => { let r = null; const nu = (t) => String(t || '').replace(/<[^>]*>/g, '').trim();
    Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!r && n.get('id') === x) { r = { entree: nu(n.get('text')), parent: nu(n.parentNode && n.parentNode.get('text')) }; } });
    return r; }, xtype);
  if (!m) { throw new Error('Menu absent des droits de ' + ENV_E2E.LOGIN + ' : ' + xtype); }
  await vues.ouvrirMenu(p, m.parent, m.entree);
  await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), xtype, { timeout: 60000 });
  await p.waitForTimeout(800);
  return m;
}

/* Les requetes d'une page (et de ses onglets ouverts par window.open), avec leur temps serveur */
/* poste local : le dossier des editions configure est celui de domain1 ; sur un autre domaine l'onglet repond 404
   alors que le fichier de cette demande (nom horodate) est ecrit la-bas : il est lu sur le disque */
function lireSurDisque(e) {
  if (e.statut !== 404 || !DOSSIER_EDITIONS || !/\/data\/reports\/pdf\/[^/?]+\.pdf/i.test(e.url)) { return; }
  const fichier = path.join(DOSSIER_EDITIONS, decodeURIComponent(e.url.split('/').pop().split('?')[0]));
  if (fs.existsSync(fichier)) { e.corps = fs.readFileSync(fichier); e.statut = 200; e.disque = true; }
}

function suivre(contexte) {
  const faites = [];
  const brancher = (pg) => {
    pg.on('requestfinished', async (r) => {
      const t = r.timing();
      const e = { url: r.url(), methode: r.method(), serveur: Math.round(t.responseStart - t.requestStart), total: Math.round(t.responseEnd - t.requestStart), fin: Date.now() };
      faites.push(e);
      try { const rep = await r.response(); e.statut = rep.status(); e.entetes = rep.headers(); e.corps = await rep.body(); } catch (x) { /* telechargement : lu par l'evenement download */ }
      lireSurDisque(e);
    });
    /* edition ouverte dans un onglet (window.open d'une servlet qui renvoie vers le fichier PDF ecrit) : le fichier
       est lu tel que l'onglet l'affiche */
    pg.on('framenavigated', async (f) => {
      if (f !== pg.mainFrame() || !/\.pdf(\?|$)/i.test(f.url())) { return; }
      const e = { url: f.url(), onglet: true, fin: Date.now() };
      faites.push(e);
      try { const r = await contexte.request.get(f.url()); e.statut = r.status(); e.corps = await r.body(); } catch (x) { e.statut = 599; }
      lireSurDisque(e);
    });
    pg.on('download', async (d) => { const f = path.join(ENV_E2E.TMP || require('os').tmpdir(), 'lenteurs-2911-' + Date.now() + '-' + d.suggestedFilename());
      await d.saveAs(f); faites.push({ url: d.url(), telechargement: f, fin: Date.now() }); });
  };
  contexte.pages().forEach(brancher);
  contexte.on('page', brancher);
  return {
    faites,
    vider() { faites.length = 0; },
    /* derniere requete dont l'URL correspond, attendue au plus « delai » ms (corps ou fichier telecharge) */
    async attendre(re, delai) {
      const fin = Date.now() + (delai || 120000);
      for (;;) {
        const t = faites.filter((x) => re.test(x.url) && !(x.statut >= 300 && x.statut < 400) && (x.corps || x.telechargement || x.statut >= 400));
        /* un vrai PDF l'emporte sur la page 404 de l'onglet (fichier lu sur le disque juste apres) */
        const pdf = t.filter((x) => x.corps && x.corps.slice(0, 4).toString() === '%PDF');
        if (pdf.length) { return pdf[pdf.length - 1]; }
        if (t.length && !t.some((x) => x.statut === 404 && /\.pdf/i.test(x.url))) { return t[t.length - 1]; }
        if (t.length && Date.now() - t[t.length - 1].fin > 5000) { return t[t.length - 1]; }
        if (Date.now() > fin) { return null; }
        await new Promise((r) => setTimeout(r, 150));
      }
    }
  };
}

/* Grille : attente du chargement fini ; lignes du magasin (champs demandes) */
async function attendreGrille(p, requete, delai) {
  await p.waitForFunction((r) => { const g = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0];
    return g && g.getStore() && !g.getStore().isLoading() && (g.getStore().getCount() === 0 || g.getView().getNode(0)); }, requete, { timeout: delai || 120000 });
}
const lireGrille = (p, requete, champs) => p.evaluate(([r, c]) => { const g = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0];
  const s = g.getStore(); return { total: s.getTotalCount ? s.getTotalCount() : s.getCount(), page: s.currentPage, lignes: s.getRange().map((x) => c.map((k) => x.get(k))) }; }, [requete, champs]);

/* Page suivante de la barre de pagination, par son bouton */
async function pageSuivante(p, requeteGrille) {
  const id = await p.evaluate((r) => { const g = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0];
    const t = g.down('pagingtoolbar') || g.up('panel').down('pagingtoolbar'); return t.down('#next').getId(); }, requeteGrille);
  await p.click('#' + id);
}

/* Bouton a menu (splitbutton) : clic sur sa fleche, a droite du bouton, comme l'utilisateur */
async function ouvrirMenuBouton(p, requete) {
  const id = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; return c ? c.getId() : null; }, requete);
  if (!id) { throw new Error('Bouton absent ou masqué : ' + requete); }
  const boite = await p.locator('#' + id).boundingBox();
  await p.click('#' + id, { position: { x: boite.width - 6, y: boite.height / 2 } });
  await p.waitForFunction((r) => { const c = Ext.ComponentQuery.query(r)[0]; return c.menu && c.menu.isVisible(); }, requete, { timeout: 10000 });
}

/* Filtre multiple (FiltresMulti, 13/10) : bouton « Filtres » (ou bouton de l'axe), onglet de l'axe, recherche, case
   cochee, « Appliquer » (ou clic hors du panneau). coche=false : decoche. */
async function choisirFiltre(p, ecran, axe, libelle, coche) {
  const ids = await p.evaluate(([e, a]) => { const f = Ext.ComponentQuery.query(e + ' filtresmulti').filter((x) => x.isVisible(true))[0];
    if (!f) { return null; } const b = f.down('#fmOuvrir') && f.down('#fmOuvrir').isVisible() ? f.down('#fmOuvrir') : f.down('#fmAxe-' + a);
    return b ? b.getId() : null; }, [ecran, axe]);
  if (!ids) { throw new Error('Filtre multiple absent : ' + ecran); }
  await p.click('#' + ids);
  await p.locator('.fm-panneau').waitFor({ timeout: 10000 });
  const onglet = p.locator('.fm-panneau button.fm-axe[data-ouvrir=' + axe + ']');
  if (await onglet.count()) { await onglet.click(); }
  await p.locator('.fm-panneau input.fm-cherche').fill(libelle);
  const exact = new RegExp('^\\s*' + libelle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');
  const caseAxe = p.locator('.fm-panneau label.fm-case').filter({ has: p.locator('span', { hasText: exact }) }).first();
  await caseAxe.waitFor({ timeout: 15000 });
  const cochee = await caseAxe.locator('input').isChecked();
  if (cochee !== (coche !== false)) { await caseAxe.locator('input').click(); }
  const appliquer = p.locator('.fm-panneau button.fm-appliquer');
  if (await appliquer.count()) { await appliquer.click(); } else { await p.mouse.click(5, 5); }
  await p.waitForFunction(() => !document.querySelector('.fm-panneau'), null, { timeout: 10000 });
  await p.waitForTimeout(300);
}

/* largeur des colonnes de code dans les modeles ABC / feuille de match : un code plus long y est coupe (10 et 14
   caracteres), avant comme apres ; le controle porte sur ce qui est affiche */
const LARGEUR_CIP_PDF = 10;
const LARGEUR_CIP13_PDF = 14;

/* texte d'un PDF sans espaces ni retours : un code coupe en fin de ligne ou de cellule s'y retrouve */
const compact = (texte) => texte.replace(/\s+/g, '');

function textePdf(octets) {
  const f = path.join(ENV_E2E.TMP || require('os').tmpdir(), 'lenteurs-2911-' + Date.now() + '.pdf');
  fs.writeFileSync(f, octets);
  if (process.env.GARDER_PDF) { fs.copyFileSync(f, path.join(process.env.GARDER_PDF, path.basename(f))); }
  try { return execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).replace(/\r/g, ''); } finally { fs.unlinkSync(f); }
}
function contenu(r) {
  if (!r) { return null; }
  if (r.corps) { return r.corps; }
  if (r.telechargement) { const b = fs.readFileSync(r.telechargement); fs.unlinkSync(r.telechargement); return b; }
  return null;
}

async function demarrer(chromium) {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  const suivi = suivre(ctx);
  await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
  return { b, ctx, p, erreurs, suivi };
}

module.exports = { ENV_E2E, vues, ok, bilan, q, lignes, fr, decaler, nombre, derniereVente, emplacementLogin, installerAnciennes,
  retirerAnciennes, appelAncien, ecartExAequo, ouvrir, suivre, attendreGrille, lireGrille, pageSuivante, ouvrirMenuBouton, choisirFiltre, compact, LARGEUR_CIP_PDF, LARGEUR_CIP13_PDF, textePdf, contenu, demarrer, SUFFIXE };
