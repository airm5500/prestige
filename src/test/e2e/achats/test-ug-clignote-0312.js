/* PLAN DU 03/12, POINT 7 : A L'ENTREE EN STOCK, LE MESSAGE DES UNITES GRATUITES CLIGNOTE.
 *
 * Vrai chemin : menu > Bon de livraison, icone « Detail livraison » d'un bon d'essai, « ENTREE EN STOCK ».
 * Attendu : la question « AVEZ-VOUS RENSEIGNÉ LES UNITÉS GRATUITES ? » s'affiche et clignote (le texte disparait et
 * reapparait, mesure dans le navigateur sur 2 s) ; boite et boutons « Oui » / « Non » entiers et non recouverts a
 * 1280 x 600, 1366 x 768 et 1920 x 1080. « Non » : retour au bon, rien n'est entre.
 * Bilan : le bon reste ouvert, aucun mouvement, aucun lot, stock inchange (texte, question et reponses inchanges).
 * Jeu d'essai retire a la fin. Lancement seul : node src/test/e2e/achats/test-ug-clignote-0312.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, attendreMessage, repondre } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', DB, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const SUF = String(Date.now()).slice(-6);
const BL = 'E2E-LC-UG-BL-' + SUF, ORD = 'E2E-LC-UG-ORD-' + SUF, REF = 'E2ELCUG' + SUF;
const F = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_PAF > 0 AND f.int_PRICE > 100 AND s.int_NUMBER_AVAILABLE BETWEEN 1 AND 500 AND f.lg_GROSSISTE_ID IS NOT NULL"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1 ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET 21");
const G = F ? q(`SELECT lg_GROSSISTE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${F}'`) : '';
const etat = () => q(`SELECT CONCAT_WS('|', (SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'), (SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${F}' AND lg_EMPLACEMENT_ID = '1'),`
  + ` (SELECT COUNT(*) FROM HMvtProduit WHERE pkey LIKE '${BL}%'), (SELECT COUNT(*) FROM t_lot WHERE str_REF_LIVRAISON = '${REF}'), (SELECT COUNT(*) FROM t_warehouse WHERE str_REF_LIVRAISON = '${REF}'))`);

function retirer() {
  q(`DELETE FROM HMvtProduit WHERE pkey LIKE '${BL}%'; DELETE FROM MvtTransaction WHERE pkey = '${BL}'; DELETE FROM t_lot WHERE str_REF_LIVRAISON = '${REF}';`
    + ` DELETE FROM t_warehouse WHERE str_REF_LIVRAISON = '${REF}'; DELETE FROM notification WHERE entity_ref = '${BL}';`
    + ` DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}';`
    + ` DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${ORD}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${ORD}';`);
}
function creer() {
  q(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${ORD}', '${REF}', 1, '${G}', u.lg_USER_ID, 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` SELECT '${BL}', '${REF}', NOW(), 1000, 0, 1000, '${ORD}', 'enable', NOW(), NOW(), u.lg_USER_ID FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE,`
    + ` int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)`
    + ` SELECT '${BL}-D1', '${G}', f.lg_FAMILLE_ID, '${BL}', 3, 0, 0, f.int_PRICE, f.int_PRICE, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable', NOW(), NOW(), 0, 0, s.int_NUMBER_AVAILABLE`
    + ` FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.lg_FAMILLE_ID = '${F}';`);
}

(async () => {
  ok('Précondition : un produit candidat', !!F && !!G, F);
  if (!F) { process.exit(1); }
  retirer();
  creer();
  const avant = etat();
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const lib = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'bonlivraisonmanager', true); return [n.parentNode.get('text'), n.get('text')]; });
    await ouvrirMenu(p, lib[0], lib[1]);
    await p.waitForFunction((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', bl) >= 0; }, BL, { timeout: 120000 });
    const icone = await p.evaluate((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], v = g.getView();
      const n = v.getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', bl)); n.scrollIntoView();
      const img = n.querySelector('img.x-action-col-0'); img.id = img.id || 'e2e-detail-bl'; return img.id; }, BL);
    await p.click('#' + icone);
    await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true), null, { timeout: 120000 });
    await p.waitForTimeout(1500);

    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(700);
      await p.click('#' + await p.evaluate(() => Ext.getCmp('btn_enterstock').btnEl.dom.id));
      const texte = await attendreMessage(p, 'UNITÉS GRATUITES', 20000);
      ok(`${l}×${h} : la question « AVEZ-VOUS RENSEIGNÉ LES UNITÉS GRATUITES ? » s'affiche`, !!texte && /AVEZ-VOUS RENSEIGNÉ LES UNITÉS GRATUITES \?/.test(texte), texte);
      /* clignotement : opacite du texte relevee toutes les 50 ms pendant 2 s */
      const mesure = await p.evaluate(async () => {
        const m = Ext.ComponentQuery.query('messagebox{isVisible()}')[0], span = m && Array.from(m.el.dom.querySelectorAll('span')).filter((s) => /UNITÉS GRATUITES/.test(s.textContent)).pop();
        if (!span) { return null; }
        const vus = new Set();
        for (let i = 0; i < 40; i++) { vus.add(Math.round(Number(getComputedStyle(span).opacity) * 10) / 10); await new Promise((r) => setTimeout(r, 50)); }
        const cs = getComputedStyle(span);
        return { opacites: Array.from(vus).sort(), animation: cs.animationName, couleur: cs.color, gras: cs.fontWeight };
      });
      /* couleur : celle que le theme donne aux messages (inchangee) */
      ok(`${l}×${h} : le message clignote (texte gras, visible puis effacé, plusieurs fois)`, !!mesure && mesure.opacites.includes(0) && mesure.opacites.includes(1)
        && mesure.animation === 'ug-clignote' && Number(mesure.gras) >= 700, JSON.stringify(mesure));
      const boutons = await p.evaluate(() => { const m = Ext.ComponentQuery.query('messagebox{isVisible()}')[0], r = m.el.dom.getBoundingClientRect();
        return { entiere: r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth,
          boutons: ['yes', 'no'].map((k) => { const bt = m.down('button[itemId=' + k + ']'), e = bt.getEl().dom.getBoundingClientRect(), s = document.elementFromPoint(e.left + e.width / 2, e.top + e.height / 2);
            return { k, libre: !!s && bt.getEl().dom.contains(s) && e.bottom <= window.innerHeight }; }) }; });
      ok(`${l}×${h} : boîte entière, « Oui » et « Non » visibles et non recouverts`, boutons.entiere && boutons.boutons.every((x) => x.libre), JSON.stringify(boutons));
      await repondre(p, 'no');
      await p.waitForTimeout(800);
      ok(`${l}×${h} : « Non » ferme la question, on reste sur le bon, rien n'est entré`, !(await attendreMessage(p, 'Confirmer', 1000)) && etat() === avant
        && await p.evaluate(() => Ext.getCmp('btn_enterstock').isVisible(true)), etat() + ' / ' + avant);
    }
    ok('Bilan : bon toujours ouvert, stock inchangé, aucun mouvement, aucun lot, aucune entrée d\'entrepôt', etat() === avant && avant.startsWith('enable|') && /\|0\|0\|0$/.test(avant), avant);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + erreurs.join(' | '));
  } finally {
    await b.close().catch(() => {});
    retirer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === '0' && q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${ORD}'`) === '0');
    const ko = res.filter((x) => !x.c).length;
    console.log(`\n${res.length - ko}/${res.length} contrôles réussis`);
    process.exit(ko ? 1 : 0);
  }
})();
