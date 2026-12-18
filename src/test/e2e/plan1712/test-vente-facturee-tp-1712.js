/* PLAN DU 17/12, POINT 6, VENTE DEJA FACTUREE (decision du 18/12 : « Garder le refus »).
 *
 * Par l'ecran, « Modifier » d'une vente facturee est refuse des l'entree. Mais l'appel direct
 * PUT /api/v1/vente/tp/{id} (changement de l'assurance de la vente, organisme principal puis complementaires) ne
 * faisait pas ce controle : une vente facturee 30/70 passait a 20/80 et ne concordait plus avec la facture emise.
 * Attendu : refus avec le meme message que « Modifier » (« La vente … a été facturée … : elle ne peut plus être
 * modifiée. »), rien d'ecrit en base (liens et taux des deux organismes, parts) ; une vente non facturee du meme
 * client, appel identique, est bien alignee (le refus vise la facturation, pas l'appel).
 * Cas varies : facturation portee par l'organisme principal (VF1), par le complementaire seul (VF2) ; temoin non
 * facture (VT) ; repartitions 30/70 -> 20/80 et 50/50 -> 60/40.
 * Vente sous caution (contre-verification Codex, tour 2) : sa ligne est « paid » des la vente sans etre facturee ;
 * « Modifier » (modifier-vente-terme) cree une copie qui garde « paid » mais pas la caution : l'appel direct sur cette
 * copie, chemin de l'ecran « Modifier vente » puis « Modifier info », doit etre accepte et aligner la copie (VC).
 * Lancement seul : node src/test/e2e/plan1712/test-vente-facturee-tp-1712.js
 */
const C = require('../audits/commun');
const { ok, q, exec, MARQUE } = C;

/* lignes organismes de la vente : lien|taux|statut facture, dans l'ordre ASS1, ASS2 */
const lignes = (venteId, tps) => tps.map((tp) => q("SELECT CONCAT_WS('|', t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID, t.int_PERCENT, t.str_STATUT_FACTURE, t.int_PRICE)"
  + " FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_compte_client_tiers_payant l ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID"
  + " WHERE t.lg_PREENREGISTREMENT_ID = '" + venteId + "' AND l.lg_TIERS_PAYANT_ID = '" + tp + "' AND t.str_STATUT <> 'delete'")).join(' ; ');

(async () => {
  C.ouvrirCaisse();
  const ASS1 = C.tiersPayant('VF1', '1'), ASS2 = C.tiersPayant('VF2', '1'), ASSC = C.tiersPayant('VFC', '1', "lg_TYPE_TIERS_PAYANT_ID = '2'");
  const P1 = C.produit(14, 200), P2 = C.produit(15, 200);
  const sess = await C.connecter();
  const { api, erreurs } = sess;
  const VO = C.venteAssurance(api);
  const factures = [];
  const CAUTION = MARQUE + '-CAUTION-VC';
  let venteCaution = null;
  try {
    const cas = [
      { nom: 'VF1', avant: [30, 70], apres: [20, 80], facture: [ASS1] },
      { nom: 'VF2', avant: [50, 50], apres: [60, 40], facture: [ASS2] },
      { nom: 'VT', avant: [30, 70], apres: [20, 80], facture: [] },
    ];
    for (const c of cas) {
      c.cl = await C.clientAssure(api, c.nom, [{ tp: ASS1, taux: c.avant[0] }, { tp: ASS2, taux: c.avant[1] }]);
      const bon = MARQUE + '-' + c.nom;
      const tps = [{ lien: c.cl.lien(ASS1), taux: c.avant[0], bon }, { lien: c.cl.lien(ASS2), taux: c.avant[1], bon }];
      const v = await VO.ajouter(c.cl, tps, P1, 2);
      await VO.ajouter(c.cl, tps, P2, 3, v);
      const r = await VO.cloturer(c.cl, v, tps);
      if (!r.success) { throw new Error('clôture ' + c.nom + ' : ' + JSON.stringify(r).slice(0, 300)); }
      c.vente = q("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p JOIN t_preenregistrement_compte_client_tiers_payent t ON t.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
        + " WHERE t.str_REF_BON = '" + bon + "' AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 LIMIT 1");
      /* facturation de la ligne de l'organisme (etat laisse par la facturation : la ligne n'est plus « unpaid ») */
      c.facture.forEach((tp) => {
        const id = q("SELECT t.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_compte_client_tiers_payant l"
          + " ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID WHERE t.lg_PREENREGISTREMENT_ID = '" + c.vente + "' AND l.lg_TIERS_PAYANT_ID = '" + tp + "'");
        factures.push(id);
        exec("UPDATE t_preenregistrement_compte_client_tiers_payent SET str_STATUT_FACTURE = 'paid' WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = '" + id + "'");
      });
      c.avantBase = lignes(c.vente, [ASS1, ASS2]);
      /* la fiche du client est corrigee (nouvelle repartition), puis l'appel direct demande l'alignement de la vente */
      exec("UPDATE t_compte_client_tiers_payant SET int_POURCENTAGE = " + c.apres[0] + " WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + c.cl.lien(ASS1) + "'");
      exec("UPDATE t_compte_client_tiers_payant SET int_POURCENTAGE = " + c.apres[1] + " WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + c.cl.lien(ASS2) + "'");
      c.rep = await api('PUT', '../api/v1/vente/tp/' + c.vente, { typeVenteId: ASS1, ayantDroitId: ASS1 });
      c.apresBase = lignes(c.vente, [ASS1, ASS2]);
    }
    ok('Jeu d\'essai : trois ventes terminées de deux lignes, deux organismes, aux taux de départ',
      cas.every((c) => c.avantBase.split(' ; ').length === 2 && c.avantBase.split(' ; ').every((l, i) => Number(l.split('|')[1]) === c.avant[i])), cas.map((c) => c.nom + ' ' + c.avantBase).join(' // '));
    for (const c of cas.filter((x) => x.facture.length)) {
      ok(c.nom + ' facturée (' + (c.facture[0] === ASS1 ? 'organisme principal' : 'complémentaire seul') + ') : appel direct refusé avec le message de « Modifier »',
        c.rep.success === false && /^La vente .* a été facturée.*: elle ne peut plus être modifiée\.$/.test(c.rep.msg || ''), JSON.stringify(c.rep).slice(0, 400));
      ok(c.nom + ' : rien d\'écrit en base (liens, taux ' + c.avant.join('/') + ', statut de facture, parts)', c.apresBase === c.avantBase, c.avantBase + ' -> ' + c.apresBase);
    }
    /* vente sous caution par le vrai chemin : la caution ne vaut que pour une vente carnet a un organisme ; caution
       posee sur le carnet avant la vente ; le calcul du net met la caution sur la vente et la cloture marque sa ligne
       « paid » (updateCaution) ; puis « Modifier » et changement de l'assurance sur la copie (taux 100 -> 90 sur la
       fiche), comme l'ecran */
    {
      const user = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + require('../outils/poste').LOGIN + "' LIMIT 1");
      exec("INSERT INTO caution (id, montant, mvt_date, tiersPayant_id, user_id, conso, mvt_update) VALUES ('" + CAUTION + "', 1000000, NOW(), '" + ASSC + "', '" + user + "', 0, NOW())");
      const cl = await C.clientAssure(api, 'VC', [{ tp: ASSC, taux: 100 }]);
      const bon = MARQUE + '-VC';
      const tps = [{ lien: cl.lien(ASSC), taux: 100, bon }];
      const v = await VO.ajouter(cl, tps, P1, 2, undefined, '3');
      await VO.ajouter(cl, tps, P2, 3, v, '3');
      const r = await VO.cloturer(cl, v, tps, { typeVente: '3' });
      venteCaution = q("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p JOIN t_preenregistrement_compte_client_tiers_payent t ON t.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
        + " WHERE t.str_REF_BON = '" + bon + "' AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 LIMIT 1");
      const etatC = venteCaution ? q("SELECT CONCAT_WS('|', IFNULL(caution_id, ''), (SELECT GROUP_CONCAT(str_STATUT_FACTURE ORDER BY int_PERCENT) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + venteCaution + "'))"
        + " FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + venteCaution + "'") : '';
      ok('VC : vente sous caution terminée par l\'écran de vente (caution sur la vente, une ligne « paid » sans facture)', r.success && etatC.startsWith(CAUTION + '|') && /paid/.test(etatC.split('|')[1] || ''),
        etatC + ' ' + JSON.stringify(r).slice(0, 200));
      const m = venteCaution ? await api('PUT', '../api/v1/vente/modifier-vente-terme/' + venteCaution) : {};
      const copie = m.data && m.data.lgPREENREGISTREMENTID;
      const etatCopie = copie ? q("SELECT GROUP_CONCAT(str_STATUT_FACTURE ORDER BY int_PERCENT) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + copie + "'") : '';
      exec("UPDATE t_compte_client_tiers_payant SET int_POURCENTAGE = 90 WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + cl.lien(ASSC) + "'");
      const repC = copie ? await api('PUT', '../api/v1/vente/tp/' + copie, { typeVenteId: ASSC, ayantDroitId: ASSC }) : m;
      const lc = copie ? lignes(copie, [ASSC]) : '';
      ok('VC sous caution : « Modifier » crée la copie, et le changement d\'assurance sur la copie est accepté (pas « facturée »), copie alignée sur la fiche (90)',
        !!copie && repC.success !== false && Number(lc.split('|')[1]) === 90, 'copie ' + etatCopie + ' / ' + JSON.stringify(repC).slice(0, 250) + ' / ' + lc);
      if (copie) { await api('DELETE', '../api/v1/vente/copie/' + copie).catch(() => {}); }
    }
    const t = cas[2];
    ok('Témoin non facturé : même appel accepté, vente alignée sur la fiche (' + t.apres.join('/') + ')', t.rep.success !== false
      && t.apresBase.split(' ; ').every((l, i) => Number(l.split('|')[1]) === t.apres[i]), JSON.stringify(t.rep).slice(0, 200) + ' ; ' + t.avantBase + ' -> ' + t.apresBase);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await sess.b.close().catch(() => {});
    if (venteCaution) { exec("UPDATE t_preenregistrement SET caution_id = NULL WHERE caution_id = '" + CAUTION + "'"); }
    exec("UPDATE t_preenregistrement SET caution_id = NULL WHERE caution_id = '" + CAUTION + "'; DELETE FROM caution_historique WHERE caution_id = '" + CAUTION + "'; DELETE FROM caution WHERE id = '" + CAUTION + "'");
    factures.forEach((id) => exec("UPDATE t_preenregistrement_compte_client_tiers_payent SET str_STATUT_FACTURE = 'unpaid' WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = '" + id + "'"));
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
