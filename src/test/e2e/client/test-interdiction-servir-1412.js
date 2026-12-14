/* PLAN DU 14/12, POINT 8 : INTERDICTION DE SERVIR UN TIERS PAYANT (bool_INTERDICTION) OU UN CLIENT.
 *
 * Jeu d'essai (marque ZZAUDIT) : tiers payant d'essai T, client assuré A couvert par T, client standard S, produit P.
 *  1. Fiche de T en modification (GESTION DES TIERS-PAYANTS, recherche, icône Modifier) : interrupteur « Interdiction
 *     de servir : non » visible ; un clic -> « OUI » ; « Enregistrer » -> bool_INTERDICTION = 1 en base ; la fiche
 *     rouverte présente l'interrupteur enfoncé (fiche = base) ;
 *  2. vente assurance de A avec T (préparée avant l'interdiction) : clôture refusée par le serveur (code INTERDICTION,
 *     message qui nomme T) ; une nouvelle vente assurance avec T est refusée ; bilan : vente non close, stock de P et
 *     caisse inchangés ;
 *  3. fiche de S en modification (Clients, recherche, icône Modifier) : interrupteur visible, un clic -> « OUI »,
 *     « Enregistrer » -> t_client.bool_INTERDICTION = 1 ; fiche rouverte = base ;
 *  4. vente au comptant à l'écran, « ASSOCIER UN CLIENT » -> S : refusé (message « Interdiction de servir »), la vente
 *     reste sans client en base ;
 *  5. interdiction levée sur T par l'interrupteur (« non », base 0) : une vente assurance avec T est de nouveau acceptée ;
 *  6. ergonomie : à 1280 x 600, l'interrupteur de chaque fiche est dans la fenêtre et cliquable ;
 *  7. tout est retiré (ventes, clients, tiers payant, stock remis).
 * Lancement seul : BASE=... DB_TEST=... E2E_BASE_LIBRE=1 node src/test/e2e/client/test-interdiction-servir-1412.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q } = C;

const BTN_TP = '#btnInterdictionTp', BTN_CL = '#btnInterdictionClient';
const interditTp = (id) => q(`SELECT IFNULL(bool_INTERDICTION, 'NULL') FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '${id}'`);
const interditCl = (id) => q(`SELECT IFNULL(bool_INTERDICTION, 'NULL') FROM t_client WHERE lg_CLIENT_ID = '${id}'`);
const bouton = (p, sel) => p.evaluate((s) => { const b = Ext.ComponentQuery.query('button' + s).find((x) => x.isVisible(true));
  if (!b) { return null; } const r = b.el.dom.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { texte: b.getText(), presse: !!b.pressed, dedans: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, recoit: !!e && b.el.dom.contains(e) }; }, sel);

/* liste (tiers payants ou clients) -> recherche au clavier -> icône « Modifier » de la ligne ; attend l'interrupteur `sel` */
async function ouvrirFiche(p, ecran, nom, sel) {
  await p.evaluate((x) => testextjs.app.getController('App').onRedirectTo(x, {}), ecran);
  await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
  await p.waitForTimeout(1000);
  const champ = await p.evaluate(() => Ext.getCmp('rechecher').inputEl.id);
  await p.click('#' + champ);
  await p.keyboard.type(nom, { delay: 30 });
  await p.keyboard.press('Enter');
  const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: nom }).first();
  await ligne.waitFor({ timeout: 30000 });
  await ligne.locator('img[src*="page_white_edit"]').first().click();
  await p.waitForFunction((s) => Ext.ComponentQuery.query('button' + s).some((x) => x.isVisible(true)), sel, { timeout: 30000 });
  await p.waitForTimeout(1500);
}
const fermerFenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && !w.isXType('messagebox')).forEach((w) => w.close()));
async function enregistrerFiche(p, attendre) {
  const rep = p.waitForResponse(attendre, { timeout: 30000 }).catch(() => null);
  await p.locator('.x-window:visible .x-btn').filter({ hasText: /^Enregistrer$/ }).last().click();
  await rep;
  await p.waitForTimeout(1500);
  for (let i = 0; i < 3; i++) {
    const msg = p.locator('.x-message-box:visible .x-btn').filter({ hasText: /^(OK|Ok)$/ }).first();
    if (await msg.isVisible().catch(() => false)) { await msg.click(); await p.waitForTimeout(500); }
  }
  await fermerFenetres(p);
  await p.waitForTimeout(800);
}

(async () => {
  const { b, p, api, erreurs } = await C.connecter();
  try {
    C.ouvrirCaisse();
    const T = C.tiersPayant('INT1412', '1');
    C.exec(`UPDATE t_tiers_payant SET bool_INTERDICTION = 0 WHERE lg_TIERS_PAYANT_ID = '${T}'`);
    const A = await C.clientAssure(api, 'INT1412', [{ tp: T, taux: 70 }]);
    const P = C.produit(5, 30);
    const va = C.venteAssurance(api);
    const tps = [{ lien: A.lien(T), taux: 70, bon: 'BON-INT-1' }];
    const v1 = await va.ajouter(A, tps, P, 2);
    const clS = await C.clientAssure(api, 'INT1412S', []);
    const S = clS.clientId;
    const nomS = C.MARQUE + ' INT1412S';
    ok('0. Jeu d\'essai : T non interdit, A couvert par T, vente assurance V1 en cours, client standard S',
      interditTp(T) === '0' && !!S && interditCl(S) === '0' && C.vente(v1).statut !== 'is_Closed', JSON.stringify({ t: interditTp(T), s: S && interditCl(S) }));
    const stock0 = C.stock(P), caisse0 = q('SELECT COUNT(*) FROM mvttransaction');

    /* 1. fiche du tiers payant */
    await p.setViewportSize({ width: 1280, height: 600 });
    await ouvrirFiche(p, 'tierspayantmanager', T, BTN_TP);
    const b0 = await bouton(p, BTN_TP);
    ok('1. Fiche de T : interrupteur « Interdiction de servir : non » visible', !!b0 && b0.texte === 'Interdiction de servir : non' && !b0.presse, JSON.stringify(b0));
    ok('6. [1280x600] interrupteur de la fiche tiers payant dans la fenêtre et cliquable', !!b0 && b0.dedans && b0.recoit, JSON.stringify(b0));
    await V.cliquer(p, 'button' + BTN_TP);
    await p.waitForTimeout(300);
    const b1 = await bouton(p, BTN_TP);
    ok('1. Un clic : « Interdiction de servir : OUI », enfoncé', !!b1 && b1.texte === 'Interdiction de servir : OUI' && b1.presse, JSON.stringify(b1));
    await enregistrerFiche(p, (r) => /tierspayant\/gestion\/update/.test(r.url()));
    ok('1. Enregistrer : bool_INTERDICTION = 1 en base', interditTp(T) === '1', interditTp(T));
    await p.setViewportSize({ width: 1500, height: 900 });
    await ouvrirFiche(p, 'tierspayantmanager', T, BTN_TP);
    const b2 = await bouton(p, BTN_TP);
    ok('1. Fiche rouverte : interrupteur enfoncé (fiche = base)', !!b2 && b2.presse && b2.texte === 'Interdiction de servir : OUI', JSON.stringify(b2));
    await fermerFenetres(p);

    /* 2. ventes avec T refusees */
    const c1 = await va.cloturer(A, v1, tps);
    ok('2. Clôture de V1 (T interdit) refusée : code INTERDICTION, message qui nomme T', c1.success === false && c1.codeError === 'INTERDICTION' && String(c1.msg).includes(T),
      JSON.stringify(c1).slice(0, 300));
    let refusNouvelle = null;
    try { await va.ajouter(A, tps, P, 1); } catch (e) { refusNouvelle = e.message; }
    ok('2. Nouvelle vente assurance avec T refusée (Interdiction de servir)', !!refusNouvelle && /Interdiction de servir/.test(refusNouvelle), refusNouvelle);
    ok('2. Bilan : V1 non close, stock de P et caisse inchangés', C.vente(v1).statut !== 'is_Closed' && C.stock(P) === stock0 && q('SELECT COUNT(*) FROM mvttransaction') === caisse0,
      JSON.stringify({ v1: C.vente(v1).statut, stock: C.stock(P), stock0 }));

    /* 3. fiche du client */
    await p.setViewportSize({ width: 1280, height: 600 });
    await ouvrirFiche(p, 'clientmanager', nomS, BTN_CL);
    const c0 = await bouton(p, BTN_CL);
    ok('3. Fiche de S en modification : interrupteur « non » visible', !!c0 && c0.texte === 'Interdiction de servir : non' && !c0.presse, JSON.stringify(c0));
    ok('6. [1280x600] interrupteur de la fiche client dans la fenêtre et cliquable', !!c0 && c0.dedans && c0.recoit, JSON.stringify(c0));
    await V.cliquer(p, 'button' + BTN_CL);
    await p.waitForTimeout(300);
    await enregistrerFiche(p, (r) => /\/client\/.*\/interdiction/.test(r.url()) && r.request().method() === 'POST');
    ok('3. Enregistrer : t_client.bool_INTERDICTION = 1', interditCl(S) === '1', interditCl(S));
    await p.setViewportSize({ width: 1500, height: 900 });
    await ouvrirFiche(p, 'clientmanager', nomS, BTN_CL);
    const c2 = await bouton(p, BTN_CL);
    ok('3. Fiche rouverte : interrupteur enfoncé (fiche = base)', !!c2 && c2.presse, JSON.stringify(c2));
    await fermerFenetres(p);

    /* 4. vente au comptant : associer S refuse */
    const vc = C.venteComptant(api);
    const v2 = await vc.ajouter(P, 1);
    const maj = await api('POST', '../api/v1/vente/update/client', { clientId: S, venteId: v2 });
    ok('4. Associer S à une vente au comptant : refusé (Interdiction de servir), vente sans client en base',
      maj.success === false && maj.codeError === 'INTERDICTION' && C.vente(v2).client === 'NULL', JSON.stringify(maj).slice(0, 250) + ' / ' + C.vente(v2).client);

    /* 5. interdiction levee sur T */
    await ouvrirFiche(p, 'tierspayantmanager', T, BTN_TP);
    await V.cliquer(p, 'button' + BTN_TP);
    await p.waitForTimeout(300);
    const b3 = await bouton(p, BTN_TP);
    await enregistrerFiche(p, (r) => /tierspayant\/gestion\/update/.test(r.url()));
    let v3 = null, refus3 = null;
    try { v3 = await va.ajouter(A, tps, P, 1); } catch (e) { refus3 = e.message; }
    ok('5. Interdiction levée (« non », base 0) : une vente assurance avec T est de nouveau acceptée',
      !!b3 && b3.texte === 'Interdiction de servir : non' && interditTp(T) === '0' && !!v3 && !refus3, JSON.stringify({ b3, base: interditTp(T), v3, refus3 }));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await Promise.race([b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]);
    C.nettoyer();
  }
  process.exit(C.bilan() ? 1 : 0);
})();
