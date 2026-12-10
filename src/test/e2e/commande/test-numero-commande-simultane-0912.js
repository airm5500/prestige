/* CREATIONS DE COMMANDE SIMULTANEES : CHAQUE COMMANDE A-T-ELLE SON PROPRE NUMERO ?
 *
 * Demande du 09/12, suite du retour de Codex : l'import de fichier tire desormais son numero sous verrou ; les autres
 * creations (commande manuelle, ancienne saisie des JSP, clonage d'une commande) lisaient encore le compteur
 * KEY_LAST_ORDER_COMMAND_NUMBER sans verrou : deux postes qui creent une commande au meme moment peuvent recevoir le
 * meme numero (le second reecrit le compteur avec sa valeur perimee).
 *
 * Deux postes (deux sessions du compte de support, fenetres 1280 x 600, ecran Commandes ouvert), chacun envoie au meme
 * moment, avec sa session, les requetes que ses ecrans envoient :
 *  - « Ajouter » d'une nouvelle commande (api/v1/commande/item/add, commande « 0 ») : 4 fois, produits et quantites
 *    differents (1 a 4) ;
 *  - l'ancienne saisie (order/ws_transaction.jsp?mode=create, commande « 0 ») : 2 fois ;
 *  - « Dupliquer » d'une commande (api/v1/commande/clone-commande) : 2 fois ;
 *  - et, sur le poste A, par les clics de l'ecran : « IMPORTER UNE COMMANDE » d'un fichier de 7 codes connus.
 * Trois tours. Attendu, a chaque tour :
 *  - toutes les commandes creees ont un numero, et aucun numero n'est porte deux fois (ni entre elles, ni avec une
 *    commande deja en base) ;
 *  - le compteur en base est le plus grand numero du jour attribue (le suivant ne reprendra pas un numero pris) ;
 *  - le numero porte la date de creation de la commande (jour, mois sur deux chiffres, annee) : l'import ecrivait le
 *    mois suivant (9132026 le 09/12), et ses numeros du 09/11 sont ceux du 09/12 ;
 *  - bilan : exactement le nombre de commandes attendu, chacune avec sa ligne (quantite envoyee) ou les lignes de la
 *    commande dupliquee.
 * Tout est retire a la fin (commandes, lignes, compteur rendu).
 * Lancement seul : node src/test/e2e/commande/test-numero-commande-simultane-0912.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const lignes = (s) => { const t = q(s); return t ? t.split('\n') : []; };
const TOURS = Number(process.env.TOURS || 3);

const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const GROSSISTE = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1");
const PRODUITS = lignes("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' AND bool_DECONDITIONNE = 0 ORDER BY RAND(1209) LIMIT 40");
const CONNUS = lignes("SELECT f.int_CIP FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_CIP REGEXP '^[0-9]{6,13}$'"
  + ' AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1 ORDER BY RAND(12) LIMIT 7');
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-numero-commande-'));
const FIN = String.fromCharCode(13, 10);
const FICHIER = path.join(DOSSIER, 'connus.csv');
fs.writeFileSync(FICHIER, 'CIP;QTE' + FIN + CONNUS.map((c, i) => c + ';' + (1 + (i % 4))).join(FIN) + FIN, 'latin1');
const nbCommandes = () => Number(q(`SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`));
const compteur = () => q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");

async function poste(b, err) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
  p.on('pageerror', (e) => err.push(e.message));
  await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 60000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await p.waitForTimeout(1200);
  await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
  await p.waitForFunction(() => Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
  return p;
}

/* « IMPORTER UNE COMMANDE » par les clics, modele CIP-QTE, grossiste DPCI ; rend l'identifiant de la commande */
async function importer(p) {
  await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
  await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
  await p.locator('#xlsxdialog input[type=file]').setInputFiles(FICHIER);
  const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
  await fleche('modeBL');
  await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^MODEL CIP-QTE$/ }).first().click();
  await fleche('lg_GROSSISTE_ID');
  await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^DPCI$/ }).first().click();
  const r = p.waitForResponse((x) => x.url().includes('commande?action=import'), { timeout: 300000 });
  await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
  let j = null;
  try { j = JSON.parse(await (await r).text()); } catch (e) { j = null; }
  await p.waitForTimeout(800);
  for (let k = 0; k < 4; k++) {
    if (await p.evaluate(() => Ext.Msg.isVisible())) { await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } }); await p.waitForTimeout(400); }
    const croix = p.locator('.x-window .x-tool-close').filter({ visible: true });
    if (!(await croix.count())) { break; }
    await croix.last().click().catch(() => {});
    await p.waitForTimeout(400);
  }
  return { type: 'import', id: j && j.orderId ? j.orderId : null, brut: j ? '' : 'réponse illisible' };
}

/* les requetes d'un poste, envoyees ensemble ; rend la liste des identifiants de commande et des erreurs */
async function rafale(p, envoi) {
  return p.evaluate(async (e) => {
    const un = async (r) => {
      try {
        if (r.type === 'ajout') {
          const x = await fetch('../api/v1/commande/item/add', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ familleId: r.produit, orderId: '0', grossisteId: e.grossiste, statut: 'is_Process', qte: r.qte }) });
          const j = JSON.parse(await x.text());
          return { type: r.type, id: j.orderId, qte: r.qte };
        }
        if (r.type === 'ancien') {
          const corps = new URLSearchParams({ mode: 'create', lg_ORDER_ID: '0', lg_FAMILLE_ID: r.produit, lg_GROSSISTE_ID: e.grossiste,
            str_STATUT: 'is_Process', int_NUMBER: String(r.qte) });
          const x = await fetch('../webservices/commandemanagement/order/ws_transaction.jsp', { method: 'POST', body: corps });
          const t = await x.text();
          const m = /ref\s*:\s*"([^"]+)"/.exec(t);
          return { type: r.type, id: m && m[1] !== '0' ? m[1] : null, qte: r.qte, brut: m ? '' : t.slice(0, 200) };
        }
        const x = await fetch('../api/v1/commande/clone-commande/' + r.source, { method: 'PUT' });
        const j = JSON.parse(await x.text());
        return { type: r.type, id: (j.data && j.data.lg_ORDER_ID) || j.orderId || null, source: r.source, brut: JSON.stringify(j).slice(0, 200) };
      } catch (x) { return { type: r.type, id: null, brut: String(x) }; }
    };
    return Promise.all(e.requetes.map(un));
  }, envoi);
}

(async () => {
  ok('Précondition : grossiste, produits et codes connus', !!ID_SA && !!GROSSISTE && PRODUITS.length === 40 && CONNUS.length === 7, `${PRODUITS.length} produits, ${CONNUS.length} codes`);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  let k = 0;
  try {
    const pa = await poste(b, err);
    const pb = await poste(b, err);
    /* une commande source par poste, a dupliquer pendant les rafales */
    const sources = [];
    for (const p of [pa, pb]) {
      const r = await rafale(p, { grossiste: GROSSISTE, requetes: [{ type: 'ajout', produit: PRODUITS[k++], qte: 3 }] });
      sources.push(r[0].id);
    }
    ok('Commandes sources créées', sources.every(Boolean), sources.join(' / '));
    for (let t = 1; t <= TOURS; t++) {
      const avant = nbCommandes();
      const envoi = () => ({ grossiste: GROSSISTE, requetes: [
        ...[1, 2, 3, 4].map((qte) => ({ type: 'ajout', produit: PRODUITS[(k++) % PRODUITS.length], qte })),
        ...[2, 4].map((qte) => ({ type: 'ancien', produit: PRODUITS[(k++) % PRODUITS.length], qte })),
        ...sources.map((s) => ({ type: 'clone', source: s }))] });
      const imp = importer(pa);
      const [ra, rb, ri] = await Promise.all([rafale(pa, envoi()), rafale(pb, envoi()), imp]);
      const toutes = [...ra, ...rb, ri];
      const sansId = toutes.filter((r) => !r.id);
      ok(`Tour ${t} : les ${toutes.length} créations ont réussi`, sansId.length === 0, sansId.map((r) => r.type + ' ' + r.brut).join(' | '));
      const ids = toutes.filter((r) => r.id).map((r) => r.id);
      const refs = ids.map((id) => q(`SELECT IFNULL(str_REF_ORDER, '') FROM t_order WHERE lg_ORDER_ID = '${id}'`));
      const doublons = refs.filter((r, i) => refs.indexOf(r) !== i);
      ok(`Tour ${t} : chaque commande a un numéro`, refs.every(Boolean), refs.filter((r) => !r).length + ' sans numéro');
      ok(`Tour ${t} : aucun numéro porté deux fois entre les commandes créées ensemble`, doublons.length === 0,
        doublons.length ? 'doublons : ' + [...new Set(doublons)].join(', ') : refs.slice().sort().join(' '));
      const dates = ids.map((id) => q(`SELECT CONCAT(DAY(dt_CREATED), DATE_FORMAT(dt_CREATED, '%m%Y')) FROM t_order WHERE lg_ORDER_ID = '${id}'`));
      const malDatees = refs.filter((r, i) => r.split('_')[0].replace(/^0/, '') !== dates[i]);
      ok(`Tour ${t} : chaque numéro porte la date de création de sa commande`, malDatees.length === 0, malDatees.length ? malDatees.join(', ') + ' pour ' + dates[0] : dates[0]);
      /* hors commandes dont le numero ne porte pas leur propre date (imports d'avant la correction du mois) */
      const enBase = Number(q(`SELECT COUNT(*) FROM t_order o WHERE o.str_REF_ORDER IN (${refs.map((r) => `'${r}'`).join(',') || "''"}) AND o.lg_ORDER_ID NOT IN (${ids.map((i) => `'${i}'`).join(',') || "''"})`
        + " AND TRIM(LEADING '0' FROM SUBSTRING_INDEX(o.str_REF_ORDER, '_', 1)) = CONCAT(DAY(o.dt_CREATED), DATE_FORMAT(o.dt_CREATED, '%m%Y'))"));
      ok(`Tour ${t} : aucun numéro déjà porté par une autre commande en base`, enBase === 0, `${enBase}`);
      const suffixes = refs.filter(Boolean).map((r) => Number(r.split('_').pop()));
      const dernier = Number(JSON.parse(compteur())[0].int_last_code);
      ok(`Tour ${t} : le compteur en base est le plus grand numéro attribué`, dernier === Math.max(...suffixes), `compteur ${dernier}, plus grand ${Math.max(...suffixes)}`);
      ok(`Tour ${t} : bilan, ${toutes.length} commandes créées`, nbCommandes() - avant === toutes.length, `${nbCommandes() - avant}`);
      const lignesSource = (s) => Number(q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${s}'`));
      const malLignes = toutes.filter((r) => r.id).filter((r) => {
        if (r.type === 'import') { return Number(q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${r.id}'`)) !== CONNUS.length; }
        if (r.type === 'clone') { return Number(q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${r.id}'`)) !== lignesSource(r.source); }
        const l = lignes(`SELECT int_NUMBER FROM t_order_detail WHERE lg_ORDER_ID = '${r.id}'`);
        return !(l.length === 1 && Number(l[0]) === r.qte);
      });
      ok(`Tour ${t} : chaque commande a ses lignes (quantité envoyée, ou lignes de la commande dupliquée)`, malLignes.length === 0, malLignes.map((r) => r.type).join(', '));
    }
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    fs.rmSync(DOSSIER, { recursive: true, force: true });
    const cmd = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`);
    for (const o of [`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`,
      `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN (${cmd})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
      `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`]) {
      try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
    }
    ok('Données retirées : aucune commande du test, compteur rendu', nbCommandes() === 0 && compteur() === COMPTEUR);
    const nOk = res.filter((r) => r.c).length;
    console.log(`\n${nOk}/${res.length} contrôles réussis`);
    process.exit(nOk === res.length ? 0 : 1);
  }
})();
