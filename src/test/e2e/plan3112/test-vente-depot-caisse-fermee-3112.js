/* PLAN DU 31/12, POINT 2 : VENTE DEPOT, CAISSE FERMEE.
 * Signalement : a la validation, « voulez-vous ouvrir la caisse ? » revenait a chaque clic, meme caisse ouverte ; il
 * fallait quitter la vente et revenir. Par les vues (SERVICE CLIENT > Vente dépôt > Nouvelle vente) :
 *  1. « Non » : la vente reste a l'ecran, en cours, aucune caisse ouverte ;
 *  2. fenetre d'ouverture refermee sans ouvrir : retour a la vente, la question n'est pas reposee toute seule ;
 *  3. caisse ouverte dans la fenetre : la validation reprend seule, la vente est terminee, une question par clic ;
 *  4. bilan : une caisse, une vente close au bon montant, un mouvement de stock, stock de l'officine - 1.
 * Tout ce que le test cree est retire. */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, choisir, texteMessage, attendreMessage, repondre } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const DEPOT = 'ZZE2E-DEP-3112';
const [PRODUIT, CIP] = q("SELECT f.lg_FAMILLE_ID, f.int_CIP FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
  + " AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' WHERE f.str_STATUT = 'enable' AND f.int_PRICE > 0 AND s.int_NUMBER_AVAILABLE > 5 AND LENGTH(f.int_CIP) = 7 LIMIT 1").split('\t');
const stock = () => q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + PRODUIT + "' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable'");
const lignesStock = () => q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, '=', int_NUMBER_AVAILABLE, '/', int_NUMBER) ORDER BY 1) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + PRODUIT + "'");
const caisses = () => Number(q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "' AND str_STATUT = 'is_Using'"));
const ventes = [];
let DEBUT = null, STOCKS = null;

function nettoyer() {
  for (const v of ventes) {
    const det = "(SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "')";
    const regl = q("SELECT IFNULL(lg_REGLEMENT_ID, '-') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
    q("DELETE FROM hmvtproduit WHERE lg_PREENREGISTREMENT_DETAIL_ID IN " + det + "; DELETE FROM mvttransaction WHERE vente_id = '" + v + "';"
      + " DELETE FROM vente_reglement WHERE vente_id = '" + v + "'; DELETE FROM t_recettes WHERE str_REF_FACTURE = '" + v + "';"
      + " DELETE FROM t_cash_transaction WHERE lg_REGLEMENT_ID = '" + regl + "'; DELETE FROM t_preenregistrement_compte_client WHERE lg_PREENREGISTREMENT_ID = '" + v + "';"
      + " DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "'; DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "';"
      + " DELETE FROM t_reglement WHERE lg_REGLEMENT_ID = '" + regl + "'");
  }
  q("DELETE FROM hmvtproduit WHERE lg_EMPLACEMENT_ID = '" + DEPOT + "'; DELETE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '" + DEPOT + "';"
    + " DELETE FROM reference WHERE emplacement_id = '" + DEPOT + "'; DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '" + DEPOT + "'");
  if (STOCKS) {
    for (const e of STOCKS.split(',')) { const [id, v] = e.split('='); const [a, n] = v.split('/');
      q("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + a + ", int_NUMBER = " + n + " WHERE lg_FAMILLE_STOCK_ID = '" + id + "'"); }
  }
  if (DEBUT) {
    const de = " AND dt_CREATED >= '" + DEBUT + "'";
    const r = q("SELECT IFNULL(GROUP_CONCAT(CONCAT('''', ld_CAISSE_ID, '''')), '''-''') FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "'" + de);
    const m = "(SELECT lg_MVT_CAISSE_ID FROM t_mvt_caisse WHERE lg_USER_ID = '" + U + "'" + de + ')';
    q('DELETE FROM ligne_resume_caisse WHERE resume_caisse_id IN (' + r + '); DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID IN (' + r + ');'
      + ' DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN ' + m + '; DELETE FROM mvttransaction WHERE pkey IN ' + m + ';'
      + " DELETE FROM t_mvt_caisse WHERE lg_USER_ID = '" + U + "'" + de + "; DELETE FROM t_coffre_caisse WHERE lg_USER_ID = '" + U + "'" + de + ';'
      + " DELETE FROM t_caisse WHERE lg_USER_ID = '" + U + "'" + de + "; DELETE FROM t_event_log WHERE lg_USER_ID = '" + U + "'" + de);
  }
}

(async () => {
  nettoyer();
  if (caisses() !== 0) { ok('Précondition : aucune caisse ouverte pour le compte d\'essai', false, caisses()); process.exit(1); }
  STOCKS = lignesStock(); DEBUT = q('SELECT NOW()');
  q("INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME, str_PHONE, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION)"
    + " SELECT '" + DEPOT + "', lg_COMPTE_CLIENT_ID, 'ZZE2E DEPOT 3112', 'ZZE2E DEPOT 3112', 'E2E', 'E2E', 'E2E', '0700000000', NOW(), NOW(), 'enable', '2', 0"
    + " FROM t_compte_client WHERE lg_CLIENT_ID IS NOT NULL AND str_STATUT = 'enable' ORDER BY lg_COMPTE_CLIENT_ID LIMIT 1");
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const erreurs = []; p.on('pageerror', (x) => erreurs.push(x.message));
  /* rien ne part a l'imprimante du poste */
  await p.route(/\/vente\/ticket\/|ticket-mvt|\/ticket\//, (r) => (r.request().method() === 'GET' && /image|apercu/.test(r.request().url()) ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' })));
  const etat = (v) => q("SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
  const terminer = () => cliquer(p, 'addventedepotbis [xtype=toolbar] #btnCloture');
  const fenetre = () => p.evaluate(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && w.down('ouverturecaissemanger')));
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Vente dépôt');
    await p.waitForFunction(() => Ext.ComponentQuery.query('ventedepot #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForLoadState('networkidle').catch(() => {});
    await cliquer(p, 'ventedepot #addBtn');
    const produit = 'addventedepotbis #contenu [xtype=fieldcontainer] #produit';
    await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), produit, { timeout: 60000 });
    await p.waitForLoadState('networkidle').catch(() => {});
    await choisir(p, 'addventedepotbis #typeVente', 'ZZE2E DEPOT 3112').catch(() => choisir(p, 'addventedepotbis #typeVente', 0));
    await p.waitForTimeout(1000);
    await cliquer(p, produit);
    await p.keyboard.type(CIP, { delay: 40 });
    await p.locator('.x-boundlist-item').filter({ visible: true }).first().waitFor({ timeout: 15000 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(800);
    await cliquer(p, 'addventedepotbis #contenu [xtype=fieldcontainer] #qtyField');
    await p.keyboard.press('Control+A'); await p.keyboard.type('1'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => { const c = testextjs.app.getController('DepotCtr').getCurrent(); return c && c.lgPREENREGISTREMENTID && parseInt(c.intPRICE, 10) > 0; }, null, { timeout: 20000 });
    const { id: vente, net } = await p.evaluate(() => { const c = testextjs.app.getController('DepotCtr').getCurrent(); return { id: c.lgPREENREGISTREMENTID, net: parseInt(c.intPRICE, 10) }; });
    ventes.push(vente);
    await p.waitForTimeout(1500);
    if (await p.evaluate(() => Ext.ComponentQuery.query('addventedepotbis #montantRecu').some((x) => x.isVisible(true)))) {
      await cliquer(p, 'addventedepotbis #montantRecu'); await p.waitForTimeout(600);
      await p.keyboard.press('Control+A'); await p.keyboard.type(String(net), { delay: 20 });
    }
    const avant = Number(stock());

    await terminer();
    ok('1. Caisse fermée : la question est posée', !!(await attendreMessage(p, 'Votre caisse est fermée', 15000)));
    await repondre(p, 'no'); await p.waitForTimeout(1500);
    ok('1. « Non » : vente toujours en cours, aucune caisse ouverte, pas d\'autre question', /is_Process|pending/i.test(etat(vente)) && caisses() === 0 && !(await texteMessage(p)), etat(vente) + ' | ' + await texteMessage(p));

    await terminer(); await attendreMessage(p, 'Votre caisse est fermée', 15000); await repondre(p, 'yes');
    await p.waitForFunction(() => Ext.getCmp('btnValidate') && Ext.getCmp('btnValidate').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.locator('.x-window .x-tool-close').filter({ visible: true }).first().click();
    await p.waitForTimeout(2500);
    ok('2. Fenêtre refermée sans ouvrir : retour à la vente, question non reposée seule', !(await fenetre()) && !(await texteMessage(p)) && caisses() === 0 && !/is_Closed/.test(etat(vente)), await texteMessage(p));

    await terminer(); await attendreMessage(p, 'Votre caisse est fermée', 15000); await repondre(p, 'yes');
    await p.waitForFunction(() => Ext.getCmp('btnValidate') && Ext.getCmp('btnValidate').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.click('#coffreCaisseAmount-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type('0');
    await cliquer(p, '#btnValidate');
    await attendreMessage(p, 'impression du ticket', 20000); await repondre(p, 'no');
    for (let i = 0; i < 20 && caisses() === 0; i++) { await p.waitForTimeout(300); }
    ok('3. Caisse ouverte depuis la vente, fenêtre refermée', caisses() === 1 && !(await fenetre()), caisses());
    for (let i = 0; i < 40 && !/is_Closed/.test(etat(vente)); i++) { await p.waitForTimeout(400); }
    const m = await texteMessage(p);
    ok('3. La validation reprend seule : vente terminée, question non reposée', /is_Closed/.test(etat(vente)) && !/caisse est fermée/.test(m), etat(vente) + ' | ' + m);
    if (!/is_Closed/.test(etat(vente))) {
      await terminer(); await p.waitForTimeout(2500);
      console.log('INFO  clic de plus sur « Terminer » : ' + (await texteMessage(p)));
    }
    const mv = q("SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(h.qteMvt), 0)) FROM hmvtproduit h JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID WHERE d.lg_PREENREGISTREMENT_ID = '" + vente + "' AND h.lg_EMPLACEMENT_ID = '1'");
    ok('4. Bilan : une caisse, montant de la vente = écran, un mouvement de 1, stock de l\'officine - 1', caisses() === 1 && Number(q("SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + vente + "'")) === net
      && mv === '1|1' && Number(stock()) === avant - 1, [caisses(), net, mv, avant, stock()].join(' '));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) { ok('Parcours sans exception', false, x.stack); } finally {
    await b.close(); nettoyer();
    ok('Retrait complet : vente, caisse, dépôt, stock', caisses() === 0 && lignesStock() === STOCKS && ventes.every((v) => etat(v) === '') && q("SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '" + DEPOT + "'") === '0');
  }
  const ko = res.filter((x) => !x.c).length; console.log((res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0);
})();
