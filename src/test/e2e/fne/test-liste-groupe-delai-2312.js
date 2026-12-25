/* DELAI DE LA LISTE « Factures Compagnies Ass » (23/12) : la liste compte les factures certifiees a la FNE, soit deux
 * requetes de plus par page. Lecture seule : 10 pages de 20 lignes sur toute la base, 6 passages, le premier ecarte.
 * MESURE=1 : affiche la mesure sans exiger les compteurs (comparaison avec une version anterieure).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const PLAFOND = 1500; // mediane, en ms
let bons = 0, total = 0;
const ok = (n, c, d) => { total++; bons += c ? 1 : 0; console.log((c ? 'PASS' : 'FAIL') + '  ' + n + '  [' + d + ']'); };
(async () => {
  const b = await ENV_E2E.lancer(chromium);
  try {
    const p = await (await b.newContext()).newPage();
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const r = await p.evaluate(async () => {
      const t = []; let lignes = 0, factures = 0, compteurs = 0, ecarts = 0; const attendu = {};
      for (let tour = 0; tour < 6; tour++) {
        for (let page = 0; page < 10; page++) {
          const d = performance.now();
          const rep = await fetch(`../api/v1/groupe-tierspayant/invoices?dt_start=2020-01-01&dt_end=2030-01-01&start=${page * 20}&limit=20&_dc=${d}`), texte = await rep.text(), duree = performance.now() - d, j = JSON.parse(texte);
          /* une reponse en erreur, rapide, ne doit pas compter comme une bonne mesure */
          if (!rep.ok || (tour && j.data.length !== attendu[page])) { ecarts++; }
          attendu[page] = j.data.length;
          if (tour) { t.push(duree); } else { lignes += j.data.length; j.data.forEach((g) => { factures += Number(g.NBFACTURES); compteurs += 'NB_CERTIFIEES' in g && 'NB_CERTIFIEES_TEST' in g ? 1 : 0; }); }
        }
      }
      t.sort((x, y) => x - y);
      return { mesures: t.length, ecarts, lignes, factures, compteurs, mediane: Math.round(t[t.length >> 1]), p90: Math.round(t[Math.floor(t.length * 0.9)]), max: Math.round(t[t.length - 1]) };
    });
    ok('Liste : pages lues, compteurs présents sur chaque ligne', r.lignes > 0 && r.ecarts === 0 && (process.env.MESURE || r.compteurs === r.lignes), JSON.stringify(r));
    ok(`Délai d'une page sous ${PLAFOND} ms (médiane)`, r.mediane < PLAFOND, r.mediane + ' ms');
  } finally { await b.close(); }
  console.log(`${bons}/${total} controles au vert`);
  process.exit(bons === total ? 0 : 1);
})();
