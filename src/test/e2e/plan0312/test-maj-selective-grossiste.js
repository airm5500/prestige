/* PLAN DU 03/12 (suite du point 5) : la MAJ sélective (Fiche article > « Mise à jour des articles »), donnée
 * « Grossiste », change le grossiste principal ET garantit la fiche du produit chez le nouveau grossiste, comme
 * l'onglet « Mise à jour grossiste » : sans elle, la suggestion, son export et la commande ne trouvent pas le produit.
 *
 * Jeu d'essai (marque ZZE2E, recherche « ZZE2E MSG <pid> »), vers DPCI :
 *   S1 LABOREX, fiche chez LABOREX seulement      -> DPCI, fiche créée avec le même code (CIP)
 *   S2 LABOREX, fiche DPCI désactivée             -> DPCI, fiche réactivée
 *   S3 LABOREX, fiche DPCI active (autre code)    -> DPCI, fiche gardée avec son code
 *   S4 déjà DPCI                                  -> inchangé (compté comme à jour)
 *   S5 LABOREX, son CIP est le code DPCI de X1    -> échec « code déjà utilisé », reste chez LABOREX
 *   S6 LABOREX + produit détail X6D (hors recherche) -> DPCI tous les deux, deux fiches créées
 *   X1 DPCI (hors recherche), porteur du code DPCI de S5
 * Parcours par l'écran : menu Fiche Article, bouton « MAJ sélective », recherche, « Tous Sélectionner », donnée
 * Grossiste = DPCI, Appliquer, confirmation (fenêtre existante de cet écran), message de fin.
 * Rapprochement : grossiste principal = base = liste de la fenêtre rechargée = fiche (formulaire « Modifier ») ; code
 * chez DPCI de chaque produit basculé = export d'une suggestion créée pour eux.
 * Bilan : exactement 3 fiches créées (S1, S6, X6D) et 1 réactivée (S2) ; 5 produits changés (S1, S2, S3, S6, X6D),
 * une trace « Mise à jour des articles » chacun ; aucune autre ligne de t_famille ni de t_famille_grossiste touchée.
 * Lancement seul : node src/test/e2e/plan0312/test-maj-selective-grossiste.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV = require('../outils/poste');
const V = require('../outils/vues');
const { ouvrirParMenu } = require('./commun');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV.MARIADB, '--default-character-set=utf8mb4', ENV.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r/g, '').trim();
const t = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const PID = String(process.pid).slice(-5).padStart(5, '0');
const RECHERCHE = 'ZZE2E MSG ' + PID;
const CODES = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'X6D', 'X1'];
const id = (k) => 'ZZE2E-MSG-' + PID + '-' + k;
const IDS = CODES.map(id);
const liste = IDS.map(t).join(',');
const cip = (k) => '96' + PID + String(CODES.indexOf(k) + 1).padStart(2, '0');
const G = {};

function nettoyer() {
  const sugg = sql("SELECT IFNULL(GROUP_CONCAT(DISTINCT CONCAT('''', lg_SUGGESTION_ORDER_ID, '''')), '') FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (" + liste + ")");
  let s = "DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (" + liste + ");";
  if (sugg) { s += "DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (" + sugg + ") AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details x WHERE x.lg_SUGGESTION_ORDER_ID = t_suggestion_order.lg_SUGGESTION_ORDER_ID);"; }
  s += "DELETE FROM t_event_log WHERE str_TYPE_LOG IN (" + liste + ");"
    + "DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (" + liste + ");"
    + "DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (" + liste + ");"
    + "DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (" + liste + ");"
    + "DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (" + liste + ");";
  sql(s);
}
function poser() {
  const l = (x) => sql("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = " + t(x) + " AND str_STATUT = 'enable' LIMIT 1");
  G.LABOREX = l('LABOREX-CI YOP'); G.DPCI = l('DPCI');
  if (!G.LABOREX || !G.DPCI) { throw new Error('Grossistes LABOREX-CI YOP et DPCI attendus'); }
  const empl = sql("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = " + t(ENV.LOGIN));
  const modele = sql("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = " + t(empl)
    + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND f.lg_ZONE_GEO_ID IS NOT NULL AND f.lg_CODE_TVA_ID IS NOT NULL ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  const P = { S1: G.LABOREX, S2: G.LABOREX, S3: G.LABOREX, S4: G.DPCI, S5: G.LABOREX, S6: G.LABOREX, X6D: G.LABOREX, X1: G.DPCI };
  let s = "CREATE TEMPORARY TABLE zz_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = " + t(modele) + ";";
  CODES.forEach((k, i) => {
    const nom = (k.startsWith('X') ? 'ZZE2X MSG ' : 'ZZE2E MSG ') + PID + ' ' + k;
    s += "UPDATE zz_f SET lg_FAMILLE_ID = " + t(id(k)) + ", int_CIP = " + t(cip(k)) + ", int_EAN13 = NULL, str_NAME = " + t(nom) + ", str_DESCRIPTION = " + t(nom)
      + ", lg_GROSSISTE_ID = " + t(P[k]) + ", str_STATUT = 'enable', bool_DECONDITIONNE = " + (k === 'X6D' ? 1 : 0) + ", bool_DECONDITIONNE_EXIST = " + (k === 'S6' ? 1 : 0)
      + ", lg_FAMILLE_PARENT_ID = " + (k === 'X6D' ? t(id('S6')) : "''") + ", int_PRICE = " + (1200 + i * 150) + ", int_PAF = " + (800 + i * 90)
      + ", int_SEUIL_MIN = 5, bool_SUGGERABLE = 1;"
      + "INSERT INTO t_famille SELECT * FROM zz_f;"
      + "INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, lg_EMPLACEMENT_ID, str_STATUT, dt_UPDATED) VALUES ("
      + t(id(k) + '-S') + ", " + t(id(k)) + ", " + i + ", " + i + ", " + t(empl) + ", 'enable', NOW());";
  });
  const fg = (k, g, code, statut, suffixe) => "INSERT INTO t_famille_grossiste (lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, str_CODE_ARTICLE, int_PRICE, int_PAF, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ("
    + t(id(k) + '-FG' + suffixe) + ", " + t(id(k)) + ", " + t(g) + ", " + t(code) + ", 1000, 700, " + t(statut) + ", NOW() - INTERVAL 1 DAY, NOW() - INTERVAL 1 DAY);";
  CODES.forEach((k) => { s += fg(k, P[k], cip(k), 'enable', '1'); });
  s += fg('S2', G.DPCI, cip('S2'), 'disable', '2') + fg('S3', G.DPCI, 'ZZDPCI-S3-' + PID, 'enable', '2') + fg('X1', G.DPCI, cip('S5'), 'enable', '2');
  sql(s);
}
const empreinte = (r) => sql("SET SESSION group_concat_max_len = 1000000000; " + r);
const empFamille = () => empreinte("SELECT CONCAT(COUNT(*), ':', MD5(GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_ID, IFNULL(lg_GROSSISTE_ID, '~'), str_STATUT) ORDER BY lg_FAMILLE_ID))) FROM t_famille WHERE lg_FAMILLE_ID NOT IN (" + liste + ")");
const empFg = () => empreinte("SELECT CONCAT(COUNT(*), ':', MD5(GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_GROSSISTE_ID, IFNULL(str_CODE_ARTICLE, '~'), IFNULL(str_STATUT, '~'), IFNULL(dt_UPDATED, '~')) ORDER BY lg_FAMILLE_GROSSISTE_ID))) FROM t_famille_grossiste WHERE lg_FAMILLE_ID NOT IN (" + liste + ")");
const grossisteDe = (k) => sql("SELECT g.str_LIBELLE FROM t_famille f JOIN t_grossiste g USING (lg_GROSSISTE_ID) WHERE f.lg_FAMILLE_ID = " + t(id(k)));
const fichesDe = (k) => sql("SELECT IFNULL(GROUP_CONCAT(CONCAT(g.str_LIBELLE, '=', IFNULL(fg.str_CODE_ARTICLE, ''), '/', fg.str_STATUT) ORDER BY g.str_LIBELLE, fg.str_STATUT SEPARATOR ' ; '), '') FROM t_famille_grossiste fg JOIN t_grossiste g USING (lg_GROSSISTE_ID) WHERE fg.lg_FAMILLE_ID = " + t(id(k)));

async function boutonFenetre(p, texte) {
  const bid = await p.evaluate((x) => { const w = window.winMajSelectiveOuverte; const b = w && w.query('button').filter((c) => c.text === x && c.isVisible(true))[0]; return b ? b.getId() : null; }, texte);
  if (!bid) { throw new Error('bouton absent : ' + texte); }
  await p.click('#' + bid);
}
async function repondre(p, texte, bouton) {
  const vu = await V.attendreMessage(p, texte, 60000);
  if (vu === null) { throw new Error('message absent : ' + texte + ' (vu : ' + await V.texteMessage(p) + ')'); }
  await V.repondre(p, bouton);
  await p.waitForTimeout(500);
  return vu;
}

(async () => {
  try { nettoyer(); } catch (e) { /* */ }
  try { poser(); } catch (e) { nettoyer(); throw e; }
  const debut = sql('SELECT NOW()');
  const famAvant = empFamille(), fgAvant = empFg();
  const histAvant = sql("SELECT COUNT(*) FROM t_famille_history WHERE lg_FAMILLE_ID IN (" + liste + ")");
  const b = await ENV.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await V.connexion(p, ENV.LOGIN, 'e2etest');
    await ouvrirParMenu(p, 'famillemanager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager')[0] && Ext.ComponentQuery.query('famillemanager')[0].rendered, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await V.cliquer(p, 'famillemanager #btn_maj_selective');
    await p.waitForFunction(() => { const w = window.winMajSelectiveOuverte; return w && !w.isDestroyed && w.isVisible(); }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await V.saisir(p, '#selRech', RECHERCHE);
    const rep = p.waitForResponse((r) => r.url().includes('maj-selective/list'), { timeout: 60000 });
    await boutonFenetre(p, 'rechercher');
    await rep; await p.waitForTimeout(800);
    const vus = await p.evaluate(() => Ext.getCmp('majSelectiveGridID').getStore().getRange().map((r) => r.get('int_CIP')).sort());
    ok('Recherche : les 6 produits S1 à S6', JSON.stringify(vus) === JSON.stringify(['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map(cip).sort()), vus.join(','));
    await p.click('#selAll-inputEl'); await p.waitForTimeout(500);
    await V.choisir(p, '#selChamp', 'Grossiste'); await p.waitForTimeout(500);
    await V.choisir(p, '#selValGrossiste', /^\s*DPCI\s*$/);
    await boutonFenetre(p, 'Appliquer');
    const app = p.waitForResponse((r) => r.url().includes('maj-selective/apply'), { timeout: 180000 });
    await repondre(p, 'Affecter', 'yes');
    const r = await (await app).json();
    const fin = await repondre(p, 'produit(s)', 'ok');
    ok('Réponse : succès, 5 produits à jour (S1, S2, S3, S4, S6), 1 échec', r.success === true && r.count === 5 && r.echecs === 1, JSON.stringify(r));
    ok('Message à l\'utilisateur : 5 produits, et l\'échec de S5 avec son motif', /pour 5 produit\(s\)/.test(fin) && new RegExp(cip('S5')).test(fin) && /déjà utilisé chez DPCI/.test(fin), fin);

    /* base */
    const att = { S1: 'DPCI', S2: 'DPCI', S3: 'DPCI', S4: 'DPCI', S5: 'LABOREX-CI YOP', S6: 'DPCI', X6D: 'DPCI', X1: 'DPCI' };
    const base = {}; CODES.forEach((k) => { base[k] = grossisteDe(k); });
    ok('Base : grossiste principal de chaque produit', JSON.stringify(base) === JSON.stringify(att), JSON.stringify(base));
    ok('Base : fiche chez DPCI créée (même code), réactivée ou gardée ; S5 sans fiche DPCI ; anciennes fiches gardées',
      fichesDe('S1') === 'DPCI=' + cip('S1') + '/enable ; LABOREX-CI YOP=' + cip('S1') + '/enable'
      && fichesDe('S2') === 'DPCI=' + cip('S2') + '/enable ; LABOREX-CI YOP=' + cip('S2') + '/enable'
      && fichesDe('S3') === 'DPCI=ZZDPCI-S3-' + PID + '/enable ; LABOREX-CI YOP=' + cip('S3') + '/enable'
      && fichesDe('S5') === 'LABOREX-CI YOP=' + cip('S5') + '/enable'
      && fichesDe('S6') === 'DPCI=' + cip('S6') + '/enable ; LABOREX-CI YOP=' + cip('S6') + '/enable'
      && fichesDe('X6D') === 'DPCI=' + cip('X6D') + '/enable ; LABOREX-CI YOP=' + cip('X6D') + '/enable',
      ['S1', 'S2', 'S3', 'S5', 'S6', 'X6D'].map((k) => k + ' ' + fichesDe(k)).join(' | '));

    const hist = Number(sql("SELECT COUNT(*) FROM t_famille_history WHERE lg_FAMILLE_ID IN (" + liste + ")")) - Number(histAvant);
    ok('Bilan : historique de prix/grossiste, une ligne par produit changé (5)', hist === 5, hist);

    /* liste de la fenetre (rechargee par l'ecran) et fiche article */
    await p.waitForTimeout(1200);
    const grille = await p.evaluate(() => Ext.getCmp('majSelectiveGridID').getStore().getRange().map((x) => x.get('int_CIP') + '=' + x.get('grossiste')));
    ok('Liste de la fenêtre rechargée : grossiste = base, ligne par ligne', grille.length === 6 && grille.every((x) => { const [c, g] = x.split('='); return g === att[CODES.find((k) => cip(k) === c)]; }), grille.join(' | '));
    const fiche = await p.evaluate(async (ids) => { const o = {}; for (const i of ids) { const rr = await (await fetch('../api/v1/produit-search/produits/' + encodeURIComponent(i) + '?vue=modification')).json();
      const d = rr.data || rr.results || rr; const x = Array.isArray(d) ? d[0] : d; o[i] = x ? String(x.lg_GROSSISTE_ID || '') : ''; } return o; }, IDS);
    ok('Fiche article (« Modifier ») : grossiste principal = base', CODES.every((k) => fiche[id(k)] === att[k] || fiche[id(k)] === sql("SELECT lg_GROSSISTE_ID FROM t_famille WHERE lg_FAMILLE_ID = " + t(id(k)))), JSON.stringify(fiche));

    /* suggestion : le code de chaque produit bascule est celui de sa fiche DPCI (export d'une suggestion) */
    const cree = await p.evaluate(async (ids) => (await (await fetch('../api/v1/suggestion/diagnostic/creer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ids) })).json()), [id('S1'), id('S3'), id('S6')]);
    const sid = sql("SELECT IFNULL(MIN(d.lg_SUGGESTION_ORDER_ID), '') FROM t_suggestion_order_details d JOIN t_suggestion_order s USING (lg_SUGGESTION_ORDER_ID) WHERE d.lg_FAMILLE_ID = " + t(id('S1')) + " AND s.lg_GROSSISTE_ID = " + t(G.DPCI));
    const csv = sid ? await p.evaluate(async (i) => (await (await fetch('../api/v1/suggestion/csv?id=' + encodeURIComponent(i))).text()), sid) : '';
    /* S6 (parent avec detail) n'est pas propose par la suggestion : son code DPCI est controle en base ci-dessus */
    ok('Suggestion chez DPCI : export avec les codes DPCI (S1 par son CIP, S3 par son code DPCI)', !!sid && csv.includes(cip('S1') + ';') && csv.includes('ZZDPCI-S3-' + PID + ';'), JSON.stringify(cree) + ' / ' + JSON.stringify(csv));

    /* bilan */
    ok('Bilan : aucun autre produit modifié', empFamille() === famAvant);
    ok('Bilan : aucune autre fiche grossiste modifiée', empFg() === fgAvant);
    const creees = sql("SELECT IFNULL(GROUP_CONCAT(f.str_NAME ORDER BY f.str_NAME), '') FROM t_famille_grossiste fg JOIN t_famille f USING (lg_FAMILLE_ID) WHERE fg.lg_FAMILLE_ID IN (" + liste + ") AND fg.dt_CREATED >= " + t(debut));
    ok('Bilan : exactement 3 fiches créées (S1, S6, X6D)', creees === ['ZZE2E MSG ' + PID + ' S1', 'ZZE2E MSG ' + PID + ' S6', 'ZZE2X MSG ' + PID + ' X6D'].join(','), creees);
    const react = sql("SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (" + liste + ") AND dt_CREATED < " + t(debut) + " AND dt_UPDATED >= " + t(debut));
    ok('Bilan : exactement 1 fiche existante modifiée (S2 réactivée)', react === id('S2'), react);
    const traces = sql("SELECT IFNULL(GROUP_CONCAT(e.str_TYPE_LOG ORDER BY e.str_TYPE_LOG), '') FROM t_event_log e WHERE e.str_TYPE_LOG IN (" + liste + ") AND e.dt_CREATED >= " + t(debut) + " AND e.str_DESCRIPTION LIKE 'Modification en lot (Mise à jour des articles)%'");
    ok('Bilan : une trace « Mise à jour des articles » par produit changé (S1, S2, S3, S6, X6D)', traces === ['S1', 'S2', 'S3', 'S6', 'X6D'].map(id).sort().join(','), traces);
    ok('Aucune erreur JavaScript', err.length === 0, JSON.stringify(err));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    nettoyer();
    ok('Nettoyage : rien ne reste du jeu d\'essai', sql("SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (" + liste + ")") === '0');
    const n = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - n) + '/' + res.length + ' contrôles réussis');
    process.exit(n ? 1 : 0);
  }
})();
