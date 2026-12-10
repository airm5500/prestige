/* SUPPORT DU 08/12, POINT 5 : COMMANDES SANS LIGNE CREEES PAR L'IMPORT D'UNE COMMANDE.
 *
 * Veille de coherence « Commande (order) sans ligne de detail » : sur la copie de la capitale, 52 commandes importees
 * en 2026 (direct_import = 1) n'ont jamais eu une seule ligne. L'import creait la commande avant de lire le fichier et
 * la gardait meme quand rien n'etait lu. Decision du 09/12 : la commande n'est gardee que si une ligne est reconnue,
 * ou s'il reste des produits inconnus a rapprocher (la reconciliation s'y rattache).
 *
 * Parcours par l'ecran (Commandes > « IMPORTER UNE COMMANDE », modele CIP-QTE puis DPCI, grossiste DPCI), compte
 * e2e-sa, fenetre 1280 x 600. Jeux varies :
 *  1. fichier CIP-QTE vide                      : aucune commande, message « aucune commande n'a été créée » ;
 *  2. fichier CIP-QTE avec l'en-tete seul        : idem ;
 *  3. fichier DPCI vide                          : idem ;
 *  3b. fichier CIP-QTE-prix d'achat avec l'en-tete seul, fichier UBIPHARM vide : idem (support du 08/12 : le message
 *     affichait « 0/-1 produits mis à jour ») ; chaque message compte « reconnus / lignes de produit du fichier ».
 *  4. fichier CIP-QTE de codes tous inconnus     : commande gardee, vide, reconciliation proposee (inchange) ;
 *  5. fichier CIP-QTE de codes connus, qte 1 a 4 : commande gardee avec ses lignes (inchange).
 *  6. fichier TXT de codes inconnus            : aucune commande (le TXT n'a pas de reconciliation ; avant, une
 *     commande vide et invisible restait), message « aucune commande n'a été créée » (retour de Codex du 09/12).
 * Bilan avant / apres pour chaque import : commandes, lignes, compteur des commandes (rendu par l'annulation).
 * Ergonomie : le message de fin est entier dans la fenetre de 1280 x 600, son bouton OK visible et cliquable.
 * Tout est retire a la fin (commandes, lignes, traces, fichiers de reconciliation par la route de l'ecran, compteur).
 * Lancement seul : node src/test/e2e/import-bl/test-import-commande-vide-0912.js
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

const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const commandes = [];

/* codes produits seulement (aucune colonne nominative) */
const CONNUS = lignes("SELECT f.int_CIP FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_CIP REGEXP '^[0-9]{6,13}$'"
  + ' AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1 ORDER BY RAND(9) LIMIT 7');
let graine = 20261209;
const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const inconnu = () => { for (;;) { let c = '98'; for (let i = 0; i < 11; i++) { c += String(Math.floor(alea() * 10)); } if (q(`SELECT COUNT(*) FROM t_famille WHERE int_CIP = '${c}' OR int_EAN13 = '${c}'`) === '0') { return c; } } };
const INCONNUS = [inconnu(), inconnu(), inconnu(), inconnu()];

const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-commande-vide-'));
const fichier = (nom, texte) => { const f = path.join(DOSSIER, nom); fs.writeFileSync(f, texte, 'latin1'); return f; };
const TAB = String.fromCharCode(9);
const FIN = String.fromCharCode(13, 10);
const CAS = [
  { nom: 'fichier CIP-QTE vide', f: fichier('vide.csv', ''), modele: 'MODEL CIP-QTE', garde: false, compte: '0/0' },
  { nom: 'fichier CIP-QTE avec l\'en-tête seul', f: fichier('entete.csv', 'CIP;QTE\r\n'), modele: 'MODEL CIP-QTE', garde: false, compte: '0/0' },
  { nom: 'fichier CIP-QTE-prix d\'achat avec l\'en-tête seul', f: fichier('entete-pa.csv', 'CIP;QTE;CIP;QTER;PA\r\n'), modele: 'MODEL CIP_QTE_PRIX_ACHAT', garde: false, compte: '0/0' },
  { nom: 'fichier UBIPHARM vide', f: fichier('ubipharm-vide.csv', ''), modele: 'UBIPHARM', garde: false, compte: '0/0' },
  { nom: 'fichier DPCI vide', f: fichier('dpci-vide.csv', ''), modele: 'DPCI', garde: false, compte: '0/0' },
  { nom: 'fichier CIP-QTE de codes tous inconnus', f: fichier('inconnus.csv', 'CIP;QTE\r\n' + INCONNUS.map((c, i) => c + ';' + (1 + i)).join('\r\n') + '\r\n'), modele: 'MODEL CIP-QTE', garde: true, lignes: 0, compte: '0/' + INCONNUS.length },
  { nom: 'fichier CIP-QTE de codes connus, quantités 1 à 4', f: fichier('connus.csv', 'CIP;QTE\r\n' + CONNUS.map((c, i) => c + ';' + (1 + (i % 4))).join('\r\n') + '\r\n'), modele: 'MODEL CIP-QTE', garde: true, lignes: CONNUS.length, compte: CONNUS.length + '/' + CONNUS.length },
  { nom: 'fichier TXT de codes inconnus', f: fichier('inconnus.txt', INCONNUS.map((c, i) => [i + 1, c, 100, 1 + i, 0, 150].join(TAB)).join(FIN) + FIN), modele: 'MODEL CIP-QTE', garde: false },
];
const nbCommandes = () => Number(q(`SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}'`));
const compteur = () => q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");

(async () => {
  ok('Précondition : compte e2e, codes connus et inconnus', !!ID_SA && CONNUS.length === 7 && INCONNUS.length === 4, `${CONNUS.length} connus`);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1200);
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p.waitForFunction(() => Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });

    const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
    for (const c of CAS) {
      const avant = nbCommandes();
      const cptAvant = compteur();
      await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
      await p.locator('#xlsxdialog input[type=file]').setInputFiles(c.f);
      await fleche('modeBL');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + c.modele + '$') }).first().click();
      await fleche('lg_GROSSISTE_ID');
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^DPCI$/ }).first().click();
      const r = p.waitForResponse((x) => x.url().includes('commande?action=import'), { timeout: 120000 });
      await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
      const corps = await (await r).text();
      const id = (corps.match(/"orderId":"([^"]+)"/) || [])[1];
      if (id) { commandes.push(id); }
      await p.waitForFunction(() => Ext.Msg.isVisible(), null, { timeout: 20000 });
      await p.waitForTimeout(400);
      const msg = await p.evaluate(() => { const w = Ext.Msg; const r = w.getEl().dom.getBoundingClientRect(); const okB = w.down('button[itemId=ok]'); const rb = okB.getEl().dom.getBoundingClientRect(); return { texte: w.getEl().dom.innerText, r: [r.left, r.top, r.right, r.bottom], ok: [rb.left + rb.width / 2, rb.top + rb.height / 2], okVisible: okB.isVisible(true) }; });
      const dedans = msg.r[0] >= 0 && msg.r[1] >= 0 && msg.r[2] <= 1280 && msg.r[3] <= 600;
      const dessus = await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const okB = Ext.Msg.down('button[itemId=ok]').getEl().dom; return !!e && okB.contains(e); }, msg.ok);
      ok(`${c.nom} : message de fin entier à 1280 × 600, bouton OK visible et non recouvert`, dedans && msg.okVisible && dessus, JSON.stringify(msg.r));
      if (c.compte) {
        /* support du 08/12 : « 0/-1 produits mis à jour » pour un fichier sans ligne de produit */
        const vu = (msg.texte.replace(/\s+/g, ' ').match(/(-?\d+) ?\/ ?(-?\d+) ?produits mis à jour/) || []).slice(1, 3).join('/');
        ok(`${c.nom} : le message compte « ${c.compte} produits mis à jour »`, vu === c.compte, vu || msg.texte.replace(/\s+/g, ' ').slice(0, 160));
      }
      await p.mouse.click(msg.ok[0], msg.ok[1]);
      await p.waitForTimeout(800);
      for (let k = 0; k < 4; k++) {
        const croix = p.locator('.x-window .x-tool-close').filter({ visible: true });
        if (!(await croix.count())) { break; }
        await croix.last().click().catch(() => {});
        await p.waitForTimeout(500);
      }
      const apres = nbCommandes();
      if (!c.garde) {
        ok(`${c.nom} : aucune commande créée, compteur des commandes inchangé`, apres === avant && !id && compteur() === cptAvant, `${apres - avant} commande(s) ; orderId ${id || 'vide'} ; compteur ${cptAvant} -> ${compteur()}`);
        ok(`${c.nom} : le message dit qu'aucune commande n'a été créée`, /aucune commande n.a été créée/i.test(msg.texte), msg.texte.replace(/\s+/g, ' ').slice(0, 200));
      } else {
        const n = id ? Number(q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${id}'`)) : -1;
        const qte = id ? q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_order_detail WHERE lg_ORDER_ID = '${id}'`) : '-1';
        const qteAttendue = c.lignes ? CONNUS.reduce((s, x, i) => s + 1 + (i % 4), 0) : 0;
        ok(`${c.nom} : une commande gardée, ${c.lignes} ligne(s), quantités du fichier`, apres === avant + 1 && !!id && n === c.lignes && Number(qte) === qteAttendue, `${apres - avant} commande(s), ${n} ligne(s), quantité ${qte} / ${qteAttendue}`);
        ok(`${c.nom} : pas de message « aucune commande »`, !/aucune commande/i.test(msg.texte), msg.texte.replace(/\s+/g, ' ').slice(0, 160));
        const enGrille = await p.evaluate((x) => Ext.getCmp('OderGrid').getStore().findBy((r) => r.get('lg_ORDER_ID') === x) >= 0, id);
        if (c.lignes) {
          ok(`${c.nom} : la commande apparaît dans la liste des commandes`, enGrille);
        } else {
          /* constat (defaut d'avant, a trancher) : la liste des commandes ne montre que les commandes qui ont une
           * ligne (jointure interne, OrderServiceImpl QUERY) ; fermee, la reconciliation ne se rouvre plus */
          console.log(`INFO  ${c.nom} : commande ${enGrille ? 'visible' : 'absente'} de la liste des commandes (sans ligne)`);
        }
      }
    }
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
    await p.evaluate(async (l) => { for (const id of l) { await fetch('../commande?action=reconciliation-save&orderId=' + id, { method: 'POST', body: '{"nonReconnus":[]}' }); } }, commandes);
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
