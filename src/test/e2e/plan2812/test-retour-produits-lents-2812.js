/* Appaul, 28/12 : « impossible de retrouver les produits pour un retour fournisseur » (BL GNA-840188).
 *  1. la réponse met plus de 1,8 s : les produits doivent s'afficher quand même (l'écran abandonnait, liste vide) ;
 *  2. le serveur lit les produits d'un BL en moins de 1 s ; mêmes produits que la base ; BL non clôturé : aucun ;
 *  3. un ancien BL dont la commande n'existe plus ne vide plus la liste des BL.
 * Rien n'est enregistré ; les BL d'essai (E2E-RL-) sont retirés.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); };
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const M = 'E2E-RL-', REF = 'E2ERL' + String(Date.now()).slice(-6);
const [ID, NUM, N] = q("SELECT b.lg_BON_LIVRAISON_ID, b.str_REF_LIVRAISON, COUNT(*) n FROM t_bon_livraison b JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID"
  + " JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE b.str_STATUT = 'is_Closed' AND b.str_REF_LIVRAISON REGEXP '^[A-Za-z0-9-]{6,}$' AND (SELECT COUNT(*) FROM t_bon_livraison x WHERE x.str_REF_LIVRAISON = b.str_REF_LIVRAISON) = 1"
  + " GROUP BY b.lg_BON_LIVRAISON_ID HAVING n BETWEEN 5 AND 15 ORDER BY b.dt_CREATED DESC LIMIT 1").split('\t');
const PRODUITS = q(`SELECT DISTINCT lg_FAMILLE_ID FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${ID}'`).split('\n').sort();
const retirer = () => q(`DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'`);
const copier = (id, ref, sup) => q(`SET FOREIGN_KEY_CHECKS = 0; CREATE TEMPORARY TABLE z AS SELECT * FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${ID}';`
  + ` UPDATE z SET lg_BON_LIVRAISON_ID = '${id}', str_REF_LIVRAISON = '${ref}'${sup}; INSERT INTO t_bon_livraison SELECT * FROM z`);

(async () => {
  retirer();
  copier(M + 'BON', REF + 'A', '');
  copier(M + 'ORPHELIN', REF + 'B', ", lg_ORDER_ID = 'E2E-RL-ABSENTE'");
  ['HOMO1', 'HOMO2'].forEach((h, i) => { copier(M + h, REF + 'C', ''); q(`SET FOREIGN_KEY_CHECKS = 0; CREATE TEMPORARY TABLE z AS SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${ID}' AND lg_FAMILLE_ID = '${PRODUITS[i]}' LIMIT 1;`
    + ` UPDATE z SET lg_BON_LIVRAISON_DETAIL = '${M}D${i}', lg_BON_LIVRAISON_ID = '${M + h}'; INSERT INTO t_bon_livraison_detail SELECT * FROM z`); });
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const err = []; p.on('pageerror', (e) => err.push(e.message));
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    let serveur = null;
    await p.route(/RetourFourData/, async (r) => { const t = Date.now(); const rep = await r.fetch(); serveur = Date.now() - t; await new Promise((f) => setTimeout(f, 3000)); await r.fulfill({ response: rep }).catch(() => {}); });
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('retourfrsmanager', 'Retours fournisseurs', ''));
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await p.getByText('NOUVEAU RETOUR', { exact: true }).first().click();
    await p.waitForFunction(() => Ext.getCmp('lg_BON_LIVRAISON_ID') && Ext.getCmp('lg_BON_LIVRAISON_ID').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(1000);
    const chercherBl = async (t) => {
      await p.locator('#lg_BON_LIVRAISON_ID-inputEl').click(); await p.waitForTimeout(300); await p.keyboard.press('Control+A');
      const r = p.waitForResponse((x) => /\/RetourFournisseur\?/.test(x.url()) && x.url().includes(encodeURIComponent(t)), { timeout: 30000 });
      await p.keyboard.type(t, { delay: 40 }); await r; await p.waitForTimeout(800);
      return p.evaluate(() => Ext.getCmp('lg_BON_LIVRAISON_ID').getStore().getRange().map((x) => x.get('lg_BON_LIVRAISON_ID')));
    };
    const l = await chercherBl(REF);
    ok('Un BL sans commande ne vide pas la liste : le BL valable est proposé', l.includes(M + 'BON') && !l.includes(M + 'ORPHELIN'), JSON.stringify(l));
    await p.keyboard.press('Escape');
    const l2 = await chercherBl(NUM);
    ok('BL réel trouvé', l2.length >= 1 && l2.includes(ID), NUM + ' ' + N + ' lignes');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: NUM }).first().click();
    await p.waitForFunction(() => !Ext.getCmp('str_NAME').isDisabled(), null, { timeout: 20000 });
    await p.waitForTimeout(4500);
    await vues.cliquer(p, '#str_NAME'); 
    const f = await p.evaluate(() => Ext.getCmp('str_NAME').triggerEl.first().id); await p.click('#' + f);
    await p.waitForTimeout(4500);
    const vus = await p.evaluate(() => Ext.getCmp('str_NAME').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID')).sort());
    ok('Réponse en 3 s : les produits du BL s\'affichent = base', JSON.stringify(vus) === JSON.stringify(PRODUITS), vus.length + ' affiché(s) / ' + PRODUITS.length);
    const visibles = await p.locator('.x-boundlist-item').filter({ visible: true }).count();
    ok('La liste ouverte montre les produits', visibles === PRODUITS.length, visibles);
    await p.unroute(/RetourFourData/);
    const direct = (ref, s) => p.evaluate(async ([r, x]) => { const t = performance.now(); const j = await (await fetch('../RetourFourData?lg_BON_LIVRAISON_ID=' + encodeURIComponent(r) + '&query=' + encodeURIComponent(x) + '&page=1&start=0&limit=20')).json(); return { ms: Math.round(performance.now() - t), total: j.total, n: (j.results || []).length }; }, [ref, s || '']);
    await direct(NUM); const d = await direct(NUM);
    ok('Lecture des produits en moins de 1 s', d.ms < 1000 && d.total === PRODUITS.length, JSON.stringify(d) + ' premier appel ' + serveur + ' ms');
    const cip = q(`SELECT f.int_CIP FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_BON_LIVRAISON_ID = '${ID}' LIMIT 1`);
    const c = await direct(NUM, cip);
    ok('Recherche par CIP dans le BL', c.total >= 1 && c.n === c.total && c.total < PRODUITS.length, JSON.stringify(c));
    const z = await direct('E2E-INCONNU'); ok('BL inconnu : aucun produit, réponse propre', z.total === 0 && z.n === 0, JSON.stringify(z));
    /* deux grossistes, le meme numero : seuls les produits du BL choisi ; et la reponse lente du BL precedent est ignoree */
    let rang = 0;
    await p.route(/RetourFourData/, async (r) => { const lent = rang++ === 0, rep = await r.fetch(); if (lent) { await new Promise((f) => setTimeout(f, 5000)); } await r.fulfill({ response: rep }).catch(() => {}); });
    let tour = 0; /* deux fois le meme texte : la liste ne redemande rien */
    const choisir = async (id) => { const n = (await chercherBl((REF + 'C').slice(tour++))).indexOf(id); await p.locator('.x-boundlist-item').filter({ visible: true, hasText: REF + 'C' }).nth(n).click(); await p.waitForTimeout(900); /* le champ Produit prend le curseur */ };
    const enListe = () => p.evaluate(() => Ext.getCmp('str_NAME').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID')));
    await choisir(M + 'HOMO1'); await choisir(M + 'HOMO2'); await p.waitForTimeout(7000);
    ok('Même numéro chez deux grossistes, BL changé pendant un chargement lent : seul le produit du second BL', JSON.stringify(await enListe()) === JSON.stringify([PRODUITS[1]]), JSON.stringify([await enListe(), PRODUITS.slice(0, 2)]));
    await choisir(M + 'HOMO1'); await p.waitForTimeout(2000);
    ok('Retour au premier BL du même numéro : son produit', JSON.stringify(await enListe()) === JSON.stringify([PRODUITS[0]]), JSON.stringify(await enListe()));
    await p.unroute(/RetourFourData/);
    /* venu du controle des achats : le BL designe, meme hors de la premiere page de la liste */
    await p.route(/\/RetourFournisseur\?/, async (r) => { const rep = await r.fetch(), j = await rep.json(); j.results = (j.results || []).filter((x) => x.lg_BON_LIVRAISON_ID !== M + 'HOMO1'); await r.fulfill({ json: j }); });
    await p.evaluate((o) => testextjs.app.getController('App').onLoadNewComponentWithDataSource('retourfournisseurmanagerlist', 'Ajouter detail retour fournisseur', '0', { blPreselection: o }), { id: M + 'HOMO1', ref: REF + 'C', grossiste: 'ZZE2E' });
    await p.waitForTimeout(4000);
    ok('Retour ouvert depuis le contrôle des achats : le BL désigné, pas son homonyme', JSON.stringify(await enListe()) === JSON.stringify([PRODUITS[0]]), JSON.stringify(await enListe()));
    await p.unroute(/\/RetourFournisseur\?/);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.message); } finally { await b.close(); retirer(); }
  ok('BL d\'essai retirés', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'`) === '0');
  const ko = res.filter((x) => !x).length; console.log(`\n${res.length - ko}/${res.length}`); process.exit(ko ? 1 : 0);
})();
