/* PLAN DU 24/12, POINT 3 : FICHE ARTICLE, COLONNE « Stock (RAY + RES) », PRESENTATION C.
 * Demande : « meme si l'un des stock = 0 l'afficher » ; RAY peu visible en gris. Choix de l'utilisateur : pastilles a
 * fond clair sans contour ; RAY #083f78 sur #d9e9f9, RES #4b0096 sur #e9dcfa, valeur a 0 #5a6b7a sur #eef1f4.
 * Fiches d'essai (marque ZZE2ERAYRES, retirees) : rayon et reserve varies (0, quatre chiffres, sans reserve, negatif).
 * Par le menu, recherche de la marque, a 1280×600 :
 *  - RAY et RES sur chaque ligne ; rapprochement ecran = base (rayon, reserve, total), ligne par ligne ;
 *  - couleurs choisies, sans contour, contraste de 4,5 au moins ; meme abscisse sur toutes les lignes ; une ligne.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const F = require('../outils/fiches-essai')('ZZE2ERAYRES');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const JEU = [[4, 0, true], [0, 0, true], [0, 7, true], [4999, 4999, true], [1234, 0, true], [1, 1500, true], [12, 0, false], [0, 0, false], [-3, 5, true]];
const ATTENDU = { ray: ['8,63,120', '217,233,249'], res: ['75,0,150', '233,220,250'], zero: ['90,107,122', '238,241,244'] };

(async () => {
  let b;
  try {
    F.retirer();
    const f = JEU.map(([rayon, reserve, enReserve], i) => F.creer(i, { rayon, reserve, enReserve, capacite: 10, seuil: 2 }));
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    const err = []; p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await V.ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager')[0] && Ext.ComponentQuery.query('famillemanager')[0].rendered, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await p.locator('input[placeholder="Recherche"]').filter({ visible: true }).first().click();
    await p.keyboard.press('Control+A'); await p.keyboard.type('ZZE2ERAYRES'); await p.keyboard.press('Enter');
    await p.waitForFunction((n) => { const s = Ext.ComponentQuery.query('famillemanager')[0].getStore(); return !s.isLoading() && s.getCount() === n; }, JEU.length, { timeout: 60000 });
    await p.waitForTimeout(800);
    const vu = await p.evaluate(() => { const g = Ext.ComponentQuery.query('famillemanager')[0], col = g.down('#stockUnifie');
      const lum = (c) => { const [r, v, b2] = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * v + 0.0722 * b2; };
      const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
      return g.getStore().getRange().map((r) => { const td = g.getView().getCell(r, col).dom, t = td.getBoundingClientRect();
        const puce = (nom) => { const e = [...td.querySelectorAll('span')].filter((x) => !x.children.length && new RegExp('^' + nom + ' ').test(x.textContent))[0]; if (!e) { return null; }
          const z = e.getBoundingClientRect(), s = getComputedStyle(e), c = rgb(s.color), n = rgb(s.backgroundColor), a = lum(c.slice(0, 3)), f2 = lum(n.slice(0, 3));
          return { v: Number(e.textContent.slice(4)), x: Math.round(z.left - t.left), y: Math.round(z.top), droite: Math.round(z.right - t.right), c: c.join(), fond: n.join(), bord: parseFloat(s.borderTopWidth), contraste: Math.round((Math.max(a, f2) + 0.05) / (Math.min(a, f2) + 0.05) * 10) / 10 }; };
        return { cip: String(r.get('int_CIP')).trim(), total: Number(td.querySelector('b').textContent), ray: puce('RAY'), res: puce('RES') }; }); });
    const tous = vu.every((l) => l.ray && l.res);
    ok('RAY et RES affichés sur chaque ligne, même à 0 et sans réserve', tous, vu.filter((l) => !l.ray || !l.res).map((l) => l.cip).join(', ') || 'toutes');
    f.forEach((x) => { const l = vu.find((y) => y.cip === x.cip) || {};
      const [r, s] = F.q(`SELECT CONCAT(s.int_NUMBER_AVAILABLE, '|', IFNULL((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '1'), 0)) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = '${x.id}' AND s.lg_EMPLACEMENT_ID = '1'`).split('|').map(Number);
      ok(`Rapprochement écran = base : rayon ${r}, réserve ${s}, total ${r + s}`, l.ray && l.res && l.ray.v === r && l.res.v === s && l.total === r + s); });
    const juste = (x, nom) => { const a = x.v === 0 ? ATTENDU.zero : ATTENDU[nom]; return x.c === a[0] && x.fond === a[1] && x.bord === 0 && x.contraste >= 4.5; };
    ok('Couleurs de la présentation C, sans contour, contraste de 4,5 au moins (valeurs, zéros, négatif)', tous && vu.every((l) => juste(l.ray, 'ray') && juste(l.res, 'res')), JSON.stringify(vu.slice(0, 2)));
    const un = (a) => new Set(a).size === 1;
    ok('Alignement : RAY et RES à la même abscisse sur toutes les lignes (jusqu\'à quatre chiffres)', tous && un(vu.map((l) => l.ray.x)) && un(vu.map((l) => l.res.x)), vu.map((l) => (l.ray && l.ray.x) + '/' + (l.res && l.res.x)).join(' '));
    ok('Une seule ligne, rien ne déborde de la colonne à 1280×600', tous && vu.every((l) => l.ray.y === l.res.y && l.res.droite <= 0), vu.map((l) => l.res && l.res.droite).join(' '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.message); } finally {
    if (b) { await b.close(); }
    F.retirer(); ok('Nettoyage : fiches d\'essai retirées', F.restes() === '0', F.restes());
    const n = res.filter((r) => r.c).length; console.log(n + '/' + res.length + ' OK'); process.exit(n === res.length ? 0 : 1);
  }
})();
