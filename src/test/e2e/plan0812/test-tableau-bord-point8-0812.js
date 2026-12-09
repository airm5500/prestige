/* PLAN DU 08/12, POINT 8 : tableau de bord pharmacien.
 *  A. Carte « Top 10 des marges » : sélecteur Mois / 2 mois / 3 mois (derniers mois fermés), colonnes Stock (rayon +
 *     réserve), VMJ (prévision du mois / 30) et Couv (stock / VMJ, en jours).
 *  B. Carte « CA par semaine », à côté de « Activité des équipes » (qui ne prend plus toute la largeur) : CA net de la
 *     semaine, comparaison à la semaine d'avant (mêmes jours et complète), semaine au choix (◀ ▶, calendrier).
 * Par l'écran, date du tableau de bord forcée au jour de la dernière vente de la base (lecture seule des ventes) :
 *  - rapprochement : chaque ligne du top (produit, marge, CA HT, quantité, stock, VMJ, couv) = calcul SQL indépendant,
 *    pour les trois périodes ; « Voir plus » : les 10 premiers = la carte, titre de la période ; chaque jour de la
 *    semaine = SQL ; total = somme des jours ; jour forcé = tuile « CA net du jour » ; semaine d'avant = SQL ;
 *  - cas variés : mois partiel, 2 et 3 mois fermés, semaine en cours partielle, semaine passée complète (octobre),
 *    semaine sans vente ;
 *  - ergonomie (1280 × 600 et 1366 × 768) : les deux cartes côte à côte sur une ligne, tableaux sans débordement ;
 *  - bilan : aucune écriture (ventes, stocks, prévisions, paramètres) ; préférences de l'utilisateur remises ;
 *    aucune fenêtre surgissante, aucune erreur JavaScript.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const EMPL = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const JOUR = q("SELECT DATE(MAX(dt_UPDATED)) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 AND int_PRICE > 0");
const plus1 = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const VENTES = " p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID <> '5' ";
/* top des marges, calcul independant ; stock, VMJ et couverture relus a part */
const topSql = (d, f, n) => q(`SELECT CONCAT_WS('#', x.lg_FAMILLE_ID, x.qte, x.ttc - x.remise - x.tva, x.ttc - x.remise - x.tva - x.achat,`
  + ` (SELECT COALESCE(SUM(s.int_NUMBER_AVAILABLE), 0) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = x.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${EMPL}'),`
  + ` IFNULL((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_TYPE_STOCK_ID = '2' AND t.lg_FAMILLE_ID = x.lg_FAMILLE_ID AND t.lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1), 0),`
  + ` IFNULL((SELECT pp.prevu_mois FROM t_prevision_produit pp WHERE pp.lg_FAMILLE_ID = x.lg_FAMILLE_ID AND pp.lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1), 'NULL'), TRIM(f.str_NAME)) FROM (`
  + `SELECT d.lg_FAMILLE_ID, SUM(d.int_QUANTITY) qte, SUM(d.int_PRICE) ttc, SUM(IFNULL(d.int_PRICE_REMISE, 0)) remise, SUM(IFNULL(d.montantTva, 0)) tva, SUM(IFNULL(d.prixAchat, 0) * d.int_QUANTITY) achat`
  + ` FROM t_preenregistrement_detail d JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID`
  + ` WHERE p.dt_UPDATED >= '${d}' AND p.dt_UPDATED < '${f}' AND u.lg_EMPLACEMENT_ID = '${EMPL}' AND ${VENTES}`
  + ` GROUP BY d.lg_FAMILLE_ID) x JOIN t_famille f ON f.lg_FAMILLE_ID = x.lg_FAMILLE_ID ORDER BY x.ttc - x.remise - x.tva - x.achat DESC, TRIM(f.str_NAME) LIMIT ${n}`)
  .split('\n').filter(Boolean).map((l) => {
    const [id, qte, ht, marge, rayon, reserve, prevu, nom] = l.split('#');
    const stock = Math.max(0, +rayon) + Math.max(0, +reserve);
    const vmj = prevu === 'NULL' ? null : +prevu / 30;
    return { id, nom: nom.replace(/\s+/g, ' '), qte: +qte, ht: +ht, marge: +marge, stock: +rayon + +reserve,
      vmj: vmj === null ? '—' : String(Math.round(vmj * 100) / 100).replace('.', ','),
      couv: vmj === null ? '—' : vmj <= 0 ? '∞' : String(Math.floor(stock / vmj)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' j' };
  });
const caJourSql = (iso) => +q(`SELECT IF(COUNT(*) > 0, COALESCE(SUM(p.int_PRICE), 0) - COALESCE(SUM(p.int_PRICE_REMISE), 0), 0) FROM t_preenregistrement p WHERE ${VENTES} AND p.dt_UPDATED >= '${iso}' AND p.dt_UPDATED < '${plus1(iso, 1)}'`);
const empreinte = () => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_preenregistrement), (SELECT MAX(dt_UPDATED) FROM t_preenregistrement), (SELECT COUNT(*) FROM t_preenregistrement_detail),"
  + " (SELECT SUM(int_NUMBER_AVAILABLE) FROM t_famille_stock), (SELECT SUM(int_NUMBER) FROM t_type_stock_famille), (SELECT COUNT(*) FROM t_prevision_produit),"
  + " (SELECT MD5(GROUP_CONCAT(str_KEY, '=', IFNULL(str_VALUE, '') ORDER BY str_KEY)) FROM t_parameters))");
const lundiDe = (iso) => { const d = new Date(iso + 'T12:00:00Z'); return plus1(iso, -((d.getUTCDay() + 6) % 7)); };
const n = (t) => +String(t).replace(/[^\d-]/g, '');
/* espaces des milliers (insecables a l'ecran) ramenes a l'espace simple */
const esp = (t) => String(t).replace(/[\s\u00a0\u202f]+/g, ' ');

(async () => {
  const avant = empreinte();
  ok('Précondition : ventes dans la base, jour forcé = dernière vente', /^\d{4}-\d{2}-\d{2}$/.test(JOUR), JOUR);
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const p = await ctx.newPage();
  const err = [], dialogues = [];
  p.on('pageerror', (e) => err.push(e.message));
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  let prefsAvant = null;
  try {
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && testextjs.view.tableaubord && Ext.ComponentQuery.query('tableaubord').length, null, { timeout: 90000 });
    prefsAvant = await p.evaluate(async () => (await fetch('../api/v1/preferences/tableau-bord')).text());
    await p.evaluate((j) => { testextjs.view.tableaubord.TableauBord.dateForcee = j; const t = Ext.ComponentQuery.query('tableaubord')[0]; t.chargerPreferences(() => { t.prefs.periodeMarges = 'mois'; t.prefs.retires = []; t.construire(); }); }, JOUR);
    await p.waitForFunction(() => document.querySelector('[data-carte="topmarges"]') && document.querySelector('[data-carte="casemaine"]'), null, { timeout: 30000 });

    /* ------------------------------------------------ A. top des marges */
    const lireTop = (sel) => p.evaluate((s) => [...document.querySelectorAll(s + ' table.tb-marges tr')].slice(1).map((tr) => { const td = [...tr.querySelectorAll('td')].map((x) => x.innerText.trim());
      return { id: tr.getAttribute('data-marge-id'), rang: +td[0], nom: td[1], marge: +td[2].replace(/\s/g, ''), ht: +td[5].replace(/\s/g, ''), qte: +td[6].replace(/\s/g, ''), stock: +td[7].replace(/\s/g, ''), vmj: td[8], couv: td[9] }; }), sel);
    const egal = (e, s) => e.length === s.length && e.every((x, i) => x.id === s[i].id && x.marge === s[i].marge && x.ht === s[i].ht && x.qte === s[i].qte && x.stock === s[i].stock && esp(x.vmj) === esp(s[i].vmj) && esp(x.couv) === esp(s[i].couv));
    const ecart = (e, s) => { const i = e.findIndex((x, k) => !egal([x], [s[k] || {}])); return i < 0 ? '' : i + ' ' + JSON.stringify(e[i]) + ' / ' + JSON.stringify(s[i]); };
    const attendreTop = async (periode) => {
      await p.waitForFunction((pe) => { const b = document.querySelector('[data-outils="topmarges"] [data-seg="marges"] button.on'); const n = document.querySelector('[data-corps="topmarges"] .tb-note');
        return b && b.getAttribute('data-v') === pe && n; }, periode, { timeout: 60000 });
      await p.waitForTimeout(300);
    };
    await p.evaluate(() => document.querySelector('[data-carte="topmarges"]').scrollIntoView());
    const j0 = JOUR.slice(0, 8) + '01';
    const finMoisPrec = plus1(j0, -1);
    const mois = (k) => { const d = new Date(j0 + 'T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - k); return d.toISOString().slice(0, 10); };
    const periodes = [
      { v: 'mois', libelle: 'Mois', d: j0, f: plus1(JOUR, 1), note: [j0, JOUR] },
      { v: '2mois', libelle: '2 mois', d: mois(2), f: j0, note: [mois(2), finMoisPrec] },
      { v: '3mois', libelle: '3 mois', d: mois(3), f: j0, note: [mois(3), finMoisPrec] }
    ];
    const fr = (iso) => iso.split('-').reverse().join('/');
    for (const per of periodes) {
      if (per.v !== 'mois') { await p.click('[data-outils="topmarges"] [data-seg="marges"] button[data-v="' + per.v + '"]'); }
      await attendreTop(per.v);
      const carte = await lireTop('[data-corps="topmarges"]');
      const sql = topSql(per.d, per.f, 10);
      const note = await p.evaluate(() => document.querySelector('[data-corps="topmarges"] .tb-note').innerText);
      ok('A. ' + per.libelle + ' : top 10 = base, ligne par ligne (produit, marge, CA HT, qté, stock, VMJ, couv)', sql.length > 0 && egal(carte, sql), carte.length + ' / ' + sql.length + ' ' + ecart(carte, sql));
      ok('A. ' + per.libelle + ' : période rappelée du ' + fr(per.note[0]) + ' au ' + fr(per.note[1]), note.indexOf('du ' + fr(per.note[0]) + ' au ' + fr(per.note[1])) >= 0, note);
      const titreCarte = await p.evaluate(() => document.querySelector('[data-carte="topmarges"] .tb-tete').innerText);
      ok('A. ' + per.libelle + ' : titre de la carte = période choisie', titreCarte.indexOf({ mois: 'Top 10 des marges du mois', '2mois': 'Top 10 des marges des 2 derniers mois', '3mois': 'Top 10 des marges des 3 derniers mois' }[per.v]) >= 0, titreCarte);
      if (per.v === '3mois') {
        await p.click('[data-carte="topmarges"] [data-plus="topmarges"]');
        await p.waitForFunction(() => document.querySelectorAll('.tb-fenetre table.tb-marges tr').length > 11, null, { timeout: 60000 });
        const plus = await lireTop('.tb-fenetre');
        const titre = await p.evaluate(() => { let t = ''; Ext.WindowManager.each((w) => { if (w.isVisible() && /marge/i.test(w.title || '')) { t = w.title; } }); return t; });
        const sql500 = topSql(per.d, per.f, 500);
        ok('A. 3 mois, « Voir plus » : titre de la période, 10 premiers = la carte, toutes les lignes = base', /3 derniers mois/.test(titre) && egal(plus.slice(0, 10), carte) && egal(plus, sql500),
          titre + ' ' + plus.length + ' / ' + sql500.length + ' ' + ecart(plus, sql500));
        await p.evaluate(() => Ext.WindowManager.each((w) => { if (w.isVisible() && /marge/i.test(w.title || '')) { w.close(); } }));
      }
    }
    ok('A. Couverture et VMJ variées dans le jeu (au moins un produit avec prévision)', (await lireTop('[data-corps="topmarges"]')).some((x) => x.vmj !== '—'));
    /* le choix de période est memorise : reconstruction -> toujours 3 mois */
    await p.waitForTimeout(700);
    await p.evaluate(() => { const t = Ext.ComponentQuery.query('tableaubord')[0]; t.chargerPreferences(() => t.construire()); });
    await p.waitForFunction(() => document.querySelector('[data-carte="topmarges"]'), null, { timeout: 30000 });
    await p.evaluate(() => document.querySelector('[data-carte="topmarges"]').scrollIntoView());
    await attendreTop('3mois');
    ok('A. Période mémorisée : « 3 mois » toujours choisi après réouverture', true);
    await p.click('[data-outils="topmarges"] [data-seg="marges"] button[data-v="mois"]');
    await attendreTop('mois');

    /* ------------------------------------------------ B. CA par semaine */
    await p.evaluate(() => document.querySelector('[data-carte="casemaine"]').scrollIntoView());
    const lireSemaine = () => p.evaluate(() => {
      const c = document.querySelector('[data-corps="casemaine"]');
      return { total: +(c.querySelector('[data-total]') || {}).getAttribute('data-total'), aDate: +(c.querySelector('[data-a-date]') || { getAttribute: () => NaN }).getAttribute('data-a-date'),
        complete: c.querySelector('[data-complete]') ? +c.querySelector('[data-complete]').getAttribute('data-complete') : null,
        texteTotal: (c.querySelector('.tb-cs-total') || {}).innerText, evo: (c.querySelector('.tb-cs-evo') || {}).innerText || null,
        jours: [...c.querySelectorAll('tr[data-cs-jour]')].map((tr) => ({ date: tr.getAttribute('data-cs-jour'), ca: +tr.getAttribute('data-ca'), prec: +tr.getAttribute('data-ca-prec'), texte: tr.children[1].innerText.trim(), texteP: tr.children[3].innerText.trim() })),
        suivActif: !document.querySelector('[data-outils="casemaine"] [data-cs="suiv"]').disabled, valeur: document.querySelector('[data-outils="casemaine"] [data-csjour]').value };
    });
    const attendreSemaine = async (lundi) => p.waitForFunction((l) => { const r = document.querySelector('[data-corps="casemaine"] tr[data-cs-jour]'); return r && r.getAttribute('data-cs-jour') === l; }, lundi, { timeout: 60000 });
    const verifierSemaine = async (nom, lundi, joursEcoules) => {
      await attendreSemaine(lundi);
      const s = await lireSemaine();
      const cour = [0, 1, 2, 3, 4, 5, 6].map((k) => caJourSql(plus1(lundi, k)));
      const prec = [0, 1, 2, 3, 4, 5, 6].map((k) => caJourSql(plus1(lundi, k - 7)));
      const somme = (a, k) => a.slice(0, k).reduce((x, y) => x + y, 0);
      ok('B. ' + nom + ' : chaque jour = base (semaine et semaine d\'avant), texte affiché = valeur', s.jours.length === 7 && s.jours.every((x, k) => x.date === plus1(lundi, k) && x.ca === (k < joursEcoules ? cour[k] : 0) && x.prec === prec[k]
        && (k >= joursEcoules ? x.texte === '—' : n(x.texte) === x.ca) && n(x.texteP) === x.prec), JSON.stringify(s.jours.map((x) => [x.ca, x.prec])) + ' / ' + JSON.stringify([cour, prec]));
      ok('B. ' + nom + ' : total = somme des jours écoulés (' + joursEcoules + '), semaine d\'avant à date et complète = base', s.total === somme(cour, joursEcoules) && n(s.texteTotal.split('▲')[0].split('▼')[0]) === s.total
        && s.aDate === somme(prec, joursEcoules) && (joursEcoules === 7 ? s.complete === null : s.complete === somme(prec, 7)), JSON.stringify(s));
      const base = somme(prec, joursEcoules);
      const evo = base === 0 ? null : Math.round((s.total - base) * 1000 / base) / 10;
      ok('B. ' + nom + ' : évolution affichée = (semaine − semaine d\'avant) / semaine d\'avant', evo === null ? s.evo === null : (s.evo || '').replace(/\s/g, '').indexOf((evo >= 0 ? '+' : '') + String(evo).replace('.', ',') + '%') >= 0, s.evo + ' / ' + evo);
      return s;
    };
    const lundi = lundiDe(JOUR);
    const ecoules = Math.round((new Date(JOUR) - new Date(lundi)) / 86400000) + 1;
    const s0 = await verifierSemaine('semaine en cours (partielle)', lundi, ecoules);
    ok('B. Semaine en cours : ▶ grisé, calendrier sur le jour', !s0.suivActif && s0.valeur === JOUR, JSON.stringify([s0.suivActif, s0.valeur]));
    const tuile = await p.evaluate(() => { const t = document.querySelector('[data-tuile="ca"] .tb-v'); return t ? t.innerText : ''; });
    ok('B. Rapprochement : CA du jour forcé dans la carte = tuile « CA net du jour »', n(tuile) === s0.jours[ecoules - 1].ca, tuile + ' / ' + s0.jours[ecoules - 1].ca);
    await p.click('[data-outils="casemaine"] [data-cs="prec"]');
    await verifierSemaine('semaine précédente (◀), complète', plus1(lundi, -7), 7);
    /* une semaine d'octobre au calendrier */
    const oct = q("SELECT DATE(MIN(dt_UPDATED)) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND dt_UPDATED >= CONCAT(DATE_FORMAT(DATE_SUB('" + JOUR + "', INTERVAL 1 MONTH), '%Y-%m'), '-12')");
    await p.fill('[data-outils="casemaine"] [data-csjour]', oct);
    await p.dispatchEvent('[data-outils="casemaine"] [data-csjour]', 'change');
    const sOct = await verifierSemaine('semaine choisie au calendrier (' + oct + ')', lundiDe(oct), 7);
    ok('B. Semaine passée : ▶ actif, lien « Cette semaine »', sOct.suivActif && await p.locator('[data-outils="casemaine"] [data-cs="courante"]').count() === 1);
    /* semaine sans vente : bien avant les donnees */
    const vide = q("SELECT DATE(DATE_SUB(MIN(dt_UPDATED), INTERVAL 30 DAY)) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed'");
    await p.fill('[data-outils="casemaine"] [data-csjour]', vide);
    await p.dispatchEvent('[data-outils="casemaine"] [data-csjour]', 'change');
    await verifierSemaine('semaine sans vente (' + vide + ')', lundiDe(vide), 7);
    await p.click('[data-outils="casemaine"] [data-cs="courante"]');
    await attendreSemaine(lundi);
    ok('B. « Cette semaine » : retour à la semaine du jour', (await lireSemaine()).valeur === JOUR);

    /* ------------------------------------------------ ergonomie */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(800);
      const g = await p.evaluate(() => {
        const r = (id) => { const e = document.querySelector('[data-carte="' + id + '"]'); return e ? e.getBoundingClientRect() : null; };
        const a = r('activite'), c = r('casemaine');
        const deborde = (s) => [...document.querySelectorAll(s)].some((t) => t.scrollWidth > t.parentNode.clientWidth + 1);
        return { a: a && { top: Math.round(a.top), l: Math.round(a.width) }, c: c && { top: Math.round(c.top), l: Math.round(c.width) }, zone: document.querySelector('[data-tb="cartes"]').clientWidth,
          debordeMarges: deborde('[data-corps="topmarges"] table'), debordeSemaine: deborde('[data-corps="casemaine"] table'), cellulesCoupees: [...document.querySelectorAll('[data-corps="topmarges"] td[data-col]')].some((td) => td.scrollWidth > td.clientWidth + 1) };
      });
      const cote = g.a ? Math.abs(g.a.top - g.c.top) < 20 && g.a.l < g.zone * 0.6 && g.c.l < g.zone * 0.6 : g.c.l > g.zone * 0.9;
      ok('Ergonomie ' + w + ' × ' + h + ' : « CA par semaine » à côté de « Activité des équipes », sur la même ligne', cote, JSON.stringify(g));
      ok('Ergonomie ' + w + ' × ' + h + ' : tableaux des deux cartes sans débordement, colonnes Stock / VMJ / Couv lisibles', !g.debordeMarges && !g.debordeSemaine && !g.cellulesCoupees, JSON.stringify(g));
    }
    ok('Aucune fenêtre surgissante', dialogues.length === 0 && await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())), dialogues.join(' | '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (prefsAvant !== null) {
      /* l'ecran enregistre ses preferences 400 ms apres un choix : on attend, puis on remet celles d'avant */
      await p.waitForTimeout(1200);
      const remis = await p.evaluate(async (t) => { const o = JSON.parse(t);
        const r = o.valeur === null || o.valeur === undefined ? await fetch('../api/v1/preferences/tableau-bord', { method: 'DELETE' })
          : await fetch('../api/v1/preferences/tableau-bord', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o.valeur) });
        const apres = JSON.parse(await (await fetch('../api/v1/preferences/tableau-bord')).text());
        return r.ok && JSON.stringify(apres.valeur) === JSON.stringify(o.valeur); }, prefsAvant).catch((e) => String(e));
      ok('Bilan : préférences du tableau de bord remises comme avant', remis === true, remis);
    }
    await b.close();
    ok('Bilan : rien d\'écrit (ventes, stocks, prévisions, paramètres)', empreinte() === avant);
    const e = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - e) + '/' + res.length + (e ? ' ECHEC' : ' OK'));
    process.exit(e ? 1 : 0);
  }
})();
