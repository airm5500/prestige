/* TICKET MONNAIE, LOT 8e : LE REFUS « CODE DEJA PRIS » NE PERMET PAS DE TROUVER LES CODES DES COLLEGUES (RELECTURE DU 03/12).
 *
 * Le code PIN est unique : « Mon compte » refuse un code deja pris. Avant cette correction, un enregistrement reussi
 * remettait la limite d'essais a zero : en alternant codes pris et codes libres, un employe essayait les 10 000 codes
 * sans etre bloque, et chaque refus « deja pris » lui donnait le code d'un collegue (qui donne un accord en son nom).
 * Vrai chemin : « Mon compte » (menu Options), mot de passe, code, confirmation dans le bouton ; compte d'essai neuf
 * (la limite est par compte et par jour).
 *  A. code du collegue -> « déjà pris » (sans dire a qui) ; code libre -> enregistre ; et ainsi de suite : au 3e refus
 *     « déjà pris », le compte n'a plus d'essai ce jour : un code libre est refuse (« Trop d'essais de code PIN
 *     aujourd'hui »), le code du collegue aussi, et ce refus ne dit plus s'il est pris.
 *  B. bilan : t_badge_pin du compte = le dernier code accepte, celui du collegue intact ; aucune fenetre.
 * Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot8e-pin-enumeration.js
 */
const { chromium } = require('playwright-core');
const { C, ok, q, U, definirPin, garderPin, rendrePins, pinLibre, pinDe } = require('./commun');

const SUFFIXE = String(Date.now()).slice(-6);
const MARQUE = 'ZZE2E-TM8E-' + SUFFIXE;
const CPT = MARQUE + '-C', CPT_LOGIN = 'zze2e_tm8e_c' + SUFFIXE;
const COLLEGUE = MARQUE + '-R', COLLEGUE_LOGIN = 'zze2e_tm8e_r' + SUFFIXE;
let PIN_COLLEGUE;

function preparer() {
  PIN_COLLEGUE = pinLibre();
  for (const [id, login] of [[CPT, CPT_LOGIN], [COLLEGUE, COLLEGUE_LOGIN]]) {
    q("CREATE TEMPORARY TABLE e2e_tm8e_u AS SELECT * FROM t_user WHERE lg_USER_ID = '" + U + "';"
      + " UPDATE e2e_tm8e_u SET lg_USER_ID = '" + id + "', str_LOGIN = '" + login + "', str_LAST_NAME = '" + MARQUE + "';"
      + " INSERT INTO t_user SELECT * FROM e2e_tm8e_u; DROP TEMPORARY TABLE e2e_tm8e_u");
  }
  q("INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + MARQUE + "-', lg_ROLE_ID), 40), lg_ROLE_ID, '" + CPT + "', NOW(), NOW()"
    + " FROM t_role_user WHERE lg_USER_ID = '" + U + "'");
  definirPin(COLLEGUE, PIN_COLLEGUE);
  garderPin(CPT);
}

function nettoyerTout() {
  rendrePins();
  const ids = "'" + CPT + "', '" + COLLEGUE + "'";
  /* toute table qui garde une trace des comptes d'essai (journaux de connexion, notifications) */
  const cols = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(TABLE_NAME, '.', COLUMN_NAME) SEPARATOR ' '), '') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()"
    + " AND COLUMN_NAME IN ('lg_USER_ID', 'user_id', 'utilisateur_id', 'str_CREATED_BY') AND TABLE_NAME NOT IN ('t_user') AND DATA_TYPE = 'varchar'").split(' ').filter(Boolean);
  for (const tc of cols) {
    const [t, c] = tc.split('.');
    if (q("SELECT COUNT(*) FROM `" + t + "` WHERE `" + c + "` IN (" + ids + ")") !== '0') { q("DELETE FROM `" + t + "` WHERE `" + c + "` IN (" + ids + ")"); }
  }
  q("DELETE FROM t_user WHERE lg_USER_ID IN (" + ids + ")");
}

(async () => {
  let b = null;
  const erreurs = [];
  try {
    preparer();
    b = await C.ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', CPT_LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 40000 });
    await p.waitForFunction(() => window.Ext && Ext.getCmp('commonsettingapp') && Ext.getCmp('commonsettingapp').rendered, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    const monCompte = p.locator('.pft-item').filter({ hasText: 'Mon compte' }).filter({ visible: true }).first();
    await p.click('#commonsettingapp');
    await p.waitForTimeout(400);
    if (await monCompte.count() === 0) {
      await p.click('#commonsettingapp-btnWrap, #commonsettingapp .x-btn-split', { force: true }).catch(() => {});
      await p.waitForTimeout(400);
    }
    await monCompte.click();
    await p.waitForFunction(() => !!document.querySelector('.pin-etat'), null, { timeout: 30000 });
    const champ = (id) => p.evaluate((i) => Ext.ComponentQuery.query('myaccountmanager #' + i)[0].inputEl.dom.id, id);
    const bouton = () => p.evaluate(() => Ext.ComponentQuery.query('myaccountmanager #pinEnregistrer')[0].getEl().dom.id);
    const resultat = () => p.evaluate(() => { const r = document.querySelector('.pin-resultat'); return r ? { ok: r.getAttribute('data-ok'), texte: r.innerText.trim() } : null; });
    /* mot de passe, code et confirmation tapes, puis deux clics (« Confirmer ? » puis envoi) */
    const essayer = async (code) => {
      await p.fill('#' + await champ('pinMotDePasse'), 'e2etest'); await p.fill('#' + await champ('pinCode'), code); await p.fill('#' + await champ('pinConfirme'), code);
      await p.waitForTimeout(400);
      await p.click('#' + await bouton()); await p.waitForTimeout(500);
      const [r] = await Promise.all([p.waitForResponse((x) => /badge-pin/.test(x.url()) && x.request().method() === 'POST', { timeout: 30000 }), p.click('#' + await bouton())]);
      await p.waitForTimeout(800);
      return { j: await r.json(), ecran: await resultat() };
    };
    const PRIS = 'Ce code PIN est déjà pris : choisissez-en un autre.';
    const TROP = /^Trop d'essais de code PIN aujourd'hui/;

    /* ================= A : alternance code pris / code libre ================= */
    const libres = [pinLibre(), pinLibre(), pinLibre()];
    const suite = [];
    for (let k = 0; k < 3; k++) {
      suite.push(await essayer(PIN_COLLEGUE));
      if (k < 2) { suite.push(await essayer(libres[k])); }
    }
    ok('A. Code du collègue : « déjà pris » (3 fois), sous le bouton, sans dire à qui ; codes libres entre deux : enregistrés',
      [0, 2, 4].every((i) => suite[i].j.success === false && suite[i].ecran.texte === PRIS && !suite[i].ecran.texte.includes(MARQUE))
      && [1, 3].every((i) => suite[i].j.success === true && /^Code PIN enregistré/.test(suite[i].ecran.texte)), JSON.stringify(suite.map((x) => x.ecran)));
    const apres = await essayer(libres[2]);
    ok('A. Après 3 refus « déjà pris » le même jour : un code libre est refusé (« Trop d\'essais de code PIN aujourd\'hui »)', apres.j.success === false && TROP.test(apres.ecran.texte),
      JSON.stringify(apres.ecran));
    const encore = await essayer(PIN_COLLEGUE);
    ok('A. Le code du collègue ne reçoit plus « déjà pris » : même refus que tout autre code (plus rien à apprendre)', encore.j.success === false && TROP.test(encore.ecran.texte)
      && encore.ecran.texte !== PRIS, JSON.stringify(encore.ecran));

    /* ================= B : bilan ================= */
    ok('B. Base : le code du compte = le dernier code accepté ; celui du collègue intact', pinDe(CPT, libres[1]) && !pinDe(CPT, libres[2]) && pinDe(COLLEGUE, PIN_COLLEGUE), '');
    ok('B. Aucune fenêtre ; aucune erreur JavaScript', (await p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).length)) === 0 && erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    try { nettoyerTout(); } catch (e) { ok('Nettoyage', false, e.message); }
    ok('Données du test retirées', q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_badge_pin WHERE lg_USER_ID LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_role_user WHERE lg_USER_ID LIKE '" + MARQUE + "%'") === '0', '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
