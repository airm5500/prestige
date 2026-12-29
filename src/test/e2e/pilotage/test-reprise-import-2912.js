/*
 * Décision du 29/12 : import des mois repris (CSV, Excel, PDF) dans « Reprise de l'historique ».
 * Rapprochement fichier = aperçu = base = liste = balance ; rien d'écrit avant la confirmation ; refus motivés ; bilan.
 * Le PDF est produit par Chromium et l'Excel par openpyxl : deux générateurs étrangers à Prestige.
 *   BASE=http://localhost:12080/prestige DB_TEST=moaye node pilotage/test-reprise-import-2912.js
 */
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const A = require('../audits/commun');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;

const ECRAN = 'reprisehistorique';
const BASC = q("SELECT DATE_FORMAT(MIN(dt_UPDATED), '%Y-%m') FROM t_preenregistrement WHERE str_STATUT = 'is_Closed'");
const AV = Number((BASC || '2000-01').slice(0, 4)) - 1;
const LIB = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const CLES = ['caTtc', 'achatsTtc', 'caHt', 'nbVentes', 'comptant', 'credit', 'marge', 'tva'];
const TITRES = ['CA TTC', 'Achats TTC', 'CA HT', 'Nombre de ventes', 'Comptant', 'Crédit', 'Marge', 'TVA'];
const m = (n) => `${AV}-0${n}`;
const MOIS = [m(1), m(2), m(3), m(4)];
const gr = (v) => (v === null ? '' : String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' '));
const libelle = (x) => `${LIB[Number(x.slice(5)) - 1]} ${x.slice(0, 4)}`;
const parametre = (k) => q(`SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${k}'`);
const fichiers = [];
const chemin = (nom) => { const f = path.join(ENV_E2E.TMP, 'zze2e-' + nom); fichiers.push(f); return f; };
const base = (x) => { const t = q(`SELECT CONCAT_WS('|', ca_ttc, achats_ttc, IFNULL(ca_ht, ''), IFNULL(nb_ventes, ''), IFNULL(comptant_ttc, ''), IFNULL(credit_ttc, ''), IFNULL(marge, ''), IFNULL(tva, ''), source) FROM t_historique_externe WHERE mois = '${x}'`); return t; };
const attendu = (v, source) => v.map((x) => (x === null ? '' : x)).join('|') + '|' + source;
const total = (l, k) => l.reduce((s, x) => s + (x[1][k] || 0), 0);

function csv(nom, lignes, n, suite) {
  const f = chemin(nom);
  fs.writeFileSync(f, '\uFEFFMois;' + TITRES.slice(0, n).join(';') + '\r\n' + lignes.map(([x, v]) => [`${x.slice(5)}/${x.slice(0, 4)}`, ...v.slice(0, n).map(gr)].join(';')).join('\r\n') + '\r\n' + (suite || ''));
  return f;
}
/* colonnes dans un autre ordre, vraies dates et vrais nombres, une ligne de titre au-dessus */
function excel(nom, lignes) {
  const f = chemin(nom);
  execFileSync('python', ['-c', `
import sys, json, datetime, openpyxl
w = openpyxl.Workbook(); s = w.active
s.append(['Statistiques mensuelles']); s.append([])
s.append(['Période', 'Achats TTC', 'CA TTC', 'Nb ventes', 'CA HT', 'Taux de marge'])
for x, v in json.loads(sys.argv[2]):
    s.append([datetime.date(int(x[:4]), int(x[5:]), 1), v[1], v[0], v[3], v[2], 0.31])
    s.cell(s.max_row, 1).number_format = 'mmm-yy'
w.save(sys.argv[1])`, f, JSON.stringify(lignes)]);
  return f;
}
async function pdf(p, nom, lignes, faux, html) {
  const f = chemin(nom), pg = await p.context().newPage();
  const td = (v) => `<td style="text-align:right">${v}</td>`;
  await pg.setContent(html || `<meta charset="utf-8"><h3>Pharmacie d'essai - statistiques</h3><p>Édité le 05/01/2026</p>
    <table style="width:100%;font:11px Arial;border-collapse:collapse" border="1"><tr><th>Mois</th>${TITRES.map((t) => `<th>${t}</th>`).join('')}</tr>
    ${lignes.map(([x, v]) => `<tr><td>${libelle(x)}</td>${v.map((y) => td(gr(y))).join('')}</tr>`).join('')}
    <tr><td>Total</td>${CLES.map((c, k) => td(gr(total(lignes, k) + (faux && k === 0 ? 1000 : 0)))).join('')}</tr></table>`);
  await pg.pdf({ path: f, landscape: true, format: 'A4' });
  await pg.close();
  return f;
}

async function ouvrirParComposant(p, xtype) {
  const m = await p.evaluate((x) => { let t = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!t && n.get('id') === x) { t = [n.parentNode.get('text'), n.get('text')]; } }); return t; }, xtype);
  if (!m) { throw new Error('Menu absent pour ' + xtype); }
  await vues.ouvrirMenu(p, m[0], m[1]);
}

async function ouvrir(p) {
  await ouvrirParComposant(p, ECRAN);
  await p.waitForFunction((e) => { const c = Ext.ComponentQuery.query(e)[0]; return c && c.isVisible(true) && c.down('#fichierImport') && c.saisie; }, ECRAN, { timeout: 30000 });
  await p.waitForTimeout(500);
}
/* vrai bouton de choix de fichier ; rend la reponse du serveur et ce que montre l'ecran */
async function choisirFichier(p, f) {
  const c = await p.evaluate((e) => { const r = Ext.ComponentQuery.query(e + ' #fichierImport')[0].button.getEl().dom.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ECRAN);
  const sous = await p.evaluate((x) => { const e = document.elementFromPoint(x.x, x.y); return e ? e.tagName + '#' + e.id + '.' + e.className : 'rien'; }, c);
  const [choix] = await Promise.all([p.waitForEvent('filechooser', { timeout: 10000 }).catch(async (x) => { const recu = await p.evaluate(() => window.zzClic); throw new Error('clic sans effet sur ' + sous + ' ' + JSON.stringify(c) + ' clic reçu ' + JSON.stringify(recu) + ' ' + x.message); }), p.mouse.click(c.x, c.y)]);
  const rep = p.waitForResponse((r) => r.url().includes('/import/lecture'), { timeout: 30000 });
  await choix.setFiles(f);
  const json = await (await rep).json();
  await p.waitForTimeout(700);
  return Object.assign({ json }, await ecran(p));
}
const ecran = (p) => p.evaluate((e) => {
  const c = Ext.ComponentQuery.query(e)[0], g = c.down('#grilleImport'), b = c.down('#btnImporter');
  const vu = c.down('#apercu').isVisible(true), dom = (x) => (x.getEl() ? x.getEl().dom.textContent.trim() : '');
  const cadre = vu ? b.getEl().dom.getBoundingClientRect() : null;
  return { vu, message: dom(c.down('#message')), resume: vu ? dom(c.down('#resumeImport')) : '',
    lignes: vu ? g.getStore().getRange().map((r) => Object.assign({}, r.data)) : [],
    textes: vu ? [...g.getView().getEl().dom.querySelectorAll('tr.x-grid-row')].map((t) => [...t.querySelectorAll('td')].filter((x) => x.offsetWidth).map((x) => x.textContent.trim())) : [],
    bouton: b.getText(), actif: !b.isDisabled(), dansEcran: !!cadre && cadre.bottom <= window.innerHeight && cadre.top >= 0 && cadre.height > 0,
    liste: c.down('#grille').getStore().getRange().map((r) => Object.assign({}, r.data)) };
}, ECRAN);
async function importer(p) {
  await vues.cliquer(p, ECRAN + ' #btnImporter');
  await p.waitForTimeout(600);
  const arme = (await ecran(p)).bouton;
  const lignesAvant = q('SELECT COUNT(*) FROM t_historique_externe');
  const rep = p.waitForResponse((r) => /\/reprise-historique\/import$/.test(r.url()), { timeout: 20000 });
  await vues.cliquer(p, ECRAN + ' #btnImporter');
  const json = await (await rep).json();
  await p.waitForTimeout(1000);
  return Object.assign({ arme, json, lignesAvant }, await ecran(p));
}
const memes = (l, v, n) => CLES.slice(0, n).every((k, i) => l[k] === v[i]);
/* l'ecran lui-meme (texte des cases) porte les montants du fichier */
const affiche = (textes, x, v, n) => { const t = textes.find((r) => r.includes(libelle(x))); const nb = t ? t.map((c) => c.split('avant')[0].replace(/[^\d-]/g, '')) : [];
  return !!t && v.slice(0, n).every((y) => y === null || nb.includes(String(y))); };

(async () => {
  let sess;
  const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_REPRISE_HISTORIQUE');
  const saisieAvant = parametre('KEY_REPRISE_SAISIE');
  const libres = q(`SELECT COUNT(*) FROM t_historique_externe WHERE mois IN (${MOIS.map((x) => `'${x}'`).join(',')})`) === '0';
  const empreinte = () => q("SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(CRC32(CONCAT_WS('|', mois, ca_ttc, achats_ttc, ca_ht, nb_ventes, comptant_ttc, credit_ttc, marge, tva, source, modifie_le))), 0)) FROM t_historique_externe");
  const avant = empreinte(), traces = () => q('SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement), \'|\', (SELECT COUNT(*) FROM hmvtproduit))'), tracesAvant = traces();
  try {
    ok('Précondition : premier mois de ventes connu, mois du test libres', !!BASC && libres, `${BASC} ${MOIS}`);
    if (!BASC || !libres) { throw new Error('PRECONDITION'); }
    droit.accorder();
    exec("UPDATE t_parameters SET str_VALUE = 'SIMPLE' WHERE str_KEY = 'KEY_REPRISE_SAISIE'");
    sess = await A.connecter();
    const { p, api } = sess, dialogues = [];
    /* ecoute permanente : posee au moment du clic, elle arrive parfois apres lui et le choix du fichier est perdu */
    p.on('filechooser', () => {});
    await p.evaluate(() => document.addEventListener('click', (e) => { window.zzClic = { sur: e.target.id, bloque: null }; setTimeout(() => { window.zzClic.bloque = e.defaultPrevented; }, 0); }, true));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await p.setViewportSize({ width: 1280, height: 600 });
    await ouvrir(p);

    /* 1. CSV, saisie simple */
    const C = [[m(1), [4812345, 3100007, 4100000, 1234]], [m(2), [6000015, 0, null, null]]];
    const f1 = csv('reprise.csv', C.concat([['2099-01', [5, 5, null, null]]]), 4, 'Commentaire libre;;;;\r\n');
    let e = await choisirFichier(p, f1);
    ok('1. CSV : aperçu = fichier (réponse et cases affichées), deux nouveaux cochés, mois futur refusé et non coché', e.vu && C.every(([x, v], i) => memes(e.json.lignes[i], v, 4) && affiche(e.textes, x, v, 4) && e.lignes[i].coche)
      && e.lignes[2].etat === 'ERREUR' && e.textes[2].some((t) => /^Refusé.*futur/.test(t)) && !e.lignes[2].coche && e.bouton === 'Importer 2 mois', JSON.stringify([e.message, e.textes]));
    ok('1. CSV : la ligne non lue est montrée ; bouton visible à 1280×600', /Commentaire libre/.test(e.resume) && e.dansEcran, e.resume);
    ok('1. CSV : rien d\'écrit par la lecture', empreinte() === avant);
    await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); await p.waitForTimeout(500);
    ok('1. Annuler : retour à la saisie, rien d\'écrit', !(await ecran(p)).vu && empreinte() === avant);
    await choisirFichier(p, f1);
    e = await importer(p);
    ok('1. Import : « Confirmer ? » dans le bouton, rien d\'écrit avant le second clic', /Confirmer/.test(e.arme) && e.lignesAvant === avant.split('|')[0], e.arme);
    ok('1. Import CSV : base = fichier, origine IMPORT ; mois refusé absent', C.every(([x, v]) => base(x) === attendu(v.concat([null, null, null, null]), 'IMPORT')) && base('2099-01') === '', C.map(([x]) => base(x)).join(' ; '));
    ok('1. Import CSV : liste de l\'écran = base, message', !e.vu && C.every(([x, v]) => { const l = e.liste.find((y) => y.mois === x); return l && memes(l, v, 4) && l.source === 'IMPORT'; }) && /2 mois import/.test(e.message), e.message);
    const bal = await api('GET', `../api/v1/balance/balancesalecash?dtStart=${AV}-01-01&dtEnd=${AV}-02-28`);
    ok('1. Balance de la période : part reprise = somme du fichier', bal.reprise.caTtc === total(C, 0) && bal.reprise.achatsTtc === total(C, 1), JSON.stringify(bal.reprise));

    /* 2. Excel : un mois change, un mois identique, un mois nouveau */
    const X = [[m(1), [4900000, 3100007, null, 1300]], C[1], [m(3), [7000001, 5000001, 6500000, 1500]]];
    e = await choisirFichier(p, excel('reprise.xlsx', X));
    ok('2. Excel : aperçu = fichier ; remplacé (non coché), identique, nouveau (coché)', X.every(([x, v], i) => memes(e.json.lignes[i], v, 4) && affiche(e.textes, x, v, 4)) && e.lignes.map((l) => l.etat + l.coche).join() === 'REMPLACEfalse,IDENTIQUEfalse,NOUVEAUtrue', JSON.stringify(e.textes));
    ok('2. Excel : l\'ancien montant est montré sous le nouveau', e.textes[0].some((t) => /avant/.test(t) && t.replace(/\D/g, '').endsWith('4812345')), JSON.stringify(e.textes[0]));
    e = await importer(p);
    ok('2. Sans cocher : le mois déjà repris n\'est pas touché, le nouveau est écrit', base(m(1)) === attendu(C[0][1].concat([null, null, null, null]), 'IMPORT') && base(m(3)) === attendu(X[2][1].concat([null, null, null, null]), 'IMPORT'));
    await choisirFichier(p, excel('reprise.xlsx', X));
    await vues.cliquer(p, ECRAN + ' #btnToutCocher'); await p.waitForTimeout(300);
    e = await importer(p);
    ok('2. « Tout cocher » : le mois est remplacé, base = fichier, auteur de la modification noté', e.json.nombre === 1 && base(m(1)) === attendu(X[0][1].concat([null, null, null, null]), 'IMPORT') && q(`SELECT IFNULL(modifie_par, '') <> '' FROM t_historique_externe WHERE mois = '${m(1)}'`) === '1', base(m(1)));

    /* 3. PDF, saisie detaillee */
    exec("UPDATE t_parameters SET str_VALUE = 'DETAILLEE' WHERE str_KEY = 'KEY_REPRISE_SAISIE'");
    await p.evaluate((c) => Ext.ComponentQuery.query(c)[0].recharger(), ECRAN); await p.waitForTimeout(1200);
    const D = [[m(3), [7000001, 5000001, 6500000, 1500, 4000000, 3000001, -120000, 350000]], [m(4), [8123456, 6100000, null, 1700, null, null, 2000000, null]]];
    e = await choisirFichier(p, await pdf(p, 'reprise-faux.pdf', D, true));
    ok('3. PDF dont le total ne correspond pas : alerte affichée, rien de coché', e.vu && /n'est pas la somme/.test(e.resume) && e.lignes.every((l) => !l.coche) && !e.actif, e.resume || e.message);
    await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); await p.waitForTimeout(400);
    e = await choisirFichier(p, await pdf(p, 'reprise.pdf', D));
    ok('3. PDF : aperçu = document, huit colonnes, cases vides comprises ; invitation à comparer', D.every(([x, v], i) => e.json.lignes[i] && memes(e.json.lignes[i], v, 8) && affiche(e.textes, x, v, 8)) && /comparez/.test(e.resume), JSON.stringify([e.message, e.json]));
    ok('3. PDF : boutons visibles à 1280×600 en saisie détaillée', e.dansEcran);
    ok('3. PDF : marge négative écrite « -120.000 » ; toutes les colonnes tiennent à 1280 px', e.textes[0].some((t) => /^-120\D000/.test(t)) && await p.evaluate((c) => { const v = Ext.ComponentQuery.query(c + ' #grilleImport')[0].getView().getEl().dom; return v.scrollWidth <= v.clientWidth + 1; }, ECRAN), JSON.stringify(e.textes[0]));
    if (process.env.E2E_CAPTURE) { await p.screenshot({ path: process.env.E2E_CAPTURE }); }
    await vues.cliquer(p, ECRAN + ' #btnToutCocher'); await p.waitForTimeout(300);
    e = await importer(p);
    ok('3. Import PDF : base = document, détail compris', D.every(([x, v]) => base(x) === attendu(v, 'IMPORT')), D.map(([x]) => base(x)).join(' ; '));

    /* 4. fichiers refuses : message dans la page, pas d'apercu */
    const img = await pdf(p, 'image.pdf', null, false, '<svg width="300" height="300"><rect width="200" height="200" fill="navy"/></svg>');
    const abime = chemin('abime.xlsx'); fs.writeFileSync(abime, Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(200, 7)]));
    const sansAchats = chemin('sans-achats.csv'); fs.writeFileSync(sansAchats, `Mois;CA TTC;Achats HT\r\n01/${AV};10;5\r\n`);
    const e0 = empreinte();
    for (const [nom, f, motif] of [['PDF scanné', img, /scann/], ['Excel abîmé', abime, /abîmé/], ['colonne Achats TTC absente', sansAchats, /Achats TTC.*introuvable/]]) {
      e = await choisirFichier(p, f);
      ok(`4. ${nom} : refus expliqué dans la page, sans aperçu`, !e.vu && motif.test(e.message) && empreinte() === e0, e.message);
    }

    /* 5. le serveur recontrole tout : un mois repris entre la lecture et la confirmation arrete tout l'import */
    const T = [[m(1), [1, 1]], [m(2), [2, 2]]];
    exec(`DELETE FROM t_historique_externe WHERE mois IN ('${m(1)}', '${m(2)}')`);
    await choisirFichier(p, csv('course.csv', T, 2));
    exec(`INSERT INTO t_historique_externe (mois, ca_ttc, achats_ttc, source, cree_le) VALUES ('${m(2)}', 77, 7, 'SAISIE', NOW())`);
    e = await importer(p);
    ok('5. Mois repris entre-temps : tout l\'import est refusé, rien d\'écrit, le mois de l\'autre reste', e.json.success === false && /entre-temps/.test(e.message) && base(m(1)) === '' && /^77\|7\|/.test(base(m(2))), e.message);
    await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); await p.waitForTimeout(400);
    /* 5b. retours Codex : ecriture simultanee, bouton reste arme, reglage change entre la lecture et l'import */
    exec(`DELETE FROM t_historique_externe WHERE mois = '${m(2)}'`);
    const autre = new Promise((fin) => require('child_process').execFile('mariadb', [`--defaults-extra-file=${path.join(process.env.USERPROFILE, '.prestige-e2e.cnf')}`, process.env.DB_TEST, '-e',
      `BEGIN; INSERT INTO t_historique_externe (mois, ca_ttc, achats_ttc, source, cree_le) VALUES ('${m(2)}', 77, 7, 'SAISIE', NOW()); SELECT SLEEP(4); COMMIT;`], (x) => fin(x)));
    await p.waitForTimeout(1500);
    let r = await api('POST', '../api/v1/reprise-historique/import', { saisie: 'DETAILLEE', lignes: [{ mois: m(2), caTtc: 5, achatsTtc: 5 }] });
    const errAutre = await autre;
    ok('5b. Deux enregistrements au même instant : le second est refusé, le premier reste', !errAutre && r.success === false && /^77\|7\|/.test(base(m(2))), `${errAutre || ''} ${r.message} ${base(m(2))}`);
    await choisirFichier(p, csv('a.csv', [[m(1), [1, 1]]], 2));
    await vues.cliquer(p, ECRAN + ' #btnImporter'); await p.waitForTimeout(500);
    await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); await p.waitForTimeout(300);
    await choisirFichier(p, csv('b.csv', [[m(1), [9, 9]]], 2));
    await vues.cliquer(p, ECRAN + ' #btnImporter'); await p.waitForTimeout(1500);
    ok('5b. Bouton armé puis annulé : le fichier suivant demande sa propre confirmation', base(m(1)) === '' && (await ecran(p)).vu, base(m(1)));
    if ((await ecran(p)).vu) { await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); }
    exec(`DELETE FROM t_historique_externe WHERE mois = '${m(1)}'`);
    r = await api('POST', '../api/v1/reprise-historique/import', { saisie: 'SIMPLE', lignes: [{ mois: m(1), caTtc: 5, achatsTtc: 5 }] });
    ok('5b. Réglage de saisie changé depuis la lecture : import refusé', r.success === false && /réglage/.test(r.message) && base(m(1)) === '', r.message);
    exec(`DELETE FROM t_historique_externe WHERE mois = '${m(1)}'`);
    r = await api('POST', '../api/v1/reprise-historique/import', { saisie: 'DETAILLEE', lignes: [{ mois: m(1), caTtc: 5, achatsTtc: 5 }, { mois: '2099-01', caTtc: 5, achatsTtc: 5 }] });
    ok('5. API : une ligne invalide refuse tout', r.success === false && base(m(1)) === '', r.message);
    r = await p.evaluate(async (corps) => (await fetch('../api/v1/reprise-historique/import', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: corps })).text(), JSON.stringify({ lignes: [{ mois: m(1), caTtc: 5, achatsTtc: 5 }] }));
    ok('5. Sans session : refusé, rien d\'écrit', !/"success":true/.test(r) && base(m(1)) === '', r.slice(0, 120));

    /* 5c. relecture du 29/12 : apercu perime, reponse perdue, alertes nombreuses, unite */
    exec(`DELETE FROM t_historique_externe WHERE mois = '${m(1)}'`);
    exec(`INSERT INTO t_historique_externe (mois, ca_ttc, achats_ttc, source, cree_le) VALUES ('${m(1)}', 1000, 500, 'SAISIE', NOW())`);
    const R1 = csv('perime.csv', [[m(1), [1100, 500]]], 2);
    await choisirFichier(p, R1);
    await vues.cliquer(p, ECRAN + ' #btnToutCocher'); await p.waitForTimeout(300);
    exec(`UPDATE t_historique_externe SET ca_ttc = 1200 WHERE mois = '${m(1)}'`);
    e = await importer(p);
    ok('5c. Mois corrigé par un collègue après l\'aperçu : import refusé, sa valeur reste', e.json.success === false && /entre-temps/.test(e.message) && /^1200\|500\|/.test(base(m(1))), `${e.message} ${base(m(1))}`);
    await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); await p.waitForTimeout(400);
    await choisirFichier(p, R1);
    await vues.cliquer(p, ECRAN + ' #btnToutCocher'); await p.waitForTimeout(300);
    e = await importer(p);
    ok('5c. Fichier relu : le remplacement passe', e.json.success === true && /^1100\|500\|/.test(base(m(1))), e.message);
    /* le serveur enregistre, la reponse n'arrive pas */
    await choisirFichier(p, csv('perdue.csv', [[m(1), [1300, 500]]], 2));
    await vues.cliquer(p, ECRAN + ' #btnToutCocher'); await p.waitForTimeout(300);
    const fini = new Promise((fin) => p.route(/\/reprise-historique\/import$/, async (route) => { await route.fetch(); await route.abort(); fin(); }));
    await vues.cliquer(p, ECRAN + ' #btnImporter'); await p.waitForTimeout(600);
    await vues.cliquer(p, ECRAN + ' #btnImporter'); await fini; await p.waitForTimeout(800);
    await p.unroute(/\/reprise-historique\/import$/);
    await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); await p.waitForTimeout(1500);
    e = await ecran(p);
    ok('5c. Réponse perdue : « Annuler » ne dit pas que rien n\'est enregistré, la liste est relue', /^1300\|/.test(base(m(1))) && !e.vu && !/rien n'a été/.test(e.message) && /vérifiez la liste/.test(e.message) && e.liste.some((l) => l.mois === m(1) && l.caTtc === 1300), e.message);
    /* reponse perdue, puis seconde tentative refusee : l'incertitude reste */
    exec(`DELETE FROM t_historique_externe WHERE mois = '${m(1)}'`);
    await choisirFichier(p, csv('perdue2.csv', [[m(1), [1400, 500]]], 2));
    const fini2 = new Promise((fin) => p.route(/\/reprise-historique\/import$/, async (route) => { await route.fetch(); await route.abort(); fin(); }));
    await vues.cliquer(p, ECRAN + ' #btnImporter'); await p.waitForTimeout(600);
    await vues.cliquer(p, ECRAN + ' #btnImporter'); await fini2; await p.waitForTimeout(800);
    await p.unroute(/\/reprise-historique\/import$/);
    e = await importer(p);
    const refuse2 = e.json.success === false;
    await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); await p.waitForTimeout(1500);
    e = await ecran(p);
    ok('5c. Réponse perdue puis nouvelle tentative refusée : « Annuler » relit la liste sans dire que rien n\'est enregistré', refuse2 && /vérifiez la liste/.test(e.message) && e.liste.some((l) => l.mois === m(1) && l.caTtc === 1400), e.message);
    /* un collegue modifie un autre mois au meme instant : l'import n'attend pas */
    exec(`DELETE FROM t_historique_externe WHERE mois = '${m(2)}'`);
    const lent = new Promise((fin) => require('child_process').execFile('mariadb', [`--defaults-extra-file=${path.join(process.env.USERPROFILE, '.prestige-e2e.cnf')}`, process.env.DB_TEST, '-e',
      `BEGIN; UPDATE t_historique_externe SET achats_ttc = 501 WHERE mois = '${m(1)}'; SELECT SLEEP(6); COMMIT;`], (x) => fin(x)));
    await p.waitForTimeout(1500);
    const t0 = Date.now();
    r = await api('POST', '../api/v1/reprise-historique/import', { saisie: 'DETAILLEE', lignes: [{ mois: m(2), caTtc: 5, achatsTtc: 5 }] });
    const duree = Date.now() - t0;
    ok('5c. Un autre mois modifié au même instant : l\'import passe sans attendre', r.success === true && duree < 3000 && /^5\|5\|/.test(base(m(2))), `${duree} ms ${r.message}`);
    await lent;
    const deux = [[m(1), [10, 5, 9, 1, 4, 6, 2, 1]], [m(2), [10, 5, 9, 1, 4, 6, 2, 1]]];
    e = await choisirFichier(p, csv('alertes.csv', deux, 8, [AV, AV, AV].map((a) => `Total ${a};90;91;92;93;94;95;96;97\r\n`).join('')));
    ok('5c. Beaucoup d\'alertes : les boutons restent à l\'écran à 1280×600, la grille garde sa place', e.vu && e.json.alertes.length >= 16 && e.dansEcran && await p.evaluate((c) => { const g = Ext.ComponentQuery.query(c + ' #grilleImport')[0].getEl().dom.getBoundingClientRect(); return g.top + 100 <= window.innerHeight; }, ECRAN), `${e.json.alertes && e.json.alertes.length} alertes`);
    if (process.env.E2E_CAPTURE) { await p.screenshot({ path: process.env.E2E_CAPTURE.replace('.png', '-alertes.png') }); }
    await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); await p.waitForTimeout(400);
    const mil = chemin('milliers.csv'); fs.writeFileSync(mil, `Mois;CA TTC (milliers de FCFA);Achats TTC (milliers de FCFA)\r\n01/${AV};12500;8700\r\n`);
    e = await choisirFichier(p, mil);
    ok('5c. Montants en milliers : refus expliqué', !e.vu && /milliers/.test(e.message), e.message);
    if (e.vu) { await vues.cliquer(p, ECRAN + ' #btnAnnulerImport'); await p.waitForTimeout(400); }

    /* 6. modele */
    const [tele] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), vues.cliquer(p, ECRAN + ' #btnModele')]);
    const mod = chemin('modele.csv'); await tele.saveAs(mod);
    const texte = fs.readFileSync(mod, 'utf8');
    ok('6. Modèle : téléchargé, titres de la saisie détaillée, douze mois jusqu\'au basculement', tele.suggestedFilename() === 'modele-reprise-historique.csv' && /^\uFEFFMois;CA TTC;Achats TTC;CA HT;Nombre de ventes;Comptant TTC;Crédit TTC;Marge;TVA\r\n/.test(texte) && texte.trim().split('\r\n').length === 13 && texte.includes(`${BASC.slice(5)}/${BASC.slice(0, 4)};`), texte.slice(0, 90));
    ok('6. L\'écran est resté ouvert', await p.evaluate((c) => Ext.ComponentQuery.query(c)[0].isVisible(true), ECRAN));
    ok('6. Aucune fenêtre surgissante, aucune erreur JavaScript', !dialogues.length && !sess.erreurs.length && !(await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length)), dialogues.concat(sess.erreurs).join(' | '));
  } catch (x) {
    if (x.message !== 'PRECONDITION') { ok('Exécution sans exception', false, x.stack); if (sess && process.env.E2E_CAPTURE) { await sess.p.screenshot({ path: process.env.E2E_CAPTURE }).catch(() => {}); } }
  } finally {
    const etape = (f) => { try { f(); } catch (x) { ok('Nettoyage sans erreur', false, x.message); } };
    if (libres) { etape(() => exec(`DELETE FROM t_historique_externe WHERE mois IN (${MOIS.map((x) => `'${x}'`).join(',')})`)); }
    etape(() => exec(`UPDATE t_parameters SET str_VALUE = '${saisieAvant}' WHERE str_KEY = 'KEY_REPRISE_SAISIE'`));
    etape(() => droit.reprendre());
    fichiers.forEach((f) => { try { fs.unlinkSync(f); } catch (x) { /* deja absent */ } });
    if (sess) { await sess.b.close().catch(() => {}); }
    ok('7. Bilan : table, réglage, droit d\'essai, ventes et mouvements comme avant', empreinte() === avant && parametre('KEY_REPRISE_SAISIE') === saisieAvant && traces() === tracesAvant
      && q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE 'E2E-ACCORD%'") === '0', `${avant} / ${empreinte()}`);
    process.exitCode = A.bilan() ? 1 : 0;
  }
})();
