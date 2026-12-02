/* FICHE ARTICLE : BOUTON « HISTORIQUE » PAR LIGNE (demande du 02/12).
 * « je prefere l'ajouter comme un nouveau bouton sur chaque ligne de produit (avec une periode, impression et
 * exportation excel/csv) pas en modification » ; « au clic on doit avoir une fenetre modale » ; l'onglet de la
 * modification est retire (« on retire »).
 *
 * Jeu d'essai (prefixe E2EHIS, retire a la fin) : fiche H copiee d'une vraie fiche, creee il y a 90 jours ; au journal :
 *  J1 modification de la fiche (2 champs, compte e2e) il y a 60 jours ;
 *  J2 modification du prix de vente (autre utilisateur) il y a 20 jours ;
 *  J3 desactivation (compte e2e) il y a 10 jours ;
 *  J4 activation (utilisateur inconnu) il y a 5 jours ;
 *  J5 authentification (type hors produit) il y a 15 jours : jamais affichee.
 * Parcours (1280×600, clics) : Fiche Article, recherche du CIP, icone « Historique de la fiche » de la ligne.
 * Controles :
 *  - l'icone est sur la ligne, visible sans defilement horizontal, hors du menu « … » ; ancien code : absente ;
 *  - fenetre modale (masque), titre = CIP et libelle ;
 *  - par defaut (tout l'historique) : 5 lignes (J1..J4 + creation) ; rapprochement ecran = API = base, ligne par ligne
 *    (date, action, auteur, champs, fiche) ;
 *  - periode « J-25 → J-8 » saisie dans le selecteur unique : J2 et J3 seulement ; un jour (J-60) : J1 seul ;
 *  - Imprimer : PDF (pdftotext) = ecran (lignes, ordre, dates, actions, auteurs) et nombre de lignes, en moins de 15 s ;
 *  - Excel et CSV : telecharges par les boutons ; relus, cellule par cellule = ecran ;
 *  - la fenetre de modification n'a plus d'onglet « Historique » ;
 *  - bilan : aucune ecriture en base pendant le parcours ; aucune erreur JavaScript ; jeu d'essai retire.
 * Lancement seul : node src/test/e2e/stock/test-historique-fiche-0212.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, saisirPeriode } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').replace(/\n$/, '');
const sql = (v) => "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const PLAFOND_MS = 15000;

/* ordinaux du journal, lus dans l'enumeration (ordre de declaration) */
const TYPES = (() => {
  const src = fs.readFileSync(path.join(__dirname, '../../../main/java/dal/enumeration/TypeLog.java'), 'utf8');
  const corps = src.slice(src.indexOf('{') + 1, src.indexOf(';', src.indexOf('MODIFICATION_FICHE_PRODUIT')));
  return [...corps.matchAll(/\b([A-Z][A-Z0-9_]+)\s*\(/g)].map((m) => m[1]);
})();
const T = (n) => { const i = TYPES.indexOf(n); if (i < 0) { throw new Error('type ' + n); } return i; };

const M = 'E2EHIS';
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const AUTRE = q(`SELECT lg_USER_ID FROM t_user WHERE lg_USER_ID <> '${USER}' AND str_STATUT = 'enable' AND TRIM(CONCAT(IFNULL(str_FIRST_NAME,''),' ',IFNULL(str_LAST_NAME,''))) <> '' ORDER BY lg_USER_ID LIMIT 1`);
const nomDe = (u) => q(`SELECT TRIM(CONCAT(IFNULL(str_FIRST_NAME, ''), ' ', IFNULL(str_LAST_NAME, ''))) FROM t_user WHERE lg_USER_ID = '${u}'`);
const NOM_E2E = nomDe(USER), NOM_AUTRE = nomDe(AUTRE);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND IFNULL(f.bool_DECONDITIONNE_EXIST, 0) = 0
  AND (f.lg_FAMILLE_PARENT_ID IS NULL OR f.lg_FAMILLE_PARENT_ID = '') AND f.int_PRICE > 0 AND f.lg_FAMILLEARTICLE_ID IS NOT NULL
  AND f.lg_ZONE_GEO_ID IS NOT NULL AND f.lg_CODE_TVA_ID IS NOT NULL AND f.lg_GROSSISTE_ID IS NOT NULL
  AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  AND EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable')
  ORDER BY f.dt_UPDATED DESC LIMIT 1`);
function cipLibre(prefixe, n) {
  for (let i = 0; i < 200; i++) {
    let c = prefixe;
    while (c.length < n) { c += Math.floor(Math.random() * 10); }
    if (q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP = '${c}' OR int_EAN13 = '${c}') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE = '${c}') + (SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = '${c}')`) === '0') { return c; }
  }
  throw new Error('aucun code libre');
}
const CIP = cipLibre('92', 7);
const ID = M + '-H';
const NOM = 'E2E HISTORIQUE HOTEL';
const TABLES = q(`SELECT GROUP_CONCAT(c.TABLE_NAME) FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'
  WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID'`).split(',').filter((t) => t && t !== 't_famille');
const cle = (t) => q(`SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND CONSTRAINT_NAME = 'PRIMARY'`);
const jj = (n) => { const d = new Date(Date.now() - n * 86400000); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); };

function nettoyer() {
  q(`SET FOREIGN_KEY_CHECKS = 0;
     ${TABLES.map((t) => `DELETE FROM ${t} WHERE lg_FAMILLE_ID LIKE '${M}-%';`).join('\n')}
     DELETE FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}-%';
     DELETE FROM t_event_log WHERE lg_EVENT_LOG_ID LIKE '${M}-%' OR str_TYPE_LOG IN ('${ID}', '${CIP}');
     SET FOREIGN_KEY_CHECKS = 1;`);
}
const restes = () => q(`SELECT CONCAT((SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}-%'), '/', ${TABLES.map((x) => `(SELECT COUNT(*) FROM ${x} WHERE lg_FAMILLE_ID LIKE '${M}-%')`).join(' + ')}, '/',
  (SELECT COUNT(*) FROM t_event_log WHERE lg_EVENT_LOG_ID LIKE '${M}-%' OR str_TYPE_LOG IN ('${ID}', '${CIP}')))`);

function installer() {
  nettoyer();
  let s = `SET FOREIGN_KEY_CHECKS = 0; DROP TEMPORARY TABLE IF EXISTS e2e_f; CREATE TEMPORARY TABLE e2e_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';
    UPDATE e2e_f SET lg_FAMILLE_ID = '${ID}', int_CIP = '${CIP}', int_EAN13 = NULL, str_NAME = ${sql(NOM)}, str_DESCRIPTION = ${sql(NOM)},
      str_STATUT = 'enable', dt_CREATED = NOW() - INTERVAL 90 DAY, dt_UPDATED = NOW(), bool_DECONDITIONNE_EXIST = 0;
    INSERT INTO t_famille SELECT * FROM e2e_f;\n`;
  for (const t of ['t_famille_stock', 't_famille_grossiste', 't_famille_zonegeo', 't_type_stock_famille']) {
    const k = cle(t);
    s += `DROP TEMPORARY TABLE IF EXISTS e2e_t; CREATE TEMPORARY TABLE e2e_t AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID = '${MODELE}';
      UPDATE e2e_t SET ${k} = CONCAT('${ID}-', RIGHT(${k}, 20)), lg_FAMILLE_ID = '${ID}'${t === 't_famille_grossiste' ? `, str_CODE_ARTICLE = '${CIP}'` : ''};
      INSERT INTO ${t} SELECT * FROM e2e_t;\n`;
  }
  const ligne = (k, user, type, ref, description, detail, joursAvant) => `INSERT INTO t_event_log (lg_EVENT_LOG_ID, lg_USER_ID, dt_CREATED, dt_UPDATED, str_STATUT, str_TABLE_CONCERN, typeLog, str_TYPE_LOG, str_DESCRIPTION, str_DETAIL)
    VALUES ('${M}-${k}', '${user}', NOW(), NOW(), 'enable', 'dal.TFamille', ${type}, '${ref}', ${sql(description)}, ${detail ? sql(detail) : 'NULL'});
    UPDATE t_event_log SET dt_CREATED = CURDATE() - INTERVAL ${joursAvant} DAY + INTERVAL 10 HOUR + INTERVAL ${k.charCodeAt(1)} MINUTE WHERE lg_EVENT_LOG_ID = '${M}-${k}';\n`;
  s += ligne('J1', USER, T('MODIFICATION_FICHE_PRODUIT'), ID, 'Modification de la fiche ' + CIP + ' ' + NOM, 'Prix de vente : avant 1 000 → après 1 250\nLibellé : avant ANCIEN NOM → après ' + NOM, 60)
    + ligne('J2', AUTRE, T('MODIFICATION_PRIX_VENTE_PRODUIT'), CIP, 'Prix de vente de ' + NOM + ' passé de 1 250 à 1 300', null, 20)
    + ligne('J3', USER, T('DESACTIVATION_DE_PRODUIT'), CIP, 'Désactivation du produit ' + CIP + ' ' + NOM, null, 10)
    + ligne('J4', M + '-INCONNU', T('ACTIVATION_DE_PRODUIT'), ID, 'Activation du produit ' + CIP + ' ' + NOM, null, 5)
    + ligne('J5', USER, T('AUTHENTIFICATION'), ID, 'Connexion sans rapport', null, 15);
  q(s + 'SET FOREIGN_KEY_CHECKS = 1;');
}

/* lignes de la grille de la fenetre, telles qu'affichees */
const lignesEcran = (p) => p.evaluate(() => {
  const w = Ext.ComponentQuery.query('#historiqueFicheFenetre')[0];
  return Array.from(w.down('#historiqueFiche').getEl().dom.querySelectorAll('.x-grid-row')).map((r) => {
    const c = Array.from(r.querySelectorAll('td'));
    const champs = Array.from(c[3].querySelectorAll('.histo-champ')).map((d) => d.textContent.replace(/\s+/g, ' ').trim());
    return [c[0].textContent.trim(), c[1].textContent.trim(), c[2].textContent.trim(), champs.length ? champs.join(' ; ') : c[3].textContent.replace(/\s+/g, ' ').trim(), c[4].textContent.trim()];
  });
});
const enCellules = (d) => [d.le, d.action, (d.auteur || '').trim() || 'inconnu', (d.champs && d.champs.length) ? d.champs.map((x) => x.champ + ' : ' + x.avant + ' → ' + x.apres).join(' ; ') : d.quoi, d.fiche];
const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let etape = '';
(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  const dossier = fs.mkdtempSync(path.join(ENV_E2E.TMP || os.tmpdir(), 'historique-fiche-'));
  try {
    ok('Jeu d\'essai : deux utilisateurs nommés, une fiche modèle', USER && AUTRE && NOM_E2E && NOM_AUTRE && NOM_E2E !== NOM_AUTRE && MODELE, [NOM_E2E, NOM_AUTRE, MODELE].join(' / '));
    installer();
    /* attendu en base : lignes produit de la fiche (identifiant ou CIP), plus recentes d'abord */
    const base = q(`SELECT CONCAT(DATE_FORMAT(dt_CREATED, '%d/%m/%Y %H:%i'), '|', lg_EVENT_LOG_ID) FROM t_event_log WHERE lg_EVENT_LOG_ID LIKE '${M}-J%' ORDER BY dt_CREATED DESC`).split('\n');
    ok('Jeu d\'essai : fiche H et 5 lignes de journal (dont une hors produit)', base.length === 5 && q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID = '${ID}'`) === '1', base.join(', '));
    const dateDe = (k) => base.find((x) => x.endsWith('-' + k)).split('|')[0];
    const creation = q(`SELECT DATE_FORMAT(dt_CREATED, '%d/%m/%Y %H:%i') FROM t_famille WHERE lg_FAMILLE_ID = '${ID}'`);
    const attendu = [
      [dateDe('J4'), null, 'inconnu', null, 'cette fiche'],
      [dateDe('J3'), null, NOM_E2E, null, 'cette fiche'],
      [dateDe('J2'), null, NOM_AUTRE, null, 'cette fiche'],
      [dateDe('J1'), 'Modification de la fiche', NOM_E2E, 'Prix de vente : 1 000 → 1 250 ; Libellé : ANCIEN NOM → ' + NOM, 'cette fiche'],
      [creation, 'Création', null, 'Création de la fiche', 'cette fiche']];
    const conforme = (ecran, att) => ecran.length === att.length && att.every((a, i) => a.every((v, k) => v === null || ecran[i][k] === v));

    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager')[0] && Ext.ComponentQuery.query('famillemanager')[0].rendered, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    etape = 'recherche';
    const champ = p.locator('input[placeholder="Recherche"]').filter({ visible: true }).first();
    await champ.click(); await p.keyboard.press('Control+A'); await p.keyboard.type(CIP); await p.keyboard.press('Enter');
    await p.waitForFunction(() => { const s = Ext.ComponentQuery.query('famillemanager')[0].getStore(); return !s.isLoading() && s.getCount() > 0; }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    const journal0 = q('SELECT COUNT(*) FROM t_event_log');

    /* 1. l'icone sur la ligne */
    etape = 'icone';
    const ligne = p.locator('.x-grid-row:visible').filter({ hasText: CIP }).first();
    const icone = ligne.locator('.fa-action-historique').first();
    const boite = await icone.boundingBox().catch(() => null);
    ok('1. Icône « Historique de la fiche » sur la ligne, visible à 1280×600 sans défilement', !!boite && boite.x + boite.width <= 1280 && boite.width > 0
      && await icone.getAttribute('data-qtip').catch(() => null) === 'Historique de la fiche', JSON.stringify(boite));
    if (!boite) { throw new Error('icône Historique absente de la ligne'); }

    /* 2. fenetre modale, tout l'historique par defaut */
    etape = 'fenetre';
    const t0 = Date.now();
    await icone.click();
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#historiqueFicheFenetre')[0]; return w && w.isVisible() && w.down('#historiqueFiche').getStore().getCount() > 0; }, null, { timeout: 30000 });
    const dureeOuverture = Date.now() - t0;
    await p.waitForTimeout(500);
    const fen = await p.evaluate(() => { const w = Ext.ComponentQuery.query('#historiqueFicheFenetre')[0], m = Array.from(document.querySelectorAll('.x-mask')).filter((x) => x.offsetParent !== null || getComputedStyle(x).display !== 'none');
      return { modal: w.modal, titre: w.title, masque: m.some((x) => x.getBoundingClientRect().width >= window.innerWidth * 0.9), periode: w.down('#dtEnd').champPeriode ? w.down('#dtEnd').champPeriode.getValue() : null,
        boutons: ['btnImprimerHistorique', 'btnExcelHistorique', 'btnCsvHistorique'].every((i) => w.down('#' + i) && w.down('#' + i).isVisible(true)) }; });
    ok('2. Fenêtre modale (masque sur l\'écran), titre = CIP et libellé, ouverte en moins de ' + PLAFOND_MS / 1000 + ' s', fen.modal && fen.masque && fen.titre.indexOf(CIP) >= 0 && fen.titre.indexOf(NOM) >= 0 && dureeOuverture < PLAFOND_MS,
      JSON.stringify(fen) + ' ; ' + dureeOuverture + ' ms');
    ok('2. Sélecteur de période unique, et boutons Imprimer, Excel, CSV', !!fen.periode && fen.boutons, JSON.stringify(fen));
    const ecranTout = await lignesEcran(p);
    const apiTout = await p.evaluate(async (id) => (await (await fetch('../api/v1/fichearticle/historique/' + encodeURIComponent(id))).json()), ID);
    ok('2. Tout l\'historique : 5 lignes (J1 à J4 et la création), J5 hors produit absente ; rapprochement écran = base', conforme(ecranTout, attendu) && !JSON.stringify(ecranTout).includes('Connexion sans rapport'),
      JSON.stringify(ecranTout));
    ok('2. Rapprochement écran = API, ligne par ligne', memes(ecranTout, (apiTout.data || []).map(enCellules)), JSON.stringify((apiTout.data || []).map(enCellules)));

    /* 3. periode J-25 -> J-8 : J2 et J3 */
    etape = 'periode';
    const rechercher = async (du, au) => {
      await saisirPeriode(p, '#historiqueFicheFenetre #dtEnd', du, au);
      const rep = p.waitForResponse((r) => r.url().indexOf('/fichearticle/historique/') >= 0 && r.url().indexOf('/pdf') < 0, { timeout: 30000 });
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('#historiqueFicheFenetre #btnRechercher')[0].getId()));
      await rep;
      await p.waitForTimeout(500);
      return lignesEcran(p);
    };
    const ecranP = await rechercher(jj(25), jj(8));
    ok('3. Echap dans le champ période ferme le calendrier, pas la fenêtre', await p.evaluate(() => Ext.ComponentQuery.query('#historiqueFicheFenetre')[0].isVisible()));
    ok('3. Période ' + jj(25) + ' → ' + jj(8) + ' : J3 et J2 seulement', conforme(ecranP, [attendu[1], attendu[2]]), JSON.stringify(ecranP));
    const ecranJ = await rechercher(jj(60), jj(60));
    ok('3. Un seul jour (' + jj(60) + ') : J1 seul, avec ses deux champs', conforme(ecranJ, [attendu[3]]), JSON.stringify(ecranJ));
    const ecranV = await rechercher(jj(4), jj(0));
    ok('3. Période sans trace : grille vide, message « Aucune trace »', ecranV.length === 0 && await p.evaluate(() => /Aucune trace/.test(Ext.ComponentQuery.query('#historiqueFicheFenetre')[0].getEl().dom.textContent)), JSON.stringify(ecranV));
    const ecranR = await rechercher(jj(70), jj(0));
    ok('3. Période ' + jj(70) + ' → aujourd\'hui : J1 à J4, sans la création (90 jours)', conforme(ecranR, attendu.slice(0, 4)), JSON.stringify(ecranR));

    /* 4. impression */
    etape = 'impression';
    const pop = p.waitForEvent('popup', { timeout: 20000 }); pop.catch(() => {});
    const t1 = Date.now();
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('#historiqueFicheFenetre #btnImprimerHistorique')[0].getId()));
    const fenPdf = await pop;
    const urlPdf = fenPdf.url();
    await fenPdf.close().catch(() => {});
    const pdf = await p.evaluate(async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return { statut: r.status, type: r.headers.get('content-type'), b64: btoa(s) }; }, urlPdf);
    const dureePdf = Date.now() - t1;
    const fPdf = path.join(dossier, 'historique.pdf');
    fs.writeFileSync(fPdf, Buffer.from(pdf.b64, 'base64'));
    const texte = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', fPdf, '-'], { encoding: 'utf8' });
    const lignesPdf = texte.split(/\r?\n/).filter((l) => /^\s*\d\d\/\d\d\/\d{4} \d\d:\d\d/.test(l)).map((l) => l.trim());
    ok('4. Imprimer : PDF de la période choisie, servi en moins de ' + PLAFOND_MS / 1000 + ' s', pdf.statut === 200 && /pdf/.test(pdf.type) && /dtStart=/.test(urlPdf) && dureePdf < PLAFOND_MS, urlPdf + ' ; ' + dureePdf + ' ms');
    ok('4. Rapprochement PDF = écran : mêmes lignes dans le même ordre (date, action, auteur), titre, période, nombre de lignes',
      lignesPdf.length === ecranR.length && ecranR.every((e, i) => lignesPdf[i].startsWith(e[0]) && lignesPdf[i].indexOf(e[1]) >= 0 && lignesPdf[i].indexOf(e[2]) >= 0)
      && texte.indexOf(CIP) >= 0 && texte.indexOf('Du ' + jj(70) + ' au ' + jj(0)) >= 0 && texte.indexOf(ecranR.length + ' ligne(s)') >= 0
      && texte.indexOf('1 000 → 1 250') >= 0, lignesPdf.join(' | '));

    /* 5. Excel et CSV, par les boutons */
    const telecharger = async (bouton, nom) => {
      const dl = p.waitForEvent('download', { timeout: 30000 });
      const t = Date.now();
      await p.click('#' + await p.evaluate((x) => Ext.ComponentQuery.query('#historiqueFicheFenetre #' + x)[0].getId(), bouton));
      const d = await dl;
      const f = path.join(dossier, nom);
      await d.saveAs(f);
      return { f, duree: Date.now() - t, nom: d.suggestedFilename() };
    };
    etape = 'excel';
    const xl = await telecharger('btnExcelHistorique', 'historique.xlsx');
    const lu = JSON.parse(execFileSync('python', ['-I', '-X', 'utf8', '-c', [
      'import json,sys,openpyxl', 'ws=openpyxl.load_workbook(sys.argv[1]).active', 'rows=list(ws.iter_rows(values_only=True))',
      'i=[k for k,r in enumerate(rows) if r and r[0]=="Date"][0]',
      'out=[[c.strftime("%d/%m/%Y %H:%M") if hasattr(c,"strftime") else ("" if c is None else str(c)) for c in r[:5]] for r in rows[i+1:] if r and r[0] is not None and not str(r[0]).startswith("Aucune")]',
      'print(json.dumps({"entetes":[str(x) for x in rows[i][:5]],"lignes":out,"haut":[str(r[0]) for r in rows[:i] if r and r[0]]},ensure_ascii=False))'].join('\n'), xl.f], { encoding: 'utf8' }));
    ok('5. Excel : téléchargé par le bouton (' + xl.nom + '), en-têtes Date, Action, Par, Détail, Fiche ; titre et période en tête', /\.xlsx$/.test(xl.nom) && memes(lu.entetes, ['Date', 'Action', 'Par', 'Détail', 'Fiche'])
      && lu.haut.some((x) => x.indexOf(CIP) >= 0) && lu.haut.some((x) => x.indexOf(jj(70)) >= 0) && xl.duree < PLAFOND_MS, JSON.stringify(lu.haut) + ' ; ' + xl.duree + ' ms');
    ok('5. Rapprochement Excel = écran, cellule par cellule', memes(lu.lignes, ecranR), JSON.stringify(lu.lignes));
    etape = 'csv';
    const cv = await telecharger('btnCsvHistorique', 'historique.csv');
    const brut = fs.readFileSync(cv.f, 'utf8');
    const lignesCsv = brut.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean).map((l) => { const c = []; let b2 = '', dans = false;
      for (let i = 0; i < l.length; i++) { const x = l[i]; if (dans) { if (x === '"' && l[i + 1] === '"') { b2 += '"'; i++; } else if (x === '"') { dans = false; } else { b2 += x; } } else if (x === '"') { dans = true; } else if (x === ';') { c.push(b2); b2 = ''; } }
      c.push(b2); return c; });
    ok('5. CSV : téléchargé par le bouton (' + cv.nom + '), UTF-8 avec BOM, séparateur « ; », en-têtes', /\.csv$/.test(cv.nom) && brut.charCodeAt(0) === 0xFEFF && memes(lignesCsv[2], ['Date', 'Action', 'Par', 'Détail', 'Fiche']) && cv.duree < PLAFOND_MS, JSON.stringify(lignesCsv.slice(0, 3)));
    ok('5. Rapprochement CSV = écran = Excel, cellule par cellule', memes(lignesCsv.slice(3), ecranR) && memes(lignesCsv.slice(3), lu.lignes), JSON.stringify(lignesCsv.slice(3)));

    /* 6. fermeture, puis la modification n'a plus d'onglet Historique */
    etape = 'modification';
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => !Ext.ComponentQuery.query('#historiqueFicheFenetre').some((w) => w.isVisible()), null, { timeout: 10000 });
    await ligne.locator('.fa-action-edit').first().click();
    await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.down('#int_CIP') && w.down('#int_CIP').getValue(); }, null, { timeout: 60000 });
    await p.waitForTimeout(1000);
    const onglet = await p.evaluate(() => { const w = window.winModifArticleOuverte; return { grille: !!w.down('#historiqueFiche'), onglets: !!w.down('#ongletsFiche'), texte: Array.from(w.getEl().dom.querySelectorAll('.x-tab')).map((t) => t.textContent.trim()) }; });
    ok('6. Fenêtre de modification : plus d\'onglet « Historique »', !onglet.grille && !onglet.onglets && onglet.texte.indexOf('Historique') < 0, JSON.stringify(onglet));
    await p.evaluate(() => window.winModifArticleOuverte.close());
    await p.waitForTimeout(500);

    ok('Bilan : aucune écriture au journal pendant le parcours (lecture seule)', q('SELECT COUNT(*) FROM t_event_log') === journal0, journal0 + ' → ' + q('SELECT COUNT(*) FROM t_event_log'));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
    await ctx.close();
  } catch (e) {
    ok('Parcours sans exception', false, etape + ' : ' + e.message);
  } finally {
    nettoyer();
    ok('Bilan : données d\'essai retirées (fiche, tables liées, journal)', /^0\/0\/0$/.test(restes()), restes());
    await b.close();
    const n = res.filter((r) => r.c).length;
    console.log(n + '/' + res.length + ' OK');
    process.exit(n === res.length ? 0 : 1);
  }
})();
