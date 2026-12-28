/* JOURNAUX DE CAPITALE : ONGLET « MAJ RAPIDES » DE LA RESERVE, NAVIGATEUR FIGE A LA VALIDATION D'UN GRAND PANIER.
 * Chaque ligne modifiee remettait l'ecran en page. MAJ en cours de 120 produits d'essai (stocks varies, 3 lignes
 * refusees car le stock a bouge), reprise par l'ecran puis « Valider le panier » : nombre de mises en page et plus long
 * gel ; bilan : stock rayon + reserve de chaque produit, un mouvement par ligne acceptee, aucun par ligne refusee.
 * Retire tout ce qu'il a cree (marque ZZE2E-MRP). */
const C = require('../audits/commun');
const V = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = C;
const M = 'ZZE2E-MRP-', N = 120, O = '#reservemanagerID #ongletMajRapide', G = O + ' #mrPanier';
const lignes = (s) => (s ? s.split(/\r?\n/).filter(Boolean) : []);
const retirer = () => exec(`DELETE FROM maj_rapide_reserve WHERE id IN (SELECT maj_id FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID LIKE '${M}%'); DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID LIKE '${M}%';`
  + ` DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID LIKE '${M}%'; DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID LIKE '${M}%'; DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID LIKE '${M}%'; DELETE FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}%';`);
const id = (n) => M + String(n).padStart(3, '0');
/* rayon, reserve, nouvelle reserve ; une ligne sur 40 : le stock bouge apres la saisie */
const jeu = Array.from({ length: N }, (_, i) => { const n = i + 1, rayon = 3 + n % 17, reserve = n % 11; return { n, rayon, reserve, nouvelle: (n * 7) % (rayon + reserve + 1), bouge: n % 40 === 0 }; })
  .map((x) => Object.assign(x, x.nouvelle === x.reserve ? { nouvelle: x.reserve ? x.reserve - 1 : 1 } : {}));

(async () => {
  const droits = ['P_RESERVE_MAJ_RAPIDE', 'P_TRAITER_RESERVE'].map((d) => privilegeEssai(q, exec, ENV_E2E.LOGIN, d));
  let sess;
  retirer();
  try {
    droits.forEach((d) => { d.remettre(); d.accorder(); });
    const moi = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
    const modele = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND IFNULL(f.bool_DECONDITIONNE_EXIST, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
    exec(`CREATE TEMPORARY TABLE tf SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modele}'; CREATE TEMPORARY TABLE ts SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modele}' AND lg_EMPLACEMENT_ID = '1' LIMIT 1;`
      + ` INSERT INTO maj_rapide_reserve (lg_EMPLACEMENT_ID, lg_USER_ID, statut, dt_CREATED, dt_UPDATED) VALUES ('1', '${moi}', 'EN_COURS', NOW(), NOW()); SET @maj := LAST_INSERT_ID();`
      + jeu.map((x) => ` UPDATE tf SET lg_FAMILLE_ID = '${id(x.n)}', int_CIP = 'ZZMRP${x.n}', int_EAN13 = NULL, str_NAME = 'ZZE2E MRP ${x.n}', str_DESCRIPTION = 'ZZE2E MRP ${x.n}', bool_RESERVE = 1, int_SEUIL_RESERVE = 20, int_SEUIL_MINI_RAYON = 3; INSERT INTO t_famille SELECT * FROM tf;`
        + ` UPDATE ts SET lg_FAMILLE_STOCK_ID = '${id(x.n)}', lg_FAMILLE_ID = '${id(x.n)}', int_NUMBER = ${x.rayon}, int_NUMBER_AVAILABLE = ${x.rayon}, str_STATUT = 'enable'; INSERT INTO t_famille_stock SELECT * FROM ts;`
        + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER) VALUES ('${id(x.n)}-Y', '${id(x.n)}', '1', '1', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${x.rayon}), ('${id(x.n)}-R', '${id(x.n)}', '2', '1', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${x.reserve});`
        + ` INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, int_RAYON_VU, int_RESERVE_VU, int_RAYON, int_RESERVE, int_MOTIF_ID, statut, dt_CREATED, dt_UPDATED) VALUES (@maj, '${id(x.n)}', ${x.rayon}, ${x.reserve}, ${x.rayon + x.reserve - x.nouvelle}, ${x.nouvelle}, (SELECT MIN(id) FROM motif_maj_rapide_reserve WHERE actif = 1), 'A_VALIDER', NOW(), NOW());`).join('')
      + ' DROP TEMPORARY TABLE tf; DROP TEMPORARY TABLE ts;');
    const maj = Number(q(`SELECT MAX(maj_id) FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID LIKE '${M}%'`));
    ok(`Précondition : MAJ en cours de ${N} produits`, q(`SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ${maj}`) === String(N), maj);
    const autres = () => q(`SELECT CONCAT((SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID NOT LIKE '${M}%'), '|', SUM(int_NUMBER)) FROM t_type_stock_famille WHERE lg_FAMILLE_ID NOT LIKE '${M}%'`);
    const autres0 = autres();
    sess = await C.connecter();
    const { p } = sess;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.getCmp('reservemanagerID') && Ext.getCmp('reservemanagerID').down('#ongletMajRapide'), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletMajRapide').tab.getId()));
    await p.waitForFunction((o) => { const l = Ext.ComponentQuery.query(o + ' #mlListe')[0]; return l && l.isVisible(true) && !l.getStore().isLoading() && l.getStore().getCount() > 0; }, O, { timeout: 30000 });
    await p.waitForTimeout(300);
    const dom = await p.evaluate(([o, m]) => { const g = Ext.ComponentQuery.query(o + ' #mlListe')[0], r = g.getStore().findRecord('id', m, 0, false, true, true); return r ? g.getView().getNode(r).id : null; }, [O, maj]);
    await p.click('#' + dom + ' .x-grid-row-checker');
    await p.waitForTimeout(300);
    await V.cliquer(p, O + ' #mlConsulter');
    await p.waitForFunction(([s, n]) => { const g = Ext.ComponentQuery.query(s)[0]; return g && g.isVisible(true) && g.getStore().getCount() === n; }, [G, N], { timeout: 30000 });
    await p.waitForTimeout(1500);
    jeu.filter((x) => x.bouge).forEach((x) => exec(`UPDATE t_famille_stock SET int_NUMBER = ${x.rayon + 5}, int_NUMBER_AVAILABLE = ${x.rayon + 5} WHERE lg_FAMILLE_ID = '${id(x.n)}'; UPDATE t_type_stock_famille SET int_NUMBER = ${x.rayon + 5} WHERE lg_TYPE_STOCK_FAMILLE_ID = '${id(x.n)}-Y'`));
    await p.evaluate(() => { window.zzPages = 0; const o = Ext.layout.Context.prototype.run; Ext.layout.Context.prototype.run = function () { window.zzPages++; return o.apply(this, arguments); };
      window.zzGel = 0; let d = performance.now(); (function b() { const t = performance.now(); window.zzGel = Math.max(window.zzGel, t - d); d = t; window.zzBoucle = setTimeout(b, 10); }()); });
    await V.cliquer(p, G + ' #mrValider');
    await p.waitForFunction((s) => /validé|Échec|refus/i.test(Ext.ComponentQuery.query(s)[0].down('#mrValider').getText()) || Ext.ComponentQuery.query(s)[0].getStore().getCount() < 10, G, { timeout: 60000 });
    await p.waitForTimeout(1500);
    const mes = await p.evaluate((s) => { clearTimeout(window.zzBoucle); return { pages: window.zzPages, gel: Math.round(window.zzGel), bouton: Ext.ComponentQuery.query(s)[0].down('#mrValider').getText(), reste: Ext.ComponentQuery.query(s)[0].getStore().getRange().map((r) => r.get('id')).sort() }; }, G);
    ok(`Moins de 40 mises en page pour ${N} lignes (avant : au moins une par ligne)`, mes.pages < 40, mes.pages);
    ok('Plus long gel sous 2 s', mes.gel < 2000, mes.gel + ' ms, bouton : ' + mes.bouton);
    const refuses = jeu.filter((x) => x.bouge).map((x) => id(x.n));
    ok('Restent à l\'écran les 3 lignes refusées, et elles seules', JSON.stringify(mes.reste) === JSON.stringify(refuses), mes.reste.join(' '));
    const base = lignes(q(`SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, s.int_NUMBER, y.int_NUMBER, r.int_NUMBER, (SELECT COUNT(*) FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = f.lg_FAMILLE_ID)) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID`
      + ` JOIN t_type_stock_famille y ON y.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND y.lg_TYPE_STOCK_ID = '1' JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.lg_TYPE_STOCK_ID = '2' WHERE f.lg_FAMILLE_ID LIKE '${M}%' ORDER BY 1`));
    const attendu = jeu.map((x) => { const y = x.bouge ? x.rayon + 5 : x.rayon + x.reserve - x.nouvelle; return [id(x.n), y, y, x.bouge ? x.reserve : x.nouvelle, x.bouge ? 0 : 1].join('|'); });
    ok('Bilan : stocks et un mouvement par ligne acceptée, rien pour les refusées', JSON.stringify(base) === JSON.stringify(attendu), base.filter((x, i) => x !== attendu[i]).slice(0, 4).join(' ') + ' / ' + attendu.filter((x, i) => x !== base[i]).slice(0, 4).join(' '));
    ok('Les autres stocks et mouvements sont intacts', autres() === autres0);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' ; '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    retirer(); droits.forEach((d) => d.remettre());
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}%'`) === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
