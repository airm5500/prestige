/* PLAN DU 24/12, POINT 2 : LISTE RÉSERVE, RÈGLE « VALEURS FIXES » (mini et maxi tapés).
 * Demande : « une zone à côté de vmj où je peux saisir les 2 valeurs que je veux, mini et maxi ; c'est soit l'un soit
 * l'autre ; par exemple mettre mini et maxi = 1 pour que tous les produits passent par la réserve après une entrée ».
 *
 * Fiches d'essai (marque ZZE2ELRF, retirées), sans vente :
 *   A hors réserve, rayon 0            : coché → 1 / 1 ; entrée de 8 → suggestion « rayon → réserve » de 7 ;
 *   B en réserve, capacité 0, rayon 0, réserve 4 : « Appliquer » → 1 / 1 ; entrée de 12 → 11 ;
 *   C en réserve, 10 / 4, capacité tapée à la main à 6 : la saisie est gardée → 6 / 1 ;
 *   D hors réserve : jamais coché, inchangé ;
 *   E en réserve, 9 / 5, seuil tapé à la main à 1, puis mini = 0 et maxi = 3 essayés avant 1 / 1 : reste 1 / 1.
 * Contrôles à 1280×600, à la souris et au clavier :
 *  - une seule base à la fois : champs mini / maxi désactivés hors « valeurs fixes » ; jours et seuil désactivés dedans ;
 *  - mini > maxi, ou champ vide : refusé, rien n'est proposé, pas de fenêtre ;
 *  - écran = base après « Enregistrer » et après rechargement ; bilan : aucun stock ni mouvement, aucun autre produit ;
 *  - entrée en stock réelle : la suggestion porte A et B, quantités = stock − 1 ; stocks = avant + reçu.
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const F = require('../outils/fiches-essai')('ZZE2ELRF');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = C;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const droits = [privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_TRAITER_RESERVE'), privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_RESERVE')];
const SUF = String(Date.now()).slice(-6), BL = 'ZZE2E-LRF-BL-' + SUF, ORD = 'ZZE2E-LRF-OR-' + SUF, REF = 'ZZE2ELRF' + SUF;
const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
const JEU = { A: { rayon: 0 }, B: { rayon: 0, reserve: 4, enReserve: true, capacite: 0 }, C: { rayon: 3, reserve: 5, enReserve: true, capacite: 10, seuil: 4 },
  D: { rayon: 20 }, E: { rayon: 2, reserve: 1, enReserve: true, capacite: 9, seuil: 5 } };
const ATTENDU = { A: '1|1|1', B: '1|1|1', C: '1|6|1', D: '0|N|N', E: '1|1|1' };
const reglages = () => Object.fromEntries(q("SELECT RIGHT(lg_FAMILLE_ID, 1), CONCAT_WS('|', COALESCE(bool_RESERVE, 0), IFNULL(int_SEUIL_RESERVE, 'N'), IFNULL(int_SEUIL_MINI_RAYON, 'N')) FROM t_famille WHERE lg_FAMILLE_ID LIKE 'ZZE2ELRF-%'")
  .split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')));
const stocks = () => q("SELECT GROUP_CONCAT(CONCAT_WS(':', RIGHT(s.lg_FAMILLE_ID, 1), s.int_NUMBER_AVAILABLE, IFNULL(t.int_NUMBER, '-')) ORDER BY s.lg_FAMILLE_ID) FROM t_famille_stock s LEFT JOIN t_type_stock_famille t"
  + " ON t.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' WHERE s.lg_FAMILLE_ID LIKE 'ZZE2ELRF-%'");
const autres = () => q("SELECT CONCAT_WS('|', COUNT(*), SUM(COALESCE(bool_RESERVE, 0)), SUM(COALESCE(int_SEUIL_RESERVE, 0)), SUM(COALESCE(int_SEUIL_MINI_RAYON, 0))) FROM t_famille WHERE lg_FAMILLE_ID NOT LIKE 'ZZE2ELRF-%'");

function retirer() {
  const s = q("SELECT IFNULL(GROUP_CONCAT(DISTINCT CONCAT('\\'', lg_SUGGESTION_RESERVE_ID, '\\'')), '\\'-\\'') FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID LIKE 'ZZE2ELRF-%'");
  exec(`DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID LIKE 'ZZE2ELRF-%'; DELETE s FROM t_suggestion_reserve s WHERE s.lg_SUGGESTION_RESERVE_ID IN (${s}) AND s.dt_CREATED >= '${debut}'`
    + ` AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID);`
    + ` DELETE e FROM t_etiquette e WHERE e.lg_FAMILLE_ID LIKE 'ZZE2ELRF-%'; DELETE FROM MvtTransaction WHERE pkey = '${BL}'; DELETE FROM notification WHERE entity_ref = '${BL}';`
    + ` DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${REF}%';`
    + ` DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${ORD}';`);
  F.retirer();
  exec(`DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${ORD}';`);
}

(async () => {
  let sess = null;
  try {
    retirer();
    droits.forEach((d) => d.accorder());
    const fiches = {}; for (const [k, o] of Object.entries(JEU)) { fiches[k] = F.creer(k, o); }
    sess = await C.connecter();
    const { p, erreurs } = sess;
    await p.setViewportSize({ width: 1280, height: 600 });
    const G = '#reservemanagerID #ongletListe';
    const charge = () => p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletListe'); return g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    const ouvrir = async () => {
      await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
      const m = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
      await V.ouvrirMenu(p, m[0], m[1]);
      await p.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
      await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').tab.getId()));
      await charge(); await V.cliquer(p, G + ' #lrRecherche');
      await p.keyboard.press('Control+A'); await p.keyboard.type('ZZE2ELRF', { delay: 20 }); await p.keyboard.press('Enter'); await pause(400); await charge();
    };
    const etat = () => p.evaluate((g) => { const c = Ext.ComponentQuery.query(g)[0], d = (s) => { const x = c.down(s); return !x ? 'absent' : x.isDisabled() || x.query && x.query('button').length && x.query('button').every((b) => b.isDisabled()) ? 'off' : 'on'; };
      return { base: c.baseCapacite, mini: d('#lrFixeMini'), maxi: d('#lrFixeMaxi'), jours: d('#lrJours'), seuil: d('#lrSeuil') }; }, G);
    const taper = async (sel, v) => { await V.cliquer(p, G + ' ' + sel); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); if (v !== '') { await p.keyboard.type(String(v), { delay: 30 }); } await pause(300); };
    /* reglage affiche (ecran) d'une fiche : coche|capacite|seuil */
    const ecran = () => p.evaluate((g) => { const c = Ext.ComponentQuery.query(g)[0], s = (v) => (v === null || v === undefined ? 'N' : v);
      return Object.fromEntries(c.getStore().getRange().map((r) => { const l = c.etatLigne(r); return [String(r.get('id')).slice(-1), [l.enReserve ? 1 : 0, s(l.capacite), s(l.seuilMini)].join('|')]; })); }, G);
    const ligne = async (k) => p.locator('#' + await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getView().getEl().id, G) + ' .x-grid-row').filter({ hasText: fiches[k].cip }).first();
    const cocher = async (k) => { await (await ligne(k)).locator('.lr-case').click(); await pause(300); };
    const cellule = async (k, champ, v) => { const n = await p.evaluate(([g, c]) => Ext.ComponentQuery.query(g)[0].headerCt.getGridColumns().findIndex((x) => x.dataIndex === c), [G, champ]);
      await (await ligne(k)).locator('td').nth(n).click(); await pause(250); await p.keyboard.press('Control+A'); await p.keyboard.type(String(v)); await p.keyboard.press('Enter'); await pause(250); };

    await ouvrir();
    ok('Jeu d\'essai : 5 fiches dans la liste', Object.keys(await ecran()).length === 5, JSON.stringify(await ecran()));
    let e = await etat();
    ok('1. Au départ, base VMJ : jours et seuil actifs, mini et maxi présents mais désactivés', JSON.stringify(e) === JSON.stringify({ base: 'VMJ', mini: 'off', maxi: 'off', jours: 'on', seuil: 'on' }), JSON.stringify(e));
    if (e.mini === 'absent') { throw new Error('pas de base « valeurs fixes »'); }
    await V.cliquer(p, G + ' #lrBase button[valeur=FIXE]'); await pause(400);
    e = await etat();
    ok('1. « valeurs fixes » : mini et maxi actifs, jours et choix du seuil désactivés', JSON.stringify(e) === JSON.stringify({ base: 'FIXE', mini: 'on', maxi: 'on', jours: 'off', seuil: 'off' }), JSON.stringify(e));
    await V.cliquer(p, G + ' #lrBase button[valeur=STOCK]'); await pause(300);
    e = await etat();
    ok('1. « stock rayon » : mini et maxi de nouveau désactivés, seuil actif', e.mini === 'off' && e.maxi === 'off' && e.jours === 'off' && e.seuil === 'on', JSON.stringify(e));
    await V.cliquer(p, G + ' #lrBase button[valeur=FIXE]'); await pause(300);
    const barre = await p.evaluate((g) => { const t = Ext.ComponentQuery.query(g + ' #lrRegle')[0]; return t.items.items.filter((c) => c.isVisible() && c.getEl().getWidth() > 0).map((c) => { const r = c.getEl().dom.getBoundingClientRect(); return [c.itemId || c.xtype, Math.round(r.left), Math.round(r.right)]; }); }, G);
    ok('1. Ergonomie 1280×600 : toute la barre de la règle est visible, sans recouvrement', barre.every((x, i) => x[2] <= 1280 && (i === 0 || x[1] >= barre[i - 1][2] - 1)), JSON.stringify(barre));

    /* saisie a la main avant la regle */
    await cellule('C', 'capacite', 6);
    await cellule('E', 'seuilMini', 1);

    /* mini > maxi, puis vide : rien n'est propose */
    await taper('#lrFixeMini', 5); await taper('#lrFixeMaxi', 2);
    await V.cliquer(p, G + ' #lrAppliquer'); await pause(500);
    let v = await p.evaluate((g) => ({ bouton: Ext.ComponentQuery.query(g + ' #lrAppliquer')[0].getText(), invalide: !Ext.ComponentQuery.query(g + ' #lrFixeMini')[0].isValid(), boite: Ext.ComponentQuery.query('messagebox{isVisible()}').length }), G);
    ok('2. Mini 5 > maxi 2 : champ signalé, « Appliquer » n\'applique rien, pas de fenêtre', v.bouton === 'Appliquer' && v.invalide && v.boite === 0 && (await ecran()).B === '1|0|N', JSON.stringify([v, await ecran()]));
    await taper('#lrFixeMini', ''); await V.cliquer(p, G + ' #lrAppliquer'); await pause(300);
    ok('2. Mini vide : rien n\'est appliqué', (await ecran()).B === '1|0|N', JSON.stringify(await ecran()));

    /* 0 / 3 d'abord, puis 1 / 1 : la proposition suit */
    await taper('#lrFixeMini', 0); await taper('#lrFixeMaxi', 3);
    await cocher('A');
    ok('3. Produit sans vente coché : reçoit les valeurs fixes (3 / 0)', (await ecran()).A === '1|3|0', JSON.stringify(await ecran()));
    await taper('#lrFixeMini', 1); await taper('#lrFixeMaxi', 1);
    ok('3. Mini et maxi passés à 1 : le produit coché suit', (await ecran()).A === '1|1|1', JSON.stringify(await ecran()));
    await V.cliquer(p, G + ' #lrAppliquer'); await pause(400);
    const question = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getText(), G + ' #lrAppliquer');
    await V.cliquer(p, G + ' #lrAppliquer');
    await p.waitForFunction((s) => /réglage/.test(Ext.ComponentQuery.query(s)[0].getText()), G + ' #lrAppliquer', { timeout: 30000 });
    let x = await ecran();
    ok('3. « Appliquer » (question dans le bouton) : B, C et E suivent, saisies à la main gardées, D inchangé', /\?/.test(question) && x.A === ATTENDU.A && x.B === ATTENDU.B && x.C === ATTENDU.C && x.E === ATTENDU.E && /^0\|/.test(x.D), JSON.stringify(x));

    const stocksAvant = stocks(), autresAvant = autres(), mvt = q('SELECT COUNT(*) FROM t_mouvement_reserve');
    await V.cliquer(p, G + ' #lrEnregistrer'); await pause(600); await V.cliquer(p, G + ' #lrEnregistrer');
    await p.waitForFunction((s) => /enregistré|refus|Échec/.test(Ext.ComponentQuery.query(s)[0].getText()), G + ' #lrEnregistrer', { timeout: 30000 });
    await charge();
    const enBase = reglages();
    for (const k of Object.keys(JEU)) { ok(`4. Base ${k} : ${ATTENDU[k]}`, enBase[k] === ATTENDU[k], enBase[k]); }
    const rayonReserve = (s) => s.split(',').map((l) => l.replace(/:-$/, ':0')).join();
    ok('4. Bilan : stocks inchangés, aucun mouvement de réserve, aucun autre produit modifié', rayonReserve(stocks()) === rayonReserve(stocksAvant) && q('SELECT COUNT(*) FROM t_mouvement_reserve') === mvt && autres() === autresAvant, stocksAvant + ' / ' + stocks());
    await p.reload(); await ouvrir(); x = await ecran();
    ok('4. Page rechargée : écran = base, ligne par ligne', Object.keys(JEU).every((k) => x[k] === enBase[k]), JSON.stringify(x));

    /* 5. entree en stock reelle */
    exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
      + ` SELECT '${ORD}', '${REF}', 2, f.lg_GROSSISTE_ID, u.lg_USER_ID, 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_user u, t_famille f WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}' AND f.lg_FAMILLE_ID = 'ZZE2ELRF-A';`
      + ` INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
      + ` SELECT '${BL}', '${REF}', CURDATE(), 1000, 0, 1000, '${ORD}', 'enable', NOW(), NOW(), u.lg_USER_ID FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
      + [['A', 8], ['B', 12]].map(([k, n]) => ` INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE,`
        + ` int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK) SELECT '${BL}-D${k}', f.lg_GROSSISTE_ID, f.lg_FAMILLE_ID, '${BL}', ${n}, 0, 0, f.int_PRICE, f.int_PRICE,`
        + ` f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable', NOW(), NOW(), 0, 0, 0 FROM t_famille f WHERE f.lg_FAMILLE_ID = 'ZZE2ELRF-${k}';`).join(''));
    const lib = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'bonlivraisonmanager', true); return [n.parentNode.get('text'), n.get('text')]; });
    await V.ouvrirMenu(p, lib[0], lib[1]);
    await p.waitForFunction((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', bl) >= 0; }, BL, { timeout: 120000 });
    await p.click('#' + await p.evaluate((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], n = g.getView().getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', bl)); n.scrollIntoView();
      const img = n.querySelector('img.x-action-col-0'); img.id = img.id || 'e2e-detail-bl'; return img.id; }, BL));
    await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true), null, { timeout: 120000 }); await pause(1500);
    await V.cliquer(p, '#btn_enterstock');
    if (await V.attendreMessage(p, 'UNITÉS GRATUITES', 8000)) { await V.repondre(p, 'yes'); }
    if (!await V.attendreMessage(p, "Confirmer l'entrée en stock", 20000)) { throw new Error('confirmation absente'); }
    await V.repondre(p, 'yes');
    for (let i = 0; i < 60 && q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) !== 'is_Closed'; i++) { await pause(1000); }
    await pause(3000);
    const apres = Object.fromEntries(stocks().split(',').map((l) => [l[0], l]));
    ok('5. Entrée en stock faite : rayon A 0 + 8, B 0 + 12, réserve inchangée', /^A:8:(0|-)$/.test(apres.A) && apres.B === 'B:12:4', JSON.stringify(apres));
    const sugg = q(`SELECT CONCAT_WS('|', RIGHT(d.lg_FAMILLE_ID, 1), s.str_CATEGORIE, s.str_ORIGINE, d.int_QTE_PROPOSEE) FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID`
      + ` WHERE d.lg_FAMILLE_ID LIKE 'ZZE2ELRF-%' ORDER BY d.lg_FAMILLE_ID`).replace(/\r/g, '').split('\n').join(' ');
    ok('5. Avec mini = maxi = 1, les 2 produits reçus sont suggérés « rayon → réserve » : tout sauf 1 (7 et 11)', sugg === 'A|RESERVE|AUTOMATIQUE|7 B|RESERVE|AUTOMATIQUE|11', sugg);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { retirer(); } catch (e) { ok('Nettoyage sans erreur', false, e.message); }
    droits.forEach((d) => d.reprendre());
    ok('Nettoyage : fiches, bon et suggestions d\'essai retirés', F.restes() === '0' && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === '0', F.restes());
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
