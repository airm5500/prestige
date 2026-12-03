/* PLAN DU 03/12, POINT 16 : plantage « familleStock is null » a la cloture ou a l'annulation (vu en mai 2026).
 *
 * Cause : un produit de la vente n'a pas de ligne t_famille_stock pour l'emplacement de la vente (ligne retiree entre
 * l'ajout au panier et l'encaissement, produit d'un autre emplacement...). Le serveur levait alors une
 * NullPointerException, renvoyee telle quelle a la caissiere : « Cannot invoke ... because "familleStock" is null ».
 *
 * Le test joue le parcours de l'ecran de vente par son API (session du compte de test), retire la ligne de stock d'un
 * produit au bon moment, et affirme le comportement ATTENDU :
 *   - un message clair qui nomme le produit, jamais le texte technique ;
 *   - aucune ecriture (vente non encaissee, aucun mouvement de caisse ni de stock) ;
 *   - une fois la ligne de stock remise, la meme vente s'encaisse et le stock baisse exactement de la quantite
 *     (cas normal inchange).
 * FAIL = defaut reproduit. Jeu d'essai retire a la fin (ventes du compte de test, stocks et lignes remis).
 *
 * Lancement (seul, verrou des tests d'ecran pris) :
 *   BASE=http://localhost:17090/prestige node src/test/e2e/vente/test-stock-absent-0312.js
 */
const C = require('../audits/commun');
const { ok, q, exec, MARQUE } = C;

const TECHNIQUE = /is null|Cannot invoke|NullPointer|Exception/i;
const clair = (r, nom) => r && r.success === false && !TECHNIQUE.test(String(r.msg)) && String(r.msg).includes(nom)
  && /stock/i.test(String(r.msg));

(async () => {
  C.ouvrirCaisse();
  /* deux produits de prix differents, stocks differents */
  const P1 = C.produit(5, 40);
  const P2 = C.produit(9, 25);
  const nom = (p) => q("SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '" + p.id + "'");
  P1.nom = nom(P1); P2.nom = nom(P2);
  const sess = await C.connecter();
  const { api } = sess;
  const V = C.venteComptant(api);

  /* retrait / remise de la ligne de stock (referencee ailleurs : controles de cles suspendus le temps du geste) */
  const sauves = [];
  const retirerStock = (p) => {
    const t = MARQUE.toLowerCase() + '_p16_' + sauves.length;
    exec('DROP TABLE IF EXISTS ' + t + '; CREATE TABLE ' + t + " AS SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + p.id + "' AND lg_EMPLACEMENT_ID = '1'");
    const remise = 'SET FOREIGN_KEY_CHECKS = 0; INSERT IGNORE INTO t_famille_stock SELECT * FROM ' + t + '; SET FOREIGN_KEY_CHECKS = 1; DROP TABLE IF EXISTS ' + t;
    const r = { fait: false, sql: remise };
    C.etat.restaurations.push(remise);
    sauves.push(r);
    exec("SET FOREIGN_KEY_CHECKS = 0; DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + p.id + "' AND lg_EMPLACEMENT_ID = '1'; SET FOREIGN_KEY_CHECKS = 1");
    return () => { exec(remise); r.fait = true; C.etat.restaurations.splice(C.etat.restaurations.indexOf(remise), 1); };
  };
  const traces = (v) => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '" + v + "'),"
    + " (SELECT COUNT(*) FROM hmvtproduit WHERE pkey IN (SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "')),"
    + " (SELECT COUNT(*) FROM t_recettes WHERE str_REF_FACTURE = '" + v + "'))");
  const cas = async (id, f) => { try { await f(); } catch (e) { ok(id + ' : déroulé sans exception', false, e.stack); } };

  try {
    /* 1. cloture comptant : la ligne de stock disparait entre l'ajout et l'encaissement */
    await cas('Clôture', async () => {
      const s1 = C.stock(P1); const s2 = C.stock(P2);
      const v = await V.ajouter(P1, 2);
      await V.ajouter(P2, 3, v);
      ok('Précondition : vente de 2 × P1 et 3 × P2 en cours', !!v && C.vente(v).statut === 'is_Process', v);
      const remettre = retirerStock(P2);
      const net = await api('POST', '../api/v1/vente/net/vno', { venteId: v, remiseId: '', checkUg: false });
      ok('Montant à payer : calculé sans erreur technique malgré la ligne de stock absente', net.success !== false && !TECHNIQUE.test(JSON.stringify(net)),
        JSON.stringify(net).slice(0, 200));
      const c = await V.cloturer(v);
      ok('Clôture refusée par un message clair qui nomme le produit (' + P2.nom + '), sans « familleStock is null »', clair(c, P2.nom), JSON.stringify({ s: c.success, m: c.msg }));
      ok('Clôture refusée : aucune trace (vente en cours, 0 mouvement de caisse, 0 mouvement de stock, 0 recette), stock de P1 inchangé',
        C.vente(v).statut === 'is_Process' && traces(v) === '0|0|0' && C.stock(P1) === s1, 'statut ' + C.vente(v).statut + ' ; caisse|stock|recette ' + traces(v) + ' ; stock P1 ' + s1 + ' → ' + C.stock(P1));
      remettre();
      const c2 = await V.cloturer(v);
      ok('Ligne de stock remise : la même vente s\'encaisse, stocks −2 et −3 exactement (cas normal inchangé), un mouvement de caisse',
        c2.success === true && C.stock(P1) === s1 - 2 && C.stock(P2) === s2 - 3 && traces(v).split('|')[0] === '1',
        JSON.stringify({ s: c2.success, m: c2.msg }) + ' ; P1 ' + s1 + ' → ' + C.stock(P1) + ' ; P2 ' + s2 + ' → ' + C.stock(P2) + ' ; traces ' + traces(v));
    });

    /* 2. ajout au panier d'un produit sans ligne de stock */
    await cas('Ajout', async () => {
      const remettre = retirerStock(P1);
      const r = await api('POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: P1.id, itemPu: P1.pu, qte: 1, qteServie: 1,
        devis: false, prevente: false, remiseId: '', userVendeurId: C.ADMIN, venteId: null });
      if (r.data && r.data.lgPREENREGISTREMENTID) { C.etat.ventes.push(r.data.lgPREENREGISTREMENTID); }
      remettre();
      ok('Ajout au panier refusé par un message clair qui nomme le produit, sans erreur technique', clair(r, P1.nom), JSON.stringify({ s: r.success, m: r.msg }));
    });

    /* 3. modification d'une vente encaissee : le produit retire de la copie n'a plus de ligne de stock */
    await cas('Modification', async () => {
      const v = await V.ajouter(P1, 1);
      await V.ajouter(P2, 2, v);
      const c0 = await V.cloturer(v);
      ok('Précondition : vente de 1 × P1 et 2 × P2 encaissée', c0.success === true, JSON.stringify({ s: c0.success, m: c0.msg }));
      const s1 = C.stock(P1);
      const m = await api('PUT', '../api/v1/vente/modifier-vente-terme/' + v);
      const copie = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_PARENT_ID = '" + v + "' AND copy = 1 AND str_STATUT = 'is_Process' LIMIT 1");
      ok('Précondition : modification ouverte (copie en cours)', !!copie, JSON.stringify(m).slice(0, 160));
      C.etat.ventes.push(copie);
      const ligneP2 = q("SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + copie + "' AND lg_FAMILLE_ID = '" + P2.id + "'");
      await api('POST', '../api/v1/vente/remove/vno/item/' + ligneP2, {});
      const remettre = retirerStock(P2);
      const c = await V.cloturer(copie, { vendeur: C.AUTRE_VENDEUR });
      const annulees = q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '" + v + "' AND int_PRICE < 0");
      remettre();
      ok('Modification refusée par un message clair qui nomme le produit retiré (' + P2.nom + '), sans erreur technique', clair(c, P2.nom), JSON.stringify({ s: c.success, m: c.msg }));
      ok('Modification refusée : vente d\'origine non annulée, copie en cours, stock de P1 inchangé',
        !C.vente(v).annulee && annulees === '0' && C.vente(copie).statut === 'is_Process' && C.stock(P1) === s1,
        'origine annulée ? ' + C.vente(v).annulee + ' ; contre-passations ' + annulees + ' ; copie ' + C.vente(copie).statut + ' ; P1 ' + s1 + ' → ' + C.stock(P1));
    });

    /* 4. annulation (deja protegee depuis l'audit N1 du 25/10) : non-regression */
    await cas('Annulation', async () => {
      const v = await V.vendre(P1, 1);
      const remettre = retirerStock(P1);
      const a = await api('GET', '../api/v1/vente/annulation/' + v);
      remettre();
      ok('Annulation refusée par un message clair qui nomme le produit, vente non annulée', clair(a, P1.nom) && !C.vente(v).annulee,
        JSON.stringify({ s: a.success, m: a.msg }) + ' ; annulée ? ' + C.vente(v).annulee);
      const s = C.stock(P1);
      const a2 = await api('GET', '../api/v1/vente/annulation/' + v);
      ok('Ligne remise : l\'annulation passe et rend exactement 1 boîte', a2.success === true && C.stock(P1) === s + 1, JSON.stringify({ s: a2.success, m: a2.msg }) + ' ; ' + s + ' → ' + C.stock(P1));
    });
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } finally {
    await sess.b.close();
    sauves.filter((r) => !r.fait).forEach((r) => { exec(r.sql); r.fait = true; C.etat.restaurations.splice(C.etat.restaurations.indexOf(r.sql), 1); });
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
