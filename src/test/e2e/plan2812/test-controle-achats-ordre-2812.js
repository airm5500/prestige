/* Demande du 28/12 : « État de contrôle des achats », bouton d'ordre des dates (récents ou anciens d'abord).
 * Rapprochement : grille (pages 1 et 2), PDF et Excel = base, dans les deux sens, seuls et avec le filtre de statut ;
 * changer d'ordre depuis la page 2 revient à la page 1 ; ergonomie à 1280 x 600. Lecture seule : aucune donnée posée.
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { fichierEdition } = require('../support/editions');
const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 320) + ']' : '')); };
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const DU = q("SELECT DATE_FORMAT(MAX(dt_DATE_LIVRAISON) - INTERVAL 6 DAY, '%Y-%m-%d') FROM t_bon_livraison WHERE str_STATUT = 'is_Closed'");
const AU = q("SELECT DATE_FORMAT(MAX(dt_DATE_LIVRAISON), '%Y-%m-%d') FROM t_bon_livraison WHERE str_STATUT = 'is_Closed'");
const fr = (d) => d.split('-').reverse().join('/');
const bons = (s) => q(`SELECT b.str_REF_LIVRAISON FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE b.str_STATUT = 'is_Closed'`
  + ` AND b.dt_DATE_LIVRAISON >= '${DU}' AND b.dt_DATE_LIVRAISON < '${AU}' + INTERVAL 1 DAY ORDER BY b.dt_DATE_LIVRAISON ${s}, b.dt_CREATED ${s}, b.lg_BON_LIVRAISON_ID ${s}`).split('\n');

(async () => {
  const anciens = bons('ASC'), recents = bons('DESC');
  ok('Jeu : au moins deux pages de BL sur plusieurs jours', anciens.length > 20 && anciens[0] !== recents[0], `${DU} ${AU} : ${anciens.length} BL`);
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1600, height: 900 }, acceptDownloads: true });
  const err = []; p.on('pageerror', (e) => err.push(e.message));
  p.context().on('page', (x) => { if (x !== p) { x.close().catch(() => {}); } });
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('etatscontrolemanager', 'Contrôle des achats', ''));
    const pret = () => p.waitForFunction(() => { const g = Ext.getCmp('gridID'); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await pret(); await p.waitForTimeout(2500);
    const grille = () => p.evaluate(() => { const s = Ext.getCmp('gridID').getStore(); return { page: s.currentPage, taille: s.pageSize, total: s.getTotalCount(), refs: s.getRange().map((r) => r.get('strREFLIVRAISON')) }; });
    const suit = async (action) => { const r = p.waitForResponse((x) => /etat-control-bon\/list/.test(x.url()), { timeout: 30000 }); await action(); await r; await p.waitForTimeout(400); await pret(); return grille(); };
    await vues.saisirPeriode(p, '#datefin', fr(DU), fr(AU));
    await p.waitForTimeout(500);
    const g0 = await suit(() => vues.cliquer(p, '#btnRechercherControle'));
    const N = g0.taille, egal = (a, l, i) => JSON.stringify(a) === JSON.stringify(l.slice(i, i + N));
    ok('Ouverture : récents d\'abord, comme avant = base', g0.total === recents.length && egal(g0.refs, recents, 0), g0.total + ' ' + g0.refs.slice(0, 3));
    const bouton = await p.evaluate(() => { const c = Ext.getCmp('btnOrdreDates'); return c ? c.getText() : null; });
    ok('Bouton d\'ordre présent, il dit l\'ordre en cours', bouton === 'Récents d\'abord', bouton);
    if (!bouton) { throw new Error('bouton absent'); }
    const suivant = () => p.locator('#gridID .x-tbar-page-next').first().click();
    const g1 = await suit(suivant);
    ok('Page 2, récents d\'abord = base', g1.page === 2 && egal(g1.refs, recents, N), g1.page);
    const a1 = await suit(() => vues.cliquer(p, '#btnOrdreDates'));
    ok('Clic depuis la page 2 : retour page 1, anciens d\'abord = base', a1.page === 1 && egal(a1.refs, anciens, 0), a1.page + ' ' + a1.refs.slice(0, 3) + ' / ' + anciens.slice(0, 3));
    ok('Le bouton dit « Anciens d\'abord »', (await p.evaluate(() => Ext.getCmp('btnOrdreDates').getText())) === 'Anciens d\'abord');
    const a2 = await suit(suivant);
    ok('Page 2, anciens d\'abord = base', a2.page === 2 && egal(a2.refs, anciens, N), a2.page);

    /* impression : dans chaque grossiste, meme ordre que la liste */
    const imprimer = async () => { const r = p.waitForResponse((x) => /etat-control-bon\/print/.test(x.url()), { timeout: 60000 }); const t = Date.now();
      await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*Imprimer\s*$/ }).first().click(); const j = await (await r).json(); await p.waitForTimeout(800);
      return { ms: Date.now() - t, txt: execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', fichierEdition(j.msg), '-'], { encoding: 'utf8', maxBuffer: 5e7 }) }; };
    const lire = (txt, l) => { const vus = new Set(l), o = []; txt.split(/\s+/).forEach((m) => { if (vus.has(m) && !o.includes(m)) { o.push(m); } }); return o; };
    const gros = {}; q(`SELECT b.str_REF_LIVRAISON, o.lg_GROSSISTE_ID FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE b.str_STATUT = 'is_Closed' AND b.dt_DATE_LIVRAISON >= '${DU}'`)
      .split('\n').forEach((x) => { const [r, g] = x.split('\t'); gros[r] = g; });
    const parGros = (l) => { const m = {}; l.forEach((r) => { (m[gros[r]] = m[gros[r]] || []).push(r); }); return JSON.stringify(Object.keys(m).sort().map((k) => m[k])); };
    const seuls = (l) => l.filter((r, i) => l.indexOf(r) === i && /^\S+$/.test(r));
    const pa = await imprimer(), la = lire(pa.txt, anciens);
    /* un seul bloc par grossiste, dont le sous-total est celui de la base (retour du 28/12, base appaul) */
    const noms = q(`SELECT g.str_LIBELLE, COUNT(*), SUM(b.int_MHT), SUM(b.int_HTTC) FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID WHERE b.str_STATUT = 'is_Closed' AND b.dt_DATE_LIVRAISON >= '${DU}' AND b.dt_DATE_LIVRAISON < '${AU}' + INTERVAL 1 DAY GROUP BY 1`).split('\n').map((x) => x.split('\t'));
    const blocs = (txt, quoi) => { const l = txt.replace(/\s+/g, ' '), fr2 = (v) => Number(v).toString().replace(/\B(?=(\d{3})+$)/g, ' '),
      d = noms.map(([g, n, ht, ttc]) => [g, l.split('Grossiste : ' + g + ' ').length - 1, l.split(`Sous-total ${g} (${n} bon(s)) ${fr2(ht)} ${fr2(ttc)}`).length - 1, fr2(ht), fr2(ttc)]);
      ok(quoi + ' : un seul bloc par grossiste, bons et sous-totaux HT / TTC = base', noms.length > 1 && d.every((x) => x[1] === 1 && x[2] === 1), JSON.stringify(d)); };
    blocs(pa.txt, 'PDF, anciens d\'abord');
    ok('PDF, anciens d\'abord : ordre par grossiste = base', parGros(la) === parGros(seuls(anciens)), la.length + ' BL, ' + pa.ms + ' ms');
    ok('PDF : l\'ordre est rappelé en tête', /plus ancien au plus r/.test(pa.txt.replace(/\s+/g, ' ')));
    ok('PDF affiché en moins de 20 s', pa.ms < 20000, pa.ms);

    /* export */
    const exporter = async () => { const d = p.waitForEvent('download', { timeout: 60000 }); await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*Excel\s*$/ }).first().click();
      const f = path.join(ENV_E2E.TMP, 'ordre-' + Date.now() + '.xls'); await (await d).saveAs(f);
      const t = execFileSync('python', ['-X', 'utf8', '-I', '-c', 'import sys\nf=sys.argv[1]\nif open(f,"rb").read(2)==b"PK":\n import openpyxl,shutil;shutil.copy(f,f+"x");w=openpyxl.load_workbook(f+"x").active;r=[[c for c in l] for l in w.iter_rows(values_only=True)]\nelse:\n import xlrd;w=xlrd.open_workbook(f).sheet_by_index(0);r=[w.row_values(i) for i in range(w.nrows)]\nprint("\\n".join(" ".join(str(int(c)) if isinstance(c,float) and c==int(c) else str(c) for c in l if c is not None) for l in r))', f], { encoding: 'utf8' });
      fs.rmSync(f, { force: true }); fs.rmSync(f + 'x', { force: true }); return t; };
    const xa = lire(await exporter(), anciens);
    ok('Excel, anciens d\'abord = base', JSON.stringify(xa) === JSON.stringify(seuls(anciens)), xa.length + ' ' + xa.slice(0, 3));

    /* avec le filtre de statut : les deux sens sont inverses l'un de l'autre */
    const nc = await suit(() => vues.choisir(p, '#filtreStatutControle', 'Non contrôlés'));
    const rang = nc.refs.map((r) => anciens.indexOf(r));
    ok('Avec « Non contrôlés » : anciens d\'abord encore', nc.page === 1 && rang.length > 1 && rang.every((x, i) => i === 0 || x >= rang[i - 1]), rang.slice(0, 8));
    await suit(() => vues.choisir(p, '#filtreStatutControle', 'Contrôle : tous'));
    const r1 = await suit(() => vues.cliquer(p, '#btnOrdreDates'));
    ok('Second clic : récents d\'abord = base', r1.page === 1 && egal(r1.refs, recents, 0));
    const xr = lire(await exporter(), recents);
    ok('Excel, récents d\'abord = base', JSON.stringify(xr) === JSON.stringify(seuls(recents)), xr.length);
    const pr = await imprimer();
    blocs(pr.txt, 'PDF, récents d\'abord');
    ok('PDF, récents d\'abord = base, sans rappel', parGros(lire(pr.txt, recents)) === parGros(seuls(recents)) && !/plus ancien au plus/.test(pr.txt.replace(/\s+/g, ' ')));

    /* deux clics rapproches, la premiere reponse arrive en dernier ; puis des dates a l'envers */
    let n = 0; await p.route(/etat-control-bon\/list/, async (r) => { const lent = n++ === 0, rep = await r.fetch(); if (lent) { await new Promise((x) => setTimeout(x, 3500)); } await r.fulfill({ response: rep }).catch(() => {}); });
    const btn = await p.evaluate(() => { const r = Ext.getCmp('btnOrdreDates').getEl().dom.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.mouse.click(...btn); await p.waitForTimeout(400); await p.mouse.click(...btn); await p.waitForTimeout(6000);
    const c2 = await grille(), t2 = await p.evaluate(() => Ext.getCmp('btnOrdreDates').getText());
    ok('Deux clics rapprochés, première réponse en dernier : liste = bouton', n === 2 && t2 === 'Récents d\'abord' && egal(c2.refs, recents, 0), n + ' ' + t2 + ' ' + c2.refs.slice(0, 3));
    await p.unroute(/etat-control-bon\/list/);
    await p.evaluate(() => { Ext.getCmp('datedebut').setValue(new Date(2027, 0, 1)); }); await p.mouse.click(...btn); await p.waitForTimeout(1200);
    ok('Dates à l\'envers : le bouton garde l\'ordre affiché', (await p.evaluate(() => Ext.getCmp('btnOrdreDates').getText() + Ext.getCmp('btnOrdreDates').pressed)) === 'Récents d\'abordfalse');
    await p.locator('.x-message-box:visible .x-btn').filter({ visible: true }).first().click().catch(() => {});

    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(1500);
    const geo = await p.evaluate(() => { const t = Ext.ComponentQuery.query('#actionsControleAchats')[0]; const l = t.items.items.filter((x) => x.isVisible(true) && x.xtype !== 'tbseparator').map((x) => { const r = x.getEl().dom.getBoundingClientRect(); return [x.text || x.id, Math.round(r.left), Math.round(r.right)]; });
      return { W: innerWidth, l }; });
    ok('1280 x 600 : tous les boutons de la barre dans l\'écran, sans chevauchement', geo.l.every((x, i) => x[1] >= 0 && x[2] <= geo.W && (i === 0 || x[1] >= geo.l[i - 1][2] - 1)), JSON.stringify(geo));
    await p.screenshot({ path: path.join(ENV_E2E.TMP, 'ordre-controle-achats.png') });
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.message); } finally { await b.close(); }
  const ko = res.filter((x) => !x).length; console.log(`\n${res.length - ko}/${res.length}`); process.exit(ko ? 1 : 0);
})();
