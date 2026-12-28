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
const V = require('../support/fenetre-retour');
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
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('retourfrsmanager', 'Retours fournisseurs', ''));
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await V.nouveau(p);
    const bons = async (t) => p.evaluate(async (x) => (await (await fetch('../api/v1/retourfournisseur/saisie/bons?query=' + encodeURIComponent(x))).json()).data.map((y) => y.id), t);
    const l = await bons(REF);
    ok('Un BL sans commande ne vide pas la liste : le BL valable est proposé', l.includes(M + 'BON') && !l.includes(M + 'ORPHELIN'), JSON.stringify(l));
    const vus = async () => (await V.etat(p)).produits.map((x) => x.id).sort();
    const lignesDe = (id) => q(`SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${id}'`).split(/\r?\n/).filter(Boolean).sort();
    const egal = (a, b2) => JSON.stringify(a) === JSON.stringify(b2);
    /* reponse retardee de 3 s : les produits s'affichent quand meme */
    const saisie = /retourfournisseur\/saisie\?/;
    await p.route(saisie, async (r) => { const rep = await r.fetch(); await new Promise((f) => setTimeout(f, 3000)); await r.fulfill({ response: rep }).catch(() => {}); });
    await V.choisirBl(p, NUM, ID);
    await p.unroute(saisie);
    ok('Réponse en 3 s : les produits du BL s\'affichent = base', egal(await vus(), lignesDe(ID)), (await vus()).length + ' affiché(s) / ' + N + ' lignes');
    const lire = (id) => p.evaluate(async (x) => { const t = performance.now(); const j = await (await fetch('../api/v1/retourfournisseur/saisie?blId=' + encodeURIComponent(x))).json(); return { ms: Math.round(performance.now() - t), n: (j.produits || []).length, msg: j.msg }; }, id);
    await lire(ID); const d = await lire(ID);
    ok('Lecture des produits en moins de 1 s', d.ms < 1000 && d.n === lignesDe(ID).length, JSON.stringify(d));
    const cip = q(`SELECT f.int_CIP FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_BON_LIVRAISON_ID = '${ID}' LIMIT 1`);
    await p.fill(V.F + ' [data-recherche]', cip);
    const c = (await vus()).length;
    ok('Recherche par CIP dans le BL', c >= 1 && c < PRODUITS.length, c);
    const z = await lire('E2E-INCONNU'); ok('BL inconnu : aucun produit, réponse propre', z.n === 0 && /introuvable/.test(z.msg || ''), JSON.stringify(z));
    const o = await lire(M + 'ORPHELIN'); ok('BL dont la commande n\'existe plus : refus expliqué', o.n === 0 && /BL introuvable|commande de ce BL/.test(o.msg || ''), JSON.stringify(o));
    /* deux grossistes, le meme numero ; et la reponse lente du BL precedent est ignoree */
    await V.fermer(p);
    await V.nouveau(p);
    let rang = 0;
    await p.route(saisie, async (r) => { const lent = rang++ === 0, rep = await r.fetch(); if (lent) { await new Promise((f) => setTimeout(f, 4000)); } await r.fulfill({ response: rep }).catch(() => {}); });
    await p.fill(V.F + ' [data-bl]', REF + 'C');
    await p.locator(V.bouton('choisirBl', M + 'HOMO1')).waitFor();
    await p.click(V.bouton('choisirBl', M + 'HOMO1'));
    await p.fill(V.F + ' [data-bl]', REF + 'C');
    await p.waitForTimeout(800);
    await p.click(V.bouton('choisirBl', M + 'HOMO2'));
    await p.waitForTimeout(5500);
    ok('Même numéro chez deux grossistes, BL changé pendant un chargement lent : seul le produit du second BL', egal(await vus(), lignesDe(M + 'HOMO2')), JSON.stringify([await vus(), lignesDe(M + 'HOMO2')]));
    await p.unroute(saisie);
    await p.click(V.bouton('changerBl'));
    await V.choisirBl(p, REF + 'C', M + 'HOMO1');
    ok('« Changer » : retour au premier BL du même numéro, son produit', egal(await vus(), lignesDe(M + 'HOMO1')), JSON.stringify(await vus()));
    await V.fermer(p);
    /* venu du controle des achats : le BL designe par son identifiant */
    await p.evaluate((id) => { Ext.create('testextjs.view.commandemanagement.retourfournisseur.RetourFournisseurFenetre', { blId: id }).show(); }, M + 'HOMO1');
    await V.attendre(p);
    ok('Retour ouvert depuis le contrôle des achats : le BL désigné, pas son homonyme', egal(await vus(), lignesDe(M + 'HOMO1')), JSON.stringify(await vus()));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.message); } finally { await b.close(); retirer(); }
  ok('BL d\'essai retirés', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'`) === '0');
  const ko = res.filter((x) => !x).length; console.log(`\n${res.length - ko}/${res.length}`); process.exit(ko ? 1 : 0);
})();
