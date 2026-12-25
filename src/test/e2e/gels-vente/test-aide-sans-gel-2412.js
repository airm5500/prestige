/* PLAN DU 24/12, POINT 6 : « AIDE » DU MENU OPTIONS SANS GEL.
 * Constat : « au clic sur aide je vois que les gels augmentent » : alert() arrete la page tant qu'il est ouvert.
 * Preuve par la sonde des gels du produit (parametre SONDE_GELS_ACTIF, remis a la fin) : 32 s apres le chargement
 * (hors demarrage), clic reel sur Options > Aide ; une eventuelle boite du navigateur est laissee 3 s, puis fermee.
 *  - aucun gel de plus au compteur de la sonde ; le numero est affiche dans la page et reste lisible 10 s ;
 *  - l'ecran reste utilisable pendant l'affichage : le menu s'ouvre.
 * Les releves de l'onglet du test sont retires du fichier du serveur, et eux seuls.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const fs = require('fs'), path = require('path');
const { verrouiller, leverVerrous, DOMAINE } = require('./commun-gels');
const { q } = require('../audits/commun');
const LOGS = path.join(process.env.PAYARA_DOMAINE || ('D:/payara5/payara5/glassfish/domains/' + DOMAINE), 'logs');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  verrouiller('aide sans gel (plan 24/12)', false);
  const avant = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SONDE_GELS_ACTIF'");
  let b, onglet = null; const boites = [];
  try {
    q("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = 'SONDE_GELS_ACTIF'");
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    const err = []; p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', async (d) => { boites.push(d.type() + ' : ' + d.message()); await pause(3000); await d.dismiss().catch(() => {}); });
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await p.waitForFunction(() => window.PrestigeSondeGels && PrestigeSondeGels.actif === true, null, { timeout: 60000 });
    onglet = await p.evaluate(() => PrestigeSondeGels.onglet);
    await pause(33000);
    const options = p.locator('#' + await p.evaluate(() => Ext.ComponentQuery.query('splitbutton[tooltip=Options]')[0].getId()) + ' .x-btn-split, #' + await p.evaluate(() => Ext.ComponentQuery.query('splitbutton[tooltip=Options]')[0].getId())).first();
    const c0 = await p.evaluate(() => PrestigeSondeGels.cumul());
    await options.click(); await pause(500);
    await p.locator('.x-menu:visible .x-menu-item').filter({ hasText: /Aide/ }).first().click();
    await pause(boites.length ? 4500 : 1500);
    const c1 = await p.evaluate(() => PrestigeSondeGels.cumul());
    ok('Clic sur Aide : aucun gel de plus à la sonde', c1.gels === c0.gels, c0.gels + ' → ' + c1.gels);
    ok('Aucune boîte du navigateur (alert)', boites.length === 0, boites.join(' | '));
    const numero = () => p.evaluate(() => { const e = [...document.querySelectorAll('body *')].filter((x) => !x.children.length && /07 ?08 ?08 ?00 ?68/.test(x.textContent) && x.offsetParent !== null).pop() || null;
      if (!e) { return null; } const r = e.getBoundingClientRect(); return { t: e.textContent.trim(), dans: r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; });
    const n1 = await numero();
    ok('Le numéro du service est affiché dans la page, dans l\'écran 1280×600', n1 && n1.dans, JSON.stringify(n1));
    await options.click(); await pause(400);
    ok('L\'écran reste utilisable pendant l\'affichage (le menu s\'ouvre)', await p.locator('.x-menu:visible .x-menu-item').filter({ hasText: /Aide/ }).count() > 0);
    await p.keyboard.press('Escape'); await pause(8500);
    ok('Le numéro reste lisible au moins 10 s', !!await numero());
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.message); } finally {
    if (b) { await b.close(); }
    await pause(1500);
    q("UPDATE t_parameters SET str_VALUE = '" + avant + "' WHERE str_KEY = 'SONDE_GELS_ACTIF'");
    const fichiers = fs.readdirSync(LOGS).filter((f) => /^sonde-gels-.*\.log$/.test(f)).map((f) => path.join(LOGS, f));
    const duTest = (l) => { try { return !!onglet && JSON.parse(l).onglet === onglet; } catch (e) { return false; } };
    for (const f of fichiers) { const t = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean), g = t.filter((l) => !duTest(l)); if (g.length !== t.length) { if (g.length) { fs.writeFileSync(f, g.join('\n') + '\n'); } else { fs.rmSync(f); } } }
    ok('Nettoyage : paramètre remis, aucun relevé du test au serveur', q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SONDE_GELS_ACTIF'") === avant && !fichiers.some((f) => fs.existsSync(f) && fs.readFileSync(f, 'utf8').split('\n').some(duTest)));
    leverVerrous();
    const n = res.filter((r) => r.c).length; console.log(n + '/' + res.length + ' OK'); process.exit(n === res.length ? 0 : 1);
  }
})();
