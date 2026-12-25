/* RECAP TVA DES DEUX MENUS (25/12) : l'onglet « Récap TVA » suit son menu, « Statistique sur TVA2 » (sans les produits
 * cochés) ou sa copie « tout compris » (avec).
 * Pour chaque menu, ouvert par son libellé : demande de l'écran avec le bon réglage ; chaque mois du récap = onglet TVA du
 * même menu et du même mois ; écart entre les deux menus = lignes cochées de la base, mois par mois ; titre du PDF.
 * Lecture seule. Lancement : DB_TEST=capitale E2E_BASE_LIBRE=1 BASE=... node src/test/e2e/tva/test-recap-tva-tout-compris-2512.js
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const { fichierEdition } = require('../support/editions');
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
let ko = 0, nb = 0;
const ok = (n, c, d) => { nb++; if (!c) { ko++; } console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); };
const ANNEE = new Date().getFullYear();
const E = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MENUS = q("SELECT CONCAT_WS('\t', s.str_COMPOSANT, m.str_VALUE, s.str_DESCRIPTION, s.str_VALUE) FROM t_sous_menu s JOIN t_menu m ON m.lg_MENU_ID = s.lg_MENU_ID WHERE s.str_COMPOSANT IN ('tvastat', 'tvastattoutcompris') ORDER BY 1").split('\n').map((l) => l.split('\t'));
(async () => {
  ok('Les deux menus existent en base', MENUS.length === 2, JSON.stringify(MENUS));
  const b = await ENV_E2E.lancer(chromium), ctx = await b.newContext({ viewport: { width: 1280, height: 600 } }), p = await ctx.newPage(), err = [];
  p.on('pageerror', (e) => err.push(String(e.message)));
  const lu = {};
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    for (const [xtype, menu, description, valeur] of MENUS) {
      const sans = xtype === 'tvastat', nom = sans ? 'menu d\'origine' : 'menu « tout compris »';
      await ouvrirMenu(p, menu, description).catch(() => ouvrirMenu(p, menu, valeur));
      await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), xtype, { timeout: 60000 });
      await p.waitForTimeout(1500);
      const [rep] = await Promise.all([p.waitForResponse((r) => /recap-annuel\?/.test(r.url()), { timeout: 120000 }),
        p.locator('.x-tab').filter({ visible: true, hasText: 'Récap TVA' }).first().click()]);
      ok(nom + ' : l\'onglet demande le récap ' + (sans ? 'sans' : 'avec') + ' les produits cochés', new RegExp('sansCoches=' + sans).test(rep.url()), rep.url());
      await p.waitForFunction((x) => { const r = Ext.ComponentQuery.query(x + ' recaptva').filter((c) => c.isVisible(true))[0]; return r && r.storeEtat.getCount() === 13 && !r.getEl().isMasked(); }, xtype, { timeout: 120000 });
      const recap = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' recaptva').filter((c) => c.isVisible(true))[0].storeEtat.getRange().map((r) => r.raw || r.data), xtype);
      lu[xtype] = recap;
      const faux = [];
      for (let m = 1; m <= new Date().getMonth() + 1; m++) {
        const mm = String(m).padStart(2, '0'), fin = new Date(ANNEE, m, 0).getDate();
        const d = await p.evaluate(async (u) => (await (await fetch(u)).json()).data || [], `../api/v3/tvas?typeVente=TOUT&dtStart=${ANNEE}-${mm}-01&dtEnd=${ANNEE}-${mm}-${fin}&sansCoches=${sans}`);
        const ht = d.reduce((s, x) => s + x['Total HT'], 0), tva = d.reduce((s, x) => s + x['Total TVA'], 0);
        if (recap[m - 1].ht !== ht || recap[m - 1].exigible !== tva) { faux.push(m + ' : ' + recap[m - 1].ht + '/' + recap[m - 1].exigible + ' contre ' + ht + '/' + tva); }
      }
      ok(nom + ' : chaque mois du récap = onglet TVA du même menu', faux.length === 0 && recap[12].ht > 0, faux.join(' ; ') || JSON.stringify(recap[12]));
      const [edition] = await Promise.all([p.waitForResponse((r) => /recap-annuel\/print/.test(r.url()), { timeout: 120000 }), cliquer(p, xtype + ' recaptva #recapImprimer')]);
      const f = path.join(ENV_E2E.TMP, 'e2e-recap-tc-' + process.pid + '.pdf');
      fs.writeFileSync(f, fs.readFileSync(fichierEdition((await edition.json()).msg)));
      const texte = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', f, '-'], { encoding: 'utf8' }).replace(/[\u00a0\u202f]/g, ' '); fs.unlinkSync(f);
      ok(nom + ' : le PDF ' + (sans ? 'ne dit pas' : 'dit') + ' « tout compris » et porte le total de l\'écran', /TOUT COMPRIS/i.test(texte) === !sans
        && texte.replace(/ /g, '').includes(String(recap[12].exigible)), texte.split('\n').filter((l) => l.trim()).slice(0, 4).join(' / ').replace(/ +/g, ' '));
      await p.waitForTimeout(500);
      for (const x of ctx.pages()) { if (x !== p) { await x.close().catch(() => {}); } }
    }
    /* lignes cochées de la base, TTC : HT + TVA des deux menus */
    const base = {};
    q(`SELECT MONTH(p.dt_UPDATED), SUM(d.int_PRICE) FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID
      WHERE p.str_STATUT = 'is_Closed' AND p.imported = 0 AND p.lg_TYPE_VENTE_ID <> '5' AND d.bool_ACCOUNT = 0 AND u.lg_EMPLACEMENT_ID = '${E}' AND p.lg_EMPLACEMENT_VENTE_ID IS NULL AND p.dt_UPDATED >= '${ANNEE}-01-01' AND p.dt_UPDATED < '${ANNEE + 1}-01-01'
      AND EXISTS (SELECT 1 FROM mvttransaction m WHERE m.pkey = p.lg_PREENREGISTREMENT_ID) AND NOT EXISTS (SELECT 1 FROM vente_exclu v WHERE v.preenregistrement_id = p.lg_PREENREGISTREMENT_ID) GROUP BY 1`)
      .split('\n').filter(Boolean).forEach((l) => { const [m, t] = l.split('\t'); base[m] = Number(t); });
    const ttc = (l) => l.ht + l.exigible, ecarts = [];
    for (let m = 1; m <= 12; m++) { const e = ttc(lu.tvastattoutcompris[m - 1]) - ttc(lu.tvastat[m - 1]); if (e !== (base[m] || 0)) { ecarts.push(m + ' : ' + e + ' contre ' + (base[m] || 0)); } }
    ok('Écart entre les deux menus = lignes cochées de la base, mois par mois', ecarts.length === 0 && Object.values(base).some((x) => x > 0), ecarts.join(' ; ') || JSON.stringify(base));
    ok('Même TVA déductible dans les deux menus', lu.tvastat.every((l, i) => l.deductible === lu.tvastattoutcompris[i].deductible));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack + ' ' + err.join(' | ')); }
  await b.close();
  console.log('\n' + (nb - ko) + '/' + nb);
  process.exit(ko ? 1 : 0);
})();
