/* SUPPORT D'APPAUL DU 07/12, POINT 5 : page de connexion lente au demarrage du matin. Chaque appel de v1/app/info
 * relisait et analysait les fichiers XML de configuration du poste pour en tirer le nom et la version.
 *
 * MESURE DE TEMPS : a lancer seul sur le poste (verrou global D:/projet/p3/verrou-tests-ecran, aucun autre test).
 *
 * Parcours : la page de connexion est ouverte VUES fois (1366 x 768), comme le poste du matin ; a chaque ouverture :
 *  - rapprochement : nom et version affiches (titre de l'onglet, pied de page) = reponse de v1/app/info, identiques
 *    d'une ouverture a l'autre ;
 *  - delai de v1/app/info mesure par le navigateur (Resource Timing) ;
 * puis APPELS appels directs a la suite (rafale du matin : plusieurs postes, rechargements).
 * Plafonds : mediane et 90e centile sous PLAFOND_MS (defaut 60 ms) pour les deux series.
 * Bilan : la page de connexion n'ecrit rien en base (aucune session, aucune trace).
 * Lancement seul : node src/test/e2e/connexion/test-app-info-delai-0712.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const BASE = process.env.BASE || 'http://localhost:8080/prestige';
const VUES = Number(process.env.VUES || 15), APPELS = Number(process.env.APPELS || 200);
const PLAFOND_MS = Number(process.env.PLAFOND_MS || 60);
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const rang = (t, r) => { const s = t.slice().sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor(r * s.length))]); };
const empreinte = () => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= NOW() - INTERVAL 1 DAY), (SELECT IFNULL(MAX(dt_CREATED), '') FROM t_event_log))");

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  try {
    /* premier appel apres le deploiement : hors mesure (chargement des classes) */
    await p.goto(BASE + '/security/index.html', { waitUntil: 'networkidle' });
    const avant = empreinte();
    const delais = [], vus = [];
    for (let i = 0; i < VUES; i++) {
      const rep = p.waitForResponse((r) => /api\/v1\/app\/info/.test(r.url()), { timeout: 30000 });
      await p.goto(BASE + '/security/index.html?v=' + i, { waitUntil: 'domcontentloaded' });
      const r = await rep;
      const api = await r.json();
      await p.waitForFunction(() => /\S/.test(document.getElementById('pl-version').textContent), null, { timeout: 15000 }).catch(() => {});
      const ecran = await p.evaluate(() => ({ titre: document.title, pied: document.getElementById('pl-version').textContent.trim(),
        delai: (performance.getEntriesByType('resource').filter((e) => /app\/info/.test(e.name)).pop() || {}).duration }));
      const attendu = (api.nom || 'Prestige') + (api.version ? ' · v' + api.version : '');
      vus.push({ attendu, ecran });
      delais.push(ecran.delai);
    }
    const ecarts = vus.filter((v) => v.ecran.titre !== v.attendu || v.ecran.pied !== v.attendu);
    ok('Rapprochement, ' + VUES + ' ouvertures : titre et pied de page = nom et version de v1/app/info', ecarts.length === 0 && vus.length === VUES,
      JSON.stringify(ecarts[0] || vus[0]));
    ok('Nom et version identiques d\'une ouverture à l\'autre', new Set(vus.map((v) => v.attendu)).size === 1, [...new Set(vus.map((v) => v.attendu))].join(' / '));
    const m1 = rang(delais, 0.5), p1 = rang(delais, 0.9);
    ok('Délai de v1/app/info à l\'ouverture de la page : médiane ' + m1 + ' ms, 90e centile ' + p1 + ' ms (plafond ' + PLAFOND_MS + ' ms)',
      m1 <= PLAFOND_MS && p1 <= PLAFOND_MS, delais.map(Math.round).join(' '));
    const rafale = await p.evaluate(async (n) => {
      const t = [];
      for (let i = 0; i < n; i++) { const d = performance.now(); const r = await fetch('../api/v1/app/info', { cache: 'no-store' }); await r.text(); t.push(performance.now() - d); }
      return t;
    }, APPELS);
    const m2 = rang(rafale, 0.5), p2 = rang(rafale, 0.9);
    ok('Rafale de ' + APPELS + ' appels : médiane ' + m2 + ' ms, 90e centile ' + p2 + ' ms (plafond ' + PLAFOND_MS + ' ms)', m2 <= PLAFOND_MS && p2 <= PLAFOND_MS,
      'max ' + rang(rafale, 1) + ' ms');
    ok('Bilan : la page de connexion n\'écrit rien en base', empreinte() === avant, '');
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    const echecs = res.filter((x) => !x).length;
    console.log('\n' + (res.length - echecs) + '/' + res.length + (echecs ? ' ECHEC' : ' OK'));
    process.exit(echecs ? 1 : 0);
  }
})();
