/* ECRAN DE VENTE : la ligne « Type / Nature » ne doit jamais se chevaucher (retour du 19/12, capture : « Nature » et les
 * boutons de nature poses sur « Au comptant », Assurance et Carnet caches).
 *
 * Cause : le plugin des boutons segmentes mesure la largeur des boutons pour fixer celle du combo. Mesure faite alors
 * que la ligne n'est pas affichee (boutons de largeur 0) : le combo garde 10 px et la suite de la ligne passe dessus,
 * jusqu'au prochain rechargement.
 *
 * Le test rejoue le vrai chemin : l'ecran de vente ouvert par le menu, puis les stores type et nature recharges par le
 * controleur pendant que la ligne est masquee (comme a la reprise d'une vente), puis la ligne de nouveau affichee.
 * Controles : aucun chevauchement entre Type, Nature, Vendeur et Conseil ; les trois boutons de type visibles en
 * entier ; meme verification apres 5 ouvertures successives et a 1280 x 600. Aucune ecriture en base.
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
  const debordeType = boutons.some((b) => b.d > combo.d + 1 || b.l === 0);
  return { combo, boutons: boutons.map((b) => b.texte + ':' + b.g + '-' + b.d), chevauche, debordeType, libNature: blocs[2] };
};

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1600, height: 950 } });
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
    ok('Ecran 1280 x 600 : aucun chevauchement entre Type et Nature', !m2.chevauche.filter((i) => i <= 3).length && !m2.debordeType, JSON.stringify(m2));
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
