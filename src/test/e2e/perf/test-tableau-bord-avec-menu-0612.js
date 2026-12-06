/* CONNEXION, retour du 06/12/2026 : le tableau de bord de l'accueil attendait la fin du menu pour lancer ses lectures.
 * Releve de l'utilisateur (domain1) : menu 6,6 -> 8,73 s, puis seulement tuiles (8,87 -> 12,83 s), evolution
 * (8,91 -> 13,76 s), valorisation (8,91 -> 11,16 s) : tableau complet a 13,8 s.
 * Correction : preferences lues tout de suite, tuiles / evolution / valorisation lancees pendant le chargement du menu ;
 * le tableau est toujours construit apres le menu (cartes reservees a un droit du menu) et reprend ces reponses.
 *
 * Vrai chemin : connexion par le formulaire ; le menu (ws_tree_menu.jsp) est retarde de 2,5 s par le test, comme sur
 * domain1. Controles :
 *  1. delai : tuiles, evolution et valorisation demandees AVANT l'arrivee du menu ;
 *  2. une seule lecture de chacune pendant l'ouverture (pas de double lecture) ;
 *  3. tableau complet (tuiles et courbe dessinees) au plus 1,5 s apres l'arrivee du menu ;
 *  4. rapprochement : tuile CA et courbe de l'ecran = API ; carte « Activite des equipes » presente si et seulement si
 *     le menu de l'utilisateur la contient ;
 *  5. carte retiree (preference « evolution » retiree) : sa lecture n'est pas lancee d'avance ; preference remise ;
 *  6. « Actualiser » : nouvelles lectures (frais=1), dessin a jour ;
 *  7. ergonomie : tuiles visibles et non recouvertes a 1280x600, 1366x768, 1920x1080 ; aucune erreur JavaScript.
 * Lecture seule, sauf la preference du tableau de bord du compte de test, remise a l'identique a la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { BASE, connexion } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const RETARD_MENU = Number(process.env.RETARD_MENU || 2500);
/* menu : JSP historique ou route REST (retours du 06/12) */
const MENU = /ws_tree_menu\.jsp|api\/v1\/menu-navigation/;
const LENTES = ['tableau-bord/tuiles', 'tableau-bord/evolution', 'tableau-bord/valorisation'];

async function ouvrir(ctx) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 1366, height: 768 });
  const erreurs = []; p.on('pageerror', (x) => erreurs.push(String(x.message)));
  const ev = [];
  let t0 = 0;
  p.on('request', (r) => {
    const u = r.url();
    if (MENU.test(u) || LENTES.some((x) => u.indexOf(x) >= 0)) { ev.push({ quoi: 'dem', url: u, t: Date.now() - t0 }); }
  });
  p.on('requestfinished', (r) => {
    const u = r.url();
    if (MENU.test(u) || LENTES.some((x) => u.indexOf(x) >= 0)) { ev.push({ quoi: 'fin', url: u, t: Date.now() - t0 }); }
  });
  await p.route(MENU, async (route) => {
    await new Promise((r) => setTimeout(r, RETARD_MENU));
    await route.continue();
  });
  t0 = Date.now();
  await connexion(p, ENV_E2E.LOGIN, 'e2etest');
  await p.waitForFunction(() => { const t = Ext.ComponentQuery.query('tableaubord')[0];
    const ca = t && t.q('[data-tuile="ca"] .tb-v'); return t && t.donneesEvolution && ca && ca.textContent !== '…'; }, null, { timeout: 120000 });
  const complet = Date.now() - t0;
  await p.waitForTimeout(1500);
  return { p, erreurs, ev, complet };
}

const premier = (ev, quoi, morceau) => ev.find((e) => e.quoi === quoi && (morceau instanceof RegExp ? morceau.test(e.url) : e.url.indexOf(morceau) >= 0));
const compte = (ev, morceau) => ev.filter((e) => e.quoi === 'dem' && e.url.indexOf(morceau) >= 0).length;

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  let prefsOrigine = null, pApi = null;
  try {
    const ctx = await b.newContext();
    let s = await ouvrir(ctx);
    pApi = s.p;
    const finMenu = premier(s.ev, 'fin', MENU);
    const debuts = LENTES.map((m) => premier(s.ev, 'dem', m));
    ok('1. Tuiles, évolution et valorisation demandées avant l\'arrivée du menu', !!finMenu && debuts.every((d) => d && d.t < finMenu.t),
      'menu reçu à ' + (finMenu && finMenu.t) + ' ms ; demandes à ' + debuts.map((d) => d && d.t).join(' / ') + ' ms');
    ok('2. Une seule lecture de chacune pendant l\'ouverture', LENTES.every((m) => compte(s.ev, m) === 1), LENTES.map((m) => compte(s.ev, m)).join(' / '));
    ok('3. Tableau complet au plus 1,5 s après l\'arrivée du menu', !!finMenu && s.complet - finMenu.t <= 1500,
      'complet à ' + s.complet + ' ms, menu à ' + (finMenu && finMenu.t) + ' ms');

    /* 4. rapprochement */
    const r = await s.p.evaluate(async () => {
      const t = Ext.ComponentQuery.query('tableaubord')[0];
      const a = t.alertesPrefs();
      const tu = await (await fetch('../api/v1/tableau-bord/tuiles?date=' + t.jour() + '&achats=' + (t.prefs.achats || 'saisie') + '&rup=' + a.rup + '&frais=0', { credentials: 'same-origin' })).json();
      const ev = await (await fetch('../api/v1/tableau-bord/evolution?annee=' + t.donneesEvolution.annee + '&frais=0', { credentials: 'same-origin' })).json();
      return { caEcran: t.q('[data-tuile="ca"] .tb-v').textContent, caApi: t.fmt(tu.ca),
        courbeEcran: JSON.stringify([t.donneesEvolution.mois, t.donneesEvolution.precedente]), courbeApi: JSON.stringify([ev.mois, ev.precedente]),
        activite: !!t.q('[data-carte="activite"]') || !!t.q('[data-id="activite"]'), droitActivite: !!t.menu('activiteequipes'),
        retiree: (t.prefs.retires || []).indexOf('activite') >= 0 };
    });
    ok('4. Tuile CA de l\'écran = API', r.caEcran === r.caApi, r.caEcran + ' / ' + r.caApi);
    ok('4. Courbe de l\'écran = API (N et N-1)', r.courbeEcran === r.courbeApi, r.courbeEcran.slice(0, 200));
    ok('4. Carte « Activité des équipes » présente si et seulement si le menu la contient (menu arrivé après les lectures)',
      r.activite === (r.droitActivite && !r.retiree), JSON.stringify(r).slice(-120));
    ok('Aucune erreur JavaScript (ouverture)', s.erreurs.length === 0, s.erreurs.join(' | '));

    /* 6. Actualiser */
    const frais = s.p.waitForResponse((x) => x.url().indexOf('tableau-bord/tuiles') >= 0 && x.url().indexOf('frais=1') >= 0, { timeout: 60000 }).catch(() => null);
    await s.p.locator('[data-tb="actualiser"]:visible').first().click();
    const rf = await frais;
    await s.p.waitForTimeout(1500);
    const caApres = await s.p.evaluate(() => Ext.ComponentQuery.query('tableaubord')[0].q('[data-tuile="ca"] .tb-v').textContent);
    ok('6. Actualiser : tuiles relues (frais=1) et dessinées', !!rf && caApres !== '…' && caApres !== '—', caApres);

    /* 7. ergonomie */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await s.p.setViewportSize({ width: w, height: h });
      await s.p.waitForTimeout(600);
      const v = await s.p.evaluate(() => {
        const t = Ext.ComponentQuery.query('tableaubord')[0];
        const z = t.q('[data-tuile="ca"]');
        const tuile = z.closest('.tb-tuile');
        tuile.scrollIntoView({ block: 'nearest' });
        const b = tuile.getBoundingClientRect();
        const d = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { ok: b.width > 80 && b.bottom <= window.innerHeight && b.right <= window.innerWidth && !!d && tuile.contains(d), l: Math.round(b.width) };
      });
      ok(`7. [${w}x${h}] tuiles visibles et non recouvertes`, v.ok, JSON.stringify(v));
    }
    ok('Aucune erreur JavaScript (actualiser, tailles)', s.erreurs.length === 0, s.erreurs.join(' | '));

    /* 5b. contre-verification de Codex : lecture d'avance repondue en echec (HTTP 200, success:false, serveur charge
       pendant le menu) : la carte relit normalement au lieu d'afficher « indisponible » */
    {
      const p2 = await ctx.newPage();
      let vues = 0;
      await p2.route(/tableau-bord\/tuiles/, async (route) => {
        vues++;
        if (vues === 1) { await route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":false,"erreur":true}' }); } else { await route.continue(); }
      });
      await p2.route(MENU, async (route) => { await new Promise((r) => setTimeout(r, RETARD_MENU)); await route.continue(); });
      const err2 = []; p2.on('pageerror', (x) => err2.push(String(x.message)));
      await p2.goto(BASE + '/general/', { waitUntil: 'domcontentloaded' });
      await p2.waitForFunction(() => { const t = Ext.ComponentQuery.query('tableaubord')[0];
        const ca = t && t.q('[data-tuile="ca"] .tb-v'); return ca && ca.textContent !== '…'; }, null, { timeout: 120000 });
      await p2.waitForTimeout(1500);
      const ca2 = await p2.evaluate(() => Ext.ComponentQuery.query('tableaubord')[0].q('[data-tuile="ca"] .tb-v').textContent);
      ok('5b. Lecture d\'avance des tuiles en échec (success:false) : relue normalement, tuile CA dessinée', ca2 !== '—' && vues === 2, 'CA « ' + ca2 + ' », ' + vues + ' lecture(s)');
      ok('Aucune erreur JavaScript (avance en échec)', err2.length === 0, err2.join(' | '));
      await p2.close();
    }

    /* 5. carte retiree : pas de lecture d'avance */
    prefsOrigine = await s.p.evaluate(async () => (await (await fetch('../api/v1/preferences/tableau-bord', { credentials: 'same-origin' })).json()));
    const valeur = Object.assign({}, (prefsOrigine && prefsOrigine.valeur) || {});
    valeur.retires = ((valeur.retires || []).filter((x) => x !== 'evolution')).concat(['evolution']);
    await s.p.evaluate(async (v) => fetch('../api/v1/preferences/tableau-bord', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) }), valeur);
    await s.p.close();
    s = await (async () => {
      const p = await ctx.newPage();
      const ev = []; const erreurs = []; p.on('pageerror', (x) => erreurs.push(String(x.message)));
      p.on('request', (x) => { if (LENTES.some((m) => x.url().indexOf(m) >= 0)) { ev.push({ quoi: 'dem', url: x.url(), t: 0 }); } });
      await p.goto(BASE + '/general/', { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => { const t = Ext.ComponentQuery.query('tableaubord')[0];
        const ca = t && t.q('[data-tuile="ca"] .tb-v'); return ca && ca.textContent !== '…'; }, null, { timeout: 120000 });
      await p.waitForTimeout(2500);
      return { p, ev, erreurs };
    })();
    pApi = s.p;
    ok('5. Carte « Évolution » retirée : aucune lecture de la courbe (ni d\'avance ni après)', compte(s.ev, 'tableau-bord/evolution') === 0
      && compte(s.ev, 'tableau-bord/tuiles') === 1, s.ev.map((e) => e.url.replace(/^.*tableau-bord\//, '').split('?')[0]).join(', '));
    ok('Aucune erreur JavaScript (carte retirée)', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    try {
      if (pApi && prefsOrigine) {
        const remis = await pApi.evaluate(async (v) => { await fetch('../api/v1/preferences/tableau-bord', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(v) });
          return JSON.stringify((await (await fetch('../api/v1/preferences/tableau-bord', { credentials: 'same-origin' })).json()).valeur || {}); }, (prefsOrigine.valeur) || {});
        ok('Préférence du tableau de bord remise à l\'identique', remis === JSON.stringify(prefsOrigine.valeur || {}), remis.slice(0, 200));
      }
    } catch (e) { ok('Préférence remise', false, e.message); }
    await b.close();
  }
  const ko = res.filter((x) => !x.c).length;
  console.log(`\n${res.length - ko}/${res.length} ` + (ko ? `— ${ko} constat(s) reproduit(s) ou precondition(s) en echec` : 'OK'));
  process.exit(ko ? 1 : 0);
})();
