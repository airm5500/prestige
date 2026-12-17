/* PLAN DU 17/12, POINT 3 : SEUIL ET QUANTITE DE REAPPRO A 1 PAR DEFAUT A LA CREATION D'UN ARTICLE.
 *
 * Parcours reel (clics et frappes), tout ce qui est cree est retire a la fin (articles marques ZZE2E R17 <n>) :
 *  1. Fiche article > « Créer un Article » : les champs Seuil.Reappro et Qte.Reappro affichent 1, visibles et non
 *     recouverts a 1280 x 600, 1366 x 768 et 1920 x 1080 ;
 *  2. article A cree sans toucher ces champs : en base seuil de reappro = 1, qte de reappro = 1, seuil min = 1 ;
 *  3. article B cree avec seuil 5 et qte 0 tapes : en base 5 / 0 / 5 (la valeur tapee prime, zero compris) ;
 *  4. creation rapide depuis la saisie d'une commande (« Créer un produit ») : article D, en base 1 / 1 / 1 ;
 *  5. modification : la fiche A (seuil 7, qte 4 en base) ouverte par « Modifier » montre 7 et 4 et, enregistree,
 *     les garde (le defaut ne vaut qu'a la creation).
 * Rapprochement : valeurs affichees dans la fiche = valeurs en base, pour A, B et D.
 * Bilan : exactement trois articles crees (A, B, D), aucune commande creee.
 * Lancement seul : node src/test/e2e/plan1712/test-reappro-defaut-1712.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const N = String(process.pid).slice(-4) + String(Date.now()).slice(-3);
const MARQUE = 'ZZE2E R17 ' + N;
const cipLibre = (premier) => {
  for (let i = 0; i < 50; i++) {
    const c = premier + String(100000 + Math.floor(Math.random() * 800000));
    if (q(`SELECT COUNT(*) FROM t_famille WHERE TRIM(LEADING '0' FROM int_CIP) LIKE '%${c.slice(1)}%'`) === '0') { return c; }
  }
  return null;
};
const CIP_A = cipLibre('6'), CIP_B = cipLibre('6'), CIP_D = cipLibre('6');
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
process.on('unhandledRejection', (e) => { console.log('attente abandonnée : ' + String(e && e.message).split('\n')[0]); });

const valeurs = (cip) => q(`SELECT CONCAT_WS('|', IFNULL(int_STOCK_REAPROVISONEMENT, 'null'), IFNULL(int_QTE_REAPPROVISIONNEMENT, 'null'), IFNULL(int_SEUIL_MIN, 'null'))
  FROM t_famille WHERE int_CIP LIKE '${cip}%' AND str_DESCRIPTION LIKE '${MARQUE}%'`);
const idDe = (cip) => q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_CIP LIKE '${cip}%' AND str_DESCRIPTION LIKE '${MARQUE}%'`);

function nettoyer() {
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE str_DESCRIPTION LIKE '${MARQUE}%'`).split(',').filter(Boolean);
  if (!ids.length) { return; }
  const liste = ids.map((x) => "'" + x + "'").join(',');
  const base = q('SELECT DATABASE()');
  const tables = q("SELECT GROUP_CONCAT(TABLE_NAME) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '" + base + "' AND COLUMN_NAME = 'lg_FAMILLE_ID' AND TABLE_NAME <> 't_famille'"
    + " AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '" + base + "' AND TABLE_TYPE = 'BASE TABLE')").split(',');
  let sql = 'SET FOREIGN_KEY_CHECKS = 0;';
  tables.forEach((t) => { sql += ' DELETE FROM `' + t + '` WHERE lg_FAMILLE_ID IN (' + liste + ');'; });
  sql += " DELETE FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND (str_TYPE_LOG IN (" + liste + ",'" + CIP_A + "','" + CIP_B + "','" + CIP_D + "') OR str_DESCRIPTION LIKE '%" + MARQUE + "%');";
  sql += ' DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (' + liste + '); SET FOREIGN_KEY_CHECKS = 1;';
  exec(sql);
}

(async () => {
  ok('Préparation : trois CIP libres', !!(CIP_A && CIP_B && CIP_D), [CIP_A, CIP_B, CIP_D].join(' '));
  const sess = await A.connecter();
  const { p } = sess;
  const erreurs = sess.erreurs || [];
  const commandesAvant = q("SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '" + DEBUT + "'");
  const W = 'window.winModifArticleOuverte';
  const fenetre = () => p.evaluate(() => { const w = window.winModifArticleOuverte; return !!(w && !w.isDestroyed && w.isVisible()); });
  const taper = async (itemId, texte) => {
    const id = await p.evaluate((i) => window.winModifArticleOuverte.down('#' + i).inputEl.dom.id, itemId);
    await p.click('#' + id);
    await p.waitForTimeout(300);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    if (texte) { await p.keyboard.type(texte, { delay: 15 }); }
  };
  const lire = (itemId) => p.evaluate((i) => { const c = window.winModifArticleOuverte.down('#' + i); return c ? c.getValue() : 'absent'; }, itemId);
  const choisirPremier = async (itemId) => {
    if (!(await p.evaluate((i) => !window.winModifArticleOuverte.down('#' + i).getValue(), itemId))) { return; }
    const id = await p.evaluate((i) => window.winModifArticleOuverte.down('#' + i).id, itemId);
    await p.locator('#' + id + ' .x-form-trigger').first().click();
    await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 });
    await p.waitForTimeout(300);
  };
  const ouvrirCreation = async () => {
    await p.locator('.x-btn').filter({ visible: true, hasText: 'Créer un Article' }).first().click();
    await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.isVisible() && w.down('#int_CIP'); }, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
  };
  /* clic sur « Enregistrer » (ou « Créer quand même ? »), jusqu'a la fermeture de la fenetre */
  const enregistrer = async () => {
    const rep = p.waitForResponse((r) => /fichearticle\/enregistrer/.test(r.url()), { timeout: 30000 }).catch(() => null);
    for (let i = 0; i < 2; i++) {
      const id = await p.evaluate(() => { const w = window.winModifArticleOuverte; if (!w || w.isDestroyed) { return null; }
        const b = w.down('#btnEnregistrerFiche') || w.query('button').filter((x) => x.text === 'Enregistrer' || x.text === 'Créer quand même ?')[0]; return b.btnEl.dom.id; });
      if (!id) { break; }
      await p.click('#' + id);
      await p.waitForTimeout(1500);
      if (!(await fenetre())) { break; }
    }
    await rep;
    await p.waitForFunction(() => !window.winModifArticleOuverte || window.winModifArticleOuverte.isDestroyed || !window.winModifArticleOuverte.isVisible(), null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1000);
  };
  const remplir = async (cip, nom) => {
    await taper('int_CIP', cip);
    await taper('str_DESCRIPTION', nom);
    await taper('int_PAF', '1000');
    await taper('int_PRICE', '1500');
    for (const c of ['lg_FAMILLEARTICLE_ID', 'lg_GROSSISTE_ID', 'lg_ZONE_GEO_ID', 'lg_CODE_TVA_ID']) { await choisirPremier(c); }
  };
  /* champ visible, entier dans l'ecran, non recouvert (c'est lui qui recoit le clic) */
  const champVisible = (itemId) => p.evaluate((i) => {
    const c = window.winModifArticleOuverte.down('#' + i);
    if (!c || !c.isVisible(true)) { return false; }
    c.inputEl.dom.scrollIntoView({ block: 'center' });
    const r = c.inputEl.dom.getBoundingClientRect();
    const s = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && s === c.inputEl.dom;
  }, itemId);
  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await C.ouvrirEcran(p, 'famillemanager');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });

    /* 1. valeurs affichees a l'ouverture, a trois tailles */
    for (const [l, h] of [[1920, 1080], [1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(600);
      await ouvrirCreation();
      const v = [await lire('int_STOCK_REAPROVISONEMENT'), await lire('int_QTE_REAPPROVISIONNEMENT')];
      const vis = [await champVisible('int_STOCK_REAPROVISONEMENT'), await champVisible('int_QTE_REAPPROVISIONNEMENT')];
      ok(`${l}×${h} : création, Seuil.Reappro et Qte.Reappro affichent 1, champs visibles et non recouverts`, v[0] === 1 && v[1] === 1 && vis.every(Boolean), JSON.stringify({ v, vis }));
      if (l !== 1280) { await p.evaluate(() => window.winModifArticleOuverte.close()); await p.waitForTimeout(500); }
    }

    /* 2. article A, valeurs par defaut */
    await remplir(CIP_A, MARQUE + ' A');
    await enregistrer();
    ok('Création A (champs non touchés) : seuil réappro 1, qté réappro 1, seuil min 1 en base', valeurs(CIP_A) === '1|1|1', valeurs(CIP_A));

    /* 3. article B, valeurs tapees (5 et 0) */
    await ouvrirCreation();
    await remplir(CIP_B, MARQUE + ' B');
    await taper('int_STOCK_REAPROVISONEMENT', '5');
    await taper('int_QTE_REAPPROVISIONNEMENT', '0');
    await enregistrer();
    ok('Création B (5 et 0 tapés) : la valeur tapée prime, zéro compris : 5 / 0 / 5 en base', valeurs(CIP_B) === '5|0|5', valeurs(CIP_B));

    /* 5. modification de A : valeurs en place gardees */
    const ID_A = idDe(CIP_A);
    exec(`UPDATE t_famille SET int_STOCK_REAPROVISONEMENT = 7, int_SEUIL_MIN = 7, int_QTE_REAPPROVISIONNEMENT = 4 WHERE lg_FAMILLE_ID = '${ID_A}'`);
    await p.evaluate((cip) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; g.fmField('rechecher').setValue(cip); g.onRechClick(); }, CIP_A);
    await p.waitForFunction((P) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; return !g.getStore().isLoading() && g.getStore().findExact('lg_FAMILLE_ID', P) >= 0; }, ID_A, { timeout: 30000 });
    await p.evaluate((P) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; g.onEditClick(g, g.getStore().findExact('lg_FAMILLE_ID', P)); }, ID_A);
    await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.isVisible() && w.down('#int_CIP') && w.down('#int_CIP').getValue(); }, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    const vm = [await lire('int_STOCK_REAPROVISONEMENT'), await lire('int_QTE_REAPPROVISIONNEMENT')];
    ok('Rapprochement : « Modifier » A affiche les valeurs de la base (7 et 4), pas le défaut', String(vm[0]) === '7' && String(vm[1]) === '4', JSON.stringify(vm));
    await enregistrer();
    ok('Modification de A enregistrée : 7 / 4 / 7 gardés en base', valeurs(CIP_A) === '7|4|7', valeurs(CIP_A));

    /* 4. creation rapide depuis une commande */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('ordermanagerlist', 'Ajouter les articles a une commande', '0', 'is_Process'));
    await p.waitForFunction(() => Ext.getCmp('btn_add_article') && Ext.getCmp('btn_add_article').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    if (await p.evaluate(() => !Ext.getCmp('lgGROSSISTEID').getValue())) {
      await p.locator('#lgGROSSISTEID .x-form-trigger').first().click();
      await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 });
    }
    await p.click('#btn_add_article');
    await p.waitForFunction(() => window.winModifArticle2Ouverte && winModifArticle2Ouverte.isVisible() && Ext.getCmp('int_CIP'), null, { timeout: 20000 });
    await p.waitForTimeout(2000);
    const taperR = async (id, texte) => { await p.click('#' + id + '-inputEl'); await p.waitForTimeout(250); await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.keyboard.type(texte, { delay: 10 }); };
    await taperR('int_CIP', CIP_D);
    await taperR('str_DESCRIPTION', MARQUE + ' D');
    await taperR('int_PAF', '1000');
    await taperR('int_PRICE', '1500');
    for (const c of ['lg_ZONE_GEO_ID', 'lg_FAMILLEARTICLE_ID', 'lg_GROSSISTE_QUICK_ID', 'lg_CODE_TVA_ID']) {
      if (await p.evaluate((i) => !Ext.getCmp(i).getValue(), c)) {
        await p.locator('#' + c + ' .x-form-trigger').first().click();
        await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 });
        await p.waitForTimeout(300);
      }
    }
    await p.waitForTimeout(1500);
    const repD = p.waitForResponse((r) => /fichearticle\/enregistrer/.test(r.url()), { timeout: 20000 }).catch(() => null);
    for (let i = 0; i < 2; i++) {
      const id = await p.evaluate(() => { const w = window.winModifArticle2Ouverte; if (!w || w.isDestroyed || !w.isVisible()) { return null; }
        const b = w.down('#btnEnregistrerFiche') || w.query('button').filter((x) => x.text === 'Enregistrer' || x.text === 'Créer quand même ?')[0]; return b.btnEl.dom.id; });
      if (!id) { break; }
      await p.click('#' + id);
      await p.waitForTimeout(1500);
    }
    await repD;
    await p.waitForTimeout(1500);
    ok('Création rapide D (depuis la commande) : seuil réappro 1, qté réappro 1, seuil min 1 en base', valeurs(CIP_D) === '1|1|1', valeurs(CIP_D));

    ok('Bilan : exactement trois articles créés (A, B, D), aucune commande créée', q(`SELECT COUNT(*) FROM t_famille WHERE str_DESCRIPTION LIKE '${MARQUE}%'`) === '3'
      && q("SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '" + DEBUT + "'") === commandesAvant);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/reappro-defaut-1712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_famille WHERE str_DESCRIPTION LIKE '${MARQUE}%'`) === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
