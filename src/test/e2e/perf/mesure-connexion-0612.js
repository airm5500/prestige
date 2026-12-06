/* CONNEXION, retour du 06/12/2026 : « analyser, comparer avec RAPPORT_LENTEUR_CONNEXION.md, mesurer avant / apres et
 * reduire les delais ». Releve de l'utilisateur (domain1) : /prestige/general/ 4,66 s d'attente, ws_tree_menu.jsp
 * 2,14 s, tableau de bord : tuiles 3,96 s, evolution 4,85 s, valorisation 2,26 s ; 83 requetes, 21,6 Mo (7,2 Mo
 * transferes), termine en 38,65 s, DOMContentLoaded 6,0 s.
 *
 * Mesure par le vrai formulaire de connexion, comme l'utilisateur : cache vide (nouveau navigateur) puis cache chaud
 * (meme navigateur, deconnexion puis reconnexion), N passes chacune. Pour chaque passe :
 *  - temps serveur (attente du premier octet) et duree de chaque requete, depuis le clic sur « Connexion » ;
 *  - DOMContentLoaded, load, menu rempli, fin du tableau de bord (dernieres tuiles recues) ;
 *  - nombre de requetes, octets recus (corps decompresses) et transferes.
 * Lecture seule. Variables : BASE, E2E_LOGIN, PASSES (3 par defaut), SORTIE (fichier JSON du resultat).
 *   BASE=http://localhost:17090/prestige node src/test/e2e/perf/mesure-connexion-0612.js
 */
const fs = require('fs');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { BASE } = require('../outils/vues');

const PASSES = Number(process.env.PASSES || 3);
const SUIVIES = ['/general/', 'ws_tree_menu.jsp', 'menu-navigation', 'tableau-bord/tuiles', 'tableau-bord/evolution', 'tableau-bord/valorisation',
  'tableau-bord/alertes', 'preferences/tableau-bord', 'ecrans/scripts.js', 'user/auth', 'user/account'];
const mediane = (t) => { const s = t.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

async function passe(ctx) {
  const p = await ctx.newPage();
  const lignes = [];
  let t0 = 0;
  p.on('requestfinished', async (r) => {
    try {
      const tm = r.timing();
      const s = await r.sizes().catch(() => null);
      lignes.push({ url: r.url().replace(BASE, '').split('?')[0], type: r.resourceType(), debut: Math.round(tm.startTime - t0),
        attente: Math.round(tm.responseStart - tm.requestStart), duree: Math.round(tm.responseEnd),
        octets: s ? s.responseBodySize : 0, cache: !s || s.responseHeadersSize === 0 });
    } catch (e) { /* page fermee */ }
  });
  await p.goto(BASE + '/security/index.html', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', ENV_E2E.LOGIN);
  await p.fill('#str_password', 'e2etest');
  const derniereTuile = Promise.all(['tableau-bord/tuiles', 'tableau-bord/evolution', 'tableau-bord/valorisation']
    .map((u) => p.waitForResponse((r) => r.url().indexOf(u) >= 0, { timeout: 300000 }).then(() => Date.now()).catch(() => null)));
  t0 = Date.now();
  await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 300000, waitUntil: 'commit' });
  await p.waitForLoadState('domcontentloaded');
  const dcl = Date.now() - t0;
  await p.waitForLoadState('load');
  const load = Date.now() - t0;
  await p.waitForFunction(() => { const n = window.Ext && Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 300000, polling: 50 });
  const menu = Date.now() - t0;
  const tuiles = (await derniereTuile).filter(Boolean);
  const tableau = tuiles.length ? Math.max(...tuiles) - t0 : null;
  await p.waitForLoadState('networkidle', { timeout: 120000 }).catch(() => {});
  const calme = Date.now() - t0;
  const nav = await p.evaluate(() => performance.getEntriesByType('resource').reduce((a, e) => a + (e.transferSize || 0), 0)
    + (performance.getEntriesByType('navigation')[0] || {}).transferSize || 0);
  const suivies = {};
  SUIVIES.forEach((u) => { const l = lignes.filter((x) => x.url.indexOf(u) >= 0 && x.debut >= -5); if (l.length) { suivies[u] = { attente: l[0].attente, duree: l[0].duree, fois: l.length }; } });
  const res = { dcl, load, menu, tableau, calme, requetes: lignes.filter((x) => x.debut >= -5).length,
    octets: lignes.filter((x) => x.debut >= -5).reduce((a, x) => a + (x.octets || 0), 0), transferes: nav, suivies,
    lentes: lignes.filter((x) => x.attente >= 300).sort((a, b) => b.attente - a.attente).slice(0, 12).map((x) => `${x.url} ${x.attente} ms`) };
  await p.close();
  return res;
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const tout = { base: BASE, date: new Date().toISOString(), froid: [], chaud: [] };
  try {
    for (let i = 0; i < PASSES; i++) {
      const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
      tout.froid.push(await passe(ctx));
      /* cache chaud : meme navigateur, deconnexion par l'API de l'ecran, puis reconnexion */
      const p = await ctx.newPage();
      await p.goto(BASE + '/security/index.html', { waitUntil: 'domcontentloaded' }).catch(() => {});
      await p.evaluate(() => fetch('../api/v1/user/logout', { method: 'POST', credentials: 'same-origin' })).catch(() => {});
      await p.close();
      tout.chaud.push(await passe(ctx));
      await ctx.close();
    }
    const resume = (l) => {
      const r = {};
      ['dcl', 'load', 'menu', 'tableau', 'calme', 'requetes', 'octets', 'transferes'].forEach((k) => { r[k] = mediane(l.map((x) => x[k])); });
      SUIVIES.forEach((u) => { const a = l.map((x) => x.suivies[u] && x.suivies[u].attente); if (a.some((x) => x != null)) { r[u] = mediane(a); } });
      return r;
    };
    tout.resume = { froid: resume(tout.froid), chaud: resume(tout.chaud) };
    console.log(JSON.stringify(tout.resume, null, 1));
    console.log('Requetes lentes (1re passe a froid) : ' + tout.froid[0].lentes.join(' ; '));
    if (process.env.SORTIE) { fs.writeFileSync(process.env.SORTIE, JSON.stringify(tout, null, 1)); }
  } finally {
    await b.close();
  }
})();
