/* JOURNAUX D'APPAUL (15 AU 27/12) : SUGGESTIONS.
 *  1. un produit desactive (sans stock actif) d'une suggestion etait retire de la liste sans rien dire : la suggestion
 *     annoncait N lignes et l'ecran en montrait moins. Il est montre, stock 0, badge « Désactivé » (1280x600) ;
 *     rapprochement ecran = base, ligne par ligne (quantites et stocks varies) ;
 *  2. la suppression d'une suggestion prise dans un interblocage de MariaDB finissait en erreur 500, suggestion toujours
 *     la : elle est rejouee. L'interblocage est provoque par une seconde connexion a la base. Bilan : suggestion et
 *     lignes supprimees, une seule trace par ligne retiree (pas de doublon du fait de la reprise).
 * Retire tout ce qu'il a cree (marque ZZE2E-SDI). */
const A = require('../audits/commun');
const ENV_E2E = require('../outils/poste');
const nettoyage = require('../support/question-nettoyage-suggestion');
const { spawn } = require('child_process');
const { ok, q, exec } = A;
const M = 'ZZE2E-SDI-', S = M + 'S', LOURDE = M + 'L';
const lignes = (s) => (s ? s.split(/\r?\n/).filter(Boolean) : []);
const retirer = () => exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID LIKE '${M}%'; DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID LIKE '${M}%';`
  + ` DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID LIKE '${M}%'; DELETE FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID LIKE '${M}%'; DELETE FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}%';`);

(async () => {
  let sess;
  retirer();
  try {
    const G = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 1");
    const modeles = lignes(q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
      + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND IFNULL(f.bool_DECONDITIONNE_EXIST, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 5 OFFSET 60"));
    /* [n, stock, quantite, produit desactive, stock actif] ; 5 : produit actif sans fiche de stock active */
    const jeu = [[1, 0, 2, false, true], [2, 7, 5, true, false], [3, 12, 1, false, true], [4, 0, 9, true, false], [5, 3, 4, false, false]];
    exec(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${S}', '${S}', '${G}', 'is_Process', NOW(), NOW()), ('${LOURDE}', '${LOURDE}', '${G}', 'is_Process', NOW(), NOW());`
      + jeu.map(([n, stock, qte, off, actif]) => {
        const st = off ? 'disable' : 'enable', id = M + n;
        return ` CREATE TEMPORARY TABLE tf SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modeles[n - 1]}'; UPDATE tf SET lg_FAMILLE_ID = '${id}', int_CIP = 'ZZSDI${n}', int_EAN13 = NULL, str_NAME = 'ZZE2E SDI PRODUIT ${n}', str_DESCRIPTION = 'ZZE2E SDI PRODUIT ${n}', int_SEUIL_MIN = 50, str_STATUT = '${st}';`
          + ` INSERT INTO t_famille SELECT * FROM tf; DROP TEMPORARY TABLE tf; CREATE TEMPORARY TABLE ts SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modeles[n - 1]}' AND lg_EMPLACEMENT_ID = '1' LIMIT 1;`
          + ` UPDATE ts SET lg_FAMILLE_STOCK_ID = '${id}', lg_FAMILLE_ID = '${id}', int_NUMBER = ${stock}, int_NUMBER_AVAILABLE = ${stock}, str_STATUT = '${actif ? 'enable' : 'disable'}'; INSERT INTO t_famille_stock SELECT * FROM ts; DROP TEMPORARY TABLE ts;`
          + ` INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)`
          + ` VALUES ('${M}D${n}', '${S}', '${G}', '${id}', ${qte}, ${qte * 100}, 150, 100, NOW(), NOW(), 'is_Process', 0);`;
      }).join(''));
    const base = lignes(q(`SELECT CONCAT_WS('|', d.lg_FAMILLE_ID, d.int_NUMBER, IFNULL((SELECT s.int_NUMBER_AVAILABLE FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'), 0), IF(EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'), '-', IF(f.str_STATUT = 'enable', 'Sans stock', 'Désactivé')))`
      + ` FROM t_suggestion_order_details d JOIN t_famille f USING (lg_FAMILLE_ID) WHERE d.lg_SUGGESTION_ORDER_ID = '${S}' ORDER BY 1`));
    ok('Précondition : suggestion de 5 lignes, 2 produits désactivés, 1 actif sans stock, valeurs variées', base.length === 5 && base.filter((x) => /Désactivé$/.test(x)).length === 2 && base.filter((x) => /Sans stock$/.test(x)).length === 1, base.join(' '));

    sess = await A.connecter();
    const { p } = sess;
    await p.setViewportSize({ width: 1280, height: 600 });
    await nettoyage.garder(p);
    const chercher = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}));
      await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
      await p.waitForTimeout(1500);
      await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; if (g.down('#filtreStatut')) { g.down('#filtreStatut').setValue(''); } Ext.getCmp('rechecher').setValue(r); g.onRechClick(); }, S);
      await p.waitForFunction((r) => { const s = Ext.ComponentQuery.query('i_sugg_manager')[0].getStore(); return !s.isLoading() && s.findExact('str_REF', r) >= 0; }, S, { timeout: 30000 });
    };
    await chercher();
    /* consultation seule (oeil), puis modification */
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; g.onViewSuggestionClick(g, g.getStore().findExact('str_REF', r)); }, S);
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('window{isVisible()}').filter((x) => /consultation seule/.test(x.title || ''))[0]; return w && !w.down('grid').getStore().isLoading(); }, null, { timeout: 30000 });
    await p.waitForTimeout(500);
    const vue = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window{isVisible()}').filter((x) => /consultation seule/.test(x.title || ''))[0];
      const t = Array.from(w.down('grid').getView().getEl().dom.querySelectorAll('.x-grid-row')).map((x) => x.innerText.replace(/\s+/g, ' ')); w.close(); return t; });
    ok('1. Consultation : les 5 lignes, « (désactivé) » sur les 2 produits désactivés seulement', vue.length === 5 && vue.filter((x) => /\(désactivé\)/.test(x)).length === 2 && vue.filter((x) => /PRODUIT 5 \(sans stock\)/.test(x)).length === 1 && vue.filter((x) => /PRODUIT [24] \(désactivé\)/.test(x)).length === 2, vue.join(' / '));
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; g.onManageDetailsClick(g, g.getStore().findExact('str_REF', r)); }, S);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await p.locator('.sugg-fenetre-nettoyage').waitFor({ state: 'visible', timeout: 3000 }).catch(() => {});
    await nettoyage.repondre(p);
    const ecran = await p.evaluate(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g.getStore().getRange().map((r) => { const n = g.getView().getNode(r), b = n && n.querySelector('.badge-sans-stock');
      let entier = true; if (b) { const x = b.getBoundingClientRect(), c = b.closest('td').getBoundingClientRect(); entier = x.width > 0 && x.right <= c.right + 1; }
      return { l: [r.get('lg_FAMILLE_ID'), r.get('int_NUMBER'), r.get('int_STOCK'), b ? b.innerText.trim() : '-'].join('|'), entier }; }); });
    ok('1. Rapprochement : écran = base, ligne par ligne (produit, quantité, stock, désactivé)', JSON.stringify(ecran.map((x) => x.l).sort()) === JSON.stringify(base), ecran.map((x) => x.l).sort().join(' '));
    ok('1. 1280×600 : le badge « Désactivé » est entier dans sa cellule', ecran.length > 0 && ecran.every((x) => x.entier));

    /* 2. interblocage : la seconde connexion lit une ligne (verrou partage), puis modifie une autre ligne que la
       suppression a deja lue. Elle a ecrit 4 000 lignes : MariaDB annule la transaction la plus legere, la suppression. */
    await chercher();
    const familles = "(SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID NOT LIKE '" + M + "%' ORDER BY lg_FAMILLE_ID LIMIT 4000)";
    const seconde = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '--unbuffered'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let sortie = ''; seconde.stdout.on('data', (d) => { sortie += d; }); seconde.stderr.on('data', (d) => { sortie += d; });
    const finie = new Promise((r) => seconde.on('close', r));
    /* un declencheur modifie t_famille a chaque ligne : la liste des produits passe par une table temporaire */
    seconde.stdin.end(`CREATE TEMPORARY TABLE zz AS SELECT x.lg_FAMILLE_ID FROM ${familles} x; BEGIN; INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_FAMILLE_ID, int_NUMBER, str_STATUT) SELECT CONCAT('${M}', f.lg_FAMILLE_ID), '${LOURDE}', f.lg_FAMILLE_ID, 1, 'is_Process' FROM zz f;`
      + ` SELECT lg_SUGGESTION_ORDER_DETAILS_ID FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID IN ('${M}D1', '${M}D2', '${M}D3', '${M}D4', '${M}D5') LOCK IN SHARE MODE; SELECT 'PRET'; SELECT SLEEP(5);`
      + ` UPDATE t_suggestion_order_details SET int_NUMBER = int_NUMBER WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '${M}D3'; SELECT 'MODIFIE'; ROLLBACK;`);
    for (let i = 0; i < 300 && !/PRET/.test(sortie); i++) { await p.waitForTimeout(100); }
    const dead0 = Number(q("SELECT VARIABLE_VALUE FROM information_schema.GLOBAL_STATUS WHERE VARIABLE_NAME = 'INNODB_DEADLOCKS'") || 0);
    const rep = p.waitForResponse((r) => r.request().method() === 'DELETE' && /suggestion\/suggestion\//.test(r.url()), { timeout: 60000 });
    const poubelle = await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; const n = g.getView().getNode(g.getStore().findExact('str_REF', r));
      const i = Array.from(n.querySelectorAll('img, i')).filter((x) => /supprim/i.test(x.getAttribute('data-qtip') || ''))[0]; if (!i) { return null; } i.id = i.id || 'zze2e-poubelle'; return i.id; }, S);
    if (poubelle) { await p.click('#' + poubelle); await p.waitForTimeout(500);
      const oui = p.locator('.prestige-confirmer-icone:visible, .x-message-box:visible .x-btn:has-text("Oui"), .x-message-box:visible .x-btn:has-text("Yes")').first();
      if (await oui.isVisible().catch(() => false)) { await oui.click(); } }
    ok('2. Icône de suppression trouvée sur la ligne', !!poubelle);
    const r = await rep.catch(() => null);
    await finie;
    const dead1 = Number(q("SELECT VARIABLE_VALUE FROM information_schema.GLOBAL_STATUS WHERE VARIABLE_NAME = 'INNODB_DEADLOCKS'") || 0);
    ok('2. Précondition : un interblocage a eu lieu et la seconde connexion n\'en est pas la victime', dead1 > dead0 && /MODIFIE/.test(sortie), dead0 + ' -> ' + dead1 + ' ' + sortie.replace(/\s+/g, ' ').slice(-120));
    ok('2. La suppression aboutit malgré l\'interblocage (avant : erreur 500)', !!r && r.ok(), r ? r.status() : 'pas de réponse');
    ok('2. Bilan : suggestion et lignes supprimées, une trace par ligne, aucun doublon',
      q(`SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}'), (SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'), COUNT(*), COUNT(DISTINCT lg_FAMILLE_ID)) FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID = '${S}'`) === '0|0|5|5');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' ; '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    retirer();
    ok('Jeu d\'essai retiré', q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}%') + (SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID LIKE '${M}%')`) === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
