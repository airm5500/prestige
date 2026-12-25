/* RETOUR DU 20/12 : « quand j'ajoute un 2e mode de paiement mobile son icone ne s'affiche pas ».
 * Cause : les logos des modes (resources/images/modes/*.png) font 128 x 128 px ; le bouton du second mode les pose en
 * fond d'une case de 16 x 16 px sans les reduire : seul le coin haut gauche du logo (vide) est visible.
 *
 * Par l'ecran, trois ventes au comptant, chacune avec un premier et un second mode differents, sur trois resolutions :
 *  - 1366 x 768 : WAVE choisi dans « type de reglement », puis « associer un autre paiement mobile » -> ORANGE (cas de la photo) ;
 *  - 1280 x 600 : ORANGE puis MTN ;
 *  - 1920 x 1080 : MOOV puis WAVE.
 * Pour chaque vente :
 *  - rapprochement : etiquette du montant = mode choisi dans la liste = fichier du logo pose sur le bouton ;
 *  - le logo se voit : capture du bouton a l'ecran, au moins 15 % de pixels colores dans la case de l'icone, et le logo
 *    tient entier dans la case (taille du fond <= case) ;
 *  - avant le second mode, l'icone generique du bouton reste visible (pas de regression) ;
 *  - aucune erreur JavaScript.
 * Tout est retire a la fin (audits/commun.js : ventes et client d'essai). Lancement seul :
 *   node src/test/e2e/vente/test-icone-second-mode-2012.js
 */
const { PNG } = require('pngjs');
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const vues = require('../outils/vues');
const { ok, q, MARQUE } = C;

const NOM = 'ZZICO2';

async function fermerMessages(p) {
  for (let i = 0; i < 4; i++) {
    const t = await vues.texteMessage(p).catch(() => '');
    if (!t) { break; }
    await vues.repondre(p, 'ok').catch(() => {});
    await p.waitForTimeout(400);
  }
}

async function ajouter(p, produit, qte) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(produit.cip, { delay: 40 });
  await p.waitForSelector('.x-boundlist-item:visible', { timeout: 20000 });
  await p.locator('.x-boundlist-item:visible').filter({ hasText: produit.cip }).first().click();
  await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 15000 }).catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #qtyField');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
  await fermerMessages(p);
}

/* client d'essai si la fenetre « ajouter un client » s'ouvre (mode mobile) */
async function choisirClient(p) {
  if (!await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) { return; }
  await p.evaluate((nom) => { const g = Ext.ComponentQuery.query('clientLambda #lambdaClientGrid')[0]; const st = g.getStore();
    st.getProxy().extraParams = Ext.apply(st.getProxy().extraParams || {}, { query: nom }); st.load(); }, NOM);
  const ligne = p.locator('.x-window:visible .x-grid-row').filter({ hasText: NOM }).first();
  await ligne.waitFor({ timeout: 20000 });
  await ligne.locator('.x-action-col-icon').first().click();
  await p.waitForTimeout(1500);
  await fermerMessages(p);
}

/* etat du bouton du second mode et part de pixels colores dans la case de son icone, lus sur une capture d'ecran */
async function bouton(p) {
  const e = await p.evaluate(() => {
    const b = Ext.ComponentQuery.query('doventemanager #btnExtraMode')[0], ext = Ext.ComponentQuery.query('doventemanager #contenu #montantExtra')[0];
    const ic = b.getEl().dom.querySelector('.x-btn-icon-el'), r = ic.getBoundingClientRect(), s = getComputedStyle(ic);
    return { visible: b.isVisible(true), icone: (s.backgroundImage.match(/images\/[^")]+/) || [''])[0], taille: s.backgroundSize,
      etiquette: ext && ext.isVisible(true) ? String(ext.getFieldLabel() || '').replace(/[:\s]+$/, '') : '',
      cadre: (() => { const c = b.getEl().dom.getBoundingClientRect(); return { w: c.width, h: c.height, dedans: r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom }; })(),
      x: r.left, y: r.top, w: r.width, h: r.height };
  });
  e.colores = 0;
  if (e.visible && e.w > 0 && e.h > 0) {
    const png = PNG.sync.read(await p.screenshot({ clip: { x: e.x, y: e.y, width: e.w, height: e.h } }));
    let n = 0;
    for (let i = 0; i < png.data.length; i += 4) {
      const [r, g, b] = [png.data[i], png.data[i + 1], png.data[i + 2]];
      if (Math.max(r, g, b) - Math.min(r, g, b) > 40) { n++; }
    }
    e.colores = Math.round(100 * n / (png.width * png.height));
  }
  /* le bouton ne mord pas sur l'etiquette du montant voisin */
  e.ecart = await p.evaluate(() => { const b = Ext.ComponentQuery.query('doventemanager #btnExtraMode')[0], f = Ext.ComponentQuery.query('doventemanager #contenu #montantExtra')[0];
    return f && f.isVisible(true) && f.labelEl ? Math.round(f.labelEl.dom.getBoundingClientRect().left - b.getEl().dom.getBoundingClientRect().right) : null; });
  /* le logo tient entier dans la case : taille du fond « contain » ou <= dimensions de la case */
  const px = (e.taille.match(/(\d+(?:\.\d+)?)px/g) || []).map((v) => parseFloat(v));
  e.entier = /contain/.test(e.taille) || (px.length > 0 && px.every((v) => v <= Math.max(e.w, e.h) + 0.5));
  return e;
}

async function vente(p, produit, qte, premier, second, t) {
  await L.nouvelleVente(p);
  await ajouter(p, produit, qte);
  const venteId = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').getCurrent(); return c ? c.lgPREENREGISTREMENTID : null; });
  if (venteId) { C.etat.ventes.push(venteId); }
  await vues.cliquer(p, 'doventemanager #contenu #typeReglement');
  await p.locator('.x-boundlist-item:visible').filter({ hasText: new RegExp('^\\s*' + premier + '\\s*$') }).first().click();
  await p.waitForTimeout(1200);
  await choisirClient(p);
  await p.waitForTimeout(1500); // fin de l'animation d'entree du bouton
  const avant = await bouton(p);
  ok(t + 'avant le second mode : bouton visible, icône générique visible (' + avant.colores + ' % colorés)',
    avant.visible && /paiement-mobile\.png/.test(avant.icone) && avant.colores >= 15, JSON.stringify(avant));
  await p.locator('.vp-btn-extra:visible').first().click({ force: true });
  await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid')[0]; return w && w.isVisible() && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
  await p.waitForTimeout(1000);
  await p.locator('.x-window:visible .x-grid-row').filter({ hasText: new RegExp('^\\s*\\d*\\s*' + second + '\\s*$') }).first().click();
  await p.waitForTimeout(1500);
  await choisirClient(p);
  await p.waitForTimeout(800);
  const apres = await bouton(p);
  ok(t + 'rapprochement : étiquette du montant = mode choisi = logo du bouton (' + second + ')',
    apres.etiquette.toUpperCase() === second && apres.icone === 'images/modes/' + second + '.png', JSON.stringify(apres));
  ok(t + 'le logo ' + second + ' se voit sur le bouton (' + apres.colores + ' % de pixels colorés, attendu >= 15)',
    apres.visible && apres.colores >= 15, JSON.stringify(apres));
  /* plan du 21/12, point 7 : le logo occupe le cadre du bouton, plus la seule case d'icone de 16 px */
  ok(t + 'le logo ' + second + ' remplit le cadre (au moins 85 % de la hauteur, sans en sortir)', apres.h >= 0.85 * apres.cadre.h && apres.cadre.dedans, JSON.stringify({ case: [apres.w, apres.h], cadre: apres.cadre }));
  ok(t + 'le bouton ne recouvre pas l\'étiquette ' + second, apres.ecart !== null && apres.ecart >= 0, apres.ecart + ' px');
  if (process.env.E2E_CAPTURES) { await p.screenshot({ path: process.env.E2E_CAPTURES + '/icone2112-' + second + '-' + Date.now() + '.png', clip: { x: Math.max(0, apres.x - 420), y: Math.max(0, apres.y - 60), width: 560, height: 160 } }).catch(() => {}); }
  ok(t + 'le logo ' + second + ' tient entier dans sa case (fond ' + apres.taille + ', case ' + apres.w + ' × ' + apres.h + ')', apres.entier, JSON.stringify(apres));
}

(async () => {
  C.ouvrirCaisse();
  const HORS = "AND IFNULL(f.is_scheduled, 0) = 0 AND IFNULL(f.is_sensible, 0) = 0 AND f.int_CIP REGEXP '^[0-9]{6,8}$'"
    + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1";
  const P = C.produit(20, 500, HORS);
  P.cip = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + P.id + "'");
  let sess = null;
  const erreurs = [];
  const cas = [[1366, 768, 2, 'WAVE', 'ORANGE'], [1280, 600, 3, 'ORANGE', 'MTN'], [1920, 1080, 4, 'MOOV', 'WAVE']];
  try {
    for (const [l, h, qte, premier, second] of cas) {
      if (sess) { erreurs.push(...sess.erreurs); await sess.b.close().catch(() => {}); }
      sess = await C.connecter();
      const { p, api } = sess;
      await p.setViewportSize({ width: l, height: h });
      if (!C.etat.clientIco) {
        const cree = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: NOM, strLASTNAME: MARQUE + 'ICO2', strADRESSE: '', lgTYPECLIENTID: '6', consentSms: 'false' });
        C.etat.clientIco = !!cree.data;
        ok('Jeu d\'essai : produit ' + P.cip + ', client standard d\'essai', !!(P.cip && cree.data));
      }
      await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
      await vente(p, P, qte, premier, second, l + '×' + h + ' ' + premier + ' + ' + second + ' : ');
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0 && sess.erreurs.length === 0, erreurs.concat(sess.erreurs).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
  }
  process.exit(C.bilan() ? 1 : 0);
})();
