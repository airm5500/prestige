/* PLAN DU 27/12, POINT 3 : EXPORT CSV D'UNE SUGGESTION SANS LIGNE PERDUE.
 *
 * Constat (pharmacie) : 37 lignes imprimees, 26 dans le CSV. Les produits sans fiche chez le grossiste de la suggestion
 * disparaissaient sans message ; un EAN de 12 chiffres partait tel quel.
 * Suggestion marquee E2E-C27, 6 produits, quantites differentes, exportee par l'icone CSV de la liste (vrais clics) :
 *  - P0 fiche chez le grossiste, EAN 13 : EAN ;            - P1 fiche, sans EAN : code du grossiste ;
 *  - P2 sans fiche, EAN 13 : EAN ;                         - P3 sans fiche, sans EAN : CIP ;
 *  - P4 fiche, EAN de 12 chiffres : code du grossiste ;    - P5 desactive : hors du fichier, annonce a l'ecran.
 * Rapprochement fichier = base ligne par ligne ; aucune ligne perdue ; bilan : les lignes de la suggestion et le nombre
 * de commandes ne changent pas. Fiches remises a l'identique.
 */
const fs = require('fs');
const A = require('../audits/commun');
const { ok, q, exec } = A;
const S = 'E2E-C27-S1', REF = 'E2E-C27-REF1';
const g = q("SELECT g.lg_GROSSISTE_ID FROM t_grossiste g JOIN t_famille_grossiste fg ON fg.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID WHERE g.str_STATUT = 'enable' GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1");
const lire = (avec, n, saut) => q(`SELECT f.lg_FAMILLE_ID, f.int_CIP, IFNULL(f.int_EAN13, '~'), f.str_NAME FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.int_CIP REGEXP '^[0-9]{7}$'
  AND ${avec ? '' : 'NOT '}EXISTS (SELECT 1 FROM t_famille_grossiste x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_GROSSISTE_ID = '${g}'${avec ? " AND x.str_STATUT = 'enable' AND x.str_CODE_ARTICLE <> ''" : ''})
  ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'c27')) LIMIT ${n} OFFSET ${saut}`).split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
const nettoyer = () => exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID = '${S}'; DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}';`);
const lignes = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID), '') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'`);

(async () => {
  nettoyer();
  const a = lire(true, 4, 0), s = lire(false, 2, 0);
  const P = [a[0], a[1], s[0], s[1], a[2], a[3]];
  ok('Jeu d\'essai : 4 produits avec fiche chez le grossiste, 2 sans', a.length === 4 && s.length === 2, a.length + ' / ' + s.length);
  if (P.some((x) => !x)) { process.exit(1); }
  const codeG = (id) => q(`SELECT str_CODE_ARTICLE FROM t_famille_grossiste WHERE lg_FAMILLE_ID = '${id}' AND lg_GROSSISTE_ID = '${g}' ORDER BY (str_STATUT = 'enable') DESC, dt_CREATED LIMIT 1`);
  const E = ['2990000000011', '', '2990000000028', '', '299000000003', '2990000000042'], Q = [2, 5, 3, 7, 4, 6];
  const QA = [E[0], codeG(P[1][0]), E[2], P[3][1], codeG(P[4][0])].map((c, i) => c + ';' + Q[i]).sort();
  let sess = null;
  try {
    P.forEach((x, i) => exec(`UPDATE t_famille SET int_EAN13 = '${E[i]}'${i === 5 ? ", str_STATUT = 'disable'" : ''} WHERE lg_FAMILLE_ID = '${x[0]}'`));
    exec(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${S}', '${REF}', '${g}', 'is_Process', NOW(), NOW())`);
    P.forEach((x, i) => exec("INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)"
      + ` VALUES ('E2E-C27-L${i}', '${S}', '${g}', '${x[0]}', ${Q[i]}, 200, 150, 100, NOW(), NOW(), 'is_Process', 0)`));
    const avant = lignes(), cdes = q('SELECT COUNT(*) FROM t_order');
    sess = await A.connecter();
    const { p, erreurs } = sess;
    await require('../support/question-nettoyage-suggestion').garder(p);
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => { const x = Ext.ComponentQuery.query('i_sugg_manager')[0]; return x && x.isVisible(); }, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.evaluate((r) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.down('#filtreStatut').setValue(''); Ext.getCmp('rechecher').setValue(r); gr.onRechClick(); }, REF);
    await p.waitForFunction((r) => { const st = Ext.ComponentQuery.query('i_sugg_manager')[0].getStore(); return !st.isLoading() && st.findExact('str_REF', r) >= 0; }, REF, { timeout: 30000 });
    await p.waitForTimeout(500);
    await p.evaluate((r) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; const i = gr.getStore().findExact('str_REF', r);
      Array.from(gr.getView().getNode(i).querySelectorAll('.x-action-col-icon')).filter((x) => /CSV/i.test(x.getAttribute('data-qtip') || ''))[0].setAttribute('data-e2e', 'csv'); }, REF);
    await p.click('[data-e2e=csv]');
    const c = p.locator('.prestige-confirmer-icone').first();
    await c.waitFor({ state: 'visible', timeout: 5000 }); await p.waitForTimeout(600);
    const dl = p.waitForEvent('download', { timeout: 30000 });
    await c.click();
    const lu = fs.readFileSync(await (await dl).path(), 'utf8').split(/\r?\n/).map((x) => x.trim()).filter((x) => /;/.test(x) && !/^CIP/i.test(x)).sort();
    ok('Fichier = base, ligne par ligne : EAN 13, code du grossiste ou CIP, bonne quantité', JSON.stringify(lu) === JSON.stringify(QA), JSON.stringify(lu) + ' / attendu ' + JSON.stringify(QA));
    ok('Aucun produit actif perdu : 5 lignes pour 5 produits actifs', lu.length === 5, lu.length);
    ok('Aucun code de 12 chiffres dans le fichier', !lu.some((l) => /^[0-9]{12};/.test(l)));
    const nom = P[5][3].trim().slice(0, 12);
    const vu = await p.waitForFunction((n) => { const t = document.body.innerText; return /1 produit\(s\) désactivé\(s\) absent\(s\) du fichier/.test(t) && t.includes(n); }, nom, { timeout: 8000 }).then(() => true).catch(() => false);
    ok('Le produit désactivé est annoncé à l\'écran, par son nom', vu, P[5][1] + ' ' + nom);
    ok('Bilan : lignes de la suggestion et nombre de commandes inchangés', lignes() === avant && q('SELECT COUNT(*) FROM t_order') === cdes);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close(); }
    P.forEach((x) => exec(`UPDATE t_famille SET int_EAN13 = ${x[2] === '~' ? 'NULL' : "'" + x[2] + "'"}, str_STATUT = 'enable' WHERE lg_FAMILLE_ID = '${x[0]}'`));
    nettoyer();
  }
  process.exit(A.bilan() ? 1 : 0);
})();
