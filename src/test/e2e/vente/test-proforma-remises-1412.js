/* PLAN DU 14/12, POINT 4 : « Proforma : les remises ne s'affichent plus sur l'écran de saisie ».
 *
 * Parcours à l'écran, à la souris, à 1366 x 768 puis à 1280 x 600 :
 *  1. menu Proforma, « Nouvelle PROFORMA », client, deux articles de code remise 0 (quantité 3, puis 1) ;
 *  2. liste « TYPE REMISE » : visible dans l'écran, ouverte d'un clic, elle montre les types de remise ;
 *  3. type « Remise Produit » : la liste « REMISE » montre ses remises (R_10%, R_15%, R_18%) ;
 *  4. remise R_15% : le montant de la remise s'affiche aussitôt (badge), égal à la règle du serveur (par ligne :
 *     prix × 15 / 100, entier inférieur ; net arrondi à 5 F ; remise = total − net arrondi) et à la base
 *     (int_PRICE_REMISE, lg_REMISE_ID) ;
 *  5. bouton « Net » : le montant de la remise reste celui de la base ;
 *  5 bis. troisième article (quantité 2) ajouté après la remise : montant affiché et base recalculés aussitôt ;
 *  6. ergonomie à 1280 x 600 ;
 *  7. bilan : aucun mouvement de stock, de caisse ni de règlement ;
 *  8. enregistrer, rouvrir la proforma par « Modifier » : type, remise et montant de la remise réaffichés = base ;
 *  9. deux recalculs dont les réponses reviennent dans le désordre : la dernière demande l'emporte (écran = base) ;
 * 10. recalcul en échec : message à l'écran, pas de montant périmé en silence ;
 * 11. « Enregistrer » pendant un recalcul : la question d'impression attend la fin du recalcul ; base finale juste.
 * Tout ce que le test pose est retiré (proforma, lignes, client).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 320) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();

const CLIENT = 'E2E-PRORMS-CLI';
const NOM_CLIENT = 'ZZPROFORMAREMISE';
const CHAMP = 'doDevis #contenu [xtype=fieldcontainer] #produit';

/* deux articles simples, prix differents, CIP uniques, stock large */
const PRODUITS = q("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.int_PRICE, s.int_NUMBER_AVAILABLE FROM t_famille f JOIN t_famille_stock s"
  + " ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' AND s.str_STATUT = 'enable'"
  + " AND f.int_CIP REGEXP '^[0-9]{7}$' AND f.int_PRICE BETWEEN 300 AND 5000 AND s.int_NUMBER_AVAILABLE > 20 AND f.bool_DECONDITIONNE = 0 AND f.str_CODE_REMISE = '0'"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille e WHERE e.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID)"
  + " GROUP BY f.int_PRICE ORDER BY f.int_CIP LIMIT 7").split('\n').map((l) => l.split('\t'));
const devis = [];

function nettoyer() {
  if (devis.length) {
    const l = "('" + devis.join("','") + "')";
    q("DELETE FROM t_preenregistrement_compte_client WHERE lg_PREENREGISTREMENT_ID IN " + l + ";"
      + " DELETE FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID IN " + l + ";"
      + " DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN " + l + ";"
      + " DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN " + l);
  }
  q("DELETE FROM t_compte_client WHERE lg_CLIENT_ID = '" + CLIENT + "'; DELETE FROM t_client WHERE lg_CLIENT_ID = '" + CLIENT + "'");
}

function poser() {
  q("INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, lg_TYPE_CLIENT_ID, dt_CREATED, dt_UPDATED, str_STATUT)"
    + " VALUES ('" + CLIENT + "', '" + CLIENT + "', '" + NOM_CLIENT + "', 'E2E', '6', NOW(), NOW(), 'enable');"
    + " INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, str_CODE_COMPTE_CLIENT, str_TYPE, P_KEY, dbl_QUOTA_CONSO_MENSUELLE, dbl_CAUTION, dec_Balance,"
    + " dt_CREATED, dt_UPDATED, str_STATUT, lg_CLIENT_ID, dbl_PLAFOND) VALUES ('" + CLIENT + "', '" + CLIENT + "', 'CLIENT', '" + CLIENT + "', 0, 0, 0,"
    + " NOW(), NOW(), 'enable', '" + CLIENT + "', 0)");
}

/* menu du volet, retrouve par l'ecran qu'il ouvre ; le volet est referme d'un clic a cote */
async function ouvrirEcran(p, composant) {
  const lib = await p.evaluate((c) => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()
    .cascadeBy((n) => { if (!r && n.get('id') === c && n.parentNode) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; }, composant);
  if (!lib) { throw new Error('Menu absent pour ' + composant); }
  await vues.ouvrirMenu(p, lib[0], lib[1]);
  await p.waitForTimeout(800);
  if (await p.locator('.prestige-nav .x-grid-row').filter({ visible: true }).count() > 0) {
    await p.mouse.click(1000, 33);
    await p.locator('.prestige-nav .x-grid-row').filter({ visible: true }).first().waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
  }
}
const visible = (p, requete) => p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), requete, { timeout: 60000 });

async function taperArticle(p, cip, qte, url) {
  await vues.cliquer(p, CHAMP);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 15 });
  await p.waitForTimeout(2500);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('doDevis #qtyField')[0]; return c && document.activeElement === c.inputEl.dom; }, null, { timeout: 15000 });
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 15 });
  const rep = p.waitForResponse((r) => url.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
}

const essai = (p) => p.evaluate(() => {
  const e = Ext.ComponentQuery.query('doDevis')[0]; if (!e) { return null; }
  const t = e.down('#typeRemise'), r = e.down('#remise'), m = e.down('#montantRemise');
  const rect = (c) => { if (!c || !c.getEl()) { return null; } const b = c.getEl().dom.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
  return { type: t ? { vis: t.isVisible(true), val: t.getValue(), txt: t.getRawValue(), n: t.getStore().getCount(), rect: rect(t) } : null,
    remise: r ? { vis: r.isVisible(true), val: r.getValue(), txt: r.getRawValue(), n: r.getStore().getCount(), rect: rect(r) } : null,
    montant: m ? { vis: m.isVisible(true), val: m.getValue(), txt: m.getEl() ? m.getEl().dom.innerText.replace(/\s+/g, ' ').trim() : '', rect: rect(m) } : null,
    W: window.innerWidth, H: window.innerHeight };
});
const dansEcran = (x, e) => !!x && x.vis && x.rect && x.rect[0] >= 0 && x.rect[2] <= e.W + 1 && x.rect[3] - x.rect[1] > 10;
async function choisir(p, itemId, texte) {
  const trig = await p.evaluate((i) => { const c = Ext.ComponentQuery.query('doDevis #' + i)[0]; return c && c.triggerEl ? c.triggerEl.first().dom.id : null; }, itemId);
  if (!trig) { return { ouvert: false, items: [] }; }
  await p.click('#' + trig);
  await p.waitForTimeout(1500);
  const items = await p.evaluate(() => Array.from(document.querySelectorAll('.x-boundlist')).filter((b) => b.offsetParent !== null)
    .flatMap((b) => Array.from(b.querySelectorAll('.x-boundlist-item')).map((x) => x.textContent.trim())));
  if (texte) {
    const l = p.locator('.x-boundlist:visible .x-boundlist-item', { hasText: texte }).first();
    if (await l.count()) { await l.click(); }
  }
  return { ouvert: items.length > 0, items };
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  try {
    ok('Jeu d\'essai : sept articles de prix différents, code remise 0', PRODUITS.length === 7 && PRODUITS[0][2] !== PRODUITS[1][2], JSON.stringify(PRODUITS.map((x) => [x[1], x[2]])));
    nettoyer();
    poser();
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* 1. nouvelle proforma, client, deux articles */
    await ouvrirEcran(p, 'devismanager');
    await visible(p, 'devismanager #addBtn');
    await vues.cliquer(p, 'devismanager #addBtn');
    await visible(p, 'doDevis #clientSearchTextField');
    await p.waitForTimeout(1500);
    await vues.cliquer(p, 'doDevis #clientSearchTextField');
    await p.keyboard.type(NOM_CLIENT, { delay: 15 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(2500);
    if (await p.evaluate(() => Ext.ComponentQuery.query('clientDevis').some((w) => w.isVisible()))) {
      await p.locator('.x-window:visible .x-grid-row').filter({ hasText: NOM_CLIENT }).first().locator('.x-action-col-icon').first().click();
      await p.waitForTimeout(1500);
    }
    await taperArticle(p, PRODUITS[0][1], 3, /\/vente\/devis/);
    const id = await p.evaluate(() => { const v = testextjs.app.getController('DevisCtr').getCurrent(); return v ? v.lgPREENREGISTREMENTID : null; });
    if (id) { devis.push(id); }
    await taperArticle(p, PRODUITS[1][1], 1, /\/vente\/add\/item/);
    ok('1. Proforma créée avec deux lignes', !!id && q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'") === '2', id);

    /* 2. liste TYPE REMISE */
    const e0 = await essai(p);
    ok('2. Listes « TYPE REMISE » et « REMISE » et montant de la remise visibles dans l\'écran (1366 px)',
      dansEcran(e0.type, e0) && dansEcran(e0.remise, e0) && dansEcran(e0.montant, e0), JSON.stringify(e0));
    const typesL = await choisir(p, 'typeRemise', 'Remise Produit');
    ok('2. « TYPE REMISE » ouverte d\'un clic : les types de remise s\'affichent', typesL.items.indexOf('Remise Produit') >= 0, JSON.stringify(typesL));
    await p.waitForTimeout(800);

    /* 3. liste REMISE */
    const remL = await choisir(p, 'remise', 'R_15%');
    ok('3. « REMISE » : les remises du type s\'affichent (R_10%, R_15%, R_18%)', ['R_10%', 'R_15%', 'R_18%'].every((x) => remL.items.indexOf(x) >= 0), JSON.stringify(remL));
    await p.waitForTimeout(2500);

    /* 4. montant de la remise : regle, ecran, base */
    /* regle du serveur : remise par ligne = prix x taux / 100 (entier inferieur) ; net arrondi a 5 F (dernier chiffre
       modulo 5 : 0 a 2 vers le bas, 3 a 4 vers le haut) ; remise enregistree = total - net arrondi */
    const regleDe = (lignes) => { const tot = lignes.reduce((a, l) => a + l[0] * l[1], 0);
      const br = lignes.reduce((a, l) => a + Math.floor(l[0] * l[1] * 15 / 100), 0);
      const a5 = (n) => { const r = (n % 10) % 5; return r <= 2 ? n - r : n - r + 5; };
      return br > 0 ? Math.max(0, tot - a5(tot - br)) : 0; };
    const arr5 = (n) => { const r = (n % 10) % 5; return r <= 2 ? n - r : n - r + 5; };
    const totalP = 3 * Number(PRODUITS[0][2]) + Number(PRODUITS[1][2]);
    const brute = Math.floor(3 * Number(PRODUITS[0][2]) * 15 / 100) + Math.floor(Number(PRODUITS[1][2]) * 15 / 100);
    const regle = brute > 0 ? Math.max(0, totalP - arr5(totalP - brute)) : 0;
    const e1 = await essai(p);
    const enBase = id ? q("SELECT CONCAT_WS('|', IFNULL(int_PRICE_REMISE, '-'), IFNULL((SELECT str_NAME FROM t_remise r WHERE r.lg_REMISE_ID = t.lg_REMISE_ID), '-'), int_PRICE) FROM t_preenregistrement t WHERE lg_PREENREGISTREMENT_ID = '" + id + "'").split('|') : [];
    const chiffres = (t) => Number(String(t || '').replace(/[^0-9]/g, '') || 0);
    ok('4. Remise R_15% : montant affiché aussitôt = règle du serveur (lignes, arrondi du net à 5 F) = base', dansEcran(e1.montant, e1) && Number(e1.montant.val) === regle
      && chiffres(e1.montant.txt.replace(/MONTANT REMISE/i, '')) === regle && Number(enBase[0]) === regle && enBase[1] === 'R_15%',
      JSON.stringify({ regle, ecran: e1.montant, base: enBase, type: e1.type && e1.type.txt, remise: e1.remise && e1.remise.txt }));

    /* 5. bouton Net : la remise est recalculee et reste celle de la base */
    const net = p.waitForResponse((r) => /\/vente\/net\/vno/.test(r.url()), { timeout: 30000 }).catch(() => null);
    await vues.cliquer(p, 'doDevis #netBtn');
    await net;
    await p.waitForTimeout(1500);
    const e5 = await essai(p);
    ok('5. « Net » : montant de la remise affiché = base', Number(e5.montant.val) === regle && chiffres(e5.montant.txt.replace(/MONTANT REMISE/i, '')) === regle, JSON.stringify(e5.montant));

    /* 5 bis. article ajoute apres la remise (contre-verification Codex) : la remise suit le panier */
    await taperArticle(p, PRODUITS[2][1], 2, /\/vente\/add\/item/);
    await p.waitForTimeout(1500);
    const regle3 = regleDe([[3, Number(PRODUITS[0][2])], [1, Number(PRODUITS[1][2])], [2, Number(PRODUITS[2][2])]]);
    const e5b = await essai(p);
    const base5b = q("SELECT CONCAT_WS('|', IFNULL(int_PRICE_REMISE, '-'), int_PRICE) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'").split('|');
    ok('5 bis. Article ajouté après la remise : montant affiché = règle sur les trois lignes = base, sans clic sur Net',
      Number(e5b.montant.val) === regle3 && Number(base5b[0]) === regle3, JSON.stringify({ regle3, ecran: e5b.montant.val, base: base5b }));

    /* 6. ergonomie a 1280 x 600 */
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(1200);
    const e2 = await essai(p);
    ok('6. [1280x600] listes de remise et montant visibles dans l\'écran', dansEcran(e2.type, e2) && dansEcran(e2.remise, e2) && dansEcran(e2.montant, e2), JSON.stringify(e2));
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.waitForTimeout(800);

    /* 7. bilan */
    const lignesIds = id ? "(SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "')" : "('-')";
    const traces = id ? q("SELECT CONCAT((SELECT COUNT(*) FROM hmvtproduit WHERE pkey = '" + id + "' OR pkey IN " + lignesIds + " OR lg_PREENREGISTREMENT_DETAIL_ID IN " + lignesIds + "), '|',"
      + " (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '" + id + "' OR vente_id = '" + id + "'), '|',"
      + " (SELECT COUNT(*) FROM vente_reglement WHERE vente_id = '" + id + "'))") : '?';
    const stocks = PRODUITS.map((x) => q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '1' AND lg_FAMILLE_ID = '" + x[0] + "'"));
    ok('7. Bilan : aucun mouvement de stock, de caisse ni de règlement ; stock inchangé', traces === '0|0|0' && stocks.every((x, i) => x === PRODUITS[i][3]), traces + ' ; ' + stocks.join(','));

    /* 8. enregistrer, rouvrir par Modifier (contre-verification Codex) */
    const remBase = q("SELECT CONCAT_WS('|', IFNULL(int_PRICE_REMISE, '-'), IFNULL((SELECT str_NAME FROM t_remise r WHERE r.lg_REMISE_ID = t.lg_REMISE_ID), '-'), str_REF) FROM t_preenregistrement t WHERE lg_PREENREGISTREMENT_ID = '" + id + "'").split('|');
    await vues.cliquer(p, 'doDevis #btnCloture');
    const non = p.locator('.x-message-box:visible .x-btn', { hasText: /^\s*(Non|No)\s*$/ }).first();
    await non.waitFor({ timeout: 15000 });
    await non.click();
    await visible(p, 'devismanager #addBtn');
    await p.waitForTimeout(2500);
    const ligne = p.locator('.x-grid-row:visible').filter({ hasText: remBase[2] }).first();
    await ligne.locator('[data-qtip="Modifier"], img[src*="page_white_edit"]').first().click();
    await visible(p, 'doDevis #typeRemise');
    await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('doDevis #remise')[0]; return c && c.getValue(); }, null, { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(2000);
    const e8 = await essai(p);
    ok('8. Proforma rouverte par « Modifier » : type, remise et montant de la remise = base',
      Number(remBase[0]) > 0 && e8.type.txt === 'Remise Produit' && e8.remise.txt === remBase[1] && Number(e8.montant.val) === Number(remBase[0])
      && chiffres(e8.montant.txt.replace(/MONTANT REMISE/i, '')) === Number(remBase[0]), JSON.stringify({ base: remBase, txt: e8.montant.txt, val: e8.montant.val, type: e8.type.txt, remise: e8.remise.txt }));

    /* 9 a 11 : seconde contre-verification Codex, courses du recalcul (reponses de net/vno retardees ou coupees) */
    const lignesDe = (n) => [[3, Number(PRODUITS[0][2])], [1, Number(PRODUITS[1][2])], [2, Number(PRODUITS[2][2])]]
      .concat(PRODUITS.slice(3, n).map((x) => [1, Number(x[2])]));
    const remiseBase = () => Number(q("SELECT int_PRICE_REMISE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'"));
    let plan = [];
    const reponses = [];
    await p.route(/\/api\/v1\/vente\/net\/vno/, async (route) => {
      const r = plan.shift() || 'passe';
      if (r === 'coupe') { await route.abort(); return; }
      if (typeof r === 'number') {
        /* reponse calculee par le serveur tout de suite, rendue a la page en retard (reponse perimee) */
        const rep = await route.fetch();
        await new Promise((ok2) => setTimeout(ok2, r));
        await route.fulfill({ response: rep }).catch(() => {});
        return;
      }
      await route.continue();
    });
    p.on('response', (r) => { if (/\/vente\/net\/vno/.test(r.url())) { reponses.push(Date.now()); } });

    /* 9. desordre : la 1re reponse revient 6 s apres la 2e */
    plan = [7000, 'passe'];
    await taperArticle(p, PRODUITS[3][1], 1, /\/vente\/add\/item/);
    await taperArticle(p, PRODUITS[4][1], 1, /\/vente\/add\/item/);
    await p.waitForTimeout(9000);
    const regle5 = regleDe(lignesDe(5));
    const e9 = await essai(p);
    ok('9. Réponses dans le désordre : montant affiché = règle sur 5 lignes = base', Number(e9.montant.val) === regle5 && remiseBase() === regle5,
      JSON.stringify({ regle5, ecran: e9.montant.val, base: remiseBase() }));

    /* 10. echec du recalcul */
    plan = ['coupe'];
    await taperArticle(p, PRODUITS[5][1], 1, /\/vente\/add\/item/);
    await p.waitForTimeout(2000);
    const msg10 = await p.evaluate(() => Array.from(document.querySelectorAll('.x-message-box')).filter((x) => x.offsetParent !== null).map((x) => x.innerText.replace(/\s+/g, ' ')).join(' | '));
    ok('10. Recalcul en échec : message à l\'écran (remise à recalculer)', /remise/i.test(msg10), msg10 || 'aucun message');
    const okBtn = p.locator('.x-message-box:visible .x-btn', { hasText: /^\s*OK\s*$/ }).first();
    if (await okBtn.count()) { await okBtn.click(); await p.waitForTimeout(500); }

    /* 11. Enregistrer pendant un recalcul de 5 s */
    plan = [5000];
    await taperArticle(p, PRODUITS[6][1], 1, /\/vente\/add\/item/);
    const avantClic = reponses.length;
    await vues.cliquer(p, 'doDevis #btnCloture');
    const non11 = p.locator('.x-message-box:visible .x-btn', { hasText: /^\s*(Non|No)\s*$/ }).first();
    await non11.waitFor({ timeout: 20000 });
    const tQuestion = Date.now();
    const tReponse = reponses.length > avantClic ? reponses[reponses.length - 1] : null;
    await non11.click();
    await visible(p, 'devismanager #addBtn');
    await p.waitForTimeout(1000);
    const regle7 = regleDe(lignesDe(7));
    ok('11. « Enregistrer » pendant un recalcul : question d\'impression après la fin du recalcul ; base = règle sur 7 lignes',
      tReponse !== null && tQuestion >= tReponse && remiseBase() === regle7, JSON.stringify({ tReponse, tQuestion, regle7, base: remiseBase() }));
    await p.unroute(/\/api\/v1\/vente\/net\/vno/);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: ENV_E2E.TMP + '/proforma-remises-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    nettoyer();
    ok('Données d\'essai retirées', q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('" + (devis.join("','") || '-') + "')") === '0'
      && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID = '" + CLIENT + "'") === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
