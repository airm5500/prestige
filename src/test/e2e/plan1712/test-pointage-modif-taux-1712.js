/* PLAN DU 17/12, POINT 6 : BONS PAR ORGANISME, ONGLET POINTAGE, CORRECTION DE LA REPARTITION ENTRE ORGANISMES.
 *
 * Constat de l'officine (precise le 18/12) : la vente est prise a 100 % par deux organismes, le client ne paie rien ;
 * la caissiere s'est trompee de repartition (30 % / 70 % au lieu de 20 % / 80 %). Le total reste 100 %, aucune
 * somme encaissee ne change. La correction etait refusee (« aucun changement »).
 * Deux chemins, depuis « Liste des Bons par Organisme », onglet « Pointage », organisme, « Tous », bon scanne :
 *   A. « Modifier vente » : motif, puis dans la vente « Modifier info » du client : taux principal 30 -> 20 et taux
 *      complementaire 70 -> 80 (grille), « Enregistrer », « Terminer » ;
 *   B. « Modifier infos client » : les deux taux retapes, « Enregistrer ».
 * Jeu d'essai (cas varies) : trois ventes de deux lignes (P1 x 2, P2 x 3), client a deux organismes :
 *   VA : ASS1 30 % (principal) + ASS2 70 %  -> 20 / 80   (chemin A)
 *   VB : ASS1 30 % (principal) + ASS2 70 %  -> 20 / 80   (chemin B)
 *   VC : ASS1 50 % (principal) + ASS2 50 %  -> 60 / 40   (chemin B, sens inverse)
 * Attendu : correction acceptee ; meme vente active unique, memes lignes et montant ; part client 0 avant et apres ;
 * part de chaque organisme = montant x son nouveau taux, somme des parts = montant ; bons gardes ; aucun reglement,
 * mouvement de caisse ni encaissement nouveau (bilan avant / apres).
 * Lancement seul : node src/test/e2e/plan1712/test-pointage-modif-taux-1712.js
 */
const C = require('../audits/commun');
const { ok, q, exec, MARQUE } = C;
const vues = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const privilegeEssai = require('../support/privilege-essai');

const P = 'pointagebons';
const DROIT_VENTE = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_BT_MODIFICATION_DE_VENTE');
const DROIT_CLIENT = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_BTN_UPDATE_VENTE_CLIENT_TP');

/* vente active du bon : id, montant, part client et, par organisme (ordre ASS1, ASS2), taux, part et bon */
const venteDuBon = (bon, tps) => {
  const id = q("SELECT GROUP_CONCAT(DISTINCT p.lg_PREENREGISTREMENT_ID) FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = t.lg_PREENREGISTREMENT_ID"
    + " WHERE t.str_REF_BON = '" + bon + "' AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND t.str_STATUT <> 'delete'");
  const ids = id.split(',').filter(Boolean);
  const [montant, partClient, lignes] = q("SELECT CONCAT_WS('|', int_PRICE, int_CUST_PART, (SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_QUANTITY, '=', int_PRICE) ORDER BY lg_FAMILLE_ID)"
    + " FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE lg_PREENREGISTREMENT_ID = '" + ids[0] + "'").split('|');
  const orgs = tps.map((tp) => {
    const r = q("SELECT CONCAT_WS('|', t.int_PERCENT, t.int_PRICE, t.str_REF_BON) FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_compte_client_tiers_payant l"
      + " ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID WHERE t.lg_PREENREGISTREMENT_ID = '" + ids[0] + "' AND l.lg_TIERS_PAYANT_ID = '" + tp + "' AND t.str_STATUT <> 'delete'");
    const [taux, part, b] = r.split('|');
    return { taux: Number(taux), part: Number(part), bon: b };
  });
  return { n: ids.length, id: ids[0], montant: Number(montant), partClient: Number(partClient), lignes, orgs };
};
/* traces d'encaissement liees aux ventes du test (bilan) ; contre-verification Codex du 18/12 : le compteur global de
   t_mvt_caisse etait ignore, remplace par les mouvements et transactions de caisse rattaches aux ventes des clients du
   test (montant encaisse non nul) */
const encaissements = (clients) => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM MvtTransaction m JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = m.pkey"
  + " WHERE p.lg_CLIENT_ID IN (" + clients + ") AND m.montantPaye <> 0) + (SELECT COUNT(*) FROM t_cash_transaction c JOIN t_preenregistrement p"
  + " ON p.lg_PREENREGISTREMENT_ID = c.str_RESSOURCE_REF WHERE p.lg_CLIENT_ID IN (" + clients + ") AND c.int_AMOUNT <> 0),"
  + " (SELECT COUNT(*) FROM vente_reglement r JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = r.vente_id WHERE p.lg_CLIENT_ID IN (" + clients + ") AND r.montant <> 0),"
  + " (SELECT COALESCE(SUM(p.int_CUST_PART), 0) FROM t_preenregistrement p WHERE p.lg_CLIENT_ID IN (" + clients + ") AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0))");
const DEBUT = q('SELECT NOW()');

const regle = (v, attendus) => v.n === 1 && v.partClient === 0 && v.orgs.every((o, i) => o.taux === attendus[i] && Math.abs(o.part - Math.round(v.montant * attendus[i] / 100)) <= 1)
  && v.orgs.reduce((s, o) => s + o.part, 0) === v.montant;

(async () => {
  C.ouvrirCaisse();
  DROIT_VENTE.remettre();
  /* les deux boutons de correction du pointage demandent ces droits : accordes le temps du test s'il manquent */
  DROIT_VENTE.accorder();
  DROIT_CLIENT.accorder();
  const ASS1 = C.tiersPayant('M61', '1'), ASS2 = C.tiersPayant('M62', '1');
  const P1 = C.produit(14, 200), P2 = C.produit(15, 200);
  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  await p.route(/\/api\/v1\/vente\/ticket\/vo\/[^/?]+$/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
  const VO = C.venteAssurance(api);
  /* messages : chacun est garde et recoit la reponse de l'utilisateur (Non a « imprimer ? », sinon OK ou Oui) ;
     « le net a payer sera recalcule » : OK puis « Terminer » a nouveau, comme a la caisse */
  const boutonsMessage = () => p.evaluate(() => { const m = Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible())[0];
    return m ? m.query('button').filter((b) => b.isVisible()).map((b) => b.itemId) : []; });
  const traiterMessages = async (vus, terminer) => {
    for (let i = 0; i < 6; i++) {
      let m = await vues.attendreMessage(p, '', 8000);
      if (!m) { break; }
      if (/patienter/i.test(m)) {
        /* boite d'attente : on attend sa fermeture, puis le vrai message */
        await p.waitForFunction(() => !Ext.ComponentQuery.query('messagebox').some((x) => x.isVisible() && /patienter/i.test(x.getEl().dom.innerText)), null, { timeout: 60000 }).catch(() => {});
        await p.waitForTimeout(500);
        continue;
      }
      vus.push(m);
      const bs = await boutonsMessage();
      const choix = /imprimer/i.test(m) && bs.includes('no') ? 'no' : bs.includes('ok') ? 'ok' : bs.includes('yes') ? 'yes' : bs[0];
      vus[vus.length - 1] += ' [' + bs.join(',') + ' -> ' + choix + ']';
      if (choix) { await vues.repondre(p, choix); }
      await p.waitForTimeout(800);
      if (/aucun changement|taux sont différents|refus|impossible/i.test(m)) { break; }
      if (terminer && /net à payer/i.test(m)) { await p.waitForTimeout(1200); await vues.cliquer(p, terminer); }
      if (/imprimer/i.test(m)) { break; }
    }
  };
  try {
    const cas = [
      { nom: 'M6A', chemin: 'A', avant: [30, 70], apres: [20, 80] },
      { nom: 'M6C', chemin: 'A', avant: [50, 50], apres: [60, 40] },
      /* « Modifier infos client » : le taux y est en lecture seule (il vient de la fiche du client) ; on verifie
         qu'il ne se saisit pas et que la vente reste telle quelle */
      { nom: 'M6B', chemin: 'B', avant: [30, 70], apres: [30, 70] },
    ];
    for (const c of cas) {
      c.cl = await C.clientAssure(api, c.nom, [{ tp: ASS1, taux: c.avant[0] }, { tp: ASS2, taux: c.avant[1] }]);
      c.bon = MARQUE + '-' + c.nom;
      const tps = [{ lien: c.cl.lien(ASS1), taux: c.avant[0], bon: c.bon }, { lien: c.cl.lien(ASS2), taux: c.avant[1], bon: c.bon }];
      const v = await VO.ajouter(c.cl, tps, P1, 2);
      await VO.ajouter(c.cl, tps, P2, 3, v);
      const r = await VO.cloturer(c.cl, v, tps);
      if (!r.success) { throw new Error('clôture ' + c.nom + ' : ' + JSON.stringify(r).slice(0, 300)); }
      c.cloture = JSON.stringify({ msg: r.msg, net: r.net && { montantTp: r.net.montantTp, montantNet: r.net.montantNet, tps: r.net.tierspayants } }).slice(0, 600);
      c.v0 = venteDuBon(c.bon, [ASS1, ASS2]);
    }
    const clients = cas.map((c) => "'" + c.cl.clientId + "'").join(',');
    const enc0 = encaissements(clients);
    ok('Jeu d\'essai : trois ventes de deux lignes, deux organismes, part client 0, parts = montant x taux, somme = montant',
      cas.every((c) => regle(c.v0, c.avant) && c.v0.lignes.split(',').length === 2), JSON.stringify(cas.filter((c) => !regle(c.v0, c.avant)).map((c) => ({ nom: c.nom, v0: c.v0, cloture: c.cloture }))));

    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Liste des Bons par Organisme');
    await p.waitForFunction(() => Ext.ComponentQuery.query('bonsorganismeonglets').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await vues.cliquer(p, 'bonsorganismeonglets #bo-pointage');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), P, { timeout: 30000 });

    for (const c of cas) {
      const bon = c.bon;
      await vues.choisir(p, P + ' #ptOrganisme', ASS1);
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
      const vus = [];
      if (c.chemin === 'A') {
        await vues.cliquer(p, P + ' #ptModifVente');
        await vues.choisirMotif(p, 'Erreur de saisie');
        await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('window[cls~=prestige-fenetre-vente]')[0]; const ct = testextjs.app.getController('VenteCtr');
          return w && w.isVisible() && ct.current && ct.current.lgPREENREGISTREMENTID && Ext.ComponentQuery.query('doventemanager #btnCloture').some((x) => x.isVisible(true)); }, null, { timeout: 60000 })
          .catch(async (e) => { const vu = await p.evaluate(() => ({ fenetres: Ext.ComponentQuery.query('window').filter((w) => w.isVisible()).map((w) => (w.title || w.xtype) + ' : ' + (w.getEl().dom.innerText || '').slice(0, 300)),
            motif: !!document.querySelector('.prestige-motif-vente'), bouton: Ext.ComponentQuery.query('pointagebons #ptModifVente')[0].isDisabled() }));
            throw new Error('écran de vente non ouvert : ' + JSON.stringify(vu)); });
        await p.waitForTimeout(1500);
        await vues.cliquer(p, 'doventemanager #contenu #btnModifierInfo');
        await p.waitForFunction(() => Ext.ComponentQuery.query('addaddclientwindow #intPOURCENTAGE').some((x) => x.isVisible(true))
          && Ext.ComponentQuery.query('addaddclientwindow grid')[0].getStore().getCount() > 0, null, { timeout: 30000 });
        await p.waitForTimeout(800);
        const pct = await p.evaluate(() => { const f = Ext.ComponentQuery.query('addaddclientwindow #intPOURCENTAGE').filter((x) => x.isVisible(true))[0];
          const g = Ext.ComponentQuery.query('addaddclientwindow grid')[0]; return { id: f.inputEl.id, v: f.getValue(), comp: g.getStore().getRange().map((r) => r.get('taux')) }; });
        ok(bon + ' (Modifier vente) : fiche du client à ' + c.avant.join(' / '), Number(pct.v) === c.avant[0] && pct.comp.map(Number).includes(c.avant[1]), JSON.stringify(pct));
        await p.click('#' + pct.id, { clickCount: 3 });
        await p.keyboard.press('Control+A');
        await p.keyboard.type(String(c.apres[0]), { delay: 30 });
        await p.keyboard.press('Tab');
        /* taux complementaire : clic dans la cellule « Taux.Couverture » de la ligne ASS2, saisie, Entree */
        const ligneComp = await p.evaluate((tp) => { const g = Ext.ComponentQuery.query('addaddclientwindow grid')[0]; const col = g.down('gridcolumn[dataIndex=taux]');
          const i = g.getStore().findBy((r) => r.get('lgTIERSPAYANTID') === tp); if (i < 0) { return -1; }
          g.getView().getNode(i).querySelector('.x-grid-cell-' + col.getId()).setAttribute('data-e2e', 'taux-comp'); return i; }, ASS2);
        ok(bon + ' (Modifier vente) : ligne de ASS2 dans les assurances complémentaires', ligneComp >= 0, ligneComp);
        await p.click('[data-e2e=taux-comp]');
        const editeur = p.locator('.x-editor input:visible, .x-grid-editor input:visible').first();
        await editeur.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
        await editeur.fill(String(c.apres[1])).catch(async () => { await p.keyboard.press('Control+A'); await p.keyboard.type(String(c.apres[1]), { delay: 30 }); });
        await p.keyboard.press('Enter');
        await p.waitForTimeout(600);
        const grilleApres = await p.evaluate(() => { const w = Ext.ComponentQuery.query('addaddclientwindow')[0]; const g = w.down('grid');
          return { taux: g.getStore().getRange().map((r) => r.get('lgTIERSPAYANTID').slice(-6) + '=' + r.get('taux')), motif: w.down('#messageAssurances').isVisible() ? w.down('#messageAssurances').text : '' }; });
        ok(bon + ' (Modifier vente) : taux complémentaire saisi dans la grille (' + c.apres[1] + ')', grilleApres.taux.some((x) => x.endsWith('=' + c.apres[1])), JSON.stringify(grilleApres));
        await vues.cliquer(p, 'addaddclientwindow #btnAddClientAssurance');
        await p.waitForFunction(() => !Ext.ComponentQuery.query('addaddclientwindow').some((w) => w.isVisible()), null, { timeout: 30000 }).catch(() => {});
        await p.waitForTimeout(2500);
        const liensClient = q(`SELECT GROUP_CONCAT(CONCAT(RIGHT(lg_TIERS_PAYANT_ID, 6), '=', int_POURCENTAGE) ORDER BY int_PRIORITY) FROM t_compte_client_tiers_payant l JOIN t_compte_client c ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID WHERE c.lg_CLIENT_ID = '${c.cl.clientId}' AND l.str_STATUT = 'enable'`);
        ok(bon + ' (Modifier vente) : fiche du client enregistrée à ' + c.apres.join(' / '), liensClient === `${ASS1.slice(-6)}=${c.apres[0]},${ASS2.slice(-6)}=${c.apres[1]}`, liensClient);
        const tauxEcran = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #tpContainer displayfield').filter((x) => /^taux/.test(x.itemId || '')).map((x) => x.getValue()));
        ok(bon + ' (Modifier vente) : les blocs d\'assurance affichent ' + c.apres.join(' / '), JSON.stringify(tauxEcran.slice().sort()) === JSON.stringify(c.apres.map((x) => x + '%').sort()), JSON.stringify(tauxEcran));
        await vues.cliquer(p, 'doventemanager #btnCloture');
        await traiterMessages(vus, 'doventemanager #btnCloture');
        await p.waitForTimeout(1500);
        await p.evaluate(() => Ext.ComponentQuery.query('window[cls~=prestige-fenetre-vente]').forEach((w) => { if (w.isVisible()) { w.close(); } }));
        await p.waitForTimeout(1500);
      } else {
        await vues.cliquer(p, P + ' #ptModifClient');
        await p.waitForFunction((b) => Ext.ComponentQuery.query('window[title=Modification vente] #refBon').some((x) => x.isVisible(true) && x.getValue() === b), bon, { timeout: 60000 });
        await p.waitForTimeout(800);
        for (const [i, tp] of [[0, c.cl.lien(ASS1)], [1, c.cl.lien(ASS2)]]) {
          const champ = await p.evaluate((cpt) => { const w = Ext.ComponentQuery.query('window[title=Modification vente]').filter((x) => x.isVisible())[0];
            const h = w.query('#compteTp').filter((x) => x.getValue() === cpt)[0]; if (!h) { return null; }
            const f = h.up('container').down('numberfield#taux'); return f ? { id: f.inputEl.id, v: f.getValue() } : null; }, tp);
          const lecture = champ && await p.evaluate((id) => Ext.getCmp(id.replace(/-inputEl$/, '')).readOnly, champ.id);
          ok(bon + ' (Modifier infos client) : taux ' + (i ? 'ASS2' : 'ASS1') + ' à ' + c.avant[i] + ', en lecture seule (il vient de la fiche du client)', !!champ && champ.v === c.avant[i] && lecture === true, JSON.stringify(champ) + ' ' + lecture);
        }
        await p.evaluate(() => Ext.ComponentQuery.query('window[title=Modification vente]').forEach((w) => { if (w.isVisible()) { w.close(); } }));
      }
      ok(bon + ' (chemin ' + c.chemin + ') : ' + (c.chemin === 'A' ? c.avant.join('/') + ' -> ' + c.apres.join('/') + ' accepté' : 'fenêtre fermée sans enregistrer') + ' (ni « aucun changement » ni refus)',
        !vus.some((m) => /aucun changement|taux sont différents|refus|impossible|n'a pas/i.test(m)), vus.join(' | '));
      const v1 = venteDuBon(bon, [ASS1, ASS2]);
      ok(bon + ' : vente active unique, mêmes lignes et montant, part client 0, parts = montant x ' + c.apres.join(' / ') + ', somme = montant, bons gardés',
        regle(v1, c.apres) && v1.montant === c.v0.montant && v1.lignes.split(',').map((x) => x.split('=')[0]).join() === c.v0.lignes.split(',').map((x) => x.split('=')[0]).join()
        && v1.orgs.every((o) => o.bon === bon), JSON.stringify({ avant: c.v0, apres: v1 }));
      c.v1 = v1;
    }
    /* rapprochement : la fiche du pointage relit les nouvelles parts */
    /* rapprochement : le bon corrige rescanne dans le pointage (ASS1) ; part et taux affiches = base */
    await vues.choisir(p, P + ' #ptOrganisme', ASS1);
    await p.waitForTimeout(300);
    await p.waitForFunction((x) => !Ext.ComponentQuery.query(x)[0].store.isLoading(), P, { timeout: 60000 });
    await vues.cliquer(p, P + ' #ptFiltre button[valeur=TOUS]');
    await p.waitForTimeout(300);
    await p.waitForFunction((x) => !Ext.ComponentQuery.query(x)[0].store.isLoading(), P, { timeout: 60000 });
    const ligneListe = await p.evaluate((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; const r = x.store.getRange().find((y) => JSON.stringify(y.data).includes(a[1])); return r ? JSON.stringify(r.data) : null; }, [P, cas[0].bon]);
    await vues.cliquer(p, P + ' #ptScan');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(cas[0].bon, { delay: 15 });
    await p.keyboard.press('Enter');
    await p.waitForFunction((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; return x.fiche && x.fiche.bon.bon === a[1]; }, [P, cas[0].bon], { timeout: 30000 });
    const fiche = await p.evaluate((a) => { const x = Ext.ComponentQuery.query(a)[0]; return x.fiche ? x.fiche.bon : null; }, P);
    const attendu = cas[0].v1 && cas[0].v1.orgs[0];
    ok('Rapprochement ' + cas[0].bon + ' : fiche du pointage (taux, part) = base après correction', !!fiche && !!attendu && fiche.taux === attendu.taux && fiche.part === attendu.part,
      JSON.stringify({ fiche: fiche && { taux: fiche.taux, part: fiche.part }, base: attendu }));
    ok('Rapprochement ' + cas[0].bon + ' : ligne de la liste du pointage porte la part enregistrée', !!ligneListe && !!attendu && ligneListe.includes(String(attendu.part)), ligneListe);
    const enc1 = encaissements(clients);
    ok('Bilan : aucun mouvement de caisse encaissé, règlement ni part client nouveaux sur les ventes du test (part client totale 0)', enc1.split('|')[2] === '0' && enc0.split('|')[0] === enc1.split('|')[0] && enc0.split('|')[1] === enc1.split('|')[1], enc0 + ' -> ' + enc1);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await sess.b.close().catch(() => {});
    DROIT_VENTE.reprendre();
    DROIT_CLIENT.reprendre();
    DROIT_VENTE.remettre();
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
