/* 19/12 : titre de l'écran de vente en dépôt après le rappel d'une vente.
 *
 * L'écran de vente remet son titre au type de la vente relue depuis le 19/12 (VenteCtr.loadVenteData : resetTitle) ;
 * l'écran de vente en dépôt (GESTION DES TIERS-PAYANTS > Gestion dépôts extensions, onglet « Saisir vente dépôt »),
 * clone de l'écran de vente, ne l'avait pas reçu : une vente assurance ou carnet rappelée gardait
 * « VENTE EN DÉPÔT – VENTE AU COMPTANT », et une vente au comptant rappelée après une vente assurance gardait
 * « VENTE ASSURANCE ».
 *
 * Jeu d'essai (préparé par l'API ; les gestes testés passent par l'écran) : dépôt d'extension d'essai et son stock,
 * un tiers payant assurance et un tiers payant carnet d'essai, un client assuré par tiers payant ;
 * V : vente au comptant du dépôt (P1 x2) ; A : vente assurance du dépôt (P2 x3, 70 %) ; K : vente carnet du dépôt
 * (P1 x1, 100 %) ; toutes trois en attente.
 Le dépôt d'essai est choisi en haut de l'écran (titre « … – DEPOT E2E TITRE ») ; « Assurance » est choisie à la main
 * dans la vente neuve (titre « VENTE ASSURANCE »), puis les numéros sont tapés dans « N° ticket / scan », dans l'ordre
 * V, A, K, V, K, A, V (les six changements de type) :
 *  - titre exact « VENTE EN DÉPÔT – <type de la vente relue> – DEPOT E2E TITRE », combo « Type de vente » = type en base ;
 *  - vente ouverte = celle rappelée ;
 * (contre-vérification Codex du 19/12 : le premier rappel, V après « Assurance » choisie à la main, échoue aussi sur
 * l'ancien code ; le dépôt de chaque vente est vérifié en base.)
 * bilan : lignes, types et stocks inchangés, aucune vente close ; aucune erreur JavaScript ; tout est retiré.
 * Lancement seul : BASE=... DB_TEST=... E2E_BASE_LIBRE=1 node src/test/e2e/vente/test-titre-vente-depot-rechargee-1912.js
 */
const C = require('../audits/commun');
const { ok, q, ADMIN } = C;
const vues = require('../outils/vues');

const DEPOT = 'E2E-TVD-DEPOT', MARQUE = 'E2E-TVD-STOCK';
const CHAMP = 'doventeendepot #preventeSearchField';
const NATURES = { 1: 'VENTE AU COMPTANT', 2: 'VENTE ASSURANCE', 3: 'VENTE CARNET' };
const etat = (id) => q("SELECT IFNULL(etat_saisie, '-') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
const typeEnBase = (id) => q(`SELECT lg_TYPE_VENTE_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const depotDe = (id) => q(`SELECT IFNULL(lg_EMPLACEMENT_VENTE_ID, '-') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const lignes = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_QUANTITY) ORDER BY lg_FAMILLE_ID), '') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
const refDe = (id) => q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const stockDe = (pid, empl) => q(`SELECT IFNULL(SUM(int_NUMBER_AVAILABLE), 0) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${pid}' AND lg_EMPLACEMENT_ID = '${empl}'`);

function nettoyerDepot() {
  C.exec(`DELETE FROM hmvtproduit WHERE lg_EMPLACEMENT_ID = '${DEPOT}'; DELETE FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID LIKE '${MARQUE}%';`
    + ` DELETE FROM reference WHERE emplacement_id = '${DEPOT}'; DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}';`);
}
async function ecranDepot(p) {
  await vues.ouvrirMenu(p, 'GESTION DES TIERS-PAYANTS', 'Gestion dépôts extensions').catch(() => vues.ouvrirMenu(p, 'GESTION DES TIERS-PAYANTS', 'Gestion depots extensions'));
  await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), CHAMP, { timeout: 60000 });
  await p.waitForTimeout(2000);
}
/* numéro tapé dans « N° ticket / scan » ; si la vente ouverte a des produits : « Mettre la vente actuelle en attente » */
async function rappeler(p, id) {
  await vues.cliquer(p, CHAMP);
  await p.waitForTimeout(300);
  await p.keyboard.press('Control+A');
  await p.keyboard.press('Backspace');
  await p.keyboard.type(refDe(id), { delay: 30 });
  await p.keyboard.press('Enter');
  const choix = p.locator('#psv-choix-attente');
  if (await choix.waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false)) {
    await choix.click();
  }
  await p.waitForFunction((v) => { const c = testextjs.app.getController('VenteEnDepotCtr').current; return c && c.lgPREENREGISTREMENTID === v; }, id, { timeout: 30000 });
  await p.waitForLoadState('networkidle').catch(() => {});
  await p.waitForTimeout(2500);
}
const ecran = (p) => p.evaluate(() => {
  const ctr = testextjs.app.getController('VenteEnDepotCtr');
  const vue = Ext.ComponentQuery.query('doventeendepot')[0];
  const t = vue && vue.header && vue.header.titleCmp && vue.header.titleCmp.el ? vue.header.titleCmp.el.dom.innerText.trim() : null;
  return { titre: vue ? vue.title : null, titreAffiche: t, type: ctr.getSafeComboValue('getTypeVenteCombo', '?'),
    courante: ctr.current ? ctr.current.lgPREENREGISTREMENTID : null };
});

(async () => {
  nettoyerDepot();
  const { b, p, api, erreurs } = await C.connecter();
  try {
    C.ouvrirCaisse();
    await require('../support/fenetre-vente-en-cours').mettreEnAttente(p).catch(() => {});
    const compte = q('SELECT lg_COMPTE_CLIENT_ID FROM t_compte_client LIMIT 1');
    C.exec("INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME,"
      + ` str_PHONE, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION) VALUES ('${DEPOT}', '${compte}', 'DEPOT E2E TITRE',`
      + " 'E2E', 'ABOBO', 'KOFFI', 'Jean', '0700000000', NOW(), NOW(), 'enable', '2', 0)");
    const pa = C.produit(0, 40), pb = C.produit(1, 40);
    [pa, pb].forEach((x, i) => C.exec("INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED,"
      + ` dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION) VALUES ('${MARQUE}-${i}', '${x.id}', 30, 30, NOW(), NOW(), '${DEPOT}', 'enable', 0, 0)`));
    const stocks = () => [stockDe(pa.id, DEPOT), stockDe(pb.id, DEPOT), C.stock(pa), C.stock(pb)].join('|');

    /* V : comptant */
    const v = C.venteComptant(api);
    const idV = await v.ajouter(pa, 2, null, { depotVenteId: DEPOT });
    await api('POST', '../api/v1/vente-saisie/' + idV + '/attente');
    /* A : assurance (70 %), K : carnet (100 %), par l'API de l'écran, dans le dépôt */
    const tpA = C.tiersPayant('TVDA', '1'), tpK = C.tiersPayant('TVDK', '2');
    const clA = await C.clientAssure(api, 'TVDA', [{ tp: tpA, taux: 70 }]);
    const clK = await C.clientAssure(api, 'TVDK', [{ tp: tpK, taux: 100 }]);
    const ajouterVo = async (cl, tp, taux, prod, qte, type) => {
      const r = await api('POST', '../api/v1/vente/add/assurance', { typeVenteId: type, natureVenteId: '1', produitId: prod.id, itemPu: prod.pu, qte,
        qteServie: qte, devis: false, remiseId: null, venteId: null, userVendeurId: ADMIN, depotVenteId: DEPOT, prevente: false,
        tierspayants: [{ compteTp: cl.lien(tp), numBon: 'E2E-TVD-' + type, taux, cmu: 'false' }], clientId: cl.clientId, ayantDroitId: cl.ayantDroitId });
      const id = r.data ? r.data.lgPREENREGISTREMENTID : null;
      if (!id) { throw new Error('ajout ' + type + ' : ' + JSON.stringify(r).slice(0, 300)); }
      C.etat.ventes.push(id);
      await api('POST', '../api/v1/vente-saisie/' + id + '/attente');
      return id;
    };
    const idA = await ajouterVo(clA, tpA, 70, pb, 3, '2');
    const idK = await ajouterVo(clK, tpK, 100, pa, 1, '3');
    const ids = { V: idV, A: idA, K: idK };
    const l0 = { V: lignes(idV), A: lignes(idA), K: lignes(idK) };
    const stocks0 = stocks();
    ok('0. Jeu d\'essai : V (comptant, P1 x2), A (assurance, P2 x3), K (carnet, P1 x1), du dépôt, en attente',
      typeEnBase(idV) === '1' && typeEnBase(idA) === '2' && typeEnBase(idK) === '3'
      && [idV, idA, idK].every((x) => etat(x).startsWith('EN_ATTENTE') && depotDe(x) === DEPOT) && l0.V === pa.id + 'x2' && l0.A === pb.id + 'x3' && l0.K === pa.id + 'x1',
      JSON.stringify({ types: [typeEnBase(idV), typeEnBase(idA), typeEnBase(idK)], depots: [depotDe(idV), depotDe(idA), depotDe(idK)], etats: [etat(idV), etat(idA), etat(idK)], l0 }));

    await ecranDepot(p);
    await vues.choisir(p, 'depotextension #depotEcran', 'DEPOT E2E TITRE');
    await p.waitForTimeout(2500);
    if (!(await p.evaluate((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), CHAMP))) {
      await p.locator('.x-tab', { hasText: 'Saisir vente' }).first().click();
      await p.waitForTimeout(2000);
    }
    const NOM_DEPOT = ' – DEPOT E2E TITRE';
    const e0 = await ecran(p);
    ok('0. Dépôt d\'essai choisi en haut, vente neuve : « VENTE EN DÉPÔT – VENTE AU COMPTANT – DEPOT E2E TITRE »',
      e0.titre === 'VENTE EN DÉPÔT – VENTE AU COMPTANT' + NOM_DEPOT && e0.titreAffiche === e0.titre, JSON.stringify(e0));
    await vues.choisir(p, 'doventeendepot #typeVente', 'ssurance');
    await p.waitForTimeout(1500);
    const e00 = await ecran(p);
    ok('0. « Assurance » choisie à la main dans la vente neuve : « VENTE EN DÉPÔT – VENTE ASSURANCE – DEPOT E2E TITRE »',
      e00.titre === 'VENTE EN DÉPÔT – VENTE ASSURANCE' + NOM_DEPOT && e00.type === '2', JSON.stringify(e00));

    let n = 0;
    for (const cle of ['V', 'A', 'K', 'V', 'K', 'A', 'V']) {
      n++;
      const id = ids[cle];
      await rappeler(p, id);
      const e = await ecran(p);
      const attendu = typeEnBase(id);
      const titreOk = e.titre === 'VENTE EN DÉPÔT – ' + NATURES[attendu] + NOM_DEPOT && e.titreAffiche === e.titre;
      ok(`${n}. ${cle} rappelée : titre « VENTE EN DÉPÔT – ${NATURES[attendu]} – DEPOT E2E TITRE » (affiché = titre de l'écran)`, titreOk, JSON.stringify(e));
      ok(`${n}. ${cle} rappelée : combo « Type de vente » = type en base (${attendu}), vente ouverte = ${cle}`, e.type === attendu && e.courante === id, JSON.stringify(e));
    }

    /* bilan */
    ok('Bilan : lignes, types et dépôt de V, A, K inchangés, stock du dépôt et de l\'officine inchangés ; aucune vente close',
      lignes(idV) === l0.V && lignes(idA) === l0.A && lignes(idK) === l0.K && stocks() === stocks0
      && typeEnBase(idV) === '1' && typeEnBase(idA) === '2' && typeEnBase(idK) === '3'
      && [idV, idA, idK].every((x) => depotDe(x) === DEPOT)
      && q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('${idV}', '${idA}', '${idK}') AND str_STATUT = 'is_Closed'`) === '0',
      JSON.stringify({ l: [lignes(idV), lignes(idA), lignes(idK)], l0, stocks: stocks(), stocks0 }));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await Promise.race([b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]);
    const ventes = C.ventesDuTest();
    require('../outils/journal-saisie').retirer(ventes);
    C.nettoyer();
    nettoyerDepot();
    ok('Jeu d\'essai retiré : ventes, journal, clients, tiers payants, dépôt et son stock',
      q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${C.liste(ventes)})`) === '0'
      && q(`SELECT COUNT(*) FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID LIKE '${C.MARQUE}-TP-TVD%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}'`) === '0');
  }
  process.exit(C.bilan() ? 1 : 0);
})();
