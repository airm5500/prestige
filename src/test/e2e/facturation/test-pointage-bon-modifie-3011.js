/* POINTAGE DES BONS : BON D'UNE VENTE MODIFIEE ET TICKET APRES « MODIFIER INFOS CLIENT » (retour du 30/11).
 * « quand on modifie une info client, apres validation impossible d'imprimer le ticket, et message "n° bon deja
 * utilise" ».
 * Causes reproduites :
 *  - la copie negative laissee par « Modifier vente » (vente d'annulation, montant < 0, non annulee) gardait le n° de
 *    bon et etait comptee comme un autre bon : « deja utilise sur 1 autre(s) bon(s) » sur tout bon d'une vente
 *    modifiee ;
 *  - apres « Modifier infos client », la fiche du bon se rouvrait pendant la question « Voulez-vous imprimer le
 *    ticket ? » et prenait le clavier : Entree pointait le bon CONFORME au lieu de repondre Oui, pas de ticket ;
 *  - un refus du serveur a l'impression (imprimante absente…) n'etait pas affiche.
 *
 * Jeu d'essai (retire a la fin) : organisme d'essai PBM ; MB-1 (client A, quantite 2, taux 80), MB-D sur deux ventes
 * de deux clients (vrai doublon : B quantite 1 taux 70, C quantite 3 taux 80), produits differents.
 * Parcours : menu « Bons par organisme », onglet « Pointage », organisme, « Tous » ;
 *  1. avant toute modification : alertes de la fiche = base (MB-1 sans alerte, MB-D « deja utilise sur 1 autre ») ;
 *  2. MB-1, « Modifier vente », quantite 2 -> 4, « Terminer », « Non » au ticket : la fiche de MB-1 (nouvelle vente)
 *     n'a plus d'alerte de doublon, la liste et le compteur « Alertes auto » non plus ; MB-D garde la sienne ;
 *  3. MB-1, « Modifier infos client », n° retape MB-1X, « Enregistrer », Entree a la question du ticket : le ticket
 *     de la vente est demande une fois, le bon n'est pas pointe, la fiche se rouvre ensuite sur MB-1X ;
 *  4. MB-1X, « Modifier infos client », n° retape MB-1Y, clic sur « Oui » ; le serveur refuse le ticket : son message
 *     est affiche.
 * Controles : rapprochement fiche / liste / compteur / base des alertes de doublon (meme regle en SQL : ventes
 * terminees, non annulees, montant > 0) ; bilan : un seul ticket demande par reponse Oui, aucun pointage cree, bons de
 * l'organisme en base = liste ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/facturation/test-pointage-bon-modifie-3011.js
 */
const C = require('../audits/commun');
const { ok, q, exec, MARQUE } = C;
const vues = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const privilegeEssai = require('../support/privilege-essai');

const P = 'pointagebons';
const DROIT_VENTE = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_BT_MODIFICATION_DE_VENTE');

/* bons de l'organisme en base (vente terminee, non annulee, montant > 0) et nombre d'autres bons du meme numero */
const bonsEnBase = (tp) => q("SELECT CONCAT(t.str_REF_BON, '=', t.int_PRICE, '=', p.lg_PREENREGISTREMENT_ID, '=', t.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID)"
  + " FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_compte_client_tiers_payant l ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID"
  + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = t.lg_PREENREGISTREMENT_ID"
  + " WHERE l.lg_TIERS_PAYANT_ID = '" + tp + "' AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 ORDER BY t.str_REF_BON").split(/\r?\n/).filter(Boolean)
  .map((x) => { const [bon, part, vente, id] = x.split('='); return { bon, part: Number(part), vente, id }; });
const doublonsAttendus = (tp) => {
  const l = bonsEnBase(tp), n = {};
  l.forEach((b) => { n[b.bon] = (n[b.bon] || 0) + 1; });
  return l.map((b) => b.bon + '=' + (n[b.bon] - 1)).sort();
};
const pointages = (tp) => q("SELECT COUNT(*) FROM t_pointage_bon WHERE lg_TIERS_PAYANT_ID = '" + tp + "'");

(async () => {
  C.ouvrirCaisse();
  DROIT_VENTE.remettre();
  const TPA = C.tiersPayant('PBM', '1');
  const P1 = C.produit(12, 200), P2 = C.produit(13, 200);
  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  p.on('pageerror', (x) => console.log('ERREUR JS  ' + String(x.stack).split(/\r?\n/).slice(0, 6).join(' / ')));
  /* l'impression est interceptee (aucune imprimante sollicitee) : on note la vente demandee et la reponse voulue */
  const tickets = [];
  let reponseTicket = { success: true };
  await p.route(/\/api\/v1\/vente\/ticket\/vo\/[^/?]+$/, (r) => {
    tickets.push(r.request().url().split('/').pop());
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reponseTicket) });
  });
  const VO = C.venteAssurance(api);
  try {
    const clA = await C.clientAssure(api, 'PBA', [{ tp: TPA, taux: 80 }]);
    const clB = await C.clientAssure(api, 'PBB', [{ tp: TPA, taux: 70 }]);
    const clC = await C.clientAssure(api, 'PBC', [{ tp: TPA, taux: 80 }]);
    const B1 = MARQUE + '-MB1', B1X = MARQUE + '-MB1X', B1Y = MARQUE + '-MB1Y', BD = MARQUE + '-MBD';
    await VO.vendre(clA, [{ lien: clA.lien(TPA), taux: 80, bon: B1 }], P1, 2);
    await VO.vendre(clB, [{ lien: clB.lien(TPA), taux: 70, bon: BD }], P2, 1);
    /* la vente refuse un n° deja pris : le doublon est fait en base apres coup (bon retape ailleurs), comme pour PT-3 */
    await VO.vendre(clC, [{ lien: clC.lien(TPA), taux: 80, bon: BD + 'C' }], P1, 3);
    exec(`UPDATE t_preenregistrement_compte_client_tiers_payent SET str_REF_BON = '${BD}' WHERE str_REF_BON = '${BD}C' AND lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '${clC.lien(TPA)}'`);
    let base = bonsEnBase(TPA);
    ok('Jeu d\'essai : 3 bons, ' + BD + ' sur deux ventes, parts différentes', base.length === 3 && base.filter((b) => b.bon === BD).length === 2
      && new Set(base.map((b) => b.part)).size === 3, JSON.stringify(base));
    const venteB1 = base.find((b) => b.bon === B1).vente;

    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Liste des Bons par Organisme');
    await p.waitForFunction(() => Ext.ComponentQuery.query('bonsorganismeonglets').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await vues.cliquer(p, 'bonsorganismeonglets #bo-pointage');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), P, { timeout: 30000 });
    await vues.choisir(p, P + ' #ptOrganisme', TPA);
    await p.waitForTimeout(300);
    await p.waitForFunction((x) => !Ext.ComponentQuery.query(x)[0].store.isLoading(), P, { timeout: 60000 });
    await vues.cliquer(p, P + ' #ptFiltre button[valeur=TOUS]');
    await p.waitForTimeout(300);
    await p.waitForFunction((x) => !Ext.ComponentQuery.query(x)[0].store.isLoading(), P, { timeout: 60000 });

    const scanner = async (bon) => {
      await vues.cliquer(p, P + ' #ptScan');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(bon, { delay: 15 });
      await p.keyboard.press('Enter');
      await p.waitForFunction((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; return x.fiche && x.fiche.bon.bon === a[1]; }, [P, bon], { timeout: 30000 });
      await p.waitForTimeout(300);
    };
    const doublonFiche = () => p.evaluate((x) => {
      const c = Ext.ComponentQuery.query(x)[0], m = (c.fiche.bon.alertesBon || []).join(' ').match(/déjà utilisé sur (\d+) autre/);
      return { bon: c.fiche.bon.bon, vente: c.fiche.bon.vente, n: m ? Number(m[1]) : 0, html: /déjà utilisé/.test(c.panneau.body.dom.textContent) };
    }, P);
    /* alertes de doublon de la liste et compteur « Alertes auto » (ecran), a comparer a la base */
    const doublonsListe = () => p.evaluate((x) => {
      const c = Ext.ComponentQuery.query(x)[0];
      return c.store.getRange().map((r) => { const m = (r.get('alertesBon') || []).join(' ').match(/déjà utilisé sur (\d+) autre/); return r.get('bon') + '=' + (m ? Number(m[1]) : 0); }).sort();
    }, P);
    const recharger = async () => {
      await vues.cliquer(p, P + ' #ptFiltre button[valeur=TOUS]');
      await p.waitForTimeout(300);
      await p.waitForFunction((x) => !Ext.ComponentQuery.query(x)[0].store.isLoading(), P, { timeout: 60000 });
    };

    /* 1. avant modification */
    await scanner(B1);
    let f = await doublonFiche();
    ok('Avant modification : fiche de ' + B1 + ' sans alerte de doublon', f.n === 0 && !f.html, JSON.stringify(f));
    await scanner(BD);
    f = await doublonFiche();
    ok('Vrai doublon : fiche de ' + BD + ' « déjà utilisé sur 1 autre(s) bon(s) »', f.n === 1 && f.html, JSON.stringify(f));
    ok('Rapprochement avant : doublons de la liste = base', JSON.stringify(await doublonsListe()) === JSON.stringify(doublonsAttendus(TPA)),
      JSON.stringify(await doublonsListe()) + ' / ' + JSON.stringify(doublonsAttendus(TPA)));

    /* 2. Modifier vente sur MB-1 (quantite 2 -> 4) */
    await scanner(B1);
    await vues.cliquer(p, P + ' #ptModifVente');
    await vues.choisirMotif(p, 'Erreur de saisie');
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('window[cls~=prestige-fenetre-vente]')[0]; const c = testextjs.app.getController('VenteCtr');
      return w && w.isVisible() && c.current && c.current.lgPREENREGISTREMENTID && Ext.ComponentQuery.query('doventemanager #btnCloture').some((x) => x.isVisible(true)); }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    const cellule = await p.evaluate(() => { const g = Ext.ComponentQuery.query('doventemanager #venteGrid')[0]; const n = g.getView().getNode(0);
      return n ? '#' + n.id + ' td.vp-col-qd' : null; });
    await p.click(cellule);
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('4', { delay: 30 });
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('doventemanager #venteGrid')[0]; return g.getStore().getAt(0).get('intQUANTITY') === 4; }, null, { timeout: 30000 });
    await p.waitForTimeout(2000);
    await p.evaluate(() => {
      const c = testextjs.app.getController('VenteCtr'), net = Ext.ComponentQuery.query('doventemanager #contenu #montantNet')[0];
      c.getMontantRecu().setValue(net ? Number(String(net.getValue()).replace(/\D/g, '')) : 0);
    });
    await vues.cliquer(p, 'doventemanager #btnCloture');
    for (let i = 0; i < 3; i++) {
      const m = await vues.attendreMessage(p, '', 8000);
      if (!m) { break; }
      if (/imprimer/i.test(m)) { await vues.repondre(p, 'no'); } else if (/net à payer/i.test(m)) { await vues.repondre(p, 'ok'); await p.waitForTimeout(1500); await vues.cliquer(p, 'doventemanager #btnCloture'); } else { break; }
    }
    await p.waitForFunction(() => !Ext.ComponentQuery.query('window[cls~=prestige-fenetre-vente]').some((w) => w.isVisible()), null, { timeout: 60000 }).catch(() => {});
    await p.waitForFunction((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; return x.fiche && x.fiche.bon.bon === a[1] && x.fiche.bon.vente !== a[2] && !x.store.isLoading(); }, [P, B1, venteB1], { timeout: 30000 })
      .catch(() => {});
    base = bonsEnBase(TPA);
    const copie = q("SELECT COUNT(*) FROM t_preenregistrement p JOIN t_preenregistrement_compte_client_tiers_payent t ON t.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
      + " WHERE t.str_REF_BON = '" + B1 + "' AND p.int_PRICE < 0 AND p.b_IS_CANCEL = 0 AND p.str_STATUT = 'is_Closed'");
    ok('Bilan : vente d\'origine annulée, copie négative de ' + B1 + ' présente (le cas du retour), ' + B1 + ' unique en base',
      q("SELECT b_IS_CANCEL FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + venteB1 + "'") === '1' && copie === '1'
      && base.filter((b) => b.bon === B1).length === 1, 'copie ' + copie + ' ' + JSON.stringify(base));
    f = await doublonFiche();
    ok('Après « Modifier vente » : fiche de ' + B1 + ' (nouvelle vente) sans « déjà utilisé »', f.vente !== venteB1 && f.n === 0 && !f.html, JSON.stringify(f));
    await recharger();
    ok('Rapprochement après modification : doublons de la liste = base (' + BD + ' seul)', JSON.stringify(await doublonsListe()) === JSON.stringify(doublonsAttendus(TPA)),
      JSON.stringify(await doublonsListe()) + ' / ' + JSON.stringify(doublonsAttendus(TPA)));
    const compteur = await p.evaluate((x) => Ext.ComponentQuery.query(x)[0].store.getRange().filter((r) => r.get('alerte') === 'ALERTE').map((r) => r.get('bon')).sort(), P);
    ok('Alertes auto : seules les deux lignes de ' + BD + ' sont en alerte', JSON.stringify(compteur) === JSON.stringify([BD, BD]), JSON.stringify(compteur));
    await scanner(BD);
    f = await doublonFiche();
    ok('Le vrai doublon ' + BD + ' garde son alerte', f.n === 1, JSON.stringify(f));

    /* 3. Modifier infos client, Entree a la question du ticket */
    const retaper = async (avant, apres) => {
      await scanner(avant);
      await vues.cliquer(p, P + ' #ptModifClient');
      await p.waitForFunction((b) => Ext.ComponentQuery.query('window[title=Modification vente] #refBon').some((x) => x.isVisible(true) && x.getValue() === b), avant, { timeout: 60000 });
      const champ = await p.evaluate((b) => Ext.ComponentQuery.query('window[title=Modification vente] #refBon').filter((x) => x.getValue() === b)[0].inputEl.id, avant);
      await p.click('#' + champ, { clickCount: 3 });
      await p.keyboard.press('Control+A');
      await p.keyboard.type(apres, { delay: 20 });
      await vues.cliquer(p, 'window[title=Modification vente] #btnAddClientAssurance');
      return vues.attendreMessage(p, 'imprimer', 30000);
    };
    const venteMB1 = bonsEnBase(TPA).find((b) => b.bon === B1).vente;
    const pointesAvant = pointages(TPA);
    tickets.length = 0;
    let m = await retaper(B1, B1X);
    ok('Question « Voulez-vous imprimer le ticket ? » posée', /imprimer/i.test(m || ''), m);
    await p.waitForTimeout(1500); /* le temps de lire la question, comme a la caisse */
    await p.keyboard.press('Enter');
    await p.waitForFunction((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; return x.fiche && x.fiche.bon.bon === a[1] && !x.store.isLoading(); }, [P, B1X], { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const apres = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0];
      return { bon: c.fiche && c.fiche.bon.bon, etat: c.fiche && c.fiche.bon.etat, question: Ext.ComponentQuery.query('messagebox').some((w) => w.isVisible()) }; }, P);
    ok('Entrée = Oui : le ticket de la vente est demandé une fois', tickets.length === 1 && tickets[0] === venteMB1, JSON.stringify(tickets) + ' attendu ' + venteMB1);
    ok('Bilan : le bon n\'est pas pointé par cette touche Entrée (aucun pointage créé)', pointages(TPA) === pointesAvant && apres.etat === 'A_POINTER',
      pointesAvant + ' → ' + pointages(TPA) + ' ' + JSON.stringify(apres));
    ok('Après la réponse : fiche rouverte sur ' + B1X + ', plus de question à l\'écran', apres.bon === B1X && !apres.question, JSON.stringify(apres));
    base = bonsEnBase(TPA);
    ok('Rapprochement : bons de la liste = base (' + B1X + ' remplace ' + B1 + ')', base.some((b) => b.bon === B1X) && !base.some((b) => b.bon === B1)
      && JSON.stringify(await doublonsListe()) === JSON.stringify(doublonsAttendus(TPA)), JSON.stringify(await doublonsListe()));

    /* 4. Modifier infos client, clic sur Oui, refus du serveur */
    tickets.length = 0;
    reponseTicket = { success: false, msg: 'Aucune imprimante de ticket trouvée sur ce poste' };
    m = await retaper(B1X, B1Y);
    await p.waitForTimeout(800);
    await vues.repondre(p, 'yes');
    const refus = await vues.attendreMessage(p, 'imprimante', 15000);
    ok('Clic sur Oui : ticket demandé une fois ; le refus du serveur est affiché', tickets.length === 1 && /Aucune imprimante/.test(refus || ''), JSON.stringify(tickets) + ' « ' + refus + ' »');
    if (refus) { await vues.repondre(p, 'ok'); }
    await p.waitForFunction((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; return x.fiche && x.fiche.bon.bon === a[1]; }, [P, B1Y], { timeout: 30000 }).catch(() => {});
    f = await doublonFiche();
    ok('Fiche de ' + B1Y + ' rouverte, sans alerte de doublon', f.bon === B1Y && f.n === 0, JSON.stringify(f));
    ok('Aucun pointage créé pendant ces corrections', pointages(TPA) === pointesAvant, pointages(TPA));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await sess.b.close().catch(() => {});
    DROIT_VENTE.remettre();
    exec(`DELETE FROM t_pointage_bon WHERE lg_TIERS_PAYANT_ID = '${TPA}'`);
    C.nettoyer();
    ok('Pointages d\'essai retirés', pointages(TPA) === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
