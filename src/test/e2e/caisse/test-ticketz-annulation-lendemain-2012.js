/* DÉFAUT SOUPÇONNÉ PAR CODEX LE 20/12, POINT 2 : TICKET Z ET ANNULATION UN AUTRE JOUR.
 * GenerateTicketServiceImpl (calcul du ticket Z, mode espèces) n'ajoute le reste dû d'un mouvement que s'il est
 * positif ; l'annulation un autre jour crée une contre-écriture datée du jour d'annulation, au reste NÉGATIF, que la
 * balance additionne (valeurs signées).
 * Scénario : vente au comptant laissée en différé au jour J (la veille), annulée à J+1 (aujourd'hui) par la route de
 * l'écran (« Annuler » : POST /vente/{id}/annuler). La vente est faite par l'API de l'écran de vente, puis ramenée à la
 * veille (dates de la vente, de son mouvement de caisse, de ses règlements et de sa dette), comme une vente de la
 * veille : aucun écran ne permet de vendre « hier ».
 * Jeux variés : A. 3 boîtes, rien encaissé (tout en différé) ; B. 2 boîtes, 300 F reçus (différé partiel).
 * Attendu (bilan) :
 *   J+1 : différé du ticket Z (TOTAL DIFFERE) = différé clients de la balance = −restes dus ;
 *   période J..J+1 : vente puis annulation, le différé ne bouge ni au ticket Z ni à la balance (+0).
 * FAIL = défaut confirmé. Lancement seul :
 *   BASE=http://localhost:13090/prestige node src/test/e2e/caisse/test-ticketz-annulation-lendemain-2012.js
 */
const { C, aujourdhui, hier, balance, ticketZ, client, mouvement } = require('./defauts-caisse-2012-commun');
const { ok, q, exec } = C;

const J1 = aujourdhui(), J = hier();

function ramenerVeille(v) {
  exec("UPDATE t_preenregistrement SET dt_CREATED = dt_CREATED - INTERVAL 1 DAY, dt_UPDATED = dt_UPDATED - INTERVAL 1 DAY,"
    + " completion_date = completion_date - INTERVAL 1 DAY WHERE lg_PREENREGISTREMENT_ID = '" + v + "';"
    + "UPDATE mvttransaction SET createdAt = createdAt - INTERVAL 1 DAY, mvtdate = mvtdate - INTERVAL 1 DAY WHERE pkey = '" + v + "';"
    + "UPDATE vente_reglement SET mvtDate = mvtDate - INTERVAL 1 DAY WHERE vente_id = '" + v + "';"
    + "UPDATE t_preenregistrement_detail SET dt_CREATED = dt_CREATED - INTERVAL 1 DAY, dt_UPDATED = dt_UPDATED - INTERVAL 1 DAY WHERE lg_PREENREGISTREMENT_ID = '" + v + "';"
    + "UPDATE t_preenregistrement_compte_client SET dt_CREATED = dt_CREATED - INTERVAL 1 DAY, dt_UPDATED = dt_UPDATED - INTERVAL 1 DAY WHERE lg_PREENREGISTREMENT_ID = '" + v + "';"
    + "UPDATE t_recettes SET dt_CREATED = dt_CREATED - INTERVAL 1 DAY, dt_UPDATED = dt_UPDATED - INTERVAL 1 DAY WHERE str_REF_FACTURE = '" + v + "'");
}

(async () => {
  C.ouvrirCaisse();
  const P = C.produit(9, 300);
  const sess = await C.connecter();
  const { api } = sess;
  const V = C.venteComptant(api);
  try {
    /* avant : période J..J+1 (la vente y entrera) et J+1 seul */
    const zP0 = await ticketZ(api, J, J1), bP0 = await balance(api, '1', J, J1);
    const CAS = [{ id: 'A', qte: 3, recu: 0 }, { id: 'B', qte: 2, recu: 300 }];
    const ventes = [];
    let restes = 0;
    for (const k of CAS) {
      const cl = client('ZJ' + k.id);
      const v = await V.ajouter(P, k.qte);
      const c = await V.cloturer(v, { mode: '4', clientId: cl, recu: k.recu });
      const m = mouvement(v);
      ok(k.id + ' précondition : vente de ' + k.qte + ' boîtes (' + m.net + ' F) laissée en différé, reste dû ' + m.reste + ' F',
        c.success === true && m.reste === m.net - k.recu && m.reste > 0, JSON.stringify({ succes: c.success, msg: c.msg, mvt: m }));
      ramenerVeille(v);
      ok(k.id + ' précondition : vente ramenée à la veille (' + J + ')', q("SELECT mvtdate FROM mvttransaction WHERE pkey = '" + v + "'") === J);
      ventes.push(v);
      restes += m.reste;
    }
    const zP1 = await ticketZ(api, J, J1), bP1 = await balance(api, '1', J, J1);
    ok('Contrôle (période J..J+1, avant annulation) : la vente différée entre au ticket Z et à la balance pour le même reste dû (+' + restes + ')',
      zP1.differe - zP0.differe === restes && bP1.differe - bP0.differe === restes,
      'Z ' + zP0.differe + ' -> ' + zP1.differe + ' ; balance ' + bP0.differe + ' -> ' + bP1.differe);
    const zJ1a = await ticketZ(api, J1), bJ1a = await balance(api, '1', J1);
    for (const v of ventes) {
      const r = await api('POST', '../api/v1/vente/' + v + '/annuler');
      const contre = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '" + v + "' AND int_PRICE < 0 LIMIT 1");
      if (contre) { C.etat.ventes.push(contre); }
      const m = contre ? mouvement(contre) : {};
      ok('Précondition : annulation à J+1 acceptée, contre-écriture datée du jour au reste négatif', r.success === true && m.reste < 0
        && q("SELECT mvtdate FROM mvttransaction WHERE pkey = '" + contre + "'") === J1, JSON.stringify({ succes: r.success, msg: r.msg, mvt: m }));
    }
    const zJ1b = await ticketZ(api, J1), bJ1b = await balance(api, '1', J1);
    const dZ = zJ1b.differe - zJ1a.differe, dB = bJ1b.differe - bJ1a.differe;
    ok('Contrôle : la balance de J+1 porte −' + restes + ' de différé (annulation)', dB === -restes, 'balance J+1 ' + bJ1a.differe + ' -> ' + bJ1b.differe);
    ok('Attendu : à J+1, le différé du ticket Z suit la balance (Δ Z = Δ balance = −' + restes + ')', dZ === dB,
      'Z J+1 ' + zJ1a.differe + ' -> ' + zJ1b.differe + ' (Δ ' + dZ + ') ; balance Δ ' + dB);
    const zP2 = await ticketZ(api, J, J1), bP2 = await balance(api, '1', J, J1);
    ok('Attendu : sur J..J+1 (vente puis annulation), différé inchangé au ticket Z (+0)', zP2.differe - zP0.differe === 0,
      'Z J..J+1 ' + zP0.differe + ' -> ' + zP2.differe);
    ok('Contrôle : sur J..J+1, différé inchangé à la balance (+0)', bP2.differe - bP0.differe === 0, 'balance J..J+1 ' + bP0.differe + ' -> ' + bP2.differe);
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
    process.exitCode = C.bilan() ? 1 : 0;
  }
})();
