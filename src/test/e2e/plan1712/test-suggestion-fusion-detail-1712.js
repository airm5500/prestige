/* PLAN DU 17/12, POINT 2 : FUSION QUEL QUE SOIT LE STATUT, ET STOCK DETAIL EN BULLE « i ».
 *
 * Constats : (a) le bouton FUSIONNER refusait une suggestion commandée ; reponse de l'utilisateur (Q2) : « si fusion
 * succes on la supprime » ; (b) le stock detail s'ouvrait dans une fenetre « STOCK DETAIL » par une roue dentee ;
 * demande : une icone « i » dont la bulle s'affiche au survol, comme le BL des suggestions de la reserve.
 *
 * Parcours reel (liste des suggestions, vrais clics), jeu d'essai marque E2E-F17 retire a la fin :
 *  1. S1 manuelle (P a 2, Q a 4) et S2 commandée MANUEL (P a 3, R a 1) : cocher les deux, FUSIONNER, confirmation dans
 *     le bouton : S1 porte la fusion (premiere cochee), reste Manuelle (une source est encore modifiable, plan du
 *     20/12, point 2) ; S2 est gardee au statut « fusionnee », sans ligne ; P = 2 + 3, Q = 4, R = 1 ;
 *     une trace au journal pour S2 ; la liste par defaut n'affiche plus S2 ;
 *  2. ouverture de S1 : P (produit qui a un article detail) porte l'icone « i » ; sa bulle donne le nom et le stock de
 *     chaque detail, egaux a la base (emplacement du poste) ; Q et R n'ont pas d'icone ; le survol montre la bulle ;
 *     aucune fenetre « STOCK DETAIL » ;
 *  3. ergonomie de l'ecran complet a 1280x600, 1366x768 et 1920x1080 : colonne « i » visible, molette jusqu'a la
 *     derniere ligne, boutons du bas visibles et non recouverts ;
 *  - bilan : seules S1 (lignes et statut) et S2 (fusionnee, sans ligne) changent, aucune suggestion supprimee, la
 *    provenance (2 lignes) et une trace au journal ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/plan1712/test-suggestion-fusion-detail-1712.js
 */
const A = require('../audits/commun');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;

const S = ['E2E-F17-S1', 'E2E-F17-S2'], R = ['E2E-F17-REF1', 'E2E-F17-REF2'];
const ids = "'" + S.join("','") + "'";
function nettoyer() {
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${ids}); DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${ids});`
    + ` DELETE FROM t_suggestion_fusion WHERE lg_CIBLE_ID IN (${ids}) OR lg_SOURCE_ID IN (${ids});`
    + ` DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${ids});`
    + ` DELETE FROM t_event_log WHERE str_TYPE_LOG = '${R[1]}' AND str_DESCRIPTION LIKE 'Fusion d''une suggestion commandée dans ${R[0]}%';`);
}
const statut = (s) => q(`SELECT CONCAT_WS('|', str_STATUT, IFNULL(str_MODE_COMMANDE, '')) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${s}'`);
const qte = (s, f) => q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${s}' AND lg_FAMILLE_ID = '${f}'`);
const journal = () => q(`SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = '${R[1]}' AND str_DESCRIPTION LIKE 'Fusion d''une suggestion commandée dans ${R[0]}%'`);

(async () => {
  nettoyer();
  const empl = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
  /* P : produit parent avec au moins un detail actif ; Q, R : produits sans detail */
  const P = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${empl}'`
    + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE_EXIST = 1 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0"
    + " AND EXISTS (SELECT 1 FROM t_famille d WHERE d.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID AND d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable')"
    + " ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'f17')) LIMIT 1");
  const [Q, Rp] = q(`SELECT GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID SEPARATOR '|') FROM (SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${empl}'`
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0"
    + " ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'f17')) LIMIT 2) x").split('|');
  /* stock detail attendu, lu en base : « nom=stock » par detail actif, trie par nom */
  const detailsBase = q("SELECT GROUP_CONCAT(CONCAT(d.str_NAME, '=', IFNULL((SELECT SUM(sd.int_NUMBER_AVAILABLE) FROM t_famille_stock sd WHERE sd.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
    + ` AND sd.lg_EMPLACEMENT_ID = '${empl}'), 0)) ORDER BY d.str_NAME SEPARATOR '|') FROM t_famille d WHERE d.lg_FAMILLE_PARENT_ID = '${P}' AND d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable'`);
  const g = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' LIMIT 1");
  exec("INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED, str_MODE_COMMANDE, dt_COMMANDEE) VALUES"
    + ` ('${S[0]}', '${R[0]}', '${g}', 'is_Process', NOW(), NOW(), NULL, NULL), ('${S[1]}', '${R[1]}', '${g}', 'commandee', NOW() - INTERVAL 1 MINUTE, NOW(), 'MANUEL', NOW())`);
  [[S[0], P, 2, 'A'], [S[0], Q, 4, 'B'], [S[1], P, 3, 'C'], [S[1], Rp, 1, 'D']].forEach(([s, f, n, k]) => exec("INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID,"
    + " lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)"
    + ` VALUES ('E2E-F17-L${k}', '${s}', '${g}', '${f}', ${n}, ${n * 100}, 150, 100, NOW(), NOW(), 'is_Process', 0)`));
  const suggAvant = q('SELECT COUNT(*) FROM t_suggestion_order');
  const journalAvant = q('SELECT COUNT(*) FROM t_event_log');
  ok('Jeu d\'essai : une manuelle et une commandée MANUEL, un produit avec détail', P && Q && Rp && detailsBase && statut(S[0]) === 'is_Process|' && statut(S[1]) === 'commandee|MANUEL', detailsBase);

  const sess = await A.connecter();
  const { p, erreurs } = sess;
  await require('../support/question-nettoyage-suggestion').garder(p);
  const liste = async (texte) => {
    await p.evaluate((a) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.down('#filtreStatut').setValue(''); Ext.getCmp('rechecher').setValue(a); gr.onRechClick(); }, texte);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(500);
    return p.evaluate(() => Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().collect('str_REF'));
  };
  const cocher = async (ref) => {
    await p.evaluate((ref) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; const i = gr.getStore().findExact('str_REF', ref);
      gr.getView().getNode(i).querySelector('.x-grid-checkcolumn').setAttribute('data-e2e', 'coche-' + ref); }, ref);
    await p.click(`[data-e2e="coche-${ref}"]`);
    await p.waitForTimeout(300);
  };
  try {
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(1500);

    /* 1. fusion d'une manuelle et d'une commandee */
    const refs = await liste('E2E-F17-REF');
    ok('1. La liste montre les deux suggestions', refs.indexOf(R[0]) >= 0 && refs.indexOf(R[1]) >= 0, JSON.stringify(refs));
    await cocher(R[0]);
    await cocher(R[1]);
    ok('1. Deux suggestions cochées', (await p.evaluate(() => suggCheckedIds.length)) === 2);
    /* plan du 20/12, point 2 : confirmation dans le bouton (premier clic : « Confirmer : fusionner 2 ? »), plus de
       fenetre ni de message de reussite */
    await p.click('text=FUSIONNER');
    await p.waitForSelector('.prestige-confirmer-bouton >> text=Confirmer : fusionner 2 ?', { timeout: 5000 });
    ok('1. Aucune fenêtre surgissante pour confirmer', !(await p.evaluate(() => Ext.MessageBox.isVisible())));
    await p.waitForTimeout(500);
    await p.click('.prestige-confirmer-bouton');
    await p.waitForFunction(() => !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    ok('1. Fusion portée par la première cochée, sans message de réussite', !(await p.evaluate(() => Ext.MessageBox.isVisible()))
      && q(`SELECT COUNT(*) FROM t_suggestion_fusion WHERE lg_CIBLE_ID = '${S[0]}'`) === '2');
    ok('1. La source commandée est gardée, statut « fusionnee », sans ligne', q(`SELECT IFNULL(str_STATUT, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S[1]}'`) === 'fusionnee'
      && q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S[1]}'`) === '0');
    ok('1. Quantités de la cible : P = 2 + 3, Q = 4, R = 1 (aucune ligne perdue ni doublée)', qte(S[0], P) === '5' && qte(S[0], Q) === '4' && qte(S[0], Rp) === '1'
      && q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S[0]}'`) === '3', [qte(S[0], P), qte(S[0], Q), qte(S[0], Rp)].join(','));
    ok('1. La cible reste Manuelle (une source était encore modifiable)', statut(S[0]).startsWith('is_Process'), statut(S[0]));
    ok('1. Une trace au journal pour la commandée supprimée', journal() === '1', journal());
    const refs2 = await liste('E2E-F17-REF');
    ok('1. La liste ne montre plus que la cible', JSON.stringify(refs2) === JSON.stringify([R[0]]), JSON.stringify(refs2));

    /* 2. bulle « i » du stock detail */
    await p.evaluate((ref) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.onManageDetailsClick(gr, gr.getStore().findExact('str_REF', ref)); }, R[0]);
    await p.waitForFunction(() => { const gr = Ext.getCmp('gridpanelSuggestionID'); return gr && gr.isVisible() && !gr.getStore().isLoading() && gr.getStore().getCount() === 3; }, null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await require('../support/question-nettoyage-suggestion').repondre(p);
    const icones = await p.evaluate((prods) => { const gr = Ext.getCmp('gridpanelSuggestionID'); const st = gr.getStore();
      return prods.map((f) => { const i = st.findExact('lg_FAMILLE_ID', f); const n = gr.getView().getNode(i); const ic = n && n.querySelector('.sugg-stock-detail');
        return ic ? ic.getAttribute('data-qtip') : null; }); }, [P, Q, Rp]);
    ok('2. P porte l\'icône « i », Q et R n\'en ont pas', icones[0] && icones[1] === null && icones[2] === null, JSON.stringify(icones));
    /* rapprochement : bulle = base, detail par detail */
    const bulle = await p.evaluate((html) => { const d = document.createElement('div'); d.innerHTML = html;
      return Array.from(d.querySelectorAll('tr')).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => td.textContent.trim())); }, icones[0] || '');
    const attendu = detailsBase.split('|').map((x) => { const k = x.lastIndexOf('='); return [x.slice(0, k), x.slice(k + 1)]; });
    const lus = bulle.filter((l) => l[0] !== 'Total').map((l) => [l[0], l[1].replace(/\s/g, '')]);
    ok('2. Rapprochement : bulle = base (nom et stock de chaque détail)', JSON.stringify(lus) === JSON.stringify(attendu), JSON.stringify(lus) + ' / ' + JSON.stringify(attendu));
    if (attendu.length > 1) {
      const total = bulle.filter((l) => l[0] === 'Total')[0];
      ok('2. Plusieurs détails : le total = somme des détails', total && Number(total[1].replace(/\s/g, '')) === attendu.reduce((s, l) => s + Number(l[1]), 0), JSON.stringify(total));
    }
    await p.evaluate((f) => { const gr = Ext.getCmp('gridpanelSuggestionID'); const i = gr.getStore().findExact('lg_FAMILLE_ID', f);
      gr.getView().getNode(i).querySelector('.sugg-stock-detail').setAttribute('data-e2e', 'info-detail'); }, P);
    await p.hover('[data-e2e=info-detail]');
    await p.waitForTimeout(1500);
    const tip = await p.evaluate(() => Array.from(document.querySelectorAll('.x-tip')).filter((t) => t.offsetParent !== null).map((t) => t.textContent).join(' '));
    ok('2. Le survol de « i » montre la bulle « Stock détail »', /Stock détail/.test(tip) && tip.indexOf(attendu[0][0]) >= 0, tip.slice(0, 200));
    await p.mouse.move(5, 5);
    ok('2. Aucune fenêtre « STOCK DETAIL »', await p.evaluate(() => Ext.ComponentQuery.query('window[title=STOCK DETAIL]').length === 0));

    /* 3. ergonomie de l'ecran complet */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(1000);
      /* l'ecran est ouvert a cette taille, comme l'utilisateur (sa mise en page se regle a l'ouverture) */
      await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
      await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
      await p.waitForTimeout(1200);
      await liste('E2E-F17-REF');
      await p.evaluate((ref) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.onManageDetailsClick(gr, gr.getStore().findExact('str_REF', ref)); }, R[0]);
      await p.waitForFunction(() => { const gr = Ext.getCmp('gridpanelSuggestionID'); return gr && gr.isVisible() && !gr.getStore().isLoading() && gr.getStore().getCount() === 3; }, null, { timeout: 30000 });
      await p.waitForTimeout(1200);
      await require('../support/question-nettoyage-suggestion').repondre(p);
      const e = await p.evaluate(() => {
        const gr = Ext.getCmp('gridpanelSuggestionID'); const v = gr.getView(); const el = v.getEl().dom;
        el.scrollTop = el.scrollHeight; const nodes = v.getNodes(); const der = nodes[nodes.length - 1].getBoundingClientRect(); const cadre = el.getBoundingClientRect();
        /* icone « i » : seule la ligne fusionnee en porte une ; une fois la grille descendue elle peut etre sortie du
           cadre, ce qui n'est pas un defaut : la ligne est ramenee au centre (molette de l'utilisateur) avant de juger
           l'icone (contre-verification Codex du 18/12) */
        const ic = el.querySelector('.sugg-stock-detail');
        if (ic) { const y = ic.getBoundingClientRect(); el.scrollTop += (y.top + y.height / 2) - (cadre.top + cadre.height / 2); }
        const r = ic && ic.getBoundingClientRect();
        const dansCadre = !!r && r.top >= cadre.top && r.bottom <= cadre.bottom;
        const icVisible = dansCadre && r.width > 0 && r.left >= 0 && r.right <= window.innerWidth && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === ic;
        const b = Ext.getCmp('btn_export_csv'); const rb = b && b.getEl().dom.getBoundingClientRect();
        const bVisible = !!rb && rb.bottom <= window.innerHeight && rb.right <= window.innerWidth && b.getEl().dom.contains(document.elementFromPoint(rb.left + rb.width / 2, rb.top + rb.height / 2));
        return { derniere: der.bottom <= cadre.bottom + 1, icVisible, bVisible };
      });
      ok(`3. ${w}x${h} : dernière ligne atteinte, icône « i » visible, bouton du bas visible et non recouvert`, e.derniere && e.icVisible && e.bVisible, JSON.stringify(e));
    }

    ok('Bilan : aucune suggestion supprimée (source gardée), une trace au journal', Number(q('SELECT COUNT(*) FROM t_suggestion_order')) === Number(suggAvant)
      && Number(q('SELECT COUNT(*) FROM t_event_log')) >= Number(journalAvant) + 1 && journal() === '1');
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/suggestion-fusion-1712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    nettoyer();
    ok('Jeu d\'essai et trace retirés', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${ids})`) === '0' && journal() === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
