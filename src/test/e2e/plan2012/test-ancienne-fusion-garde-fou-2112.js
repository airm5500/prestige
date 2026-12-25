/* PLAN DU 20/12, POINT 2 (CONTRE-VÉRIFICATION CODEX 3, POINT 3.2.1) : ANCIENNE FUSION ET GARDE-FOU.
 *
 * Écran de saisie d'une suggestion : changer de répartiteur pour un grossiste qui a déjà des suggestions propose
 * « Voulez-vous les fusionner » ; « Oui » absorbe ces suggestions dans celle qui est ouverte puis les SUPPRIME (règle
 * d'avant, gardée). Défaut soupçonné : une suggestion commandée directement (statut, date et mode de commande, sans
 * garde-fou hérité) absorbée ne transmet pas sa commande au garde-fou de la cible : ses produits peuvent être
 * recommandés sans avertissement.
 *
 * Parcours réel (vrais clics : liste, « Modifier », liste déroulante du répartiteur, « Oui ») ; jeu d'essai ZZE2E-AF21 :
 *  A : manuelle chez G1, 2 produits ; B : commandée CSV il y a 3 jours chez G2 ; C : commandée « manuel » il y a 6 jours
 *  chez G2 (G2 : grossiste sans autre suggestion, pour ne rien absorber d'autre).
 * Rapprochement : garde-fou de A en base = garde-fou lu par l'écran (route garde-fou, liste) = texte attendu.
 * Cohérence : quantités de A = somme des trois par produit. Bilan : B et C supprimées (règle d'avant), aucune commande
 * créée, aucun mouvement de stock. Cas variés : deux modes, deux dates, un produit commun, quantités > 1.
 * Lancement seul : node src/test/e2e/plan2012/test-ancienne-fusion-garde-fou-2112.js
 */
const A = require('../audits/commun');
const { ok, q, exec } = A;

const M = 'ZZE2E-AF21-';
const id = (k) => M + 'S' + k;
const ref = (k) => M + k;
const TOUS = ['A', 'B', 'C'];
const IDS = TOUS.map((k) => "'" + id(k) + "'").join(',');
const LIB = { CSV: 'CSV', PHARMAML: 'PharmaML', MANUEL: 'manuel' };

function nettoyer() {
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
    + ` DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
    + ` DELETE FROM t_suggestion_fusion WHERE lg_CIBLE_ID IN (${IDS}) OR lg_SOURCE_ID IN (${IDS});`
    + ` DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`);
}
/* entrées « date (mode) » relues de la colonne, en ensemble trié (l'ordre d'absorption n'est pas garanti) */
const entrees = (v) => (v || '').split('\u001e').filter(Boolean).map((e) => { const [d, m] = e.split('\u001f'); return d + ' (' + (LIB[m] || m) + ')'; }).sort();

(async () => {
  nettoyer();
  /* G2 : grossiste actif sans aucune suggestion (l'ancienne fusion absorbe TOUTES celles du grossiste choisi) */
  const G2 = q("SELECT g.lg_GROSSISTE_ID FROM t_grossiste g WHERE g.str_STATUT = 'enable' AND NOT EXISTS (SELECT 1 FROM t_suggestion_order o WHERE o.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID)"
    + " ORDER BY (SELECT COUNT(*) FROM t_famille_grossiste fg WHERE fg.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID) DESC, g.str_LIBELLE LIMIT 1");
  const G1 = q(`SELECT g.lg_GROSSISTE_ID FROM t_grossiste g WHERE g.str_STATUT = 'enable' AND g.lg_GROSSISTE_ID <> '${G2}'`
    + " ORDER BY (SELECT COUNT(*) FROM t_famille_grossiste fg WHERE fg.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID) DESC LIMIT 1");
  const libG2 = q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G2}'`);
  const empl = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${require('../outils/poste').LOGIN}'`);
  const P = q(`SELECT GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID SEPARATOR '|') FROM (SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${empl}'`
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.int_CIP IS NOT NULL AND f.int_CIP <> ''"
    + " ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'af21')) LIMIT 3) x").split('|');
  const SUGG = [['A', G1, 'is_Process', null, null], ['B', G2, 'commandee', 'CSV', 3], ['C', G2, 'commandee', 'MANUEL', 6]];
  SUGG.forEach(([k, g, st, mode, jours], i) => exec('INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED, str_MODE_COMMANDE, dt_COMMANDEE, dt_CLOTURE) VALUES'
    + ` ('${id(k)}', '${ref(k)}', '${g}', '${st}', NOW() - INTERVAL ${i + 1} MINUTE, NOW() - INTERVAL ${i + 1} MINUTE, ${mode ? "'" + mode + "'" : 'NULL'},`
    + ` ${jours ? 'NOW() - INTERVAL ' + jours + ' DAY' : 'NULL'}, ${jours ? 'NOW() - INTERVAL ' + jours + ' DAY' : 'NULL'})`));
  /* A : P0 x2, P1 x3 ; B : P0 x4, P2 x5 ; C : P2 x7 */
  const LIGNES = [['A', 0, 2, 900], ['A', 1, 3, 1200], ['B', 0, 4, 900], ['B', 2, 5, 2500], ['C', 2, 7, 2500]];
  LIGNES.forEach(([k, pi, n, paf], i) => exec('INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID,'
    + ' lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)'
    + ` VALUES ('${M}L${i}', '${id(k)}', '${SUGG.find((s) => s[0] === k)[1]}', '${P[pi]}', ${n}, ${n * paf}, ${paf + 50}, ${paf}, NOW(), NOW(), 'is_Process', 0)`));
  const dateDe = (k) => q(`SELECT DATE_FORMAT(dt_COMMANDEE, '%d/%m/%Y') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id(k)}'`);
  const ATTENDU = [dateDe('B') + ' (CSV)', dateDe('C') + ' (manuel)'].sort();
  const somme = {};
  LIGNES.forEach(([, pi, n]) => { somme[P[pi]] = (somme[P[pi]] || 0) + n; });
  const sommeAttendue = Object.keys(somme).sort().map((f) => f + '=' + somme[f]).join('|');
  const LISTE_P = P.map((x) => "'" + x + "'").join(',');
  const commandesAvant = q('SELECT COUNT(*) FROM t_order');
  const mvtAvant = q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${LISTE_P})`);
  ok('Jeu d\'essai : 3 suggestions, 3 produits, G2 sans autre suggestion', P.length === 3 && G1 && G2
    && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_GROSSISTE_ID = '${G2}'`) === '2', G1 + ' / ' + G2 + ' / ' + P.join(','));
  ok('Précondition : B et C commandées directement, sans garde-fou hérité', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${id('B')}', '${id('C')}')`
    + " AND str_STATUT = 'commandee' AND dt_COMMANDEE IS NOT NULL AND IFNULL(str_DEJA_COMMANDEE, '') = ''") === '2');

  const sess = await A.connecter();
  const { p, erreurs } = sess;
  await require('../support/question-nettoyage-suggestion').garder(p);
  try {
    const GR = "Ext.ComponentQuery.query('i_sugg_manager')[0]";
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await p.click('input[name=suggestion]');
    await p.type('input[name=suggestion]', ref('A'), { delay: 20 });
    await p.waitForTimeout(400);
    await p.keyboard.press('Enter');
    await p.waitForFunction((g) => { const s = eval(g).getStore(); return !s.isLoading() && s.getCount() === 1; }, GR, { timeout: 30000 });
    await p.evaluate((g) => { const gr = eval(g);
      const ic = Array.from(gr.getView().getNode(0).querySelectorAll('.x-grid-cell-modifierLigne .x-action-col-icon')).filter((x) => !x.classList.contains('x-hide-display'))[0];
      ic.setAttribute('data-e2e', 'modifier-A'); }, GR);
    await p.click('[data-e2e="modifier-A"]');
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.isVisible() && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await require('../support/question-nettoyage-suggestion').repondre(p);
    /* répartiteur : liste déroulante, saisie du nom, choix dans la liste */
    const champ = await p.evaluate(() => Ext.getCmp('lg_GROSSISTE_ID').inputEl.dom.id);
    await p.click('#' + champ);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(libG2, { delay: 30 });
    const choix = p.locator('.x-boundlist:visible li', { hasText: libG2 }).first();
    await choix.waitFor({ state: 'visible', timeout: 15000 });
    await choix.click();
    await p.waitForFunction(() => Ext.MessageBox.isVisible() && /fusionner/i.test(Ext.MessageBox.msg.getEl().dom.textContent), null, { timeout: 30000 }).catch(() => {});
    const question = await p.evaluate(() => Ext.MessageBox.msg.getEl().dom.textContent);
    ok('Changement de répartiteur : la fusion est proposée (règle d\'avant)', /fusionner/i.test(question), question);
    /* Codex 21/12 (contre-vérification 4, point 20.2) : l'ancienne fusion absorbe TOUTES les suggestions du grossiste ;
       juste avant « Oui » : grossiste choisi = G2 et G2 ne porte que B, C et A (sinon « Non », rien n'est fusionné) */
    const choisi = await p.evaluate(() => Ext.getCmp('lg_GROSSISTE_ID').getValue());
    const chezG2 = q(`SELECT IFNULL(GROUP_CONCAT(lg_SUGGESTION_ORDER_ID ORDER BY lg_SUGGESTION_ORDER_ID), '') FROM t_suggestion_order WHERE lg_GROSSISTE_ID = '${G2}'`);
    const sur = choisi === G2 && chezG2 === [id('A'), id('B'), id('C')].sort().join(',');
    ok('Précondition éliminatoire : grossiste choisi = G2, et G2 ne porte que les suggestions du test', sur, choisi + ' / ' + chezG2);
    if (!sur) {
      await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.no.getId()));
      throw new Error('précondition non remplie : fusion non lancée');
    }
    const rep = p.waitForResponse((x) => x.url().includes('/suggestion/merge-suggestion'), { timeout: 60000 });
    await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.yes.getId()));
    const r = await rep;
    await p.waitForTimeout(1500);
    ok('Fusion : réponse 2xx', r.status() >= 200 && r.status() < 300, r.status());

    /* rapprochement : base = écran (route du garde-fou, liste) = attendu */
    const base = q(`SELECT IFNULL(str_DEJA_COMMANDEE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('A')}'`);
    ok('Garde-fou de A en base : la date et le mode de B et de C y sont passés', JSON.stringify(entrees(base)) === JSON.stringify(ATTENDU), JSON.stringify(entrees(base)) + ' // ' + JSON.stringify(ATTENDU));
    const lu = await p.evaluate(async (sid) => (await fetch('../api/v1/suggestion/' + encodeURIComponent(sid) + '/garde-fou')).json(), id('A'));
    const contient = (t) => ATTENDU.every((x) => t.indexOf('le ' + x) >= 0) && / — cliquer encore pour commander$/.test(t);
    ok('Garde-fou lu par l\'écran (route garde-fou) : les deux commandes, texte du garde-fou', lu && lu.success === true && contient(lu.texte || ''), JSON.stringify(lu));
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await p.click('input[name=suggestion]');
    await p.fill('input[name=suggestion]', '');
    await p.type('input[name=suggestion]', ref('A'), { delay: 20 });
    await p.waitForTimeout(400);
    await p.keyboard.press('Enter');
    await p.waitForFunction((g) => { const s = eval(g).getStore(); return !s.isLoading() && s.getCount() === 1; }, GR, { timeout: 30000 });
    const liste = await p.evaluate((g) => eval(g).getStore().getAt(0).get('str_GARDE_FOU') || '', GR);
    ok('Liste : garde-fou de A = celui de la route = attendu', liste === (lu && lu.texte) && contient(liste), liste);

    /* cohérence et bilan */
    const qte = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', s) ORDER BY lg_FAMILLE_ID SEPARATOR '|'), '') FROM (SELECT lg_FAMILLE_ID, SUM(int_NUMBER) s`
      + ` FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${id('A')}' GROUP BY lg_FAMILLE_ID) x`);
    ok('Cohérence : quantités de A = somme des trois suggestions par produit', qte === sommeAttendue, qte + ' // ' + sommeAttendue);
    ok('Bilan : B et C absorbées puis supprimées (règle d\'avant), A gardée chez G2', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${id('B')}', '${id('C')}')`) === '0'
      && q(`SELECT lg_GROSSISTE_ID FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('A')}'`) === G2);
    ok('Bilan : aucune commande créée, aucun mouvement de stock', q('SELECT COUNT(*) FROM t_order') === commandesAvant
      && q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${LISTE_P})`) === mvtAvant);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${IDS})`) === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
