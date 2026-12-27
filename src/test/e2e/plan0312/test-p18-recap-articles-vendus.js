/* PLAN DU 03/12, POINT 18 : liste des articles vendus (récap).
 *   - opérateurs de la quantité vendue en mots : inférieur, inférieur ou égal, égal, supérieur ou égal, supérieur ;
 *   - choisir un opérateur (quantité vendue) ou un filtre sur stock met le curseur dans sa quantité ;
 *   - « Exporter » > « Format commande » : le fichier de l'export d'une suggestion (CIP;QTE), avec la quantité vendue.
 * Parcours par l'écran (menu, listes choisies à la souris, quantités tapées, Entrée, menu « Exporter »), lecture seule
 * des ventes de l'année.
 * Rapprochement, pour plusieurs cas (sans filtre ; quantité vendue « supérieur » à 2 ; « inférieur ou égal » à 1 ;
 * filtre grossiste) : fichier exporté = liste de l'écran (toutes ses pages), ligne par ligne et dans l'ordre : code
 * attendu (EAN 13, sinon code chez le grossiste, sinon CIP, lus en base) et quantité vendue ; lignes à quantité nulle
 * ou négative absentes. Format = celui d'un vrai export de suggestion (en-tête, séparateur, fin de ligne, sans BOM).
 * Ergonomie : 1280×600, 1366×768, 1920×1080 : opérateur lisible en entier, quantités et « Exporter » visibles et non
 * recouverts, molette jusqu'à la dernière ligne, page suivante / précédente. Aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/plan0312/test-p18-recap-articles-vendus.js
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV = require('../outils/poste');
const { connexion, choisir, saisir, cliquer } = require('../outils/vues');
const { ouvrirParMenu, visibiliteDans, moletteJusquAuBout } = require('./commun');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV.MARIADB, '--default-character-set=utf8mb4', ENV.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r/g, '').trim();
const t = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-p18-'));
const ECRAN = 'articlevendurecapitulatif';
const AUJ = new Date();
const jma = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();

async function ouvrirExporter(p) {
  const id = await p.evaluate((e) => Ext.ComponentQuery.query(e + ' #exporter')[0].getId(), ECRAN);
  const bx = await p.locator('#' + id).boundingBox();
  for (let i = 0; i < 3; i++) {
    await p.keyboard.press('Escape');
    await p.mouse.click(bx.x + bx.width - 6, bx.y + bx.height / 2);
    await p.waitForTimeout(400);
    if (await p.evaluate((x) => { const m = Ext.getCmp(x).menu; return !!m && m.isVisible(); }, id)) { return id; }
  }
  throw new Error('menu « Exporter » non ouvert');
}
async function exporter(p, texte, nom) {
  const id = await ouvrirExporter(p);
  const item = await p.evaluate(([x, tx]) => { const i = Ext.getCmp(x).menu.items.findBy((m) => m.text === tx); return i ? i.getId() : null; }, [id, texte]);
  if (!item) { throw new Error('« ' + texte + ' » absent du menu Exporter'); }
  const dl = p.waitForEvent('download', { timeout: 180000 });
  await p.click('#' + item);
  const d = await dl;
  const f = path.join(DOSSIER, nom + '.csv');
  await d.saveAs(f);
  return { octets: fs.readFileSync(f), nomFichier: d.suggestedFilename() };
}
async function attendre(p) {
  await p.waitForFunction(() => !Ext.getCmp('GridArticleID').getStore().isLoading(), null, { timeout: 180000 });
  await p.waitForTimeout(300);
}
/* liste complete de l'ecran : memes parametres que son dernier chargement, toutes les pages */
const listeEcran = (p) => p.evaluate(async () => {
  const s = Ext.getCmp('GridArticleID').getStore(), op = s.lastOptions || {}, prm = Ext.apply({}, op.params || {}, s.getProxy().extraParams);
  prm.start = 0; prm.limit = 1000000; prm.page = 1;
  const r = await (await fetch('../api/v1/ventestats/article-vendus-recap?' + Ext.Object.toQueryString(prm))).json();
  return { total: s.getTotalCount(), grossisteId: prm.grossisteId || '', lignes: (r.data || []).map((x) => ({ id: x.lgFAMILLEID, cip: String(x.intCIP), q: Number(x.intQUANTITY) })) };
});
/* fichier attendu : regle de l'export d'une suggestion, codes lus en base */
function attendu(ecran) {
  const ids = [...new Set(ecran.lignes.filter((l) => l.q > 0).map((l) => l.id))];
  const codes = {};
  for (let i = 0; i < ids.length; i += 800) {
    const paquet = ids.slice(i, i + 800);
    sql("SELECT f.lg_FAMILLE_ID, IFNULL(f.int_EAN13, ''), IFNULL((SELECT fg.str_CODE_ARTICLE FROM t_famille_grossiste fg WHERE fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fg.lg_GROSSISTE_ID = "
      + (ecran.grossisteId && ecran.grossisteId !== 'ALL' && !ecran.grossisteId.includes(',') ? t(ecran.grossisteId) : 'f.lg_GROSSISTE_ID') + " ORDER BY (fg.str_STATUT = 'enable') DESC, fg.dt_CREATED LIMIT 1), '') FROM t_famille f WHERE f.lg_FAMILLE_ID IN (" + paquet.map(t).join(',') + ")")
      .split('\n').filter(Boolean).forEach((l) => { const [a, e, g] = l.split('\t'); codes[a] = [e, g]; });
  }
  const code = (l) => { const c = codes[l.id] || ['', '']; /* plan du 27/12 : l'EAN ne sert que s'il a 13 chiffres */ return /^\d{13}$/.test(c[0].trim()) ? c[0].trim() : c[1].trim() ? c[1] : String(l.cip || '').trim() || !c[0].trim() ? l.cip : c[0]; };
  /* ecriture CSV (commons-csv, format EXCEL, comme l'export d'une suggestion ; QuoteMode.MINIMAL) : valeur entre
     guillemets si son premier caractere est <= '#', son dernier <= espace, ou si elle contient ; " CR ou LF */
  const csv = (v) => (!v.length || v.charCodeAt(0) <= 35 || v.charCodeAt(v.length - 1) <= 32 || /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  return ['CIP;QTE'].concat(ecran.lignes.filter((l) => l.q > 0).map((l) => csv(code(l)) + ';' + l.q));
}
async function cas(p, nom, verif) {
  const ecran = await listeEcran(p);
  const f = await exporter(p, 'Format commande', nom.replace(/\W+/g, '-'));
  const texte = f.octets.toString('utf8');
  const lignes = texte.split('\r\n');
  const fin = lignes.pop();
  const att = attendu(ecran);
  const ecarts = [];
  const tri = (l) => [l[0]].concat(l.slice(1).sort());
  const a2 = tri(att), l2 = tri(lignes);
  for (let i = 0; i < Math.max(a2.length, l2.length); i++) { if (a2[i] !== l2[i]) { ecarts.push('fichier « ' + l2[i] + ' » attendu « ' + a2[i] + ' »'); } }
  const horsOrdre = att.filter((x, i) => x !== lignes[i]).length;
  ok(nom + ' : même ordre que l\'écran, ligne par ligne', horsOrdre === 0, horsOrdre + ' ligne(s) à une autre place' + (horsOrdre ? ' ; 1re : fichier « ' + lignes[att.findIndex((x, k) => x !== lignes[k])] + ' » écran « ' + att.find((x, k) => x !== lignes[k]) + ' »' : ''));
  const nuls = ecran.lignes.filter((l) => l.q <= 0).length;
  ok(nom + ' : fichier = écran ligne par ligne (' + (att.length - 1) + ' lignes, ' + nuls + ' à quantité ≤ 0 exclues)', ecran.lignes.length > 0 && fin === '' && ecarts.length === 0,
    ecarts.slice(0, 5).join(' | ') + ' ; écran ' + ecran.lignes.length + ' lignes');
  ok(nom + ' : nom du fichier', /^Articles_vendus_PRESTIGE_du_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.csv$/.test(f.nomFichier), f.nomFichier);
  if (verif) { verif(ecran); }
  return { ecran, f, att };
}

(async () => {
  const b = await ENV.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await connexion(p, ENV.LOGIN, 'e2etest');
    await ouvrirParMenu(p, ECRAN);
    await p.waitForFunction(() => Ext.getCmp('GridArticleID') && Ext.getCmp('GridArticleID').rendered && Ext.getCmp('qteVenduFiltre'), null, { timeout: 60000 });
    await saisir(p, ECRAN + ' #dt_debut', '01/01/' + AUJ.getFullYear());
    await saisir(p, ECRAN + ' #dt_fin', jma(AUJ));
    await cliquer(p, ECRAN + ' #btnRechercherArticlesRecap');
    await attendre(p);

    /* operateurs en mots, dans la liste ouverte */
    const libelles = await p.evaluate(async () => { const c = Ext.getCmp('qteVenduFiltre'); return c.getStore().getRange().map((r) => r.get('libelle')); });
    ok('Opérateurs de la quantité vendue en mots', JSON.stringify(libelles.slice(0, 5)) === JSON.stringify(['inférieur', 'inférieur ou égal', 'égal', 'supérieur ou égal', 'supérieur']), JSON.stringify(libelles));
    const affiche = await p.evaluate(() => Ext.getCmp('qteVenduFiltre').inputEl.dom.value);
    ok('Opérateur par défaut affiché « égal »', affiche === 'égal', affiche);

    /* cas 1 : sans filtre */
    await cas(p, 'Sans filtre');

    /* pagination : les pages de l'ecran, cousues bout a bout, redonnent la liste entiere, sans doublon ni oubli
       (un tri sans departage peut faire passer un produit d'une page a l'autre) */
    const pages = await p.evaluate(async () => {
      const s = Ext.getCmp('GridArticleID').getStore(), op = s.lastOptions || {}, base = Ext.apply({}, op.params || {}, s.getProxy().extraParams);
      const lire = async (start, limit) => { const prm = Ext.apply({}, { start, limit, page: 1 }, base);
        return ((await (await fetch('../api/v1/ventestats/article-vendus-recap?' + Ext.Object.toQueryString(prm))).json()).data || []).map((x) => x.lgFAMILLEID); };
      const tout = await lire(0, 1000000), cousu = [];
      for (let d = 0; d < tout.length; d += 1000) { cousu.push(...await lire(d, 1000)); }
      const deuxieme = await lire(0, 1000000);
      return { n: tout.length, cousu: cousu.length, uniques: new Set(cousu).size, ecarts: cousu.filter((x, k) => x !== tout[k]).length, relecture: deuxieme.filter((x, k) => x !== tout[k]).length };
    });
    ok('Pagination (pages de 1000 cousues) = liste entière, même ordre, sans doublon ; deux lectures dans le même ordre',
      pages.n > 1000 && pages.cousu === pages.n && pages.uniques === pages.n && pages.ecarts === 0 && pages.relecture === 0, JSON.stringify(pages));

    /* choix d'un operateur : curseur dans la quantite vendue */
    await choisir(p, '#qteVenduFiltre', /^\s*supérieur\s*$/);
    await p.waitForTimeout(500);
    const focus1 = await p.evaluate(() => document.activeElement === Ext.getCmp('qteVendu').inputEl.dom);
    ok('Choix de l\'opérateur « supérieur » : le curseur est dans la quantité vendue', focus1, await p.evaluate(() => document.activeElement && document.activeElement.id));
    /* la quantite se tape directement (le curseur y est), puis Entree */
    await p.keyboard.type('2');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(600); await attendre(p);
    await cas(p, 'Quantité vendue supérieur à 2', (e) => ok('Quantité vendue supérieur à 2 : toutes les lignes de l\'écran > 2', e.lignes.length > 0 && e.lignes.every((l) => l.q > 2), e.lignes.filter((l) => l.q <= 2).length));

    await choisir(p, '#qteVenduFiltre', /^\s*inférieur ou égal\s*$/);
    await p.waitForTimeout(500);
    const focus2 = await p.evaluate(() => document.activeElement === Ext.getCmp('qteVendu').inputEl.dom);
    ok('Choix de l\'opérateur « inférieur ou égal » : le curseur est dans la quantité vendue', focus2);
    await p.keyboard.press('Control+A'); await p.keyboard.type('1'); await p.keyboard.press('Enter');
    await p.waitForTimeout(600); await attendre(p);
    await cas(p, 'Quantité vendue inférieur ou égal à 1', (e) => ok('Inférieur ou égal à 1 : toutes les lignes ≤ 1', e.lignes.every((l) => l.q <= 1), e.lignes.filter((l) => l.q > 1).length));

    /* filtre sur stock : curseur dans la quantite du stock */
    await p.click('#' + await p.evaluate(() => Ext.getCmp('qteVendu').inputEl.dom.id)); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.keyboard.press('Enter');
    await p.waitForTimeout(600); await attendre(p);
    await choisir(p, '#stockFiltre', 1);
    await p.waitForTimeout(600); await attendre(p); await p.waitForTimeout(300);
    const focus3 = await p.evaluate(() => document.activeElement === Ext.getCmp('stock').inputEl.dom);
    ok('Choix d\'un filtre sur stock : le curseur est dans la quantité du stock', focus3, await p.evaluate(() => document.activeElement && document.activeElement.id));
    await choisir(p, '#stockFiltre', /^\s*Tous\s*$/);
    await p.waitForTimeout(600); await attendre(p);

    /* cas : filtre grossiste, par le panneau « Filtres » : un grossiste coché (code chez lui), puis deux (code chez le
       grossiste principal du produit) */
    const LAB = sql("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'LABOREX-CI YOP' AND str_STATUT = 'enable' LIMIT 1");
    const DPCI = sql("SELECT g.lg_GROSSISTE_ID FROM t_grossiste g WHERE g.str_STATUT = 'enable' AND g.str_LIBELLE <> 'LABOREX-CI YOP' AND EXISTS (SELECT 1 FROM t_famille f WHERE f.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID) ORDER BY g.str_LIBELLE = 'DPCI' DESC, g.str_LIBELLE LIMIT 1"); /* DPCI, sinon un autre grossiste de la base */
    const cocherGrossistes = async (ids) => {
      await p.click('.fm .fm-bouton >> visible=true');
      await p.waitForSelector('.fm-panneau .fm-axe');
      await p.click('.fm-panneau .fm-axe[data-ouvrir="grossiste"]');
      for (const g of ids) { await p.click('.fm-panneau input[data-id="' + g + '"]'); }
      const charge = p.waitForResponse((x) => x.url().includes('/ventestats/article-vendus-recap?'), { timeout: 180000 });
      await p.click('.fm-panneau [data-action="appliquer"]');
      await charge; await attendre(p);
    };
    await cocherGrossistes([LAB]);
    await cas(p, 'Filtre grossiste LABOREX-CI YOP', (e) => ok('Filtre grossiste : la liste de l\'écran est filtrée sur LABOREX-CI YOP', e.grossisteId === LAB, e.grossisteId));
    await cocherGrossistes([DPCI]);
    await cas(p, 'Filtre deux grossistes (LABOREX-CI YOP et DPCI)', (e) => ok('Deux grossistes cochés : envoyés tous les deux', e.grossisteId.split(',').sort().join(',') === [LAB, DPCI].sort().join(','), e.grossisteId));

    /* meme format qu'un vrai export de suggestion */
    const sid = sql("SELECT s.lg_SUGGESTION_ORDER_ID FROM t_suggestion_order s WHERE EXISTS (SELECT 1 FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = s.lg_SUGGESTION_ORDER_ID) ORDER BY s.dt_CREATED DESC LIMIT 1");
    const sug = await p.evaluate(async (i) => { const r = await fetch('../api/v1/suggestion/csv?id=' + encodeURIComponent(i)); const a = new Uint8Array(await r.arrayBuffer());
      return { octets: Array.from(a.slice(0, 3)), texte: new TextDecoder().decode(a), type: r.headers.get('content-type') }; }, sid);
    const nous = await p.evaluate(async () => { const s = Ext.ComponentQuery.query('articlevendurecapitulatif')[0]; const r = await fetch('../api/v1/ventestats/article-vendus-recap/format-commande' + s.buildLinkUrl());
      const a = new Uint8Array(await r.arrayBuffer()); return { octets: Array.from(a.slice(0, 3)), texte: new TextDecoder().decode(a), type: r.headers.get('content-type') }; });
    const forme = (x) => ({ entete: x.texte.split('\r\n')[0], bom: x.octets[0] === 0xEF, finCRLF: /\r\n$/.test(x.texte), sansLF: !/[^\r]\n/.test(x.texte), colonnes: [...new Set(x.texte.split('\r\n').filter(Boolean).map((l) => l.split(';').length))].join(',') });
    ok('Même format qu\'un export de suggestion (en-tête, séparateur, fin de ligne, sans BOM)', sid && JSON.stringify(forme(sug)) === JSON.stringify(forme(nous)) && forme(nous).entete === 'CIP;QTE',
      JSON.stringify(forme(sug)) + ' / ' + JSON.stringify(forme(nous)));

    /* ergonomie, avec l'operateur le plus long choisi */
    await p.click('.fm-etiquettes .fm-tout >> visible=true'); await p.waitForTimeout(600); await attendre(p);
    await choisir(p, '#qteVenduFiltre', /^\s*supérieur ou égal\s*$/);
    await cliquer(p, ECRAN + ' #btnRechercherArticlesRecap'); await attendre(p);
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(800);
      const lisible = await p.evaluate(() => { const d = Ext.getCmp('qteVenduFiltre').inputEl.dom; return d.scrollWidth <= d.clientWidth + 1 ? 'ok' : 'coupé (' + d.scrollWidth + ' > ' + d.clientWidth + ')'; });
      const vis = { operateur: await visibiliteDans(p, '#qteVenduFiltre'), lisible, qte: await visibiliteDans(p, '#qteVendu'), stockFiltre: await visibiliteDans(p, '#stockFiltre'),
        stock: await visibiliteDans(p, '#stock'), exporter: await visibiliteDans(p, ECRAN + ' #exporter'),
        suivante: await visibiliteDans(p, ECRAN + ' pagingtoolbar #next'), precedente: await visibiliteDans(p, ECRAN + ' pagingtoolbar #prev') };
      ok(l + '×' + h + ' : opérateur lisible, quantités, « Exporter » et pagination visibles et non recouverts', Object.values(vis).every((x) => x === 'ok'), JSON.stringify(vis));
      const der = await moletteJusquAuBout(p, ECRAN);
      ok(l + '×' + h + ' : la molette amène la dernière ligne de la page à l\'écran', der === 'ok', der);
      const page = () => p.evaluate(() => Ext.getCmp('GridArticleID').getStore().currentPage);
      const p0 = await page();
      await cliquer(p, ECRAN + ' pagingtoolbar #next'); await attendre(p);
      const p1 = await page();
      await cliquer(p, ECRAN + ' pagingtoolbar #prev'); await attendre(p);
      const p2 = await page();
      ok(l + '×' + h + ' : page suivante puis précédente', p1 === p0 + 1 && p2 === p0, [p0, p1, p2].join(' → '));
    }
    ok('Aucune erreur JavaScript', err.length === 0, JSON.stringify(err));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
    await p.screenshot({ path: path.join(DOSSIER, 'echec.png') }).catch(() => {});
    console.log('capture : ' + path.join(DOSSIER, 'echec.png'));
  } finally {
    await b.close();
    const n = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - n) + '/' + res.length + ' contrôles réussis');
    process.exit(n ? 1 : 0);
  }
})();
