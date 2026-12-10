/* MESURE DU 10/12 : delais de la balance vente caisse (reponse et PDF) et de l'export CSV d'une suggestion, avant et
 * apres la branche balance-caisse-1012. A lancer sous le verrou global des mesures, seul, sur un domaine redemarre.
 * Huit jours passes distincts (aucun ne profite du cache d'un autre), puis une seconde lecture (cache) ; l'export CSV
 * est appele dix fois avec une suggestion absente (seule la requete ajoutee du nom du grossiste et l'en-tete varient).
 * Lancement : node outils/mesures/mesure-balance-1012.js <etiquette>
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../../src/test/e2e/outils/poste');
const vues = require('../../src/test/e2e/outils/vues');
const { execFileSync } = require('child_process');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const mediane = (t) => { const s = [...t].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

(async () => {
  const etiquette = process.argv[2] || 'mesure';
  const jours = q("SELECT mvtdate FROM mvttransaction WHERE typeTransaction = 1 AND checked = 1 AND mvtdate BETWEEN CURDATE() - INTERVAL 200 DAY AND CURDATE() - INTERVAL 30 DAY"
    + " GROUP BY mvtdate ORDER BY COUNT(*) DESC LIMIT 8").split('\n').filter(Boolean);
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext()).newPage();
  await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
  const appel = (url) => p.evaluate(async (u) => { const t0 = performance.now(); const r = await fetch(u, { credentials: 'same-origin' }); await r.arrayBuffer(); return { ms: Math.round(performance.now() - t0), statut: r.status }; }, url);
  const res = { balance: [], balanceCache: [], pdf: [], pdfCache: [], csv: [] };
  for (const d of jours) {
    res.balance.push((await appel('../api/v1/balance/balancesalecash?dtStart=' + d + '&dtEnd=' + d)).ms);
    res.balanceCache.push((await appel('../api/v1/balance/balancesalecash?dtStart=' + d + '&dtEnd=' + d)).ms);
    res.pdf.push((await appel('../api/v1/balance/balancesalecash/pdf?dtStart=' + d + '&dtEnd=' + d)).ms);
    res.pdfCache.push((await appel('../api/v1/balance/balancesalecash/pdf?dtStart=' + d + '&dtEnd=' + d)).ms);
  }
  for (let i = 0; i < 10; i++) { res.csv.push((await appel('../api/v1/suggestion/csv?id=ZZE2E-MESURE-' + i)).ms); }
  /* connexion (auth lit desormais le drapeau du mot de passe provisoire) : dix connexions, chacune dans un contexte neuf */
  res.connexion = [];
  const base = p.url().replace(/\/general\/.*$|\/security\/.*$/, '');
  for (let i = 0; i < 10; i++) {
    const ctx = await b.newContext(); const pc = await ctx.newPage();
    await pc.goto(base + '/security/index.html');
    res.connexion.push(await pc.evaluate(async (l) => { const t0 = performance.now(); const r = await fetch('../api/v1/user/auth', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ login: l, password: 'e2etest' }) }); await r.text();
      return Math.round(performance.now() - t0); }, ENV_E2E.LOGIN));
    await ctx.close();
  }
  await b.close();
  const ligne = Object.keys(res).map((k) => k + ' mediane ' + mediane(res[k]) + ' ms (max ' + Math.max(...res[k]) + ')').join(' ; ');
  console.log(etiquette + ' : ' + jours.length + ' jours ; ' + ligne);
  console.log(JSON.stringify(res));
})();
