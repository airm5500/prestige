/* PLAN DU 03/12, POINT 10 : Metro (accueil en tuiles), la grille finale s'affiche directement.
 *
 * Defaut (video de l'utilisateur) : au clic sur le logo « Retour au menu principal », « Chargement du menu… », puis les
 * tuiles apparaissent en ligne, collees a gauche, avant de se regrouper au centre en grille.
 *
 * Le test joue le clic de l'utilisateur et releve, a chaque image (requestAnimationFrame) pendant 4 s, la place de
 * chaque tuile dans la mise en page (offsetLeft / offsetTop / taille : l'animation d'arrivee, une transformation, n'y
 * entre pas) et la place du Metro a l'ecran. Attendu : des la premiere image ou une tuile existe, chaque tuile est a
 * sa place finale (a 2 px pres) et le Metro ne bouge pas. Meme controle a l'ouverture d'un menu (groupes de
 * sous-menus), a 1280 x 600, 1366 x 768 et 1920 x 1080. Lecture seule : rien n'est ecrit en base.
 *
 * Lancement seul (verrou des tests d'ecran pris) :
 *   BASE=http://localhost:17090/prestige node src/test/e2e/ergonomie/test-metro-sans-mouvement-0312.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirEcran } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }

/* releve pose dans la page avant le clic : une image toutes les ~16 ms pendant `duree` ms */
const RELEVER = (duree) => {
  window.__releve = [];
  const debut = performance.now();
  const pas = () => {
    const zone = document.querySelector('#mainmenumanager .mt-zone');
    const tuiles = Array.from(document.querySelectorAll('#mainmenumanager .mt-tuile'));
    /* les tuiles de la vue precedente (marquees avant le clic) ne comptent pas : seule la nouvelle vue est relevee */
    if (zone && tuiles.length && !tuiles.some((t) => t.dataset.zzAncienne)) {
      const z = zone.getBoundingClientRect();
      window.__releve.push({ t: Math.round(performance.now() - debut), zone: [Math.round(z.left), Math.round(z.top), Math.round(z.width), Math.round(z.height)],
        tuiles: tuiles.map((t) => { let x = 0; let y = 0; let e = t; while (e && e !== zone) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
          return [x, y, t.offsetWidth, t.offsetHeight, Number(getComputedStyle(t).opacity) > 0.05 ? 1 : 0]; }) });
    }
    if (performance.now() - debut < duree) { requestAnimationFrame(pas); }
  };
  requestAnimationFrame(pas);
};

/* analyse : images qui different de la derniere (place finale) */
function analyser(releve) {
  if (!releve.length) { return { images: 0, bougees: -1 }; }
  const fin = releve[releve.length - 1];
  const loin = (a, b) => Math.abs(a - b) > 2;
  const bougees = releve.filter((r) => r.tuiles.length !== fin.tuiles.length || r.zone.some((v, i) => loin(v, fin.zone[i]))
    || r.tuiles.some((t, i) => [0, 1, 2, 3].some((k) => loin(t[k], fin.tuiles[i][k]))));
  /* « en ligne » : premiere image ou une tuile est visible, toutes sur la meme rangee alors que la grille finale en a plusieurs */
  const premiereVue = releve.find((r) => r.tuiles.some((t) => t[4]));
  const rangees = (r) => new Set(r.tuiles.map((t) => t[1])).size;
  const vuesBougees = bougees.filter((r) => r.tuiles.some((t) => t[4]));
  return { images: releve.length, bougees: bougees.length, vuesBougees: vuesBougees.length, premiere: releve[0].t, derniereBougee: bougees.length ? bougees[bougees.length - 1].t : null,
    rangeesDebut: premiereVue ? rangees(premiereVue) : 0, rangeesFin: rangees(fin), tuiles: fin.tuiles.length,
    exemple: bougees.length ? JSON.stringify({ t: bougees[0].t, zone: bougees[0].zone, t0: bougees[0].tuiles[0], fin: fin.tuiles[0], zoneFin: fin.zone }) : '' };
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  try {
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h } });
      const p = await ctx.newPage();
      p.on('pageerror', (e) => erreurs.push(e.message));
      await connexion(p, ENV_E2E.LOGIN, 'e2etest');
      /* on quitte le Metro (un autre ecran), puis on y revient par le logo, comme l'utilisateur */
      await ouvrirEcran(p, 'GESTION COURANTE', 'Gestion Caisse', 'gestcaissemanager');
      await p.waitForFunction(() => document.querySelectorAll('#mainmenumanager .mt-tuile').length === 0, null, { timeout: 30000 });
      await p.waitForTimeout(1500);
      await p.evaluate(RELEVER, 4000);
      await p.click('.hdr-brand');
      await p.waitForTimeout(4500);
      const accueil = analyser(await p.evaluate(() => window.__releve));
      ok(w + '×' + h + ' : accueil du Metro, chaque tuile apparaît directement à sa place finale (aucun déplacement, Metro immobile)',
        accueil.images > 10 && accueil.bougees === 0, JSON.stringify(accueil));
      ok(w + '×' + h + ' : accueil, jamais de tuiles « en ligne » avant la grille', accueil.rangeesDebut === accueil.rangeesFin, accueil.rangeesDebut + ' rangée(s) au début, ' + accueil.rangeesFin + ' à la fin');
      /* ouverture d'un menu : groupes de sous-menus */
      await p.evaluate(() => document.querySelectorAll('#mainmenumanager .mt-tuile').forEach((t) => { t.dataset.zzAncienne = '1'; }));
      await p.evaluate(RELEVER, 3000);
      await p.locator('#mainmenumanager .mt-tuile').first().click();
      await p.waitForTimeout(3500);
      const menu = analyser(await p.evaluate(() => window.__releve));
      ok(w + '×' + h + ' : ouverture d\'un menu, tuiles des sous-menus directement à leur place', menu.images > 10 && menu.bougees === 0, JSON.stringify(menu));
      await ctx.close();
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    const ko = res.filter((x) => !x).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' échec(s)' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
