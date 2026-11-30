/* SAISIE DES PERIMES : REFUS DU SERVEUR SANS MESSAGE (journal appaul du 29/11, A29-2, SERVEURLENOVO le 26/11).
 *
 * « TypeError: can't access property "match", object.message is undefined » dans saisieperimes/action/add.js : en cas
 * d'erreur, gestionperime/add renvoyait « {} » (exception avalee) ; l'ecran montrait une boite vide puis plantait au
 * clic sur OK.
 * Parcours par l'ecran « Saisie des périmés » (clics de l'utilisateur) :
 *  - un produit dont la ligne de stock de l'officine est desactivee (cas ou le stock n'est pas trouve) : article, lot,
 *    quantite, date, Entree, puis OK sur la boite :
 *      reponse { success: false, message } ; la boite montre le message ; aucune erreur JavaScript ; aucune ligne creee ;
 *  - meme produit, stock remis : la saisie de 2 boites est acceptee et la ligne (2, lot E2EA292) est dans la grille et
 *    en base (pas de regression) ;
 *  - quantite superieure au stock : refus avec son message habituel (« supérieure »).
 * Donnees : le stock du produit est fixe a 5, puis remis ; les saisies en attente existantes sont mises de cote puis
 * rendues ; les lignes de l'essai sont retirees.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const LOT = 'E2EA292';
const PARK = 'e2e-a292-attente';
const [P, NOM] = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.str_NAME) FROM t_famille f"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_PRICE > 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND LENGTH(f.str_NAME) >= 6"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_warehouse w WHERE w.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND w.str_STATUT = 'pending')"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET 23").split('|');
const STOCK0 = q(`SELECT CONCAT_WS('|', int_NUMBER_AVAILABLE, int_NUMBER, str_STATUT) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P}' AND lg_EMPLACEMENT_ID = '1'`).split('|');
const lignes = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(int_NUM_LOT, ':', int_NUMBER, ':', str_STATUT) ORDER BY int_NUMBER SEPARATOR ' '), '') FROM t_warehouse WHERE lg_FAMILLE_ID = '${P}' AND int_NUM_LOT = '${LOT}'`);
const stockActif = (oui) => exec(`UPDATE t_famille_stock SET str_STATUT = '${oui ? STOCK0[2] : 'disable'}' WHERE lg_FAMILLE_ID = '${P}' AND lg_EMPLACEMENT_ID = '1'`);

function retirer() {
  exec(`DELETE FROM t_warehouse WHERE lg_FAMILLE_ID = '${P}' AND int_NUM_LOT = '${LOT}';`
    + `UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${STOCK0[0]}, int_NUMBER = ${STOCK0[1]}, str_STATUT = '${STOCK0[2]}' WHERE lg_FAMILLE_ID = '${P}' AND lg_EMPLACEMENT_ID = '1';`
    + `UPDATE t_warehouse SET str_STATUT = 'pending' WHERE str_STATUT = '${PARK}';`);
}

(async () => {
  ok('Précondition : un produit sans saisie en cours', !!P && STOCK0.length === 3, P + ' ' + NOM + ' ' + STOCK0.join('/'));
  const garde = q("SELECT COUNT(*) FROM t_warehouse WHERE str_STATUT = 'pending'");
  exec(`UPDATE t_warehouse SET str_STATUT = '${PARK}' WHERE str_STATUT = 'pending';`
    + `UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 5, int_NUMBER = 5 WHERE lg_FAMILLE_ID = '${P}' AND lg_EMPLACEMENT_ID = '1';`);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
    const p = await ctx.newPage();
    ctx.on('page', (pop) => { if (pop !== p) { pop.close().catch(() => {}); } });
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    const m = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await m.count()) { await m.click().catch(() => {}); }

    const grille = () => p.evaluate(() => Ext.getCmp('gridpanelArticlePerimes').getStore().getRange().map((r) => r.get('lot') + ':' + r.get('quantity')).sort().join(' '));
    const charge = () => p.waitForFunction(() => Ext.getCmp('gridpanelArticlePerimes') && Ext.getCmp('gridpanelArticlePerimes').isVisible(true) && !Ext.getCmp('gridpanelArticlePerimes').getStore().isLoading(), null, { timeout: 30000 });
    /* lit la boite affichee puis clique sur OK, comme la vendeuse */
    const okBoite = async () => {
      await p.waitForFunction(() => Ext.Msg.isVisible(), null, { timeout: 10000 }).catch(() => {});
      const t = await p.evaluate(() => (Ext.Msg.isVisible() ? Ext.Msg.msg.getEl().dom.innerText : ''));
      if (t !== null) {
        const bouton = p.locator('.x-message-box .x-btn').filter({ hasText: /^OK$/ }).filter({ visible: true }).first();
        if (await bouton.count()) { await bouton.click(); } else { await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } }); }
        await p.waitForTimeout(600);
      }
      return t;
    };
    const saisir = async (qte) => {
      await p.locator('#cmb_Article-inputEl').click();
      await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
      await p.keyboard.type(NOM.slice(0, 6), { delay: 60 });
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: NOM.trim() }).first().click({ timeout: 20000 });
      await p.locator('#str_CODE_LOT-inputEl').fill(LOT);
      await p.locator('#perimeQTY-inputEl').fill(String(qte));
      const j = new Date(Date.now() - 10 * 86400000);
      await p.locator('#str_DATEPERMTION-inputEl').fill(String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear());
      const rep = p.waitForResponse((r) => r.url().includes('gestionperime/add'), { timeout: 30000 });
      await p.locator('#str_DATEPERMTION-inputEl').press('Enter');
      const r = await (await rep).json().catch(() => ({}));
      await p.waitForTimeout(500);
      return r;
    };

    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('addPerimer', 'Saisie des périmés', ''));
    await charge();
    await p.waitForTimeout(800);

    /* 1. stock de l'officine introuvable (ligne desactivee) */
    stockActif(false);
    const r1 = await saisir(1);
    const boite1 = await okBoite();
    stockActif(true);
    ok('Stock introuvable : refus avec un message', r1.success === false && !!(r1.message || '').trim(), JSON.stringify(r1));
    ok('Stock introuvable : la boîte montre le message', /stock|enregistr/i.test(boite1 || ''), boite1);
    ok('Stock introuvable : aucune erreur JavaScript au clic sur OK', err.length === 0, err.join(' | '));
    ok('Stock introuvable : aucune ligne créée', lignes() === '', lignes());

    /* 2. stock remis : saisie acceptee */
    err.length = 0;
    await charge();
    const r2 = await saisir(2);
    if (await p.evaluate(() => Ext.Msg.isVisible())) { await okBoite(); }
    await charge();
    const g2 = await grille();
    ok('Stock trouvé : 2 boîtes acceptées', r2.success === true, JSON.stringify(r2));
    ok('Stock trouvé : la ligne est dans la grille et en base (2, en attente)', g2.indexOf(LOT + ':2') >= 0 && lignes() === LOT + ':2:pending', g2 + ' ; ' + lignes());

    /* 3. plus que le stock : refus habituel */
    const r3 = await saisir(4);
    const boite3 = await okBoite();
    ok('2 + 4 boîtes pour 5 en stock : refus avec son message habituel', r3.success === false && /sup.rieure/i.test(boite3 || ''), JSON.stringify(r3).slice(0, 160) + ' ; ' + boite3);
    ok('Refus : la ligne reste à 2', lignes() === LOT + ':2:pending', lignes());
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    retirer();
    ok('Données remises : stock, saisies en attente, aucune ligne d\'essai',
      q(`SELECT CONCAT_WS('|', int_NUMBER_AVAILABLE, int_NUMBER, str_STATUT) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P}' AND lg_EMPLACEMENT_ID = '1'`) === STOCK0.join('|')
      && q("SELECT COUNT(*) FROM t_warehouse WHERE str_STATUT = 'pending'") === garde && lignes() === '');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
