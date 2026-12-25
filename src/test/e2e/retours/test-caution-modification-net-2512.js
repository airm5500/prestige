/* CAUTION CARNET : NET D'UNE VENTE MODIFIÉE ET ENCOURS APRÈS ANNULATION (suites du 25/12).
 *
 * N1 à N9. modifier une vente sous caution déductible donne le même résultat que vendre directement la nouvelle
 *   quantité : la part de la vente remplacée revient à la caution, elle compte donc comme disponible. Avant : caution
 *   épuisée par la vente même que l'on modifie, le client payait une seconde fois. Chaque cas compare le net affiché, le
 *   ticket, la base, la caisse (mouvements et recettes de toute la chaîne de la vente), le solde du client, la caution,
 *   son relevé, l'encours et le stock.
 * A1 à A7. l'annulation simple d'une vente sous caution rend la part à la caution et laisse l'encours tel quel (la part
 *   n'y a jamais été) ; hors caution et sous caution informative, l'encours diminue de la part, comme avant.
 * I1 à I4. « Modifier infos client » sur une vente sous caution (relecture Codex 5) : la part n'entre dans l'encours que
 *   si l'organisme n'est plus celui de la caution ; annulée ou modifiée ensuite, la vente ne laisse rien derrière elle.
 * Les données d'essai sont retirées à la fin, même en cas d'échec.
 */
const C = require('../audits/commun');
const { ok, q } = C;

const TPS = [];
const ids = () => TPS.map((x) => "'" + x + "'").join(',') || "''";
const caution = (tp) => q("SELECT CONCAT_WS('/', montant, conso) FROM caution WHERE tiersPayant_id = '" + tp + "'");
const n = (sql) => Number(q(sql).replace('NULL', '') || 0);
function retirerCautions() {
  C.exec('UPDATE t_preenregistrement SET caution_id = NULL WHERE caution_id IN (SELECT id FROM caution WHERE tiersPayant_id IN (' + ids() + '));'
    + ' DELETE FROM caution_historique WHERE caution_id IN (SELECT id FROM caution WHERE tiersPayant_id IN (' + ids() + '));'
    + ' DELETE FROM caution WHERE tiersPayant_id IN (' + ids() + ')');
}
const chiffres = (t) => Number(String(t || '').replace(/[^\d-]/g, '')) || 0;

(async () => {
  const nbAvant = n('SELECT COUNT(*) FROM caution');
  C.ouvrirCaisse();
  const P = C.produit(9, 400), pu = P.pu;
  const s = await C.connecter();
  const { api } = s;
  const VO = C.venteAssurance(api);
  let no = 0;
  const bon = (lien) => [{ lien, taux: 100, bon: C.MARQUE + '-CN-' + (++no) }];
  const annuler = (v) => api('POST', '../api/v1/vente/' + v + '/annuler', null, { 'X-Client-Ref': 'E2E-CN-' + (++no) + '-' + Date.now() });
  const ENCOURS = 7000;
  /* un organisme carnet, sa caution éventuelle, un encours de départ */
  const organisme = async (montant, type, reglages) => {
    const tp = C.tiersPayant('CN' + TPS.length, '2', reglages); TPS.push(tp);
    if (montant) {
      /* deux versements du même montant à moins de 15 s sont refusés : montant unique, puis ramené à celui du cas */
      const r = await api('POST', '../api/v1/cautions', { tiersPayantId: tp, montant: 100000 + TPS.length });
      if (caution(tp) !== (100000 + TPS.length) + '/0') { throw new Error('caution non créée : ' + JSON.stringify(r).slice(0, 200)); }
      C.exec('UPDATE caution SET montant = ' + montant + " WHERE tiersPayant_id = '" + tp + "'");
      if (type) { C.exec("UPDATE caution SET deductible = 0 WHERE tiersPayant_id = '" + tp + "'"); }
    }
    return tp;
  };
  const client = async (nom, tps) => C.clientAssure(api, nom, tps.map((tp) => ({ tp, taux: 100 })));
  const poserEncours = () => C.exec('UPDATE t_tiers_payant SET db_CONSOMMATION_MENSUELLE = ' + ENCOURS + ' WHERE lg_TIERS_PAYANT_ID IN (' + ids() + '); UPDATE t_compte_client_tiers_payant SET db_CONSOMMATION_MENSUELLE = '
    + ENCOURS + ' WHERE lg_TIERS_PAYANT_ID IN (' + ids() + ')');
  const encours = (cl, tp) => C.encoursTp(tp) + '/' + C.encoursLien(cl.lien(tp));
  const modifier = async (v, qte) => {
    const r = await api('PUT', '../api/v1/vente/modifier-vente-terme/' + v);
    const copie = q("SELECT IFNULL(MAX(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_PARENT_ID = '" + v + "' AND copy = 1 AND str_STATUT = 'is_Process'");
    if (!copie) { throw new Error('modification non ouverte : ' + JSON.stringify(r).slice(0, 200)); }
    C.etat.ventes.push(copie);
    const l = q("SELECT CONCAT_WS('/', lg_PREENREGISTREMENT_DETAIL_ID, int_QUANTITY) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + copie + "'").split('/');
    if (qte !== Number(l[1])) {
      await api('POST', '../api/v1/vente/update/item/vno', { itemId: l[0], itemPu: pu, qte, qteServie: qte });
      if (n("SELECT int_QUANTITY FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID = '" + l[0] + "'") !== qte) { throw new Error('quantité non modifiée'); }
    }
    return copie;
  };
  /* toute la chaîne : ventes et contre-écritures */
  const chaine = (vs) => { const l = vs.map((x) => "'" + x + "'").join(',');
    return q("SELECT GROUP_CONCAT(QUOTE(lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (" + l + ") OR lg_PREENGISTREMENT_ANNULE_ID IN (" + l + ")"); };
  const ticket = async (v) => {
    const r = await api('GET', '../api/v1/vente/ticket/vo/' + v + '/apercu');
    const paires = [];
    ((r.tickets || [])[0] || { blocs: [] }).blocs.forEach((b) => b.elements.forEach((e) => { if (e.genre === 'PAIRE' || e.genre === 'ENCADRE') { paires.push([String(e.a), chiffres(e.b)]); } }));
    const net = paires.find((x) => /net/i.test(x[0]) && /payer/i.test(x[0])), org = paires.find((x) => x[0].indexOf(C.MARQUE) === 0);
    /* net nul : le ticket n'a pas de « NET À PAYER », la part du client (0) fait foi */
    const client0 = paires.find((x) => /part du client/i.test(x[0]));
    return { net: net ? net[1] : client0 && client0[1] === 0 ? 0 : null, part: org ? org[1] : null, paires };
  };
  const releve = async (tp) => { const r = await api('GET', '../api/v1/cautions/ventes?idCaution=' + q("SELECT id FROM caution WHERE tiersPayant_id = '" + tp + "'"));
    return (r.data || []).reduce((x, l) => x + Number(l.caution), 0); };

  /* vend quantites[0], puis modifie de proche en proche ; résultat attendu = vente directe de la dernière quantité */
  const cas = async (nom, versee, quantites, opts) => {
    const o = opts || {};
    const tp = await organisme(versee), cl = await client('CN' + TPS.length, [tp]), lien = cl.lien(tp);
    poserEncours();
    const st = C.stock(P), vs = [];
    let r;
    for (const [i, qte] of quantites.entries()) {
      const fin = i === quantites.length - 1;
      const t = bon(lien);
      const v = i === 0 ? await VO.ajouter(cl, t, P, qte, null, '3') : await modifier(vs[i - 1], qte);
      vs.push(v);
      r = await VO.cloturer(cl, v, t, Object.assign({ typeVente: '3' }, fin && o.differe ? { mode: '4', recu: 0 } : {}));
      if (!r.success) { ok(nom + ' : clôture acceptée', false, [r.msg, r.net && r.net.montantNet, r.net && r.net.montantTp]); return; }
    }
    const derniere = vs[vs.length - 1], prix = quantites[quantites.length - 1] * pu;
    const part = Math.min(versee, prix), net = prix - part;
    const t = await ticket(derniere), l = chaine(vs);
    const base = q("SELECT CONCAT_WS('/', p.int_CUST_PART, SUM(x.int_PRICE)) FROM t_preenregistrement p JOIN t_preenregistrement_compte_client_tiers_payent x ON x.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID WHERE p.lg_PREENREGISTREMENT_ID = '" + derniere + "'");
    ok(nom + ' : net et part affichés = ceux d\'une vente directe (' + net + ' et ' + part + ')', r.net.montantNet === net && r.net.montantTp === part, [r.net.montantNet, r.net.montantTp]);
    ok(nom + ' : ticket et base = écran', t.net === net && t.part === part && base === net + '/' + part, JSON.stringify([t, base]));
    ok(nom + ' : caution = versée - part, consommation = part = relevé, encours inchangé', caution(tp) === (versee - part) + '/' + part && await releve(tp) === part && encours(cl, tp) === ENCOURS + '/' + ENCOURS,
      [caution(tp), await releve(tp), encours(cl, tp)]);
    const du = o.differe ? net : 0;
    const caisse = [n('SELECT SUM(int_AMOUNT) FROM t_recettes WHERE str_REF_FACTURE IN (' + l + ')'), n('SELECT SUM(montantRegle) FROM mvttransaction WHERE pkey IN (' + l + ')'),
      n('SELECT SUM(montantRestant) FROM mvttransaction WHERE pkey IN (' + l + ')'), n('SELECT SUM(montantCredit) FROM mvttransaction WHERE pkey IN (' + l + ')')];
    ok(nom + ' : caisse de toute la chaîne = ' + (net - du) + ' encaissés, ' + du + ' dus, ' + part + ' à l\'organisme', caisse.join('/') === [net - du, net - du, du, part].join('/'), caisse);
    const solde = n("SELECT SUM(int_PRICE_RESTE) FROM t_preenregistrement_compte_client WHERE lg_PREENREGISTREMENT_ID IN (" + l + ") AND str_STATUT <> 'delete'");
    ok(nom + ' : solde du client = ' + du + ', stock = nouvelle quantité', solde === du && C.stock(P) === st - quantites[quantites.length - 1], [solde, C.stock(P) - st]);
    return { tp, cl, derniere, st };
  };

  try {
    await cas('N1. quantité augmentée (2 à 5, caution pour 3)', 3 * pu, [2, 5]);
    await cas('N2. quantité diminuée (2 à 1, caution épuisée)', 2 * pu, [2, 1]);
    await cas('N3. quantité inchangée (bon corrigé, caution épuisée)', 2 * pu, [2, 2]);
    await cas('N4. caution épuisée exactement par la nouvelle quantité (2 à 3, caution pour 3)', 3 * pu, [2, 3]);
    const n5 = await cas('N5. première vente couverte en partie (3 à 2, caution pour 1 et 100 F)', pu + 100, [3, 2]);
    await cas('N6. modifiée deux fois (2 à 4, puis à 1, caution pour 3)', 3 * pu, [2, 4, 1]);
    await cas('N7. reste du client en différé (2 à 3, caution pour 2)', 2 * pu, [2, 3], { differe: true });

    /* N8 : la modification passe à un autre organisme, qui a sa propre caution */
    {
      const a = await organisme(2 * pu), b = await organisme(pu), cl = await client('CN8', [a, b]);
      const o = await VO.vendre(cl, bon(cl.lien(a)), P, 2, { typeVente: '3' });
      const c = await modifier(o.v, 2);
      await api('GET', '../api/v1/vente/removetp/' + cl.lien(a) + '/' + c);
      await api('POST', '../api/v1/vente/addtp/' + c, { typeVenteId: cl.lien(b), qte: 100 });
      const r = await VO.cloturer(cl, c, bon(cl.lien(b)), { typeVente: '3' });
      ok('N8. autre organisme : seule sa caution compte, celle du premier est rendue', r.success && r.net.montantTp === pu && r.net.montantNet === pu && caution(a) === 2 * pu + '/0' && caution(b) === '0/' + pu,
        JSON.stringify([r.msg, r.net.montantNet, r.net.montantTp, caution(a), caution(b), C.lignesTp(c)]));
    }
    /* N9 : caution informative, la vente reste à crédit */
    {
      const tp = await organisme(2 * pu, 'informative'), cl = await client('CN9', [tp]);
      poserEncours();
      const o = await VO.vendre(cl, bon(cl.lien(tp)), P, 2, { typeVente: '3' });
      const c = await modifier(o.v, 3), r = await VO.cloturer(cl, c, bon(cl.lien(tp)), { typeVente: '3' });
      const att = ENCOURS + 3 * pu;
      ok('N9. caution informative : part entière à crédit, caution intacte, encours = nouvelle part', r.success && r.net.montantNet === 0 && r.net.montantTp === 3 * pu && caution(tp) === 2 * pu + '/0' && encours(cl, tp) === att + '/' + att,
        JSON.stringify([r.msg, r.net.montantNet, r.net.montantTp, caution(tp), encours(cl, tp)]));
      const an = await annuler(c);
      ok('A5. annulation sous caution informative : la part sort de l\'encours, comme avant', an.success && encours(cl, tp) === ENCOURS + '/' + ENCOURS && caution(tp) === 2 * pu + '/0', [an.msg, encours(cl, tp), caution(tp)]);
    }

    /* A1 à A7 : annulation simple */
    const annulation = async (nom, versee, qte, attendu, reglages) => {
      const tp = await organisme(versee, null, reglages), cl = await client('CNA' + TPS.length, [tp]);
      poserEncours(); C.exec("UPDATE t_tiers_payant SET account = 5000 WHERE lg_TIERS_PAYANT_ID = '" + tp + "'");
      const compte = () => n("SELECT account FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '" + tp + "'");
      const st = C.stock(P), o = await VO.vendre(cl, bon(cl.lien(tp)), P, qte, { typeVente: '3' });
      const pendant = encours(cl, tp) + ' ' + compte(), an = await annuler(o.v), l = chaine([o.v]);
      ok(nom, an.success && pendant === attendu && encours(cl, tp) === ENCOURS + '/' + ENCOURS && compte() === 5000 && (caution(tp) || '') === (versee ? versee + '/0' : '')
        && C.stock(P) === st && n('SELECT SUM(int_AMOUNT) FROM t_recettes WHERE str_REF_FACTURE IN (' + l + ')') === 0, JSON.stringify([an.msg, 'pendant ' + pendant, 'après ' + encours(cl, tp) + ' ' + compte(), caution(tp), C.stock(P) - st]));
    };
    const meme = ENCOURS + '/' + ENCOURS + ' 5000', plus = (ENCOURS + 2 * pu) + '/' + (ENCOURS + 2 * pu) + ' 5000';
    await annulation('A1. annulation simple sous caution : encours inchangé, caution et stock rendus', 5 * pu, 2, meme);
    await annulation('A2. vente couverte en partie par la caution : idem', pu + 100, 2, meme);
    const stAvant3 = C.stock(P);
    const an3 = await annuler(n5.derniere), st3 = C.stock(P);
    ok('A3. annulation d\'une vente déjà modifiée : encours inchangé, caution et stock rendus', an3.success && encours(n5.cl, n5.tp) === ENCOURS + '/' + ENCOURS && caution(n5.tp) === (pu + 100) + '/0' && st3 === stAvant3 + 2, [an3.msg, encours(n5.cl, n5.tp), caution(n5.tp)]);
    await annulation('A4. sans caution : la part entre dans l\'encours, puis en sort, comme avant', 0, 2, plus);
    await annulation('A6. organisme géré comme dépôt, sous caution : son compte n\'est pas touché', 5 * pu, 2, meme, 'is_depot = 1');
    await annulation('A7. organisme géré comme dépôt, sans caution : son compte prend la part, puis la rend', 0, 2, ENCOURS + '/' + ENCOURS + ' ' + (5000 + 2 * pu), 'is_depot = 1');

    /* I1 à I4 : client ou organisme changé après la vente */
    const infos = async (v, cl, tp) => { const r = await api('POST', '../api/v1/vente/updateclientortierpayant', { clientId: cl.clientId, ayantDroitId: cl.ayantDroitId, venteId: v,
      tierspayants: [{ compteTp: cl.lien(tp), numBon: C.MARQUE + '-CN-' + (++no), taux: 100, itemId: q("SELECT lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + v + "'"), principal: true }] });
      if (!r.success) { throw new Error('infos client : ' + JSON.stringify(r).slice(0, 200)); } };
    const E0 = ENCOURS + '/' + ENCOURS, E2 = (ENCOURS + 2 * pu) + '/' + (ENCOURS + 2 * pu);
    const deuxOrganismes = async () => { const a = await organisme(5 * pu), b = await organisme(0), cl = await client('CNI' + TPS.length, [a, b]); poserEncours();
      const o = await VO.vendre(cl, bon(cl.lien(a)), P, 2, { typeVente: '3' }); await infos(o.v, cl, b);
      return { a, b, cl, v: o.v, st: C.stock(P) + 2, etat: () => [encours(cl, a), encours(cl, b), caution(a)].join(' | ') }; };
    {
      const x = await deuxOrganismes(), pendant = x.etat(), an = await annuler(x.v);
      ok('I1. passée à un organisme sans caution : la part entre dans son encours, l\'encours du premier ne bouge pas', pendant === [E0, E2, 3 * pu + '/' + 2 * pu].join(' | '), pendant);
      ok('I1. puis annulée : elle sort de son encours, la caution du premier est rendue', an.success && x.etat() === [E0, E0, 5 * pu + '/0'].join(' | ') && C.stock(P) === x.st, [an.msg, x.etat(), C.stock(P) - x.st]);
    }
    {
      const x = await deuxOrganismes(), c = await modifier(x.v, 3), r = await VO.cloturer(x.cl, c, bon(x.cl.lien(x.b)), { typeVente: '3' });
      const e3 = (ENCOURS + 3 * pu) + '/' + (ENCOURS + 3 * pu);
      ok('I2. puis modifiée de 2 à 3 : seule la nouvelle part est dans l\'encours, la caution du premier est rendue', r.success && x.etat() === [E0, e3, 5 * pu + '/0'].join(' | '), [r.msg, x.etat()]);
    }
    {
      const x = await deuxOrganismes(); await infos(x.v, x.cl, x.a);
      const pendant = x.etat(), an = await annuler(x.v);
      ok('I3. revenue à son organisme, puis annulée : aucun encours laissé, caution rendue', pendant === [E0, E0, 3 * pu + '/' + 2 * pu].join(' | ') && an.success && x.etat() === [E0, E0, 5 * pu + '/0'].join(' | '), [pendant, x.etat()]);
    }
    {
      const tp = await organisme(5 * pu), c1 = await client('CNJ', [tp]), c2 = await client('CNK', [tp]); poserEncours();
      const o = await VO.vendre(c1, bon(c1.lien(tp)), P, 2, { typeVente: '3' }); await infos(o.v, c2, tp);
      const etat = () => encours(c1, tp) + ' ' + encours(c2, tp), pendant = etat(), an = await annuler(o.v);
      ok('I4. autre client du même organisme, puis annulée : encours des deux clients inchangé, caution rendue', pendant === E0 + ' ' + E0 && an.success && etat() === E0 + ' ' + E0 && caution(tp) === 5 * pu + '/0', [pendant, etat(), caution(tp)]);
    }
    ok('Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await s.b.close();
    retirerCautions();
    C.nettoyer();
    ok('Données d\'essai retirées', n('SELECT COUNT(*) FROM caution') === nbAvant && n('SELECT COUNT(*) FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID IN (' + ids() + ')') === 0);
    process.exit(C.bilan() ? 1 : 0);
  }
})();
