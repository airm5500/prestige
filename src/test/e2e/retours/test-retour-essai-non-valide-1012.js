/* Retour fournisseur du 10/12 (providence, BL R40243437) : un retour seulement commence, jamais valide ni mis en
 * attente, reservait les boites du BL (« 3 recue(s), 3 deja retournee(s) par d'autres retours ») et restait en base.
 * Par l'ecran « Retours fournisseurs » (clics de l'utilisateur) :
 *  - « Retour » sur un retour qui porte un produit demande « Abandonner ce retour ? » dans la barre, sans fenetre :
 *    Non : on reste sur la vue ; Oui : on quitte et rien n'est garde en base ; quitter par un autre menu le retire aussi ;
 *  - le bouton « Valider le retour » est vert ;
 *  - un retour en saisie laisse par un autre poste ne compte plus dans le plafond de la ligne de BL ;
 *  - seuls les retours valides ou en attente de validation comptent ; un retour abandonne ne compte pas ;
 *  - le plafond est reverifie a la mise en attente et a la validation ;
 *  - le message ne dit plus « deja retournee(s) » ;
 *  - une saisie sans activite depuis 24 h est retiree a la creation d'un retour ; une saisie plus recente et un retour
 *    envoye au grossiste sont gardes ; un retour des manquants (boites jamais recues) ne compte pas dans le plafond.
 * Donnees d'essai (prefixe E2E-RN-) retirees a la fin ; aucun retour n'est valide, le stock ne bouge pas.
 * Lancement seul : node src/test/e2e/retours/test-retour-essai-non-valide-1012.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const M = 'E2E-RN-';
const REF = 'E2ERN' + String(Date.now()).slice(-5);
const RECU = 3;
const [P, CIP, G1] = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.lg_GROSSISTE_ID) FROM t_famille f"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_PAF > 0 AND f.int_PRICE > 0 AND s.int_NUMBER_AVAILABLE BETWEEN 10 AND 50"
  + " AND f.lg_GROSSISTE_ID IS NOT NULL AND LENGTH(f.int_CIP) >= 6 ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET 9").split('|');
const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MOTIF = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1');
const BL = M + 'BL', LIGNE = BL + '-D', ORDRE = M + 'O';
const stock = () => q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable'`);

function retirer() {
  const rets = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_RETOUR_FRS_ID, "'")), "''") FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID = '${BL}'`
    + ` OR lg_RETOUR_FRS_ID LIKE '${M}%' OR lg_RETOUR_FRS_ID IN (SELECT d.lg_RETOUR_FRS_ID FROM t_retour_fournisseur_detail d WHERE d.bonLivraisonDetail_id = '${LIGNE}')`);
  exec(`DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${rets});`
    + `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${rets}); DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${rets});`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}';`
    + `DELETE FROM t_order WHERE lg_ORDER_ID = '${ORDRE}';`);
}
/* BL entre en stock (is_Closed), une ligne du produit : RECU boites recues */
function bon() {
  const [paf, prix, zone] = q(`SELECT CONCAT_WS('|', int_PAF, int_PRICE, IFNULL(lg_ZONE_GEO_ID, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${P}'`).split('|');
  const quand = 'NOW() - INTERVAL 2 HOUR';
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` VALUES ('${ORDRE}', '${ORDRE}', 1, '${G1}', '${ADMIN}', 'is_Closed', ${quand}, ${quand}, 0, 0, 0);`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${BL}', '${REF}', ${quand}, ${RECU * paf}, 0, ${RECU * paf}, '${ORDRE}', 'is_Closed', ${quand}, ${quand}, '${ADMIN}');`
    + `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT)`
    + ` VALUES ('${LIGNE}', '${G1}', '${P}', '${BL}', ${RECU}, 0, ${RECU}, ${prix}, ${prix}, ${paf}, ${paf}, ${zone ? `'${zone}'` : 'NULL'}, 'is_Closed', ${quand}, ${quand}, 0);`);
}
/* retour pose en base, comme le laisse un autre poste : etat, quantite, date (expression SQL), envoi PharmaML */
function retourAutrePoste(x, statut, qte, quand, pml, manquants) {
  const id = M + x;
  exec(`INSERT INTO t_retour_fournisseur (lg_RETOUR_FRS_ID, str_REF_RETOUR_FRS, lg_BON_LIVRAISON_ID, lg_GROSSISTE_ID, lg_USER_ID, dt_DATE, str_REPONSE_FRS, str_COMMENTAIRE, str_STATUT, dt_CREATED, dt_UPDATED, dl_AMOUNT, str_PML_STATUT, bool_SANS_SORTIE_STOCK)`
    + ` VALUES ('${id}', '${('RN' + x + REF).slice(0, 20)}', '${BL}', '${G1}', '${ADMIN}', ${quand}, '', '', '${statut}', ${quand}, ${quand}, 0, ${pml ? `'${pml}'` : 'NULL'}, ${manquants ? 1 : 0});`
    + `INSERT INTO t_retour_fournisseur_detail (lg_RETOUR_FRS_DETAIL, lg_RETOUR_FRS_ID, lg_FAMILLE_ID, lg_MOTIF_RETOUR, int_NUMBER_RETURN, int_STOCK, str_STATUT, dt_CREATED, dt_UPDATED, int_NUMBER_ANSWER, int_PAF, bonLivraisonDetail_id)`
    + ` VALUES ('${id}-D', '${id}', '${P}', '${MOTIF}', ${qte}, 0, 'is_Process', ${quand}, ${quand}, 0, 0, '${LIGNE}');`);
  return id;
}
const etat = (id) => q(`SELECT IFNULL((SELECT str_STATUT FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${id}'), 'absent')`);
/* retours de l'ecran (hors ceux poses par le test) : nombre, etats, boites */
const ecran = () => q(`SELECT CONCAT(COUNT(DISTINCT r.lg_RETOUR_FRS_ID), ' retour(s) ', IFNULL(GROUP_CONCAT(DISTINCT r.str_STATUT), ''), ' ', IFNULL(SUM(d.int_NUMBER_RETURN), 0), ' boite(s)')`
  + ` FROM t_retour_fournisseur r LEFT JOIN t_retour_fournisseur_detail d ON d.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID`
  + ` WHERE r.lg_BON_LIVRAISON_ID = '${BL}' AND r.lg_RETOUR_FRS_ID NOT LIKE '${M}%'`);
const lignesOrphelines = () => q(`SELECT COUNT(*) FROM t_retour_fournisseur_detail d WHERE d.bonLivraisonDetail_id = '${LIGNE}'`
  + ` AND NOT EXISTS (SELECT 1 FROM t_retour_fournisseur r WHERE r.lg_RETOUR_FRS_ID = d.lg_RETOUR_FRS_ID)`);

(async () => {
  retirer();
  ok('Précondition : un produit en stock, un motif de retour', !!P && !!G1 && !!MOTIF, P + ' ' + G1 + ' ' + MOTIF);
  bon();
  const stockAvant = stock();

  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
    const p = await ctx.newPage();
    ctx.on('page', (pop) => { if (pop !== p) { pop.close().catch(() => {}); } });
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    const m = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await m.count()) { await m.click().catch(() => {}); }

    const listeVisible = async () => {
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      await p.waitForTimeout(800);
    };
    /* le menu « Retours fournisseurs » : quitte l'ecran en cours */
    const listeRetours = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('retourfrsmanager', 'Retours fournisseurs', ''));
      await listeVisible();
    };
    const fleche = async (id) => {
      const t = await p.evaluate((x) => Ext.getCmp(x).getEl().down('.x-form-trigger').id, id);
      await p.locator('#' + t).click();
    };
    const fenetre = () => p.evaluate(() => Ext.Msg.isVisible() || Ext.ComponentQuery.query('window').some((w) => w.isVisible() && w.modal));
    /* produit, motif, quantite, Entree ; rend la reponse du serveur */
    const ajouter = async (qte) => {
      await p.waitForFunction(() => !Ext.getCmp('str_NAME').isDisabled(), null, { timeout: 20000 });
      await p.waitForTimeout(800);
      await p.locator('#str_NAME-inputEl').click();
      await p.keyboard.type(CIP, { delay: 40 });
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: CIP }).first().click({ timeout: 15000 });
      await fleche('lg_MOTIF_RETOUR');
      await p.locator('.x-boundlist-item').filter({ visible: true }).first().click();
      await p.locator('#int_QUANTITE-inputEl').fill(String(qte));
      const rep = p.waitForResponse((r) => /retourfournisseur\/(new|add-item)/.test(r.url()), { timeout: 30000 });
      await p.locator('#int_QUANTITE-inputEl').press('Enter');
      const r = await (await rep).json().catch(() => ({}));
      await p.waitForTimeout(800);
      if (await p.evaluate(() => Ext.Msg.isVisible())) { await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } }); }
      return r;
    };
    const nouveauRetour = async () => {
      await listeRetours();
      await p.getByText('NOUVEAU RETOUR', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('lg_BON_LIVRAISON_ID') && Ext.getCmp('lg_BON_LIVRAISON_ID').isVisible(true), null, { timeout: 30000 });
      await p.waitForTimeout(800);
      await p.locator('#lg_BON_LIVRAISON_ID-inputEl').click();
      await p.keyboard.type(REF, { delay: 40 });
      await p.waitForFunction(() => { const s = Ext.getCmp('lg_BON_LIVRAISON_ID').getStore(); return !s.isLoading() && s.getCount() >= 1; }, null, { timeout: 30000 });
      const i = await p.evaluate((x) => Ext.getCmp('lg_BON_LIVRAISON_ID').getStore().findExact('lg_BON_LIVRAISON_ID', x), BL);
      await p.locator('.x-boundlist-item').filter({ visible: true }).nth(i).click();
    };
    /* clic sur un bouton d'etat, puis second clic (confirmation dans le bouton) ; rend la reponse du serveur */
    const confirmer = async (id, route) => {
      await p.locator('#' + id).click();
      await p.waitForTimeout(400);
      const arme = await p.evaluate((x) => Ext.getCmp(x).getText(), id);
      const rep = p.waitForResponse((r) => r.url().includes(route), { timeout: 30000 });
      await p.locator('#' + id).click();
      const r = await (await rep).json().catch(() => ({}));
      await p.waitForTimeout(600);
      return { arme, r, texte: await p.evaluate((x) => { const c = Ext.getCmp(x); return c && !c.isDestroyed ? c.getText() : ''; }, id) };
    };

    /* 0. aucun retour commence : « Retour » revient a la liste au premier clic, comme avant */
    await nouveauRetour();
    await p.locator('#btn_cancel').click();
    await listeVisible();
    ok('Sans retour commencé : « Retour » revient à la liste au premier clic', ecran().startsWith('0 retour'), ecran());

    /* 1. le cas du 10/12 : 3 boites sur 3 recues, puis on quitte sans valider ni mettre en attente */
    await nouveauRetour();
    const r1 = await ajouter(RECU);
    ok('Retour commencé : 3 boîtes sur 3 reçues', r1 && r1.success && ecran() === '1 retour(s) is_Process 3 boite(s)', ecran() + ' ' + JSON.stringify(r1).slice(0, 150));
    const vert = await p.evaluate(() => getComputedStyle(Ext.getCmp('btn_save').getEl().dom).backgroundColor);
    ok('Le bouton « Valider le retour » est vert', vert === 'rgb(46, 125, 50)', vert);
    const question = () => p.evaluate(() => ['retourAbandonQuestion', 'btn_abandon_oui', 'btn_abandon_non', 'btn_cancel'].map((id) => { const c = Ext.getCmp(id); return c && !c.isDestroyed && c.isVisible(true) ? 1 : 0; }).join(''));
    const dansEcran = (id) => p.evaluate((x) => { const c = Ext.getCmp(x); if (!c || c.isDestroyed) { return false; } const r = c.getEl().dom.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight; }, id);
    await p.locator('#btn_cancel').click();
    await p.waitForTimeout(500);
    const texteQuestion = await p.evaluate(() => { const c = Ext.getCmp('retourAbandonQuestion'); return c && !c.isDestroyed ? c.getEl().dom.innerText : '(écran quitté)'; });
    ok('« Retour » sur un retour qui porte un produit : question « Abandonner ce retour ? », Oui et Non, sans fenêtre',
      /Abandonner ce retour/.test(texteQuestion) && (await question()) === '1110' && !(await fenetre()), texteQuestion + ' ' + (await question()));
    ok('La question et ses deux boutons tiennent dans l\'écran', (await dansEcran('btn_abandon_oui')) && (await dansEcran('btn_abandon_non')) && (await dansEcran('retourAbandonQuestion')));
    /* petit ecran (1280x600) : la barre du bas de cet ecran est sous la zone visible (deja avant le 10/12, « Valider »
       et « Retour » compris) et s'atteint en faisant defiler ; apres defilement, la question et ses deux boutons sont
       visibles ensemble et cliquables, sans infobulle par-dessus */
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(1200);
    await p.locator('#btn_abandon_non').scrollIntoViewIfNeeded();
    await p.waitForTimeout(400);
    const petit = (await dansEcran('btn_abandon_oui')) && (await dansEcran('btn_abandon_non')) && (await dansEcran('retourAbandonQuestion'));
    await p.locator('#btn_abandon_non').hover();
    await p.waitForTimeout(1500);
    const cliquable = await p.locator('#btn_abandon_non').click({ trial: true, timeout: 5000 }).then(() => true).catch(() => false);
    ok('Petit ecran 1280x600 : apres defilement, la question et ses boutons sont visibles ensemble et cliquables au survol', petit && cliquable, petit + ' ' + cliquable);
    await p.setViewportSize({ width: 1600, height: 950 });
    await p.waitForTimeout(1200);
    ok('Tant qu\'on n\'a pas répondu, le retour commencé est toujours là', ecran() === '1 retour(s) is_Process 3 boite(s)', ecran());
    if ((await question()) === '1110') { await p.locator('#btn_abandon_non').click(); }
    await p.waitForTimeout(600);
    const resteSurVue = await p.evaluate(() => { const g = Ext.getCmp('gridpanelID'); return !!g && !g.isDestroyed && g.isVisible(true) ? g.getStore().getCount() : -1; });
    ok('Non : on reste sur la vue, la ligne est toujours là, « Retour » revient', resteSurVue === 1 && (await question()) === '0001' && ecran() === '1 retour(s) is_Process 3 boite(s)', resteSurVue + ' ligne(s) ' + (await question()) + ' ' + ecran());
    if (resteSurVue === 1) {
      await p.locator('#btn_cancel').click();
      await p.waitForTimeout(500);
      await p.locator('#btn_abandon_oui').click();
    }
    await listeVisible();
    await p.waitForTimeout(1200);
    ok('Oui : retour à la liste, rien n\'est gardé en base, lignes comprises', ecran().startsWith('0 retour') && lignesOrphelines() === '0', ecran() + ', ' + lignesOrphelines() + ' ligne(s) sans en-tête');

    /* 2. un nouveau retour des 3 boites est accepte (avant : « 3 recue(s), 3 deja retournee(s) par d'autres retours ») */
    await nouveauRetour();
    const r2 = await ajouter(RECU);
    ok('Après un essai non validé, le retour des 3 boîtes est accepté', r2 && r2.success, JSON.stringify(r2).slice(0, 250));

    /* 3. quitter par un autre menu retire aussi le retour commence */
    await listeRetours();
    await p.waitForTimeout(1200);
    ok('Retour quitté par le menu : retiré de la base', ecran().startsWith('0 retour') && lignesOrphelines() === '0', ecran());

    /* 4. saisie laissee par un autre poste (navigateur ferme) : elle ne compte pas dans le plafond */
    /* un retour des manquants en attente (boites jamais recues, sans sortie de stock) ne prend rien non plus */
    const manquants = retourAutrePoste('M', 'is_Waiting', 5, 'NOW()', null, true);
    const autre = retourAutrePoste('A', 'is_Process', RECU, 'NOW()');
    await nouveauRetour();
    const r4 = await ajouter(RECU);
    ok('Une saisie en cours sur un autre poste et un retour des manquants ne réservent pas les boîtes', r4 && r4.success && etat(autre) === 'is_Process' && etat(manquants) === 'is_Waiting', JSON.stringify(r4).slice(0, 250));

    /* 5. l'autre poste met son retour en attente entre-temps : le plafond est reverifie a la mise en attente */
    exec(`UPDATE t_retour_fournisseur SET str_STATUT = 'is_Waiting', dt_ATTENTE = NOW(), lg_USER_ATTENTE = '${ADMIN}' WHERE lg_RETOUR_FRS_ID = '${autre}'`);
    const a5 = await confirmer('btn_attente', 'retourfournisseur/mettre-en-attente');
    ok('Mise en attente : confirmation dans le bouton', /Confirmer/.test(a5.arme), a5.arme);
    ok('Mise en attente refusée : les 3 boîtes sont déjà sur un retour en attente', a5.r && a5.r.success === false && ecran() === '1 retour(s) is_Process 3 boite(s)', ecran() + ' ' + JSON.stringify(a5.r).slice(0, 250));
    ok('Le refus est dit dans le bouton, sans fenêtre, et ne parle pas de boîtes « déjà retournées »',
      /en attente de validation/.test(String(a5.r.msg)) && !/déjà retournée/.test(String(a5.r.msg)) && !(await fenetre()), a5.texte + ' | ' + a5.r.msg);
    await p.waitForTimeout(3000);

    /* 6. meme controle a la validation : rien ne sort du stock */
    const a6 = await confirmer('btn_save', 'validerretourfour');
    ok('Validation refusée pour la même raison, rien ne sort du stock', a6.r && a6.r.success === false && ecran() === '1 retour(s) is_Process 3 boite(s)' && stock() === stockAvant,
      ecran() + ' stock ' + stock() + '/' + stockAvant + ' ' + JSON.stringify(a6.r).slice(0, 250));
    await p.waitForTimeout(3000);

    /* 7. un retour abandonne ne compte pas : la mise en attente passe */
    exec(`UPDATE t_retour_fournisseur SET str_STATUT = 'is_Abandoned' WHERE lg_RETOUR_FRS_ID = '${autre}'`);
    const a7 = await confirmer('btn_attente', 'retourfournisseur/mettre-en-attente');
    ok('Un retour abandonné ne compte pas : mise en attente acceptée', a7.r && a7.r.success === true && ecran() === '1 retour(s) is_Waiting 3 boite(s)', ecran() + ' ' + JSON.stringify(a7.r).slice(0, 250));
    await listeVisible();
    await p.waitForTimeout(1500);
    ok('Un retour mis en attente reste en base quand on quitte l\'écran', ecran() === '1 retour(s) is_Waiting 3 boite(s)', ecran());

    /* 8. saisies de la veille : retirees a la creation d'un retour ; un retour envoye au grossiste est garde.
          Les 3 boites sont en attente : un autre retour d'une boite est refuse, avec le nouveau message. */
    const veille = retourAutrePoste('V', 'is_Process', 1, 'NOW() - INTERVAL 2 DAY');
    const recente = retourAutrePoste('H', 'is_Process', 1, 'NOW() - INTERVAL 13 HOUR');
    const envoye = retourAutrePoste('E', 'is_Process', 1, 'NOW() - INTERVAL 2 DAY', 'ENVOYE');
    const attenteVeille = retourAutrePoste('W', 'is_Refused', 1, 'NOW() - INTERVAL 2 DAY');
    await nouveauRetour();
    const r8 = await ajouter(1);
    ok('Boîtes déjà sur un retour en attente : un autre retour est refusé, rien n\'est créé', r8 && r8.success === false && ecran() === '1 retour(s) is_Waiting 3 boite(s)', ecran() + ' ' + JSON.stringify(r8).slice(0, 250));
    ok('Le message dit où sont les boîtes (retours validés ou en attente), plus « déjà retournée(s) »',
      /3 reçue\(s\), 3 déjà sur d'autres retours validés ou en attente de validation/.test(String(r8.msg)) && !/déjà retournée/.test(String(r8.msg)), r8.msg);
    ok('Saisie sans activité depuis plus de 24 h : retirée de la base', etat(veille) === 'absent' && lignesOrphelines() === '0', etat(veille));
    ok('Saisie vieille de 13 h (écran resté ouvert, garde de nuit) : gardée', etat(recente) === 'is_Process', etat(recente));
    ok('Retour en saisie déjà envoyé au grossiste : gardé', etat(envoye) === 'is_Process', etat(envoye));
    ok('Retour refusé de la veille : gardé', etat(attenteVeille) === 'is_Refused', etat(attenteVeille));
    ok('Le stock n\'a pas bougé', stock() === stockAvant, stock() + '/' + stockAvant);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack + ' ' + err.join(' | '));
  } finally {
    await b.close();
    retirer();
    ok('Données d\'essai retirées', q(`SELECT COUNT(*) FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID = '${BL}' OR lg_RETOUR_FRS_ID LIKE '${M}%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === '0' && lignesOrphelines() === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
