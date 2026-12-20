/* ECRAN DE VENTE : la ligne « Type / Nature » ne doit jamais se chevaucher (retour du 19/12, capture : « Nature » et les
 * boutons de nature poses sur « Au comptant », Assurance et Carnet caches).
 *
 * Cause : le plugin des boutons segmentes mesure la largeur des boutons pour fixer celle du combo. Mesure faite alors
 * que la ligne n'est pas affichee (boutons de largeur 0) : le combo garde 10 px et la suite de la ligne passe dessus,
 * jusqu'au prochain rechargement.
 *
 * Le test reproduit le mecanisme : l'ecran de vente ouvert, puis les stores type et nature recharges comme le fait le
 * controleur a la reprise d'une vente, pendant que la ligne est masquee, puis la ligne de nouveau affichee. Le masquage
 * est provoque par le test (le chemin exact qui masque la ligne en production n'est pas identifie).
 * Contre-verification Codex : second scenario ou la largeur de depart est fausse (150 px, comme une premiere mesure
 * faite ligne masquee) et la ligne reaffichee par hide()/show() d'Ext, sans mise en page forcee : seule la remesure
 * peut la reparer. A chaque etape : les trois boutons Au comptant / Assurance / Carnet presents, de largeur positive et
 * entierement dans le combo ; aucun chevauchement entre Type, Nature, Vendeur et Conseil ; aussi a 1280 x 600.
 * Variante de preuve : PREUVE_SANS_REMESURE=1 retire la remesure du plugin servi, le second scenario doit echouer.
 * Aucune ecriture en base.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 500) + ']' : '')); }

const mesure = () => {
  const v = Ext.ComponentQuery.query('doventemanager')[0];
  const r = (el) => { const b = el.getBoundingClientRect(); return { g: Math.round(b.left), d: Math.round(b.right), l: Math.round(b.width) }; };
  const t = v.down('#typeVente'), ligne = v.down('#ligneTypeVente').getEl().dom;
  const libs = [...ligne.querySelectorAll('.seg-lib')];
  const boutons = [...t.bodyEl.dom.querySelectorAll('.seg-bouton')].map((b) => ({ texte: b.textContent, ...r(b) }));
  const combo = r(t.getEl().dom);
  const blocs = [libs[0], t.getEl().dom, libs[1], v.down('#nature').getEl().dom, libs[2], v.down('#user').getEl().dom, libs[3], v.down('#conseil').getEl().dom].map(r);
  let chevauche = [];
  for (let i = 1; i < blocs.length; i++) { if (blocs[i].g < blocs[i - 1].d - 1) chevauche.push(i); }
  const debordeType = boutons.length !== 3 || boutons.map((b) => b.texte).join('|') !== 'Au comptant|Assurance|Carnet'
    || boutons.some((b) => b.d > combo.d + 1 || b.g < combo.g - 1 || b.l === 0);
  return { combo, boutons: boutons.map((b) => b.texte + ':' + b.g + '-' + b.d), chevauche, debordeType, libNature: blocs[2] };
};

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
  if (process.env.PREUVE_SANS_REMESURE) {
    /* le greffon arrive par la table des scripts groupes (api/v1/ecrans/scripts.js) ou, a defaut, par son fichier */
    await p.route(/ecrans\/scripts\.js|view\/vente\/Segments\.js/, async (route) => {
      const r = await route.fetch(); const avant = await r.text();
      const corps = avant.split('if (me.aMesurer) {').join('if (false && me.aMesurer) {');
      console.log('PREUVE_SANS_REMESURE : remesure retiree dans ' + route.request().url().replace(/\?.*/, '') + ' = ' + (corps !== avant));
      await route.fulfill({ response: r, body: corps });
    });
  }
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    await p.waitForTimeout(2000);
    const ouvrir = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('doventemanager', { isEdit: false, record: {} }));
      await p.waitForFunction(() => document.querySelectorAll('.seg-groupe .seg-actif').length === 2, null, { timeout: 30000 });
      await p.waitForTimeout(600);
    };
    await ouvrir();
    const m0 = await p.evaluate(mesure);
    ok('Ouverture normale : Type, Nature, Vendeur, Conseil sans chevauchement, trois boutons de type entiers',
      !m0.chevauche.length && !m0.debordeType && m0.boutons.length === 3, JSON.stringify(m0));

    /* Rechargement des stores pendant que la ligne est masquee (chemin du controleur a la reprise d'une vente). */
    await p.evaluate(() => new Promise((fin) => {
      const v = Ext.ComponentQuery.query('doventemanager')[0], ligne = v.down('#ligneTypeVente');
      ligne.getEl().dom.style.display = 'none';
      let n = 0; const fait = () => { if (++n === 2) fin(); };
      const t = v.down('#typeVente'), na = v.down('#nature');
      t.getStore().load({ callback: () => { t.setValue('1'); fait(); } });
      na.getStore().load({ callback: () => { na.setValue('1'); fait(); } });
    }));
    await p.evaluate(() => { const v = Ext.ComponentQuery.query('doventemanager')[0]; v.down('#ligneTypeVente').getEl().dom.style.display = ''; v.updateLayout(); });
    await p.waitForTimeout(800);
    const m1 = await p.evaluate(mesure);
    ok('Stores recharges ligne masquee puis ligne reaffichee : aucun chevauchement, « Nature » apres les trois boutons de type',
      !m1.chevauche.length && !m1.debordeType, JSON.stringify(m1));

    /* Second scenario (Codex) : largeur de depart fausse, ligne masquee par hide() pendant le rechargement, puis show(). */
    await p.evaluate(() => new Promise((fin) => {
      const v = Ext.ComponentQuery.query('doventemanager')[0], ligne = v.down('#ligneTypeVente');
      const t = v.down('#typeVente'), na = v.down('#nature');
      t.setWidth(150);
      ligne.hide();
      let n = 0; const fait = () => { if (++n === 2) fin(); };
      t.getStore().load({ callback: (r, op, succes) => { window.__chargeType = succes; t.setValue('1'); fait(); } });
      na.getStore().load({ callback: (r, op, succes) => { window.__chargeNature = succes; na.setValue('1'); fait(); } });
    }));
    await p.evaluate(() => Ext.ComponentQuery.query('doventemanager')[0].down('#ligneTypeVente').show() && true);
    await p.waitForTimeout(800);
    const m1b = await p.evaluate(mesure);
    const charges = await p.evaluate(() => window.__chargeType === true && window.__chargeNature === true);
    ok('Largeur de depart fausse (150 px), ligne masquee puis montree par Ext : la remesure redonne la place aux trois boutons',
      charges && !m1b.chevauche.length && !m1b.debordeType, JSON.stringify({ charges, ...m1b }));

    let pires = [];
    for (let i = 0; i < 5; i++) {
      await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('famillemanager', {}));
      await p.waitForTimeout(400);
      await ouvrir();
      const m = await p.evaluate(mesure);
      if (m.chevauche.length || m.debordeType) pires.push(m);
    }
    ok('Cinq ouvertures successives : la ligne reste en ordre a chaque fois', !pires.length, JSON.stringify(pires[0] || {}));

    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(800);
    const m2 = await p.evaluate(mesure);
    ok('Ecran 1280 x 600 : aucun chevauchement entre Type, Nature, Vendeur et Conseil', !m2.chevauche.length && !m2.debordeType, JSON.stringify(m2));
    ok('Aucune erreur JavaScript', !err.length, err.join(' | '));
  } catch (e) {
    ok('Deroulement du test', false, e.stack || e);
  } finally {
    await b.close();
    const f = res.filter((r) => !r.c).length;
    console.log(`\nBILAN : ${res.length - f}/${res.length}`);
    process.exit(f ? 1 : 0);
  }
})();
