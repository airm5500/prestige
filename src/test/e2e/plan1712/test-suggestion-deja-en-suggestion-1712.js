/* PLAN DU 17/12, POINT 11 : RETIRER DE LA SUGGESTION EN COURS LES PRODUITS DEJA PRESENTS DANS D'AUTRES SUGGESTIONS.
 *
 * Constat : seul un fond vert signalait un produit present ailleurs ; aucun bouton pour les retirer.
 * Reponse de l'utilisateur (Q12) : toutes les autres suggestions comptent, commandees non recues comprises.
 *
 * Parcours reel (traitement de la suggestion, vrais clics), jeu d'essai marque E2E-D17 retire a la fin :
 *  S1 (en cours, 5 lignes, quantites 1, 2, 3, 4, 7 : A, B, C, D, E) ; S2 automatique (A a 9, C a 1) ; S3 commandee
 *  (B a 5) ; S4 commandee (D a 2, A a 3 : c'est la suggestion « commandee » du refus, A y etant encore dans S1 et S2
 *  au 5.) ; E n'est nulle part ailleurs.
 *  1. « Déjà en suggestion » : le premier clic affiche « Retirer 4 produits ? » sans rien retirer ;
 *  2. un produit E ajoute entre-temps a S2 : le second clic est refuse (« 5 produit(s) a present »), rien n'est retire ;
 *  3. nouveau clic : « Retirer 5 produits ? », puis retrait : S1 est vide ; 5 lignes retirees au motif
 *     DEJA_EN_SUGGESTION avec leurs quantites (rapprochement base / « Produits retirés ») ; S2, S3, S4 intactes ;
 *     une trace au journal ;
 *  4. « Produits retirés » : ramener A (quantite 1) : A revient dans S1 ;
 *  5. ouvrir S4 (commandee) : le retrait est refuse (« déjà commandée »), S4 intacte ;
 *  6. ergonomie de l'ecran complet a 1280x600, 1366x768 et 1920x1080, page defilee a la molette comme l'utilisateur :
 *     tous les boutons du bas et le nouveau bouton (barre de pagination de la liste) visibles et non recouverts ;
 *  - bilan : seules les lignes de S1 bougent ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/plan1712/test-suggestion-deja-en-suggestion-1712.js
 */
const A = require('../audits/commun');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;

const S = ['E2E-D17-S1', 'E2E-D17-S2', 'E2E-D17-S3', 'E2E-D17-S4'], R = ['E2E-D17-REF1', 'E2E-D17-REF2', 'E2E-D17-REF3', 'E2E-D17-REF4'];
const ids = "'" + S.join("','") + "'", refs = "'" + R.join("','") + "'";
function nettoyer() {
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${ids}); DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${ids});`
    + ` DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${ids}); DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${refs}) AND str_TABLE_CONCERN LIKE 'dal.TSuggestionOrder%';`);
}
const lignes = (s) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', int_NUMBER) ORDER BY lg_FAMILLE_ID SEPARATOR '|'), '') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${s}'`);
const retirees = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', int_NUMBER, '=', str_MOTIF) ORDER BY lg_FAMILLE_ID SEPARATOR '|'), '') FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID = '${S[0]}'`);

(async () => {
  nettoyer();
  const empl = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
  /* produits qui ne sont dans AUCUNE suggestion reelle de la base, pour que le compte ne depende que du jeu d'essai */
  const P = q(`SELECT GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID SEPARATOR '|') FROM (SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${empl}'`
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details o WHERE o.lg_FAMILLE_ID = f.lg_FAMILLE_ID)"
    + " ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'd17')) LIMIT 5) x").split('|');
  const [pA, pB, pC, pD, pE] = P;
  const g = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' LIMIT 1");
  const g2 = q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' AND lg_GROSSISTE_ID <> '${g}' LIMIT 1`) || g;
  exec("INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED, str_MODE_COMMANDE, dt_COMMANDEE) VALUES"
    + ` ('${S[0]}', '${R[0]}', '${g}', 'is_Process', NOW(), NOW(), NULL, NULL), ('${S[1]}', '${R[1]}', '${g2}', 'auto', NOW(), NOW(), NULL, NULL),`
    + ` ('${S[2]}', '${R[2]}', '${g}', 'commandee', NOW(), NOW(), 'CSV', NOW()), ('${S[3]}', '${R[3]}', '${g}', 'commandee', NOW(), NOW(), 'MANUEL', NOW())`);
  const ligne = (s, f, n, k) => exec("INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID,"
    + " lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)"
    + ` VALUES ('E2E-D17-L${k}', '${s}', '${g}', '${f}', ${n}, ${n * 100}, 150, 100, NOW(), NOW(), 'is_Process', 0)`);
  [[S[0], pA, 1, '1A'], [S[0], pB, 2, '1B'], [S[0], pC, 3, '1C'], [S[0], pD, 4, '1D'], [S[0], pE, 7, '1E'],
    [S[1], pA, 9, '2A'], [S[1], pC, 1, '2C'], [S[2], pB, 5, '3B'], [S[3], pD, 2, '4D'], [S[3], pA, 3, '4A']].forEach((l) => ligne(...l));
  const avant = [S[1], S[2], S[3]].map(lignes);
  ok('Jeu d\'essai : S1 à 5 lignes (A, B, C, D, E), A et C dans une auto, B et D dans des commandées', P.length === 5 && lignes(S[0]).split('|').length === 5);

  const sess = await A.connecter();
  const { p, erreurs } = sess;
  await require('../support/question-nettoyage-suggestion').garder(p);
  let retraits = 0;
  p.on('request', (r) => { if (/retirer-deja-en-suggestion/.test(r.url())) { retraits++; } });
  const ouvrir = async (ref, n) => {
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await p.evaluate((a) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.down('#filtreStatut').setValue(''); Ext.getCmp('rechecher').setValue(a); gr.onRechClick(); }, ref);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(500);
    await p.evaluate((ref) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.onManageDetailsClick(gr, gr.getStore().findExact('str_REF', ref)); }, ref);
    await p.waitForFunction((n) => { const gr = Ext.getCmp('gridpanelSuggestionID'); return gr && gr.isVisible() && !gr.getStore().isLoading() && gr.getStore().getCount() === n; }, n, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await require('../support/question-nettoyage-suggestion').repondre(p);
  };
  const texteBouton = () => p.evaluate(() => Ext.getCmp('btn_deja_en_suggestion').getText());
  const toast = () => p.evaluate(() => Array.from(document.querySelectorAll('[class*=toast]')).map((t) => t.textContent).join(' '));
  /* attend le texte de confirmation, puis la garde de 400 ms du bouton (un clic trop rapide ne vaut pas confirmation) */
  const attendre = async (texte) => { await p.waitForFunction((t) => Ext.getCmp('btn_deja_en_suggestion').getText() === t, texte, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(600); };
  try {
    await ouvrir(R[0], 5);

    /* 1. premier clic : le compte, rien n'est retire */
    await p.click('#btn_deja_en_suggestion');
    await attendre('Retirer 4 produits ?');
    ok('1. Premier clic : « Retirer 4 produits ? », rien n\'est retiré', (await texteBouton()) === 'Retirer 4 produits ?' && retraits === 0 && lignes(S[0]).split('|').length === 5, await texteBouton());

    /* 2. la situation change avant le second clic : refus, rien n'est retire */
    ligne(S[1], pE, 1, '2E');
    await p.waitForTimeout(500);
    await p.click('#btn_deja_en_suggestion');
    await p.waitForTimeout(1500);
    ok('2. Une suggestion a changé entre-temps : refus avec le nouveau nombre, rien n\'est retiré', retraits === 1 && lignes(S[0]).split('|').length === 5 && retirees() === '' && /5 produit\(s\)/.test(await toast()), await toast());

    /* 3. nouveau parcours : retrait */
    await p.waitForTimeout(1000);
    await p.click('#btn_deja_en_suggestion');
    await attendre('Retirer 5 produits ?');
    ok('3. Nouveau premier clic : « Retirer 5 produits ? »', (await texteBouton()) === 'Retirer 5 produits ?', await texteBouton());
    await p.click('#btn_deja_en_suggestion');
    await p.waitForFunction(() => !Ext.getCmp('gridpanelSuggestionID').getStore().isLoading() && Ext.getCmp('gridpanelSuggestionID').getStore().getCount() === 0, null, { timeout: 20000 });
    await p.waitForTimeout(800);
    ok('3. Second clic : S1 vide, la grille aussi', lignes(S[0]) === '', lignes(S[0]));
    const attendu = [[pA, 1], [pB, 2], [pC, 3], [pD, 4], [pE, 7]].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map((l) => l[0] + '=' + l[1] + '=DEJA_EN_SUGGESTION').join('|');
    ok('3. Cinq lignes retirées, quantités d\'origine, motif « déjà en suggestion »', retirees() === attendu, retirees());
    const s2Attendu = (avant[0] + '|' + pE + '=1').split('|').sort().join('|');
    ok('3. Les autres suggestions sont intactes (S2 avec le E ajouté au 2., S3, S4)', lignes(S[1]).split('|').sort().join('|') === s2Attendu && lignes(S[2]) === avant[1] && lignes(S[3]) === avant[2], lignes(S[1]));
    ok('3. Une trace au journal pour S1', q(`SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = '${R[0]}' AND str_DESCRIPTION LIKE '%deja dans une autre suggestion%'`) === '1');

    /* 4. Produits retires : rapprochement et retour de A */
    await p.click('#btn_produits_retires');
    await p.waitForFunction(() => document.querySelectorAll('input[data-retrait]').length > 0, null, { timeout: 15000 });
    const fenetre = await p.evaluate(() => Array.from(document.querySelectorAll('input[data-retrait]')).map((c) => { const tr = c.closest('tr'); const td = tr.querySelectorAll('td');
      return [td[1].querySelector('.vc-cip').textContent.trim(), td[2].textContent.trim(), td[6].textContent.trim()]; }));
    const base = q(`SELECT GROUP_CONCAT(CONCAT(f.int_CIP, '=', r.int_NUMBER) ORDER BY f.int_CIP SEPARATOR '|') FROM t_suggestion_ligne_retiree r JOIN t_famille f ON f.lg_FAMILLE_ID = r.lg_FAMILLE_ID WHERE r.lg_SUGGESTION_ORDER_ID = '${S[0]}'`);
    ok('4. Rapprochement : « Produits retirés » = base (CIP, quantité), motif « Déjà dans une autre suggestion »',
      fenetre.map((l) => l[0] + '=' + l[2]).sort().join('|') === base.split('|').sort().join('|') && fenetre.every((l) => l[1] === 'Déjà dans une autre suggestion'), JSON.stringify(fenetre) + ' / ' + base);
    const cipA = q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${pA}'`);
    await p.evaluate((cip) => { const c = Array.from(document.querySelectorAll('input[data-retrait]')).filter((x) => x.closest('tr').querySelector('.vc-cip').textContent.trim() === cip)[0]; c.setAttribute('data-e2e', 'ramenerA'); }, cipA);
    await p.click('[data-e2e=ramenerA]');
    await p.click('[data-action=ramener]');
    await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 15000 });
    await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.ok.getId()));
    await p.waitForTimeout(1200);
    ok('4. A ramené dans S1 avec sa quantité', lignes(S[0]) === pA + '=1', lignes(S[0]));
    await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /ProduitsRetires/.test(x.$className))[0]; if (w) { w.close(); } });
    await p.waitForTimeout(500);

    /* 6. ergonomie de l'ecran complet (S1, une ligne) */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(1000);
      /* l'ecran est ouvert a cette taille, comme l'utilisateur (sa mise en page se regle a l'ouverture) */
      await ouvrir(R[0], 1);
      /* molette sur le bas de l'ecran, hors de la grille, jusqu'au bout de la page (comme l'utilisateur) */
      await p.mouse.move(45, h - 30);
      for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(150); }
      await p.waitForTimeout(400);
      const e = await p.evaluate(() => Ext.ComponentQuery.query('toolbar[cls~=sugg-barre-bas]')[0].query('button').concat([Ext.getCmp('btn_deja_en_suggestion')]).filter((b) => !b.hidden && b.isVisible()).map((b) => {
        const r = b.getEl().dom.getBoundingClientRect(); const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { id: b.id, r: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], dessus: x ? (x.id || x.className) : null, ok: r.width > 0 && r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight && b.getEl().dom.contains(x) }; }));
      ok(`6. ${w}x${h} : boutons du bas visibles et non recouverts, « Déjà en suggestion » compris`, e.length > 3 && e.every((x) => x.ok) && e.some((x) => x.id === 'btn_deja_en_suggestion'), JSON.stringify(e.filter((x) => !x.ok)));
    }
    await p.setViewportSize({ width: 1366, height: 768 });

    /* 5. suggestion commandee : refus */
    await ouvrir(R[3], 2);
    await p.click('#btn_deja_en_suggestion');
    await attendre('Retirer 1 produit ?');
    ok('5. Suggestion commandée : le compte est proposé (« Retirer 1 produit ? »)', await p.evaluate(() => Ext.getCmp('btn_deja_en_suggestion').getText()) === 'Retirer 1 produit ?', await toast());
    await p.click('#btn_deja_en_suggestion');
    await p.waitForTimeout(1500);
    ok('5. Suggestion commandée : retrait refusé (« déjà commandée »), S4 intacte', /déjà commandée/.test(await toast()) && lignes(S[3]) === avant[2], await toast());

    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/suggestion-deja-1712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    nettoyer();
    ok('Jeu d\'essai, retraits et traces retirés', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${ids})`) === '0'
      && q(`SELECT COUNT(*) FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${ids})`) === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
