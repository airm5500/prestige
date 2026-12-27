/* CAHIER DES CHARGES DU 13/12 : MAJ RAPIDE DE LA RESERVE ET RESERVE COMPTEE DEPUIS LA SAISIE D'INVENTAIRE.
 *
 * Par l'ecran (liste des inventaires, « Ouvrir l'inventaire », bouton ⇅ de la ligne, bulle, Entree / Echap, saisie de
 * quantite, « Imprimer les MAJ réserve », « Cloturer », menu Gestion des reserves > MAJ rapides, suivi mouvement
 * article complet, « Consulter l'inventaire »). Attendu :
 *  - colonne « Stock réserve » = reserve en base, vide sans reserve ; bouton seulement sur un produit avec reserve ;
 *  - bulle : rayon OU reserve saisi, l'autre deduit ; reserve comptee facultative ; apercu (rayon apres, reserve
 *    deduite, ecart en bulle) ; Entree enregistre et revient a la quantite de la ligne ; Echap revient sans rien ;
 *  - la quantite comptee prend le rayon apres MAJ, le stock de depart aussi (ecart rayon 0) ; ligne « MAJ : a / b ·
 *    réserve comptée c (±n) » ; rien ne bouge en stock ni en mouvement avant la cloture ;
 *  - cas : vers le rayon + reserve comptee (−3), vers la reserve, reserve comptee seule (+1), plusieurs modifications,
 *    vente pendant l'inventaire, MAJ retiree, Echap puis MAJ puis quantite corrigee (ecart rayon −1), produit sans
 *    reserve ;
 *  - rapport PDF = ecran = base (avant et apres la cloture) ;
 *  - cloture : MAJ appliquee (total inchange), ecart de reserve, puis inventaire du rayon ; une seule MAJ « Inventaire
 *    X », une ligne et un mouvement MAJ_RAPIDE par transfert, un AJUSTEMENT par ecart de reserve ; bilan
 *    apres = avant + ecarts (et la vente) ; chaine des mouvements de reserve coherente ;
 *  - menu MAJ rapides : badge « Inventaire « X », clôturé le … à … », annulation refusee ;
 *  - suivi mouvement article complet = base ; liste des ecarts imprimee avec « Écart réserve » ;
 *  - consultation : libelle visible, aucun bouton ; le serveur refuse (409) ;
 *  - aucune erreur JavaScript, aucune fenetre du navigateur.
 * Jeu d'essai marque ZZE2E-MAJRES, tout est retire et les stocks remis a l'identique.
 * Lancement seul : ./lancer-test.sh src/test/e2e/inventaire/test-inventaire-maj-reserve-1312.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const TMP = os.tmpdir();
/* --unbuffered : sans lui, le client mariadb de Windows perd parfois toute sa sortie (code 0, rien sur stderr) :
 * 11 lectures vides sur 400 mesurees le 13/12, aucune sur 1 200 avec */
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--unbuffered', BASE, '-e', s], { encoding: 'utf8' });
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--unbuffered', BASE, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const ID = 'ZZE2E-MAJRES', NOM = 'ZZE2E-MAJRES saisie';
const T0 = q('SELECT NOW()');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const sansTraceDuJour = (alias) => ` AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = ${alias}.lg_FAMILLE_ID AND m.dt_CREATED >= CURDATE())`
  + ` AND NOT EXISTS (SELECT 1 FROM t_mouvement m WHERE m.lg_FAMILLE_ID = ${alias}.lg_FAMILLE_ID AND m.dt_DAY = CURDATE())`
  + ` AND NOT EXISTS (SELECT 1 FROM t_mouvement_snapshot m WHERE m.lg_FAMILLE_ID = ${alias}.lg_FAMILLE_ID AND m.dt_DAY = CURDATE())`;
const lire = (l) => { const x = l.split('|'); return { id: x[0], cip: x[1], reserve: Number(x[2]), rayon: Number(x[3]), stockId: x[4], typeId: x[5] || null, nombre: Number(x[6]), majRes: x[7] || null, majRay: x[8], dernier: x[9] || null, type1: x[10] === '' ? null : x[10] }; };
/* sept produits de l'officine avec une reserve (une seule ligne de reserve), sans trace du jour */
const AVEC = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, t.int_NUMBER, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID, t.lg_TYPE_STOCK_FAMILLE_ID, IFNULL(s.int_NUMBER, 0),"
  + " DATE_FORMAT(t.dt_UPDATED, '%Y-%m-%d %H:%i:%s'), DATE_FORMAT(s.dt_UPDATED, '%Y-%m-%d %H:%i:%s'), IFNULL(DATE_FORMAT(f.dt_LAST_INVENTAIRE, '%Y-%m-%d %H:%i:%s'), ''),"
  + " IFNULL((SELECT r.int_NUMBER FROM t_type_stock_famille r WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.lg_TYPE_STOCK_ID = '1' AND r.lg_EMPLACEMENT_ID = '1' AND r.str_STATUT = 'enable' LIMIT 1), ''))"
  + " FROM t_type_stock_famille t JOIN t_famille f ON f.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND f.str_STATUT = 'enable'"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '1' AND t.str_STATUT = 'enable' AND t.int_NUMBER BETWEEN 10 AND 60 AND s.int_NUMBER_AVAILABLE BETWEEN 8 AND 60"
  + " AND f.int_CIP REGEXP '^[0-9]{6,}$'"
  + " AND (SELECT COUNT(*) FROM t_type_stock_famille x WHERE x.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND x.lg_TYPE_STOCK_ID = '2' AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + sansTraceDuJour('t') + " ORDER BY f.int_CIP LIMIT 8").split('\n').filter(Boolean).map(lire);
const SANS = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, 0, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID, '', IFNULL(s.int_NUMBER, 0), '', DATE_FORMAT(s.dt_UPDATED, '%Y-%m-%d %H:%i:%s'), IFNULL(DATE_FORMAT(f.dt_LAST_INVENTAIRE, '%Y-%m-%d %H:%i:%s'), ''), '')"
  + " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE BETWEEN 3 AND 60"
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{6,}$' AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + sansTraceDuJour('f') + " ORDER BY f.int_CIP LIMIT 1").split('\n').filter(Boolean).map(lire);
const [A, B, C, D, E, F, G, I] = AVEC;
const H = SANS[0];
const TOUS = AVEC.concat(SANS);
/* version JPA du stock rayon (contre-verification : la cloture la fait avancer), remise a l'identique au retrait */
TOUS.forEach((x) => { x.version = q(`SELECT IFNULL(VERSION, 0) FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID = '${x.stockId}'`); });

const stockDe = (x) => q(`SELECT CONCAT(s.int_NUMBER_AVAILABLE, '/', IFNULL((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_TYPE_STOCK_FAMILLE_ID = '${x.typeId || '-'}'), '-'))`
  + ` FROM t_famille_stock s WHERE s.lg_FAMILLE_STOCK_ID = '${x.stockId}'`);
const mouvements = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', f.int_CIP, m.str_TYPE, m.int_QTE, m.int_STOCK_RAYON_AVANT, m.int_STOCK_RESERVE_AVANT, m.int_STOCK_RAYON_APRES, m.int_STOCK_RESERVE_APRES, IFNULL(m.str_ORIGINE, ''))`
  + ` ORDER BY f.int_CIP, m.dt_CREATED, m.str_TYPE SEPARATOR ' ; '), '') FROM t_mouvement_reserve m JOIN t_famille f ON f.lg_FAMILLE_ID = m.lg_FAMILLE_ID`
  + ` WHERE m.lg_FAMILLE_ID IN ('${TOUS.map((x) => x.id).join("','")}') AND m.dt_CREATED >= '${T0}'`);
const ligneBase = (x) => { const l = q(`SELECT CONCAT_WS('|', int_NUMBER, int_NUMBER_INIT, IFNULL(int_MAJ_QTE, 'N'), IFNULL(int_RESERVE_COMPTEE, 'N'), IFNULL(int_ECART_RESERVE, 'N'), IFNULL(lg_USER_MAJ, 'N'), IFNULL(int_MAJ_RAYON_VU, 'N'), IFNULL(int_MAJ_RESERVE_VU, 'N'))`
  + ` FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${x.id}'`).split('|');
  return { compte: Number(l[0]), depart: Number(l[1]), q: l[2] === 'N' ? null : Number(l[2]), rc: l[3] === 'N' ? null : Number(l[3]), ecart: l[4] === 'N' ? null : Number(l[4]), auteur: l[5], rayonVu: l[6], reserveVu: l[7] }; };

/* un autre poste tient le verrou de l'inventaire (celui de la saisie et de la cloture), ecrit, puis valide apres n s */
/* synchronisation (troisieme relecture) : la promesse « pris » est tenue quand l'autre poste a VRAIMENT le verrou et a
 * ecrit ; « fin » rend son code de sortie (0 attendu) */
function tenirVerrou(sql, secondes) {
  const pr = spawn('mariadb', [...ENV_E2E.MARIADB, BASE, '-N', '--unbuffered', '-e', `START TRANSACTION; SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}' FOR UPDATE; ${sql} SELECT 'VERROU_PRIS'; DO SLEEP(${secondes}); COMMIT;`], { stdio: ['ignore', 'pipe', 'ignore'] });
  let sortie = '';
  const pris = new Promise((r) => pr.stdout.on('data', (d) => { sortie += d; if (/VERROU_PRIS/.test(sortie)) { r(true); } }));
  const fin = new Promise((r) => pr.on('exit', r));
  return { pris, fin };
}
/* une requete de l'application attend un verrou (constate en base, jusqu'a 5 s) */
async function attenteConstatee() {
  for (let i = 0; i < 25; i++) { if (Number(q("SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE trx_state = 'LOCK WAIT'")) > 0) { return true; } await new Promise((r) => setTimeout(r, 200)); }
  return false;
}
function retirer() {
  let s = `DELETE FROM t_inventaire_versement WHERE lg_INVENTAIRE_ID = '${ID}';`
    + `DELETE FROM maj_rapide_reserve_ligne WHERE maj_id IN (SELECT id FROM maj_rapide_reserve WHERE lg_INVENTAIRE_ID = '${ID}');`
    + `DELETE FROM maj_rapide_reserve WHERE lg_INVENTAIRE_ID = '${ID}';`
    + `DELETE FROM HMvtProduit WHERE pkey IN (SELECT CAST(lg_INVENTAIRE_FAMILLE_ID AS CHAR) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}');`
    + `DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}';`;
  for (const x of TOUS) {
    s += `DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${x.id}' AND dt_CREATED >= '${T0}';`
      + `DELETE FROM t_mouvement WHERE lg_FAMILLE_ID = '${x.id}' AND dt_CREATED >= '${T0}' AND str_ACTION = 'INVENTAIRE';`
      + `DELETE FROM t_mouvement_snapshot WHERE lg_FAMILLE_ID = '${x.id}' AND dt_CREATED >= '${T0}';`
      + `UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${x.rayon}, int_NUMBER = ${x.nombre}, dt_UPDATED = '${x.majRay}', VERSION = ${x.version} WHERE lg_FAMILLE_STOCK_ID = '${x.stockId}';`
      + `UPDATE t_famille SET dt_LAST_INVENTAIRE = ${x.dernier ? "'" + x.dernier + "'" : 'NULL'} WHERE lg_FAMILLE_ID = '${x.id}';`;
    if (x.type1 !== null) { s += `UPDATE t_type_stock_famille SET int_NUMBER = ${x.type1} WHERE lg_FAMILLE_ID = '${x.id}' AND lg_TYPE_STOCK_ID = '1' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable';`; }
    if (x.typeId) { s += `UPDATE t_type_stock_famille SET int_NUMBER = ${x.reserve}, dt_UPDATED = '${x.majRes}' WHERE lg_TYPE_STOCK_FAMILLE_ID = '${x.typeId}';`; }
  }
  exec(s);
}
function poser() {
  exec(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)`
    + ` VALUES ('${ID}', '${NOM}', '${NOM}', 'emplacement', 'enable', NOW(), NOW(), '${USER}', '1');`
    + `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID) VALUES `
    + TOUS.map((x) => `('${ID}', '${x.id}', ${x.rayon}, ${x.rayon}, 'enable', NOW(), NULL, 1, '', '${x.stockId}')`).join(',') + ';');
}

(async () => {
  ok('Jeu d\'essai : 8 produits avec réserve et 1 sans, sans trace du jour', AVEC.length === 8 && SANS.length === 1, AVEC.length + ' / ' + SANS.length);
  if (AVEC.length < 8 || SANS.length < 1) { process.exit(1); }
  retirer();
  poser();
  const stocksAvant = TOUS.map(stockDe);
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  const err = [], dialogues = [];
  p.on('pageerror', (e) => err.push(String(e.message)));
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  const posts = [];
  ctx.on('request', (r) => { if (/ligne\/maj-reserve/.test(r.url()) && r.method() === 'POST') { posts.push(r.postData()); } });
  const pdfTexte = async (declencher, motif, nom) => {
    const [rep] = await Promise.all([ctx.waitForEvent('response', { predicate: (r) => motif.test(r.url()), timeout: 30000 }).catch(() => null), declencher()]);
    if (!rep) { return null; }
    let corps = await rep.body().catch(() => null);
    if (!corps || corps.slice(0, 4).toString() !== '%PDF') { corps = await (await ctx.request.get(rep.url())).body(); }
    const f = path.join(TMP, nom); fs.writeFileSync(f, corps);
    for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
    return execFileSync('pdftotext', ['-raw', f, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
  };
  try {
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    const ouvrir = async (icone) => {
      await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('inventaire', {}));
      await p.waitForFunction(() => Ext.ComponentQuery.query('inventaire').length > 0, null, { timeout: 30000 });
      await p.waitForTimeout(2000);
      const champ = p.locator('input[placeholder^="Rechercher (libelle"]');
      await champ.click(); await champ.fill(ID); await p.keyboard.press('Enter');
      await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('inventaire')[0], st = g.getStore(); return !st.isLoading() && st.findExact('lg_INVENTAIRE_ID', id) >= 0; }, ID, { timeout: 30000 });
      await p.waitForTimeout(600);
      await p.evaluate(([id, t]) => { const g = Ext.ComponentQuery.query('inventaire')[0], r = g.getStore().getAt(g.getStore().findExact('lg_INVENTAIRE_ID', id));
        Array.from(g.getView().getNode(r).querySelectorAll('[data-qtip^="' + t + '"]')).find((e) => !e.classList.contains('x-hide-display')).id = 'e2e-ouvrir'; }, [ID, icone]);
      await p.click('#e2e-ouvrir');
      await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
      await p.waitForTimeout(1500);
    };
    await ouvrir('Ouvrir l');
    await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); g.down('pagingtoolbar') && g.getStore().pageSize < 20 && (g.getStore().pageSize = 20); });
    const vueLigne = (cip) => p.evaluate((c) => { const g = Ext.getCmp('gridpanelInventaireID'), st = g.getStore(), i = st.findExact('int_CIP', c);
      if (i < 0) { return null; } const r = st.getAt(i), n = g.getView().getNode(i), cols = g.headerCt.getGridColumns();
      const cel = (k) => { const c = cols.find((x) => x.itemId === k || x.dataIndex === k); const td = c && !c.isHidden() ? g.getView().getCell(r, c) : null; return td ? td.dom.textContent.replace(/\s+/g, ' ').trim() : null; };
      const bt = n ? n.querySelector('.inv-maj-bouton:not(.inv-reserve-creer)') : null; if (bt) { bt.id = 'e2e-maj-' + c; }
      const tdMaj = cols.find((x) => x.itemId === 'colMajReserve'), cMaj = tdMaj ? g.getView().getCell(r, tdMaj) : null;
      const bout = bt ? bt.getBoundingClientRect() : null, celR = cMaj ? cMaj.dom.getBoundingClientRect() : null;
      return { rappel: cel('colStockRappel'), maj: (cel('colMajReserve') || '').replace(/^✎\s*/, ''), boutonDansCellule: !bout || (bout.left >= celR.left && bout.right <= celR.right), compte: Number(r.get('int_NUMBER_AVAILABLE')), depart: Number(r.get('int_TAUX_MARQUE')), ecart: Number(r.get('int_QTE_SORTIE')),
        cellEcart: cel('int_QTE_SORTIE'), bouton: bt ? '#' + bt.id : null, bulleEcart: n && n.querySelector('.inv-cell-maj .inv-ecart-bulle') ? n.querySelector('.inv-cell-maj .inv-ecart-bulle').className : '' }; }, cip);
    const bulle = () => p.evaluate(() => { const b = document.getElementById('inv-bulle-commentaire'); if (!b || !b.classList.contains('inv-bulle-maj')) { return null; }
      return { machine: b.querySelector('.inv-maj-machine').textContent, apercu: b.querySelector('.inv-maj-apercu').textContent.replace(/\s+/g, ' ').trim(), msg: b.querySelector('.inv-bulle-msg').textContent,
        focus: document.activeElement && document.activeElement.className, rayon: b.querySelector('.inv-maj-rayon').value, reserve: b.querySelector('.inv-maj-reserve').value, comptee: b.querySelector('.inv-maj-comptee').value,
        ecartRouge: !!b.querySelector('.inv-maj-apercu .inv-ecart-manquant'), ecartVert: !!b.querySelector('.inv-maj-apercu .inv-ecart-surplus') }; });
    const saisie = () => p.evaluate(() => { const pl = Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor');
      return pl.activeEditor && pl.activeRecord ? { cip: pl.activeRecord.get('int_CIP'), col: pl.activeColumn.dataIndex, focus: document.activeElement === pl.activeEditor.field.inputEl.dom } : null; });
    const ouvrirBulle = async (x) => {
      const v = await vueLigne(x.cip);
      await p.click(v.bouton);
      const t = Date.now();
      await p.waitForFunction(() => { const b = document.getElementById('inv-bulle-commentaire'); return b && /^Machine/.test(b.querySelector('.inv-maj-machine').textContent); }, null, { timeout: 5000 });
      const d = Date.now() - t;
      /* rythme humain : on lit la bulle avant de taper (200 ms) */
      await p.waitForTimeout(200);
      return d;
    };
    const retourQuantite = async (x) => p.waitForFunction((c) => { const pl = Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor');
      return !document.getElementById('inv-bulle-commentaire') && pl.activeRecord && pl.activeRecord.get('int_CIP') === c && document.activeElement === pl.activeEditor.field.inputEl.dom; }, x.cip, { timeout: 5000 }).then(() => true).catch(() => false);

    /* ===== rappel et boutons ===== */
    const vues0 = {}; for (const x of TOUS) { vues0[x.cip] = await vueLigne(x.cip); }

    /* ===== seconde relecture Codex : ancienne cloture (JSP) pendant qu'un autre poste enregistre une MAJ ===== */
    /* E2E_SANS_COURSE_JSP=1 : seulement pour montrer l'echec des cas suivants sur un ancien WAR (l'ancienne cloture
     * JSP y clot l'inventaire et arrete le test) */
    if (!process.env.E2E_SANS_COURSE_JSP) {
    const ligneIdI = q(`SELECT lg_INVENTAIRE_FAMILLE_ID FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${I.id}'`);
    const vJ = tenirVerrou(`UPDATE t_inventaire_famille SET int_MAJ_QTE = 2, int_MAJ_RAYON_VU = ${I.rayon}, int_MAJ_RESERVE_VU = ${I.reserve}, int_NUMBER_INIT = ${I.rayon + 2},`
      + ` int_NUMBER = ${I.rayon + 2}, lg_USER_MAJ = '${USER}', dt_MAJ = NOW() WHERE lg_INVENTAIRE_FAMILLE_ID = ${ligneIdI};`, 3);
    await vJ.pris;
    const jspCourseP = p.evaluate(async (id) => { const r = await fetch('../webservices/stockmanagement/inventaire/ws_transactions.jsp?mode=cloturer&lg_INVENTAIRE_ID=' + encodeURIComponent(id), { method: 'POST' }); const t = await r.text(); return r.status + ' ' + t.length + ' ' + t.trim().slice(0, 300); }, ID);
    const attJ = await attenteConstatee();
    const codeJ = await vJ.fin;
    const jspCourse = await jspCourseP;
    ok('Cas JSP : l\'ancienne clôture a bien attendu le verrou de l\'autre poste (constaté en base), l\'autre poste a validé', attJ && codeJ === 0, JSON.stringify({ attJ, codeJ }));
    ok('Ancienne clôture (JSP) lancée pendant l\'enregistrement d\'une MAJ sur un autre poste : elle attend, voit la MAJ et refuse ; inventaire ouvert, MAJ intacte, aucun mouvement',
      q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === 'enable' && ligneBase(I).q === 2 && mouvements() === '' && (() => { try { const o = JSON.parse(jspCourse.replace(/^\d+ \d+ /, '')); return o.success === 0 && /MAJ de la r/.test(o.nombre) && !/effectu/.test(o.nombre); } catch (e) { return false; } })(), jspCourse + ' | ' + q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) + ' | ' + JSON.stringify(ligneBase(I)) + ' | ' + mouvements());
    exec(`UPDATE t_inventaire_famille SET int_MAJ_QTE = NULL, int_MAJ_RAYON_VU = NULL, int_MAJ_RESERVE_VU = NULL, int_NUMBER_INIT = ${I.rayon}, int_NUMBER = ${I.rayon}, lg_USER_MAJ = NULL, dt_MAJ = NULL WHERE lg_INVENTAIRE_FAMILLE_ID = ${ligneIdI};`);
    /* troisieme relecture : l'autre poste garde le verrou au-dela du delai d'attente SQL (50 s) : la cloture JSP echoue
     * et le dit (plus de « Cloture effectuee avec succes ») ; inventaire ouvert, aucun mouvement */
    const vT = tenirVerrou('', 56);
    await vT.pris;
    const jspDelai = await p.evaluate(async (id) => { const r = await fetch('../webservices/stockmanagement/inventaire/ws_transactions.jsp?mode=cloturer&lg_INVENTAIRE_ID=' + encodeURIComponent(id), { method: 'POST' }); return (await r.text()).trim().slice(0, 300); }, ID);
    const codeT = await vT.fin;
    ok('Ancienne clôture (JSP) dont le verrou n\'est pas obtenu dans le délai : échec annoncé (success 0, motif), inventaire ouvert, aucun mouvement',
      codeT === 0 && (() => { try { const o = JSON.parse(jspDelai); return o.success === 0 && /impossible/.test(o.nombre) && !/effectu/.test(o.nombre); } catch (e) { return false; } })()
      && q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === 'enable' && mouvements() === '', jspDelai);
    }
    ok('Colonne « Stock réserve » = réserve en base pour chaque produit, vide sans réserve', AVEC.every((x) => vues0[x.cip].rappel === String(x.reserve)) && vues0[H.cip].rappel === '',
      JSON.stringify(TOUS.map((x) => [x.cip, x.reserve, vues0[x.cip] && vues0[x.cip].rappel])));
    ok('Bouton ⇅ MAJ sur les 8 produits avec réserve, aucun sur le produit sans réserve', AVEC.every((x) => !!vues0[x.cip].bouton) && !vues0[H.cip].bouton, JSON.stringify(TOUS.map((x) => !!vues0[x.cip].bouton)));

    /* ===== A : vers le rayon (+6) et reserve comptee (−3) ===== */
    const delaiA = await ouvrirBulle(A);
    const bA0 = await bulle();
    ok('Bulle A : stock relu en moins d\'une seconde (rayon, réserve, total), curseur dans « Nouveau rayon »',
      delaiA < 1000 && bA0.machine.replace(/\s+/g, ' ') === `Machine : rayon ${A.rayon} · réserve ${A.reserve} · total ${A.rayon + A.reserve}` && /inv-maj-rayon/.test(bA0.focus), JSON.stringify({ delaiA, bA0 }));
    await p.keyboard.type(String(A.rayon + 6));
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    await p.keyboard.type(String(A.reserve - 6 - 3));
    const bA = await bulle();
    ok('Bulle A : aperçu rayon après, réserve déduite, réserve comptée, écart −3 en bulle rouge',
      bA.apercu === `Rayon après ${A.rayon + 6} · réserve déduite ${A.reserve - 6} · réserve comptée ${A.reserve - 9} · écart réserve −3` && bA.ecartRouge, JSON.stringify(bA));
    const nA = posts.length;
    await p.keyboard.press('Enter');
    const retA = await retourQuantite(A);
    await p.waitForTimeout(300);
    const vA = await vueLigne(A.cip), lA = ligneBase(A);
    ok('Entrée : MAJ enregistrée, bulle fermée, retour à la quantité de la ligne A', retA && posts.length === nA + 1, JSON.stringify({ retA, posts: posts.length - nA, s: await saisie() }));
    ok('A : quantité comptée et stock de départ = rayon après MAJ, écart rayon 0 (écran = base)',
      lA.compte === A.rayon + 6 && lA.depart === A.rayon + 6 && lA.q === 6 && lA.rc === A.reserve - 9 && lA.auteur === USER && Number(lA.rayonVu) === A.rayon && Number(lA.reserveVu) === A.reserve
      && vA.compte === lA.compte && vA.depart === lA.depart && vA.ecart === 0, JSON.stringify({ lA, vA }));
    ok('A : la ligne affiche « MAJ : 16 / 14 · réserve comptée 11 (−3) », écart en bulle rouge',
      vA.maj.startsWith(`MAJ : ${A.rayon + 6} / ${A.reserve - 6} · réserve comptée ${A.reserve - 9} −3`) && /inv-ecart-manquant/.test(vA.bulleEcart), JSON.stringify(vA));
    /* la saisie continue : Entree sur la quantite (inchangee) */
    await p.keyboard.press('Escape');

    /* ===== reponse lente du serveur : la saisie commencee n'est pas ecrasee (contre-verification) ===== */
    await p.route('**/api/v1/inventaire/ligne/maj-reserve?**', async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
    await p.click((await vueLigne(A.cip)).bouton);
    await p.waitForFunction(() => !!document.getElementById('inv-bulle-commentaire'), null, { timeout: 5000 });
    await p.waitForTimeout(350);
    await p.keyboard.press('Control+a'); await p.keyboard.type(String(A.rayon + 1));
    await p.waitForFunction(() => { const b = document.getElementById('inv-bulle-commentaire'); return b && /^Machine/.test(b.querySelector('.inv-maj-machine').textContent); }, null, { timeout: 5000 });
    await p.waitForTimeout(100);
    const bLent = await bulle();
    await p.unroute('**/api/v1/inventaire/ligne/maj-reserve?**');
    await p.keyboard.press('Escape'); await retourQuantite(A); await p.keyboard.press('Escape');
    ok('Réponse lente du serveur : la saisie commencée dans la bulle est gardée, Échap n\'enregistre rien', bLent && bLent.rayon === String(A.rayon + 1) && ligneBase(A).q === 6, JSON.stringify({ bLent, l: ligneBase(A) }));
    /* seconde relecture : rayon seul modifie avant la reponse lente, puis Entree : la reserve comptee enregistree reste */
    const lente = async () => { await p.route('**/api/v1/inventaire/ligne/maj-reserve?**', async (route) => { await new Promise((r) => setTimeout(r, 900)); await route.continue(); });
      await p.click((await vueLigne(A.cip)).bouton); await p.waitForFunction(() => !!document.getElementById('inv-bulle-commentaire'), null, { timeout: 5000 }); await p.waitForTimeout(350); };
    const finLente = async () => { await p.waitForFunction(() => { const b = document.getElementById('inv-bulle-commentaire'); return b && /^Machine/.test(b.querySelector('.inv-maj-machine').textContent); }, null, { timeout: 5000 });
      await p.waitForTimeout(100); await p.unroute('**/api/v1/inventaire/ligne/maj-reserve?**'); };
    await lente(); await p.keyboard.type(String(A.rayon + 5)); await finLente();
    const nL1 = posts.length; await p.keyboard.press('Enter'); await retourQuantite(A); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    const lL1 = ligneBase(A);
    ok('Réponse lente, rayon seul modifié puis Entrée : transfert +5 enregistré, réserve comptée enregistrée conservée (envoi et base)', lL1.q === 5 && lL1.rc === A.reserve - 9
      && posts.slice(nL1).some((x) => JSON.parse(x).reserveComptee === A.reserve - 9), JSON.stringify({ lL1, envoi: posts.slice(nL1) }));
    /* et l'inverse : reserve comptee seule modifiee, le transfert enregistre reste */
    await lente(); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.type(String(A.reserve - 8)); await finLente();
    await p.keyboard.press('Enter'); await retourQuantite(A); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    const lL2 = ligneBase(A);
    ok('Réponse lente, réserve comptée seule modifiée puis Entrée : transfert +5 conservé, réserve comptée remplacée', lL2.q === 5 && lL2.rc === A.reserve - 8, JSON.stringify(lL2));
    /* retour a la saisie de A (+6, reserve comptee −3) pour la suite */
    await ouvrirBulle(A); await p.keyboard.press('Control+a'); await p.keyboard.type(String(A.rayon + 6));
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Control+a'); await p.keyboard.type(String(A.reserve - 9));
    await p.keyboard.press('Enter'); await retourQuantite(A); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    const remisA = () => { const l = ligneBase(A); return l.q === 6 && l.rc === A.reserve - 9 && l.compte === A.rayon + 6; };
    for (let i = 0; i < 15 && !remisA(); i++) { await p.waitForTimeout(200); }
    ok('A remis à +6 / réserve comptée −3 par la bulle', remisA(), JSON.stringify({ l: ligneBase(A), A: [A.rayon, A.reserve], envoi: posts.slice(-2) }));

    /* ===== B : vers la reserve (+2 en reserve), sans reserve comptee ===== */
    await ouvrirBulle(B);
    await p.keyboard.press('Tab');
    await p.keyboard.type(String(B.reserve + 2));
    const bB = await bulle();
    ok('Bulle B : réserve saisie, rayon déduit (total inchangé)', bB.apercu === `Rayon après ${B.rayon - 2} · réserve déduite ${B.reserve + 2}` && bB.rayon === '', JSON.stringify(bB));
    await p.keyboard.press('Enter'); await retourQuantite(B); await p.waitForTimeout(300);
    const lB = ligneBase(B), vB = await vueLigne(B.cip);
    ok('B : transfert vers la réserve (−2), compté = départ = rayon − 2, ligne « MAJ : a / b »', lB.q === -2 && lB.compte === B.rayon - 2 && lB.depart === B.rayon - 2 && lB.rc === null && vB.maj.startsWith(`MAJ : ${B.rayon - 2} / ${B.reserve + 2}`) && vB.maj.indexOf('comptée') < 0, JSON.stringify({ lB, vB }));
    await p.keyboard.press('Escape');

    /* ===== C : reserve comptee seule (+1) : le comptage ne bouge pas ===== */
    await ouvrirBulle(C);
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    await p.keyboard.type(String(C.reserve + 1));
    const bC = await bulle();
    await p.keyboard.press('Enter'); await retourQuantite(C); await p.waitForTimeout(300);
    const lC = ligneBase(C), vC = await vueLigne(C.cip);
    ok('C : réserve comptée seule : aucun transfert, comptage et départ inchangés, écart +1 en bulle verte',
      bC.ecartVert && lC.q === 0 && lC.rc === C.reserve + 1 && lC.compte === C.rayon && lC.depart === C.rayon && vC.maj.startsWith(`Réserve comptée ${C.reserve + 1} +1`) && /inv-ecart-surplus/.test(vC.bulleEcart), JSON.stringify({ bC, lC, vC }));
    await p.keyboard.press('Escape');

    /* ===== D : plusieurs modifications avant la cloture ===== */
    await ouvrirBulle(D); await p.keyboard.type(String(D.rayon + 1)); await p.keyboard.press('Enter'); await retourQuantite(D); await p.keyboard.press('Escape');
    await ouvrirBulle(D);
    const bD1 = await bulle();
    ok('D : la bulle rouverte reprend la MAJ saisie (rayon après), le stock de départ hors MAJ', bD1.rayon === String(D.rayon + 1) && bD1.machine.indexOf(`rayon ${D.rayon} `) >= 0, JSON.stringify(bD1));
    await p.keyboard.press('Control+a'); await p.keyboard.type(String(D.rayon + 3));
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.type(String(D.reserve - 3));
    await p.keyboard.press('Enter'); await retourQuantite(D); await p.keyboard.press('Escape');
    await ouvrirBulle(D);
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Control+a'); await p.keyboard.type(String(D.reserve - 3 + 2));
    await p.keyboard.press('Enter'); await retourQuantite(D); await p.waitForTimeout(300);
    const lD = ligneBase(D), vD = await vueLigne(D.cip);
    ok('D : trois saisies, la dernière fait foi (transfert +3, réserve comptée → écart +2), compté = départ = rayon + 3 ; libellé long : le crayon reste dans la cellule',
      lD.q === 3 && lD.rc === D.reserve - 1 && lD.compte === D.rayon + 3 && lD.depart === D.rayon + 3 && vD.boutonDansCellule && vD.maj.startsWith(`MAJ : ${D.rayon + 3} / ${D.reserve - 3} · réserve comptée ${D.reserve - 1} +2`), JSON.stringify({ lD, vD }));
    await p.keyboard.press('Escape');

    /* ===== E : MAJ (+2), puis une vente pendant l'inventaire (rayon machine − 1) ===== */
    await ouvrirBulle(E); await p.keyboard.type(String(E.rayon + 2)); await p.keyboard.press('Enter'); await retourQuantite(E); await p.keyboard.press('Escape');
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = int_NUMBER_AVAILABLE - 1, int_NUMBER = int_NUMBER - 1 WHERE lg_FAMILLE_STOCK_ID = '${E.stockId}';`
      + (E.type1 !== null ? `UPDATE t_type_stock_famille SET int_NUMBER = int_NUMBER - 1 WHERE lg_FAMILLE_ID = '${E.id}' AND lg_TYPE_STOCK_ID = '1' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable';` : ''));

    /* ===== seconde relecture Codex : « Actualiser le stock » et versement arrives pendant une cloture ===== */
    const lE0 = ligneBase(E);
    let verC = tenirVerrou(`UPDATE t_inventaire SET str_STATUT = 'is_Closed' WHERE lg_INVENTAIRE_ID = '${ID}';`, 3);
    await verC.pris;
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('button').find((x) => x.text === 'Actualiser le stock' && x.isVisible()).getEl().dom.id));
    const attA = await attenteConstatee();
    const codeA = await verC.fin;
    ok('Cas « Actualiser » : la requête a attendu le verrou de la clôture (constaté en base), l\'autre poste a validé', attA && codeA === 0, JSON.stringify({ attA, codeA }));
    await p.waitForFunction(() => !Ext.MessageBox.isVisible() || /Actualis|clôtur|Erreur/.test(Ext.MessageBox.msg ? Ext.MessageBox.msg.getEl().dom.textContent : ''), null, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(500);
    const msgAct = await p.evaluate(() => Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.textContent : '');
    await p.evaluate(() => { if (Ext.MessageBox.isVisible()) { Ext.MessageBox.close(); } });
    const lE1 = ligneBase(E);
    ok('« Actualiser le stock » pendant une clôture : il attend, la voit close, ne réécrit pas le stock de départ (E garde rayon + 2), message clair',
      lE1.depart === lE0.depart && lE1.depart === E.rayon + 2 && /clôturé/.test(msgAct), JSON.stringify({ lE0, lE1, msgAct }));
    exec(`UPDATE t_inventaire SET str_STATUT = 'enable' WHERE lg_INVENTAIRE_ID = '${ID}';`);
    verC = tenirVerrou(`UPDATE t_inventaire SET str_STATUT = 'is_Closed' WHERE lg_INVENTAIRE_ID = '${ID}';`, 3);
    await verC.pris;
    const versP = p.evaluate(async ([id, cip]) => { const r = await fetch('../api/v1/inventaire/' + encodeURIComponent(id) + '/versement', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cle: 'zze2e-majres-' + Date.now(), mode: 'remplacer', lignes: [{ code: cip, quantite: 99 }] }) }); return [r.status, (await r.text()).slice(0, 200)]; }, [ID, E.cip]);
    const attV = await attenteConstatee();
    const codeV = await verC.fin;
    const vers = await versP;
    ok('Cas versement : la requête a attendu le verrou de la clôture (constaté en base), l\'autre poste a validé', attV && codeV === 0, JSON.stringify({ attV, codeV }));
    ok('Versement de quantités pendant une clôture : il attend, la voit close, refuse (409), rien n\'est écrit', vers[0] === 409 && ligneBase(E).compte === lE0.compte, JSON.stringify({ vers, l: ligneBase(E) }));
    exec(`UPDATE t_inventaire SET str_STATUT = 'enable' WHERE lg_INVENTAIRE_ID = '${ID}';`);

    /* ===== F : MAJ puis retrait (tous les champs vides), puis quantite saisie au rayon de depart ===== */
    await ouvrirBulle(F); await p.keyboard.type(String(F.rayon + 5)); await p.keyboard.press('Enter'); await retourQuantite(F); await p.keyboard.press('Escape');
    await ouvrirBulle(F); await p.keyboard.press('Control+a'); await p.keyboard.press('Backspace');
    const bF = await bulle(), nF = posts.length;
    await p.keyboard.press('Enter'); await retourQuantite(F); await p.waitForTimeout(300);
    const lF = ligneBase(F), vF = await vueLigne(F.cip);
    ok('F : MAJ retirée : plus de transfert, stock de départ revenu au rayon, la ligne n\'affiche plus de MAJ', lF.q === null && lF.depart === F.rayon && vF.maj === '⇅ MAJ', JSON.stringify({ bF, envoi: posts.slice(nF), lF, vF }));
    await p.keyboard.press('Control+a'); await p.keyboard.type(String(F.rayon)); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    ok('F : quantité recomptée au rayon de départ, écart 0', ligneBase(F).compte === F.rayon, JSON.stringify(ligneBase(F)));

    /* ===== G : Echap (rien), MAJ +4, puis quantite corrigee a la main (ecart rayon −1) ===== */
    await ouvrirBulle(G); await p.keyboard.type(String(G.rayon + 9));
    const bG0 = await bulle();
    const nG = posts.length;
    await p.keyboard.press('Escape');
    const retG = await retourQuantite(G);
    ok('Échap : bulle fermée, rien d\'enregistré, retour à la quantité de la ligne', retG && bG0.rayon === String(G.rayon + 9) && posts.length === nG && ligneBase(G).q === null, JSON.stringify({ retG, bG0, s: await saisie(), l: ligneBase(G) }));
    await p.keyboard.press('Escape');
    await ouvrirBulle(G); await p.keyboard.type(String(G.rayon + 4)); await p.keyboard.press('Enter'); await retourQuantite(G);
    await p.keyboard.press('Control+a'); await p.keyboard.type(String(G.rayon + 3)); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    const lG = ligneBase(G), vG = await vueLigne(G.cip);
    ok('G : quantité corrigée après la MAJ : compté rayon + 3, départ rayon + 4, écart rayon −1 (écran = base)', lG.q === 4 && lG.compte === G.rayon + 3 && lG.depart === G.rayon + 4 && vG.ecart === -1, JSON.stringify({ lG, vG }));
    /* une reserve comptee ajoutee ensuite ne remet pas le comptage au rayon apres MAJ */
    ok('Saisie de valeurs invalides refusée par le serveur (rayon au-delà du total : 422)', await p.evaluate(async ([id, r]) => { const rep = await fetch('../api/v1/inventaire/ligne/maj-reserve', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lg_INVENTAIRE_FAMILLE_ID: id, rayon: r }) }); return rep.status; }, [q(`SELECT lg_INVENTAIRE_FAMILLE_ID FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${G.id}'`), G.rayon + G.reserve + 1]) === 422);
    ok('Produit sans réserve : le serveur refuse la MAJ (422)', await p.evaluate(async (id) => (await fetch('../api/v1/inventaire/ligne/maj-reserve', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lg_INVENTAIRE_FAMILLE_ID: id, rayon: 1 }) })).status, q(`SELECT lg_INVENTAIRE_FAMILLE_ID FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${H.id}'`)) === 422);

    /* ===== avant la cloture : rien n'a bouge en stock ===== */
    const stocksSaisie = TOUS.map(stockDe);
    const attenduSaisie = TOUS.map((x, i) => x === E ? (E.rayon - 1) + '/' + E.reserve : stocksAvant[i]);
    ok('Avant la clôture : aucun stock modifié (seule la vente simulée de E), aucun mouvement de réserve, aucune MAJ rapide',
      JSON.stringify(stocksSaisie) === JSON.stringify(attenduSaisie) && mouvements() === '' && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE lg_INVENTAIRE_ID = '${ID}'`) === '0', JSON.stringify({ stocksSaisie, attenduSaisie, m: mouvements() }));

    /* ===== rapport avant la cloture : = ecran = base ===== */
    const rapport0 = await pdfTexte(() => p.click('#btn_print_maj_reserve'), /maj-reserve\/pdf/, 'e2e-maj-reserve-avant.pdf');
    const attendus0 = [[A, A.rayon, A.reserve, A.rayon + 6, A.reserve - 6, A.reserve - 9, '-3'], [B, B.rayon, B.reserve, B.rayon - 2, B.reserve + 2, '', ''],
      [C, C.rayon, C.reserve, C.rayon, C.reserve, C.reserve + 1, '+1'], [D, D.rayon, D.reserve, D.rayon + 3, D.reserve - 3, D.reserve - 1, '+2'],
      [E, E.rayon, E.reserve, E.rayon + 2, E.reserve - 2, '', ''], [G, G.rayon, G.reserve, G.rayon + 4, G.reserve - 4, '', '']];
    const dans = (t, a) => { const [x, ...v] = a; const nums = v.filter((y) => y !== '').join(' '); return t && new RegExp(x.cip + ' .*?' + nums.replace(/[+]/g, '\\+')).test(t); };
    ok('Rapport des MAJ (avant clôture) : une ligne par MAJ, valeurs = écran = base, F (retirée) et H absents, total',
      rapport0 && attendus0.every((a) => dans(rapport0, a)) && rapport0.indexOf(F.cip) < 0 && rapport0.indexOf(H.cip) < 0 && /rien n.est encore appliqué/.test(rapport0) && /Lignes Vers le rayon Vers la réserve Écart réserve 6 /.test(rapport0),
      rapport0 ? rapport0.slice(0, 900) : 'pas de PDF');

    /* ===== ancienne cloture (JSP, procedure stockee) : refusee, elle perdrait les MAJ (contre-verification) ===== */
    const jsp = await p.evaluate(async (id) => { const r = await fetch('../webservices/stockmanagement/inventaire/ws_transactions.jsp?mode=cloturer&lg_INVENTAIRE_ID=' + encodeURIComponent(id), { method: 'POST' }); return r.status + ' ' + (await r.text()).slice(0, 200); }, ID);
    ok('Ancienne clôture (JSP) refusée : inventaire toujours ouvert, aucun stock ni mouvement', q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === 'enable' && mouvements() === ''
      && JSON.stringify(TOUS.map(stockDe)) === JSON.stringify(attenduSaisie), JSON.stringify({ jsp: jsp.trim().slice(0, 200), statut: q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`), m: mouvements(), stocks: TOUS.map(stockDe), attenduSaisie }));

    /* ===== I : MAJ enregistree par un autre poste PENDANT que la cloture attend son verrou (contre-verification) =====
     * l'autre poste tient le verrou de l'inventaire, ecrit la MAJ de I (+2 vers le rayon), puis valide 4 s plus tard */
    const ligneI = q(`SELECT lg_INVENTAIRE_FAMILLE_ID FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${I.id}'`);
    const verI = tenirVerrou(`UPDATE t_inventaire_famille SET int_MAJ_QTE = 2, int_MAJ_RAYON_VU = ${I.rayon}, int_MAJ_RESERVE_VU = ${I.reserve}, int_NUMBER_INIT = ${I.rayon + 2}, int_NUMBER = ${I.rayon + 2},`
      + ` lg_USER_MAJ = '${USER}', dt_MAJ = NOW() WHERE lg_INVENTAIRE_FAMILLE_ID = ${ligneI};`, 6);
    await verI.pris;

    /* ===== cloture par l'ecran ===== */
    await p.keyboard.press('Escape');
    await p.evaluate(() => { Ext.getCmp('btn_loturer').getEl().dom.scrollIntoView({ block: 'center' }); });
    await p.click('#' + await p.evaluate(() => Ext.getCmp('btn_loturer').getEl().dom.id));
    await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 10000 });
    await p.click('#' + await p.evaluate(() => Ext.MessageBox.down('button[itemId=yes]').getEl().dom.id));
    const attI = await attenteConstatee();
    await p.waitForFunction(() => { const r = Ext.ComponentQuery.query('window#recapCloture')[0]; return r && r.isVisible(); }, null, { timeout: 60000 });
    await p.evaluate(() => { const w = Ext.ComponentQuery.query('window#recapCloture')[0]; if (w) { w.close(); } });
    const codeI = await verI.fin;
    ok('Cas I : la clôture a attendu le verrou de l\'autre poste (constaté en base), l\'autre poste a validé', attI && codeI === 0, JSON.stringify({ attI, codeI }));
    ok('Inventaire clos', q(`SELECT str_STATUT FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === 'is_Closed');

    const attendus = { [A.cip]: [A.rayon + 6, A.reserve - 9], [B.cip]: [B.rayon - 2, B.reserve + 2], [C.cip]: [C.rayon, C.reserve + 1], [D.cip]: [D.rayon + 3, D.reserve - 1],
      [E.cip]: [E.rayon - 1 + 2, E.reserve - 2], [F.cip]: [F.rayon, F.reserve], [G.cip]: [G.rayon + 3, G.reserve - 4], [H.cip]: [H.rayon, '-'], [I.cip]: [I.rayon + 2, I.reserve - 2] };
    const apres = {}; TOUS.forEach((x) => { apres[x.cip] = stockDe(x); });
    ok('Stocks après clôture : rayon et réserve attendus pour les 9 produits (I : MAJ enregistrée pendant l\'attente de la clôture, appliquée)', TOUS.every((x) => apres[x.cip] === attendus[x.cip].join('/')), JSON.stringify({ apres, attendus }));
    const ecartsReserve = { [A.cip]: -3, [C.cip]: 1, [D.cip]: 2 }, ecartsRayon = { [G.cip]: -1 }, vente = { [E.cip]: -1 };
    ok('Bilan : rayon après + réserve après = avant + écart réserve + écart rayon (+ vente) pour chaque produit', AVEC.every((x) => {
      const [r, s] = apres[x.cip].split('/').map(Number); return r + s === x.rayon + x.reserve + (ecartsReserve[x.cip] || 0) + (ecartsRayon[x.cip] || 0) + (vente[x.cip] || 0); }), JSON.stringify(apres));
    const m = mouvements();
    const attendusM = [
      [A.cip, 'AJUSTEMENT', 3, A.rayon + 6, A.reserve - 6, A.rayon + 6, A.reserve - 9, 'INVENTAIRE'], [A.cip, 'REASSORT', 6, A.rayon, A.reserve, A.rayon + 6, A.reserve - 6, 'MAJ_RAPIDE'],
      [B.cip, 'ASSORT', 2, B.rayon, B.reserve, B.rayon - 2, B.reserve + 2, 'MAJ_RAPIDE'],
      [C.cip, 'AJUSTEMENT', 1, C.rayon, C.reserve, C.rayon, C.reserve + 1, 'INVENTAIRE'],
      [D.cip, 'AJUSTEMENT', 2, D.rayon + 3, D.reserve - 3, D.rayon + 3, D.reserve - 1, 'INVENTAIRE'], [D.cip, 'REASSORT', 3, D.rayon, D.reserve, D.rayon + 3, D.reserve - 3, 'MAJ_RAPIDE'],
      [E.cip, 'REASSORT', 2, E.rayon - 1, E.reserve, E.rayon + 1, E.reserve - 2, 'MAJ_RAPIDE'],
      [G.cip, 'REASSORT', 4, G.rayon, G.reserve, G.rayon + 4, G.reserve - 4, 'MAJ_RAPIDE'],
      [I.cip, 'REASSORT', 2, I.rayon, I.reserve, I.rayon + 2, I.reserve - 2, 'MAJ_RAPIDE']].map((x) => x.join('/'));
    const mListe = m.split(' ; ').filter(Boolean);
    ok('Mouvements de réserve : un MAJ_RAPIDE par transfert, un AJUSTEMENT (inventaire) par écart de réserve, avant / après justes, rien d\'autre',
      mListe.length === attendusM.length && attendusM.every((x) => mListe.indexOf(x) >= 0), JSON.stringify({ mListe, attendusM }));
    ok('Chaîne des mouvements : la réserve après la MAJ est la réserve avant l\'ajustement (A, D)', [A, D].every((x) => {
      const l = mListe.filter((y) => y.startsWith(x.cip + '/')); const maj = l.find((y) => /REASSORT/.test(y)).split('/'), aj = l.find((y) => /AJUSTEMENT/.test(y)).split('/');
      return maj[5] === aj[3] && maj[6] === aj[4]; }), JSON.stringify(mListe));
    const majs = q(`SELECT CONCAT_WS('|', id, statut, lg_USER_ID, DATE_FORMAT(dt_CREATED, '%d/%m/%Y %H:%i')) FROM maj_rapide_reserve WHERE lg_INVENTAIRE_ID = '${ID}'`).split('\n').filter(Boolean);
    const majId = majs.length ? majs[0].split('|')[0] : '0';
    const lignesMaj = q(`SELECT CONCAT_WS('/', f.int_CIP, l.int_RAYON_VU, l.int_RESERVE_VU, l.int_RAYON, l.int_RESERVE, l.statut, IF(l.lg_MOUVEMENT_ID IS NULL, 'sans', 'mvt'), IF(l.lg_INVENTAIRE_FAMILLE_ID IS NULL, 'sans', 'ligne'))`
      + ` FROM maj_rapide_reserve_ligne l JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID WHERE l.maj_id = ${majId} ORDER BY f.int_CIP`).split('\n').filter(Boolean);
    ok('Une seule MAJ rapide « Inventaire X » (validée), une ligne par transfert (6), chacune avec son mouvement et sa ligne d\'inventaire',
      majs.length === 1 && majs[0].split('|')[1] === 'VALIDEE' && lignesMaj.length === 6 && lignesMaj.every((x) => /\/VALIDEE\/mvt\/ligne$/.test(x))
      && lignesMaj.indexOf([A.cip, A.rayon, A.reserve, A.rayon + 6, A.reserve - 6].join('/') + '/VALIDEE/mvt/ligne') >= 0, JSON.stringify({ majs, lignesMaj }));
    ok('Écart de réserve figé sur les lignes (A −3, C +1, D +2)', ligneBase(A).ecart === -3 && ligneBase(C).ecart === 1 && ligneBase(D).ecart === 2 && ligneBase(B).ecart === null, JSON.stringify([ligneBase(A), ligneBase(C), ligneBase(D)]));
    const hist = q(`SELECT COUNT(*) FROM HMvtProduit WHERE pkey IN (SELECT CAST(lg_INVENTAIRE_FAMILLE_ID AS CHAR) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}')`);
    const hG = q(`SELECT CONCAT(qteDebut, '/', qteFinale) FROM HMvtProduit WHERE pkey = (SELECT CAST(lg_INVENTAIRE_FAMILLE_ID AS CHAR) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${G.id}')`);
    ok('Inventaire du rayon comme avant : historique pour les 9 lignes, G de rayon + 4 (après MAJ) à rayon + 3', hist === '9' && hG === (G.rayon + 4) + '/' + (G.rayon + 3), hist + ' ; ' + hG);

    const versions = [A, B, I].map((x) => Number(q(`SELECT IFNULL(VERSION, 0) FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID = '${x.stockId}'`)) - Number(x.version));
    ok('Version JPA du stock rayon avancée par la MAJ appliquée (A, B, I) : un écrivain qui l\'a lue avant la clôture ne peut plus l\'écraser', versions.every((v) => v >= 1), JSON.stringify(versions));

    /* ===== rapport apres la cloture : valeurs appliquees = base ===== */
    const rapport1 = await pdfTexte(() => p.click('#btn_print_maj_reserve'), /maj-reserve\/pdf/, 'e2e-maj-reserve-apres.pdf');
    ok('Rapport après clôture : valeurs appliquées (E avant = rayon après la vente), écarts figés',
      rapport1 && /clôturé, valeurs appliquées/.test(rapport1) && dans(rapport1, [E, E.rayon - 1, E.reserve, E.rayon + 1, E.reserve - 2]) && dans(rapport1, [A, A.rayon, A.reserve, A.rayon + 6, A.reserve - 6, A.reserve - 9, '-3']),
      rapport1 ? rapport1.slice(0, 900) : 'pas de PDF');
    /* ===== liste des ecarts imprimee : colonne « Écart réserve » ===== */
    const ecarts = await p.evaluate(async (id) => { const r = await fetch('../api/v1/inventaire/ecarts/pdf?lg_INVENTAIRE_ID=' + encodeURIComponent(id) + '&showStock=true&showReserve=false');
      const a = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return btoa(s); }, ID);
    const fe = path.join(TMP, 'e2e-maj-reserve-ecarts.pdf'); fs.writeFileSync(fe, Buffer.from(ecarts, 'base64'));
    const te = execFileSync('pdftotext', ['-raw', fe, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
    ok('Liste des écarts imprimée : colonne « Écart réserve », A −3, C +1, D +2 et G (écart rayon −1) présents, B absent',
      /Écart réserve/.test(te) && [A, C, D, G].every((x) => te.indexOf(x.cip) >= 0) && te.indexOf(B.cip) < 0, te.slice(0, 900));

    /* ===== menu MAJ rapides : badge, annulation refusee ===== */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('reservemanager', 'Gestion des reserves', ''));
    await p.waitForFunction(() => !!Ext.getCmp('reservemanagerID') && !!Ext.getCmp('reservemanagerID').down('#ongletMajRapide') && !!Ext.getCmp('reservemanagerID').down('#ongletMajRapide').tab, null, { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletMajRapide').tab.getId()));
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('#mlListe')[0]; return g && !g.getStore().isLoading() && g.getStore().findExact('id', Number(id)) >= 0; }, majId, { timeout: 30000 }).catch(() => null);
    const menu = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('#mlListe')[0], st = g.getStore(), i = st.findExact('id', Number(id)); if (i < 0) { return null; }
      const n = g.getView().getNode(i), bd = n.querySelector('.ml-badge-inventaire'); n.id = n.id || 'e2e-ml-ligne'; return { badge: bd ? bd.textContent : '', ligne: '#' + n.id }; }, majId);
    const dtMaj = majs.length ? majs[0].split('|')[3] : '';
    ok('Menu MAJ rapides : badge « Inventaire « X », clôturé le … à … » (date et heure = base)', menu && menu.badge === `Inventaire « ${NOM} », clôturé le ${dtMaj.slice(0, 10)} à ${dtMaj.slice(11, 16)}`, JSON.stringify({ menu, dtMaj }));
    if (menu) { await p.click(menu.ligne + ' td:nth-child(3)'); await p.waitForTimeout(400); }
    const annuler = await p.evaluate(() => { const b = Ext.ComponentQuery.query('#mlAnnuler')[0]; return { visible: b.isVisible(), desactive: b.isDisabled() }; });
    const refusAnnul = await p.evaluate(async (id) => { const r = await fetch('../api/v1/reserve/maj-rapides/' + id + '/annuler', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); return r.json(); }, majId);
    ok('La MAJ « Inventaire X » ne s\'annule pas : bouton désactivé, le serveur refuse, rien n\'est défait',
      (!annuler.visible || annuler.desactive) && refusAnnul.success === false && /clôture de l.inventaire/.test(refusAnnul.msg || refusAnnul.message || '') && mouvements() === m,
      JSON.stringify({ annuler, refusAnnul }));

    /* ===== suivi mouvement article complet de A : = base ===== */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('monitoringarticlecomplet', 'Suivi mouvement article complet', ''));
    await p.waitForFunction(() => Ext.ComponentQuery.query('monitoringarticlecomplet #query').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    const idChamp = await p.evaluate(() => Ext.ComponentQuery.query('monitoringarticlecomplet #query')[0].inputEl.dom.id);
    await p.click('#' + idChamp); await p.fill('#' + idChamp, A.cip);
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('monitoringarticlecomplet #rechercher')[0].getEl().dom.id));
    await p.waitForFunction((cip) => { const g = Ext.ComponentQuery.query('monitoringarticlecomplet gridpanel')[0], st = g.getStore(); return !st.isLoading() && st.findBy((r) => String(r.get('cip')) === cip) >= 0; }, A.cip, { timeout: 60000 }).catch(() => null);
    const suivi = await p.evaluate((cip) => { const g = Ext.ComponentQuery.query('monitoringarticlecomplet gridpanel')[0], st = g.getStore(), i = st.findBy((r) => String(r.get('cip')) === cip);
      return i < 0 ? null : st.getAt(i).getData(); }, A.cip);
    ok('Suivi mouvement article complet (A) : stock rayon et réserve = base, ajustement de réserve −3', suivi && Number(suivi.currentStock) === A.rayon + 6 && Number(suivi.currentStockReserve) === A.reserve - 9 && Number(suivi.qtyAjustReserve) === -3,
      JSON.stringify(suivi).slice(0, 600));

    /* ===== consultation ===== */
    await ouvrir('Consulter');
    const vCons = await vueLigne(A.cip), vConsE = await vueLigne(E.cip);
    ok('Consultation : la ligne E affiche les valeurs appliquées, comme le rapport (rayon après la vente + 2)', vConsE && vConsE.maj === `MAJ : ${E.rayon + 1} / ${E.reserve - 2}`, JSON.stringify(vConsE));
    ok('Consultation : la ligne garde « MAJ : … · réserve comptée … (−3) », aucun bouton', vCons && vCons.maj.startsWith(`MAJ : ${A.rayon + 6} / ${A.reserve - 6} · réserve comptée ${A.reserve - 9} −3`) && !vCons.bouton
      && (await p.evaluate(() => document.querySelectorAll('#gridpanelInventaireID .inv-maj-bouton').length)) === 0, JSON.stringify(vCons));
    const refus = await p.evaluate(async (id) => { const r = await fetch('../api/v1/inventaire/ligne/maj-reserve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lg_INVENTAIRE_FAMILLE_ID: id, rayon: 1 }) });
      return [r.status, (await r.json()).errors]; }, q(`SELECT lg_INVENTAIRE_FAMILLE_ID FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${A.id}'`));
    ok('Inventaire clos : le serveur refuse la MAJ (409), rien ne change', refus[0] === 409 && /clôturé/.test(refus[1]) && ligneBase(A).q === 6, JSON.stringify({ refus, l: ligneBase(A) }));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', err.length === 0 && dialogues.length === 0, JSON.stringify({ err, dialogues }));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    await b.close();
    retirer();
    const fin = TOUS.map(stockDe);
    ok('Données retirées, stocks remis à l\'identique', q(`SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === '0' && JSON.stringify(fin) === JSON.stringify(stocksAvant) && mouvements() === ''
      && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE lg_INVENTAIRE_ID = '${ID}'`) === '0', JSON.stringify({ fin, stocksAvant }));
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
