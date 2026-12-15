/* PLAN DU 14/12, POINT 7 : PILOTAGE, ONGLET ACHATS / VENTES.
 * « Les détails mensuels et autres, ventes et achats, sont de police trop petite ; je veux des montants entiers et non
 * 139M. »
 *
 * Par l'écran (menu ANALYSE DE GESTION > Pilotage de l'officine, clic sur l'onglet), réponse du serveur relevée :
 *  1. tuiles : chaque montant en FCFA est écrit en entier (= arrondi de la valeur du serveur, aucun « M ») ; valeur,
 *     écart et valeur comparée ;
 *  2. tableau comparé : chaque case de montant = valeur du serveur, ligne par ligne et année par année, écrite en
 *     entier ; total du pied = somme des lignes ;
 *  3. police : cases du tableau >= 14 px, mentions sous les montants >= 12 px, libellés des tuiles >= 12 px ;
 *  4. diagramme : l'axe des montants écrit 139 000 000 et non « 139 M » ;
 *  5. non-régression : la Synthèse garde l'abréviation (« M ») pour un montant d'au moins un million ;
 *  6. ergonomie : à 1280 x 600, 1366 x 768 et 1920 x 1080, aucun texte coupé dans les tuiles ; le tableau ne défile
 *     pas en largeur au-delà de ce qu'il faisait (colonnes à leur largeur calculée) ;
 *  7. bilan : lecture seule.
 * Lancement seul : BASE=... DB_TEST=... E2E_BASE_LIBRE=1 node src/test/e2e/pilotage/test-pilotage-achats-ventes-entiers-1412.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const chiffres = (t) => String(t || '').replace(/[^0-9]/g, '');

async function cliquerOnglet(p, cle) {
  for (let i = 0; i < 30; i++) {
    const etat = await p.evaluate((cle) => {
      const t = Ext.ComponentQuery.query('pilotage #onglets')[0], tab = t.down('#onglet-' + cle).tab;
      const r = tab.getEl().dom.getBoundingClientRect(), barre = t.getTabBar().body.dom.getBoundingClientRect();
      const d = t.getTabBar().getEl().dom.querySelector('.x-box-scroller-right:not(.x-box-scroller-disabled)'),
        g = t.getTabBar().getEl().dom.querySelector('.x-box-scroller-left:not(.x-box-scroller-disabled)');
      return { id: tab.getEl().id, visible: r.left >= barre.left - 1 && r.right <= barre.right + 1,
        droite: d && d.offsetWidth ? d.id : null, gauche: g && g.offsetWidth ? g.id : null, aDroite: r.left > barre.left };
    }, cle);
    if (etat.visible) { await p.click('#' + etat.id); break; }
    const fleche = etat.aDroite ? etat.droite : etat.gauche;
    if (!fleche) { throw new Error('Onglet ' + cle + ' hors de la barre'); }
    await p.click('#' + fleche);
    await p.waitForTimeout(250);
  }
}
async function ongletCharge(p, cle) {
  const rep = p.waitForResponse((r) => r.url().includes('/api/v1/pilotage/onglet/' + cle), { timeout: 240000 });
  await cliquerOnglet(p, cle);
  const json = await (await rep).json();
  await p.waitForFunction((cle) => { const e = Ext.ComponentQuery.query('pilotage')[0];
    return e.stores[cle].tuiles.getCount() > 0 && !Ext.ComponentQuery.query('pilotage #onglet-' + cle)[0].getEl().down('.x-mask-msg:not(.x-hide-display)'); },
  cle, { timeout: 240000 }).catch(() => {});
  await p.waitForTimeout(1500);
  return json;
}
/* textes des tuiles affichées : libellé, valeur, écart, comparée */
const tuilesEcran = (p, cle) => p.evaluate((cle) => Array.from(document.querySelectorAll('#' + Ext.ComponentQuery.query('pilotage #tuiles-' + cle)[0].getEl().id + ' .pilotage-tuile'))
  .map((t) => ({ cle: t.getAttribute('data-cle'), valeur: (t.querySelector('.pilotage-tuile-valeur') || {}).innerText || '',
    ecart: (t.querySelector('.pilotage-tuile-ecart') || {}).innerText || '', comparee: (t.querySelector('.pilotage-tuile-comparee b') || {}).innerText || '',
    coupe: Array.from(t.querySelectorAll('div')).some((d) => d.scrollWidth > d.clientWidth + 1) })), cle);

(async () => {
  let b;
  try {
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
    const p = await ctx.newPage();
    const erreurs = [];
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    /* bilan (contre-verifications Codex) : requetes d'ecriture (POST, PUT, PATCH, DELETE) emises par l'ecran, ecoutees des
       l'ouverture du menu. /pilotage/controler (GET) peut enregistrer des agregats manquants : comportement voulu de
       l'ecran, hors de ce bilan. */
    const ecritures = [];
    p.on('request', (q) => { if (/^(POST|PUT|PATCH|DELETE)$/.test(q.method()) && /\/api\//.test(q.url())) { ecritures.push(q.method() + ' ' + q.url().split('?')[0]); } });
    await V.ouvrirMenu(p, 'ANALYSE DE GESTION', "Pilotage de l'officine");
    await p.waitForFunction(() => Ext.ComponentQuery.query('pilotage #onglets')[0], null, { timeout: 60000 });

    /* 5 d'abord : la Synthese (onglet d'ouverture) */
    const js = await ongletCharge(p, 'synthese');
    const grosse = (js.tuiles || []).find((t) => t.unite === 'FCFA' && Math.abs(t.valeur) >= 1e6);
    const ts = await tuilesEcran(p, 'synthese');
    if (grosse) {
      const vue = ts.find((t) => t.cle === grosse.cle);
      ok('5. Synthèse : un montant d\'au moins un million garde l\'abréviation (« M »)', vue && / M$/.test(vue.valeur.trim()), JSON.stringify({ grosse, vue }));
    } else {
      ok('5. Synthèse : aucun montant d\'un million sur la période (contrôle sans objet)', true);
    }

    const r = await ongletCharge(p, 'achatsventes');
    const tuiles = (r.tuiles || []).filter((t) => t.unite === 'FCFA');
    const te = await tuilesEcran(p, 'achatsventes');
    const fautes = [];
    tuiles.forEach((t) => {
      const v = te.find((x) => x.cle === t.cle);
      if (!v) { fautes.push(t.cle + ' absente'); return; }
      if (/M/.test(v.valeur) || chiffres(v.valeur) !== String(Math.round(Math.abs(t.valeur)))) { fautes.push(t.cle + ' valeur ' + v.valeur + ' / ' + t.valeur); }
      if (t.ecart !== null && t.ecart !== undefined && t.variation !== null && t.variation !== undefined
        && (/M/.test(v.ecart) || chiffres(v.ecart) !== String(Math.round(Math.abs(t.ecart))))) { fautes.push(t.cle + ' écart ' + v.ecart + ' / ' + t.ecart); }
      if (t.reference !== null && t.reference !== undefined
        && (/M/.test(v.comparee) || chiffres(v.comparee) !== String(Math.round(Math.abs(t.reference))))) { fautes.push(t.cle + ' comparée ' + v.comparee + ' / ' + t.reference); }
    });
    ok(`1. Tuiles (${tuiles.length} en FCFA) : montants entiers = serveur, aucun « M » (valeur, écart, comparée)`, tuiles.length > 0 && fautes.length === 0, fautes.join(' ; '));

    /* 2. tableau compare */
    const annees = r.annees || [];
    const grille = await p.evaluate(() => { const g = Ext.ComponentQuery.query('pilotage #detail-achatsventes')[0], v = g.getView();
      const cols = g.headerCt.getGridColumns();
      const lignes = g.getStore().getRange().map((rec) => { const n = v.getNode(rec); const tds = n ? n.querySelectorAll('td') : [];
        const o = { libelle: rec.get('libelle') }; cols.forEach((c, i) => { if (/_(ca|achat)$/.test(c.dataIndex || '')) { o[c.dataIndex] = { val: rec.get(c.dataIndex), txt: tds[i] ? tds[i].querySelector('b') ? tds[i].querySelector('b').innerText : '' : '' }; } }); return o; });
      const pied = {}; const sum = g.getEl().dom.querySelector('.x-grid-row-summary');
      if (sum) { const tds = sum.querySelectorAll('td'); cols.forEach((c, i) => { if (/_(ca|achat)$/.test(c.dataIndex || '') && tds[i]) { pied[c.dataIndex] = tds[i].innerText; } }); }
      return { lignes, pied };
    });
    const fautes2 = [];
    /* seconde contre-verification Codex : chaque case comparee, zeros et signes compris ; une ligne par periode, sans
       ligne en trop ; au moins une annee */
    const signe = (t) => (/^\s*[-\u2212]/.test(t || '') ? -1 : 1) * Number(chiffres(t) || 0);
    if (!annees.length) { fautes2.push('aucune année'); }
    if (grille.lignes.length !== (r.lignes || []).length) { fautes2.push(`lignes écran ${grille.lignes.length} / serveur ${(r.lignes || []).length}`); }
    (r.lignes || []).forEach((d) => {
      const ls = grille.lignes.filter((x) => x.libelle === d.libelle);
      if (ls.length !== 1) { fautes2.push(d.libelle + ' : ' + ls.length + ' ligne(s) à l\'écran'); return; }
      const l = ls[0];
      annees.forEach((an) => ['ca', 'achat'].forEach((q) => {
        const k = 'an' + an + '_' + q, s = Number(d[k]) || 0;
        const txt = l[k] ? l[k].txt : '';
        const attendu = Math.round(s);
        const lu = txt === '' ? 0 : signe(txt);
        if (!l[k] || Number(l[k].val || 0) !== s || lu !== attendu || (attendu !== 0 && txt === '') || /M/.test(txt)) { fautes2.push(`${d.libelle} ${k} écran « ${txt} » / serveur ${d[k]}`); }
      }));
    });
    annees.forEach((an) => ['ca', 'achat'].forEach((q) => {
      const k = 'an' + an + '_' + q;
      /* pied = somme des cases AFFICHEES (entiers lus a l'ecran, signe compris), meme quand elle vaut 0 */
      const affiche = grille.lignes.reduce((a, l) => a + (l[k] && l[k].txt !== '' ? signe(l[k].txt) : 0), 0);
      const tot = (r.lignes || []).reduce((a, d) => a + (Number(d[k]) || 0), 0);
      if ((grille.pied[k] === undefined ? 0 : signe(grille.pied[k])) !== affiche) { fautes2.push(`pied ${k} ${grille.pied[k]} / somme des cases ${affiche} (brut ${tot})`); }
    }));
    ok(`2. Tableau comparé (${(r.lignes || []).length} périodes, ${annees.join(', ')}) : écran = serveur, case par case, montants entiers ; pied = somme`,
      (r.lignes || []).length > 0 && fautes2.length === 0, fautes2.join(' ; '));

    /* 3. police */
    const polices = await p.evaluate(() => { const g = Ext.ComponentQuery.query('pilotage #detail-achatsventes')[0].getEl().dom;
      const t = Ext.ComponentQuery.query('pilotage #tuiles-achatsventes')[0].getEl().dom;
      const fs = (el) => el ? parseFloat(getComputedStyle(el).fontSize) : 0;
      return { cellule: fs(g.querySelector('.x-grid-row .x-grid-cell-inner')), mention: fs(g.querySelector('.pilotage-seconde-ligne')),
        libelle: fs(t.querySelector('.pilotage-tuile-libelle')), valeur: fs(t.querySelector('.pilotage-tuile-valeur')) }; });
    ok('3. Police agrandie : cases >= 14 px, mentions >= 12 px (s\'il y en a), libellés des tuiles >= 12 px',
      polices.cellule >= 14 && (polices.mention === 0 || polices.mention >= 12) && polices.libelle >= 12 && polices.valeur >= 21, JSON.stringify(polices));

    /* 4. axe du diagramme */
    const axe = await p.evaluate(() => { const c = Ext.ComponentQuery.query('pilotage #graphique-achatsventes')[0];
      const a = c.axes.items.find((x) => x.position === 'left'); return { txt: a.label.renderer(139000000), attendu: Ext.util.Format.number(139000000, '0,000') }; });
    ok('4. Diagramme : l\'axe écrit 139 000 000 (et non « 139 M »)', axe.txt === axe.attendu && !/M/.test(axe.txt), JSON.stringify(axe));

    /* 6. ergonomie */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(1200);
      const t = await tuilesEcran(p, 'achatsventes');
      const coupees = t.filter((x) => x.coupe).map((x) => x.cle);
      const largeur = await p.evaluate(() => { const g = Ext.ComponentQuery.query('pilotage #detail-achatsventes')[0];
        const cols = g.headerCt.getGridColumns().filter((c) => /_(ca|achat)$/.test(c.dataIndex || ''));
        const cells = Array.from(g.getEl().dom.querySelectorAll('.x-grid-row .x-grid-cell-inner')).filter((c) => c.scrollWidth > c.clientWidth + 1).length;
        return { min: Math.min.apply(null, cols.map((c) => c.getWidth())), cellulesCoupees: cells }; });
      ok(`6. [${w}x${h}] aucun texte coupé dans les tuiles ni dans les cases ; colonnes de montant >= 130 px`, coupees.length === 0 && largeur.cellulesCoupees === 0 && largeur.min >= 130,
        JSON.stringify({ coupees, largeur }));
    }
    ok('7. Bilan : aucune requête d\'écriture émise par l\'écran pendant le parcours', ecritures.length === 0, ecritures.join(' ; '));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (b) { await Promise.race([b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]); }
    const echecs = res.filter((x) => !x.c).length;
    console.log(`\n${res.length - echecs}/${res.length} controles reussis`);
    process.exit(echecs ? 1 : 0);
  }
})();
