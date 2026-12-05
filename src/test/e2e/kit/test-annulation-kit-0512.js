/* VENTE PAR KIT (05/12/2026), lot 4 : ANNULATION ET MODIFICATION D'UNE VENTE CLOSE QUI PORTE UN KIT (kit entier).
 *
 * Jeu d'essai : deux produits (stocks 50 et 40), kit K1 = P0 x 2 + P1 x 3 cree par l'API du menu ; ventes faites a
 * l'ecran (code du kit tape + Entree), closes a l'ecran.
 *  A. annulation par « Ventes terminées » (icone, motif, confirmation dans le motif) d'une vente K1 x 2 + P0 hors kit :
 *     BILAN : stock rendu en entier (P0 +5, P1 +6) ; kit_vente ANNULE (qui, quand, vente d'annulation = la vente
 *     negative creee) ; parts du kit gardees sur la vente d'origine (trace) ; aucun kit sur la vente d'annulation ;
 *     lignes negatives = lignes d'origine.
 *  B. modification (icone « Modifier », motif) d'une vente K1 x 2 : la copie reprend le kit (x2, parts sur ses
 *     lignes, pastille) ; « − » : 1 kit ; cloture : kit d'origine REMPLACE (par la copie), kit de la copie VENDU x1
 *     (kit_vente_origine_id = kit d'origine, montant = 1 kit) ; stock net = un seul kit sorti.
 *  C. modification d'une vente K1 x 1 + P1 hors kit : ✕ du kit (confirme dans la pastille), cloture : kit d'origine
 *     REMPLACE, aucun kit sur la copie, seule la boite hors kit reste vendue ; stock : le kit est rendu en entier.
 * Base de travail seulement. Lancement seul :
 *   BASE=http://localhost:17090/prestige node src/test/e2e/kit/test-annulation-kit-0512.js
 */
const K = require('./commun-kit');
const { L, A, q, exec, ok, vues } = K;
const V = require('./vente-kit');

/* « Ventes terminées » : recherche par reference ; rend l'id DOM de la ligne */
async function chercherVente(p, id, ref) {
  await L.ouvrirEcran(p, 'ventemanager');
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  await p.waitForTimeout(1200);
  await vues.cliquer(p, 'ventemanager #query');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(ref, { delay: 20 });
  await p.keyboard.press('Enter');
  await p.waitForFunction((v) => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0], s = g.getStore();
    return !s.isLoading() && s.findExact('lgPREENREGISTREMENTID', v) >= 0; }, id, { timeout: 60000 });
  await p.waitForTimeout(800);
  return p.evaluate((v) => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0], s = g.getStore();
    return g.getView().getNode(s.getAt(s.findExact('lgPREENREGISTREMENTID', v))).id; }, id);
}
/* « Modifier » une vente close : motif choisi, la copie s'ouvre dans l'ecran de vente ; rend l'id de la copie */
async function modifier(p, id, ref) {
  const ligne = await chercherVente(p, id, ref);
  await p.locator(`#${ligne} img[data-qtip="Modifier"]`).filter({ visible: true }).first().click();
  await vues.choisirMotif(p);
  await p.waitForFunction((v) => { const c = testextjs.app.getController('VenteCtr'); return c.current && c.current.lgPREENREGISTREMENTID
    && c.current.lgPREENREGISTREMENTID !== v && Ext.ComponentQuery.query('doventemanager #btnCloture').some((x) => x.isVisible(true)); }, id, { timeout: 60000 });
  await p.waitForTimeout(2000);
  const copie = await L.venteCourante(p);
  L.noterVente(copie);
  return copie;
}
/* vente faite a l'ecran : codes tapes (kits ou CIP), cloture au comptant ; rend { id, ref } */
async function vendre(p, codes) {
  await L.nouvelleVente(p);
  for (const c of codes) {
    await V.taperCode(p, c.code, c.kit ? undefined : '/vente/add/item|/vente/add/vno');
  }
  const id = await L.venteCourante(p);
  L.noterVente(id);
  const cl = await V.terminerComptant(p);
  return { id, ref: L.vente(id).ref, cloture: cl };
}
const kitVente = (v) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', id, nombre, statut, montant, IFNULL(annule_par, '-'), IF(annule_le IS NULL, '-', 'date'),
  IFNULL(vente_annulation_id, '-'), IFNULL(kit_vente_origine_id, '-')) SEPARATOR ' ; '), 'aucun') FROM kit_vente WHERE lg_PREENREGISTREMENT_ID = '${v}'`);
const parts = (v) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(l.lg_FAMILLE_ID, ':', l.quantite, ':', l.prix_unitaire) ORDER BY l.lg_FAMILLE_ID SEPARATOR ' ; '), 'aucune')
  FROM kit_vente_ligne l JOIN kit_vente kv ON kv.id = l.kit_vente_id WHERE kv.lg_PREENREGISTREMENT_ID = '${v}'`);

(async () => {
  let sess = null;
  try {
    K.nettoyerKits();
    K.accorderDroits(['P_SM_KITS', 'P_KIT_GERER', 'P_BT_MODIFICATION_DE_VENTE', 'P_BT_ANNULER_VENTE']);
    K.parametreKit(1);
    A.parametre('FORCER_STOCK_VENTE', '0');
    const P = [L.produitSimple(64), L.produitSimple(65)];
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 40, int_NUMBER = 40 WHERE lg_FAMILLE_ID = '${P[1].id}' AND lg_EMPLACEMENT_ID = '1'`);
    const CIP = P.map(L.cip);
    A.ouvrirCaisse();
    const suf = Date.now().toString().slice(-5);
    const K1 = K.PREFIXE + 'A1-' + suf;
    const unKit = 2 * P[0].pu + 3 * P[1].pu;

    sess = await L.connecterEtOuvrirVente();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1366, height: 768 });
    const c1 = await api('POST', '../api/v1/kits', { code: K1, libelle: 'Kit annulation ' + suf, composants: [{ produitId: P[0].id, quantite: 2 }, { produitId: P[1].id, quantite: 3 }] });
    ok('Préparation : kit créé', c1.success, JSON.stringify(c1).slice(0, 200));
    const stocks = () => P.map((x) => A.stock(x));

    /* ======================= A. annulation ======================= */
    const sA0 = stocks();
    const vA = await vendre(p, [{ code: K1, kit: true }, { code: K1, kit: true }, { code: CIP[0] }]);
    const sA1 = stocks();
    ok('A0. Vente K1 ×2 + P0 hors kit close : stock P0 −5, P1 −6', vA.cloture.success && sA1[0] === sA0[0] - 5 && sA1[1] === sA0[1] - 6,
      JSON.stringify(vA.cloture).slice(0, 150) + ' ' + sA0.join('/') + ' -> ' + sA1.join('/'));
    const partsA = parts(vA.id);
    const http = await L.annulerVente(p, vA.ref);
    const annul = q(`SELECT IFNULL(MAX(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '${vA.id}'`);
    L.noterVente(annul);
    const kA = kitVente(vA.id).split('|');
    ok('A1. Annulation par « Ventes terminées » : vente annulée, une vente d\'annulation', http === 200 && !!annul && L.vente(vA.id).annulee, http + ' ' + annul);
    ok('A2. BILAN stock : rendu en entier (P0 +5, P1 +6)', stocks().join('/') === sA0.join('/'), sA1.join('/') + ' -> ' + stocks().join('/'));
    ok('A3. kit_vente ANNULE : qui, quand, vente d\'annulation = la vente négative ; montant gardé (2 kits)',
      kA[1] === '2' && kA[2] === 'ANNULE' && Number(kA[3]) === 2 * unKit && kA[4] === A.ADMIN && kA[5] === 'date' && kA[6] === annul, kA.join('|'));
    ok('A4. Parts du kit gardées sur la vente d\'origine (trace), aucun kit sur la vente d\'annulation',
      parts(vA.id) === partsA && partsA !== 'aucune' && kitVente(annul) === 'aucun', partsA + ' || ' + kitVente(annul));
    const lignesAnnul = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '/', int_QUANTITY, '/', int_PRICE) ORDER BY lg_FAMILLE_ID SEPARATOR ' ; ') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${annul}'`);
    const lignesOrig = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '/', -int_QUANTITY, '/', -int_PRICE) ORDER BY lg_FAMILLE_ID SEPARATOR ' ; ') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${vA.id}'`);
    ok('A5. Lignes de la vente d\'annulation = lignes d\'origine en négatif', lignesAnnul === lignesOrig, lignesAnnul + ' || ' + lignesOrig);

    /* ======================= B. modification : 2 kits -> 1 ======================= */
    const sB0 = stocks();
    const vB = await vendre(p, [{ code: K1, kit: true }, { code: K1, kit: true }]);
    const kB = kitVente(vB.id).split('|');
    const copieB = await modifier(p, vB.id, vB.ref);
    let g = await V.grille(p);
    const kc = kitVente(copieB).split('|');
    ok('B1. Copie de modification : le kit est repris (×2, EN_COURS, origine = kit vendu), parts sur ses lignes, pastille ×2',
      kc[1] === '2' && kc[2] === 'EN_COURS' && kc[7] === kB[0] && parts(copieB) === parts(vB.id) && g.length === 2 && g.every((x) => x.kits.length === 1 && /×2/.test(x.pastilles[0])),
      kc.join('|') + ' || ' + parts(copieB) + ' || ' + JSON.stringify(g).slice(0, 300));
    const rm = await V.pastille(p, kc[0], 'moins');
    g = await V.grille(p);
    ok('B2. « − » dans la copie : 1 kit (QD 2 et 3)', rm.success && V.ligneDe(g, P[0]).qd === 2 && V.ligneDe(g, P[1]).qd === 3, JSON.stringify(rm).slice(0, 150));
    const clB = await V.terminerComptant(p);
    const kB2 = kitVente(vB.id).split('|');
    const kc2 = kitVente(copieB).split('|');
    ok('B3. Clôture de la copie acceptée', clB.success === true && L.vente(copieB).statut === 'is_Closed', JSON.stringify(clB).slice(0, 300));
    ok('B4. Kit d\'origine REMPLACE (qui, quand, par la copie) ; kit de la copie VENDU ×1, montant d\'un kit, origine notée',
      kB2[2] === 'REMPLACE' && kB2[4] === A.ADMIN && kB2[6] === copieB && kc2[2] === 'VENDU' && kc2[1] === '1' && Number(kc2[3]) === unKit && kc2[7] === kB[0],
      kB2.join('|') + ' || ' + kc2.join('|'));
    ok('B5. BILAN stock : un seul kit sorti au final (P0 −2, P1 −3)', stocks()[0] === sB0[0] - 2 && stocks()[1] === sB0[1] - 3, sB0.join('/') + ' -> ' + stocks().join('/'));

    /* ======================= C. modification : kit retire en entier ======================= */
    const sC0 = stocks();
    const vC = await vendre(p, [{ code: K1, kit: true }, { code: CIP[1] }]);
    const kC = kitVente(vC.id).split('|');
    const copieC = await modifier(p, vC.id, vC.ref);
    const kcc = kitVente(copieC).split('|');
    await V.pastille(p, kcc[0], 'retirer', false);
    const rr = await V.pastille(p, kcc[0], 'retirer');
    g = await V.grille(p);
    ok('C1. ✕ du kit dans la copie (confirmé dans la pastille) : kit retiré, reste P1 ×1 hors kit',
      rr && rr.success && g.length === 1 && V.ligneDe(g, P[1]).qd === 1 && V.ligneDe(g, P[1]).kits.length === 0, JSON.stringify(g));
    const clC = await V.terminerComptant(p);
    const kC2 = kitVente(vC.id).split('|');
    ok('C2. Clôture : kit d\'origine REMPLACE, aucun kit sur la copie, seule la boîte hors kit vendue',
      clC.success === true && kC2[2] === 'REMPLACE' && kC2[6] === copieC && kitVente(copieC) === 'aucun'
      && q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '/', int_QUANTITY)) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${copieC}'`) === P[1].id + '/1',
      JSON.stringify(clC).slice(0, 150) + ' ' + kC.join('|') + ' -> ' + kC2.join('|'));
    ok('C3. BILAN stock : le kit rendu en entier, P1 −1', stocks()[0] === sC0[0] && stocks()[1] === sC0[1] - 1, sC0.join('/') + ' -> ' + stocks().join('/'));

    /* ======================= D. kit desactive apres la vente ======================= */
    const sD0 = stocks();
    const vD = await vendre(p, [{ code: K1, kit: true }, { code: K1, kit: true }]);
    const des = await api('POST', '../api/v1/kits/' + c1.id + '/activer?actif=false', {});
    const copieD = await modifier(p, vD.id, vD.ref);
    const kcd = kitVente(copieD).split('|');
    const plus = await V.pastille(p, kcd[0], 'plus');
    const alerte = await p.evaluate(() => { const m = Ext.Msg; return m && m.isVisible() ? m.msg.getEl().dom.textContent : ''; });
    if (alerte) { await p.locator('.x-message-box .x-btn').filter({ hasText: /OK/i }).first().click(); await p.waitForTimeout(800); }
    g = await V.grille(p);
    ok('D1. Kit desactive : la copie reprend le kit vendu, « + » refuse (kit desactive), QD inchangees',
      des.success && kcd[1] === '2' && plus && plus.success === false && /sactiv/.test(plus.msg || '') && /sactiv/.test(alerte) && V.ligneDe(g, P[0]).qd === 4 && V.ligneDe(g, P[1]).qd === 6,
      JSON.stringify(des).slice(0, 100) + ' ' + JSON.stringify(plus).slice(0, 200) + ' alerte: ' + alerte);
    const moinsD = await V.pastille(p, kcd[0], 'moins');
    const clD = await V.terminerComptant(p);
    const kd2 = kitVente(copieD).split('|');
    ok('D2. « − » accepte et cloture acceptee malgre le kit desactive : kit VENDU x1, origine REMPLACE',
      moinsD.success && clD.success === true && kd2[2] === 'VENDU' && kd2[1] === '1' && kitVente(vD.id).split('|')[2] === 'REMPLACE',
      JSON.stringify(moinsD).slice(0, 100) + ' ' + JSON.stringify(clD).slice(0, 200) + ' ' + kd2.join('|'));
    ok('D3. BILAN stock : un kit sorti au final (P0 -2, P1 -3)', stocks()[0] === sD0[0] - 2 && stocks()[1] === sD0[1] - 3, sD0.join('/') + ' -> ' + stocks().join('/'));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + (sess ? sess.erreurs.join(' | ') : ''));
  } finally {
    if (sess) {
      L.noterVente(await L.venteCourante(sess.p).catch(() => null));
      await sess.b.close();
    }
    K.nettoyerKits();
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
