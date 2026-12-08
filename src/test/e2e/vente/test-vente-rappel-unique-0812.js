/* PLAN DU 08/12, POINT 9 : une meme vente ne peut pas etre rappelee deux fois (deux onglets du meme navigateur, un
 * autre navigateur, un autre poste, le meme compte), avec un message. Une vente tenue par un onglet ou un poste qui a
 * plante se libere seule apres 2 minutes sans signal ; « Reprendre ici » (droit P_VENTE_REPRENDRE_ICI) la reprend
 * tout de suite, et l'onglet depossede ne peut plus rien y ecrire.
 *
 * Vrai chemin : SERVICE CLIENT > Ventes, onglet « Ventes en attente », icone « Modifier (reprendre la vente) » ;
 * onglet « Ventes en cours et interrompues » ; ecran de vente (saisie d'un article au clavier).
 *  1. A1 rappelle la vente : elle s'ouvre, etat EN_COURS tenu par A1 ;
 *  2. A2 (meme navigateur, autre onglet) et B (autre navigateur, meme compte) : rappel refuse, message, l'ecran de
 *     vente ne s'ouvre pas ; le refus est au journal ;
 *  3. A2 : « Reprendre ici » dans le message ; le premier clic arme le bouton, le second reprend : la vente s'ouvre
 *     dans A2, tenue par A2 ; geste REPRENDRE_ICI au journal (qui, poste) ;
 *  4. A1 depossede : son signal est refuse (bandeau), un article tape est refuse avec un message, la vente garde ses
 *     deux lignes ; la cloture envoyee par A1 est refusee ;
 *  5. onglet « Ventes en cours et interrompues » (B) : la vente y est, en cours, = base (poste, utilisateur, lignes,
 *     montant) ; bouton « Reprendre ici » ; B la reprend ;
 *  6. B plante (plus aucun signal, onglet ferme sans declaration) : apres 2 minutes sans signal, la vente retourne
 *     en attente et se rappelle d'un autre onglet ;
 *  7. sans le droit : ni bouton dans le message ni dans l'onglet, le serveur refuse la reprise ;
 *  8. bilan : la vente garde ses deux lignes (quantites 1 et 3) et son montant ; aucune autre vente creee ; une ligne
 *     REPRENDRE_ICI par reprise ; ergonomie : le bouton est visible et cliquable a 1280 x 600.
 * Les ventes d'essai, les lignes de journal du test et le droit sont remis a la fin.
 * Lancement seul : node src/test/e2e/vente/test-vente-rappel-unique-0812.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const DROIT = 'P_VENTE_REPRENDRE_ICI';
const droitBrut = privilegeEssai(q, exec, ENV_E2E.LOGIN, DROIT);
/* sur l'ancien code le droit n'existe pas : rien a accorder ni a retirer, le test echoue sur le comportement */
const droitExiste = () => q("SELECT COUNT(*) FROM t_privilege WHERE str_NAME = '" + DROIT + "'") !== '0';
const droit = { accorder: () => droitExiste() && droitBrut.accorder(), retirer: () => droitExiste() && droitBrut.retirer(),
  reprendre: () => droitBrut.reprendre(), remettre: () => droitBrut.remettre() };
const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const J0 = Number(q('SELECT IFNULL(MAX(id), 0) FROM vente_journal_saisie'));
const V0 = q('SELECT IFNULL(MAX(dt_CREATED), NOW()) FROM t_preenregistrement');
const produits = q("SELECT f.lg_FAMILLE_ID, f.int_PRICE, f.int_CIP FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE BETWEEN 1000 AND 9000 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0"
  + " AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = '' AND f.int_CIP REGEXP '^[0-9]{7}$' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + ' ORDER BY f.int_CIP LIMIT 3').split('\n').map((l) => l.split('\t'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const ventes = [];

const etat = (id) => q("SELECT CONCAT_WS('|', IFNULL(etat_saisie, '-'), IFNULL(saisie_session, '-'), str_STATUT) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'").split('|');
const lignes = (id) => q("SELECT IFNULL(GROUP_CONCAT(int_QUANTITY ORDER BY int_QUANTITY), '') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
const journal = (id, geste) => q("SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(admis), 0)) FROM vente_journal_saisie WHERE id > " + J0
  + " AND vente_id = '" + id + "'" + (geste ? " AND geste = '" + geste + "'" : '')).split('|').map(Number);

async function page(ctx, erreurs) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('dialog', (d) => { erreurs.push('fenêtre du navigateur : ' + d.message()); d.dismiss().catch(() => {}); });
  return p;
}
const api = (p, m, u, c) => p.evaluate(([m2, u2, c2]) => new Promise((r) => Ext.Ajax.request({ url: u2, method: m2, jsonData: c2 || undefined,
  success: (x) => { try { r(JSON.parse(x.responseText)); } catch (e) { r({}); } }, failure: (x) => r({ success: false, status: x.status }) })), [m, u, c]);
const courante = (p) => p.evaluate(() => { try { const c = testextjs.app.getController('VenteCtr'); return c.current ? c.current.lgPREENREGISTREMENTID : null; } catch (e) { return null; } });
const surVente = (p) => p.evaluate(() => Ext.ComponentQuery.query('doventemanager').some((x) => x.isVisible(true)));

/* SERVICE CLIENT > Ventes, onglet « Ventes en attente », la ligne de la vente visible */
async function listeAttente(p, ref) {
  await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
  await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager gridpanel').some((x) => x.isVisible(true)), null, { timeout: 60000 });
  const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
  await rangee.waitFor({ timeout: 30000 });
  return rangee;
}
/* message du refus : fenetre ExtJS ou bandeau ; et le bouton « Reprendre ici » s'il y est */
const refus = (p) => p.evaluate(() => {
  const b = document.getElementById('psv-bandeau'), bt = document.getElementById('psv-action');
  const w = Ext.ComponentQuery.query('messagebox').find((x) => x.isVisible());
  const r = bt && bt.offsetParent !== null ? bt.getBoundingClientRect() : null;
  const dessus = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
  return { bandeau: b && b.style.display !== 'none' ? b.textContent : '', fenetre: w ? (w.msg ? w.msg.getEl().dom.textContent : w.getEl().dom.textContent) : '',
    bouton: bt && bt.offsetParent !== null ? bt.textContent : '', visible: !!r && r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth,
    cliquable: !!dessus && (dessus === bt || bt.contains(dessus)) };
});
const fermerFenetre = (p) => p.evaluate(() => { Ext.ComponentQuery.query('messagebox').forEach((w) => { if (w.isVisible()) { w.hide(); } }); });

(async () => {
  droit.remettre();
  droit.accorder();
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  const ctxA = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const ctxB = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const A1 = await page(ctxA, erreurs);
  let A2 = null, B = null;
  try {
    await connexion(A1, ENV_E2E.LOGIN, 'e2etest');
    /* jeu d'essai : vente au comptant de deux lignes (quantites 1 et 3, produits differents), mise en attente comme par
       le bouton « METTRE EN ATTENTE » de l'ecran */
    const [p1, p2] = produits;
    const c1 = await api(A1, 'POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: p1[0], itemPu: +p1[1], qte: 1, qteServie: 1,
      devis: false, prevente: false, remiseId: '', venteId: null, userVendeurId: ADMIN });
    const X = c1.data && c1.data.lgPREENREGISTREMENTID;
    ventes.push(X);
    await api(A1, 'POST', '../api/v1/vente/add/item', { typeVenteId: '1', natureVenteId: '1', produitId: p2[0], itemPu: +p2[1], qte: 3, qteServie: 3,
      devis: false, prevente: false, remiseId: '', venteId: X, userVendeurId: ADMIN });
    const att = await api(A1, 'POST', '../api/v1/vente-saisie/' + X + '/attente');
    const ref = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + X + "'");
    const montant = q("SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + X + "'");
    ok('Préparation : vente en attente, deux lignes (quantités 1 et 3)', X && att.success && etat(X)[0] === 'EN_ATTENTE' && lignes(X) === '1,3', JSON.stringify(att) + ' ' + etat(X).join('|') + ' ' + lignes(X));

    /* A2 et B ouvrent la liste AVANT le rappel par A1 : leur liste montre encore la vente en attente */
    A2 = await page(ctxA, erreurs);
    await A2.goto(A1.url());
    await A2.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 60000 });
    B = await page(ctxB, erreurs);
    await connexion(B, ENV_E2E.LOGIN, 'e2etest');
    const rA2 = await listeAttente(A2, ref);
    const rB = await listeAttente(B, ref);

    /* ---- 1. A1 rappelle ---- */
    const rA1 = await listeAttente(A1, ref);
    await rA1.locator('.act-modifier').first().click();
    await A1.waitForFunction((id) => { try { const c = testextjs.app.getController('VenteCtr'); return c.current && c.current.lgPREENREGISTREMENTID === id; } catch (e) { return false; } }, X, { timeout: 60000 });
    await pause(2500);
    const e1 = etat(X);
    ok('1. A1 rappelle la vente : elle s\'ouvre, en cours de saisie', (await courante(A1)) === X && e1[0] === 'EN_COURS', e1.join('|'));

    /* ---- 2. A2 (autre onglet) et B (autre navigateur) : refus ---- */
    await rA2.locator('.act-modifier').first().click();
    await pause(2500);
    const f2 = await refus(A2);
    ok('2. A2, autre onglet du même navigateur : rappel refusé, message, écran de vente non ouvert', !(await surVente(A2)) && /en cours de saisie|déjà rappelé|ouverte sur/i.test(f2.bandeau + f2.fenetre), JSON.stringify(f2));
    await rB.locator('.act-modifier').first().click();
    await pause(2500);
    const fB = await refus(B);
    ok('2. B, autre navigateur, même compte : rappel refusé, message, écran de vente non ouvert', !(await surVente(B)) && /en cours de saisie|déjà rappelé|ouverte sur/i.test(fB.bandeau + fB.fenetre), JSON.stringify(fB));
    const jr = journal(X, 'REPRENDRE_ATTENTE');
    ok('2. Journal : un rappel admis (A1) et deux refusés (A2, B)', jr[0] === 3 && jr[1] === 1, jr.join('|'));
    ok('2. La vente reste tenue par A1', etat(X)[1] === e1[1] && etat(X)[0] === 'EN_COURS', etat(X).join('|'));
    await fermerFenetre(B);

    /* ---- 3. « Reprendre ici » dans A2 ---- */
    ok('3. A2 : bouton « Reprendre ici » dans le message, visible et cliquable à 1280 × 600', /Reprendre ici/.test(f2.bouton) && f2.visible && f2.cliquable, JSON.stringify(f2));
    let repris = false;
    if (/Reprendre ici/.test(f2.bouton)) {
      await fermerFenetre(A2);
      await A2.click('#psv-action');
      const arme = await A2.evaluate(() => document.getElementById('psv-action').textContent);
      ok('3. Premier clic : le bouton demande confirmation, rien n\'est fait', /Confirmer/.test(arme) && etat(X)[1] === e1[1], arme);
      await A2.click('#psv-action');
      await A2.waitForFunction((id) => { try { const c = testextjs.app.getController('VenteCtr'); return c.current && c.current.lgPREENREGISTREMENTID === id; } catch (e) { return false; } }, X, { timeout: 60000 }).catch(() => {});
      await pause(2500);
      repris = (await courante(A2)) === X;
    }
    const e3 = etat(X);
    const ji = journal(X, 'REPRENDRE_ICI');
    ok('3. Second clic : la vente s\'ouvre dans A2, tenue par A2 (autre onglet, même session)', repris && e3[0] === 'EN_COURS' && e3[1] !== e1[1], e3.join('|') + ' / ' + e1[1]);
    ok('3. Journal : une reprise « Reprendre ici » admise, avec l\'utilisateur et le poste', ji[0] === 1 && ji[1] === 1
      && q("SELECT CONCAT_WS('|', utilisateur_id, poste <> '') FROM vente_journal_saisie WHERE id > " + J0 + " AND vente_id = '" + X + "' AND geste = 'REPRENDRE_ICI'") === ADMIN + '|1', ji.join('|'));

    /* ---- 4. A1 depossede ---- */
    await A1.waitForFunction(() => { const x = document.getElementById('psv-bandeau'); return x && x.style.display !== 'none' && x.textContent; }, null, { timeout: 45000 }).catch(() => {});
    const bA1 = await refus(A1);
    ok('4. A1 dépossédé : bandeau « ouverte sur un autre poste » au signal suivant', /autre poste|autre onglet|reprise/i.test(bA1.bandeau), JSON.stringify(bA1));
    const avantA1 = lignes(X);
    await A1.evaluate(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #produit')[0]; if (f) { f.focus(); } });
    await A1.keyboard.press('Control+A');
    await A1.keyboard.type(produits[2][2], { delay: 15 });
    const repAjout = A1.waitForResponse((r) => /\/vente\/add\/(assurance|item|vno)/.test(r.url()), { timeout: 30000 }).catch(() => null);
    await A1.keyboard.press('Enter');
    const ra = await repAjout;
    const corps = ra ? await ra.json().catch(() => ({})) : {};
    await pause(2000);
    ok('4. A1 : article tapé refusé par le serveur, avec un message ; la vente garde ses deux lignes', corps.success === false && /autre poste|autre onglet|reprise/i.test(corps.msg || '')
      && lignes(X) === avantA1 && avantA1 === '1,3', JSON.stringify(corps).slice(0, 200) + ' ' + lignes(X));
    const clo = await api(A1, 'POST', '../api/v1/vente/cloturer/vno', { venteId: X, montantRecu: +montant, montantPaye: +montant, typeRegleId: '1' });
    ok('4. A1 : clôture refusée (vente tenue par A2), la vente reste en cours', clo.success !== true && /autre poste|autre onglet|reprise/i.test(clo.msg || clo.message || '') && etat(X)[2] === 'is_Process', JSON.stringify(clo).slice(0, 200));

    /* ---- 4b. contre-verification Codex (2, 8) : les autres ecritures de l'ecran depossede sont refusees ---- */
    const photoVente = () => q("SELECT CONCAT_WS('|', IFNULL(p.lg_CLIENT_ID, '-'), p.lg_TYPE_VENTE_ID, p.int_PRICE, IFNULL(p.medecin_id, '-'),"
      + " (SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent t WHERE t.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID),"
      + " (SELECT GROUP_CONCAT(CONCAT(d.int_QUANTITY, ':', IFNULL(d.comptant, '-')) ORDER BY d.int_QUANTITY) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID))"
      + " FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '" + X + "'");
    const photo4 = photoVente();
    const ligneX = q("SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + X + "' ORDER BY int_QUANTITY LIMIT 1");
    const ecritures = {
      client: await api(A1, 'POST', '../api/v1/vente/update/client', { venteId: X, clientId: 'ZZ-CLIENT-ESSAI' }),
      net: await api(A1, 'POST', '../api/v1/vente/net/vno', { venteId: X, remiseId: '', checkUg: false }),
      type: await api(A1, 'POST', '../api/v1/vente/updatetypevente', { venteId: X, typeVenteId: '2' }),
      tp: await api(A1, 'POST', '../api/v1/vente/addtp/' + X, { compteClientId: 'ZZ', taux: 80 }),
      comptant: await api(A1, 'PUT', '../api/v1/vente/item/' + ligneX + '/comptant', { comptant: true }),
      medecin: await api(A1, 'POST', '../api/v1/vente/update/medecin', { venteId: X, medecinId: 'ZZ-MEDECIN' }),
      sansClient: await api(A1, 'PUT', '../api/v1/vente/retmoveClient/' + X),
      /* la ligne de la vente reprise, annoncee avec une autre vente : la garde porte sur la vente de la ligne */
      ligneAutreVente: await api(A1, 'POST', '../api/v1/vente/update/item/vno', { itemId: ligneX, venteId: 'ZZ-AUTRE-VENTE', qte: 7, qteServie: 7 })
    };
    const refusees = Object.entries(ecritures).filter(([, r]) => r.success === false && r.tenueAilleurs === true).map(([k]) => k);
    ok('4b. A1 dépossédé : client, net, type de vente, tiers payant, ligne comptant, médecin, retrait du client et ligne annoncée avec une autre vente : tous refusés',
      refusees.length === Object.keys(ecritures).length, 'refusées : ' + refusees.join(',') + ' ; ' + JSON.stringify(Object.fromEntries(Object.entries(ecritures).map(([k, r]) => [k, (r.msg || r.message || r.success)]))).slice(0, 400));
    ok('4b. Bilan : la vente est intacte (client, type, montant, médecin, tiers payants, lignes)', photoVente() === photo4, photoVente() + ' / ' + photo4);

    /* ---- 4c. contre-verification Codex (4, 7) : les signaux de l'ecran depossede ne font plus avancer saisie_signal ---- */
    await A2.route('**/vente-saisie/**/signal', (r) => r.abort());
    q("UPDATE t_preenregistrement SET saisie_signal = NOW() - INTERVAL 60 SECOND WHERE lg_PREENREGISTREMENT_ID = '" + X + "'");
    const sig0 = q("SELECT saisie_signal FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + X + "'");
    await pause(40000);
    const sig1 = q("SELECT saisie_signal FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + X + "'");
    ok('4c. A2 muet, A1 dépossédé continue d\'envoyer : le dernier signal n\'avance pas (40 s), la vente reste en cours (seuil non atteint)', sig0 === sig1 && etat(X)[0] === 'EN_COURS', sig0 + ' / ' + sig1 + ' / ' + etat(X).join('|'));
    await A2.unroute('**/vente-saisie/**/signal');

    /* ---- 5. onglet « Ventes en cours et interrompues » (B) ---- */
    await ouvrirMenu(B, 'SERVICE CLIENT', 'Ventes');
    await B.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #ongletsVentes').length > 0, null, { timeout: 60000 });
    await B.evaluate(() => { const t = Ext.ComponentQuery.query('cloturerventemanager #ongletsVentes')[0]; t.setActiveTab(t.down('#ongletEnCours')); });
    await B.waitForFunction((id) => { const v = Ext.ComponentQuery.query('ventesencourssaisie')[0]; return v && v.ventes.findRecord('id', id, 0, false, true, true); }, X, { timeout: 30000 });
    const ligneB = await B.evaluate((id) => { const v = Ext.ComponentQuery.query('ventesencourssaisie')[0], r = v.ventes.findRecord('id', id, 0, false, true, true);
      const n = v.down('#vcsGrille').getView().getNode(r), bt = n ? n.querySelector('.vcs-reprendre-ici') : null;
      return { etat: r.get('etat'), poste: r.get('poste'), utilisateur: r.get('utilisateur'), lignes: r.get('lignes'), montant: r.get('montant'), bouton: bt ? bt.textContent : '' }; }, X);
    const baseB = q("SELECT CONCAT_WS('|', p.saisie_poste, CONCAT(u.str_FIRST_NAME, ' ', u.str_LAST_NAME), p.int_PRICE) FROM t_preenregistrement p JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID WHERE p.lg_PREENREGISTREMENT_ID = '" + X + "'").split('|');
    ok('5. Rapprochement : la ligne de l\'onglet = base (en cours, poste, utilisateur, 2 lignes, montant)', ligneB.etat === 'EN_COURS' && ligneB.poste === baseB[0]
      && ligneB.utilisateur === baseB[1] && ligneB.lignes === 2 && String(ligneB.montant) === baseB[2], JSON.stringify(ligneB) + ' / ' + baseB.join('|'));
    ok('5. Bouton « Reprendre ici » sur la vente en cours', /Reprendre ici/.test(ligneB.bouton), JSON.stringify(ligneB));
    /* contre-verification Codex (3) : C (autre navigateur, avec le droit) voit la meme liste que B avant la reprise */
    const ctxC = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const Cx = await page(ctxC, erreurs);
    await connexion(Cx, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(Cx, 'SERVICE CLIENT', 'Ventes');
    await Cx.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #ongletsVentes').length > 0, null, { timeout: 60000 });
    await Cx.evaluate(() => { const t = Ext.ComponentQuery.query('cloturerventemanager #ongletsVentes')[0]; t.setActiveTab(t.down('#ongletEnCours')); });
    await Cx.waitForFunction((id) => { const v = Ext.ComponentQuery.query('ventesencourssaisie')[0]; return v && v.ventes.findRecord('id', id, 0, false, true, true); }, X, { timeout: 30000 });
    let reprisB = false;
    if (/Reprendre ici/.test(ligneB.bouton)) {
      await B.locator('.vcs-reprendre-ici').first().click();
      await B.waitForSelector('.vcs-reprendre-ici.psv-arme', { timeout: 5000 }).catch(() => {});
      await B.locator('.vcs-reprendre-ici').first().click();
      await B.waitForFunction((id) => { try { const c = testextjs.app.getController('VenteCtr'); return c.current && c.current.lgPREENREGISTREMENTID === id; } catch (e) { return false; } }, X, { timeout: 60000 }).catch(() => {});
      await pause(2500);
      reprisB = (await courante(B)) === X;
    }
    const e5 = etat(X);
    ok('5. B reprend la vente depuis l\'onglet : elle s\'ouvre dans B, tenue par B', reprisB && e5[0] === 'EN_COURS' && e5[1] !== e3[1] && journal(X, 'REPRENDRE_ICI')[1] === 2, e5.join('|'));
    /* C confirme a son tour depuis sa liste d'avant : refus, rien ne change, un seul ecran a recu un succes */
    await Cx.locator('.vcs-reprendre-ici').first().click();
    await pause(400);
    await Cx.locator('.vcs-reprendre-ici').first().click();
    await Cx.waitForFunction(() => /changé|refus/i.test((Ext.ComponentQuery.query('ventesencourssaisie #vcsResume')[0] || { getEl: () => null }).getEl()?.dom.textContent || ''), null, { timeout: 15000 }).catch(() => {});
    const resumeC = await Cx.evaluate(() => { const c = Ext.ComponentQuery.query('ventesencourssaisie #vcsResume')[0]; return c && c.getEl() ? c.getEl().dom.textContent : ''; });
    ok('5. C confirme depuis la même liste après B : refusé (« a changé »), C n\'ouvre pas la vente, B la tient toujours', /changé/.test(resumeC) && (await courante(Cx)) !== X
      && etat(X)[1] === e5[1] && journal(X, 'REPRENDRE_ICI').join('|') === '3|2', resumeC + ' / ' + etat(X).join('|') + ' / ' + journal(X, 'REPRENDRE_ICI').join('|'));
    await ctxC.close();

    /* ---- 6. B plante ---- */
    await B.route('**/vente-saisie/**', (r) => r.abort());
    await ctxB.close();
    B = null;
    /* contre-verification Codex (7) : temoin avant le seuil : 90 s sans signal, une veille passe, la vente reste en cours */
    q("UPDATE t_preenregistrement SET saisie_signal = NOW() - INTERVAL 30 SECOND WHERE lg_PREENREGISTREMENT_ID = '" + X + "'");
    await pause(65000);
    ok('6. Témoin : moins de 2 minutes sans signal (≈ 95 s), au moins une veille passée : la vente reste en cours', etat(X)[0] === 'EN_COURS', etat(X).join('|'));
    /* 2 minutes sans signal : le dernier signal est recule de 3 minutes, la veille du serveur (toutes les minutes) agit */
    q("UPDATE t_preenregistrement SET saisie_signal = NOW() - INTERVAL 3 MINUTE WHERE lg_PREENREGISTREMENT_ID = '" + X + "'");
    let e6 = etat(X);
    for (let i = 0; i < 20 && e6[0] === 'EN_COURS'; i++) { await pause(5000); e6 = etat(X); }
    ok('6. Plus de signal depuis 2 minutes : la vente retourne en attente', e6[0] === 'EN_ATTENTE', e6.join('|'));
    const C3 = await page(ctxA, erreurs);
    await C3.goto(A1.url());
    await C3.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 60000 });
    const rC = await listeAttente(C3, ref);
    await rC.locator('.act-modifier').first().click();
    await C3.waitForFunction((id) => { try { const c = testextjs.app.getController('VenteCtr'); return c.current && c.current.lgPREENREGISTREMENTID === id; } catch (e) { return false; } }, X, { timeout: 60000 }).catch(() => {});
    ok('6. Elle se rappelle alors d\'un autre onglet', (await courante(C3)) === X && etat(X)[0] === 'EN_COURS', etat(X).join('|'));

    /* ---- 7. sans le droit ---- */
    droit.reprendre();
    droit.retirer();
    /* les droits sont lus a la connexion : nouvelle session, apres le retrait du droit */
    const ctxD = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const D = await page(ctxD, erreurs);
    await connexion(D, ENV_E2E.LOGIN, 'e2etest');
    /* liste a jour : la vente est en cours, on la rappelle par son ticket comme la fenetre de l'ecran de vente */
    const ko = await api(D, 'POST', '../api/v1/vente/rappel/' + X);
    const forcee = await api(D, 'POST', '../api/v1/vente-saisie/' + X + '/reprendre-ici');
    ok('7. Sans le droit : le refus ne propose pas « Reprendre ici », le serveur refuse la reprise', ko.success === false && !ko.reprendreIci && forcee.success !== true && etat(X)[0] === 'EN_COURS', JSON.stringify(ko).slice(0, 150) + ' ' + JSON.stringify(forcee).slice(0, 150));
    await ouvrirMenu(D, 'SERVICE CLIENT', 'Ventes');
    await D.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #ongletsVentes').length > 0, null, { timeout: 60000 });
    await D.evaluate(() => { const t = Ext.ComponentQuery.query('cloturerventemanager #ongletsVentes')[0]; t.setActiveTab(t.down('#ongletEnCours')); });
    await D.waitForFunction((id) => { const v = Ext.ComponentQuery.query('ventesencourssaisie')[0]; return v && v.ventes.findRecord('id', id, 0, false, true, true); }, X, { timeout: 30000 });
    await pause(800);
    const sansBouton = await D.evaluate((id) => { const v = Ext.ComponentQuery.query('ventesencourssaisie')[0], r = v.ventes.findRecord('id', id, 0, false, true, true);
      const n = v.down('#vcsGrille').getView().getNode(r);
      return { ligne: !!n && n.offsetParent !== null, boutons: document.querySelectorAll('.vcs-reprendre-ici').length, drapeau: r.get('reprendreIci') }; }, X);
    ok('7. Sans le droit : la vente est affichée dans l\'onglet, sans bouton « Reprendre ici »', sansBouton.ligne && sansBouton.boutons === 0 && !sansBouton.drapeau, JSON.stringify(sansBouton));
    droit.remettre();
    droit.accorder();

    /* ---- 8. bilan ---- */
    ok('8. Bilan : la vente garde ses deux lignes (1 et 3) et son montant, toujours en cours', lignes(X) === '1,3'
      && q("SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + X + "'") === montant && etat(X)[2] === 'is_Process', lignes(X));
    const autres = q("SELECT COUNT(*) FROM t_preenregistrement WHERE dt_CREATED > '" + V0 + "' AND lg_USER_ID = '" + ADMIN + "' AND lg_PREENREGISTREMENT_ID <> '" + X + "'");
    ok('8. Bilan : aucune autre vente créée par le parcours', autres === '0', autres);
    ok('8. Bilan : deux reprises « Reprendre ici » admises, deux refusées (C après B, sans le droit)', journal(X, 'REPRENDRE_ICI').join('|') === '4|2', journal(X, 'REPRENDRE_ICI').join('|'));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    droit.remettre();
    droit.reprendre();
    for (const id of ventes.filter(Boolean)) {
      /* la vente est encore tenue par un onglet du test : remise en attente avant le retrait par la route de l'ecran Ventes */
      q("UPDATE t_preenregistrement SET etat_saisie = 'EN_ATTENTE', saisie_session = NULL, saisie_poste = NULL WHERE lg_PREENREGISTREMENT_ID = '" + id + "' AND str_STATUT = 'is_Process'");
      await A1.evaluate((x) => fetch('../api/v1/ventestats/remove/' + x, { method: 'POST' }), id).catch(() => {});
    }
    await b.close().catch(() => {});
    const ids = ventes.filter(Boolean).map((x) => `'${x}'`).join(',') || "''";
    /* journal chaine : on retire toute la fin ajoutee pendant le test (comme test-journal-saisie-2511), jamais une ligne du milieu */
    q('DELETE FROM vente_journal_saisie WHERE id > ' + J0);
    ok('Nettoyage : vente d\'essai retirée, journal du test effacé, droit remis', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${ids}) AND str_STATUT = 'is_Process' AND b_IS_CANCEL = 0`) === '0'
      && q(`SELECT COUNT(*) FROM vente_journal_saisie WHERE id > ${J0} AND vente_id IN (${ids})`) === '0');
  }
  const nko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - nko) + '/' + res.length + (nko ? ' ECHEC' : ' OK'));
  process.exit(nko ? 1 : 0);
})();
