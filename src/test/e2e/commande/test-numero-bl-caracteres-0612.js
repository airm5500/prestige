/* RETOUR DU 06/12/2026, CREATION DE BL : « ne pas autoriser les numeros avec les caracteres speciaux, exemple
 * N°01812420 » ; constat : « impossible de faire des retours fournisseurs plus tard, on retrouve le BL mais les produits
 * ne s'affichent pas a la selection ou a la recherche de produit ».
 *
 * A. Retour fournisseur sur des BL DEJA en base (entres en stock) dont le numero porte un caractere special :
 *    « N°… » (le cas de l'utilisateur), « …&… », « …#… », « …+… », et deux numeros ordinaires (« R7/… » et « BKE-… »,
 *    qui marchaient). Parcours : menu « Retours fournisseurs », « NOUVEAU RETOUR », debut du numero tape dans « N° BL »,
 *    BL clique dans la liste, CIP du produit tape dans « Article » : le produit du BL est propose (rapprochement : la
 *    liste montre le produit du BL en base) ; la recherche par une partie du nom le propose aussi.
 * B. « Créer BL » depuis la commande en cours : « N°01812420 », « BL#12 », « AB&12 », « É123 », « 12'34 » refuses
 *    dans la fenetre (champ signale, rien envoye, aucun BL) ; refus du serveur aussi (API, meme message) ; « R7/45-12 »
 *    accepte (lettres, chiffres et separateurs - / . _ espace) : BL cree.
 * Bilan : aucun BL cree par les refus ; un seul BL pour la creation acceptee. Donnees E2E-BLS retirees a la fin.
 *   BASE=http://localhost:17090/prestige node src/test/e2e/commande/test-numero-bl-caracteres-0612.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
require('../outils/controle-tva-coupe'); /* TVA quelconque : hors sujet ici */
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const M = 'E2E-BLS-';
const SUF = String(Date.now()).slice(-5);
const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const PRODUITS = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.lg_GROSSISTE_ID, f.str_NAME) FROM t_famille f"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_PAF > 0 AND f.int_PRICE > 0 AND s.int_NUMBER_AVAILABLE BETWEEN 10 AND 50"
  + " AND f.lg_GROSSISTE_ID IS NOT NULL AND f.int_CIP REGEXP '^[0-9]{7}$' ORDER BY f.lg_FAMILLE_ID LIMIT 6 OFFSET 21").split('\n').filter(Boolean).map((l) => l.split('|'));
/* numeros de BL deja en base (BL entres en stock) : quatre avec un caractere special, deux ordinaires */
const BLS = [['N°0181' + SUF, true], ['AB&' + SUF, true], ['CD#' + SUF, true], ['EF+' + SUF, true], ['R7/' + SUF, false], ['BKE-' + SUF, false]];
const ids = BLS.map((b, i) => M + 'BL' + i);
const liste = (a) => a.map((x) => `'${x}'`).join(',');
const CMD = M + 'CMD' + SUF;

function retirer() {
  q(`DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN (${liste(ids)}));`
    + ` DELETE FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN (${liste(ids)});`
    + ` DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${liste(ids)}); DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${liste(ids)});`
    + ` DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}O%';`
    + ` DELETE d FROM t_bon_livraison_detail d JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID WHERE b.lg_ORDER_ID LIKE '${M}CMD%';`
    + ` DELETE FROM t_lot WHERE str_REF_LIVRAISON IN (SELECT str_REF_LIVRAISON FROM t_bon_livraison WHERE lg_ORDER_ID LIKE '${M}CMD%') AND lg_FAMILLE_ID IN (SELECT lg_FAMILLE_ID FROM t_order_detail WHERE lg_ORDER_ID LIKE '${M}CMD%');`
    + ` DELETE FROM t_warehouse WHERE str_REF_LIVRAISON IN (SELECT str_REF_LIVRAISON FROM t_bon_livraison WHERE lg_ORDER_ID LIKE '${M}CMD%') AND lg_FAMILLE_ID IN (SELECT lg_FAMILLE_ID FROM t_order_detail WHERE lg_ORDER_ID LIKE '${M}CMD%');`
    + ` DELETE FROM notification WHERE entity_ref IN (SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_ORDER_ID LIKE '${M}CMD%');`
    + ` DELETE FROM t_bon_livraison WHERE lg_ORDER_ID LIKE '${M}CMD%'; DELETE FROM t_order_detail WHERE lg_ORDER_ID LIKE '${M}CMD%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}CMD%';`);
}
/* BL entre en stock (is_Closed), une ligne du produit P (6 boites) */
function bon(i) {
  const P = PRODUITS[i];
  const [paf, prix, zone] = q(`SELECT CONCAT_WS('|', int_PAF, int_PRICE, IFNULL(lg_ZONE_GEO_ID, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${P[0]}'`).split('|');
  const o = M + 'O' + i, b = ids[i], ref = BLS[i][0].replace(/'/g, "''");
  q(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` VALUES ('${o}', '${o}', 1, '${P[2]}', '${ADMIN}', 'is_Closed', NOW() - INTERVAL 2 HOUR, NOW() - INTERVAL 2 HOUR, 0, 0, 0);`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${b}', '${ref}', NOW() - INTERVAL 2 HOUR, ${6 * paf}, 0, ${6 * paf}, '${o}', 'is_Closed', NOW() - INTERVAL 2 HOUR, NOW() - INTERVAL 2 HOUR, '${ADMIN}');`
    + `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT)`
    + ` VALUES ('${b}-D', '${P[2]}', '${P[0]}', '${b}', 6, 0, 6, ${prix}, ${prix}, ${paf}, ${paf}, ${zone ? `'${zone}'` : 'NULL'}, 'is_Closed', NOW() - INTERVAL 2 HOUR, NOW() - INTERVAL 2 HOUR, 0);`);
}

(async () => {
  retirer();
  ok('Précondition : six produits en stock', PRODUITS.length === 6, PRODUITS.length);
  BLS.forEach((b, i) => bon(i));
  ok('Base : les six BL relus avec leur numéro exact (« N° » compris)', BLS.every((b, i) => q(`SELECT str_REF_LIVRAISON FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${ids[i]}'`) === b[0]),
    ids.map((x) => q(`SELECT str_REF_LIVRAISON FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${x}'`)).join(' '));
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    ctx.on('page', (pop) => { if (pop !== p) { pop.close().catch(() => {}); } });
    p.on('pageerror', (e) => erreurs.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* ================= A. retour fournisseur ================= */
    for (let i = 0; i < BLS.length; i++) {
      const [ref, special] = BLS[i], P = PRODUITS[i];
      await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Retour fournisseur');
      await p.waitForTimeout(800);
      await p.waitForFunction(() => Ext.ComponentQuery.query('retourfrsmanager').some((x) => x.isVisible(true)), null, { timeout: 60000 });
      await p.waitForTimeout(600);
      await p.locator('.x-btn-inner:visible').filter({ hasText: /^\s*NOUVEAU RETOUR\s*$/i }).first().click();
      await p.waitForFunction(() => Ext.getCmp('lg_BON_LIVRAISON_ID') && Ext.getCmp('lg_BON_LIVRAISON_ID').isVisible(true), null, { timeout: 30000 });
      await p.waitForTimeout(800);
      await p.locator('#lg_BON_LIVRAISON_ID-inputEl').click();
      /* fin du numero tapee (chiffres) pour les BL pairs, debut (caractere special compris) pour les impairs : la liste
         cherche « contient » */
      await p.keyboard.type(i % 2 ? ref.slice(0, 4) : ref.slice(-6), { delay: 40 });
      const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: ref }).first();
      const trouve = await item.waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
      ok(`A. « ${ref} » : le BL est retrouvé dans la liste « N° BL » (${i % 2 ? 'début' : 'fin'} du numéro tapé)`, trouve);
      if (!trouve) { await p.keyboard.press('Escape'); continue; }
      const rep = p.waitForResponse((r) => r.url().includes('RetourFourData'), { timeout: 30000 });
      rep.catch(() => {});
      await item.click();
      const r0 = await rep.catch(() => null);
      const j0 = r0 ? await r0.json().catch(() => ({})) : {};
      ok(`A. « ${ref} » : produits du BL chargés au choix du BL (1 ligne = base)`, j0.total === 1 && (j0.results || [])[0] && j0.results[0].lg_FAMILLE_ID === P[0], JSON.stringify(j0).slice(0, 200));
      await p.waitForFunction(() => !Ext.getCmp('str_NAME').isDisabled(), null, { timeout: 20000 });
      await p.waitForTimeout(800);
      await p.locator('#str_NAME-inputEl').click();
      await p.keyboard.type(P[1], { delay: 40 });
      const prod = await p.locator('.x-boundlist-item').filter({ visible: true, hasText: P[1] }).first().waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
      ok(`A. « ${ref} »${special ? ' (caractère spécial)' : ''} : le CIP tapé propose le produit du BL`, prod);
      await p.keyboard.press('Control+A');
      const nom = P[3].slice(0, 6);
      await p.keyboard.type(nom, { delay: 40 });
      const prod2 = await p.locator('.x-boundlist-item').filter({ visible: true, hasText: P[1] }).first().waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
      ok(`A. « ${ref} » : une partie du nom propose le produit du BL`, prod2);
      await p.keyboard.press('Escape');
    }
    ok('A. Aucun retour enregistré par le parcours', q(`SELECT COUNT(*) FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN (${liste(ids)})`) === '0');

    /* ================= B. « Créer BL » ================= */
    const G = PRODUITS[0][2];
    q("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
      + ` VALUES ('${CMD}', '${CMD}', 1, '${G}', '${ADMIN}', 'is_Process', NOW(), NOW(), 2000, 0, 0);`
      + "INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)"
      + ` VALUES ('${CMD}-0', '${CMD}', '${PRODUITS[0][0]}', '${G}', 2, 2000, 1000, 2000, 1000, 2000, 'is_Process', NOW(), NOW())`);
    const blsCmd = () => q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}'`);
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Commande en cours');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_order_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const champ = p.locator('#rechecher-inputEl');
    await champ.click(); await champ.fill(''); await p.keyboard.type(CMD, { delay: 15 }); await p.keyboard.press('Enter');
    const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: CMD }).first();
    await ligne.waitFor({ timeout: 30000 });
    await ligne.locator('img[data-qtip="Modifier"]').click();
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelID'); return g && g.isVisible() && !g.getStore().isLoading() && g.getStore().getCount() === 1; }, null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.locator('#' + await p.evaluate(() => Ext.getCmp('btn_creerbl').btnEl.dom.id)).click();
    await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true), null, { timeout: 20000 });
    await p.waitForTimeout(1000);
    const envois = [];
    p.on('request', (r) => { if (r.url().includes('commande/creerbl')) { envois.push(r.postData() || ''); } });
    const saisir = async (id, v) => { await p.locator('#' + id + '-inputEl').click(); await p.locator('#' + id + '-inputEl').fill(''); await p.keyboard.type(v, { delay: 10 }); };
    const jour = (() => { const j = new Date(); return String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear(); })();
    await saisir('dt_DATE_LIVRAISON', jour);
    await saisir('int_MHT', '2000');
    await saisir('int_TVA', '0');
    for (const ref of ['N°01812420', 'BL#12' + SUF.slice(0, 2), 'AB&12', 'É123', "12'34"]) {
      const n0 = envois.length;
      await saisir('str_REF_LIVRAISON', ref);
      await p.locator('#fenetreCreerBl').getByText('Enregistrer', { exact: true }).click();
      await p.waitForTimeout(1500);
      if (await p.evaluate(() => Ext.Msg.isVisible())) { await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=yes]') || Ext.Msg.down('button[itemId=ok]'); if (x && x.isVisible()) { x.btnEl.dom.click(); } }); await p.waitForTimeout(1500); }
      const e = await p.evaluate(() => { const c = Ext.getCmp('str_REF_LIVRAISON'), w = Ext.getCmp('fenetreCreerBl');
        return { erreur: c && c.getActiveError ? c.getActiveError() : '', fenetre: !!w && w.isVisible(true) }; });
      const bls = blsCmd();
      ok(`B. « ${ref} » refusé dans la fenêtre : champ signalé, rien envoyé, aucun BL, fenêtre gardée`,
        /caract/i.test(e.erreur) && envois.length === n0 && bls === '0' && e.fenetre, JSON.stringify({ e: e.erreur, envois: envois.length - n0, bl: bls,
          ref: q(`SELECT IFNULL(MAX(str_REF_LIVRAISON), '') FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}'`) }));
      if (!e.fenetre) { break; }
    }
    /* refus du serveur (un poste qui n'aurait pas l'ecran a jour) */
    const api = await p.evaluate(async (c) => { const r = await fetch('../api/v1/commande/creerbl', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refParent: c, ref: 'N°01812420', dtStart: new Date().toISOString().slice(0, 10), value: 2000, valueTwo: 0 }) }); return r.json().catch(() => ({})); }, CMD);
    ok('B. Serveur : « N°01812420 » refusé (code NUMERO_BL_CARACTERES), aucun BL', api.success === false && api.code === 'NUMERO_BL_CARACTERES' && /caract/i.test(api.msg) && blsCmd() === '0', JSON.stringify(api));
    /* numero ordinaire avec separateurs : accepte (si l'ancien code a deja cree un BL, ce cas n'a plus d'objet) */
    if (blsCmd() !== '0' || !(await p.evaluate(() => { const w = Ext.getCmp('fenetreCreerBl'); return !!w && w.isVisible(true); }))) {
      throw new Error('BL déjà créé avec un numéro refusable : ' + q(`SELECT IFNULL(MAX(str_REF_LIVRAISON), '') FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}'`));
    }
    const bon2 = 'R7/45-12' + SUF.slice(0, 2);
    await saisir('str_REF_LIVRAISON', bon2);
    const rep = p.waitForResponse((r) => r.url().includes('commande/creerbl'), { timeout: 30000 });
    rep.catch(() => {});
    await p.locator('#fenetreCreerBl').getByText('Enregistrer', { exact: true }).click();
    await p.waitForTimeout(1200);
    if (await p.evaluate(() => Ext.Msg.isVisible())) { await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=yes]'); if (x && x.isVisible()) { x.btnEl.dom.click(); } }); }
    const rr = await (await rep).json().catch(() => ({}));
    await p.waitForTimeout(1500);
    ok(`B. « ${bon2} » (lettres, chiffres, / et -) accepté : un BL créé au bon numéro`, rr.success === true && blsCmd() === '1'
      && q(`SELECT str_REF_LIVRAISON FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}'`) === bon2.toUpperCase(), JSON.stringify(rr).slice(0, 200));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e && e.stack);
  } finally {
    await b.close().catch(() => {});
    retirer();
    ok('Données d\'essai retirées', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${liste(ids)}) OR lg_ORDER_ID LIKE '${M}CMD%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID LIKE '${M}%'`) === '0');
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' en echec' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
