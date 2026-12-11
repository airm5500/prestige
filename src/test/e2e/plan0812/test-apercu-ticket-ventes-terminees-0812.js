/* PLAN DU 08/12, POINT 7 : Ventes terminées, aperçu du ticket avant réimpression.
 * Jeu d'essai, préparé par le vrai écran de vente :
 *  - V1 : vente au comptant, deux articles (quantités 2 et 1, prix différents) ;
 *  - V2 / V3 : vente assurance (70 %) et sa vente comptant liée (article coché « C ») ;
 *  - D : la dernière vente en dépôt close de la base, lue seulement (aucune écriture).
 * Parcours : Ventes terminées, recherche de la référence, icône « Aperçu du ticket » ; une fenêtre montre les tickets
 * (images), « Fermer » ne sort rien, « Imprimer » ferme la fenêtre et passe par la même réimpression que l'icône
 * « Réimprimer le ticket » (requête interceptée : rien ne part à l'imprimante).
 * Contrôles :
 *  - rapprochement : images de la fenêtre = tickets de la route image (nombre, modèle, taille) ; texte de ces images =
 *    texte de la réédition (ticket/reedition/{id}/apercu, celui que l'icône imprime) = lignes de la vente en base
 *    (désignation, quantité, montant) ; V2 : ticket assurance seul ; V3 : ticket combiné seul ;
 *  - « Imprimer » = même requête que l'icône « Réimprimer le ticket », sur la même vente ;
 *  - bilan : l'aperçu n'écrit rien (vente, mouvements, règlements, recettes inchangés) ;
 *  - ergonomie (1280 × 600) : icône visible dans la colonne d'actions sans coupure, fenêtre dans l'écran, ticket entier
 *    en largeur ; aucune erreur JavaScript.
 */
const C = require('../ligne-comptant/commun');
const { ok, q, A, vues } = C;

/* cloture au comptant en especes, montant exact tape au clavier, « TERMINER LA VENTE », pas de ticket imprime
   (meme chemin que vente/test-comptant-associer-client-0412.js) */
async function cloturerComptant(p) {
  const net = await p.evaluate(() => { const x = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return x ? Number(x.montantNet) : 0; });
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    if (Number(String(await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue())).replace(/\D/g, '')) === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(500);
  const rep = p.waitForResponse((r) => /\/vente\/cloturer\/vno/.test(r.url()), { timeout: 120000 });
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const corps = await (await rep).json().catch(() => ({}));
  await p.waitForTimeout(1200);
  for (let i = 0; i < 3; i++) {
    const m = await vues.texteMessage(p);
    if (!m) { break; }
    await vues.repondre(p, /imprimer/i.test(m) ? 'no' : 'ok').catch(() => {});
    await p.waitForTimeout(500);
  }
  return corps;
}

(async () => {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre('KEY_PRIX_REF_CAISSE', '0');
  const TP = A.tiersPayant('AP7', '1');
  const P1 = C.produitSimple(4);
  const P2 = C.produitSimple(5);
  const P3 = C.produitSimple(3);
  A.ouvrirCaisse();
  const sess = await C.connecterEtOuvrirVente();
  const { p, api } = sess;
  const imprimes = [];
  try {
    /* V1 : comptant, quantites 2 et 1 */
    await C.taperArticle(p, C.cip(P1));
    await C.taperArticle(p, C.cip(P1));
    await C.taperArticle(p, C.cip(P3));
    const v1 = await C.venteCourante(p);
    C.noterVente(v1);
    const c1 = await cloturerComptant(p);
    ok('Préparation V1 : vente au comptant close (qté 2 et 1)', c1.success !== false && /is_Closed/.test(JSON.stringify(C.vente(v1))) && /\/2\//.test(C.lignes(v1)) && /\/1\//.test(C.lignes(v1)), C.lignes(v1));
    /* V2 + V3 : assurance et comptant lie */
    await C.nouvelleVente(p);
    await A.clientAssure(api, 'AP7', [{ tp: TP, taux: 70 }]);
    await C.passerEnAssurance(p);
    await C.choisirClient(p, C.MARQUE + ' AP7');
    await C.saisirBon(p, 1, C.MARQUE + '-BON-AP7');
    await C.taperArticle(p, C.cip(P1));
    await C.taperArticle(p, C.cip(P1));
    await C.taperArticle(p, C.cip(P2));
    const v2 = await C.venteCourante(p);
    C.noterVente(v2);
    await C.cocher(p, C.cip(P2));
    await p.waitForTimeout(800);
    const c2 = await C.terminerVente(p, false);
    const v3 = c2.venteLiee;
    C.noterVente(v3);
    ok('Préparation V2 / V3 : vente assurance et vente comptant liée closes', c2.success === true && !!v3 && C.venteLieeDe(v2) === v3, JSON.stringify(c2).slice(0, 200));
    const depot = q("SELECT CONCAT(lg_PREENREGISTREMENT_ID, '|', str_REF, '|', DATE_FORMAT(dt_UPDATED, '%d/%m/%Y')) FROM t_preenregistrement"
      + " WHERE lg_TYPE_VENTE_ID = '5' AND str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 ORDER BY dt_UPDATED DESC LIMIT 1");

    const ref = (id) => q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
    const traces = (ids) => ids.map((id) => [C.vente(id), C.mouvements(id), C.reglements(id), C.recettes(id)]).map((x) => JSON.stringify(x)).join('#');
    const toutes = [v1, v2, v3];
    const tracesAvant = traces(toutes);
    const tracesDepot = depot ? traces([depot.split('|')[0]]) : '';

    await p.route(/\/api\/v1\/vente\/ticket\/(vo|vno|depot)\/[^/?]+(\?.*)?$/, (route) => {
      if (route.request().method() === 'POST') { imprimes.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); }
      return route.continue();
    });
    await p.setViewportSize({ width: 1280, height: 600 });
    await C.ouvrirEcran(p, 'ventemanager');
    await C.visible(p, 'ventemanager #query');

    const chercher = async (reference, du) => {
      if (du) { await vues.saisir(p, 'ventemanager #dtStart', du); }
      await vues.cliquer(p, 'ventemanager #query');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(reference, { delay: 20 });
      await vues.cliquer(p, 'ventemanager #rechercher');
      const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: reference }).first();
      await rangee.waitFor({ timeout: 30000 });
      await p.waitForTimeout(500);
      return rangee;
    };
    const fenetreOuverte = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window[itemId=apercuTicketVente]')[0]; return !!(w && w.isVisible()); });
    const ouvrirApercu = async (rangee) => {
      const icone = rangee.locator('img[data-qtip="Aperçu du ticket"]').first();
      if (!(await icone.count())) { throw new Error('icône « Aperçu du ticket » absente'); }
      const boite = await icone.boundingBox();
      const col = await p.evaluate(() => { const c = Ext.ComponentQuery.query('ventemanager #actionsVente')[0]; const r = c.el.dom.getBoundingClientRect(); return { g: r.left, d: r.right }; });
      const reponse = p.waitForResponse((r) => /\/vente\/ticket\/(reedition|depot)\/[^/]+\/image/.test(r.url()), { timeout: 60000 });
      await icone.click();
      const json = await (await reponse).json();
      await p.locator('.apercu-ticket-image, .apercu-ticket-erreur').first().waitFor({ timeout: 30000 });
      await p.waitForTimeout(300);
      const vu = await p.evaluate(() => {
        const w = Ext.ComponentQuery.query('window[itemId=apercuTicketVente]')[0];
        const r = w.el.dom.getBoundingClientRect();
        const corps = w.down('#apercuTicketContenu').el.dom.getBoundingClientRect();
        const imgs = [...w.el.dom.querySelectorAll('.apercu-ticket-image')].map((i) => ({ modele: i.getAttribute('data-modele'), l: i.width, h: i.height, src: i.src.length, droite: i.getBoundingClientRect().right, gauche: i.getBoundingClientRect().left }));
        return { titre: w.title, dansEcran: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight, imgs, corps: { g: corps.left, d: corps.right },
          imprimerActif: !w.down('#apercuTicketImprimer').isDisabled(), erreur: (w.el.dom.querySelector('.apercu-ticket-erreur') || {}).textContent || null };
      });
      return { json, vu, iconeVisible: !!boite && boite.x >= col.g && boite.x + boite.width <= col.d && boite.x + boite.width <= 1280 };
    };
    const docs = (r) => (r && r.tickets) || [];
    const apercu = (url) => p.evaluate(async (u) => (await fetch(u)).json(), url);
    const nom = (id) => q("SELECT TRIM(str_NAME) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'");
    const article = (lu, prod) => lu.articles.find((a) => a.designation && nom(prod.id).indexOf(a.designation.trim().slice(0, 12)) === 0);

    const cas = [
      { nom: 'V1 comptant', id: v1, type: 'reedition', modeles: (m) => m.length === 1, lignes: [[P1, 2], [P3, 1]], print: '/vente/ticket/vno/' + v1 + '?reedition=true' },
      { nom: 'V2 assurance', id: v2, type: 'reedition', modeles: (m) => m.length >= 1 && m.indexOf('VENTE_MIXTE') < 0, lignes: [[P1, 2]], print: '/vente/ticket/vo/' + v2 + '?reedition=true' },
      { nom: 'V3 comptant liée', id: v3, type: 'reedition', modeles: (m) => m.length === 1 && m[0] === 'VENTE_MIXTE', lignes: [[P1, 2], [P2, 1]], print: '/vente/ticket/vno/' + v3 + '?reedition=true' }
    ];
    if (depot) {
      const [id, r, d] = depot.split('|');
      cas.push({ nom: 'D dépôt', id, ref: r, du: d, type: 'depot', modeles: (m) => m.length >= 1, lignes: null, print: '/vente/ticket/depot/' + id });
    }
    let premier = true;
    for (const k of cas) {
      const rangee = await chercher(k.ref || ref(k.id), k.du);
      const o = await ouvrirApercu(rangee);
      const modeles = docs(o.json).map((t) => t.modele);
      ok(k.nom + ' : fenêtre d\'aperçu ouverte, ticket dessiné, « Imprimer » actif', o.json.success === true && o.vu.imgs.length >= 1 && o.vu.imprimerActif && !o.vu.erreur && k.modeles(modeles),
        JSON.stringify({ modeles, erreur: o.vu.erreur, msg: o.json.msg }));
      ok(k.nom + ' : images de la fenêtre = tickets du serveur (nombre, ordre, modèle, taille)', o.vu.imgs.length === modeles.length
        && o.vu.imgs.every((im, i) => im.modele === modeles[i] && im.l === Math.round(o.json.tickets[i].largeurPoints / 1.5) && im.h === Math.round(o.json.tickets[i].hauteurPoints / 1.5) && im.src > 1000),
        JSON.stringify(o.vu.imgs.map((x) => [x.modele, x.l, x.h])));
      /* le texte de ce qui est dessine = la reedition que l'icone imprime = la base */
      const texte = await apercu('../api/v1/vente/ticket/' + k.type + '/' + k.id + '/image/texte');
      const reed = k.type === 'reedition' ? await apercu('../api/v1/vente/ticket/reedition/' + k.id + '/apercu') : null;
      ok(k.nom + ' : texte des images = texte de la réimpression (modèles, articles)', texte.success === true && JSON.stringify(docs(texte).map((t) => t.modele)) === JSON.stringify(modeles)
        && (!reed || (JSON.stringify(docs(reed).map((t) => t.modele)) === JSON.stringify(modeles)
          && JSON.stringify(docs(reed).map((t) => C.lireTicket(t).articles.map((a) => [a.designation, a.quantite, a.montant]))) === JSON.stringify(docs(texte).map((t) => C.lireTicket(t).articles.map((a) => [a.designation, a.quantite, a.montant]))))),
        JSON.stringify([docs(texte).map((t) => t.modele), reed && docs(reed).map((t) => t.modele)]));
      if (k.lignes) {
        const lu = C.lireTicket(docs(texte)[0]);
        const att = k.lignes.map(([prod, qte]) => { const a = article(lu, prod); return a && a.quantite === qte && a.montant === qte * prod.pu; });
        ok(k.nom + ' : articles du ticket = lignes de la vente en base (désignation, quantité, montant)', att.every(Boolean) && lu.articles.length === k.lignes.length, JSON.stringify(lu.articles));
      }
      if (premier) {
        ok('Ergonomie : icône « Aperçu du ticket » visible dans la colonne d\'actions, sans coupure (1280 × 600)', o.iconeVisible);
        ok('Ergonomie : fenêtre entière dans l\'écran, ticket entier en largeur', o.vu.dansEcran && o.vu.imgs.every((im) => im.gauche >= o.vu.corps.g && im.droite <= o.vu.corps.d), JSON.stringify(o.vu));
        const avant = imprimes.length;
        await p.locator('.x-window').filter({ visible: true }).getByText('Fermer', { exact: true }).click();
        await p.waitForTimeout(800);
        ok('« Fermer » : fenêtre fermée, rien imprimé', !(await fenetreOuverte()) && imprimes.length === avant, JSON.stringify(imprimes.slice(avant)));
        await (await ouvrirApercu(rangee));
        premier = false;
      }
      const avant = imprimes.length;
      await p.locator('.x-window').filter({ visible: true }).getByText('Imprimer', { exact: true }).click();
      for (let i = 0; i < 40 && imprimes.length === avant; i++) { await p.waitForTimeout(250); }
      const sortis = imprimes.slice(avant);
      ok(k.nom + ' : « Imprimer » ferme l\'aperçu et lance la réimpression de l\'icône (une requête, même vente)', !(await fenetreOuverte()) && sortis.length === 1 && sortis[0].indexOf(k.print) >= 0, JSON.stringify(sortis));
      /* meme requete que l'icone « Réimprimer le ticket » */
      const avant2 = imprimes.length;
      await rangee.locator('img[data-qtip="Réimprimer le ticket"]').first().click();
      for (let i = 0; i < 40 && imprimes.length === avant2; i++) { await p.waitForTimeout(250); }
      ok(k.nom + ' : même requête que l\'icône « Réimprimer le ticket »', imprimes.length === avant2 + 1 && imprimes[avant2] === sortis[0], JSON.stringify(imprimes.slice(avant2)));
    }
    if (!depot) { console.log('INFO  Cas D non joué : aucune vente de type dépôt (4 ou 5) dans la base ; aucune des 11 copies locales n’en a (09/12)'); }
    /* aperçu impossible (réponse en erreur du serveur) : message dans la fenêtre, « Imprimer » grisé, rien imprimé */
    const rangeeErr = await chercher(ref(v1));
    await p.route(/\/vente\/ticket\/reedition\/[^/]+\/image([?].*)?$/, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":false,"msg":"Ticket introuvable : essai"}' }), { times: 1 });
    const avantErr = imprimes.length;
    const oe = await ouvrirApercu(rangeeErr);
    ok('Aperçu impossible : message dans la fenêtre, « Imprimer » grisé', /Aperçu indisponible : Ticket introuvable : essai/.test(oe.vu.erreur || '') && !oe.vu.imprimerActif && oe.vu.imgs.length === 0, JSON.stringify(oe.vu));
    await p.locator('.x-window').filter({ visible: true }).getByText('Fermer', { exact: true }).click();
    await p.waitForTimeout(500);
    ok('Aperçu impossible : fenêtre fermée, rien imprimé', !(await fenetreOuverte()) && imprimes.length === avantErr);
    ok('Bilan : l\'aperçu n\'a rien écrit (ventes, mouvements, règlements, recettes)', traces(toutes) === tracesAvant && (!depot || traces([depot.split('|')[0]]) === tracesDepot));
    ok('Aucune fenêtre de message restée ouverte', await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())));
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
