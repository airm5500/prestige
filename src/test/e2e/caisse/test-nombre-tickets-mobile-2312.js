/* PLAN DU 23/12, POINT 5 : NOMBRE DE TICKETS D'UNE VENTE PAYEE EN PARTIE PAR MOBILE MONEY.
 *
 * Parametre KEY_NOMBRE_TICKET_OTHER_ESPECE (« nombre de tickets mobile money ») mis a 1, 2 puis 3. Les tickets sont
 * construits par le vrai code de cloture, sans impression (apercu) : un document = un exemplaire.
 *  A. comptant : especes seules (toujours 1), especes + chaque operateur, mobile seul ;
 *  B. assurance payee especes + mobile ;
 *  C. assurance AVEC lignes au comptant (deux ventes liees, ticket client combine) : especes seules = 1 exemplaire du
 *     combine ; especes + mobile = le nombre du parametre (defaut : toujours 1) ;
 *  D. reedition : toujours un seul exemplaire du ticket.
 * Rapprochement : les exemplaires d'une vente sont identiques, et leur net = celui de la vente en base.
 */
const L = require('../ligne-comptant/commun');
const { ok, q, exec, A } = L;
const CLE = 'KEY_NOMBRE_TICKET_OTHER_ESPECE';

(async () => {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre('KEY_PRIX_REF_CAISSE', '0');
  A.parametre(CLE, '1');
  A.parametre('KEY_NOMBRE_TICKETS_VNO', '1');
  const fixer = (cle, v) => exec(`UPDATE t_parameters SET str_VALUE = '${v}' WHERE str_KEY = '${cle}'`);
  const TP = A.tiersPayant('MOB', '1');
  const P = [L.produitSimple(31), L.produitSimple(32)];
  A.ouvrirCaisse();
  const sess = await L.connecterEtOuvrirVente();
  const { p, api } = sess;
  await p.context().route((u) => /\/api\/v1\/vente\/ticket\//.test(u.href) && !/apercu/.test(u.href), (r) => r.abort());
  const post = (u, c) => api('POST', '../api/v1/vente/ticket/' + u, c);
  const nets = (r) => (r.tickets || []).map((t) => L.lireTicket(t).net);
  try {
    /* ---------------- A. comptant ---------------- */
    const vno = A.venteComptant(api);
    const cree = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: 'ZZMOB', strLASTNAME: L.MARQUE + 'MOB', strADRESSE: '', lgTYPECLIENTID: '6', consentSms: 'false' });
    const clientId = cree.data && cree.data.lgCLIENTID;
    const vendre = async (mobile, tout) => {
      const v = await vno.ajouter(P[0], 2);
      const data = await vno.net(v);
      const m = data.montantNet, part = !mobile ? 0 : tout ? m : Math.round(m / 3 / 5) * 5;
      const reglements = [];
      if (m - part > 0) { reglements.push({ typeReglement: '1', montant: m - part, montantAttentu: m - part, montantVerse: m - part }); }
      if (part) { reglements.push({ typeReglement: mobile, montant: part, montantAttentu: part, montantVerse: part }); }
      const corps = { venteId: v, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '', userVendeurId: A.ADMIN, montantRecu: m, montantRemis: 0, montantPaye: m, totalRecap: m, partTP: 0,
        typeRegleId: tout ? mobile : '1', clientId: mobile ? clientId : '', nom: '', commentaire: '', banque: '', lieux: '', marge: 0, data, reglements };
      const c = await api('POST', '../api/v1/vente/cloturer/vno', corps);
      return { v, corps, net: m, ok: c.success === true, msg: JSON.stringify(c).slice(0, 200), modes: q(`SELECT GROUP_CONCAT(type_regelement ORDER BY montant DESC) FROM vente_reglement WHERE vente_id = '${v}'`) };
    };
    const operateurs = q("SELECT lg_TYPE_REGLEMENT_ID FROM t_type_reglement WHERE lg_TYPE_REGLEMENT_ID IN ('7', '8', '9', '10') AND str_STATUT = 'enable' ORDER BY 1").split(/\r?\n/).filter(Boolean);
    const cas = [['espèces seules', await vendre(null), false]];
    for (const o of operateurs) { cas.push(['espèces + opérateur ' + o, await vendre(o), true]); }
    cas.push(['mobile seul', await vendre(operateurs[0], true), true]);
    ok('A. Ventes au comptant enregistrées (' + cas.length + ' cas, ' + operateurs.length + ' opérateurs)', cas.every((c) => c[1].ok) && operateurs.length >= 2, cas.map((c) => c[0] + ' ' + c[1].modes + (c[1].ok ? '' : c[1].msg)).join(' | '));
    for (const n of [1, 2, 3]) {
      fixer(CLE, n);
      const lus = [];
      for (const [nom, v, mobile] of cas) { const r = await post('vno/apercu-cloture', v.corps); lus.push([nom, (r.tickets || []).length, mobile ? n : 1, nets(r).every((x) => x === v.net), r.http]); }
      ok('A. Paramètre à ' + n + ' : ' + n + ' ticket(s) dès qu\'une partie est en mobile money, 1 en espèces seules ; net de chaque exemplaire = base', lus.every((x) => x[1] === x[2] && x[3]), JSON.stringify(lus));
    }
    fixer('KEY_NOMBRE_TICKETS_VNO', '2'); fixer(CLE, 3);
    const e2 = await post('vno/apercu-cloture', cas[0][1].corps), m2 = await post('vno/apercu-cloture', cas[1][1].corps);
/* KEY_NOMBRE_TICKETS_VNO : seul 0 compte (pas de ticket) ; les especes seules sortent un ticket */
    ok('A. Espèces seules : un ticket ; mixte : celui du mobile money (3)', (e2.tickets || []).length === 1 && (m2.tickets || []).length === 3, [(e2.tickets || []).length, (m2.tickets || []).length].join(' / '));
    fixer('KEY_NOMBRE_TICKETS_VNO', '1');

    /* ---------------- B et C. assurance ---------------- */
    const assurance = async (nom, comptant, mobile) => {
      await A.clientAssure(api, nom, [{ tp: TP, taux: 70 }]);
      await L.nouvelleVente(p); await L.passerEnAssurance(p); await L.choisirClient(p, L.MARQUE + ' ' + nom); await L.saisirBon(p, 1, L.MARQUE + '-B-' + nom);
      for (const x of P) { await L.taperArticle(p, L.cip(x)); }
      const v = await L.venteCourante(p); L.noterVente(v);
      if (comptant) { await L.cocher(p, L.cip(P[1])); }
      const envoi = p.waitForRequest((r) => /\/vente\/cloturer\/assurance/.test(r.url()), { timeout: 120000 });
      const c = await L.terminerVente(p, false);
      const corps = JSON.parse((await envoi).postData());
      if (c.venteLiee) { L.noterVente(c.venteLiee); }
      /* seconde part en mobile : le reglement especes est partage, comme l'enregistre l'ecran (deux lignes) */
      if (mobile) {
        const id = c.venteLiee || v;
        exec(`CREATE TEMPORARY TABLE tr SELECT * FROM vente_reglement WHERE vente_id = '${id}' LIMIT 1; UPDATE tr SET id = UUID(), montant = 5, montant_attentu = 5, type_regelement = '${mobile === 'CB' ? '3' : operateurs[0]}'; INSERT INTO vente_reglement SELECT * FROM tr; UPDATE vente_reglement SET montant = montant - 5, montant_attentu = montant_attentu - 5 WHERE vente_id = '${id}' AND type_regelement = '1'`);
      }
      return { v, liee: c.venteLiee || null, corps: Object.assign(corps, { venteId: v }), ok: c.success === true };
    };
    const tickets = async (v) => { const r = await post('vo/apercu-cloture', v.corps); return (r.tickets || []).map((t) => t.modele + '|' + L.lireTicket(t).titres.join('+') + '|' + L.lireTicket(t).net); };
    const compte = (l) => { const o = {}; l.forEach((x) => { o[x] = (o[x] || 0) + 1; }); return o; };
    const B1 = await assurance('MOBA', false, false), B2 = await assurance('MOBB', false, true), C1 = await assurance('MOBC', true, false), C2 = await assurance('MOBD', true, true), C3 = await assurance('MOBE', true, 'CB');
    ok('B/C. Quatre ventes assurance enregistrées par l\'écran, deux avec une vente au comptant liée', [B1, B2, C1, C2].every((x) => x.ok) && !!C1.liee && !!C2.liee && !B1.liee && !B2.liee);
    /* le combine se reconnait par son apercu propre */
    const combine = async (v) => { const r = await L.apercu(p, v.v, true); const t = (r.tickets || [])[0]; return t ? t.modele + '|' + L.lireTicket(t).titres.join('+') + '|' + L.lireTicket(t).net : null; };
    const k1 = await combine(C1), k2 = await combine(C2), k3 = await combine(C3);
    ok('C. Le ticket client combiné existe pour les deux ventes liées', !!k1 && !!k2, k1 + ' ; ' + k2);
    fixer(CLE, 1);
    const ref = {}; for (const [n, v] of Object.entries({ B1, B2, C1, C2 })) { ref[n] = compte(await tickets(v)); }
    for (const n of [2, 3]) {
      fixer(CLE, n);
      const [b1, b2, c1, c2] = [compte(await tickets(B1)), compte(await tickets(B2)), compte(await tickets(C1)), compte(await tickets(C2))];
      ok('B. Paramètre à ' + n + ' : assurance en espèces inchangée', JSON.stringify(b1) === JSON.stringify(ref.B1), JSON.stringify(b1));
      /* exemplaires du client = le parametre, plus celui de l'organisme : total de reference (parametre a 1) + n - 1 */
      const total = (o) => Object.values(o).reduce((s, x) => s + x, 0);
      ok('B. Paramètre à ' + n + ' : assurance espèces + mobile, ' + n + ' exemplaires client (et celui de l\'organisme)', total(b2) === total(ref.B2) + n - 1, JSON.stringify(ref.B2) + ' -> ' + JSON.stringify(b2));
      ok('C. Paramètre à ' + n + ' : ventes liées en espèces, un seul ticket combiné', c1[k1] === 1, JSON.stringify(c1));
      ok('C. Paramètre à ' + n + ' : ventes liées avec mobile money, ' + n + ' tickets combinés', c2[k2] === n, JSON.stringify(c2));
    }
    fixer(CLE, 3);
    const cb = compte(await tickets(C3));
    ok('C. Paramètre à 3 : ventes liées payées en partie par carte bancaire (pas de mobile money), un seul ticket combiné', !!k3 && cb[k3] === 1, JSON.stringify(cb));
    fixer(CLE, 0);
    ok('C. Paramètre à 0 : le ticket combiné sort quand même une fois (comme avant)', compte(await tickets(C2))[k2] === 1);
    /* ---------------- D. reedition ---------------- */
    fixer(CLE, 3);
    const reed = await L.apercu(p, C2.v, true);
    const reedVno = await api('GET', '../api/v1/vente/ticket/vno/' + cas[1][1].v + '/apercu');
    ok('D. Réédition : un seul exemplaire', (reed.tickets || []).length === 1 && (reedVno.tickets || []).length === 1, [(reed.tickets || []).length, (reedVno.tickets || []).length].join(' / '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally { await sess.b.close().catch(() => {}); A.nettoyer(); }
  process.exit(A.bilan() ? 1 : 0);
})();
