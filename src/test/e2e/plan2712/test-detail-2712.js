/* PLAN DU 27/12, POINT 2 : ARTICLES DETAIL, SUGGESTION DES ARTICLES VENDUS ET BULLE DE CONSOMMATION.
 *
 * Jeu d'essai marque ZZE2E-D27 : deux boites de 50 et une de 50 ou 100, sans vente depuis six mois ; ventes
 * copiees d'une vente reelle au comptant, retirees a la fin.
 *  A. « Liste des articles vendus » (recapitulatif), bouton « Suggérer » : 19 details -> 1 boite ; 69 -> 2 ;
 *     1 boite + 3 details -> 2 ; quantite relue en base dans la suggestion creee ;
 *  B. traitement d'une suggestion : bulle « i » du stock detail, consommation du mois en cours et des trois mois
 *     precedents = calcul a la main = base ; mois M-4, vente annulee et vente a prix nul exclus ; survol reel, bulle
 *     entiere dans l'ecran a 1280x600 ;
 *  C. bilan : aucune ecriture en ouvrant la bulle ; jeu d'essai retire ; aucune erreur JavaScript.
 */
const A = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec } = A;
const M = 'ZZE2E-D27';
const T0 = q('SELECT NOW() - INTERVAL 1 SECOND');
const lignes = (s) => { const t = q(s); return t ? t.split(/\r?\n/).map((l) => l.split('\t')) : []; };
/* boite, CIP, detail, etat de commande, grossiste */
const B = lignes(`SELECT f.lg_FAMILLE_ID, f.int_CIP, d.lg_FAMILLE_ID, IFNULL(f.int_ORERSTATUS, 'NULL'), f.lg_GROSSISTE_ID, f.str_NAME, f.int_NUMBERDETAIL FROM t_famille d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID
  JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable'
  JOIN t_famille_stock s1 ON s1.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s1.lg_EMPLACEMENT_ID = '1' AND s1.str_STATUT = 'enable'
  JOIN t_famille_stock s2 ON s2.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s2.lg_EMPLACEMENT_ID = '1' AND s2.str_STATUT = 'enable'
  WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable' AND f.str_STATUT = 'enable' AND f.int_NUMBERDETAIL IN (50, 100) AND f.bool_DECONDITIONNE_EXIST = 1
  AND NOT EXISTS (SELECT 1 FROM t_preenregistrement_detail x WHERE x.lg_FAMILLE_ID IN (f.lg_FAMILLE_ID, d.lg_FAMILLE_ID) AND x.dt_CREATED >= NOW() - INTERVAL 6 MONTH)
  AND (SELECT COUNT(*) FROM t_famille y WHERE y.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID) = 1
  GROUP BY f.lg_FAMILLE_ID ORDER BY f.int_NUMBERDETAIL, f.int_CIP LIMIT 3`);
const MODELE = q(`SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID AND u.lg_EMPLACEMENT_ID = '1'
  JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID WHERE p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID = '1'
  AND p.lg_PREENGISTREMENT_ANNULE_ID IS NULL AND d.int_QUANTITY > 0 ORDER BY p.dt_CREATED DESC LIMIT 1`);
function vendre(nom, date, contenu, champs) {
  exec(`CREATE TEMPORARY TABLE tv SELECT * FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${MODELE}';
    UPDATE tv SET lg_PREENREGISTREMENT_ID = '${M}-${nom}', str_REF = '${M}-${nom}', dt_CREATED = ${date}, dt_UPDATED = ${date}${champs ? ', ' + champs : ''}; INSERT INTO t_preenregistrement SELECT * FROM tv;
    CREATE TEMPORARY TABLE td SELECT * FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${MODELE}' AND int_QUANTITY > 0 LIMIT 1;`
    + contenu.map(([f, n], i) => `UPDATE td SET lg_PREENREGISTREMENT_DETAIL_ID = '${M}-${nom}-${i}', lg_PREENREGISTREMENT_ID = '${M}-${nom}', lg_FAMILLE_ID = '${f}', int_QUANTITY = ${n}, int_QUANTITY_SERVED = ${n}, int_AVOIR = 0,
      dt_CREATED = ${date}, dt_UPDATED = ${date}; INSERT INTO t_preenregistrement_detail SELECT * FROM td;`).join('') + ' DROP TEMPORARY TABLE td; DROP TEMPORARY TABLE tv;');
}
const boites = () => "'" + B.map((x) => x[0]).join("','") + "'";
const suggestionsDuTest = () => lignes(`SELECT DISTINCT s.lg_SUGGESTION_ORDER_ID FROM t_suggestion_order s JOIN t_suggestion_order_details d ON d.lg_SUGGESTION_ORDER_ID = s.lg_SUGGESTION_ORDER_ID
  WHERE d.lg_FAMILLE_ID IN (${boites()}) AND s.dt_CREATED >= '${T0}'`).map((x) => x[0]);
function nettoyer() {
  const s = ["'" + M + "'"].concat(suggestionsDuTest().map((x) => "'" + x + "'")).join(',');
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${s}); DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${s}); DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${s});
    DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'; DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%';`
    + B.map((x) => `UPDATE t_famille SET int_ORERSTATUS = ${x[3]} WHERE lg_FAMILLE_ID = '${x[0]}';`).join(''));
}
/* milieu du mois en cours moins n mois, jamais dans le futur */
const mois = (n) => (n ? `DATE_FORMAT(CURDATE() - INTERVAL ${n} MONTH, '%Y-%m-10 10:00:00')` : 'NOW() - INTERVAL 1 SECOND');
/* consommation a la main : [mois en cours, M-1, M-2, M-3] */
const ATTENDU = [[19, 7, 0, 123], [69, 0, 50, 1], [3, 12, 4, 0]];

(async () => {
  ok('Jeu d\'essai : deux boîtes de 50 et une troisième, avec leur détail, sans vente depuis six mois', B.length === 3 && B[1][6] === '50' && !!MODELE, B.map((x) => x[1] + '/' + x[6]).join(', '));
  if (B.length < 3) { process.exit(1); }
  nettoyer();
  const sess = await A.connecter();
  const { p, erreurs } = sess;
  try {
    B.forEach((x, i) => {
      vendre('J' + i, mois(0), [[x[2], ATTENDU[i][0]]].concat(i === 2 ? [[x[0], 1]] : []));
      [1, 2, 3].forEach((n) => { if (ATTENDU[i][n]) { vendre('M' + i + n, mois(n), [[x[2], ATTENDU[i][n]]]); } });
      vendre('V' + i, mois(4), [[x[2], 900]]);
    });
    vendre('ANN', mois(1), [[B[0][2], 40]], 'b_IS_CANCEL = 1');
    vendre('NUL', mois(1), [[B[0][2], 30]], 'int_PRICE = 0');

    /* ----- A. liste des articles vendus ----- */
    const parent = await V.menuParent(p, 'articlevendurecapitulatif');
    const nomMenu = await p.evaluate(() => { let t = ''; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'articlevendurecapitulatif') { t = n.get('text'); } }); return t; });
    await V.ouvrirMenu(p, parent, nomMenu);
    await p.waitForFunction(() => Ext.getCmp('GridArticleID') && Ext.getCmp('GridArticleID').rendered && !Ext.getCmp('GridArticleID').getStore().isLoading(), null, { timeout: 90000 });
    await p.waitForTimeout(800);
    const REGLE = [1, 2, 2];
    for (let i = 0; i < 3; i++) {
      await p.evaluate(() => { document.querySelectorAll('[data-e2e]').forEach((x) => x.removeAttribute('data-e2e')); });
      await V.saisir(p, '#rechecher', B[i][1]);
      await p.evaluate(() => { const c = Ext.getCmp('rechecher'); c.focus(); });
      await V.cliquer(p, 'articlevendurecapitulatif #btnRechercherArticlesRecap');
      await p.waitForFunction(() => !Ext.getCmp('GridArticleID').getStore().isLoading(), null, { timeout: 90000 });
      const vues = await p.evaluate(() => Ext.getCmp('GridArticleID').getStore().getRange().map((r) => r.get('intCIP') + '=' + r.get('intQUANTITY')));
      const avant = suggestionsDuTest();
      const reponse = p.waitForResponse((r) => /ventestats\/suggerer/.test(r.url()), { timeout: 120000 });
      const btn = await p.evaluate(() => { const g = Ext.ComponentQuery.query('articlevendurecapitulatif')[0]; const b = g.query('button').filter((x) => x.isVisible(true) && /^sugg/i.test(String(x.getText() || '').trim()))[0]; return b ? [b.getId(), b.getText(), !!b.menu] : null; });
      if (!btn) { throw new Error('bouton « Suggérer » absent'); }
      /* bouton a fleche : le menu s'ouvre par la fleche, au bord droit */
      const cadre = await p.locator('#' + btn[0]).boundingBox();
      await p.mouse.click(cadre.x + cadre.width - 6, cadre.y + cadre.height / 2);
      if (btn[2]) { await p.waitForTimeout(400); await p.locator('.x-menu-item').filter({ visible: true }).first().click(); }
      const r = await (await reponse).json();
      await V.attendreMessage(p, 'suggérés', 20000);
      const nouvelles = suggestionsDuTest().filter((x) => !avant.includes(x));
      const qte = q(`SELECT GROUP_CONCAT(int_NUMBER) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID = '${B[i][0]}' AND lg_SUGGESTION_ORDER_ID IN ('${nouvelles.join("','") || '-'}')`);
      ok(`A${i + 1}. ${['19 détails', '69 détails', '1 boîte + 3 détails'][i]} vendus, boîte de ${B[i][6]} : ${REGLE[i]} boîte(s) suggérée(s)`, r.success && r.count === 1 && Number(qte) === REGLE[i], 'écran ' + vues.join(' ') + ' ; suggéré ' + qte + ' ; réponse ' + JSON.stringify(r).slice(0, 150));
      /* l'ecran part sur la liste des suggestions a la fermeture du message : retour par le menu */
      await V.repondre(p, 'ok'); await p.waitForTimeout(1500);
      if (i < 2) { await V.ouvrirMenu(p, parent, nomMenu); await p.waitForFunction(() => Ext.getCmp('GridArticleID') && Ext.getCmp('GridArticleID').rendered && !Ext.getCmp('GridArticleID').getStore().isLoading(), null, { timeout: 90000 }); await p.waitForTimeout(800); }
    }

    /* ----- B. bulle du traitement ----- */
    exec(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${M}', '${M}', '${B[0][4]}', 'is_Process', NOW(), NOW());`
      + B.map((x, i) => `INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)
        VALUES ('${M}-L${i}', '${M}', '${B[0][4]}', '${x[0]}', 1, 200, 150, 100, NOW(), NOW(), 'is_Process', 0);`).join(''));
    await require('../support/question-nettoyage-suggestion').garder(p);
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}));
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await p.evaluate((a) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; g.down('#filtreStatut').setValue(''); Ext.getCmp('rechecher').setValue(a); g.onRechClick(); }, M);
    await p.waitForFunction((a) => { const s = Ext.ComponentQuery.query('i_sugg_manager')[0].getStore(); return !s.isLoading() && s.findExact('str_REF', a) >= 0; }, M, { timeout: 30000 });
    await p.evaluate((a) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; g.onManageDetailsClick(g, g.getStore().findExact('str_REF', a)); }, M);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.isVisible() && !g.getStore().isLoading() && g.getStore().getCount() === 3; }, null, { timeout: 40000 });
    await p.waitForTimeout(1500);
    await require('../support/question-nettoyage-suggestion').repondre(p);
    const etat0 = q(`SELECT COUNT(*) FROM t_preenregistrement_detail`) + '/' + q(`SELECT GROUP_CONCAT(int_NUMBER ORDER BY lg_SUGGESTION_ORDER_DETAILS_ID) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${M}'`);
    const NOMS = ['janv', 'fév', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
    for (let i = 0; i < 3; i++) {
      const sel = await p.evaluate((f) => { const g = Ext.getCmp('gridpanelSuggestionID'); const n = g.getView().getNode(g.getStore().findExact('lg_FAMILLE_ID', f)); const s = n && n.querySelector('.sugg-stock-detail'); if (!s) { return null; } s.id = s.id || 'e2e-bulle-' + f; s.scrollIntoView({ block: 'nearest', inline: 'center' }); return '#' + s.id; }, B[i][0]);
      if (!sel) { ok(`B${i + 1}. Icône « i » présente`, false); continue; }
      await p.mouse.move(5, 5); await p.waitForTimeout(500);
      await p.hover(sel); await p.waitForTimeout(1200);
      const bulle = await p.evaluate(() => { const t = Ext.tip.QuickTipManager.getQuickTip(); if (!t.isVisible()) { return null; } const r = t.getEl().dom.getBoundingClientRect();
        return { l: Array.from(t.getEl().dom.querySelectorAll('.sugg-bl-table tr')).map((x) => Array.from(x.children).map((c) => c.textContent.trim())), dans: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, titre: t.getEl().dom.textContent.slice(0, 60) }; });
      const lu = bulle && bulle.l[1] ? bulle.l[1].slice(2).map((x) => Number(x.replace(/\s/g, ''))) : null;
      const base = [0, 1, 2, 3].map((n) => Number(q(`SELECT IFNULL(SUM(d.int_QUANTITY), 0) FROM t_preenregistrement_detail d JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID
        WHERE d.lg_FAMILLE_ID = '${B[i][2]}' AND DATE_FORMAT(d.dt_CREATED, '%Y%m') = DATE_FORMAT(CURDATE() - INTERVAL ${n} MONTH, '%Y%m') AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0`)));
      ok(`B${i + 1}. Bulle : consommation du détail = calcul à la main = base, mois en cours puis trois précédents`, JSON.stringify(lu) === JSON.stringify(ATTENDU[i]) && JSON.stringify(base) === JSON.stringify(ATTENDU[i]), JSON.stringify({ lu, base, a: ATTENDU[i] }));
      const stock = q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${B[i][2]}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable'`);
      ok(`B${i + 1}. Bulle : stock détail = base, en-têtes des quatre mois, entière dans l'écran à 1280×600`, bulle && bulle.dans && bulle.l[1] && bulle.l[1][1] === stock && bulle.l[0].length === 6 && bulle.l[0].slice(2).every((x, n) => { const m = (new Date().getMonth() - n + 12) % 12; return x.toLowerCase().normalize('NFD').startsWith(NOMS[m].normalize('NFD').slice(0, 3)); }), JSON.stringify(bulle));
    }
    await p.screenshot({ path: (process.env.TEMP || '.') + '/bulle-detail-2712.png' });
    ok('C. Bilan : la bulle ne change ni les ventes ni les quantités de la suggestion', etat0 === q(`SELECT COUNT(*) FROM t_preenregistrement_detail`) + '/' + q(`SELECT GROUP_CONCAT(int_NUMBER ORDER BY lg_SUGGESTION_ORDER_DETAILS_ID) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${M}'`), etat0);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/detail-2712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close();
    nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'`) === '0' && suggestionsDuTest().length === 0);
  }
  process.exit(A.bilan() ? 1 : 0);
})();
