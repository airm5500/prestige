/* PLAN DU 24/12, POINT 3 : HISTORIQUE DE LA FICHE, FILTRE PAR ACTION (choix multiple).
 * Fiche d'essai (marque ZZE2EHISTF, retiree) ; journal : 505 modifications recentes, puis, plus anciens : 3 inventaires,
 * 2 prix de vente, 2 modifications en lot, 1 desactivation. Sans filtre, la limite de 500 lignes les cache tous.
 * Par l'ecran, a 1280×600 (clics) :
 *  - bouton « Actions », liste = actions du serveur, sans doublon ; rien de coche = tout ;
 *  - chaque choix (un seul, plusieurs, en lot, hors lot, creation) : lignes = base ; le filtre passe AVANT la limite ;
 *  - rapprochement ecran = PDF = Excel = CSV, ligne par ligne, pour deux actions cochees ; les exports disent les
 *    actions ; delai du PDF plafonne a 15 s ; filtre croise avec la periode ; « Toutes les actions » remet tout ;
 *  - code inconnu refuse par le serveur ; lecture seule.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const F = require('../outils/fiches-essai')('ZZE2EHISTF');
const src = fs.readFileSync(path.join(__dirname, '../../../main/java/dal/enumeration/TypeLog.java'), 'utf8');
const TYPES = [...src.slice(src.indexOf('{') + 1, src.indexOf(';', src.indexOf('MODIFICATION_FICHE_PRODUIT'))).matchAll(/\b([A-Z][A-Z0-9_]+)\s*\(/g)].map((m) => m[1]);
const T = (n) => { const i = TYPES.indexOf(n); if (i < 0) { throw new Error('type ' + n); } return i; };
const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const jj = (n) => { const d = new Date(Date.now() - n * 86400000); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); };
const W = '#historiqueFicheFenetre';

(async () => {
  let b; const dossier = fs.mkdtempSync(path.join(ENV_E2E.TMP || os.tmpdir(), 'historique-filtre-'));
  try {
    F.retirer();
    const f = F.creer('A', { rayon: 5 }), USER = F.q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
    const v = [], quand = [], l = (k, type, texte, min) => { quand.push(`WHEN 'ZZE2EHISTF-${k}' THEN NOW() - INTERVAL ${min} MINUTE`); v.push(`('ZZE2EHISTF-${k}', '${USER}', NOW() - INTERVAL ${min} MINUTE, NOW(), 'enable', 'dal.TFamille', ${T(type)}, '${f.id}', '${texte}')`); };
    const J = 1440;
    for (let i = 0; i < 505; i++) { l('M' + i, 'MODIFICATION_FICHE_PRODUIT', 'Modification de la fiche essai ' + i, 5 + i); }
    [10, 20, 30].forEach((d, i) => l('I' + i, 'IVENTAIRE', 'Inventaire essai ' + i, d * J));
    [15, 25].forEach((d, i) => l('P' + i, 'MODIFICATION_PRIX_VENTE_PRODUIT', 'Prix de vente essai ' + i, d * J));
    [12, 22].forEach((d, i) => l('L' + i, 'MODIFICATION_FICHE_PRODUIT', 'Modification en lot essai ' + i, d * J));
    l('D0', 'DESACTIVATION_DE_PRODUIT', 'Désactivation essai', 18 * J);
    F.q('INSERT INTO t_event_log (lg_EVENT_LOG_ID, lg_USER_ID, dt_CREATED, dt_UPDATED, str_STATUT, str_TABLE_CONCERN, typeLog, str_TYPE_LOG, str_DESCRIPTION) VALUES ' + v.join(',\n') + ';\n'
      /* un declencheur de la base impose NOW() a l'insertion : les dates sont posees ensuite */
      + "UPDATE t_event_log SET dt_CREATED = CASE lg_EVENT_LOG_ID " + quand.join(' ') + " END WHERE lg_EVENT_LOG_ID LIKE 'ZZE2EHISTF-%' AND str_TYPE_LOG = '" + f.id + "';");
    /* attendu, lu en base : descriptions, de la plus recente a la plus ancienne */
    const base = (cond) => { const r = F.q(`SELECT str_DESCRIPTION FROM t_event_log WHERE str_TYPE_LOG = '${f.id}' AND (${cond}) ORDER BY dt_CREATED DESC LIMIT 500`); return r ? r.split('\n') : []; };
    const INV = `typeLog = ${T('IVENTAIRE')}`, PRIX = `typeLog = ${T('MODIFICATION_PRIX_VENTE_PRODUIT')}`, MODIF = `typeLog = ${T('MODIFICATION_FICHE_PRODUIT')}`, LOT = "str_DESCRIPTION LIKE 'Modification en lot%'";

    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true })).newPage();
    const err = []; p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await V.ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager')[0] && Ext.ComponentQuery.query('famillemanager')[0].rendered, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await p.locator('input[placeholder="Recherche"]').filter({ visible: true }).first().click();
    await p.keyboard.press('Control+A'); await p.keyboard.type(f.cip); await p.keyboard.press('Enter');
    await p.waitForFunction((c) => { const s = Ext.ComponentQuery.query('famillemanager')[0].getStore(); return !s.isLoading() && s.getCount() === 1 && String(s.getAt(0).get('int_CIP')).trim() === c; }, f.cip, { timeout: 60000 });
    await p.waitForTimeout(600);
    const journal = F.q('SELECT COUNT(*) FROM t_event_log');
    await p.locator('.x-grid-row:visible').filter({ hasText: f.cip }).first().locator('.fa-action-historique').first().click();
    await p.waitForFunction((w) => { const x = Ext.ComponentQuery.query(w)[0]; return x && x.isVisible() && /ligne\(s\)/.test(x.down('#compteHistorique').el.dom.textContent); }, W, { timeout: 30000 });
    await p.waitForTimeout(800);
    const ecran = () => p.evaluate((w) => Ext.ComponentQuery.query(w)[0].down('#historiqueFiche').getStore().getRange().map((r) => [r.get('le'), r.get('action'), r.get('quoi')]), W);
    const quoi = (e) => e.map((x) => x[2]);
    let e = await ecran();
    ok('Sans filtre : les 500 lignes les plus récentes, comme avant ; les inventaires n\'y sont pas', e.length === 500 && memes(quoi(e), base('1 = 1')) && !e.some((x) => x[1] === 'Inventaire'), e.length + ' ; écart : ' + (() => { const a = quoi(e), c = base('1 = 1'), i = a.findIndex((x, k) => x !== c[k]); return i < 0 ? 'aucun' : i + ' ' + a[i] + ' / ' + c[i]; })());
    const menu = await p.evaluate((w) => { const x = Ext.ComponentQuery.query(w)[0].down('#btnActionsHistorique'); if (!x) { return null; } const r = x.el.dom.getBoundingClientRect(); return { texte: x.getText(), droite: r.right, bas: r.bottom }; }, W);
    ok('Bouton « Actions : toutes » visible à 1280×600', menu && menu.texte === 'Actions : toutes' && menu.droite <= 1280 && menu.bas <= 600, JSON.stringify(menu));
    if (!menu) { throw new Error('pas de filtre par action'); }
    const api = await p.evaluate(async () => (await (await fetch('../api/v1/fichearticle/historique-actions')).json()));
    const libelles = await p.evaluate((w) => Ext.ComponentQuery.query(w)[0].down('#btnActionsHistorique').menu.query('menucheckitem').map((i) => i.libelle), W);
    ok('Liste des actions = serveur, sans doublon, avec Inventaire et Modification en lot', memes(libelles, api.data.map((x) => x.libelle)) && new Set(libelles).size === libelles.length && libelles.includes('Inventaire') && libelles.includes('Modification en lot'), libelles.join(', '));
    /* choix par clics : ouvre le menu, remet tout, coche, attend la lecture, referme */
    const choisir = async (noms) => {
      await V.cliquer(p, W + ' #btnActionsHistorique'); await p.waitForTimeout(250);
      const dedans = await p.evaluate(() => { const m = Ext.ComponentQuery.query('#menuActionsHistorique')[0], r = m.el.dom.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; });
      if (!dedans) { ok('Le menu des actions tient dans l\'écran 1280×600', false); }
      const rep = p.waitForResponse((r) => /fichearticle\/historique\/[^/]+\?/.test(r.url()) && noms.length === (new URL(r.url()).searchParams.get('actions') || '').split(',').filter(Boolean).length, { timeout: 20000 });
      await p.locator('.x-menu:visible .x-menu-item').filter({ hasText: /^\s*Toutes les actions\s*$/ }).click();
      for (const n of noms) { await p.locator('.x-menu:visible .x-menu-item').filter({ hasText: new RegExp('^\\s*' + n.replace(/[/()]/g, '\\$&') + '\\s*$') }).click(); }
      await rep; await p.keyboard.press('Escape'); await p.waitForTimeout(500);
      return ecran();
    };
    e = await choisir(['Inventaire']);
    ok('Échap ferme le menu, pas la fenêtre', await p.evaluate((w) => { const x = Ext.ComponentQuery.query(w)[0]; return !!x && x.isVisible() && !x.down('#btnActionsHistorique').menu.isVisible(); }, W));
    ok('Inventaire seul : les 3 inventaires, cachés sans filtre par la limite de 500 (filtre avant la limite)', memes(quoi(e), base(INV)) && e.length === 3 && e.every((x) => x[1] === 'Inventaire'), JSON.stringify(e));
    ok('Le bouton dit l\'action choisie', await p.evaluate((w) => Ext.ComponentQuery.query(w)[0].down('#btnActionsHistorique').getText(), W) === 'Actions : Inventaire');
    e = await choisir(['Modification en lot']);
    ok('Modification en lot seule : 2 lignes, aucune modification simple', memes(quoi(e), base(LOT)) && e.length === 2 && e.every((x) => x[1] === 'Modification en lot'), JSON.stringify(e));
    e = await choisir(['Modification de la fiche']);
    ok('Modification de la fiche seule : 500 lignes, aucune en lot', e.length === 500 && memes(quoi(e), base(`${MODIF} AND NOT ${LOT}`)));
    e = await choisir(['Création']);
    ok('Création seule : la création tirée de la fiche', e.length === 1 && e[0][1] === 'Création', JSON.stringify(e));
    e = await choisir(['Retour fournisseur']);
    ok('Action sans trace : grille vide, pas de ligne de création ajoutée', e.length === 0 && await p.evaluate((w) => /Aucune trace/.test(Ext.ComponentQuery.query(w)[0].el.dom.textContent), W), JSON.stringify(e));
    e = await choisir(['Inventaire', 'Prix de vente']);
    ok('Inventaire et prix de vente ensemble : 5 lignes = base', e.length === 5 && memes(quoi(e), base(`${INV} OR ${PRIX}`)), JSON.stringify(e));

    /* rapprochement ecran = PDF = Excel = CSV */
    const pop = p.waitForEvent('popup', { timeout: 20000 }), t0 = Date.now();
    await V.cliquer(p, W + ' #btnImprimerHistorique');
    const fen = await pop, url = fen.url(); await fen.close().catch(() => {});
    const pdf = await p.evaluate(async (u) => { const r = await fetch(u), a = new Uint8Array(await r.arrayBuffer()); let s = ''; a.forEach((x) => { s += String.fromCharCode(x); }); return btoa(s); }, url);
    const duree = Date.now() - t0, fp = path.join(dossier, 'h.pdf'); fs.writeFileSync(fp, Buffer.from(pdf, 'base64'));
    const texte = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', fp, '-'], { encoding: 'utf8' });
    const lp = texte.split(/\r?\n/).filter((x) => /^\s*\d\d\/\d\d\/\d{4} \d\d:\d\d/.test(x)).map((x) => x.trim());
    ok('PDF = écran : mêmes lignes, même ordre, actions indiquées, en moins de 15 s', lp.length === e.length && e.every((x, i) => lp[i].startsWith(x[0]) && lp[i].includes(x[1]) && lp[i].includes(x[2])) && /actions : Inventaire, Prix de vente/.test(texte.replace(/\s+/g, ' ')) && duree < 15000, duree + ' ms ' + lp.join(' | '));
    const prendre = async (bouton, nom) => { const d = p.waitForEvent('download', { timeout: 30000 }); await V.cliquer(p, W + ' #' + bouton); const x = path.join(dossier, nom); await (await d).saveAs(x); return x; };
    const xl = JSON.parse(execFileSync('python', ['-I', '-X', 'utf8', '-c', ['import json,sys,openpyxl', 'rows=list(openpyxl.load_workbook(sys.argv[1]).active.iter_rows(values_only=True))', 'i=[k for k,r in enumerate(rows) if r and r[0]=="Date"][0]',
      'print(json.dumps({"l":[[r[0].strftime("%d/%m/%Y %H:%M") if hasattr(r[0],"strftime") else str(r[0]),str(r[1]),str(r[3])] for r in rows[i+1:] if r and r[0]],"h":[str(r[0]) for r in rows[:i] if r and r[0]]},ensure_ascii=False))'].join('\n'), await prendre('btnExcelHistorique', 'h.xlsx')], { encoding: 'utf8' }));
    ok('Excel = écran, ligne par ligne, actions indiquées', memes(xl.l, e) && xl.h.some((x) => /actions : Inventaire, Prix de vente/.test(x)), JSON.stringify(xl));
    const csv = fs.readFileSync(await prendre('btnCsvHistorique', 'h.csv'), 'utf8').replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);
    const cel = csv.map((x) => x.split(';').map((c) => c.replace(/^"|"$/g, '')));
    ok('CSV = écran, ligne par ligne, actions indiquées', memes(cel.slice(cel.findIndex((x) => x[0] === 'Date') + 1).map((x) => [x[0], x[1], x[3]]), e) && csv.slice(0, 2).some((x) => /actions : Inventaire, Prix de vente/.test(x)), JSON.stringify(csv));

    /* filtre et periode ensemble */
    await V.saisirPeriode(p, W + ' #dtEnd', jj(27), jj(12));
    const rep = p.waitForResponse((r) => /fichearticle\/historique\/[^/]+\?/.test(r.url())); await V.cliquer(p, W + ' #btnRechercher'); await rep; await p.waitForTimeout(500);
    e = await ecran();
    const SURP = 'dt_CREATED >= CURDATE() - INTERVAL 27 DAY AND dt_CREATED < CURDATE() - INTERVAL 11 DAY';
    ok('Avec une période (J-27 à J-12) : 1 inventaire et 2 prix de vente', e.length === 3 && memes(quoi(e), base(`(${INV} OR ${PRIX}) AND ${SURP}`)), JSON.stringify(e));
    e = await choisir([]);
    ok('« Toutes les actions » : tout revient sur la période', memes(quoi(e), base(SURP)) && e.length >= 5, e.length);
    const inconnu = await p.evaluate(async (id) => (await (await fetch('../api/v1/fichearticle/historique/' + id + '?actions=IVENTAIRE,XYZ')).json()), f.id);
    ok('Code d\'action inconnu : refusé, aucune ligne', inconnu.success === false && inconnu.data.length === 0, JSON.stringify(inconnu));
    ok('Lecture seule : rien écrit au journal', F.q('SELECT COUNT(*) FROM t_event_log') === journal);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) { ok('Parcours sans exception', false, x.message); } finally {
    if (b) { await b.close(); }
    F.retirer(); fs.rmSync(dossier, { recursive: true, force: true });
    ok('Nettoyage : fiche et journal d\'essai retirés', F.restes() === '0', F.restes());
    const n = res.filter((r) => r.c).length; console.log(n + '/' + res.length + ' OK'); process.exit(n === res.length ? 0 : 1);
  }
})();
