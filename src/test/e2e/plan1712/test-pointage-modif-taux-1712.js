/* PLAN DU 17/12, POINT 6 : BONS PAR ORGANISME, ONGLET POINTAGE, MODIFICATION REFUSEE.
 *
 * Constat de l'officine : « produit 1 : 30 % / 70 % ASS1, produit 2 : 30 % / 70 % ASS2 ; la modification devient
 * 20 % / 80 % ; le système n'a pas autorisé alors que c'est une modification » (lecture retenue : part client 30 %,
 * organisme 70 %, puis 20 % / 80 %).
 * Deux chemins, tous deux depuis menu « Liste des Bons par Organisme », onglet « Pointage », organisme, « Tous »,
 * bon scanné :
 *   A. « Modifier vente » (chemin de l'officine, refus « Aucun changement détecté ») : motif, puis dans la vente
 *      « Modifier info » du client, pourcentage 70 -> 80, « Enregistrer », « Terminer » ;
 *   B. « Modifier infos client » : taux retapé 70 -> 80, « Enregistrer » (refus « Les taux sont différents »).
 * Jeu d'essai : deux organismes d'essai (ASS1, ASS2), deux clients, deux ventes :
 *   V1 : P1 x 2, ASS1 70 %, bon M6-1        V2 : P2 x 3, ASS2 70 %, bon M6-2
 * Attendu : la modification est acceptée ; la vente garde ses lignes et son montant ; la part de l'organisme passe a
 * 80 % du montant, la part client a 20 % ; le bon garde son numéro ; aucune vente en double.
 * Avant correction : refus « Les taux sont différents: Ancien taux : 70 Nouveau taux: 80 ».
 * Lancement seul : node src/test/e2e/plan1712/test-pointage-modif-taux-1712.js
 */
const C = require('../audits/commun');
const { ok, q, exec, MARQUE } = C;
const vues = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const privilegeEssai = require('../support/privilege-essai');

const P = 'pointagebons';
const DROIT_VENTE = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_BT_MODIFICATION_DE_VENTE');

/* vente active du bon : id, montant, part client, taux et part de l'organisme */
const venteDuBon = (bon) => {
  const r = q("SELECT CONCAT_WS('|', p.lg_PREENREGISTREMENT_ID, p.int_PRICE, p.int_CUST_PART, t.int_PERCENT, t.int_PRICE)"
    + " FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = t.lg_PREENREGISTREMENT_ID"
    + " WHERE t.str_REF_BON = '" + bon + "' AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND t.str_STATUT <> 'delete'");
  const l = r.split(/\r?\n/).filter(Boolean);
  const [id, montant, partClient, taux, partTp] = (l[0] || '').split('|');
  return { n: l.length, id, montant: Number(montant), partClient: Number(partClient), taux: Number(taux), partTp: Number(partTp) };
};

(async () => {
  C.ouvrirCaisse();
  DROIT_VENTE.remettre();
  const ASS1 = C.tiersPayant('M61', '1'), ASS2 = C.tiersPayant('M62', '1');
  const P1 = C.produit(14, 200), P2 = C.produit(15, 200);
  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  await p.route(/\/api\/v1\/vente\/ticket\/vo\/[^/?]+$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
  const VO = C.venteAssurance(api);
  try {
    const cl1 = await C.clientAssure(api, 'M61', [{ tp: ASS1, taux: 70 }]);
    const cl2 = await C.clientAssure(api, 'M62', [{ tp: ASS2, taux: 70 }]);
    const B1 = MARQUE + '-M61', B2 = MARQUE + '-M62';
    await VO.vendre(cl1, [{ lien: cl1.lien(ASS1), taux: 70, bon: B1 }], P1, 2);
    await VO.vendre(cl2, [{ lien: cl2.lien(ASS2), taux: 70, bon: B2 }], P2, 3);
    const avant = { [B1]: venteDuBon(B1), [B2]: venteDuBon(B2) };
    ok('Jeu d\'essai : deux ventes, 70 % organisme, parts = règle (part TP + part client = montant)', [B1, B2].every((b) => avant[b].n === 1 && avant[b].taux === 70
      && avant[b].partTp + avant[b].partClient === avant[b].montant && Math.abs(avant[b].partTp - avant[b].montant * 0.7) <= 1), JSON.stringify(avant));

    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Liste des Bons par Organisme');
    await p.waitForFunction(() => Ext.ComponentQuery.query('bonsorganismeonglets').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await vues.cliquer(p, 'bonsorganismeonglets #bo-pointage');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), P, { timeout: 30000 });

    const B3 = MARQUE + '-M63', B4 = MARQUE + '-M64';
    const cl3 = await C.clientAssure(api, 'M63', [{ tp: ASS1, taux: 70 }]);
    const cl4 = await C.clientAssure(api, 'M64', [{ tp: ASS2, taux: 70 }]);
    await VO.vendre(cl3, [{ lien: cl3.lien(ASS1), taux: 70, bon: B3 }], P1, 2);
    await VO.vendre(cl4, [{ lien: cl4.lien(ASS2), taux: 70, bon: B4 }], P2, 3);
    avant[B3] = venteDuBon(B3); avant[B4] = venteDuBon(B4);
    for (const [tp, bon, chemin] of [[ASS1, B3, 'A'], [ASS2, B4, 'A'], [ASS1, B1, 'B'], [ASS2, B2, 'B']]) {
      await vues.choisir(p, P + ' #ptOrganisme', tp);
      await p.waitForTimeout(300);
      await p.waitForFunction((x) => !Ext.ComponentQuery.query(x)[0].store.isLoading(), P, { timeout: 60000 });
      await vues.cliquer(p, P + ' #ptFiltre button[valeur=TOUS]');
      await p.waitForTimeout(300);
      await p.waitForFunction((x) => !Ext.ComponentQuery.query(x)[0].store.isLoading(), P, { timeout: 60000 });
      await vues.cliquer(p, P + ' #ptScan');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(bon, { delay: 15 });
      await p.keyboard.press('Enter');
      await p.waitForFunction((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; return x.fiche && x.fiche.bon.bon === a[1]; }, [P, bon], { timeout: 30000 });
      await p.waitForTimeout(300);
      if (chemin === 'A') {
        await vues.cliquer(p, P + ' #ptModifVente');
        await vues.choisirMotif(p, 'Erreur de saisie');
        await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('window[cls~=prestige-fenetre-vente]')[0]; const c = testextjs.app.getController('VenteCtr');
          return w && w.isVisible() && c.current && c.current.lgPREENREGISTREMENTID && Ext.ComponentQuery.query('doventemanager #btnCloture').some((x) => x.isVisible(true)); }, null, { timeout: 60000 });
        await p.waitForTimeout(1500);
        await vues.cliquer(p, 'doventemanager #contenu #btnModifierInfo');
        await p.waitForFunction(() => Ext.ComponentQuery.query('addaddclientwindow #intPOURCENTAGE').some((x) => x.isVisible(true)), null, { timeout: 30000 });
        await p.waitForTimeout(800);
        const pct = await p.evaluate(() => { const f = Ext.ComponentQuery.query('addaddclientwindow #intPOURCENTAGE').filter((x) => x.isVisible(true))[0]; return { id: f.inputEl.id, v: f.getValue() }; });
        ok(bon + ' (Modifier vente) : pourcentage du client à 70 dans la fiche', Number(pct.v) === 70, JSON.stringify(pct));
        await p.click('#' + pct.id, { clickCount: 3 });
        await p.keyboard.press('Control+A');
        await p.keyboard.type('80', { delay: 30 });
        await p.keyboard.press('Tab');
        await vues.cliquer(p, 'addaddclientwindow #btnAddClientAssurance');
        await p.waitForFunction(() => !Ext.ComponentQuery.query('addaddclientwindow').some((w) => w.isVisible()), null, { timeout: 30000 }).catch(() => {});
        await p.waitForTimeout(2500);
        const tauxEcran = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #tpContainer displayfield').filter((x) => /^taux/.test(x.itemId || '')).map((x) => x.getValue()));
        ok(bon + ' (Modifier vente) : le bloc de l\'assurance affiche 80 %', tauxEcran.length > 0 && tauxEcran[0] === '80%', JSON.stringify(tauxEcran));
        await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'), net = Ext.ComponentQuery.query('doventemanager #contenu #montantNet')[0];
          c.getMontantRecu().setValue(net ? Number(String(net.getValue()).replace(/\D/g, '')) : 0); });
        await vues.cliquer(p, 'doventemanager #btnCloture');
        const vus = [];
        for (let i = 0; i < 4; i++) {
          const m = await vues.attendreMessage(p, '', 8000);
          if (!m) { break; }
          vus.push(m);
          if (/imprimer/i.test(m)) { await vues.repondre(p, 'no'); } else if (/net à payer/i.test(m)) { await vues.repondre(p, 'ok'); await p.waitForTimeout(1500); await vues.cliquer(p, 'doventemanager #btnCloture'); } else { await vues.repondre(p, 'ok').catch(() => {}); break; }
        }
        ok(bon + ' (Modifier vente) : 70 % -> 80 % accepté (aucun « Aucun changement détecté »)', !vus.some((m) => /aucun changement/i.test(m)), vus.join(' | '));
        await p.waitForFunction(() => !Ext.ComponentQuery.query('window[cls~=prestige-fenetre-vente]').some((w) => w.isVisible()), null, { timeout: 30000 }).catch(() => {});
        await p.evaluate(() => Ext.ComponentQuery.query('window[cls~=prestige-fenetre-vente]').forEach((w) => { if (w.isVisible()) { w.close(); } }));
        await p.waitForTimeout(1500);
        const apresA = venteDuBon(bon), a0A = avant[bon];
        ok(bon + ' (Modifier vente) : vente active unique, même montant, organisme 80 %, client 20 %, parts = montant',
          apresA.n === 1 && apresA.montant === a0A.montant && apresA.taux === 80 && Math.abs(apresA.partTp - a0A.montant * 0.8) <= 1
          && apresA.partTp + apresA.partClient === apresA.montant, JSON.stringify({ avant: a0A, apres: apresA }));
        continue;
      }
      await vues.cliquer(p, P + ' #ptModifClient');
      await p.waitForFunction((b) => Ext.ComponentQuery.query('window[title=Modification vente] #refBon').some((x) => x.isVisible(true) && x.getValue() === b), bon, { timeout: 60000 });
      const champ = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window[title=Modification vente]').filter((x) => x.isVisible())[0];
        const t = w.query('numberfield#taux').filter((x) => x.isVisible(true))[0]; return t ? t.inputEl.id : null; });
      ok(bon + ' : champ « Taux » à 70 dans « Modifier infos client »', !!champ && await p.evaluate((id) => Ext.getCmp(id.replace(/-inputEl$/, '')).getValue(), champ) === 70);
      await p.click('#' + champ, { clickCount: 3 });
      await p.keyboard.press('Control+A');
      await p.keyboard.type('80', { delay: 30 });
      await p.keyboard.press('Tab');
      await vues.cliquer(p, 'window[title=Modification vente] #btnAddClientAssurance');
      const m = await vues.attendreMessage(p, '', 30000);
      ok(bon + ' : 70 % -> 80 % accepté (aucun refus « Les taux sont différents »)', !/taux sont différents|n'a pas|impossible|refus/i.test(m || '') && /imprimer|succ/i.test(m || ''), m);
      if (m) { await vues.repondre(p, /imprimer/i.test(m) ? 'no' : 'ok'); }
      await p.waitForTimeout(1500);
      const apres = venteDuBon(bon), a0 = avant[bon];
      ok(bon + ' : vente active unique, même montant, organisme 80 % (part = 80 % du montant), client 20 %, parts = montant',
        apres.n === 1 && apres.montant === a0.montant && apres.taux === 80 && Math.abs(apres.partTp - a0.montant * 0.8) <= 1
        && apres.partTp + apres.partClient === apres.montant, JSON.stringify({ avant: a0, apres }));
      await p.evaluate(() => Ext.ComponentQuery.query('window[title=Modification vente]').forEach((w) => { if (w.isVisible()) { w.close(); } }));
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await sess.b.close().catch(() => {});
    DROIT_VENTE.remettre();
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
