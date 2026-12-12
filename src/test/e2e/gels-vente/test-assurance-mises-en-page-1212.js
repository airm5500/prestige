/* GELS DU 11/12, POINT 2 : VENTE ASSURANCE, MISES EN PAGE UNE A UNE (analyse du 12/12, § 3.1 type B, § 3.2, § 5 defaut 2).
 *
 * Constat (sondes de moaye et de capitale) : chaque geste de la vente assurance prend 0,3 a 0,7 s de navigateur ;
 * showAssureContainer, loadClientAssurance, onTypeVenteSelect, choisirClientAssurance et onSelectClientAssurance montrent,
 * cachent et remplissent les blocs un par un, et chaque changement relance une mise en page de tout l'ecran.
 * Attendu : une seule mise en page groupee par geste (Ext.suspendLayouts / resumeLayouts, comme resetAll), le meme
 * ecran affiche.
 *
 * Vrai chemin de l'ecran (souris et clavier), jeu d'essai varie (client a deux tiers payants, 70 % et 20 %, ayant droit,
 * deux produits dont un en quantite 2, bon saisi) :
 *  1. nouvelle vente, segment « Carnet » : bloc assure affiche, sans ayant droit ;
 *  2. segment « Au comptant » (pas de vente commencee) : bloc assure cache, grille etiree a pleine hauteur sans
 *     defilement ;
 *  3. segment « Assurance » : bloc assure et ayant droit affiches, vides ;
 *  4. client tape puis Entree : assure, ayant droit et tiers payant principal affiches ;
 *  5. bon saisi, deux produits, mise en attente ;
 *  6. reprise de la vente par SERVICE CLIENT > Ventes, icone « Modifier » (relecture : loadClientAssurance) : ecran
 *     identique, champ par champ, a celui d'avant la mise en attente (assure, ayant droit, tiers payants, bon, colonnes,
 *     lignes, montants).
 * Pour chaque geste : nombre de mises en page d'ExtJS au plus PLAFOND_GESTE et, pour les methodes du controleur, au plus
 * une mise en page par appel. Rapprochement : ecran = base (client, ayant droit, tiers payants et taux de la vente, lignes
 * et quantites, total). Bilan : vente non cloturee, aucun reglement ni mouvement, jeu d'essai retire.
 *
 * Lancement seul, par exemple :
 *   BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 [NAV=chromium] [E2E_SOURCES=<webapp de la branche>]
 *   node src/test/e2e/gels-vente/test-assurance-mises-en-page-1212.js
 */
const G = require('./commun-gels');
G.verrouiller('vente assurance mises en page');
const { A, L, vues } = G;
const { ok, q } = A;

/* plafonds par geste ; avant la correction (integration a893fafff, Firefox, 1500 x 900) : 19, 16, 19, 23 et 46.
   Choix du client : la recherche (frappe, liste, curseur) garde ses propres mises en page (8) ; reprise d'une vente :
   l'ouverture de l'ecran de vente et le chargement des lignes gardent les leurs (une vingtaine). */
const PLAFOND_GESTE = Number(process.env.PLAFOND_GESTE || 4);
const PLAFOND_CLIENT = Number(process.env.PLAFOND_CLIENT || 10);
const PLAFOND_REPRISE = Number(process.env.PLAFOND_REPRISE || 30);
const METHODES = ['showAssureContainer', 'hideAssureContainer', 'loadClientAssurance', 'choisirClientAssurance', 'onSelectClientAssurance',
  'rafraichirColonnesReferenceTp', 'loadVenteData'];

/* l'ecran de la vente assurance, tel que la caissiere le voit */
const ecran = (p) => p.evaluate(() => {
  const v = testextjs.app.getController('VenteCtr');
  const val = (c) => (c ? String(c.getValue() === null || c.getValue() === undefined ? '' : c.getValue()) : null);
  const vis = (c) => !!(c && c.isVisible(true));
  const tp = v.getTpContainerForm();
  const champsTp = tp ? tp.query('field').map((f) => (f.itemId || f.xtype) + '=' + val(f)).join(' ; ') : '';
  const texteTp = tp && tp.getEl() ? tp.getEl().dom.innerText.replace(/\s+/g, ' ').trim() : '';
  const grid = v.getVnogrid();
  const colonnes = grid.getView().getHeaderCt().getVisibleGridColumns().map((c) => (c.text || '').replace(/<[^>]*>/g, '').trim()).join('|');
  const lignes = grid.getStore().getRange().map((r) => r.get('intCIP') + ':' + r.get('intQUANTITY') + ':' + r.get('intPRICE')).sort().join(',');
  const cp = Ext.getCmp('content-panel'), vue = v.getDoventemanager();
  let ecart = null, defile = null;
  try { ecart = Math.round(cp.body.getViewRegion().bottom - vue.getEl().getRegion().bottom); const d = cp.body.dom; defile = d.scrollHeight > d.clientHeight + 1; } catch (e) { /* */ }
  return { type: v.getSafeComboValue('getTypeVenteCombo', '?'), titre: vue.title, assure: vis(v.getAssureContainer()), ayantDroit: vis(v.getAyantDroyCmp()),
    nomAssure: val(v.getNomAssure()), prenomAssure: val(v.getPrenomAssure()), numAssure: val(v.getNumAssure()),
    nomAD: val(v.getNomAyantDroit()), prenomAD: val(v.getPrenomAyantDroit()), numAD: val(v.getNumAyantDroit()),
    champsTp, texteTp, colonnes, lignes, total: val(v.getTotalField()), montantTpVisible: vis(v.getMontantTp()),
    grilleRemplie: !!v._gridFillMode, minH: grid.minHeight, ecart, defile };
});
const comparer = (a, b, cles) => cles.filter((k) => a[k] !== b[k]).map((k) => k + ' : ' + JSON.stringify(a[k]) + ' / ' + JSON.stringify(b[k]));
/* compteurs d'un geste ; chaque methode instrumentee au plus une mise en page par appel */
function controlerGeste(nom, r, plafond) {
  plafond = plafond || PLAFOND_GESTE;
  ok(nom + ' : au plus ' + plafond + ' mises en page pour le geste', r.runs <= plafond, r.runs + ' mises en page, ' + r.runsMs + ' ms ; ' + JSON.stringify(r.appels));
  /* chaque appel pris un a un (retour de Codex) : le pire appel, pas le total compare au nombre d'appels */
  const trop = Object.keys(r.appels).filter((k) => k !== 'loadVenteData' && (r.appels[k].pire > 1 || r.appels[k].runs > r.appels[k].n));
  ok(nom + ' : au plus une mise en page par appel de ' + METHODES.slice(0, 6).join(', '), trop.length === 0, JSON.stringify(r.appels));
}
async function geste(p, f, attente) {
  await G.zero(p);
  await f();
  await p.waitForTimeout(attente || 1500);
  const r = await G.releve(p);
  console.log('   ' + JSON.stringify(r));
  return r;
}

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const TP1 = A.tiersPayant('GMP1', '1');
    const TP2 = A.tiersPayant('GMP2', '1');
    const P = [0, 1].map((i) => L.produitSimple(70 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Precondition : deux produits distincts a CIP unique', P[0].id !== P[1].id && cips.every(Boolean), cips.join(','));

    sess = await G.connecter();
    const { p, api } = sess;
    const cl = await A.clientAssure(api, 'GMP', [{ tp: TP1, taux: 70 }, { tp: TP2, taux: 20 }]);
    await L.nouvelleVente(p);
    await G.instrumenter(p, METHODES);
    const e0 = await ecran(p);
    console.log('   ecran de depart (comptant) : ' + JSON.stringify(e0));

    /* 1. Carnet */
    const r1 = await geste(p, () => L.choisirType(p, 'Carnet', '3'));
    const e1 = await ecran(p);
    controlerGeste('1. segment Carnet', r1);
    ok('1. Carnet : bloc assure affiche sans ayant droit, part tiers payant affichee', e1.type === '3' && e1.assure && !e1.ayantDroit && e1.montantTpVisible, JSON.stringify(e1));

    /* 2. Au comptant, rien de commence */
    const r2 = await geste(p, () => L.choisirType(p, 'Au comptant', '1'));
    const e2 = await ecran(p);
    controlerGeste('2. segment Au comptant', r2);
    ok('2. Au comptant : bloc assure cache, part tiers payant cachee', e2.type === '1' && !e2.assure && !e2.montantTpVisible, JSON.stringify(e2));
    /* defaut anterieur, identique avant et apres cette correction (deja note dans test-mises-en-page-cloture-1112) : apres
       un passage en assurance ou carnet, le bas de l'ecran reste plus haut qu'a l'ouverture (85 px au lieu de 10) ; la
       grille agrandie ne le deplace pas, un autre bloc fixe la hauteur. Ce cas controle le mode etire et l'absence de
       defilement ; l'ecart est releve a part. */
    console.log('   (anterieur) bas de l\'ecran au retour au comptant : ' + e2.ecart + ' px (ouverture : ' + e0.ecart + ' px)');
    ok('2. Au comptant : grille en mode etire, sans defilement', e2.grilleRemplie && e2.defile === false && e2.minH >= 250,
      'depart ' + JSON.stringify({ minH: e0.minH, ecart: e0.ecart, defile: e0.defile }) + ' ; apres ' + JSON.stringify({ minH: e2.minH, ecart: e2.ecart, defile: e2.defile }));

    /* 3. Assurance */
    const r3 = await geste(p, () => L.passerEnAssurance(p));
    const e3 = await ecran(p);
    controlerGeste('3. segment Assurance', r3);
    ok('3. Assurance : bloc assure et ayant droit affiches, vides, aucun tiers payant', e3.type === '2' && e3.assure && e3.ayantDroit
      && e3.nomAssure === '' && e3.nomAD === '' && e3.champsTp === '' && e3.grilleRemplie === false && e3.minH === 250, JSON.stringify(e3));

    /* 4. client tape puis Entree */
    const r4 = await geste(p, () => L.choisirClient(p, A.MARQUE + ' GMP'), 2000);
    const e4 = await ecran(p);
    controlerGeste('4. choix du client', r4, PLAFOND_CLIENT);
    ok('4. assure affiche (nom, prenom, numero)', e4.nomAssure === 'ESSAI' && e4.prenomAssure === A.MARQUE + ' GMP' && e4.numAssure === A.MARQUE + '-GMP', JSON.stringify(e4));
    ok('4. ayant droit affiche', e4.nomAD === 'ESSAI' && e4.prenomAD === A.MARQUE + ' GMP' && e4.numAD === A.MARQUE + '-GMP', JSON.stringify(e4));
    ok('4. tiers payant principal affiche avec son taux (70 %)', e4.texteTp.indexOf(TP1) >= 0 && /70/.test(e4.texteTp), e4.texteTp + ' || ' + e4.champsTp);

    /* 5. bon, deux produits (le second deux fois), mise en attente */
    await L.saisirBon(p, 1, A.MARQUE + '-BON-GMP');
    await L.taperArticle(p, cips[0]);
    await L.taperArticle(p, cips[1]);
    await L.taperArticle(p, cips[1]);
    const venteId = await L.venteCourante(p); L.noterVente(venteId);
    const avantAttente = await ecran(p);
    console.log('   ecran avant attente : ' + JSON.stringify(avantAttente));
    const ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`);
    await vues.cliquer(p, 'doventemanager #btnStandBy');
    await p.waitForTimeout(2500);

    /* 6. reprise par SERVICE CLIENT > Ventes, icone « Modifier » */
    await vues.ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager gridpanel').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
    await rangee.waitFor({ timeout: 30000 });
    await G.instrumenter(p, METHODES);
    const r6 = await geste(p, async () => {
      await rangee.locator('.act-modifier').first().click();
      await p.waitForFunction((id) => { try { const c = testextjs.app.getController('VenteCtr'); return c.current && c.current.lgPREENREGISTREMENTID === id
        && c.getVnogrid().getStore().getCount() === 2 && !c.getVnogrid().getStore().isLoading(); } catch (e) { return false; } }, venteId, { timeout: 60000 });
    }, 3000);
    const e6 = await ecran(p);
    console.log('   ecran repris : ' + JSON.stringify(e6));
    controlerGeste('6. reprise de la vente en attente', r6, PLAFOND_REPRISE);
    const la = r6.appels.loadClientAssurance || { n: 0, runs: 0 };
    ok('6. reprise : loadClientAssurance en une seule mise en page', la.n >= 1 && la.runs <= la.n, JSON.stringify(r6.appels));
    /* defauts anterieurs, identiques avant et apres cette correction (constates le 12/12 sur l'integration a893fafff) :
       apres la reprise, le titre reste « VENTE AU COMPTANT » et le bouton « Ajouter une Assurance complementaire » manque ;
       ils sont releves a part et suivis hors de ce point */
    const sansBouton = (t) => t.replace(/\s*Ajouter une Assurance compl\S*mentaire\s*/, '').trim();
    console.log('   (anterieur) titre apres reprise : ' + e6.titre + ' ; bouton complementaire : ' + (e6.texteTp !== sansBouton(e6.texteTp)));
    e6.texteTpSansBouton = sansBouton(e6.texteTp); avantAttente.texteTpSansBouton = sansBouton(avantAttente.texteTp);
    const ecarts = comparer(e6, avantAttente, ['type', 'assure', 'ayantDroit', 'nomAssure', 'prenomAssure', 'numAssure', 'nomAD', 'prenomAD', 'numAD',
      'champsTp', 'texteTpSansBouton', 'colonnes', 'lignes', 'total', 'montantTpVisible']);
    ok('6. ecran repris identique a l\'ecran d\'avant la mise en attente, champ par champ', ecarts.length === 0, ecarts.join(' | '));

    /* rapprochement ecran = base */
    const base = q(`SELECT CONCAT_WS('|', c.str_FIRST_NAME, c.str_LAST_NAME, IFNULL(a.str_NUMERO_SECURITE_SOCIAL, ''), p.int_PRICE) FROM t_preenregistrement p`
      + ` LEFT JOIN t_client c ON c.lg_CLIENT_ID = p.lg_CLIENT_ID LEFT JOIN t_ayant_droit a ON a.lg_AYANTS_DROITS_ID = p.lg_AYANTS_DROITS_ID`
      + ` WHERE p.lg_PREENREGISTREMENT_ID = '${venteId}'`).split('|');
    const lignesB = q(`SELECT GROUP_CONCAT(CONCAT(f.int_CIP, ':', d.int_QUANTITY, ':', d.int_PRICE) ORDER BY f.int_CIP) FROM t_preenregistrement_detail d`
      + ` JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '${venteId}'`);
    const tpB = q(`SELECT GROUP_CONCAT(CONCAT(cc.lg_TIERS_PAYANT_ID, ':', x.int_PERCENT, ':', IFNULL(x.str_REF_BON, '')) ORDER BY x.int_PERCENT DESC)`
      + ` FROM t_preenregistrement_compte_client_tiers_payent x JOIN t_compte_client_tiers_payant cc ON cc.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = x.lg_COMPTE_CLIENT_TIERS_PAYANT_ID`
      + ` WHERE x.lg_PREENREGISTREMENT_ID = '${venteId}'`);
    console.log('   base : ' + base.join('|') + ' ; lignes ' + lignesB + ' ; tiers payants ' + tpB);
    ok('Rapprochement : assure et ayant droit de l\'ecran = base', e6.nomAssure === base[0] && e6.prenomAssure === base[1] && e6.numAD === base[2], base.join('|'));
    ok('Rapprochement : lignes de l\'ecran (CIP, quantite, montant) = base', e6.lignes === lignesB.split(',').sort().join(','), 'ecran ' + e6.lignes + ' ; base ' + lignesB);
    ok('Rapprochement : total de l\'ecran = base', Number(String(e6.total).replace(/\D/g, '')) === Number(base[3]), e6.total + ' / ' + base[3]);
    ok('Rapprochement : tiers payant principal, taux et bon = base', tpB.split(',')[0] === TP1 + ':70:' + A.MARQUE + '-BON-GMP', tpB);
    ok('Bilan : vente non cloturee, aucun reglement ni mouvement de caisse',
      q(`SELECT CONCAT(str_STATUT, '|', (SELECT COUNT(*) FROM vente_reglement WHERE vente_id = '${venteId}'), '|', (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${venteId}'))`
        + ` FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`) === 'is_Process|0|0', venteId);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
    void cl;
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    G.leverVerrous();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
