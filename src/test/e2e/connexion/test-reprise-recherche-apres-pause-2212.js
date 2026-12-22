/* SIGNALEMENT DU 22/12 (version de mai) : FICHE ARTICLE, RECHERCHE RELANCEE APRES 2 A 3 MINUTES SANS RIEN FAIRE = 12 A 14 S.
 *
 * Minutage releve sur le poste : « Resolution DNS » 5,5 a 6,4 s, attente du serveur 0,6 a 1,5 s. Le navigateur avait ferme sa
 * connexion pendant la pause ; il devait redemander l'adresse du nom « serveur », que le reseau rend lentement.
 * Depuis le 15/12, chaque ecran ouvert interroge le serveur toutes les 10 s : une connexion reste ouverte.
 *
 * Deux postes (contextes separes), meme recherche au clavier avant et apres une vraie pause de PAUSE secondes :
 *  - version actuelle : la recherche reprend une connexion ouverte, donc aucune resolution de nom ni nouvelle connexion ;
 *  - temoin, releves periodiques coupes pendant la pause (comportement de mai) : nouvelle connexion, le defaut revient.
 * Lecture seule. Lancement seul : node src/test/e2e/connexion/test-reprise-recherche-apres-pause-2212.js
 */
const { chromium } = require('playwright-core');
const A = require('../audits/commun');
const ENV_E2E = require('../outils/poste');
const { ok } = A;
const PAUSE = Number(process.env.PAUSE || 180);

async function poste(b, nom) {
  const p = await (await b.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
  await p.goto(process.env.BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 40000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await p.evaluate(() => { testextjs.app.getController('App').onLoadNewComponent('famillemanager', 'Fiche Article', ''); });
  await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('famillemanager')[0]; return m && m.isVisible(true) && m.fmField('rechecher') && !m.getStore().isLoading(); }, null, { timeout: 40000 });
  await p.waitForTimeout(1500);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Network.enable');
  const vus = [];
  cdp.on('Network.responseReceived', (e) => { if (/^http/.test(e.response.url)) { vus.push({ url: e.response.url.replace(/^.*\/api\/v1\//, '').replace(/\?.*/, ''), reprise: e.response.connectionReused, dns: e.response.timing ? e.response.timing.dnsStart >= 0 : null }); } });
  const chercher = async (texte) => {
    const id = await p.evaluate(() => Ext.ComponentQuery.query('famillemanager')[0].fmField('rechecher').inputEl.dom.id);
    await p.click('#' + id);
    await p.keyboard.press('Control+A');
    vus.length = 0;
    const t0 = Date.now();
    const rep = p.waitForResponse((r) => /produit-search\/fiche/.test(r.url()) && r.url().includes(texte), { timeout: 30000 });
    await p.keyboard.type(texte, { delay: 40 });
    await p.keyboard.press('Enter');
    const r = await rep, j = await r.json();
    await p.waitForTimeout(700);
    return { total: j.total, ms: Date.now() - t0 - 700, premiere: vus.filter((v) => /produit-search\/fiche/.test(v.url))[0], tous: vus.slice() };
  };
  return { nom, p, vus, chercher };
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  try {
    const actuel = await poste(b, 'actuel'), temoin = await poste(b, 'temoin');
    const a0 = await actuel.chercher('para'), t0 = await temoin.chercher('para');
    ok('Avant la pause : même recherche, même nombre d\'articles sur les deux postes', a0.total > 0 && a0.total === t0.total, a0.total + ' / ' + t0.total);
    await temoin.p.route('**/*', (r) => r.abort());
    actuel.vus.length = 0;
    await actuel.p.waitForTimeout(PAUSE * 1000);
    const releves = actuel.vus.slice();
    ok('Pause de ' + PAUSE + ' s : le poste interroge le serveur de lui-même au moins toutes les 15 s', releves.length >= PAUSE / 15, releves.length + ' échanges, dont ' + releves.filter((v) => !v.reprise).length + ' nouvelle(s) connexion(s)');
    await temoin.p.unroute('**/*');
    const a1 = await actuel.chercher('doli'), t1 = await temoin.chercher('doli');
    ok('Témoin (sans relevés, comme en mai) : la recherche ouvre une nouvelle connexion, le défaut est bien reproduit', t1.premiere && t1.premiere.reprise === false, JSON.stringify(t1.premiere));
    ok('Version actuelle : la recherche reprend une connexion ouverte, sans résolution de nom', a1.premiere && a1.premiere.reprise === true && !a1.premiere.dns, JSON.stringify(a1.premiere) + ' ' + a1.ms + ' ms');
    ok('Même résultat sur les deux postes après la pause', a1.total === t1.total, a1.total + ' / ' + t1.total);
    console.log('INFO  requêtes de la reprise, version actuelle : ' + a1.tous.map((v) => v.url + (v.reprise ? '' : ' (NOUVELLE CONNEXION)')).join(', '));
  } catch (e) {
    ok('Parcours sans exception', false, String(e && e.stack).slice(0, 600));
  } finally {
    await b.close().catch(() => {});
    process.exit(A.bilan() ? 1 : 0);
  }
})();
