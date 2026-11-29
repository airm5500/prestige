/* PLAN DU 29/11, POINT 9 : Ventes terminées, réédition d'une vente combinée (vente assurance + vente comptant liée).
 *  - préparation par le vrai écran de vente : vente assurance à un tiers-payant (70 %), deux articles (quantités 2 et 1),
 *    le second coché « C » : deux ventes closes et liées ;
 *  - Ventes terminées, icône « Réimprimer le ticket » :
 *      clic sur la vente à crédit (assurance) -> requête ticket/vo/{vo}?reedition=true ; ce qui sort : le ticket
 *      assurance SEUL, sans le ticket client combiné ;
 *      clic sur la vente comptant -> requête ticket/vno/{vno}?reedition=true ; ce qui sort : le ticket client combiné
 *      SEUL (pas le ticket comptant) ;
 *  - rapprochement : articles du ticket combiné = lignes des deux ventes en base (désignation, quantité, montant) ;
 *    ticket assurance = ligne de la vente assurance ;
 *  - non-régression : la réimpression sans « reedition » (autres écrans) sort toujours le ticket assurance ET le combiné ;
 *  - bilan : la réédition n'écrit rien (ventes, mouvements, règlements inchangés) ; aucune fenêtre ; aucune erreur JS.
 * Les impressions sont interceptées (rien ne part à l'imprimante) ; le contenu est lu par l'aperçu, même chemin.
 */
const C = require('../ligne-comptant/commun');
const { ok, q, A } = C;

(async () => {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre('KEY_PRIX_REF_CAISSE', '0');
  const TP = A.tiersPayant('P9', '1');
  const P1 = C.produitSimple(4);
  const P2 = C.produitSimple(5);
  const CIP1 = C.cip(P1);
  const CIP2 = C.cip(P2);
  A.ouvrirCaisse();
  const sess = await C.connecterEtOuvrirVente();
  const { p, api } = sess;
  const imprimes = [];
  try {
    await A.clientAssure(api, 'P9', [{ tp: TP, taux: 70 }]);
    await C.passerEnAssurance(p);
    await C.choisirClient(p, C.MARQUE + ' P9');
    await C.saisirBon(p, 1, C.MARQUE + '-BON-P9');
    await C.taperArticle(p, CIP1);
    await C.taperArticle(p, CIP1);
    await C.taperArticle(p, CIP2);
    const voId = await C.venteCourante(p);
    C.noterVente(voId);
    await C.cocher(p, CIP2);
    await p.waitForTimeout(800);
    const clot = await C.terminerVente(p, false);
    const vnoId = clot.venteLiee;
    C.noterVente(vnoId);
    ok('Préparation : deux ventes closes et liées (assurance qté 2, comptant qté 1)', clot.success === true && !!vnoId && C.venteLieeDe(voId) === vnoId && C.venteLieeDe(vnoId) === voId
      && /\/2\//.test(C.lignes(voId)) && /\/1\//.test(C.lignes(vnoId)), C.lignes(voId) + ' | ' + C.lignes(vnoId));
    const refVo = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + voId + "'");
    const refVno = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + vnoId + "'");
    const traces = () => [C.vente(voId), C.vente(vnoId), C.mouvements(voId), C.mouvements(vnoId), C.reglements(voId), C.reglements(vnoId), C.recettes(voId), C.recettes(vnoId)].map((x) => JSON.stringify(x)).join('#');
    const tracesAvant = traces();

    /* les impressions de l'ecran sont interceptees : rien a l'imprimante */
    await p.route(/\/api\/v1\/vente\/ticket\/(vo|vno)\/[^/?]+(\?.*)?$/, (route) => {
      if (route.request().method() === 'POST') { imprimes.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); }
      return route.continue();
    });
    await C.ouvrirEcran(p, 'ventemanager');
    await C.visible(p, 'ventemanager #query');
    const reimprimer = async (ref) => {
      await C.vues.cliquer(p, 'ventemanager #query');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(ref, { delay: 20 });
      await C.vues.cliquer(p, 'ventemanager #rechercher');
      const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
      await rangee.waitFor({ timeout: 30000 });
      const avant = imprimes.length;
      await rangee.locator('img[data-qtip="Réimprimer le ticket"]').first().click();
      for (let i = 0; i < 40 && imprimes.length === avant; i++) { await p.waitForTimeout(250); }
      return imprimes.slice(avant);
    };
    const rVo = await reimprimer(refVo);
    ok('Clic sur la vente à crédit : une requête ticket/vo/{vente assurance}?reedition=true', rVo.length === 1 && rVo[0].indexOf('/vente/ticket/vo/' + voId + '?reedition=true') >= 0, JSON.stringify(rVo));
    const rVno = await reimprimer(refVno);
    ok('Clic sur la vente comptant : une requête ticket/vno/{vente comptant}?reedition=true', rVno.length === 1 && rVno[0].indexOf('/vente/ticket/vno/' + vnoId + '?reedition=true') >= 0, JSON.stringify(rVno));

    /* contenu : meme chemin, sans impression */
    const apercu = (url) => p.evaluate(async (u) => (await fetch(u)).json(), url);
    const tVo = await apercu('../api/v1/vente/ticket/reedition/' + voId + '/apercu');
    const tVno = await apercu('../api/v1/vente/ticket/reedition/' + vnoId + '/apercu');
    const docs = (r) => (r && r.tickets) || [];
    ok('Aperçus de réédition lus sans erreur', tVo.success === true && tVno.success === true, JSON.stringify([tVo.success, tVno.success]));
    const dVo = docs(tVo), dVno = docs(tVno);
    const combine = (d) => d.filter((x) => x.modele === 'VENTE_MIXTE');
    ok('Réédition de la vente à crédit : le ticket assurance seul, aucun ticket combiné', dVo.length >= 1 && combine(dVo).length === 0, JSON.stringify(dVo.map((x) => x.modele)));
    ok('Réédition de la vente comptant : le ticket combiné seul', dVno.length === 1 && combine(dVno).length === 1, JSON.stringify(dVno.map((x) => x.modele)));
    const lu = dVno.length ? C.lireTicket(dVno[0]) : { articles: [] };
    const nom = (id) => q("SELECT TRIM(str_NAME) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'");
    const l1 = lu.articles.find((a) => a.designation && nom(P1.id).indexOf(a.designation.trim().slice(0, 12)) === 0);
    const l2 = lu.articles.find((a) => a.designation && nom(P2.id).indexOf(a.designation.trim().slice(0, 12)) === 0);
    ok('Ticket combiné = base : article assurance qté 2, article comptant qté 1, montants = lignes', l1 && l2 && l1.quantite === 2 && l2.quantite === 1
      && l1.montant === 2 * P1.pu && l2.montant === P2.pu, JSON.stringify(lu.articles));
    const luVo = dVo.length ? C.lireTicket(dVo[0]) : { articles: [] };
    ok('Ticket assurance = base : la seule ligne assurance (qté 2), pas la ligne comptant', luVo.articles.length === 1 && luVo.articles[0].quantite === 2, JSON.stringify(luVo.articles));

    /* non-regression : sans « reedition », la reimpression d'avant */
    const ancien = docs(await apercu('../api/v1/vente/ticket/vo/' + voId + '/apercu'));
    ok('Sans « reedition » (autres écrans) : ticket assurance ET ticket combiné, comme avant', ancien.length === dVo.length + 1 && combine(ancien).length === 1, JSON.stringify(ancien.map((x) => x.modele)));
    ok('Bilan : la réédition n\'a rien écrit (ventes, mouvements, règlements, recettes)', traces() === tracesAvant);
    ok('Aucune fenêtre surgissante', await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    await sess.b.close();
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
