/* DEMANDE DU 23/12 : MENU GROSSISTE, « CONFIGURER LES FICHIERS » (EXPORTATION).
 *
 * Par les ecrans, en 1280 x 600, sur deux commandes d'essai (20 et 6 vrais produits : avec et sans EAN13, avec et
 * sans code grossiste, quantites et prix varies), creees en base puis retirees :
 *  1. sans reglage : fichier de la commande = l'habituel (code ; quantite), octet pour octet la regle d'avant ;
 *  2. icone « Configurer les fichiers », onglet « Fichiers d'exportation » : le grossiste suit ; depart = l'habituel ;
 *  3. colonnes ajoutees, retirees, deplacees, titres et texte fixe tapes, separateur, titres : l'apercu suit ;
 *     sans colonne de code : refus explique, « Enregistrer » grise ;
 *  4. enregistrement (confirmation dans le bouton) : le bouton CSV de la liste des commandes et « Exporter CSV » de la
 *     commande donnent ce fichier ; fichier = base, ligne par ligne = apercu ; un autre grossiste garde l'habituel ;
 *  5. Excel : memes valeurs, codes en texte ;
 *  6. deux postes : le second enregistrement est refuse sans ecraser le premier ;
 *  codex. confirmation armee sur un grossiste jamais appliquee a un autre (export et import) ; reponse tardive d'un
 *     chargement ; apercu en attente au changement de grossiste ; caractere impossible en Windows signale ;
 *  7. retour au fichier habituel : fichier du point 1 a l'identique ;
 *  bilan : seule la table des reglages change ; commande intacte. Sans connexion : refuse. Delais plafonnes.
 * Lancement seul : node src/test/e2e/grossiste/test-fichiers-export-2412.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ENV = require('../outils/poste');
const { connexion } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV.MARIADB, '--default-character-set=utf8mb4', ENV.BASE, '-sN', '--raw', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').replace(/\n$/, '');
const exec = (l) => execFileSync('mariadb', [...ENV.MARIADB, '--default-character-set=utf8mb4', ENV.BASE], { input: l.join(';\n') + ';', encoding: 'utf8' });
const T = String(Date.now()).slice(-7);
/* deux grossistes actifs sans reglage, deux commandes d'essai */
const GR = q(`SELECT g.lg_GROSSISTE_ID, g.str_LIBELLE, (SELECT COUNT(*) FROM t_famille_grossiste x WHERE x.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID AND x.str_STATUT = 'enable') n FROM t_grossiste g WHERE g.str_STATUT = 'enable'
  AND NOT EXISTS (SELECT 1 FROM modele_fichier_grossiste m WHERE m.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID AND m.statut = 'enable')
  AND (SELECT COUNT(*) FROM t_grossiste y WHERE y.str_LIBELLE LIKE CONCAT('%', g.str_LIBELLE, '%')) = 1 ORDER BY n DESC LIMIT 2`).split('\n').filter(Boolean).map((l) => l.split('\t'));
const CMD = GR.map(([gid, gnom], i) => ({ id: 'ZZE2E' + T + i, ref: 'ZZ' + T + i, gid, gnom, jour: q("SELECT DATE_FORMAT(NOW(), '%Y%m%d')") }));
const C = CMD[0], AUTRE = CMD[1];
const UTIL = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV.LOGIN}' LIMIT 1`);
const choix = (gid, cond, n) => q(`SELECT f.lg_FAMILLE_ID FROM t_famille f LEFT JOIN t_famille_grossiste x ON x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_GROSSISTE_ID = '${gid}' AND x.str_STATUT = 'enable'
  WHERE f.str_STATUT = 'enable' AND f.int_PAF > 0 AND ${cond} GROUP BY f.lg_FAMILLE_ID ORDER BY f.lg_FAMILLE_ID DESC LIMIT ${n}`).split('\n').filter(Boolean);
function creer(c, n) {
  const ids = [...new Set([...choix(c.gid, "f.int_EAN13 <> '' AND x.str_CODE_ARTICLE <> ''", n), ...choix(c.gid, "IFNULL(f.int_EAN13, '') = '' AND x.str_CODE_ARTICLE <> ''", n), ...choix(c.gid, "IFNULL(f.int_EAN13, '') = '' AND IFNULL(x.str_CODE_ARTICLE, '') = ''", n)])];
  exec([`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, lg_GROSSISTE_ID, lg_USER_ID, int_PRICE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${c.id}', '${c.ref}', '${c.gid}', '${UTIL}', 0, 'is_Process', NOW(), NOW())`,
    ...ids.map((f, i) => { const [paf, pv] = q(`SELECT int_PAF, int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '${f}'`).split('\t').map(Number), n = 1 + (i * 7) % 23; /* valeurs lues d'abord : un declencheur met t_famille a jour */
      return `INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PAF_DETAIL, int_PRICE_DETAIL, int_PRICE, int_QTE_MANQUANT, int_QTE_REP_GROSSISTE, ug, str_STATUT, dt_CREATED, dt_UPDATED)
        VALUES ('${c.id}${String(i).padStart(3, '0')}', '${c.id}', '${f}', '${c.gid}', ${n}, ${paf + i}, ${pv}, ${n * (paf + i)}, 0, 0, 0, 'is_Process', NOW(), NOW())`; })]);
  return ids.length;
}
const retirer = () => exec([...CMD.flatMap((c) => [`DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${c.id}'`, `DELETE FROM t_order WHERE lg_ORDER_ID = '${c.id}'`]),
  `DELETE FROM modele_fichier_grossiste WHERE reglage LIKE '%ZZE2E${T}%'`]);
const lignesDe = (c) => q(`SELECT f.int_CIP, IFNULL(f.int_EAN13, ''), IFNULL((SELECT g.str_CODE_ARTICLE FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND g.lg_GROSSISTE_ID = '${c.gid}' AND g.str_STATUT = 'enable' LIMIT 1), ''),
  f.str_NAME, d.int_NUMBER, d.int_PAF_DETAIL, d.int_PRICE_DETAIL FROM t_order_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_ORDER_ID = '${c.id}' ORDER BY d.lg_ORDERDETAIL_ID`).split('\n').map((l) => { const x = l.split('\t'); return { cip: x[0], ean: x[1], gros: x[2], nom: x[3], qte: x[4], pa: x[5], pv: x[6] }; });
const habituel = (c) => lignesDe(c).map((l) => (l.ean || l.gros || l.cip) + ';' + l.qte + '\r\n').join('');
const trie = (t) => t.split('\r\n').filter(Boolean).sort().join('\n');
const champCsv = (s, sep) => (new RegExp('[' + (sep === '|' ? '|' : sep) + '"\\r\\n]').test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
const TABLES = ['t_order', 't_order_detail', 't_bon_livraison', 't_lot', 'mvttransaction', 'modele_fichier_grossiste'];
const compter = () => Object.fromEntries(TABLES.map((t) => [t, Number(q('SELECT COUNT(*) FROM ' + t))]));
const empreinte = () => q(`SELECT MD5(GROUP_CONCAT(CONCAT_WS(':', d.lg_ORDERDETAIL_ID, d.int_NUMBER, d.int_PAF_DETAIL, d.str_STATUT, d.dt_UPDATED) ORDER BY d.lg_ORDERDETAIL_ID)) FROM t_order_detail d WHERE d.lg_ORDER_ID = '${C.id}'`);
const regleEnBase = () => q(`SELECT reglage FROM modele_fichier_grossiste WHERE lg_GROSSISTE_ID = '${C.gid}' AND sens = 'EXPORT' AND statut = 'enable'`);

(async () => {
  const avant = Object.freeze(compter()), tailles = CMD.map((c, i) => creer(c, [7, 2][i]));
  ok('Précondition : deux grossistes sans réglage, commandes d\'essai de plus de 15 et de 5 lignes', tailles[0] > 15 && tailles[1] > 3, CMD.map((c, i) => c.gnom + ' ' + tailles[i]).join(' / '));
  const L = lignesDe(C), b = await ENV.lancer(chromium), err = [], pendant = compter(), e0 = empreinte();
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await connexion(p, ENV.LOGIN, 'e2etest');
    const O = 'grossistefichiersexport';
    const recevoir = async (geste) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), geste()]); return { nom: d.suggestedFilename(), octets: fs.readFileSync(await d.path()) }; };
    const direct = (c) => recevoir(() => p.evaluate((i) => { const a = document.createElement('a'); a.href = '../api/v1/commande/export-csv?id=' + i; document.body.appendChild(a); a.click(); a.remove(); }, c.id));
    const etat = () => p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#feEtat').getEl().dom.innerText, O);
    const attendre = async (re, ms) => { const f = Date.now() + (ms || 15000); let t = ''; while (Date.now() < f) { t = await etat(); if (re.test(t)) { return t; } await p.waitForTimeout(80); } return 'ABSENT : ' + t; };
    const idDe = (x) => p.evaluate(([o, i]) => Ext.ComponentQuery.query(o)[0].down('#' + i).getId(), [O, x]);
    const bouton = async (x) => p.locator('#' + await idDe(x)).click();
    const choisir = async (x, texte) => { const i = await idDe(x); await p.locator('#' + i + ' .x-form-trigger').first().click(); await p.locator('.x-boundlist-item').filter({ visible: true, hasText: texte }).first().click(); };
    const apercu = () => p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#feApercu').getEl().dom.textContent, O);
    const cols = () => p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#feColonnes').getStore().getRange().map((r) => r.get('donnee')).join(','), O);
    const attendreCols = async (v) => { for (let i = 0; i < 40; i++) { if (await cols() === v) { return true; } await p.waitForTimeout(80); } return false; };
    const grille = '[id^=grossistefichiersexport] .x-grid-row';
    const act = async (i, a) => p.locator(grille).nth(i).locator('[data-act=' + a + ']').click();
    const taper = async (i, col, texte) => { await p.locator(grille).nth(i).locator('td').nth(col).click(); const f = p.locator('.x-grid-editor input').filter({ visible: true }).first(); await f.fill(texte); await f.press('Enter'); };
    const ouvrir = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('grossistemanager', 'Grossiste', ''));
      await p.waitForFunction(() => { const g = Ext.getCmp('gridPrincipalID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 40000 });
      const r = p.locator('.x-grid-row').filter({ visible: true, hasText: C.gnom }).first();
      if (!await r.count()) { await p.locator('input[name=grossiste]').filter({ visible: true }).first().fill(C.gnom); await p.keyboard.press('Enter'); await p.waitForTimeout(1500); }
      await r.locator('img[data-qtip="Configurer les fichiers"]').click();
      await p.waitForFunction((g) => Ext.ComponentQuery.query('grossistefichiersimport')[0].down('#fiGrossiste').getValue() === g, C.gid, { timeout: 20000 });
      await p.getByText('Fichiers d\'exportation', { exact: true }).filter({ visible: true }).first().click();
      await p.waitForFunction((o) => { const c = Ext.ComponentQuery.query(o)[0]; return c && c.isVisible(true) && !c.down('#feAjouter').isDisabled() && c.down('#feApercu').getEl().dom.textContent; }, O, { timeout: 20000 });
    };

    /* 1 */
    const f1 = await direct(C);
    ok('1. Sans réglage : fichier habituel = base (code ; quantité)', f1.octets.toString('utf8') === habituel(C) || trie(f1.octets.toString('utf8')) === trie(habituel(C)), f1.nom + ' ' + f1.octets.toString('utf8').slice(0, 120));
    ok('1. Même ordre de lignes que la base', f1.octets.toString('utf8') === habituel(C));

    /* 2 */
    await ouvrir();
    ok('2. Le grossiste suit d\'un onglet à l\'autre ; départ = fichier habituel', (await p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#feGrossiste').getRawValue(), O)) === C.gnom && await cols() === 'CODE_HABITUEL,QUANTITE' && /fichier habituel/.test(await etat()), await etat());
    const derniere = q(`SELECT o.str_REF_ORDER FROM t_order o WHERE o.lg_GROSSISTE_ID = '${C.gid}' AND EXISTS (SELECT 1 FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID) ORDER BY o.dt_CREATED DESC LIMIT 1`);
    const titreA = () => p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#feApercuCadre').title, O);
    ok('2. Aperçu de la dernière commande de ce grossiste', (await titreA()).includes(derniere), await titreA());
    const caches = await p.evaluate((o) => ['feGrossiste', 'feFormat', 'feSeparateur', 'feEntete', 'feAjouter', 'feDate', 'feEncodage', 'feEnregistrer', 'feRetirer', 'feEtat'].filter((i) => { const c = Ext.ComponentQuery.query(o)[0].down('#' + i), r = c.getEl().dom.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(r.bottom <= innerHeight && r.right <= innerWidth && x && c.getEl().dom.contains(x)); }), O);
    const haut = await p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#feColonnes').getView().getEl().dom.clientHeight, O);
    ok('Ergonomie 1280×600 : champs et boutons visibles, au moins 150 px pour les colonnes', !caches.length && haut >= 150, caches.join(',') + ' ' + haut);

    /* 3 */
    let t0 = Date.now();
    await act(0, 'oter');
    ok('3. Sans code du produit : refus expliqué, « Enregistrer » grisé', /code du produit/.test(await attendre(/code du produit/)) && await p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#feEnregistrer').isDisabled(), O), await etat());
    const dApercu = Date.now() - t0;
    for (const [t, v] of [['Code chez ce grossiste', 'CODE_GROSSISTE'], ['Désignation', 'DESIGNATION'], ['Prix d\'achat', 'PRIX_ACHAT'], ['Montant', 'MONTANT'], ['Date de la commande', 'DATE_COMMANDE'], ['Texte fixe', 'TEXTE']]) {
      const n = await cols(); await choisir('feAjouter', t); await attendreCols(n + ',' + v);
    }
    await act(6, 'haut'); await act(5, 'haut'); await act(4, 'haut'); await act(3, 'haut'); await act(2, 'haut'); await act(1, 'haut');
    await act(1, 'bas');
    ok('3. Colonnes ajoutées et déplacées', await attendreCols('TEXTE,CODE_GROSSISTE,QUANTITE,DESIGNATION,PRIX_ACHAT,MONTANT,DATE_COMMANDE'), await cols());
    await taper(0, 2, 'Client'); await taper(0, 3, `ZZE2E${T}|42`); await taper(2, 2, 'Qté <b>');
    await choisir('feSeparateur', 'Barre |'); await choisir('feDate', '20271231');
    await p.locator('#' + await idDe('feEntete') + ' input').click();
    const e3 = await attendre(/pas encore enregistré/);
    const voulu = ['Client|Code article|Qté <b>|Désignation|Prix achat|Montant|Date', ...L.map((l) => [`"ZZE2E${T}|42"`, l.gros || l.cip, l.qte, champCsv(l.nom, '|'), l.pa, String(l.qte * l.pa), C.jour].join('|'))].join('\r\n') + '\r\n';
    const a3 = await apercu();
    ok('3. L\'aperçu suit : titres, texte fixe, séparateur, HTML affiché en texte', a3.startsWith('Client|Code article|Qté <b>|Désignation|Prix achat|Montant|Date') && a3.split('\n').slice(1).filter(Boolean).every((l) => l.startsWith(`"ZZE2E${T}|42"|`)), e3 + ' ' + a3.slice(0, 260));
    if (process.env.E2E_CAPTURES) { await p.screenshot({ path: path.join(process.env.E2E_CAPTURES, 'fichiers-2412-export.png') }); }
    ok('3. Rien n\'est écrit avant « Enregistrer »', regleEnBase() === '' && (await direct(C)).octets.equals(f1.octets));

    /* 4 */
    await bouton('feEnregistrer'); await p.waitForTimeout(700);
    ok('4. Un seul clic n\'enregistre pas (confirmation dans le bouton)', regleEnBase() === '');
    await bouton('feEnregistrer');
    ok('4. Réglage enregistré et relu par l\'écran', /Réglage enregistré/.test(await attendre(/Réglage enregistré/)) && !!regleEnBase() && await attendreCols('TEXTE,CODE_GROSSISTE,QUANTITE,DESIGNATION,PRIX_ACHAT,MONTANT,DATE_COMMANDE'), regleEnBase().slice(0, 200));
    t0 = Date.now(); const f4 = await direct(C); const dExport = Date.now() - t0;
    ok('4. Fichier = base, ligne par ligne', f4.octets.toString('utf8') === voulu, f4.nom + ' ' + f4.octets.toString('utf8').slice(0, 300));
    if (derniere === C.ref) { ok('4. Aperçu = début du fichier', f4.octets.toString('utf8').replace(/\r/g, '').startsWith((await apercu()).replace(/\r/g, ''))); }
    ok('4. Un autre grossiste garde le fichier habituel', (await direct(AUTRE)).octets.toString('utf8') === habituel(AUTRE), AUTRE.gnom);
    /* les deux boutons de l'utilisateur : icone de la liste (confirmation dans l'icone), puis bouton de la commande */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p.locator('#rechecher input').filter({ visible: true }).first().waitFor({ timeout: 40000 });
    await p.locator('#rechecher input').first().fill(C.ref); await p.keyboard.press('Enter');
    const rang = () => p.locator('.x-grid-row').filter({ visible: true, hasText: C.ref });
    await p.waitForFunction((r) => { const l = [...document.querySelectorAll('.x-grid-row')].filter((x) => x.offsetHeight); return l.length === 1 && l[0].textContent.includes(r); }, C.ref, { timeout: 30000 });
    await rang().first().locator('img[data-qtip="Generer le fichier CSV de la commande"]').click();
    await p.locator('.prestige-confirmer-icone').first().waitFor({ timeout: 5000 }); await p.waitForTimeout(500);
    const f4b = await recevoir(() => p.locator('.prestige-confirmer-icone').first().click());
    ok('4. Icône CSV de la liste des commandes : même fichier', f4b.octets.equals(f4.octets), f4b.nom);
    await rang().first().locator('img[data-qtip="Modifier"]').click();
    await p.locator('#btn_export_cmd_csv').waitFor({ timeout: 40000 }); await p.waitForTimeout(1500);
    const f4c = await recevoir(() => p.locator('#btn_export_cmd_csv').click());
    ok('4. « Exporter CSV » dans la commande : même fichier', f4c.octets.equals(f4.octets), f4c.nom);

    /* 5 */
    await ouvrir();
    await choisir('feFormat', 'Excel'); await attendre(/pas encore enregistré/);
    ok('5. Excel : séparateur et accents grisés, aperçu en tableau', await p.evaluate((o) => { const c = Ext.ComponentQuery.query(o)[0]; return c.down('#feSeparateur').isDisabled() && c.down('#feEncodage').isDisabled() && c.down('#feApercu').getEl().dom.querySelectorAll('tr').length > 1; }, O));
    /* 6 : un autre poste enregistre entre-temps */
    await p.evaluate(async ([g]) => { const u = '../api/v1/grossiste-fichiers/export'; const o = await (await fetch(u + '?grossisteId=' + g)).json(); o.reglage.separateur = ','; await fetch(u + '/enregistrer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ grossisteId: g, version: o.version, reglage: o.reglage }) }); }, [C.gid]);
    const autre = regleEnBase();
    await bouton('feEnregistrer'); await p.waitForTimeout(700); await bouton('feEnregistrer');
    ok('6. Réglage changé depuis un autre poste : refus, rien d\'écrasé', /autre poste/.test(await attendre(/autre poste/)) && regleEnBase() === autre && /"separateur":","/.test(autre), await etat());
    await ouvrir();
    await choisir('feFormat', 'Excel'); await attendre(/pas encore enregistré/);
    await bouton('feEnregistrer'); await p.waitForTimeout(700); await bouton('feEnregistrer'); await attendre(/Réglage enregistré/);
    const x5 = await direct(C);
    const fx = path.join(require('os').tmpdir(), 'e2e-export-2412.xls'); fs.writeFileSync(fx, x5.octets);
    const lu = JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', 'import sys,json,xlrd\ns=xlrd.open_workbook(sys.argv[1]).sheet_by_index(0)\nprint(json.dumps([[(str(int(c.value)) if c.ctype==2 else c.value)+("#" if c.ctype==2 else "") for c in s.row(i)] for i in range(s.nrows)]))', fx], { encoding: 'utf8' })); fs.unlinkSync(fx);
    ok('5. Classeur Excel = base : codes en texte, quantités et montants en nombres', /\.xls$/.test(x5.nom) && JSON.stringify(lu.slice(1)) === JSON.stringify(L.map((l) => [`ZZE2E${T}|42`, l.gros || l.cip, l.qte + '#', l.nom, l.pa + '#', l.qte * l.pa + '#', C.jour])), x5.nom + ' ' + JSON.stringify(lu.slice(0, 2)));

    /* codex : confirmation armee sur un grossiste, puis autre grossiste */
    const poser = (g, sens) => p.evaluate(async ([g1, s, t]) => {
      const u = '../api/v1/grossiste-fichiers', j = (x, o) => fetch(u + x, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) }).then((r) => r.json());
      if (s === 'IMPORT') { return j('/enregistrer', { id: '', version: '', grossisteId: g1, nom: 'ZZE2E' + t, reglage: { separateur: ';', entete: true, ligneTitres: 1, colonnes: { CODE: [{ titre: 'ZZE2E' + t, occurrence: 1, rang: 1 }], QUANTITE: [{ titre: 'Q', occurrence: 1, rang: 2 }] }, listeColonnes: [{ titre: 'ZZE2E' + t, occurrence: 1, rang: 1 }, { titre: 'Q', occurrence: 1, rang: 2 }] } }); }
      return j('/export/enregistrer', { grossisteId: g1, version: '', reglage: { format: 'CSV', separateur: ';', entete: true, encodage: 'UTF-8', formatDate: 'jj/mm/aaaa', colonnes: [{ donnee: 'CIP', titre: 'ZZE2E' + t, texte: '' }, { donnee: 'QUANTITE', titre: 'Q', texte: '' }] } });
    }, [g, sens, T]);
    const actifs = (g, sens) => Number(q(`SELECT COUNT(*) FROM modele_fichier_grossiste WHERE lg_GROSSISTE_ID = '${g}' AND sens = '${sens}' AND statut = 'enable'`));
    ok('Codex 1. Préparation : réglages posés', (await poser(AUTRE.gid, 'EXPORT')).success && (await poser(C.gid, 'IMPORT')).success && (await poser(AUTRE.gid, 'IMPORT')).success);
    for (const [ecran, combo, btn, sens, nom] of [[O, 'feGrossiste', 'feRetirer', 'EXPORT', 'exports'], ['grossistefichiersimport', 'fiGrossiste', 'fiSupprimer', 'IMPORT', 'fichiers']]) {
      const ici = (x) => p.evaluate(([o, i]) => Ext.ComponentQuery.query(o)[0].down('#' + i).getId(), [ecran, x]);
      const actif = () => p.waitForFunction(([o, i]) => !Ext.ComponentQuery.query(o)[0].down('#' + i).isDisabled(), [ecran, btn], { timeout: 15000 });
      const aller = (c) => p.evaluate(([o, g, l]) => { Ext.ComponentQuery.query(o)[0].ouvrir(g, l); }, [ecran, c.gid, c.gnom]);
      await p.evaluate((n) => { Ext.ComponentQuery.query('grossisteonglets')[0].afficher(n); }, nom);
      await aller(C); await p.waitForTimeout(300); await actif(); await p.waitForTimeout(600);
      await p.locator('#' + await ici(btn)).click(); await p.waitForTimeout(500);
      /* l'utilisateur change de grossiste dans les cinq secondes */
      const champG = p.locator('#' + await ici(combo) + ' input').first();
      await champG.click(); await p.keyboard.press('Control+A'); await p.keyboard.type(AUTRE.gnom, { delay: 15 });
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: AUTRE.gnom }).first().click();
      await p.waitForTimeout(500); await actif();
      await p.locator('#' + await ici(btn)).click(); await p.waitForTimeout(1200);
      ok('Codex 1. ' + sens + ' : la confirmation d\'un grossiste ne supprime rien chez un autre', actifs(AUTRE.gid, sens) === 1 && actifs(C.gid, sens) === 1, actifs(C.gid, sens) + ' / ' + actifs(AUTRE.gid, sens));
      await p.waitForTimeout(5200);
    }
    await p.evaluate(() => { Ext.ComponentQuery.query('grossisteonglets')[0].afficher('exports'); });
    const ouvrirVite = (l) => p.evaluate(([o, x]) => { const e = Ext.ComponentQuery.query(o)[0]; x.forEach((c) => e.ouvrir(c.gid, c.gnom)); }, [O, l]);
    /* codex 4 : la premiere reponse de C arrive en dernier */
    let nGet = 0;
    await p.route('**/grossiste-fichiers/export?*', async (rt) => { if (++nGet === 1) { await new Promise((f) => setTimeout(f, 3500)); } await rt.continue(); });
    await ouvrirVite([C, AUTRE, C]); await p.waitForTimeout(1200);
    await choisir('feAjouter', 'Unités gratuites'); const c4 = await cols();
    await p.waitForTimeout(3500);
    ok('Codex 4. Une réponse tardive n\'efface pas la modification en cours', /UG$/.test(c4) && await cols() === c4, c4 + ' -> ' + await cols());
    await p.unroute('**/grossiste-fichiers/export?*');
    /* codex 5 : modification puis autre grossiste avant l'apercu ; un apercu en attente ne vaut pas pour l'autre */
    await ouvrirVite([C]); await p.waitForTimeout(1500);
    await p.evaluate(([o, c]) => { const e = Ext.ComponentQuery.query(o)[0]; e.down('#feSeparateur').setValue('TAB'); e.ouvrir(c.gid, c.gnom); }, [O, AUTRE]);
    await p.waitForTimeout(2000);
    ok('Codex 5. Autre grossiste non modifié : rien à enregistrer', await p.evaluate((o) => Ext.ComponentQuery.query(o)[0].down('#feEnregistrer').isDisabled(), O) && !/pas encore|code du produit/.test(await etat()), await etat());
    /* codex 7 */
    await ouvrirVite([C]); await p.waitForTimeout(1500);
    await choisir('feFormat', 'CSV'); await choisir('feEncodage', 'Windows'); await taper(0, 3, `ZZE2E${T}|42 Ω`);
    ok('Codex 7. Caractère impossible en Windows (ANSI) : signalé avant d\'enregistrer', /n'existe/.test(await attendre(/n'existe/, 4000)), await etat());

    /* codex 2 : un nom de grossiste avec du HTML reste du texte dans la liste, dans les deux onglets */
    await p.route('**/api/v1/common/grossiste*', (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, total: 1, data: [{ id: 'x', libelle: 'ZZ <img src=x onerror="window.zzHtml=1">' }] }) }));
    for (const [ecran, combo, nom] of [[O, 'feGrossiste', 'exports'], ['grossistefichiersimport', 'fiGrossiste', 'fichiers']]) {
      await p.evaluate(([n, o, i]) => { Ext.ComponentQuery.query('grossisteonglets')[0].afficher(n); window.zzHtml = 0; delete Ext.ComponentQuery.query(o)[0].down('#' + i).lastQuery; }, [nom, ecran, combo]);
      const i = await p.evaluate(([o, x]) => Ext.ComponentQuery.query(o)[0].down('#' + x).getId(), [ecran, combo]);
      await p.locator('#' + i + ' .x-form-trigger').first().click();
      const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: 'ZZ ' }).first();
      await item.waitFor({ timeout: 8000 }); await p.waitForTimeout(400);
      ok('Codex 2. ' + nom + ' : nom de grossiste affiché en texte', (await item.innerText()).includes('<img') && !(await p.evaluate(() => window.zzHtml)), await item.innerText());
      await p.keyboard.press('Escape');
    }
    await p.unroute('**/api/v1/common/grossiste*');

    /* 7 */
    await ouvrir();
    await bouton('feRetirer'); await p.waitForTimeout(700); await bouton('feRetirer');
    ok('7. Retour au fichier habituel : fichier identique au départ', /Réglage retiré/.test(await attendre(/Réglage retiré/)) && regleEnBase() === '' && (await direct(C)).octets.equals(f1.octets) && await attendreCols('CODE_HABITUEL,QUANTITE'), await etat());
    const sans = await fetch((process.env.BASE || 'http://localhost:8080/prestige') + '/api/v1/grossiste-fichiers/export?grossisteId=' + C.gid).then((r) => r.text());
    ok('Sans connexion : aucun réglage donné', !sans.includes('"reglage"'), sans.slice(0, 160));
    ok('Délais : aperçu < 3 s, export < 5 s', dApercu < 3000 && dExport < 5000, dApercu + ' ms, ' + dExport + ' ms');
    const a7 = compter(), ex = Number(q(`SELECT COUNT(*) FROM modele_fichier_grossiste WHERE reglage LIKE '%ZZE2E${T}%'`));
    ok('Bilan : seuls les 4 réglages du test sont ajoutés ; commandes intactes, ni BL, ni lot, ni mouvement', a7.modele_fichier_grossiste - pendant.modele_fichier_grossiste === 4 && ex === 4 && TABLES.slice(0, 5).every((t) => a7[t] === pendant[t]) && empreinte() === e0, JSON.stringify(TABLES.map((t) => a7[t] - pendant[t])));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); if (process.env.E2E_CAPTURES) { for (const c of b.contexts()) { for (const g of c.pages()) { await g.screenshot({ path: path.join(process.env.E2E_CAPTURES, 'fichiers-2412-export-echec.png') }).catch(() => {}); } } } } finally {
    await b.close().catch(() => {});
    retirer();
  }
  ok('Données d\'essai retirées', TABLES.every((t) => compter()[t] === avant[t]));
  const ko = res.filter((x) => !x).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0);
})();
