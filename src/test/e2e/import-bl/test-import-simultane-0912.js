/* IMPORTS DE COMMANDE SIMULTANES : LA LISTE DES PRODUITS INCONNUS EST-ELLE PROPRE A CHAQUE IMPORT ?
 *
 * Retour de Codex du 09/12 (point 5) : FileFormaManager range les produits inconnus d'un import dans un champ de la
 * servlet (une seule instance pour tous les postes). Un second import qui demarre pendant le premier remplace cette
 * liste : les inconnus se melangent, et depuis le 09/12 la liste decide aussi si la commande est gardee.
 *
 * Parcours par l'ecran, deux postes (deux sessions du compte e2e-sa, fenetres 1280 x 600), Commandes >
 * « IMPORTER UNE COMMANDE », modele CIP-QTE, grossiste DPCI :
 *  - poste A : un fichier de N codes tous inconnus (long a traiter) ;
 *  - poste B : lance pendant que A tourne encore, 7 codes connus, quantites 1 a 4.
 * Attendu :
 *  - A : sa commande gardee (inconnus a rapprocher), et sa liste « non pris en compte » = exactement ses N codes ;
 *  - B : sa commande avec ses 7 lignes, aucune liste « non pris en compte » (aucun code de A) ;
 *  - precondition : les deux imports se sont bien chevauches (B parti avant la fin de A).
 * Tout est retire a la fin (commandes, lignes, traces, fichiers de reconciliation par la route de l'ecran, compteur).
 * Lancement seul : node src/test/e2e/import-bl/test-import-simultane-0912.js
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

const N = Number(process.env.N_INCONNUS || 4000);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const commandes = [];

const CONNUS = lignes("SELECT f.int_CIP FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_CIP REGEXP '^[0-9]{6,13}$'"
  + ' AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1 ORDER BY RAND(11) LIMIT 7');
/* codes inconnus : prefixe 97 + 11 chiffres, absents des fiches (verifies en une requete) */
let graine = 20261209;
const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const tires = new Set();
while (tires.size < N) { let c = '97'; for (let i = 0; i < 11; i++) { c += String(Math.floor(alea() * 10)); } tires.add(c); }
const presents = new Set(lignes(`SELECT int_CIP FROM t_famille WHERE int_CIP LIKE '97%' AND LENGTH(int_CIP) = 13 UNION SELECT int_EAN13 FROM t_famille WHERE int_EAN13 LIKE '97%'`));
const INCONNUS = [...tires].filter((c) => !presents.has(c));

const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-import-simultane-'));
const FIN = String.fromCharCode(13, 10);
const FA = path.join(DOSSIER, 'a-inconnus.csv');
fs.writeFileSync(FA, 'CIP;QTE' + FIN + INCONNUS.map((c, i) => c + ';' + (1 + (i % 5))).join(FIN) + FIN, 'latin1');
const FV = path.join(DOSSIER, 'b-vide.csv');
fs.writeFileSync(FV, '', 'latin1');
const FB = path.join(DOSSIER, 'b-connus.csv');
fs.writeFileSync(FB, 'CIP;QTE' + FIN + CONNUS.map((c, i) => c + ';' + (1 + (i % 4))).join(FIN) + FIN, 'latin1');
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

/* remplit la fenetre d'import jusqu'au clic « Importer » ; rend la promesse de la reponse et l'heure du clic */
async function lancerImport(p, f) {
  await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
  await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
  await p.locator('#xlsxdialog input[type=file]').setInputFiles(f);
  const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
  await fleche('modeBL');
  await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^MODEL CIP-QTE$/ }).first().click();
  await fleche('lg_GROSSISTE_ID');
  await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^DPCI$/ }).first().click();
  const r = p.waitForResponse((x) => x.url().includes('commande?action=import'), { timeout: 900000 }).then(async (x) => ({ fin: Date.now(), corps: await x.text() }));
  await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
  return { depart: Date.now(), reponse: r };
}

(async () => {
  ok('Précondition : codes connus et inconnus', !!ID_SA && CONNUS.length === 7 && INCONNUS.length > N * 0.99, `${INCONNUS.length} inconnus, ${CONNUS.length} connus`);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const pa = await poste(b, err);
    const pb = await poste(b, err);
    const lire = (r) => { try { return JSON.parse(r.corps); } catch (x) { return null; } };
    /* cas 1 : B importe un fichier vide (aucune trace en base) : seule la liste partagee est en jeu ;
       cas 2 : B importe 7 codes connus (traces en base, comme deux postes reels) */
    for (const cas of [{ nom: 'B fichier vide', f: FV, lignes: 0 }, { nom: 'B 7 codes connus', f: FB, lignes: CONNUS.length }]) {
      const avant = nbCommandes();
      const a = await lancerImport(pa, FA);
      await pb.waitForTimeout(1500);
      const bb = await lancerImport(pb, cas.f);
      const [ra, rb] = await Promise.all([a.reponse, bb.reponse]);
      ok(`${cas.nom} : les deux imports se sont chevauchés`, bb.depart < ra.fin,
        `A ${ra.fin - a.depart} ms ; B parti ${bb.depart - a.depart} ms après A, fini ${rb.fin - a.depart} ms après A`);
      const ja = lire(ra);
      const jb = lire(rb);
      [ja && ja.orderId, jb && jb.orderId].filter(Boolean).forEach((x) => commandes.push(x));
      ok(`${cas.nom} : poste A reçoit une réponse (son import n'est pas perdu)`, !!ja, ra.corps ? ra.corps.slice(0, 150) : 'réponse vide');
      const nonA = ((ja && ja.nonReconnus) || []).map((x) => x.cip);
      const nonB = ((jb && jb.nonReconnus) || []).map((x) => x.cip);
      const setA = new Set(INCONNUS);
      const manquants = INCONNUS.filter((c) => !nonA.includes(c));
      ok(`${cas.nom} : poste A, liste « non pris en compte » = ses ${INCONNUS.length} codes inconnus, ni plus ni moins`, nonA.length === INCONNUS.length && manquants.length === 0 && nonA.every((c) => setA.has(c)),
        `${nonA.length} listés, ${manquants.length} manquants, ${nonA.filter((c) => !setA.has(c)).length} étrangers`);
      ok(`${cas.nom} : poste A, commande gardée pour le rapprochement`, !!(ja && ja.orderId), ja ? (ja.orderId || String(ja.success).slice(0, 150)) : '');
      ok(`${cas.nom} : poste B, aucune liste « non pris en compte » (aucun code de A)`, !!jb && !jb.toBe && nonB.length === 0, jb ? `${nonB.length} listés dont ${nonB.filter((c) => setA.has(c)).length} codes de A` : 'réponse vide');
      const lb = jb && jb.orderId ? Number(q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${jb.orderId}'`)) : 0;
      ok(`${cas.nom} : poste B, ${cas.lignes ? 'sa commande avec ses ' + cas.lignes + ' lignes' : 'aucune commande (fichier vide)'}`, cas.lignes ? lb === cas.lignes : !!jb && !jb.orderId, `${lb} ligne(s)`);
      ok(`${cas.nom} : bilan, ${cas.lignes ? 2 : 1} commande(s) créée(s)`, nbCommandes() - avant === (cas.lignes ? 2 : 1), `${nbCommandes() - avant}`);
      /* retour de Codex du 09/12 : deux imports en meme temps lisaient le meme compteur : meme numero de commande */
      if (ja && ja.orderId && jb && jb.orderId) {
        const refs = [ja.orderId, jb.orderId].map((id) => q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${id}'`));
        ok(`${cas.nom} : numéros de commande distincts pour les deux imports`, refs.every(Boolean) && refs[0] !== refs[1], refs.join(' / '));
      }
      for (const pg of [pa, pb]) {
        await pg.waitForTimeout(800);
        for (let k = 0; k < 4; k++) {
          if (await pg.evaluate(() => Ext.Msg.isVisible())) { await pg.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } }); await pg.waitForTimeout(400); }
          const croix = pg.locator('.x-window .x-tool-close').filter({ visible: true });
          if (!(await croix.count())) { break; }
          await croix.last().click().catch(() => {});
          await pg.waitForTimeout(400);
        }
      }
    }
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
    await pa.evaluate(async (l) => { for (const id of l) { await fetch('../commande?action=reconciliation-save&orderId=' + id, { method: 'POST', body: '{"nonReconnus":[]}' }); } }, commandes);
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
