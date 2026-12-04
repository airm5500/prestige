/* PLAN DU 04/12, POINT 8 : tableau de bord, « Achats par grossiste (mois) » reduit pour que les deux « Top 5 » du
 * jour (CA, quantites) soient cote a cote, sans zone vide.
 * Test d'ergonomie de l'ecran complet, a 1280 x 600, 1366 x 768 et 1920 x 1080, disposition par defaut (preferences
 * de l'utilisateur retirees puis remises), a une date passee qui a des ventes :
 *   - positions mesurees de chaque carte dans la grille ;
 *   - « Top 5 du chiffre d'affaires (jour) » et « Top 5 des quantites vendues (jour) » sur la meme ligne, l'un a cote
 *     de l'autre, et « Achats par grossiste (mois) » sur cette meme ligne, de meme largeur qu'eux ;
 *   - aucune zone vide : chaque ligne de la grille va du bord gauche au bord droit, ecarts reguliers ;
 *   - rien de coupe : ni titre ni contenu de carte ne deborde ;
 *   - molette jusqu'a la derniere carte : elle est entierement visible et c'est elle qui recoit le clic ;
 *   - memes chiffres a chaque taille d'ecran dans les trois cartes ; avec TB_REFERENCE=<fichier>, le contenu des
 *     cartes est ecrit (premier passage, ancien code) puis compare (nouveau code) : memes chiffres qu'avant.
 * Rien n'est ecrit en base hors la preference du tableau de bord, remise a la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const { connexion } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const TAILLES = [[1280, 600], [1366, 768], [1920, 1080]];
const SUIVIES = ['grossistes', 'topca', 'topqte'];

(async () => {
  /* date passee qui a des ventes (les tops du jour ne sont pas vides) */
  const D = q("SELECT DATE(dt_UPDATED) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND int_PRICE > 0 AND b_IS_CANCEL = 0 AND dt_UPDATED >= (SELECT MAX(dt_UPDATED) FROM t_preenregistrement) - INTERVAL 40 DAY GROUP BY DATE(dt_UPDATED) ORDER BY COUNT(*) DESC LIMIT 1");
  const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
  const prefAvant = q("SELECT COUNT(*) FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'") === '1'
    ? q("SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'") : null;
  q("DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'");
  ok('Précondition : une date passée avec des ventes (' + D + ')', !!D);
  const contenus = {};
  const b = await ENV_E2E.lancer(chromium);
  try {
    for (const [L, H] of TAILLES) {
      const nom = L + '×' + H;
      const p = await (await b.newContext({ viewport: { width: L, height: H } })).newPage();
      const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
      await connexion(p, ENV_E2E.LOGIN, 'e2etest');
      await p.waitForFunction(() => testextjs.view.tableaubord && Ext.ComponentQuery.query('tableaubord').length, null, { timeout: 90000 });
      await p.evaluate((d) => { testextjs.view.tableaubord.TableauBord.dateForcee = d; const t = Ext.ComponentQuery.query('tableaubord')[0]; t.body.dom.scrollTop = 0; t.chargerPreferences(() => t.construire()); }, D);
      await p.waitForFunction(() => document.querySelectorAll('.tb-grille .tb-carte').length > 5, null, { timeout: 60000 });
      /* molette jusqu'en bas : chaque carte devient visible et se charge */
      const corps = await p.evaluate(() => { const r = Ext.ComponentQuery.query('tableaubord')[0].body.dom.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 200) }; });
      await p.mouse.move(corps.x, corps.y);
      for (let i = 0; i < 80; i++) {
        const fin = await p.evaluate(() => { const d = Ext.ComponentQuery.query('tableaubord')[0].body.dom; return d.scrollTop + d.clientHeight >= d.scrollHeight - 1; });
        if (fin) { break; }
        await p.mouse.wheel(0, 300); await p.waitForTimeout(120);
      }
      await p.waitForFunction(() => !Array.from(document.querySelectorAll('.tb-grille .tb-c')).some((c) => c.querySelector('.tb-attente')), null, { timeout: 90000 }).catch(() => {});
      await p.waitForTimeout(1500);
      /* souris hors des cartes : une carte survolee se souleve de 2 px (.tb-carte:hover) */
      await p.mouse.move(1, 1);
      /* apparition animee des cartes (decalage vertical) : mesure une fois les animations finies */
      await p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'), null, { timeout: 15000 }).catch(() => {});
      const m = await p.evaluate(() => {
        const t = Ext.ComponentQuery.query('tableaubord')[0], g = t.body.dom.querySelector('.tb-grille'), gr = g.getBoundingClientRect();
        const cs = getComputedStyle(g);
        return { gl: 0, gw: Math.round(gr.width), gap: parseFloat(cs.columnGap) || 0, colonnes: cs.gridTemplateColumns.split(' ').length,
          cartes: Array.from(g.querySelectorAll('.tb-carte')).map((c) => { const r = c.getBoundingClientRect(), k = c.querySelector('.tb-c'), te = c.querySelector('.tb-tete');
            return { id: c.getAttribute('data-carte'), l: Math.round(r.left - gr.left), t: Math.round(r.top - gr.top), w: Math.round(r.width), h: Math.round(r.height),
              /* coupe = ce qui depasse du cadre de la carte (overflow hidden) : texte, tableaux, graphiques, boutons */
              coupeCorps: Math.round(Math.max(0, ...Array.from(k.querySelectorAll('*')).filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
                .map((e) => { const x = e.getBoundingClientRect(); return x.width && x.height ? Math.max(x.right - r.right, x.bottom - r.bottom, r.left - x.left) : 0; }))),
              coupeTete: Math.max(0, te.scrollWidth - te.clientWidth),
              coupeQui: (Array.from(k.querySelectorAll('*')).filter((e) => e.getClientRects().length).map((e) => { const x = e.getBoundingClientRect();
                return { e: e.tagName + '.' + String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className).slice(0, 30), d: Math.round(Math.max(x.right - r.right, x.bottom - r.bottom, r.left - x.left)) }; })
                .sort((a, b2) => b2.d - a.d)[0] || {}),
              texte: k.innerText.replace(/\s+/g, ' ').trim() }; }) };
      });
      console.log('      ' + nom + ' : ' + m.cartes.map((c) => `${c.id}(${c.l},${c.t} ${c.w}x${c.h})`).join(' '));
      const C = (id) => m.cartes.find((c) => c.id === id);
      const ca = C('topca'), qte = C('topqte'), gro = C('grossistes');
      ok(nom + ' : les trois cartes sont affichées', ca && qte && gro);
      if (!(ca && qte && gro)) { await p.context().close(); continue; }
      ok(nom + ' : les deux « Top 5 » du jour sont côte à côte (même ligne, CA puis quantités)',
        ca.t === qte.t && Math.abs(qte.l - (ca.l + ca.w + m.gap)) <= 2, `CA ${ca.l},${ca.t} ${ca.w} ; Qté ${qte.l},${qte.t}`);
      ok(nom + ' : « Achats par grossiste » sur la même ligne, de même largeur qu\'un Top 5',
        gro.t === ca.t && Math.abs(gro.w - ca.w) <= 2 && gro.l + gro.w + m.gap - ca.l <= 2, `grossistes ${gro.l},${gro.t} ${gro.w} ; CA ${ca.w}`);
      /* lignes de la grille : cartes de meme haut */
      const lignes = {};
      m.cartes.forEach((c) => { (lignes[c.t] = lignes[c.t] || []).push(c); });
      const vides = [];
      Object.keys(lignes).forEach((t) => {
        const l = lignes[t].sort((a, b2) => a.l - b2.l);
        const g0 = l[0].l, fin = l[l.length - 1].l + l[l.length - 1].w;
        if (g0 > 2 || m.gw - fin > 2) { vides.push(l.map((c) => c.id).join('+') + ` : ${g0} px à gauche, ${m.gw - fin} px à droite`); }
        for (let i = 1; i < l.length; i++) {
          const e = l[i].l - (l[i - 1].l + l[i - 1].w);
          if (Math.abs(e - m.gap) > 2) { vides.push(l[i - 1].id + '/' + l[i].id + ' : écart ' + e + ' px'); }
        }
      });
      ok(nom + ' : aucune zone vide, chaque ligne de cartes va d\'un bord à l\'autre (' + Object.keys(lignes).length + ' lignes)', vides.length === 0, vides.join(' ; '));
      const coupes = m.cartes.filter((c) => c.coupeCorps > 1 || c.coupeTete > 1).map((c) => c.id + ' corps ' + c.coupeCorps + ' (' + c.coupeQui.e + ') / titre ' + c.coupeTete);
      ok(nom + ' : rien de coupé (titres et contenus des cartes)', coupes.length === 0, coupes.join(' ; '));
      /* derniere carte apres la molette : visible en entier et c'est elle qui recoit le clic */
      const derniere = await p.evaluate(() => { const l = document.querySelectorAll('.tb-grille .tb-carte'), c = l[l.length - 1], r = c.getBoundingClientRect(), d = Ext.ComponentQuery.query('tableaubord')[0].body.dom.getBoundingClientRect();
        const e = document.elementFromPoint(r.left + r.width / 2, r.top + 12);
        return { id: c.getAttribute('data-carte'), visible: r.top >= d.top - 1 && r.bottom <= d.bottom + 1, clic: !!e && c.contains(e), bas: Math.round(r.bottom), cadre: Math.round(d.bottom) }; });
      ok(nom + ' : molette jusqu\'à la dernière carte (' + derniere.id + ') : entière et cliquable', derniere.visible && derniere.clic, JSON.stringify(derniere));
      SUIVIES.forEach((id) => { (contenus[id] = contenus[id] || []).push(C(id).texte); });
      ok(nom + ' : aucune erreur JavaScript', err.length === 0, err.join(' | '));
      await p.context().close();
    }
    SUIVIES.forEach((id) => {
      const v = contenus[id] || [];
      ok('« ' + id + ' » : mêmes chiffres aux trois tailles d\'écran', v.length === TAILLES.length && v.every((x) => x === v[0]) && !/Chargement/.test(v[0]), (v[0] || '').slice(0, 160));
    });
    if (process.env.TB_REFERENCE) {
      const f = process.env.TB_REFERENCE, actuel = {};
      SUIVIES.forEach((id) => { actuel[id] = (contenus[id] || [])[0]; });
      if (!fs.existsSync(f)) {
        fs.writeFileSync(f, JSON.stringify({ date: D, cartes: actuel }, null, 1));
        console.log('      référence écrite : ' + f);
      } else {
        const ref = JSON.parse(fs.readFileSync(f, 'utf8'));
        SUIVIES.forEach((id) => ok('« ' + id + ' » : mêmes chiffres qu\'avant la modification (date ' + ref.date + ')', ref.date === D && ref.cartes[id] === actuel[id],
          (ref.cartes[id] || '').slice(0, 120) + ' || ' + (actuel[id] || '').slice(0, 120)));
      }
    }
  } catch (e) {
    ok('Déroulement du test', false, e.stack || e);
  } finally {
    await b.close();
    q("DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'");
    if (prefAvant !== null) {
      q("INSERT INTO t_preference_utilisateur (lg_USER_ID, str_CLE, txt_VALEUR, dt_UPDATED) VALUES ('" + U + "', 'tableau-bord', '" + prefAvant.replace(/\\/g, '\\\\').replace(/'/g, "''") + "', NOW())");
    }
    const apres = q("SELECT COUNT(*) FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'");
    ok('Préférences du tableau de bord remises', apres === (prefAvant === null ? '0' : '1'));
    const k = res.filter((x) => x.c).length;
    console.log('\n' + k + '/' + res.length + (k === res.length ? ' OK' : ' ECHEC'));
    process.exit(k === res.length ? 0 : 1);
  }
})();
