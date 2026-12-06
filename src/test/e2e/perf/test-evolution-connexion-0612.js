/* CONNEXION, retour du 06/12/2026 : courbe « Évolution du chiffre d'affaires » de l'accueil.
 *
 * Constat : a la connexion, GET tableau-bord/evolution attendait 4,85 s (releve de l'utilisateur sur domain1). La courbe
 * de l'annee en cours relisait deux annees de ventes a chaque expiration de son cache (3 minutes) : 0,8 s sur la copie
 * laborex_v1_db, base seule, davantage sous la charge de la connexion.
 * Correction : mois clos en cache long, seul le mois en cours est relu (26 ms).
 *
 * Vrai chemin : connexion par le formulaire, l'accueil trace la courbe ; deconnexion, attente de l'expiration du cache
 * court (3 min 5 s), reconnexion. Controles :
 *  1. rapprochement : courbe de l'ecran (annee en cours et N-1) = base, mois par mois, apres la 1re et la 2e connexion ;
 *  2. coherence : la somme des 12 mois = le total de l'annee en base ; aucun mois negatif ;
 *  3. delai : a la 2e connexion (cache court expire), la reponse du serveur pour la courbe arrive en moins de 250 ms
 *     (0,8 s et plus sur l'ancien code, qui relit les deux annees) ;
 *  4. « Actualiser » de la carte : courbe relue et toujours egale a la base ;
 *  5. ergonomie : la carte de la courbe est visible et entiere a 1280x600, 1366x768 et 1920x1080 ; aucune erreur JS.
 * Lecture seule (aucune donnee ecrite). Variables : BASE, DB_TEST, ATTENTE_MS (delai d'expiration, 185000 par defaut).
 */
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { BASE, connexion } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const ATTENTE_MS = Number(process.env.ATTENTE_MS || 185000);
const MDP = 'e2etest';

/* meme requete que l'ancienne courbe (getCaGrapheData), sur deux annees */
function base(an) {
  const n0 = new Array(12).fill(0), n1 = new Array(12).fill(0);
  q(`SELECT YEAR(p.dt_UPDATED), MONTH(p.dt_UPDATED), SUM(p.int_PRICE - p.int_PRICE_REMISE) FROM t_preenregistrement p
     WHERE p.lg_TYPE_VENTE_ID <> '5' AND p.int_PRICE > 0 AND p.str_STATUT = 'is_Closed'
     AND p.dt_UPDATED >= '${an - 1}-01-01' AND p.dt_UPDATED < '${an + 1}-01-01' GROUP BY 1, 2`).split('\n').filter(Boolean)
    .forEach((l) => { const [y, m, v] = l.split('\t').map(Number); (y === an ? n0 : n1)[m - 1] = v; });
  const total = Number(q(`SELECT COALESCE(SUM(p.int_PRICE - p.int_PRICE_REMISE), 0) FROM t_preenregistrement p
     WHERE p.lg_TYPE_VENTE_ID <> '5' AND p.int_PRICE > 0 AND p.str_STATUT = 'is_Closed'
     AND p.dt_UPDATED >= '${an}-01-01' AND p.dt_UPDATED < '${an + 1}-01-01'`));
  return { mois: n0, precedente: n1, total };
}

async function connecter(ctx, w, h) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: w, height: h });
  const erreurs = []; p.on('pageerror', (x) => erreurs.push(String(x.message)));
  let reponse = null;
  p.on('requestfinished', (r) => {
    if (r.url().indexOf('tableau-bord/evolution') >= 0 && !reponse) {
      const t = r.timing(); reponse = { attente: Math.round(t.responseStart - t.requestStart), url: r.url() };
    }
  });
  await connexion(p, ENV_E2E.LOGIN, MDP);
  await p.waitForFunction(() => { const t = Ext.ComponentQuery.query('tableaubord')[0]; return t && t.donneesEvolution; }, null, { timeout: 120000 });
  return { p, erreurs, reponse: () => reponse };
}

const ecran = (p) => p.evaluate(() => { const o = Ext.ComponentQuery.query('tableaubord')[0].donneesEvolution;
  return { annee: o.annee, mois: o.mois, precedente: o.precedente }; });

function rapprocher(nom, e, b) {
  const ecarts = [];
  for (let i = 0; i < 12; i++) {
    if (Number(e.mois[i]) !== b.mois[i]) { ecarts.push(`N ${i + 1} : ${e.mois[i]} / ${b.mois[i]}`); }
    if (Number(e.precedente[i]) !== b.precedente[i]) { ecarts.push(`N-1 ${i + 1} : ${e.precedente[i]} / ${b.precedente[i]}`); }
  }
  ok(nom + ' : courbe de l\'écran = base, mois par mois (N et N-1)', ecarts.length === 0, ecarts.join(' ; ') || JSON.stringify(e.mois));
  const somme = e.mois.reduce((a, x) => a + Number(x), 0);
  ok(nom + ' : somme des 12 mois = total de l\'année en base ; aucun mois négatif', somme === b.total
    && e.mois.concat(e.precedente).every((x) => Number(x) >= 0), somme + ' / ' + b.total);
}

async function carteEntiere(p) {
  return p.evaluate(() => {
    const t = Ext.ComponentQuery.query('tableaubord')[0];
    const c = t.corps('evolution');
    if (!c) { return { ok: false, raison: 'carte absente' }; }
    const carte = c.closest('[class*="tb-carte"]') || c.parentNode;
    carte.scrollIntoView({ block: 'center' });
    const r = carte.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 40);
    const dessus = document.elementFromPoint(x, y);
    return { ok: r.width > 200 && r.height > 120 && r.left >= 0 && r.right <= window.innerWidth + 1 && !!dessus && carte.contains(dessus),
      l: Math.round(r.width), h: Math.round(r.height), svg: !!c.querySelector('svg, canvas') };
  });
}

(async () => {
  const an = new Date().getFullYear();
  const b = await ENV_E2E.lancer(chromium);
  try {
    const ctx = await b.newContext();
    /* 1re connexion */
    let s = await connecter(ctx, 1366, 768);
    rapprocher('1re connexion', await ecran(s.p), base(an));
    ok('Aucune erreur JavaScript (1re connexion)', s.erreurs.length === 0, s.erreurs.join(' | '));
    await s.p.evaluate(() => fetch('../api/v1/user/logout', { method: 'POST', credentials: 'same-origin' })).catch(() => {});
    await s.p.close();

    /* expiration du cache court de la courbe (3 min), puis reconnexion */
    console.log('Attente de l\'expiration du cache court : ' + Math.round(ATTENTE_MS / 1000) + ' s');
    await new Promise((r) => setTimeout(r, ATTENTE_MS));
    s = await connecter(ctx, 1366, 768);
    const rep = s.reponse();
    ok('2e connexion (cache court expiré) : réponse du serveur pour la courbe en moins de 250 ms', rep && rep.attente < 250,
      rep ? rep.attente + ' ms' : 'requête non vue');
    rapprocher('2e connexion', await ecran(s.p), base(an));

    /* « Actualiser » : relit tout (frais=1) */
    const avant = await s.p.evaluate(() => Ext.ComponentQuery.query('tableaubord')[0].donneesEvolution);
    const frais = s.p.waitForResponse((r) => r.url().indexOf('tableau-bord/evolution') >= 0 && r.url().indexOf('frais=1') >= 0, { timeout: 60000 }).catch(() => null);
    /* vrai bouton « Actualiser » de l'accueil */
    await s.p.locator('[data-tb="actualiser"]:visible').first().click();
    const rf = await frais;
    if (rf) {
      await s.p.waitForFunction((a) => Ext.ComponentQuery.query('tableaubord')[0].donneesEvolution !== a, avant, { timeout: 30000 }).catch(() => {});
      rapprocher('Actualiser', await ecran(s.p), base(an));
    } else {
      ok('Actualiser : courbe relue (frais=1)', false, 'requête frais=1 non vue');
    }

    /* ergonomie : carte entiere et non recouverte aux trois tailles */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await s.p.setViewportSize({ width: w, height: h });
      await s.p.waitForTimeout(600);
      const c = await carteEntiere(s.p);
      ok(`[${w}x${h}] carte de la courbe visible, entière et non recouverte`, c.ok && c.svg, JSON.stringify(c));
    }
    ok('Aucune erreur JavaScript (2e connexion)', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await b.close();
  }
  const ko = res.filter((x) => !x.c).length;
  console.log(`\n${res.length - ko}/${res.length} ` + (ko ? `— ${ko} constat(s) reproduit(s) ou precondition(s) en echec` : 'OK'));
  process.exit(ko ? 1 : 0);
})();
