/* DEMANDE DU 24/12, FRAIS D'EXPEDITION : ENCHAINEMENTS LENTS OU REPETES (points de la contre-verification Codex).
 *  1. « Créer BL », la lecture de la case du grossiste met 4 s : « Enregistrer » aussitot ; aucune question d'ecart ni
 *     creation avant le message des frais obligatoires ;
 *  2. detail du BL, meme lenteur : « ENTREE EN STOCK » aussitot ; aucune fenetre, message a cote du champ ;
 *  3. frais tapes puis clic direct sur « ENTREE EN STOCK » (sortie du champ) : un seul enregistrement, puis la question
 *     habituelle ;
 *  4. premier envoi refuse, valeur corrigee pendant l'attente : la bonne valeur part et l'enchainement continue ;
 *  5. frais corriges (3 200 puis 2 000), BL supprime : la commande rouverte propose 2 000, pas 3 200 ;
 *  6. serveur : aucun champ de la requete ne contourne l'obligation ; TTC au-dela de l'entier refuse ;
 *  7. entree en stock en lot : BL sans frais refuse, avec la raison.
 *  8. frais ecrits mais reponse perdue, retour a l'ancienne valeur : elle est renvoyee, la base suit l'ecran ;
 *  9. frais repris de la commande, superieurs au HT : refuses comme des frais saisis.
 * 10. BL encore ouvert deja regle en partie : le reste a payer suit les frais corriges.
 * Donnees marquees ZZE2E, retirees ; aucune entree en stock n'est attendue (si le serveur en laisse passer une, le test
 * echoue et la defait).
 * Lancement seul : node src/test/e2e/frais/test-frais-expedition-enchainements-2412.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
require('../outils/controle-tva-coupe'); /* TVA quelconque : hors sujet ici */
const vues = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const M = 'ZZE2E' + String(Date.now()).slice(-5) + 'E', DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const [G, F, PAF, PRIX] = q("SELECT f.lg_GROSSISTE_ID, f.lg_FAMILLE_ID, f.int_PAF, f.int_PRICE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable' WHERE f.str_STATUT = 'enable' AND f.int_PAF > 100 AND f.bool_RESERVE = 0 AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1 ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET 31").split('\t');
const REGLAGE0 = q(`SELECT bool_FRAIS_EXPEDITION FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const HT = 7 * Number(PAF), stock = () => q(`SELECT CONCAT(int_NUMBER, ',', int_NUMBER_AVAILABLE) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${F}' AND lg_EMPLACEMENT_ID = '1'`), STOCK0 = stock();
const cmd = (k) => M + '-' + k, ref = (k) => M + k;
const bl = (k) => { const l = q(`SELECT lg_BON_LIVRAISON_ID, int_MHT, int_FRAIS_EXPEDITION, int_HTTC, str_STATUT FROM t_bon_livraison WHERE lg_ORDER_ID = '${cmd(k)}'`).split('\t'); return { id: l[0], ht: Number(l[1]), frais: Number(l[2]), ttc: Number(l[3]), statut: l[4] }; };
function commande(k) {
  q(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) SELECT '${cmd(k)}', '${cmd(k)}', 1, '${G}', lg_USER_ID, 'is_Process', NOW(), NOW(), ${HT}, 0, 0 FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
  q(`INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${cmd(k)}-0', '${cmd(k)}', '${F}', '${G}', 7, ${HT}, ${PAF}, ${PRIX}, ${PAF}, ${PRIX}, 'is_Process', NOW(), NOW())`);
}
function retirer() {
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID LIKE '${M}-%'`);
  const reglements = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", reglement_id, "'")), "''") FROM reglement_fournisseur_bl WHERE bl_id IN (${ids})`);
  for (const o of [`DELETE FROM reglement_fournisseur_bl WHERE bl_id IN (${ids})`, `DELETE FROM reglement_fournisseur WHERE id IN (${reglements})`,
    `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND str_DETAIL LIKE '%${M}%'`,
    `DELETE FROM HMvtProduit WHERE pkey IN (SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${ids}))`, `DELETE FROM MvtTransaction WHERE pkey IN (${ids})`,
    `DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON LIKE '${M}%'`,
    `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON LIKE '${M}%'`, `DELETE FROM t_lot WHERE str_REF_LIVRAISON LIKE '${M}%'`,
    `UPDATE t_famille_stock SET int_NUMBER = ${STOCK0.split(',')[0]}, int_NUMBER_AVAILABLE = ${STOCK0.split(',')[1]} WHERE lg_FAMILLE_ID = '${F}' AND lg_EMPLACEMENT_ID = '1' AND CONCAT(int_NUMBER, ',', int_NUMBER_AVAILABLE) <> '${STOCK0}'`,
    `DELETE FROM notification WHERE entity_ref IN (${ids})`, `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND (str_DESCRIPTION LIKE '%${M}%' OR str_TYPE_LOG IN (${ids}))`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${ids})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${ids})`,
    `DELETE FROM t_order_detail WHERE lg_ORDER_ID LIKE '${M}-%'`, `DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}-%'`,
    `UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ${REGLAGE0} WHERE lg_GROSSISTE_ID = '${G}'`]) { try { q(o); } catch (e) { console.log('nettoyage : ' + e.message); } }
}
(async () => {
  let b; const err = [];
  try {
    ['V', 'W', 'X', 'Y', 'Z'].forEach(commande);
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await vues.connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await p.waitForTimeout(1000);
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }
    const api = (m, u, c) => p.evaluate(async ([a, x, y]) => { const r = await fetch('../api/v1/commande/' + x, { method: a, headers: { 'Content-Type': 'application/json' }, body: y ? JSON.stringify(y) : undefined }); return r.json().catch(() => ({ http: r.status })); }, [m, u, c]);
    const jour = q("SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')"), iso = jour.split('/').reverse().join('-');
    /* BL sans frais, comme ceux d'avant la demande : case decochee a la creation, puis cochee */
    q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = 0 WHERE lg_GROSSISTE_ID = '${G}'`);
    for (const k of ['W', 'X', 'Y']) { await api('POST', 'creerbl', { refParent: cmd(k), ref: ref(k), dtStart: iso, value: HT, valueTwo: 0 }); }
    q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = 1 WHERE lg_GROSSISTE_ID = '${G}'`);
    ok('Préparation : 3 BL sans frais, case cochée ensuite', ['W', 'X', 'Y'].every((k) => bl(k).id && bl(k).ht === HT && bl(k).frais === 0));
    const boite = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').map((x) => x.el.dom.textContent).join(' | '));
    const lent = /\/frais-expedition(\?|$)/; let ralentis = 0;
    const ralentir = () => p.route(lent, async (r) => { if (r.request().method() === 'GET') { ralentis++; await new Promise((s) => setTimeout(s, 4000)); } await r.continue(); });

    /* 1. creation */
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Commande en cours');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await p.locator('#rechecher-inputEl').click(); await p.keyboard.type(cmd('V')); await p.keyboard.press('Enter');
    const l = p.locator('.x-grid-row').filter({ visible: true, hasText: cmd('V') }).first(); await l.waitFor({ timeout: 30000 }); await p.waitForTimeout(500);
    let posts = 0; p.on('request', (r) => { if (r.url().includes('commande/creerbl')) { posts++; } });
    await ralentir();
    await l.locator('img[data-qtip^="Créer le bon"]').click();
    await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true)); await p.waitForTimeout(400);
    for (const [id, v] of [['str_REF_LIVRAISON', ref('V')], ['dt_DATE_LIVRAISON', jour], ['int_MHT', HT + 500], ['int_TVA', 0]]) { await p.locator('#' + id + '-inputEl').fill(String(v)); }
    await p.locator('#int_TVA-inputEl').press('Tab');
    await p.locator('#fenetreCreerBl .x-btn').filter({ hasText: 'Enregistrer' }).click();
    await p.waitForTimeout(800);
    const tot = await boite();
    await p.waitForTimeout(4500);
    const apres = await p.evaluate(() => Ext.getCmp('infoFraisBl') ? Ext.getCmp('infoFraisBl').getEl().dom.innerText : '');
    ok('1. Création, lecture lente : aucune question ni création avant le message des frais obligatoires', !tot && !(await boite()) && posts === 0 && /obligatoires/.test(apres), JSON.stringify([tot, posts, apres]));
    if (await boite()) { await vues.repondre(p, 'no'); }
    await p.unroute(lent);
    await p.locator('#fenetreCreerBl .x-btn').filter({ hasText: 'Annuler' }).click().catch(() => {});

    const detail = async (k, attendreChamp) => {
      const id = bl(k).id;
      await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', await p.evaluate(() => Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'bonlivraisonmanager', true).get('text')));
      await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', x) >= 0; }, id, { timeout: 60000 });
      await p.waitForTimeout(400);
      await p.evaluate((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], n = g.getView().getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', x)); n.scrollIntoView(); n.querySelector('img.x-action-col-0').setAttribute('data-e2e', 'd'); }, id);
      await p.click('[data-e2e=d]');
      await p.waitForFunction((c) => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true) && (!c || Ext.getCmp('fraisExpeditionBon').isVisible(true)), attendreChamp, { timeout: 60000 });
      await p.waitForTimeout(300);
    };
    const infoBon = () => p.evaluate(() => Ext.getCmp('infoFraisBon').getEl() ? Ext.getCmp('infoFraisBon').getEl().dom.innerText : '');
    /* 2. detail, lecture lente */
    await ralentir();
    await detail('W', false);
    await p.locator('#btn_enterstock').click(); await p.waitForTimeout(900);
    const tot2 = await boite(); await p.waitForTimeout(4200);
    ok('2. Entrée, lecture lente : aucune fenêtre, message à côté du champ', !tot2 && !(await boite()) && /obligatoires/.test(await infoBon()), JSON.stringify([tot2, await infoBon()]));
    if (await boite()) { await vues.repondre(p, 'no'); }
    await p.unroute(lent);
    /* 3. frappe puis clic direct */
    let puts = []; p.on('request', (r) => { if (r.method() === 'PUT' && lent.test(r.url())) { puts.push(r.postData()); } });
    await detail('X', true);
    await p.locator('#fraisExpeditionBon-inputEl').click(); await p.keyboard.type('3200');
    await p.locator('#btn_enterstock').click();
    const ug = await vues.attendreMessage(p, 'UNITÉS GRATUITES', 8000);
    ok('3. Frappe puis clic direct : un seul enregistrement, HT + 3 200, puis la question habituelle', !!ug && puts.length === 1 && bl('X').frais === 3200 && bl('X').ht === HT + 3200, JSON.stringify([puts, bl('X')]));
    if (await boite()) { await vues.repondre(p, 'no'); }
    /* 4. premier envoi refuse, correction pendant l'attente */
    await detail('Y', true);
    puts = [];
    await p.route(lent, async (r) => { if (r.request().method() === 'PUT' && /900/.test(r.request().postData())) { await new Promise((s) => setTimeout(s, 2500)); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":false,"msg":"refus d\'essai"}' }); } else { await r.continue(); } });
    await p.locator('#fraisExpeditionBon-inputEl').click(); await p.keyboard.type('900'); await p.keyboard.press('Enter');
    await p.locator('#fraisExpeditionBon-inputEl').fill('800');
    await p.locator('#btn_enterstock').click();
    const ug4 = await vues.attendreMessage(p, 'UNITÉS GRATUITES', 9000);
    ok('4. Envoi refusé, valeur corrigée entre-temps : 800 enregistrés, l\'enchaînement continue', !!ug4 && bl('Y').frais === 800 && bl('Y').ht === HT + 800, JSON.stringify([puts, bl('Y'), await infoBon()]));
    if (await boite()) { await vues.repondre(p, 'no'); }
    await p.unroute(lent);
    /* 8. frais enregistres mais reponse perdue, retour a l'ancienne valeur pendant l'attente (seconde relecture Codex) */
    await detail('Y', true);
    puts = [];
    await p.route(lent, async (r) => { if (r.request().method() === 'PUT' && /900/.test(r.request().postData())) { await r.fetch(); await new Promise((s) => setTimeout(s, 2500)); await r.abort(); } else { await r.continue(); } });
    await p.locator('#fraisExpeditionBon-inputEl').fill('900'); await p.locator('#fraisExpeditionBon-inputEl').press('Enter');
    await p.waitForTimeout(700);
    const ecrit = bl('Y').frais;
    await p.locator('#fraisExpeditionBon-inputEl').fill('800');
    await p.locator('#btn_enterstock').click();
    const ug8 = await vues.attendreMessage(p, 'UNITÉS GRATUITES', 9000);
    ok('8. Réponse perdue après écriture (900), retour à 800 : la base porte 800 avant la suite', ecrit === 900 && !!ug8 && bl('Y').frais === 800 && bl('Y').ht === HT + 800, JSON.stringify([ecrit, puts, bl('Y')]));
    if (await boite()) { await vues.repondre(p, 'no'); }
    await p.unroute(lent);
    /* 10. BL encore ouvert deja regle en partie (aucun ecran ne le propose, l'API l'accepte), puis frais corriges */
    const reste = () => q(`SELECT CONCAT_WS('|', int_HTTC, int_MONTANT_REGLE, int_MONTANT_RESTANT, STATUS) FROM t_bon_livraison WHERE lg_ORDER_ID = '${cmd('Y')}'`);
    const r10 = await api('POST', '../etat-control-bon/reglement', { bons: [bl('Y').id], statut: 'REGLE EN PARTIE', date: iso, montantRegle: 5000 }), avant10 = reste();
    const corriger = async (frais) => { await api('PUT', `bons/${bl('Y').id}/frais-expedition`, { frais }); return reste(); };
    const apres10 = await corriger(1300);
    ok('10. BL ouvert réglé en partie (5 000), frais 800 puis 1 300 : reste à payer = nouveau TTC - réglé', r10.success === true && avant10 === [HT + 800, 5000, HT - 4200, 'REGLE EN PARTIE'].join('|')
      && apres10 === [HT + 1300, 5000, HT - 3700, 'REGLE EN PARTIE'].join('|'), JSON.stringify([r10, avant10, apres10]));
    const r11 = await api('POST', '../etat-control-bon/reglement', { bons: [bl('Y').id], statut: 'REGLE', date: iso, montantRegle: 0 }), solde = reste();
    const hausse = await corriger(1500), baisse = await corriger(1300);
    ok('10. BL ouvert entièrement réglé : frais +200 = reste 200, réglé en partie ; frais remis = reste 0, réglé', r11.success === true && solde === [HT + 1300, HT + 1300, 0, 'REGLE'].join('|')
      && hausse === [HT + 1500, HT + 1300, 200, 'REGLE EN PARTIE'].join('|') && baisse === solde, JSON.stringify([r11, solde, hausse, baisse]));
    /* 5. correction, suppression du BL, commande rouverte */
    await api('PUT', `bons/${bl('X').id}/frais-expedition`, { frais: 2000 });
    await api('DELETE', 'bon/' + bl('X').id);
    const rouverte = await api('GET', cmd('X') + '/frais-expedition');
    ok('5. BL supprimé après correction : la commande rouverte propose 2 000 (dernière valeur)', !bl('X').id && rouverte.frais === 2000, JSON.stringify([bl('X'), rouverte]));
    /* 6. serveur */
    const r6 = await api('POST', 'creerbl', { refParent: cmd('Z'), ref: ref('Z'), dtStart: iso, value: HT, valueTwo: 0, fraisPlusTard: true });
    ok('6. Serveur : aucune création sans frais, même avec un champ « fraisPlusTard »', !bl('Z').id, JSON.stringify(r6));
    /* 9. frais repris de la commande : meme regle que saisis (jamais plus que le HT) */
    commande('T'); q(`UPDATE t_order SET int_FRAIS_EXPEDITION_IMPORT = 4500 WHERE lg_ORDER_ID = '${cmd('T')}'`);
    const r9 = await api('POST', 'creerbl', { refParent: cmd('T'), ref: ref('T'), dtStart: iso, value: 3000, valueTwo: 0 });
    ok('9. Frais de la commande (4 500) supérieurs au HT (3 000), non renvoyés : création refusée', r9.code === 'FRAIS_EXPEDITION_INVALIDES' && !bl('T').id, JSON.stringify(r9));
    /* 7. entree en lot */
    const r8 = await api('POST', 'bons/entree-stock-lot', { ids: [bl('W').id] });
    ok('7. Entrée en lot : BL sans frais en échec, avec la raison, toujours ouvert', JSON.stringify(r8).includes("Frais d'expédition obligatoires") && bl('W').statut === 'enable' && stock() === STOCK0, JSON.stringify(r8));
    q(`UPDATE t_bon_livraison SET int_TVA = 2147480000, int_HTTC = int_MHT + 0 + 2147480000 - ${HT} WHERE lg_ORDER_ID = '${cmd('W')}'`);
    const r7 = await api('PUT', `bons/${bl('W').id}/frais-expedition`, { frais: 500000 });
    ok('6. Serveur : TTC au-delà de l\'entier refusé, rien n\'est écrit', r7.success === false && bl('W').frais === 0 && bl('W').ttc > 0, JSON.stringify([r7, bl('W')]));
    ok('Contrôle du test : les deux lectures ont bien été ralenties', ralentis >= 2, ralentis);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally {
    if (b) { await b.close().catch(() => {}); }
    retirer();
    ok('Jeu d\'essai retiré, stock inchangé, fiche grossiste remise', q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID LIKE '${M}-%'`) === '0' && stock() === STOCK0 && q(`SELECT bool_FRAIS_EXPEDITION FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`) === REGLAGE0);
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
