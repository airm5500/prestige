/* J30-8 (journaux de la capitale du 30/11) : VENTES TERMINEES > « Modifier info client », fenetre fermee avant la fin du
 * chargement de la vente. La reponse de vente/find/infosclienttpforupdating arrivait apres la fermeture : le `success`
 * appelait me.down('#btnAddClientAssurance').setDisabled(...) sur une fenetre detruite -> « me.down(...) is null »
 * (UpdateVenteClientTpForm.loadVenteById, ligne ajoutee par J26-1). Rien n'etait ecrit, mais l'erreur partait au support
 * et la suite du `success` ne s'executait pas.
 *
 * Preparation (hors parcours teste) : tiers payants d'essai A et C ; deux clients assures ; vente 1 sur A seul (quantite
 * 1), vente 2 sur A et C (quantite 3) ; droit P_BTN_UPDATE_VENTE_CLIENT_TP accorde le temps du test.
 * Parcours de l'utilisateur : SERVICE CLIENT > « Vente terminées », dates et reference tapees, « rechercher », icone
 * « Modifier info client ».
 *  1. temoin, liaison normale : la fenetre se remplit ; rapprochement fenetre = base (montant total, part client, nom de
 *     l'assure, matricule, une ligne de tiers payant par tiers payant de la vente) ; « Annuler ».
 *  2. liaison lente (reponse retenue 4 s) : « Annuler » avant l'arrivee de la reponse : aucune erreur JavaScript, aucune
 *     fenetre restee ouverte, l'ecran reste utilisable (on rouvre la fenetre, elle se remplit).
 *  3. bilan : ventes, tiers payants de la vente et liens du client inchanges (rien n'est ecrit par une ouverture).
 * Jeu d'essai retire a la fin.
 * Lancement seul : node src/test/e2e/audits/test-ecran-modifier-info-client-fermee-j30-8.js
 */
const C = require('./commun');
const { ouvrirMenu, cliquer, saisir } = require('../outils/vues');
const { ok, q, exec, MARQUE } = C;

const DROIT = MARQUE + '-DROIT-J308';
const FENETRE = 'updateClientTpform';
const CHARGEMENT = /\/api\/v1\/vente\/find\/infosclienttpforupdating/;

(async () => {
  const PRIVILEGE = q("SELECT lg_PRIVELEGE_ID FROM t_privilege WHERE str_NAME = 'P_BTN_UPDATE_VENTE_CLIENT_TP'");
  const ROLE = q("SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.lg_USER_ID = '" + C.ADMIN + "' LIMIT 1");
  if (q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '" + ROLE + "' AND lg_PRIVILEGE_ID = '" + PRIVILEGE + "'") === '0') {
    exec("INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED) VALUES ('" + DROIT + "', '" + ROLE + "', '" + PRIVILEGE + "', NOW())");
  }
  C.etat.restaurations.push("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '" + DROIT + "'");
  const A = C.tiersPayant('FA', '1'), TC = C.tiersPayant('FC', '1');
  const P = C.produit(12, 50);
  C.ouvrirCaisse();
  const sess = await C.connecter();
  const { p, api } = sess;

  const masquerBandeau = async () => {
    const m = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await m.count()) { await m.click().catch(() => {}); }
  };
  const rechercher = async (ref, jour) => {
    await masquerBandeau();
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Vente terminées');
    await p.waitForFunction(() => Ext.ComponentQuery.query('ventemanager #query').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await saisir(p, 'ventemanager #dtStart', jour);
    await saisir(p, 'ventemanager #dtEnd', jour);
    await saisir(p, 'ventemanager #query', ref);
    await cliquer(p, 'ventemanager #rechercher');
    const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
    await ligne.waitFor({ timeout: 60000 });
    return ligne;
  };
  const ouverte = () => p.evaluate((f) => Ext.ComponentQuery.query(f).filter((x) => x.isVisible()).length, FENETRE);
  const remplie = () => p.waitForFunction((f) => { const w = Ext.ComponentQuery.query(f).filter((x) => x.isVisible())[0];
    return w && !w.down('#btnAddClientAssurance').isDisabled(); }, FENETRE, { timeout: 30000 });
  const lireFenetre = () => p.evaluate((f) => { const w = Ext.ComponentQuery.query(f).filter((x) => x.isVisible())[0], v = (i) => w.down('#' + i).getValue();
    return { total: String(v('montantTotal')).replace(/\D/g, ''), client: String(v('montantClient')).replace(/\D/g, ''), nom: v('nomAssure'), matricule: v('numAssure'),
      tp: w.query('[itemId^=tpContainerform] fieldset, #tpContainerform > *').length }; }, FENETRE);
  const annuler = async () => {
    await cliquer(p, FENETRE + ' #btnCancelAssClient');
    await p.waitForFunction((f) => !Ext.ComponentQuery.query(f).some((x) => x.isVisible()), FENETRE, { timeout: 15000 });
  };
  const empreinte = (v, clientId) => q("SELECT CONCAT_WS('|', p.str_STATUT, p.int_PRICE, p.int_CUST_PART, p.dt_UPDATED, p.lg_CLIENT_ID,"
    + " (SELECT GROUP_CONCAT(CONCAT_WS('/', t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID, t.int_PRICE, t.str_REF_BON) ORDER BY t.int_PRICE) FROM t_preenregistrement_compte_client_tiers_payent t WHERE t.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID),"
    + " (SELECT GROUP_CONCAT(CONCAT_WS('/', l.lg_TIERS_PAYANT_ID, l.int_PRIORITY, l.int_POURCENTAGE) ORDER BY l.int_PRIORITY) FROM t_compte_client_tiers_payant l JOIN t_compte_client c ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID WHERE c.lg_CLIENT_ID = '" + clientId + "'))"
    + " FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '" + v + "'");

  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    const lireVente = (v) => q("SELECT CONCAT_WS('|', str_REF, DATE_FORMAT(dt_UPDATED, '%d/%m/%Y'), int_PRICE, int_CUST_PART) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'").split('|');
    const c1 = await C.clientAssure(api, 'F1', [{ tp: A, taux: 80 }]);
    const v1 = (await C.venteAssurance(api).vendre(c1, [{ lien: c1.lien(A), taux: 80, bon: MARQUE + '-BONF1' }], P, 1)).v;
    const c2 = await C.clientAssure(api, 'F2', [{ tp: A, taux: 70 }, { tp: TC, taux: 20 }]);
    const v2 = (await C.venteAssurance(api).vendre(c2, [{ lien: c2.lien(A), taux: 70, bon: MARQUE + '-BONF2A' },
      { lien: c2.lien(TC), taux: 20, bon: MARQUE + '-BONF2C' }], P, 3)).v;
    const cas = [{ nom: 'Vente 1 (A seul, quantité 1)', v: v1, c: c1, tp: 1 }, { nom: 'Vente 2 (A et C, quantité 3)', v: v2, c: c2, tp: 2 }];
    for (const x of cas) {
      [x.ref, x.jour, x.prix, x.part] = lireVente(x.v);
      x.avant = empreinte(x.v, x.c.clientId);
      x.nomBase = q("SELECT CONCAT_WS('|', str_FIRST_NAME, str_NUMERO_SECURITE_SOCIAL) FROM t_client WHERE lg_CLIENT_ID = '" + x.c.clientId + "'").split('|');
    }
    ok('Préparation : deux ventes assurance encaissées', cas.every((x) => !!x.ref), cas.map((x) => x.ref).join(' '));

    for (const x of cas) {
      /* ---- 1. temoin ---- */
      let ligne = await rechercher(x.ref, x.jour);
      await ligne.locator('img[data-qtip="Modifier info client"]').click();
      await remplie();
      const f = await lireFenetre();
      ok(x.nom + ' — témoin : fenêtre = base (total, part client, nom, matricule)',
        f.total === x.prix && f.client === x.part && f.nom === x.nomBase[0] && f.matricule === x.nomBase[1],
        JSON.stringify(f) + ' / ' + [x.prix, x.part].concat(x.nomBase).join(' '));
      await annuler();

      /* ---- 2. liaison lente, « Annuler » avant la reponse ---- */
      const erreursAvant = sess.erreurs.length;
      let retenues = 0;
      await p.route(CHARGEMENT, async (route) => { retenues++; await new Promise((r) => setTimeout(r, 4000)); await route.continue().catch(() => {}); });
      await ligne.locator('img[data-qtip="Modifier info client"]').click();
      await p.waitForFunction((s) => Ext.ComponentQuery.query(s).some((x) => x.isVisible(true)), FENETRE + ' #btnCancelAssClient', { timeout: 15000 });
      await annuler();
      await p.waitForTimeout(5500);
      await p.unroute(CHARGEMENT);
      ok(x.nom + ' — liaison lente : réponse retenue, « Annuler » avant son arrivée (précondition)', retenues === 1, retenues);
      ok(x.nom + ' — liaison lente : aucune erreur JavaScript à l\'arrivée de la réponse', sess.erreurs.length === erreursAvant, sess.erreurs.slice(erreursAvant).join(' | '));
      ok(x.nom + ' — liaison lente : aucune fenêtre restée ouverte', await ouverte() === 0, await ouverte());
      /* l'ecran reste utilisable : la fenetre se rouvre et se remplit */
      ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: x.ref }).first();
      await ligne.locator('img[data-qtip="Modifier info client"]').click();
      await remplie();
      const f2 = await lireFenetre();
      ok(x.nom + ' — fenêtre rouverte et remplie, mêmes valeurs', JSON.stringify(f2) === JSON.stringify(f), JSON.stringify(f2));
      await annuler();

      /* ---- 3. bilan ---- */
      ok(x.nom + ' — bilan : vente, tiers payants de la vente et liens du client inchangés', empreinte(x.v, x.c.clientId) === x.avant, empreinte(x.v, x.c.clientId) + ' / ' + x.avant);
    }
    ok('Aucune erreur JavaScript sur tout le parcours', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    await sess.b.close();
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
