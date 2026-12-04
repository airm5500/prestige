/* PLAN DU 03/12, POINTS 9b ET 9d : CREATION RAPIDE D'UN PRODUIT PENDANT LA SAISIE D'UNE COMMANDE.
 *
 * Parcours reel : ecran de saisie d'une commande, bouton « Créer un produit » (fenetre de creation rapide).
 *   9d. la TVA se choisit dans une liste : la frappe au clavier n'y ecrit rien, un clic ouvre la liste, un clic choisit ;
 *   9b. creation reussie : plus de « Opération effectuée avec succès » (aucune boite de message), le produit est mis
 *       dans la saisie et le curseur va dans la quantite ;
 *       creation refusee (libelle de plus de 60 caracteres) : l'erreur est affichee, la fenetre reste, rien n'est cree.
 * Rapprochement : produit cree en base (CIP, nom, PAF, prix, TVA choisie dans la liste) = produit mis dans la saisie.
 * Bilan : un seul article cree (marque ZZE2E), aucune commande creee. Tout est retire a la fin.
 * Ergonomie : fenetre et boutons visibles, liste des TVA entiere, a 1280 x 600, 1366 x 768 et 1920 x 1080.
 * Lancement seul : node src/test/e2e/commande/test-creation-rapide-0312.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const N = String(process.pid).slice(-4) + String(Date.now()).slice(-3);
const NOM = 'ZZE2E LC RAPIDE ' + N;
const NOM_LONG = 'ZZE2E LC TROP LONG ' + N + ' ' + 'X'.repeat(60);
let CIP = null;
for (let i = 0; i < 50 && !CIP; i++) {
  const c = '6' + String(100000 + Math.floor(Math.random() * 800000));
  if (q(`SELECT COUNT(*) FROM t_famille WHERE TRIM(LEADING '0' FROM int_CIP) LIKE '%${c.slice(1)}%'`) === '0') { CIP = c; }
}
const CIP_LONG = String(Number(CIP) + 1);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const TVA18 = q("SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 18 AND (str_STATUT = 'enable' OR str_STATUT IS NULL) LIMIT 1");
process.on('unhandledRejection', (e) => { console.log('attente abandonnée : ' + String(e && e.message).split('\n')[0]); });

function nettoyer() {
  const ids = q("SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E LC%" + N + "%'").split(',').filter(Boolean);
  if (!ids.length) { return; }
  const liste = ids.map((x) => "'" + x + "'").join(',');
  const base = q('SELECT DATABASE()');
  const tables = q("SELECT GROUP_CONCAT(TABLE_NAME) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '" + base + "' AND COLUMN_NAME = 'lg_FAMILLE_ID' AND TABLE_NAME <> 't_famille'"
    + " AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '" + base + "' AND TABLE_TYPE = 'BASE TABLE')").split(',');
  let sql = 'SET FOREIGN_KEY_CHECKS = 0;';
  tables.forEach((t) => { sql += ' DELETE FROM `' + t + '` WHERE lg_FAMILLE_ID IN (' + liste + ');'; });
  sql += " DELETE FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND (str_TYPE_LOG IN (" + liste + ",'" + CIP + "') OR str_DESCRIPTION LIKE '%ZZE2E LC%" + N + "%');";
  sql += ' DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (' + liste + '); SET FOREIGN_KEY_CHECKS = 1;';
  exec(sql);
}

(async () => {
  ok('Précondition : CIP libre, TVA 18 en base', !!CIP && !!TVA18, CIP + ' ' + TVA18);
  const sess = await A.connecter();
  const { p } = sess;
  const erreurs = sess.erreurs || [];
  /* toute boite de message affichee pendant le test est relevee (meme breve) */
  const boites = [];
  await p.exposeFunction('e2eBoite', (t) => boites.push(t));
  const surveiller = () => p.evaluate(() => { if (window.e2eSurveille) { return; } window.e2eSurveille = true;
    const show = Ext.MessageBox.show; Ext.MessageBox.show = function (cfg) { window.e2eBoite(String((cfg && (cfg.msg || cfg.title)) || '')); return show.apply(this, arguments); }; });
  let envois = 0;
  p.on('request', (r) => { if (/fichearticle\/enregistrer/.test(r.url())) { envois++; } });
  const commandesAvant = q("SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '" + DEBUT + "'");
  const fen = () => p.evaluate(() => { const w = window.winModifArticle2Ouverte; return !!(w && !w.isDestroyed && w.isVisible()); });
  const taper = async (id, texte) => {
    await p.click('#' + id + '-inputEl'); await p.waitForTimeout(300);
    await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
    await p.keyboard.type(texte, { delay: 10 });
  };
  const choisirPremier = async (c) => {
    if (await p.evaluate((i) => !Ext.getCmp(i).getValue(), c)) {
      await p.locator('#' + c + ' .x-form-trigger').first().click();
      await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 });
      await p.waitForTimeout(300);
    }
  };
  const ouvrir = async () => {
    await p.click('#btn_add_article');
    await p.waitForFunction(() => window.winModifArticle2Ouverte && winModifArticle2Ouverte.isVisible() && Ext.getCmp('int_CIP'), null, { timeout: 20000 });
    await p.waitForTimeout(2000);
  };
  try {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('ordermanagerlist', 'Ajouter les articles a une commande', '0', 'is_Process'));
    await p.waitForFunction(() => Ext.getCmp('btn_add_article') && Ext.getCmp('btn_add_article').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    /* grossiste de la commande (la creation rapide le reprend) */
    if (await p.evaluate(() => !Ext.getCmp('lgGROSSISTEID').getValue())) { await choisirPremier('lgGROSSISTEID'); }
    await surveiller();

    /* ---------- ergonomie a trois tailles ---------- */
    for (const [l, h] of [[1920, 1080], [1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(600);
      await ouvrir();
      await p.locator('#lg_CODE_TVA_ID .x-form-trigger').first().click();
      await p.waitForTimeout(1200);
      const e = await p.evaluate(() => { const w = winModifArticle2Ouverte, r = w.getEl().dom.getBoundingClientRect();
        const items = Array.from(document.querySelectorAll('.x-boundlist-item')).filter((x) => x.offsetParent);
        const boutons = w.query('button').filter((b) => b.isVisible() && /Enregistrer|Annuler|Créer/.test(b.getText())).map((b) => { const x = b.getEl().dom.getBoundingClientRect();
          const s = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return { t: b.getText(), ok: x.bottom <= window.innerHeight && x.top >= 0 && !!s && (b.getEl().dom.contains(s) || s.classList.contains('x-boundlist-item') || !!s.closest('.x-boundlist')) }; });
        return { entiere: r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, boutons, items: items.length,
          liste: items.every((x) => { const b = x.getBoundingClientRect(); return b.bottom <= window.innerHeight && b.top >= 0; }) }; });
      ok(`${l}×${h} : fenêtre entière, boutons visibles, liste des TVA ouverte et entière dans l'écran`, e.entiere && e.boutons.length >= 2 && e.boutons.every((x) => x.ok) && e.items >= 2 && e.liste, JSON.stringify(e));
      /* la liste se referme par un second clic sur la fleche (Echap fermerait aussi la fenetre) */
      await p.locator('#lg_CODE_TVA_ID .x-form-trigger').first().click();
      await p.waitForTimeout(300);
      if (l !== 1280) {
        await p.evaluate(() => winModifArticle2Ouverte.close());
        await p.waitForTimeout(400);
      }
    }

    /* ---------- 9d : la TVA ne se tape pas, elle se choisit ---------- */
    await p.click('#lg_CODE_TVA_ID-inputEl');
    await p.waitForTimeout(600);
    await p.keyboard.type('18', { delay: 20 });
    await p.waitForTimeout(400);
    const frappe = await p.evaluate(() => ({ brut: Ext.getCmp('lg_CODE_TVA_ID').getRawValue(), valeur: Ext.getCmp('lg_CODE_TVA_ID').getValue(), editable: Ext.getCmp('lg_CODE_TVA_ID').editable,
      lecture: Ext.getCmp('lg_CODE_TVA_ID').inputEl.dom.readOnly }));
    ok('9d. TVA : la frappe au clavier n\'écrit rien (champ en lecture seule)', frappe.brut === '' && !frappe.valeur && frappe.editable === false && frappe.lecture === true, JSON.stringify(frappe));
    /* ancien code : la frappe a filtre la liste ; on efface pour que la suite du test se deroule quand meme */
    if (frappe.brut) { await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.waitForTimeout(600); }
    if (!(await p.locator('.x-boundlist-item').filter({ visible: true }).count())) { await p.locator('#lg_CODE_TVA_ID .x-form-trigger').first().click(); await p.waitForTimeout(800); }
    const libelle18 = await p.evaluate((id) => { const s = Ext.getCmp('lg_CODE_TVA_ID').getStore(); const r = s.findRecord('lg_CODE_TVA_ID', id); return r ? r.get('str_NAME') : null; }, TVA18);
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: libelle18 || '18' }).first().click({ timeout: 15000 });
    await p.waitForTimeout(300);
    const choisie = await p.evaluate(() => Ext.getCmp('lg_CODE_TVA_ID').getValue());
    ok('9d. TVA : un clic dans le champ ouvre la liste, un clic choisit la TVA 18', choisie === TVA18, choisie + ' / ' + TVA18 + ' (' + libelle18 + ')');

    /* ---------- 9b : erreur toujours signalee ---------- */
    await taper('int_CIP', CIP_LONG);
    await taper('str_DESCRIPTION', NOM_LONG);
    await taper('int_PAF', '1000');
    await taper('int_PRICE', '1500');
    for (const c of ['lg_ZONE_GEO_ID', 'lg_FAMILLEARTICLE_ID', 'lg_GROSSISTE_QUICK_ID']) { await choisirPremier(c); }
    await p.waitForTimeout(1500);
    const bouton = async () => p.evaluate(() => { const w = winModifArticle2Ouverte, b = w.down('#btnEnregistrerFiche') || w.query('button').filter((x) => x.text === 'Enregistrer' || x.text === 'Créer quand même ?')[0]; return b.btnEl.dom.id; });
    const n0 = envois, b0 = boites.length;
    for (let i = 0; i < 2 && envois === n0; i++) { await p.click('#' + await bouton()); await p.waitForTimeout(1500); } // « Créer quand même ? » eventuel
    const err = await p.evaluate(() => ({ msg: Ext.Msg.isVisible() ? Ext.Msg.msg.getEl().dom.innerText : '', fen: !!(window.winModifArticle2Ouverte && winModifArticle2Ouverte.isVisible()) }));
    ok('9b. Création refusée (libellé trop long) : l\'erreur est affichée, la fenêtre reste, rien n\'est créé', envois === n0 + 1 && /libell/i.test(err.msg) && err.fen
      && q(`SELECT COUNT(*) FROM t_famille WHERE int_CIP = '${CIP_LONG}'`) === '0', JSON.stringify(err) + ' ' + boites.slice(b0).join(' | '));
    await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.down('button[itemId=ok]').btnEl.dom.click(); } });
    await p.waitForTimeout(400);

    /* ---------- 9b : creation reussie, sans message ---------- */
    await taper('int_CIP', CIP);
    await taper('str_DESCRIPTION', NOM);
    await p.waitForTimeout(1500);
    const n1 = envois, b1 = boites.length;
    const rep = p.waitForResponse((r) => /fichearticle\/enregistrer/.test(r.url()), { timeout: 20000 });
    for (let i = 0; i < 2 && envois === n1; i++) { await p.click('#' + await bouton()); await p.waitForTimeout(1200); }
    const r = await (await rep).json();
    await p.waitForTimeout(2500);
    const apres = await p.evaluate(() => ({ msg: Ext.Msg.isVisible() ? Ext.Msg.msg.getEl().dom.innerText : '', fen: !!(window.winModifArticle2Ouverte && !winModifArticle2Ouverte.isDestroyed && winModifArticle2Ouverte.isVisible()),
      actif: document.activeElement && document.activeElement.id, nom: Ext.getCmp('str_NAME').getRawValue(), famille: Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue() }));
    ok('9b. Création réussie : aucune boîte « Opération effectuée avec succès », aucune boîte de message', !apres.msg && boites.length === b1, JSON.stringify(apres) + ' ' + boites.slice(b1).join(' | '));
    ok('9b. Création réussie : fenêtre fermée, curseur dans la quantité', !apres.fen && apres.actif === 'int_QUANTITE-inputEl', JSON.stringify(apres));
    const base = q(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, int_CIP, str_DESCRIPTION, int_PAF, int_PRICE, lg_CODE_TVA_ID) FROM t_famille WHERE int_CIP = '${CIP}'`).split('|');
    ok('Rapprochement : produit en base (CIP, nom, PAF 1000, prix 1500, TVA 18 choisie) = produit mis dans la saisie', base[1] === CIP && base[2] === NOM && base[3] === '1000' && base[4] === '1500'
      && base[5] === TVA18 && apres.famille === base[0] && apres.nom === NOM && r.ref === base[0], base.join('|') + ' / ' + JSON.stringify(apres));
    ok('Bilan : un seul article créé par le test, aucune commande créée', q("SELECT COUNT(*) FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E LC%" + N + "%'") === '1'
      && q("SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '" + DEBUT + "'") === commandesAvant);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/creation-rapide-0312-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    nettoyer();
    ok('Jeu d\'essai retiré', q("SELECT COUNT(*) FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E LC%" + N + "%'") === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
